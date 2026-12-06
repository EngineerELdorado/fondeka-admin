const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64')}`);
const key = code => `transactions.cross_border.destination.${code.toLowerCase()}.enabled`;
const row = (countryCode, enabled = null) => ({ countryCode, nameEn: { CD: 'DR Congo', CG: 'Republic of the Congo', RW: 'Rwanda', KE: 'Kenya' }[countryCode] || countryCode, nameFr: { CD: 'RD Congo', CG: 'République du Congo', RW: 'Rwanda', KE: 'Kenya' }[countryCode] || countryCode, featureFlagKey: key(countryCode), enabled, effectiveGlobalEnabled: enabled ?? false });
const session = (role = 'ADMIN', sub = 'admin-1') => ({ tokens: { accessToken: { payload: { sub, 'cognito:groups': [role] } } } });
const failure = (status, message = 'Request failed') => Object.assign(new Error(message), { status });
let helpersPromise;
const helpers = () => helpersPromise ||= (async () => (await compileComponent(path.join(root, 'lib/cross-border-destinations.js')))(require('react'), { '@/data/countries': { __esModule: true, default: (await load('src/data/countries.js')).default } }))();

async function fixture(t, options = {}) {
  const h = await helpers(), props = { accountId: options.accountId ?? null }, account = props.accountId !== null;
  const state = { rows: ['CD', 'CG', 'RW', 'KE'].map(code => row(code)), countryRows: [], reads: [], writes: [], auth: session(options.role), ...options.state };
  if (account && !options.state?.rows) state.rows = state.rows.map(item => ({ ...item, effectiveGlobalEnabled: undefined, effectiveEnabled: item.countryCode === 'RW', source: item.countryCode === 'RW' ? 'GLOBAL' : 'DEFAULT' }));
  const read = async (type, accountId) => { state.reads.push({ type, accountId }); return options.read ? options.read(state, type, accountId) : structuredClone(type === 'country' ? state.countryRows : state.rows); };
  const write = async (type, requested, target, payload) => {
    state.writes.push({ type, key: requested, target, payload });
    if (options.write) return options.write(state, type, requested, target, payload);
    if (type === 'country') { state.countryRows = state.countryRows.filter(item => item.countryCode !== target); if (payload) state.countryRows.push({ key: requested, countryCode: target, enabled: payload.enabled }); }
    else state.rows = state.rows.map(item => item.featureFlagKey !== requested ? item : account ? { ...item, enabled: payload?.enabled ?? null, effectiveEnabled: payload?.enabled ?? (item.countryCode === 'RW'), source: payload === null ? item.countryCode === 'RW' ? 'GLOBAL' : 'DEFAULT' : 'ACCOUNT' } : { ...item, enabled: payload?.enabled ?? null, effectiveGlobalEnabled: payload?.enabled ?? false });
  };
  if (options.countryEditor) Object.assign(props, { destination: row('RW'), countries: ['CD', 'CG', 'RW', 'KE'].map(code => row(code)) });
  const view = await mountComponent(path.join(root, 'components/CrossBorderDestinationsPanel.js'), { props, exportName: options.countryEditor ? 'DestinationCountryOverrides' : 'default', modules: {
    '@/lib/api': { api: { featureFlags: {
      crossBorderDestinations: () => read('global'), accountCrossBorderDestinations: id => read('account', id),
      update: (requested, payload) => write('global', requested, null, payload), remove: requested => write('global', requested, null, null),
      upsertOverride: (requested, id, payload) => write('account', requested, id, payload), removeOverride: (requested, id) => write('account', requested, id, null),
      listCountryOverrides: () => read('country'), upsertCountryOverride: (requested, code, payload) => write('country', requested, code, payload), removeCountryOverride: (requested, code) => write('country', requested, code, null)
    } } },
    '@/contexts/AuthContext': { useAuth: () => ({ session: state.auth }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en' }) },
    '@/components/CountrySelect': { CountrySelect: 'country-select' }, '@/lib/cross-border-destinations': h, './CrossBorderTransactionsPanel.module.css': { __esModule: true, default: {} }
  } });
  t.after(() => view.unmount()); await view.flush();
  const control = label => view.nodes().find(node => node.props['aria-label'] === label)?.props;
  const change = async (label, value) => { control(label).onChange({ target: { value } }); await view.flush(); };
  const open = async () => { view.nodes().find(node => node.type === 'details' && node.props.id).props.onToggle({ currentTarget: { open: true } }); await view.flush(); };
  if (options.open !== false && !options.countryEditor) await open();
  return { view, state, props, control, change, open };
}

test('destination validation preserves explicit false and inherited sources, rejecting non-ISO/alias/contradictory data', async () => {
  const h = await helpers();
  assert.equal(h.destinationKey('CD'), key('CD')); assert.notEqual(h.destinationKey('CD'), h.destinationKey('CG'));
  for (const code of ['cd', 'XK', 'ZZ', 'USA']) assert.throws(() => h.destinationKey(code));
  assert.deepEqual(h.crossBorderDestinations([row('RW'), row('CG', false)]).map(item => item.enabled), [null, false]);
  const account = { ...row('RW'), effectiveEnabled: true, source: 'COUNTRY' };
  assert.equal(h.crossBorderDestinations([account], true)[0].enabled, null);
  for (const data of [null, [row('RW'), row('RW')], [{ ...row('RW'), enabled: 'false' }], [{ ...row('RW'), effectiveGlobalEnabled: true }], [{ ...row('RW'), featureFlagKey: key('CD') }]]) assert.throws(() => h.crossBorderDestinations(data));
  for (const bad of [{ ...account, source: 'ACCOUNT' }, { ...account, source: 'DEFAULT' }, { ...account, enabled: false }]) assert.throws(() => h.crossBorderDestinations([bad], true));
  assert.equal(h.destinationPayload('inherit'), null); assert.deepEqual(h.destinationPayload('deny'), { enabled: false }); assert.throws(() => h.destinationPayload('domestic'));
});

test('the section starts collapsed, performs no reads until opened and one bulk read serves every choice', async t => {
  const f = await fixture(t, { open: false, accountId: 123 });
  assert.deepEqual(f.state.reads, []); assert.equal(f.control('Destination country'), undefined);
  await f.open(); assert.deepEqual(f.state.reads, [{ type: 'account', accountId: 123 }]);
  for (const code of ['CD', 'CG', 'RW', 'KE']) await f.change('Destination country', code);
  assert.equal(f.state.reads.length, 1); assert.deepEqual(f.state.writes, []);
  assert.match(f.view.text(), /DR Congo \(CD\)/); assert.match(f.view.text(), /Republic of the Congo \(CG\)/);
});

test('global destination edits send Boolean-only PUT or DELETE for exactly the selected destination', async t => {
  const f = await fixture(t); await f.change('Destination country', 'RW');
  assert.equal(f.control('Global destination choice').value, 'inherit'); assert.equal(f.view.button('Save destination choice').disabled, true);
  await f.change('Global destination choice', 'allow'); await f.view.click('Save destination choice');
  await f.change('Global destination choice', 'deny'); await f.view.click('Save destination choice');
  await f.change('Global destination choice', 'inherit'); await f.view.click('Save destination choice');
  assert.deepEqual(f.state.writes, [{ type: 'global', key: key('RW'), target: null, payload: { enabled: true } }, { type: 'global', key: key('RW'), target: null, payload: { enabled: false } }, { type: 'global', key: key('RW'), target: null, payload: null }]);
  assert.equal(f.state.rows.find(row => row.countryCode === 'CD').enabled, null);
  assert.equal(f.state.reads.length, 4); assert.match(f.view.text(), /Removing an exception does not block/);
});

test('an inherited account exception stays inherited and shows its source; false removes only the account allowance', async t => {
  const f = await fixture(t, { accountId: 123 }); await f.change('Destination country', 'RW');
  assert.equal(f.control('Account destination choice').value, 'inherit'); assert.match(f.view.text(), /Global destination setting/);
  assert.match(f.view.text(), /Destination exception allowed/); assert.deepEqual(f.state.writes, []);
  await f.change('Account destination choice', 'deny'); await f.view.click('Save destination choice');
  assert.deepEqual(f.state.writes[0], { type: 'account', key: key('RW'), target: 123, payload: { enabled: false } });
  assert.match(f.view.text(), /Account override/); assert.match(f.view.text(), /No destination exception/);
  await f.change('Account destination choice', 'inherit'); await f.view.click('Save destination choice');
  assert.equal(f.state.writes[1].payload, null); assert.equal(f.control('Account destination choice').value, 'inherit'); assert.match(f.view.text(), /Global destination setting/);
});

test('country overrides edit the account-country scope without changing the destination', async t => {
  const f = await fixture(t, { countryEditor: true });
  await f.change('Accounts registered in', 'CD'); await f.change('Account-country destination choice', 'allow'); await f.view.click('Save country exception');
  await f.change('Account-country destination choice', 'deny'); await f.view.click('Save country exception');
  await f.change('Account-country destination choice', 'inherit'); await f.view.click('Save country exception');
  assert.deepEqual(f.state.writes.map(write => [write.key, write.target, write.payload]), [[key('RW'), 'CD', { enabled: true }], [key('RW'), 'CD', { enabled: false }], [key('RW'), 'CD', null]]);
  assert.match(f.view.text(), /This country selector does not change the destination/);
});

test('ADMIN and SUPER_ADMIN may save; other roles get read-only destination metadata', async t => {
  for (const role of ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT', 'CUSTOMER']) {
    const f = await fixture(t, { role }); await f.change('Destination country', 'RW');
    assert.equal(Boolean(f.control('Global destination choice')), ['ADMIN', 'SUPER_ADMIN'].includes(role)); assert.deepEqual(f.state.writes, []);
  }
});

test('unavailable or malformed bulk endpoints never fabricate an exception or fall back to per-country requests', async t => {
  for (const read of [() => { throw failure(404, 'Not deployed'); }, () => ({ data: [] }), () => [{ ...row('RW'), effectiveGlobalEnabled: true }]]) {
    const f = await fixture(t, { read }); assert.equal(f.control('Destination country'), undefined); assert.equal(f.state.reads.length, 1); assert.deepEqual(f.state.writes, []);
  }
});

test('duplicate clicks are locked and definite failures keep the saved state', async t => {
  let release;
  const f = await fixture(t, { write: () => new Promise(resolve => { release = resolve; }) });
  await f.change('Destination country', 'RW'); await f.change('Global destination choice', 'allow'); await f.view.click('Save destination choice'); await f.view.click('Save destination choice');
  assert.equal(f.state.writes.length, 1); assert.equal(f.view.button('Save destination choice').disabled, true); release(); await f.view.flush();
  const denied = await fixture(t, { write: () => { throw failure(403, 'Denied'); } }); await denied.change('Destination country', 'RW'); await denied.change('Global destination choice', 'allow'); await denied.view.click('Save destination choice');
  assert.match(denied.view.text(), /Denied/); assert.equal(denied.view.button('Save destination choice').disabled, true); assert.equal(denied.state.reads.length, 1);
});

test('lost responses reconcile through one bulk GET and do not resubmit a write', async t => {
  const f = await fixture(t, { write: state => { state.rows = state.rows.map(row => row.countryCode === 'RW' ? { ...row, enabled: true, effectiveGlobalEnabled: true } : row); throw failure(503, 'Lost response'); } });
  await f.change('Destination country', 'RW'); await f.change('Global destination choice', 'allow'); await f.view.click('Save destination choice');
  assert.match(f.view.text(), /Destination setting confirmed/); assert.equal(f.state.writes.length, 1); assert.equal(f.state.reads.length, 2);
  assert.equal(f.control('Global destination choice').value, 'allow');
});

test('failed save verification requires an explicit refresh before another mutation', async t => {
  let broken = false;
  const f = await fixture(t, { read: state => { if (broken) throw failure(502); return state.rows; }, write: () => { broken = true; throw failure(503); } });
  await f.change('Destination country', 'RW'); await f.change('Global destination choice', 'allow'); await f.view.click('Save destination choice');
  assert.match(f.view.text(), /Outcome unknown/); assert.equal(f.control('Global destination choice'), undefined);
  broken = false; await f.view.click('Refresh destinations'); assert.equal(f.control('Global destination choice').value, 'inherit'); assert.equal(f.state.writes.length, 1);
});

test('changing accounts ignores late reads and reopening refreshes current inherited choices', async t => {
  let release;
  const f = await fixture(t, { accountId: 123, read: (_state, _type, id) => id === 123 ? new Promise(resolve => { release = resolve; }) : [{ ...row('RW'), effectiveEnabled: false, source: 'DEFAULT' }] });
  f.props.accountId = 456; await f.view.flush(); release([{ ...row('RW'), effectiveEnabled: true, source: 'GLOBAL' }]); await f.view.flush();
  await f.change('Destination country', 'RW'); assert.match(f.view.text(), /Account 456/); assert.match(f.view.text(), /Default: no exception/); assert.deepEqual(f.state.writes, []);
});

test('French destination labels describe an exception rather than a blanket country ban', async t => {
  const f = await fixture(t, { locale: 'fr-CD', accountId: 123 }); await f.change('Pays de destination', 'RW');
  assert.match(f.view.text(), /Destinations internationales autorisées/); assert.match(f.view.text(), /Réglage global de destination/); assert.match(f.view.text(), /Retirer l’exception ne bloque pas/);
});

test('destination transport uses authenticated no-store endpoints, validates IDs and strips generic queue metadata', async t => {
  const before = global.fetch, beforeWindow = global.window, calls = [], events = [];
  t.after(() => { global.fetch = before; global.window = beforeWindow; });
  const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token'); global.window = { dispatchEvent: event => events.push(event) };
  global.fetch = async (url, init) => { calls.push({ url, init }); return Response.json([]); };
  const signal = new AbortController().signal;
  await api.featureFlags.crossBorderDestinations({ signal }); await api.featureFlags.accountCrossBorderDestinations(123, { signal });
  await api.featureFlags.update(key('RW'), { enabled: true, disabledBehavior: 'ACCEPT_AND_QUEUE' });
  await api.featureFlags.upsertOverride(key('RW'), 123, { enabled: false, clientPresentation: 'HIDE' });
  await api.featureFlags.removeOverride(key('RW'), 123);
  assert.match(calls[0].url, /feature-flags\/cross-border-destinations$/); assert.match(calls[1].url, /cross-border-destinations\/accounts\/123$/);
  assert.equal(calls[0].init.signal, signal); assert.equal(calls[1].init.signal, signal);
  for (const call of calls) { assert.equal(call.init.cache, 'no-store'); assert.equal(call.init.headers.Authorization, 'Bearer synthetic-admin-token'); if (call.init.method === 'PUT') assert.deepEqual(Object.keys(JSON.parse(call.init.body)), ['enabled']); }
  for (const id of [0, -1, '12/34', '9223372036854775808']) assert.throws(() => api.featureFlags.accountCrossBorderDestinations(id));
  global.fetch = async () => Response.json({ message: 'Denied' }, { status: 403 });
  await assert.rejects(() => api.featureFlags.crossBorderDestinations(), error => error.status === 403); await assert.rejects(() => api.featureFlags.update(key('RW'), { enabled: false }), error => error.status === 403);
  assert.deepEqual(events, []);
});
