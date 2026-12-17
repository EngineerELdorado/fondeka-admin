const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent } = require('./helpers/component-harness.cjs');

const root = path.join(__dirname, '..');
const load = file => import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64')}`);
const key = 'bill_payments.receipt_document.enabled';
const resource = enabled => ({ key, enabled, disabledBehavior: 'ACCEPT_AND_QUEUE', clientPresentation: 'HIDE' });
const session = (role, sub = 'admin-1') => ({ tokens: { accessToken: { payload: { sub, 'cognito:groups': [role] } } } });
const failure = (status, message = 'Backend validation failed') => Object.assign(new Error(message), { status });

async function fixture(t, options = {}) {
  const state = { enabled: options.enabled ?? false, reads: 0, writes: [], auth: session(options.role || 'ADMIN'), locale: options.locale || 'en', ...options.state };
  const api = { featureFlags: {
    get: async requested => { assert.equal(requested, key); const number = ++state.reads; if (state.readError) throw state.readError; return options.read ? options.read(state, number) : resource(state.enabled); },
    update: async (requested, body) => { assert.equal(requested, key); state.writes.push(structuredClone(body)); if (options.write) return options.write(state, body); state.enabled = body.enabled; return resource(state.enabled); }
  } };
  const view = await mountComponent(path.join(root, 'components/BillReceiptDocumentsPanel.js'), { props: {}, modules: {
    '@/lib/api': { api }, '@/contexts/AuthContext': { useAuth: () => ({ session: state.auth }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: state.locale }) }
  } });
  t.after(() => view.unmount()); await view.flush();
  const control = () => view.nodes().find(node => node.props.role === 'switch')?.props;
  const toggle = async enabled => { control().onChange({ target: { checked: enabled } }); await view.flush(); };
  return { state, view, control, toggle };
}

test('receipt transport uses authenticated no-store GET/PUT and only the enabled Boolean; forbidden reads/writes preserve the session', async t => {
  const previousFetch = global.fetch, previousWindow = global.window, previousBase = process.env.NEXT_PUBLIC_ADMIN_API_BASE;
  t.after(() => { global.fetch = previousFetch; if (previousWindow === undefined) delete global.window; else global.window = previousWindow; if (previousBase === undefined) delete process.env.NEXT_PUBLIC_ADMIN_API_BASE; else process.env.NEXT_PUBLIC_ADMIN_API_BASE = previousBase; });
  process.env.NEXT_PUBLIC_ADMIN_API_BASE = 'https://backend.example/admin-api/';
  const source = readFileSync(path.join(root, 'lib/api.js'), 'utf8');
  const { api } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}#bill-receipts`);
  api.setAuthToken('synthetic-admin-token');
  const calls = [], events = []; global.window = { dispatchEvent: event => events.push(event.type) };
  global.fetch = async (url, init) => { calls.push({ url, ...init }); return Response.json(resource(false)); };
  await api.featureFlags.get(key);
  await api.featureFlags.update(key, { enabled: false, disabledMessageEn: 'irrelevant', disabledBehavior: 'ACCEPT_AND_QUEUE', clientPresentation: 'HIDE' });
  assert.equal(calls[0].url, `https://backend.example/admin-api/feature-flags/${key}`);
  assert.equal(calls[0].body, undefined); assert.equal(calls[1].method, 'PUT'); assert.deepEqual(JSON.parse(calls[1].body), { enabled: false });
  for (const call of calls) { assert.equal(call.cache, 'no-store'); assert.equal(call.headers.Authorization, 'Bearer synthetic-admin-token'); }
  global.fetch = async () => Response.json({ message: 'Not allowed' }, { status: 403 });
  await assert.rejects(api.featureFlags.get(key), err => err.status === 403 && err.message === 'Not allowed');
  await assert.rejects(api.featureFlags.update(key, { enabled: true }), err => err.status === 403);
  assert.deepEqual(events, []);
});

test('a pending read shows loading without a fabricated toggle; a saved false remains false and only receipt controls appear', async t => {
  let release;
  const f = await fixture(t, { read: () => new Promise(resolve => { release = resolve; }) });
  assert.equal(f.control(), undefined); assert.match(f.view.text(), /Loading/); assert.equal(f.state.writes.length, 0);
  release(resource(false)); await f.view.flush();
  assert.equal(f.control().checked, false); assert.match(f.view.text(), /Disabled/);
  assert.equal(f.view.nodes().some(node => ['select', 'textarea'].includes(node.type)), false);
  assert.doesNotMatch(f.view.text(), /Delete|Disabled behavior|Queue policy/);
});

test('unavailable, forbidden and malformed reads never invent the enabled default and can be retried', async t => {
  for (const error of [failure(404, 'Not deployed'), failure(403, 'Read denied')]) {
    const f = await fixture(t, { state: { readError: error } });
    assert.equal(f.control(), undefined); assert.match(f.view.text(), new RegExp(error.message));
    f.state.readError = null; f.state.enabled = true; await f.view.click('Retry'); assert.equal(f.control().checked, true);
  }
  for (const value of [null, { key, enabled: 'false' }, { key: 'another.flag', enabled: true }]) {
    const f = await fixture(t, { read: () => value }); assert.equal(f.control(), undefined); assert.match(f.view.text(), /valid receipt document setting/);
  }
});

test('both mutation roles can toggle, readers cannot, and the returned saved value is authoritative', async t => {
  for (const role of ['ADMIN', 'SUPER_ADMIN']) {
    const f = await fixture(t, { role, enabled: true }); await f.toggle(false);
    assert.deepEqual(f.state.writes, [{ enabled: false }]); assert.equal(f.control().checked, false); assert.match(f.view.text(), /Receipt document setting saved/);
  }
  for (const role of ['ASSISTANT', 'STAFF', 'CUSTOMER']) {
    const f = await fixture(t, { role }); assert.equal(f.control(), undefined); assert.match(f.view.text(), /Read only/); assert.equal(f.state.writes.length, 0);
  }
  const f = await fixture(t, { write: () => resource(false) }); await f.toggle(true); assert.equal(f.control().checked, false);
});

test('an in-flight save locks repeat events and keeps the confirmed switch until the response arrives', async t => {
  let release;
  const f = await fixture(t, { write: () => new Promise(resolve => { release = resolve; }) });
  const original = f.control(); original.onChange({ target: { checked: true } }); original.onChange({ target: { checked: true } }); await f.view.flush();
  assert.equal(f.state.writes.length, 1); assert.equal(f.control().checked, false); assert.equal(f.control().disabled, true); assert.match(f.view.text(), /Saving/);
  release(resource(true)); await f.view.flush(); assert.equal(f.control().checked, true); assert.equal(f.control().disabled, false);
});

test('definite validation or permission failures retain the saved value without a second write or an optimistic success', async t => {
  for (const status of [400, 403]) {
    const f = await fixture(t, { enabled: true, write: () => { throw failure(status, 'Change rejected'); } }); await f.toggle(false);
    assert.equal(f.control().checked, true); assert.match(f.view.text(), /Change rejected/); assert.doesNotMatch(f.view.text(), /setting saved/);
    assert.equal(f.state.reads, 1); assert.equal(f.state.writes.length, 1);
    if (status === 403) assert.equal(f.control().disabled, true);
  }
});

test('a lost response or server error re-reads the saved state once and never repeats the PUT', async t => {
  for (const status of [undefined, 408, 503]) {
    const f = await fixture(t, { write: (state, body) => { state.enabled = body.enabled; throw failure(status, 'Response lost'); } });
    await f.toggle(true); assert.equal(f.control().checked, true); assert.match(f.view.text(), /Receipt document setting saved/);
    assert.equal(f.state.reads, 2); assert.equal(f.state.writes.length, 1);
  }
  const f = await fixture(t, { write: () => { throw failure(undefined, 'Network lost'); } }); await f.toggle(true);
  assert.equal(f.control().checked, false); assert.match(f.view.text(), /save could not be confirmed/); assert.equal(f.state.writes.length, 1);
});

test('a malformed success is reconciled through GET instead of inventing a saved Boolean', async t => {
  const f = await fixture(t, { write: (state, body) => { state.enabled = body.enabled; return { enabled: null }; } });
  await f.toggle(true); assert.equal(f.control().checked, true); assert.equal(f.state.reads, 2); assert.equal(f.state.writes.length, 1);
});

test('if recovery also fails, further changes remain blocked until an explicit successful read', async t => {
  const f = await fixture(t, { write: state => { state.enabled = true; state.readError = failure(503, 'Read unavailable'); throw failure(undefined, 'Response lost'); } });
  const original = f.control(); await f.toggle(true);
  assert.equal(f.control(), undefined); assert.match(f.view.text(), /save outcome is unknown/); assert.match(f.view.text(), /Last confirmed setting:\s*Disabled/);
  original.onChange({ target: { checked: true } }); await f.view.flush(); assert.equal(f.state.writes.length, 1);
  f.state.readError = null; await f.view.click('Retry'); assert.equal(f.control().checked, true); assert.equal(f.state.writes.length, 1);
});

test('refresh and reopening read a new admin choice; late responses cannot overwrite a different signed-in session', async t => {
  const f = await fixture(t); f.state.enabled = true; await f.view.click('Refresh'); assert.equal(f.control().checked, true);
  f.view.unmount(); const reopened = await fixture(t, { enabled: false }); assert.equal(reopened.control().checked, false);
  let release;
  const g = await fixture(t, { read: (_state, number) => number === 1 ? new Promise(resolve => { release = resolve; }) : resource(false) });
  g.state.auth = session('ADMIN', 'admin-2'); await g.view.flush(); assert.equal(g.control().checked, false);
  release(resource(true)); await g.view.flush(); assert.equal(g.control().checked, false); assert.equal(g.state.reads, 2);
});

test('French UI uses the documented labels and saved confirmation', async t => {
  const f = await fixture(t, { locale: 'fr-CD' });
  assert.equal(f.control()['aria-label'], 'Documents des paiements de factures'); assert.match(f.view.text(), /Désactivé/);
  await f.toggle(true); assert.match(f.view.text(), /Paramètre des documents de reçu enregistré\./); assert.match(f.view.text(), /Activé/);
});

test('the feature settings screen mounts one dedicated receipt panel instead of a generic override/delete row', async t => {
  const state = { writes: [] };
  const view = await mountComponent(path.join(root, 'app/(dashboard)/dashboard/feature-flags/page.js'), { props: {}, modules: {
    '@/lib/api': { api: { featureFlags: { list: async () => [resource(true), { key: 'transactions.cross_border.enabled', enabled: false }, { key: 'transactions.cross_border.action.pay_request.enabled', enabled: true }, { key: 'another.flag', enabled: true }], update: async (...args) => { state.writes.push(args); } }, cryptoProducts: { list: async () => [] } } },
    '@/contexts/LocaleContext': { useLocale: () => ({ t: value => value }) }, '@/contexts/AuthContext': { useAuth: () => ({ session: session('ADMIN'), enableRegulatorMode: false }) },
    '@/components/CountrySelect': { CountrySelect: 'country-select' }, '@/components/RegulatorPresentation': { PresentationSelect: 'select', NonRegulatorContent: 'content', PresentationLink: 'a', RegulatorField: 'field' },
    '@/lib/regulator-presentation': { isRegulatorRestrictedService: () => false, isRegulatorRestrictedRecord: () => false },
    '@/components/BusinessApiLivePaymentsPanel': { __esModule: true, default: 'api-payments-panel' }, '@/components/BusinessApiMobileMoneyCountriesPanel': { __esModule: true, default: 'api-countries-panel' },
    '@/components/resellers/CardVisibilityPanel': { __esModule: true, default: 'reseller-panel' }, '@/components/BillReceiptDocumentsPanel': { __esModule: true, default: 'receipt-documents-panel', BILL_RECEIPT_DOCUMENT_FLAG_KEY: key },
    '@/components/SupportBrandingControl': { __esModule: true, default: 'support-branding-control' }, '@/components/CrossBorderActionsPanel': { InternationalTransactionsSettings: 'international-policy-panel' },
    '@/lib/cross-border-policy': await load('lib/cross-border-policy.js'),
    '@/lib/feature-flags-workspace': await load('lib/feature-flags-workspace.js'), './feature-flags.module.css': new Proxy({}, { get: (_v, name) => String(name) })
  } });
  t.after(() => view.unmount()); await view.flush();
  assert.equal(view.nodes().filter(node => node.type === 'receipt-documents-panel').length, 1);
  assert.equal(view.nodes().filter(node => node.type === 'international-policy-panel').length, 1);
  assert.doesNotMatch(view.text(), /transactions\.cross_border\./);
  assert.doesNotMatch(view.text(), /bill_payments\.receipt_document\.enabled/); assert.match(view.text(), /another\.flag/); assert.equal(state.writes.length, 0);
  view.nodes().find(node => node.props.id === 'flagKey').props.onChange({ target: { value: 'transactions.cross_border.enabled' } }); await view.flush();
  assert.match(view.text(), /Manage international transactions above/); assert.equal(view.nodes().some(node => node.props.id === 'draftDisabledBehavior'), false);
  assert.equal(view.nodes().some(node => node.props.id === 'draftDisabledMessageEn'), false); assert.equal(state.writes.length, 0);
});
