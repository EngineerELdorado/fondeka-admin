const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent } = require('./helpers/component-harness.cjs');

const root = path.join(__dirname, '..');
const key = 'transactions.cross_border.enabled';
const load = (file, tag = '') => import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64')}#${tag}`);
const flag = enabled => ({ key, enabled });
const account = (accountId, enabled) => ({ key, accountId, enabled });
const country = (countryCode, enabled) => ({ key, countryCode, enabled });
const session = (role, sub = 'admin-1') => ({ tokens: { accessToken: { payload: { sub, 'cognito:groups': [role] } } } });
const failure = (status, message = 'Change rejected') => Object.assign(new Error(message), { status });

async function fixture(t, options = {}) {
  const helper = await load('lib/cross-border-policy.js');
  const state = { enabled: options.enabled ?? true, accounts: structuredClone(options.accounts || []), countries: structuredClone(options.countries || []), writes: [], reads: 0, auth: session(options.role || 'ADMIN'), locale: options.locale || 'en' };
  const write = async (type, target, payload) => {
    state.writes.push({ type, target, payload });
    if (options.write) return options.write(state, type, target, payload);
    if (type === 'global') { state.enabled = payload.enabled; return flag(state.enabled); }
    if (type === 'country') { state.countries = state.countries.filter(row => row.countryCode !== target); if (payload) state.countries.push(country(target, payload.enabled)); }
    else { const id = type === 'email' ? '22' : String(target); state.accounts = state.accounts.filter(row => String(row.accountId) !== id); if (payload) state.accounts.push(account(id, payload.enabled)); }
    return payload;
  };
  const api = { featureFlags: {
    get: async requested => { assert.equal(requested, key); ++state.reads; if (state.readError) throw state.readError; return options.read ? options.read(state) : flag(state.enabled); },
    listOverrides: async requested => { assert.equal(requested, key); return structuredClone(state.accounts); },
    listCountryOverrides: async requested => { assert.equal(requested, key); return structuredClone(state.countries); },
    update: async (requested, body) => { assert.equal(requested, key); return write('global', null, body); },
    upsertCountryOverride: async (requested, target, body) => { assert.equal(requested, key); return write('country', target, body); },
    removeCountryOverride: async (requested, target) => { assert.equal(requested, key); return write('country', target, null); },
    upsertOverride: async (requested, target, body) => { assert.equal(requested, key); return write('accountId', target, body); },
    removeOverride: async (requested, target) => { assert.equal(requested, key); return write('accountId', target, null); },
    upsertOverrideByEmail: async (requested, target, body) => { assert.equal(requested, key); return write('email', target, body); },
    removeOverrideByEmail: async (requested, target) => { assert.equal(requested, key); return write('email', target, null); }
  } };
  const view = await mountComponent(path.join(root, 'components/CrossBorderTransactionsPanel.js'), { props: {}, modules: {
    '@/lib/api': { api }, '@/lib/cross-border-policy': helper,
    '@/contexts/AuthContext': { useAuth: () => ({ session: state.auth }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: state.locale }) },
    '@/components/CountrySelect': { CountrySelect: 'country-select' }, '@/components/DataTable': { DataTable: 'data-table' },
    './CrossBorderTransactionsPanel.module.css': new Proxy({}, { get: (_value, name) => String(name) })
  } });
  t.after(() => view.unmount()); await view.flush();
  const control = label => view.nodes().find(node => node.props['aria-label'] === label)?.props;
  const change = async (label, value) => { control(label).onChange({ target: { value } }); await view.flush(); };
  const tables = () => view.nodes().filter(node => node.type === 'data-table').map(node => node.props);
  const action = (table, row, label) => tables()[table].columns.find(column => column.key === 'actions').render(row).props.children.find(button => button.props.children === label).props.onClick;
  return { view, state, control, change, tables, action };
}

test('policy reads preserve false, require complete backend resources and never invent a permissive default', async () => {
  const h = await load('lib/cross-border-policy.js');
  assert.deepEqual(h.crossBorderSettings(flag(false), [account(12, false), account(13, true)], [country('CD', false), country('CG', true)]), {
    enabled: false, accounts: [{ accountId: '12', enabled: false }, { accountId: '13', enabled: true }], countries: [{ countryCode: 'CD', enabled: false }, { countryCode: 'CG', enabled: true }]
  });
  assert.equal(h.crossBorderChoice(false), 'domestic'); assert.equal(h.crossBorderChoice(true), 'allow'); assert.equal(h.crossBorderChoice(undefined), 'inherit');
  assert.deepEqual(h.crossBorderPayload('domestic'), { enabled: false }); assert.deepEqual(h.crossBorderPayload('allow'), { enabled: true }); assert.equal(h.crossBorderPayload('inherit'), null);
  for (const [f, a, c] of [[null, [], []], [{ key, enabled: 'false' }, [], []], [flag(true), null, []], [flag(true), [account(12, false), account(12, true)], []], [flag(true), [], [country('CD', false), country('cd', true)]], [flag(true), [{ ...account(12, true), key: 'other' }], []], [flag(true), [], [country('CD', null)]]]) assert.throws(() => h.crossBorderSettings(f, a, c));
  assert.equal(h.crossBorderTarget('country', ' cd '), 'CD'); assert.equal(h.crossBorderTarget('accountId', ' 12 '), '12');
  for (const [type, value] of [['country', 'DRC'], ['accountId', '-1'], ['accountId', '0'], ['accountId', '9007199254740992'], ['email', 'two@example.com,three@example.com'], ['email', 'a\nb@example.com']]) assert.throws(() => h.crossBorderTarget(type, value));
  assert.throws(() => h.crossBorderPayload('off'));
});

test('all cross-border transport paths use authenticated no-store requests and Boolean-only PUTs; permission errors preserve the session', async t => {
  const oldFetch = global.fetch, oldWindow = global.window;
  t.after(() => { global.fetch = oldFetch; if (oldWindow === undefined) delete global.window; else global.window = oldWindow; });
  const { api } = await load('lib/api.js', 'cross-border-api'); api.setAuthToken('synthetic-admin-token');
  const calls = [], events = []; global.window = { dispatchEvent: event => events.push(event.type) };
  global.fetch = async (url, init) => { calls.push({ url, ...init }); return init.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json(flag(false)); };
  const body = { enabled: false, disabledBehavior: 'ACCEPT_AND_QUEUE', clientPresentation: 'HIDE', disabledMessageEn: 'irrelevant' };
  const operations = [() => api.featureFlags.get(key), () => api.featureFlags.update(key, body), () => api.featureFlags.listCountryOverrides(key), () => api.featureFlags.upsertCountryOverride(key, 'CD', body), () => api.featureFlags.removeCountryOverride(key, 'CD'), () => api.featureFlags.listOverrides(key), () => api.featureFlags.upsertOverride(key, 12, body), () => api.featureFlags.removeOverride(key, 12), () => api.featureFlags.upsertOverrideByEmail(key, ' Owner+qa@example.com ', body), () => api.featureFlags.removeOverrideByEmail(key, 'Owner+qa@example.com')];
  for (const operation of operations) await operation();
  assert.match(calls[3].url, /\/country-overrides\/CD$/); assert.match(calls[6].url, /\/overrides\/12$/); assert.match(calls[8].url, /Owner%2Bqa%40example.com/);
  for (const call of calls) {
    assert.match(call.url, /\/feature-flags\/transactions\.cross_border\.enabled/); assert.equal(call.cache, 'no-store'); assert.equal(call.headers.Authorization, 'Bearer synthetic-admin-token');
    if (call.method === 'PUT') assert.deepEqual(JSON.parse(call.body), { enabled: false }); else assert.equal(call.body, undefined);
  }
  global.fetch = async () => Response.json({ message: 'Not allowed' }, { status: 403 });
  for (const operation of operations) await assert.rejects(operation(), err => err.status === 403 && err.message === 'Not allowed');
  assert.deepEqual(events, []);
});

test('opening the panel only reads; global changes preserve country/account overrides and use the read-back state', async t => {
  const f = await fixture(t, { enabled: false, accounts: [account(12, true)], countries: [country('CD', false)] });
  assert.equal(f.state.writes.length, 0); assert.match(f.view.text(), /Global defaultDomestic only/); assert.equal(f.view.button('Save global default').disabled, true);
  await f.change('Default permission', 'allow'); await f.view.click('Save global default');
  assert.deepEqual(f.state.writes, [{ type: 'global', target: null, payload: { enabled: true } }]); assert.deepEqual(f.state.accounts, [account(12, true)]); assert.deepEqual(f.state.countries, [country('CD', false)]);
  assert.match(f.view.text(), /Global defaultAllow/); assert.match(f.view.text(), /policy saved/); assert.equal(f.view.button('Save global default').disabled, true);
  assert.doesNotMatch(f.view.text(), /Queue policy|Disabled behavior|Client presentation|Delete flag/);
});

test('country choices distinguish CD and CG, retain false, and Inherit uses DELETE', async t => {
  const f = await fixture(t, { countries: [country('CD', false), country('CG', true)] });
  const table = f.tables()[0], column = table.columns[0];
  assert.match(column.render(table.rows[0]), /Congo.*\(CD\)/); assert.match(column.render(table.rows[1]), /Congo.*\(CG\)/);
  await f.change('Account country', 'CD'); assert.equal(f.control('Country permission').value, 'domestic');
  await f.change('Country permission', 'allow'); await f.view.click('Save country choice');
  assert.deepEqual(f.state.writes[0], { type: 'country', target: 'CD', payload: { enabled: true } });
  await f.change('Country permission', 'inherit'); await f.view.click('Save country choice');
  assert.deepEqual(f.state.writes[1], { type: 'country', target: 'CD', payload: null }); assert.deepEqual(f.state.countries, [country('CG', true)]);
  assert.match(f.view.text(), /Override removed/); assert.match(f.view.text(), /Account override → account country override → global default/);
});

test('account choices by ID and email send explicit Booleans or remove the override, never encode false as inheritance', async t => {
  const f = await fixture(t, { enabled: true });
  await f.change('Account ID', ' 12 '); await f.change('Account permission', 'domestic'); await f.view.click('Save account choice');
  assert.deepEqual(f.state.writes[0], { type: 'accountId', target: '12', payload: { enabled: false } }); assert.equal(f.control('Account permission').value, 'domestic');
  await f.change('Account permission', 'inherit'); await f.view.click('Save account choice'); assert.deepEqual(f.state.writes[1], { type: 'accountId', target: '12', payload: null });
  await f.change('Find account by', 'email'); await f.change('Account email', ' Owner+qa@example.com '); await f.change('Account permission', 'allow'); await f.view.click('Save account choice');
  assert.deepEqual(f.state.writes[2], { type: 'email', target: 'Owner+qa@example.com', payload: { enabled: true } });
  await f.change('Account permission', 'inherit'); await f.view.click('Save account choice'); assert.deepEqual(f.state.writes[3], { type: 'email', target: 'Owner+qa@example.com', payload: null });
  await f.change('Account email', 'two@example.com,three@example.com'); await f.view.click('Save account choice'); assert.equal(f.state.writes.length, 4); assert.match(f.view.text(), /valid account email/);
});

test('override lists support editing, removal and bounded pagination without changing another draft', async t => {
  const f = await fixture(t, { countries: [country('CD', false), country('KE', true)], accounts: Array.from({ length: 22 }, (_, i) => account(i + 1, i % 2 === 0)) });
  assert.equal(f.tables()[1].rows.length, 10); assert.equal(f.tables()[1].totalElements, 22);
  f.tables()[1].onPageChange(2); await f.view.flush(); assert.equal(f.tables()[1].rows.length, 2);
  f.action(1, f.tables()[1].rows[0], 'Edit')(); await f.view.flush(); assert.equal(f.control('Account ID').value, '21'); assert.equal(f.control('Account permission').value, 'allow');
  await f.change('Account country', 'CD');
  f.action(0, f.tables()[0].rows[1], 'Restore inheritance')(); await f.view.flush(); assert.equal(f.control('Country permission').value, 'domestic'); assert.equal(f.state.countries.length, 1);
  f.action(1, f.tables()[1].rows[0], 'Restore inheritance')(); await f.view.flush(); assert.equal(f.state.accounts.length, 21); assert.equal(f.tables()[1].page, 0);
});

test('ADMIN and SUPER_ADMIN can write; other roles get read-only policy and lists', async t => {
  for (const role of ['ADMIN', 'SUPER_ADMIN']) {
    const f = await fixture(t, { role }); await f.change('Default permission', 'domestic'); await f.view.click('Save global default'); assert.equal(f.state.writes.length, 1);
  }
  for (const role of ['ASSISTANT', 'STAFF', 'CUSTOMER']) {
    const f = await fixture(t, { role }); assert.equal(f.control('Default permission'), undefined); assert.equal(f.control('Account permission'), undefined); assert.match(f.view.text(), /Read only/); assert.equal(f.tables()[0].columns.some(column => column.key === 'actions'), false); assert.equal(f.state.writes.length, 0);
  }
});

test('missing endpoints, malformed reads and delayed reads never imply a saved Allow default', async t => {
  let release;
  const pending = await fixture(t, { read: () => new Promise(resolve => { release = resolve; }) });
  assert.equal(pending.control('Default permission').disabled, true); assert.match(pending.view.text(), /Unavailable/); assert.equal(pending.state.writes.length, 0);
  release(flag(false)); await pending.view.flush(); assert.match(pending.view.text(), /Global defaultDomestic only/);
  const f = await fixture(t, { read: state => { if (!state.recovered) throw failure(404, 'Not deployed'); return flag(false); } });
  assert.match(f.view.text(), /Not deployed/); assert.equal(f.control('Default permission').disabled, true); assert.equal(f.tables().length, 0);
  f.state.recovered = true; await f.view.click('Retry policy'); assert.equal(f.control('Default permission').value, 'domestic');
  const bad = await fixture(t, { read: () => ({ key, enabled: 'true' }) }); assert.match(bad.view.text(), /could not be read/); assert.equal(bad.control('Default permission').disabled, true);
});

test('an in-flight write locks duplicate/stale events and preserves the confirmed value until read-back', async t => {
  let release;
  const f = await fixture(t, { write: state => new Promise(resolve => { release = () => { state.enabled = false; resolve(flag(false)); }; }) });
  await f.change('Default permission', 'domestic'); const submit = f.view.button('Save global default').onClick;
  submit(); submit(); await f.view.flush(); assert.equal(f.state.writes.length, 1); assert.equal(f.view.button('Save global default').disabled, true); assert.match(f.view.text(), /Global defaultAllow/);
  release(); await f.view.flush(); assert.match(f.view.text(), /Global defaultDomestic only/);
});

test('rejected writes preserve saved state and drafts; permissions disable further changes', async t => {
  for (const status of [400, 403]) {
    const f = await fixture(t, { write: () => { throw failure(status); } });
    await f.change('Default permission', 'domestic'); await f.view.click('Save global default');
    assert.match(f.view.text(), /Change rejected/); assert.match(f.view.text(), /Global defaultAllow/); assert.equal(f.control('Default permission').value, 'domestic'); assert.equal(f.state.reads, 1);
    assert.equal(f.view.button('Save global default').disabled, status === 403);
  }
});

test('lost responses reconcile with one read, never automatically retrying a mutation; failed recovery blocks saves', async t => {
  for (const status of [undefined, 408, 503]) {
    const f = await fixture(t, { write: (state, _type, _target, payload) => { state.enabled = payload.enabled; throw failure(status, 'Lost response'); } });
    await f.change('Default permission', 'domestic'); await f.view.click('Save global default'); assert.equal(f.state.writes.length, 1); assert.equal(f.state.reads, 2); assert.match(f.view.text(), /Global defaultDomestic only/); assert.match(f.view.text(), /outcome could not be confirmed/);
  }
  const f = await fixture(t, { write: state => { state.enabled = false; state.readError = failure(503, 'Read unavailable'); throw failure(undefined, 'Lost response'); } });
  await f.change('Default permission', 'domestic'); const submit = f.view.button('Save global default').onClick; await f.view.click('Save global default');
  assert.equal(f.control('Default permission').disabled, true); assert.match(f.view.text(), /Read unavailable/); submit(); await f.view.flush(); assert.equal(f.state.writes.length, 1);
  f.state.readError = null; await f.view.click('Retry policy'); assert.match(f.view.text(), /Global defaultDomestic only/);
});

test('accepted writes with failed refresh are not shown as a successful saved snapshot', async t => {
  const f = await fixture(t, { write: state => { state.enabled = false; state.readError = failure(503, 'Read unavailable'); return flag(false); } });
  await f.change('Default permission', 'domestic'); await f.view.click('Save global default');
  assert.match(f.view.text(), /update was accepted, but/); assert.equal(f.control('Default permission').disabled, true); assert.equal(f.state.writes.length, 1);
});

test('refresh observes other administrators; late reads and writes cannot overwrite another signed-in session', async t => {
  const f = await fixture(t); f.state.enabled = false; await f.view.click('Refresh policy'); assert.match(f.view.text(), /Global defaultDomestic only/);
  let releaseRead;
  const g = await fixture(t, { read: state => state.reads === 1 ? new Promise(resolve => { releaseRead = resolve; }) : flag(false) });
  g.state.auth = session('ADMIN', 'admin-2'); await g.view.flush(); releaseRead(flag(true)); await g.view.flush(); assert.match(g.view.text(), /Global defaultDomestic only/);
  let releaseWrite;
  const h = await fixture(t, { write: () => new Promise(resolve => { releaseWrite = resolve; }) });
  await h.change('Default permission', 'domestic'); h.view.button('Save global default').onClick(); await h.view.flush();
  h.state.auth = session('ADMIN', 'admin-2'); await h.view.flush(); releaseWrite(flag(false)); await h.view.flush(); assert.match(h.view.text(), /Global defaultAllow/); assert.doesNotMatch(h.view.text(), /policy saved/);
});

test('French labels distinguish permission from inheritance', async t => {
  const f = await fixture(t, { locale: 'fr-CD', enabled: false });
  assert.match(f.view.text(), /Autoriser les transactions transfrontalières/); assert.equal(f.control('Autorisation par défaut').value, 'domestic');
  await f.change('Autorisation par défaut', 'allow'); await f.view.click('Enregistrer la valeur globale'); assert.match(f.view.text(), /Politique des transactions transfrontalières enregistrée/);
});
