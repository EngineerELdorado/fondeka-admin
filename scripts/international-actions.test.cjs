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
  const props = options.bulk ? { rows: structuredClone(state.rows), editAllowances: Boolean(options.allowances), onRowsRead: rows => { props.rows = rows; }, onBusy: busy => { state.busy = busy; } } : options.directory ? { generalEnabled: true } : { flagKey: key, actionLabel: 'Pay a payment request' };
  const view = await mountComponent(path.join(root, options.directory || options.bulk ? 'components/CrossBorderActionsPanel.js' : 'components/CrossBorderTransactionsPanel.js'), { props, exportName: options.bulk ? 'CrossBorderActionsBulkEditor' : 'default', modules: {
    '@/lib/api': { api }, '@/lib/cross-border-policy': helper,
    '@/contexts/AuthContext': { useAuth: () => ({ session: state.auth }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: state.locale }) },
    '@/components/CountrySelect': { CountrySelect: 'country-select' }, '@/components/DataTable': { DataTable: 'data-table' },
    './CrossBorderTransactionsPanel': { __esModule: true, default: 'policy-editor' }, './CrossBorderTransactionsPanel.module.css': new Proxy({}, { get: (_v, name) => String(name) }),
    './CrossBorderDestinationsPanel': { __esModule: true, default: 'destinations-panel' }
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

const bulkChoice = 'Global permission for selected actions';
const bulkApply = 'Apply to selected actions';
test('opening the bulk editor restores explicit allowances without selecting inherited or domestic settings', async t => {
  const f = await fixture(t, { bulk: true, state: { rows: [row('PAY_REQUEST', null, true), row('COMMERCE_CHECKOUT_PAYMENT', true, true), row('FUTURE_BACKEND_ACTION', false, false)] } });
  assert.equal(f.control('Select Online checkout').checked, true);
  assert.equal(f.control('Select Pay a payment request').checked, false);
  assert.equal(f.control('Select Future backend action').checked, false);
  assert.equal(f.control(bulkChoice).value, 'allow');
  assert.equal(f.view.button(bulkApply).disabled, true);
  assert.deepEqual(f.state.writes, []);
  assert.equal(f.view.nodes().find(node => node.type === 'details').props.open, undefined);
});

test('reopening after a save restores the server values and never repeats the save', async t => {
  const f = await fixture(t, { bulk: true });
  await f.change('Select Pay a payment request', true); await f.view.click(bulkApply);
  assert.equal(f.state.writes.length, 1);
  const reopened = await fixture(t, { bulk: true, state: { rows: structuredClone(f.state.rows) } });
  assert.equal(reopened.control('Select Online checkout').checked, true);
  assert.equal(reopened.control('Select Pay a payment request').checked, true);
  assert.equal(reopened.control(bulkChoice).value, 'allow');
  assert.equal(reopened.view.button(bulkApply).disabled, true);
  assert.deepEqual(reopened.state.writes, []);
});

test('changing a restored allowance preserves the editing selection through verification', async t => {
  const f = await fixture(t, { bulk: true });
  await f.change(bulkChoice, 'domestic'); await f.view.click(bulkApply);
  assert.deepEqual(f.state.writes, [{ type: 'global', key: otherKey, target: null, payload: { enabled: false } }]);
  assert.equal(f.control('Select Online checkout').checked, true);
  assert.equal(f.control(bulkChoice).value, 'domestic');
  assert.equal(f.view.button(bulkApply).disabled, true);
  await f.view.click('Clear selection');
  f.props.rows = f.props.rows.map(item => ({ ...item, enabled: true, effectiveGlobalEnabled: true })); await f.view.flush();
  assert.match(f.view.text(), /Choose actions/);
  assert.equal(f.state.writes.length, 1);
});

test('the directory shows saved allowances independently of the picker and refreshes from the server', async t => {
  let broken = false;
  const f = await fixture(t, { directory: true, read: state => { if (broken) throw failure(502, 'Unavailable'); return state.rows; } });
  const saved = () => f.view.nodes().find(node => node.props['aria-label'] === 'Saved global action allowances');
  const badges = () => f.view.nodes().filter(node => node.type === 'li').map(node => node.props.children);
  const picker = () => f.view.nodes().find(node => node.type === f.view.modules.CrossBorderActionsBulkEditor);
  assert.ok(saved()); assert.deepEqual(badges(), ['Online checkout']);
  const initialKey = picker().key;
  f.props.generalEnabled = false; await f.view.flush(); assert.equal(picker().key, initialKey);
  f.state.rows = [row('PAY_REQUEST', true, true), row('COMMERCE_CHECKOUT_PAYMENT', null, true)];
  await f.view.click('Refresh actions');
  assert.notEqual(picker().key, initialKey);
  assert.deepEqual(badges(), ['Pay a payment request']);
  assert.match(f.view.text(), /1 action also inherits Allow/);
  const refreshedKey = picker().key;
  broken = true; await f.view.click('Refresh actions');
  assert.equal(picker().key, refreshedKey); assert.equal(picker().props.unavailable, true);
  assert.match(f.view.text(), /Last loaded global allowances/); assert.deepEqual(badges(), ['Pay a payment request']);
  assert.deepEqual(f.state.writes, []);
});

test('saved allowance badges follow verified saves and are available without write controls', async t => {
  const f = await fixture(t, { directory: true });
  const picker = f.view.nodes().find(node => node.type === f.view.modules.CrossBorderActionsBulkEditor);
  picker.props.onRowsRead([row('PAY_REQUEST', true, true)]); await f.view.flush();
  assert.deepEqual(f.view.nodes().filter(node => node.type === 'li').map(node => node.props.children), ['Pay a payment request']);
  const readonly = await fixture(t, { directory: true, role: 'ASSISTANT' });
  assert.ok(readonly.control('Saved global action allowances'));
  assert.deepEqual(readonly.state.writes, []);
  const empty = await fixture(t, { directory: true, locale: 'fr', state: { rows: [row('PAY_REQUEST', null, false)] } });
  assert.match(empty.view.text(), /Aucune autorisation globale explicite/);
});

test('multi-action selection writes nothing until Apply, then changes only selected global choices', async t => {
  const f = await fixture(t, { bulk: true });
  assert.equal(f.state.reads.length, 0); assert.equal(f.view.button(bulkApply).disabled, true);
  await f.change('Select Pay a payment request', true); await f.change('Select Future backend action', true);
  assert.match(f.view.text(), /3 actions selected/);
  await f.change(bulkChoice, 'allow'); assert.deepEqual(f.state.writes, []);
  await f.view.click(bulkApply);
  assert.deepEqual(f.state.writes, [
    { type: 'global', key, target: null, payload: { enabled: true } },
    { type: 'global', key: 'transactions.cross_border.action.future_backend_action.enabled', target: null, payload: { enabled: true } }
  ]);
  assert.deepEqual(f.state.reads, ['discovery']);
  assert.match(f.view.text(), /Global permission confirmed for 3 actions/); assert.equal(f.view.button(bulkApply).disabled, true);
  assert.deepEqual(f.state.countries, [{ key, countryCode: 'CD', enabled: false }]);
  assert.deepEqual(f.state.accounts, [{ key, accountId: 12, enabled: false }]);
  assert.equal(f.state.rows.find(row => row.featureFlagKey === otherKey).enabled, true);
});

test('bulk domestic uses explicit false, inheritance DELETEs only explicit choices, and selection clearing has no side effects', async t => {
  const f = await fixture(t, { bulk: true });
  await f.view.click('Select all shown'); await f.change(bulkChoice, 'domestic'); await f.view.click(bulkApply);
  assert.equal(f.state.writes.length, 2); assert.ok(f.state.writes.every(write => write.payload.enabled === false));
  await f.change(bulkChoice, 'inherit'); await f.view.click(bulkApply);
  assert.equal(f.state.writes.length, 5); assert.ok(f.state.writes.slice(2).every(write => write.payload === null));
  await f.view.click('Clear selection'); assert.match(f.view.text(), /Choose actions/); assert.equal(f.view.button(bulkApply).disabled, true);
  await f.view.click(bulkApply); assert.equal(f.state.writes.length, 5);
});

test('search selects only matching actions and removing a selection never removes a saved policy', async t => {
  const f = await fixture(t, { bulk: true });
  await f.change('Search actions', 'checkout'); await f.view.click('Select all shown');
  assert.match(f.view.text(), /1 action selected/);
  await f.change('Search actions', 'PAY_REQUEST'); await f.view.click('Select all shown');
  assert.match(f.view.text(), /2 actions selected/);
  f.control('Remove Pay a payment request').onClick(); await f.view.flush(); await f.change(bulkChoice, 'domestic'); await f.view.click(bulkApply);
  assert.deepEqual(f.state.writes, [{ type: 'global', key: otherKey, target: null, payload: { enabled: false } }]);
  assert.equal(f.state.rows[0].enabled, null);
});

test('a bulk request failure stops the sequence, refreshes once and never repeats confirmed updates on a deliberate retry', async t => {
  let reject = true;
  const f = await fixture(t, { bulk: true, write: (state, _type, requested, _target, payload) => {
    if (requested === otherKey && reject) throw failure(429, 'Wait before another update');
    state.rows = state.rows.map(row => row.featureFlagKey === requested ? { ...row, enabled: payload.enabled, effectiveGlobalEnabled: payload.enabled } : row);
  } });
  await f.view.click('Select all shown'); await f.change(bulkChoice, 'domestic'); await f.view.click(bulkApply);
  // The already-domestic third action requires no write.
  assert.deepEqual(f.state.writes.map(write => write.key), [key, otherKey]);
  assert.match(f.view.text(), /Stopped after 1 accepted update/); assert.match(f.view.text(), /Response not confirmed/);
  assert.deepEqual(f.state.reads, ['discovery']);
  reject = false; await f.view.click(bulkApply);
  assert.deepEqual(f.state.writes.map(write => write.key), [key, otherKey, otherKey]);
  assert.match(f.view.text(), /Global permission confirmed for 3 actions/);
});

test('lost responses do not resubmit, and unattempted actions remain visibly pending', async t => {
  const f = await fixture(t, { bulk: true, write: (state, _type, requested, _target, payload) => {
    state.rows = state.rows.map(row => row.featureFlagKey === requested ? { ...row, enabled: payload?.enabled ?? null, effectiveGlobalEnabled: payload?.enabled ?? false } : row);
    throw failure(503, 'Lost response');
  } });
  await f.view.click('Select all shown'); await f.change(bulkChoice, 'inherit'); await f.view.click(bulkApply);
  assert.equal(f.state.writes.length, 1); assert.equal(f.state.writes[0].key, otherKey);
  assert.match(f.view.text(), /Not attempted/); assert.match(f.view.text(), /Current: Inherit/);
  assert.equal(f.state.reads.length, 1);
});

test('failed read-back blocks all further bulk writes until an explicit successful refresh', async t => {
  let broken = true;
  const f = await fixture(t, { bulk: true, read: state => { if (broken) throw failure(502, 'Unavailable'); return state.rows; } });
  await f.change('Select Pay a payment request', true); await f.change(bulkChoice, 'allow'); await f.view.click(bulkApply);
  assert.match(f.view.text(), /Some updates may have been saved/); assert.equal(f.view.button(bulkApply).disabled, true);
  await f.view.click(bulkApply); assert.equal(f.state.writes.length, 1);
  broken = false; await f.view.click('Refresh saved settings');
  assert.match(f.view.text(), /Current settings loaded/); assert.equal(f.view.button(bulkApply).disabled, true);
});

test('bulk writes are sequential, duplicate clicks are locked, and exit stops remaining writes', async t => {
  let release;
  const f = await fixture(t, { bulk: true, write: () => new Promise(resolve => { release = resolve; }) });
  await f.view.click('Select all shown'); await f.change(bulkChoice, 'inherit'); await f.view.click(bulkApply);
  assert.match(f.view.text(), /Saving action 1 of 2/); assert.equal(f.view.button(bulkApply).disabled, true);
  await f.view.click(bulkApply); assert.equal(f.state.writes.length, 1);
  f.view.unmount(); release(); await f.view.flush();
  assert.equal(f.state.writes.length, 1); assert.deepEqual(f.state.reads, []);
});

test('account switching stops a bulk save and clears selections and results from the previous admin', async t => {
  let release;
  const f = await fixture(t, { bulk: true, write: () => new Promise(resolve => { release = resolve; }) });
  await f.view.click('Select all shown'); await f.change(bulkChoice, 'inherit'); await f.view.click(bulkApply);
  f.state.auth = session('ADMIN', 'another-admin'); await f.view.flush(); release(); await f.view.flush();
  assert.equal(f.state.writes.length, 1); assert.deepEqual(f.state.reads, []); assert.match(f.view.text(), /Choose actions/);
  assert.equal(f.control(bulkChoice).value, '');
});

test('bulk permissions enforce admin write roles and retain French labels', async t => {
  for (const role of ['ASSISTANT', 'CUSTOMER']) {
    const f = await fixture(t, { bulk: true, role }); assert.equal(f.control(bulkChoice), undefined); assert.deepEqual(f.state.writes, []);
  }
  const f = await fixture(t, { bulk: true, role: 'SUPER_ADMIN', locale: 'fr-CD' });
  await f.change('Sélectionner Payer une demande de paiement', true);
  await f.change('Autorisation globale des opérations sélectionnées', 'allow'); await f.view.click('Appliquer aux opérations sélectionnées');
  assert.deepEqual(f.state.writes[0].payload, { enabled: true }); assert.match(f.view.text(), /Autorisation globale confirmée pour 2 opérations/);
});

const saveAllowances = 'Save allowed actions';
test('deselecting a saved allowance enables Save even when the remaining checked actions already allow', async t => {
  const f = await fixture(t, { bulk: true, allowances: true, state: { rows: [row('PAY_REQUEST', true, true), row('COMMERCE_CHECKOUT_PAYMENT', true, true), row('FUTURE_BACKEND_ACTION', false, false)] } });
  assert.equal(f.view.button(saveAllowances).disabled, true); assert.deepEqual(f.state.writes, []);
  await f.change('Allow Pay a payment request', false);
  assert.equal(f.view.button(saveAllowances).disabled, false); assert.match(f.view.text(), /1 unsaved change/);
  await f.view.click(saveAllowances);
  assert.deepEqual(f.state.writes, [{ type: 'global', key, target: null, payload: null }]);
  assert.equal(f.control('Allow Pay a payment request').checked, false); assert.equal(f.control('Allow Online checkout').checked, true);
  assert.match(f.view.text(), /Allowed actions saved/); assert.equal(f.view.button(saveAllowances).disabled, true);
  assert.deepEqual(f.state.accounts, [{ key, accountId: 12, enabled: false }]); assert.deepEqual(f.state.countries, [{ key, countryCode: 'CD', enabled: false }]);
});

test('removing the final allowance can be saved and restores inheritance rather than storing false', async t => {
  const f = await fixture(t, { bulk: true, allowances: true, write: (state, _type, requested) => {
    state.rows = state.rows.map(item => item.featureFlagKey === requested ? { ...item, enabled: null, effectiveGlobalEnabled: true } : item);
  } });
  await f.change('Allow Online checkout', false); assert.match(f.view.text(), /0 allowed actions/); assert.equal(f.view.button(saveAllowances).disabled, false);
  await f.view.click(saveAllowances); assert.deepEqual(f.state.writes, [{ type: 'global', key: otherKey, target: null, payload: null }]);
  assert.equal(f.state.rows.find(row => row.featureFlagKey === otherKey).effectiveGlobalEnabled, true); assert.match(f.view.text(), /still be allowed if that policy allows/);
});

test('one save handles added and removed allowances while preserving unchecked domestic-only settings', async t => {
  const f = await fixture(t, { bulk: true, allowances: true });
  await f.change('Allow Pay a payment request', true); await f.change('Allow Online checkout', false); await f.view.click(saveAllowances);
  assert.deepEqual(f.state.writes, [ { type: 'global', key, target: null, payload: { enabled: true } }, { type: 'global', key: otherKey, target: null, payload: null } ]);
  assert.equal(f.control('Allow Pay a payment request').checked, true); assert.equal(f.control('Allow Online checkout').checked, false);
  assert.equal(f.state.rows.find(row => row.action === 'FUTURE_BACKEND_ACTION').enabled, false); assert.equal(f.state.reads.length, 1);
});

test('clearing allowed actions creates no immediate write and saves only removals of explicit allowances', async t => {
  const f = await fixture(t, { bulk: true, allowances: true });
  await f.view.click('Clear allowed actions'); assert.deepEqual(f.state.writes, []); assert.equal(f.view.button(saveAllowances).disabled, false);
  await f.view.click(saveAllowances); assert.deepEqual(f.state.writes, [{ type: 'global', key: otherKey, target: null, payload: null }]);
  assert.equal(f.state.rows.find(row => row.featureFlagKey === key).enabled, null); assert.equal(f.state.rows[2].enabled, false);
});

test('reverting a checkbox change disables Save and searching does not change hidden actions', async t => {
  const f = await fixture(t, { bulk: true, allowances: true });
  await f.change('Allow Online checkout', false); await f.change('Allow Online checkout', true); assert.equal(f.view.button(saveAllowances).disabled, true);
  await f.change('Search allowed actions', 'PAY_REQUEST'); await f.view.click('Select all shown'); await f.view.click(saveAllowances);
  assert.deepEqual(f.state.writes, [{ type: 'global', key, target: null, payload: { enabled: true } }]); assert.equal(f.state.rows[1].enabled, true);
});

test('a concurrent allowance on an untouched action is retained when a pending removal is saved', async t => {
  const f = await fixture(t, { bulk: true, allowances: true });
  await f.change('Allow Online checkout', false);
  f.state.rows = f.state.rows.map(row => row.action === 'FUTURE_BACKEND_ACTION' ? { ...row, enabled: true, effectiveGlobalEnabled: true } : row);
  f.props.rows = structuredClone(f.state.rows); await f.view.flush();
  assert.equal(f.control('Allow Future backend action').checked, true); await f.view.click(saveAllowances);
  assert.deepEqual(f.state.writes, [{ type: 'global', key: otherKey, target: null, payload: null }]); assert.equal(f.state.rows[2].enabled, true);
});

test('an uncertain removal is not replayed and a failed read-back requires a refresh', async t => {
  let broken = true;
  const f = await fixture(t, { bulk: true, allowances: true, write: (state, _type, requested) => {
    state.rows = state.rows.map(row => row.featureFlagKey === requested ? { ...row, enabled: null, effectiveGlobalEnabled: false } : row); throw failure(503, 'Lost response');
  }, read: state => { if (broken) throw failure(502, 'Read unavailable'); return state.rows; } });
  await f.change('Allow Online checkout', false); await f.view.click(saveAllowances); assert.equal(f.state.writes.length, 1); assert.equal(f.view.button(saveAllowances).disabled, true);
  await f.view.click(saveAllowances); assert.equal(f.state.writes.length, 1);
  broken = false; await f.view.click('Refresh saved settings'); assert.equal(f.control('Allow Online checkout').checked, false); assert.equal(f.view.button(saveAllowances).disabled, true); assert.equal(f.state.writes.length, 1);
});

test('the main checklist edits saved allowances while bulk and individual controls remain collapsed', async t => {
  const f = await fixture(t, { directory: true });
  const editors = f.view.nodes().filter(node => node.type === f.view.modules.CrossBorderActionsBulkEditor);
  assert.equal(editors[0].props.editAllowances, true); assert.equal(editors[1].props.editAllowances, undefined);
  assert(f.view.nodes().filter(node => node.type === 'details').every(node => !node.props.open));
});

test('French allowance removal uses the canonical key and the same DELETE-only behavior', async t => {
  const f = await fixture(t, { bulk: true, allowances: true, role: 'SUPER_ADMIN', locale: 'fr-CD' });
  await f.change('Autoriser Paiement en ligne', false); assert.equal(f.view.button('Enregistrer les opérations autorisées').disabled, false);
  await f.view.click('Enregistrer les opérations autorisées'); assert.deepEqual(f.state.writes, [{ type: 'global', key: otherKey, target: null, payload: null }]); assert.match(f.view.text(), /Opérations autorisées enregistrées/);
});

test('allowance planning rejects unknown actions and never converts an unrelated domestic rule into inheritance', async () => {
  const h = await load('lib/cross-border-policy.js'), rows = [row('PAY_REQUEST', true, true), row('COMMERCE_CHECKOUT_PAYMENT', false, false)];
  assert.deepEqual(h.crossBorderAllowanceChanges(rows, { [key]: false, [otherKey]: false }).map(row => [row.featureFlagKey, row.choice]), [[key, 'inherit']]);
  assert.throws(() => h.crossBorderAllowanceChanges(rows, { unknown: false })); assert.throws(() => h.crossBorderAllowanceChanges(rows, { [key]: 'false' }));
});

test('verification notices another admin changing a selected action that originally needed no update', async t => {
  const f = await fixture(t, { bulk: true, write: (state, _type, requested) => {
    state.rows = state.rows.map(row => row.featureFlagKey === requested ? { ...row, enabled: true, effectiveGlobalEnabled: true } : row.featureFlagKey === otherKey ? { ...row, enabled: false, effectiveGlobalEnabled: false } : row);
  } });
  await f.change('Select Pay a payment request', true);
  await f.change(bulkChoice, 'allow'); await f.view.click(bulkApply);
  assert.equal(f.state.writes.length, 1); assert.match(f.view.text(), /saved choices changed or could not be verified/);
  assert.doesNotMatch(f.view.text(), /Global permission confirmed/); assert.equal(f.view.button(bulkApply).disabled, false);
});
