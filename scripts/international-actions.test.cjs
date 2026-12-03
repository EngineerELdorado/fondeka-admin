const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64')}`);
const key = 'transactions.cross_border.action.pay_request.enabled';
const otherKey = 'transactions.cross_border.action.commerce_checkout_payment.enabled';
const general = 'transactions.cross_border.enabled';
const row = (action, enabled, effectiveGlobalEnabled) => ({ action, featureFlagKey: `transactions.cross_border.action.${action.toLowerCase()}.enabled`, enabled, effectiveGlobalEnabled });
const session = (role = 'ADMIN', sub = 'admin-1') => ({ tokens: { accessToken: { payload: { sub, 'cognito:groups': [role] } } } });
const failure = (status, message = 'Not deployed') => Object.assign(new Error(message), { status });

async function fixture(t, options = {}) {
  const helper = await load('lib/cross-border-policy.js');
  const state = { rows: [row('PAY_REQUEST', null, false), row('COMMERCE_CHECKOUT_PAYMENT', true, true), row('FUTURE_BACKEND_ACTION', false, false)], accounts: [{ key, accountId: 12, enabled: false }], countries: [{ key, countryCode: 'CD', enabled: false }], reads: [], writes: [], auth: session(options.role), locale: options.locale || 'en', ...options.state };
  const write = async (type, requested, target, payload) => {
    state.writes.push({ type, key: requested, target, payload });
    if (options.write) return options.write(state, type, requested, target, payload);
    if (type === 'global') { state.rows = state.rows.map(item => item.featureFlagKey === requested ? { ...item, enabled: payload?.enabled ?? null, effectiveGlobalEnabled: payload?.enabled ?? false } : item); }
    else {
      const field = type === 'country' ? 'countryCode' : 'accountId', collection = type === 'country' ? 'countries' : 'accounts';
      const id = type === 'email' ? '33' : String(target);
      state[collection] = state[collection].filter(item => item.key !== requested || String(item[field]) !== id);
      if (payload) state[collection].push({ key: requested, [field]: id, enabled: payload.enabled });
    }
  };
  const api = { featureFlags: {
    crossBorderActions: async () => { state.reads.push('discovery'); if (options.read) return options.read(state); return structuredClone(state.rows); },
    get: async requested => { state.reads.push(requested); throw Error('Action GET cannot distinguish inheritance'); },
    listOverrides: async requested => { state.reads.push(`${requested}/accounts`); return structuredClone(state.accounts.filter(item => item.key === requested)); },
    listCountryOverrides: async requested => { state.reads.push(`${requested}/countries`); return structuredClone(state.countries.filter(item => item.key === requested)); },
    update: (requested, payload) => write('global', requested, null, payload), remove: requested => write('global', requested, null, null),
    upsertCountryOverride: (requested, target, payload) => write('country', requested, target, payload), removeCountryOverride: (requested, target) => write('country', requested, target, null),
    upsertOverride: (requested, target, payload) => write('account', requested, target, payload), removeOverride: (requested, target) => write('account', requested, target, null),
    upsertOverrideByEmail: (requested, target, payload) => write('email', requested, target, payload), removeOverrideByEmail: (requested, target) => write('email', requested, target, null)
  } };
  const props = options.directory ? { generalEnabled: true } : { flagKey: key, actionLabel: 'Pay a payment request' };
  const view = await mountComponent(path.join(root, options.directory ? 'components/CrossBorderActionsPanel.js' : 'components/CrossBorderTransactionsPanel.js'), { props, modules: {
    '@/lib/api': { api }, '@/lib/cross-border-policy': helper,
    '@/contexts/AuthContext': { useAuth: () => ({ session: state.auth }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: state.locale }) },
    '@/components/CountrySelect': { CountrySelect: 'country-select' }, '@/components/DataTable': { DataTable: 'data-table' },
    './CrossBorderTransactionsPanel': { __esModule: true, default: 'policy-editor' }, './CrossBorderTransactionsPanel.module.css': new Proxy({}, { get: (_v, name) => String(name) })
  } });
  t.after(() => view.unmount()); await view.flush();
  const control = label => view.nodes().find(item => item.props['aria-label'] === label)?.props;
  const change = async (label, value) => { control(label).onChange({ target: { value } }); await view.flush(); };
  return { view, state, props, control, change };
}

test('bulk discovery preserves null and false, accepts server-added actions and rejects malformed/duplicate/alias keys', async () => {
  const h = await load('lib/cross-border-policy.js');
  assert.deepEqual(h.crossBorderActions([row('PAY_REQUEST', null, false), row('FUTURE_ACTION', false, false)]).map(item => item.enabled), [null, false]);
  assert.equal(h.crossBorderActions([{ ...row('PAY_REQUEST', null, false), enabled: undefined }])[0].enabled, null);
  for (const data of [null, {}, [row('PAY_REQUEST', 'false', false)], [row('PAY_REQUEST', null, null)], [row('PAY_REQUEST', null, false), row('PAY_REQUEST', true, true)], [{ ...row('COMMERCE_CHECKOUT_PAYMENT', true, true), featureFlagKey: 'transactions.cross_border.action.online_checkout.enabled' }]]) assert.throws(() => h.crossBorderActions(data));
  assert.equal(h.crossBorderActionLabel('COMMERCE_CHECKOUT_PAYMENT'), 'Online checkout');
  assert.equal(h.crossBorderActionLabel('PAY_REQUEST', 'fr-CD'), 'Payer une demande de paiement');
  assert.equal(h.isCrossBorderPolicyKey(' TRANSACTIONS.CROSS_BORDER.ACTION.ONLINE_CHECKOUT.ENABLED '), true);
  assert.equal(h.isCrossBorderPolicyKey('transactions.cross_border.action..enabled'), false);
});

test('the directory makes one discovery read, loads no per-action overrides and uses only returned canonical keys', async t => {
  const f = await fixture(t, { directory: true });
  assert.deepEqual(f.state.reads, ['discovery']); assert.deepEqual(f.state.writes, []);
  assert.equal(f.control('Transaction action').value, '');
  assert.match(f.view.text(), /Future backend action/); assert.match(f.view.text(), /Online checkout/);
  assert.doesNotMatch(f.view.text(), /ONLINE_CHECKOUT/);
  await f.change('Transaction action', key);
  assert.equal(f.view.nodes().find(node => node.type === 'policy-editor').props.flagKey, key);
  await f.change('Transaction action', otherKey);
  assert.equal(f.view.nodes().filter(node => node.type === 'policy-editor').length, 1);
  assert.equal(f.view.nodes().find(node => node.type === 'policy-editor').props.flagKey, otherKey);
  assert.deepEqual(f.state.reads, ['discovery']);
});

test('an inherited action displays the actual global result, never writes on opening, and saves explicit false or DELETE', async t => {
  const f = await fixture(t);
  assert.equal(f.control('Action permission').value, 'inherit');
  assert.match(f.view.text(), /Effective global permission: Domestic only/);
  assert.match(f.view.text(), /Account action → account general → country action → country general → global action → global general/);
  assert.match(f.view.text(), /not an account’s authorization/);
  assert.equal(f.view.button('Save action setting').disabled, true); assert.deepEqual(f.state.writes, []);
  await f.change('Action permission', 'allow'); await f.view.click('Save action setting');
  assert.deepEqual(f.state.writes[0], { type: 'global', key, target: null, payload: { enabled: true } });
  assert.equal(f.control('Action permission').value, 'allow'); assert.match(f.view.text(), /Effective global permission: Allow international transactions/);
  await f.change('Action permission', 'domestic'); await f.view.click('Save action setting');
  assert.deepEqual(f.state.writes[1].payload, { enabled: false }); assert.equal(f.control('Action permission').value, 'domestic');
  await f.change('Action permission', 'inherit'); await f.view.click('Save action setting');
  assert.deepEqual(f.state.writes[2], { type: 'global', key, target: null, payload: null }); assert.equal(f.control('Action permission').value, 'inherit');
  assert.deepEqual(f.state.accounts, [{ key, accountId: 12, enabled: false }]); assert.deepEqual(f.state.countries, [{ key, countryCode: 'CD', enabled: false }]);
  assert.equal(f.state.rows.find(row => row.featureFlagKey === otherKey).enabled, true);
  assert.equal(f.state.reads.some(read => read === general || read.startsWith(otherKey)), false);
});

test('action account/country overrides retain false and remove only the selected scope, preserving an unrelated global draft', async t => {
  const f = await fixture(t);
  await f.change('Action permission', 'allow');
  await f.change('Account country', 'CD'); assert.equal(f.control('Country permission').value, 'domestic');
  await f.change('Country permission', 'inherit'); await f.view.click('Save country choice');
  assert.deepEqual(f.state.writes[0], { type: 'country', key, target: 'CD', payload: null });
  assert.equal(f.control('Action permission').value, 'allow'); assert.equal(f.state.rows[0].enabled, null);
  await f.change('Account ID', '12'); assert.equal(f.control('Account permission').value, 'domestic');
  await f.change('Account permission', 'allow'); await f.view.click('Save account choice');
  assert.deepEqual(f.state.writes[1], { type: 'account', key, target: '12', payload: { enabled: true } });
  await f.change('Account permission', 'inherit'); await f.view.click('Save account choice');
  assert.deepEqual(f.state.writes[2], { type: 'account', key, target: '12', payload: null });
  await f.change('Find account by', 'email'); await f.change('Account email', 'owner@example.test'); await f.change('Account permission', 'domestic'); await f.view.click('Save account choice');
  assert.deepEqual(f.state.writes[3], { type: 'email', key, target: 'owner@example.test', payload: { enabled: false } });
  assert.equal(f.state.rows[0].enabled, null); assert.equal(f.control('Action permission').value, 'allow');
});

test('ADMIN and SUPER_ADMIN can write action choices; other roles have read-only resources', async t => {
  for (const role of ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT', 'CUSTOMER']) {
    const f = await fixture(t, { role });
    if (role === 'ADMIN' || role === 'SUPER_ADMIN') { await f.change('Action permission', 'allow'); await f.view.click('Save action setting'); assert.equal(f.state.writes.length, 1); }
    else { assert.equal(f.control('Action permission'), undefined); assert.match(f.view.text(), /Read only/); assert.deepEqual(f.state.writes, []); }
  }
});

test('unavailable or malformed discovery stays unavailable, and a lost action save performs only one recovery read', async t => {
  for (const directory of [true, false]) {
    const f = await fixture(t, { directory, read: () => { throw failure(404); } });
    assert.match(f.view.text(), /Not deployed/); assert.equal(f.control('Transaction action'), undefined);
    if (!directory) assert.equal(f.control('Action permission').disabled, true);
    assert.deepEqual(f.state.writes, []);
  }
  const f = await fixture(t, { write: state => { state.rows[0] = row('PAY_REQUEST', true, true); throw failure(503, 'Lost response'); } });
  await f.change('Action permission', 'allow'); await f.view.click('Save action setting');
  assert.equal(f.state.writes.length, 1); assert.equal(f.state.reads.filter(value => value === 'discovery').length, 2);
  assert.equal(f.control('Action permission').value, 'allow'); assert.match(f.view.text(), /outcome could not be confirmed/);
});

test('action discovery and late reads are cleared across accounts; a change to the general policy refreshes inherited values', async t => {
  const f = await fixture(t, { directory: true }); await f.change('Transaction action', key);
  const editor = () => f.view.nodes().find(node => node.type === 'policy-editor');
  editor().props.onPolicyRead(key, { enabled: true, effectiveGlobalEnabled: true }); await f.view.flush();
  assert.match(f.view.text(), /Pay a payment request · Allow international/);
  f.props.generalEnabled = false; await f.view.flush(); assert.equal(f.control('Transaction action').value, key); assert.equal(f.state.reads.length, 2);
  f.state.auth = session('ADMIN', 'admin-2'); await f.view.flush(); assert.equal(f.control('Transaction action').value, ''); assert.equal(editor(), undefined);
  let release;
  const g = await fixture(t, { directory: true, read: state => state.reads.length === 1 ? new Promise(resolve => { release = resolve; }) : [] });
  g.state.auth = session('ADMIN', 'admin-2'); await g.view.flush(); release([row('PAY_REQUEST', true, true)]); await g.view.flush();
  assert.doesNotMatch(g.view.text(), /Pay a payment request/);
});

test('French action settings distinguish inheritance from explicit domestic permission', async t => {
  const f = await fixture(t, { locale: 'fr-CD' });
  assert.equal(f.control('Autorisation de l’opération').value, 'inherit'); assert.match(f.view.text(), /Autorisation globale effective: Transactions nationales uniquement/);
  await f.change('Autorisation de l’opération', 'domestic'); await f.view.click('Enregistrer l’opération');
  assert.deepEqual(f.state.writes[0].payload, { enabled: false });
});

test('action discovery, global DELETE and all scoped writes use no-store authentication and Boolean-only bodies', async t => {
  const oldFetch = global.fetch, oldWindow = global.window;
  t.after(() => { global.fetch = oldFetch; if (oldWindow === undefined) delete global.window; else global.window = oldWindow; });
  const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token');
  const calls = [], events = []; global.window = { dispatchEvent: event => events.push(event.type) };
  global.fetch = async (url, init) => { calls.push({ url, ...init }); return init.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json([]); };
  const body = { enabled: false, disabledBehavior: 'ACCEPT_AND_QUEUE', clientPresentation: 'HIDE' };
  const operations = [() => api.featureFlags.crossBorderActions(), () => api.featureFlags.update(key, body), () => api.featureFlags.remove(key), () => api.featureFlags.upsertCountryOverride(key, 'CD', body), () => api.featureFlags.removeCountryOverride(key, 'CD'), () => api.featureFlags.upsertOverride(key, 12, body), () => api.featureFlags.removeOverride(key, 12), () => api.featureFlags.upsertOverrideByEmail(key, 'owner@example.test', body), () => api.featureFlags.removeOverrideByEmail(key, 'owner@example.test')];
  for (const operation of operations) await operation();
  assert.match(calls[0].url, /\/feature-flags\/cross-border-actions$/);
  for (const call of calls) { assert.equal(call.cache, 'no-store'); assert.equal(call.headers.Authorization, 'Bearer synthetic-admin-token'); if (call.method === 'PUT') assert.deepEqual(JSON.parse(call.body), { enabled: false }); }
  global.fetch = async () => Response.json({ message: 'Not allowed' }, { status: 403 });
  for (const operation of operations) await assert.rejects(operation(), err => err.status === 403 && err.message === 'Not allowed');
  assert.deepEqual(events, []);
});
