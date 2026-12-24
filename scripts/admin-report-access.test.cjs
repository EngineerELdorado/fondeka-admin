const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent } = require('./helpers/component-harness.cjs');
const helpers = import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(__dirname, '../lib/admin-report-access.js'), 'utf8')).toString('base64'));
const full = { restricted: false, billProductIds: [], permissions: [], version: null };
const restricted = permissions => ({ restricted: true, billProductIds: [9], permissions, version: 0 });

async function layout(t, options = {}) {
  const h = await helpers, redirects = [];
  const state = { path: options.path || '/dashboard/partner-reports', profile: { id: 2, role: 'ADMIN', enableRegulatorMode: false, reportAccess: options.access || restricted(['TRANSACTIONS', 'SALES_SUMMARY']) } };
  const router = { replace: url => redirects.push(url) };
  const session = { tokens: { accessToken: { payload: { 'cognito:groups': ['ADMIN'] } } } };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/layout.js'), { props: { children: 'private-page-content' }, modules: {
      '@/components/SupportAlerts': { SupportAlertsProvider: 'support-provider', SupportBadge: 'support-badge', SupportBell: 'support-bell' },
      '@/lib/support.mjs': await import('../lib/support.mjs'),
    'next/link': { __esModule: true, default: 'a' }, 'next/navigation': { usePathname: () => state.path, useRouter: () => router },
    '@/contexts/AuthContext': { PreservedAdminPresentation: 'div', useAuth: () => ({ isAuthenticated: true, initialized: true, loading: false, refreshSession() {}, logout() {}, adminProfile: state.profile, enableRegulatorMode: false, session }) },
    '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en', t: key => key }) },
    '@/contexts/DashboardNavigationContext': { DashboardNavigationContext: { Provider: 'navigation-provider' } },
    '@/components/RegulatorPresentation': { RegulatorRouteBoundary: 'div' }, '@/lib/regulator-presentation': { isRegulatorRestrictedRoute: () => false },
    '@/lib/business-api-sandbox': { canReadSandboxHistory: () => false }, '@/lib/admin-report-access': h, './navigation.module.css': { __esModule: true, default: {} }
  } }); t.after(() => view.unmount()); await view.flush(); return { view, state, redirects };
}

test('restricted report profiles are validated and missing or unknown grants fail closed', async () => {
  const h = await helpers;
  assert.equal(h.reportAccessReady({ reportAccess: full }), true);
  assert.equal(h.reportAccessReady({ role: 'ASSISTANT', reportAccess: restricted(['TRANSACTIONS']) }), true);
  const missingVersion = restricted(['TRANSACTIONS']); delete missingVersion.version;
  for (const access of [missingVersion, { ...restricted(['TRANSACTIONS']), version: -1 }, { ...restricted(['TRANSACTIONS']), version: null }, { ...restricted(['TRANSACTIONS']), billProductIds: [9, 9] }]) assert.equal(h.reportAccessReady({ role: 'ADMIN', reportAccess: access }), false);
  for (const role of ['SUPER_ADMIN', 'STAFF', undefined]) assert.equal(h.reportAccessReady({ role, reportAccess: restricted(['TRANSACTIONS']) }), false);
  for (const access of [undefined, restricted([]), { ...restricted(['TRANSACTIONS']), billProductIds: [] }, restricted(['REVENUE'])]) assert.equal(h.reportAccessReady({ reportAccess: access }), false);
  assert.equal(h.reportRouteAllowed('/dashboard/transactions', restricted(['TRANSACTIONS'])), false);
  assert.equal(h.reportRouteAllowed('/dashboard/partner-transactions/export', restricted(['TRANSACTIONS'])), false);
});

test('restricted navigation exposes only granted reports despite a broad Cognito admin role', async t => {
  const f = await layout(t);
  const hrefs = f.view.nodes().filter(n => n.type === 'a').map(n => n.props.href);
  assert.ok(hrefs.includes('/dashboard/partner-reports')); assert.ok(hrefs.includes('/dashboard/partner-transactions'));
  assert.ok(hrefs.every(href => ['/dashboard/partner-reports', '/dashboard/partner-transactions'].includes(href)));
  assert.match(f.view.text(), /private-page-content/); assert.doesNotMatch(f.view.text(), /Revenue reports|Provider tokens|Customer service inbox/);
});

test('direct links to general admin pages do not mount their contents', async t => {
  const f = await layout(t, { path: '/dashboard/transactions' });
  assert.doesNotMatch(f.view.text(), /private-page-content/); assert.ok(f.redirects.includes('/dashboard/partner-transactions'));
  f.state.profile = { ...f.state.profile, reportAccess: restricted(['TRANSACTIONS']) }; await f.view.flush();
  assert.ok(f.redirects.includes('/dashboard/partner-transactions'));
  const hrefs = f.view.nodes().filter(n => n.type === 'a').map(n => n.props.href);
  assert.ok(hrefs.every(href => href === '/dashboard/partner-transactions'));
});

test('a removed report permission removes its content and links without a new login', async t => {
  const f = await layout(t, { path: '/dashboard/partner-transactions' }); assert.match(f.view.text(), /private-page-content/);
  f.state.profile = { ...f.state.profile, reportAccess: restricted(['SALES_SUMMARY']) }; await f.view.flush();
  assert.doesNotMatch(f.view.text(), /private-page-content/); assert.ok(f.redirects.includes('/dashboard/partner-reports'));
});

test('missing access metadata hides navigation and protected pages', async t => {
  const f = await layout(t); f.state.profile = { ...f.state.profile, reportAccess: undefined }; await f.view.flush();
  assert.match(f.view.text(), /access settings are unavailable/); assert.doesNotMatch(f.view.text(), /private-page-content/);
  assert.equal(f.view.nodes().filter(n => n.type === 'a').length, 0);
});

test('French restricted navigation uses the same restricted destinations', async t => {
  const f = await layout(t, { locale: 'fr' }); assert.match(f.view.text(), /Rapports de ventes/);
  assert.doesNotMatch(f.view.text(), /layout.nav.overview/);
});

async function report(t, kind, access = restricted(['TRANSACTIONS', 'SALES_SUMMARY']), locale = 'en', options = {}) {
  const calls = [], refreshes = [];
  const state = { profile: { id: 2, role: 'ADMIN', reportAccess: access } };
  const api = { partnerReports: {
    products: async () => options.products ? options.products(state) : (state.profile.reportAccess?.billProductIds || [9]).map(id => ({ id, displayName: id === 9 ? 'REGIDESO' : 'Other product', code: 'PRODUCT' })),
    summary: async query => { calls.push({ kind: 'summary', query: String(query) }); if (options.read) return options.read(query, state); return { sales: [{ billProductId: 9, billProductName: 'REGIDESO', currency: 'USD', transactions: 3, completed: 1, pending: 1, failed: 1, refunded: 0, canceled: 0, salesAmount: '100.123456789012345678', internalFeeAmount: '99999', netRevenue: 'secret' }] }; },
    transactions: async query => { calls.push({ kind: 'transactions', query: String(query) }); if (options.read) return options.read(query, state); return { page: Number(query.get('page')), size: 20, totalElements: 21, totalPages: 2, content: [{ id: 1, reference: 'TX1', billProductId: 9, billProductName: 'REGIDESO', createdAt: '2025-01-01T10:00:00Z', updatedAt: '2025-01-02T10:00:00Z', refunded: true, accountNumber: 'METER-1', invoiceId: 'INVOICE-1', amount: '100.123456789012345678', currency: 'USD', status: 'COMPLETED', internalFeeAmount: '99999', customerEmail: 'hidden@example.test', netRevenue: 'secret' }] }; }
  } };
  const view = await mountComponent(path.join(__dirname, '../components/PartnerReports.js'), { props: { kind }, modules: {
    '@/lib/api': { api }, '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: state.profile, refreshAdminProfile: () => refreshes.push('profile'), refreshSession: () => refreshes.push('session') }) },
    '@/contexts/LocaleContext': { useLocale: () => ({ locale }) }, '@/lib/admin-report-access': await helpers
  } }); t.after(() => view.unmount()); await view.flush(); return { view, calls, state, refreshes };
}

test('sales reports preserve amount precision and render no internal financial fields', async t => {
  const f = await report(t, 'summary'); assert.match(f.view.text(), /REGIDESO/); assert.match(f.view.text(), /100\.123456789012345678/);
  assert.doesNotMatch(f.view.text(), /99999|secret|Net revenue|Internal fee/); assert.equal(f.calls[0].kind, 'summary');
});

test('transaction pages show safe bill information, paginate, and apply server-side filters', async t => {
  const f = await report(t, 'transactions'); assert.match(f.view.text(), /METER-1/); assert.match(f.view.text(), /INVOICE-1/);
  assert.match(f.view.text(), /Updated/); assert.match(f.view.text(), /COMPLETED/); assert.match(f.view.text(), /Yes/);
  assert.equal(f.view.nodes().find(node => node.type === 'details').props.open, undefined);
  assert.doesNotMatch(f.view.text(), /hidden@example|99999|secret/);
  await f.view.click('Next'); assert.equal(new URLSearchParams(f.calls.at(-1).query).get('page'), '1');
  f.view.nodes().find(n => n.props['aria-label'] === 'Bill product').props.onChange({ target: { value: '9' } }); await f.view.flush();
  f.view.nodes().find(n => n.type === 'form').props.onSubmit({ preventDefault() {} }); await f.view.flush();
  assert.equal(new URLSearchParams(f.calls.at(-1).query).get('billProductId'), '9'); assert.equal(new URLSearchParams(f.calls.at(-1).query).get('page'), '0');
});

test('a scope change hides prior products and ignores a late report from the previous grants', async t => {
  let releaseOld;
  const f = await report(t, 'summary', restricted(['SALES_SUMMARY']), 'en', {
    read: (_, state) => state.profile.reportAccess.billProductIds[0] === 9 ? new Promise(resolve => { releaseOld = resolve; })
      : { sales: [{ billProductId: 10, billProductName: 'Assigned product ten', currency: 'CDF', transactions: 1, completed: 1, salesAmount: '4000.123456789' }] }
  });
  f.state.profile = { ...f.state.profile, reportAccess: { ...restricted(['SALES_SUMMARY']), billProductIds: [10], version: 1 } };
  await f.view.flush(); assert.match(f.view.text(), /Assigned product ten/);
  releaseOld({ sales: [{ billProductId: 9, billProductName: 'Private old product', salesAmount: '999999' }] });
  await f.view.flush(); assert.doesNotMatch(f.view.text(), /Private old product|999999|REGIDESO/);
});

test('changing product access clears an obsolete product filter before the next request', async t => {
  const f = await report(t, 'summary', restricted(['SALES_SUMMARY']), 'en', { read: () => ({ sales: [] }) });
  f.view.nodes().find(node => node.props['aria-label'] === 'Bill product').props.onChange({ target: { value: '9' } }); await f.view.flush();
  f.view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); await f.view.flush();
  assert.equal(new URLSearchParams(f.calls.at(-1).query).get('billProductId'), '9');
  f.state.profile = { ...f.state.profile, reportAccess: { ...restricted(['SALES_SUMMARY']), billProductIds: [10], version: 1 } };
  await f.view.flush(); assert.equal(new URLSearchParams(f.calls.at(-1).query).has('billProductId'), false);
});

test('malformed report pages and out-of-scope catalogues are unavailable rather than displayed', async t => {
  const catalog = await report(t, 'summary', restricted(['SALES_SUMMARY']), 'en', { products: () => [{ id: 99, displayName: 'Out of scope product' }] });
  assert.match(catalog.view.text(), /does not match/); assert.doesNotMatch(catalog.view.text(), /Out of scope product|100\.123456789/);
  const page = await report(t, 'transactions', restricted(['TRANSACTIONS']), 'en', { read: () => ({ content: [], totalPages: 1 }) });
  assert.match(page.view.text(), /page could not be read/);
});

test('invalid access metadata causes no report request, and permission errors refresh the profile', async t => {
  const denied = await report(t, 'summary', { restricted: false, permissions: [], billProductIds: [] });
  assert.equal(denied.calls.length, 0); assert.match(denied.view.text(), /not included/);
  const forbidden = await report(t, 'summary', restricted(['SALES_SUMMARY']), 'en', { read: () => { throw Object.assign(new Error('Report permission removed'), { status: 403 }); } });
  assert.deepEqual(forbidden.refreshes, ['profile']); assert.match(forbidden.view.text(), /Report permission removed/);
});

test('reporting timezone accepts IANA zones and rejects invalid input before another read', async t => {
  const f = await report(t, 'summary');
  const zone = () => f.view.nodes().find(node => node.props['aria-label'] === 'Timezone').props;
  const apply = () => f.view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
  zone().onChange({ target: { value: 'Asia/Tokyo' } }); await f.view.flush(); apply(); await f.view.flush();
  assert.equal(new URLSearchParams(f.calls.at(-1).query).get('timezone'), 'Asia/Tokyo');
  const before = f.calls.length; zone().onChange({ target: { value: 'Invalid/Timezone' } }); await f.view.flush(); apply(); await f.view.flush();
  assert.equal(f.calls.length, before); assert.match(f.view.text(), /valid IANA timezone/);
});

test('partner report API reads use no-store authentication and keep a 403 available for profile recovery', async t => {
  const originalFetch = global.fetch, originalWindow = global.window;
  t.after(() => { global.fetch = originalFetch; if (originalWindow === undefined) delete global.window; else global.window = originalWindow; });
  const { api } = await import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(__dirname, '../lib/api.js'), 'utf8')).toString('base64'));
  api.setAuthToken('synthetic-admin-token'); const requests = [], events = [];
  global.window = { dispatchEvent: event => events.push(event) };
  global.fetch = async (url, init) => { requests.push({ url, init }); return Response.json({}); };
  await api.partnerReports.products(); await api.partnerReports.transactions({ page: 0 }); await api.partnerReports.summary({ timezone: 'UTC' }); await api.partnerReports.transaction(8);
  assert.equal(requests.length, 4);
  for (const request of requests) { assert.equal(request.init.cache, 'no-store'); assert.equal(request.init.headers.Authorization, 'Bearer synthetic-admin-token'); }
  global.fetch = async () => Response.json({ message: 'Access changed' }, { status: 403 });
  await assert.rejects(api.partnerReports.products(), error => error.status === 403); assert.deepEqual(events, []);
});

test('ungranted reports do not send a request and reports are localized in French', async t => {
  const denied = await report(t, 'summary', restricted(['TRANSACTIONS'])); assert.equal(denied.calls.length, 0); assert.match(denied.view.text(), /not included/);
  const fr = await report(t, 'summary', restricted(['SALES_SUMMARY']), 'fr'); assert.match(fr.view.text(), /Rapports de ventes/); assert.match(fr.view.text(), /Chaque devise/);
});

test('creating a restricted admin sends the selected grants in the single creation request', async t => {
  const calls = [];
  const api = { admins: { list: async () => [], create: async input => { calls.push(input); } }, partnerReports: { products: async () => [{ id: 9, code: 'REGIDESO', displayName: 'REGIDESO' }, { id: 10, code: 'CANAL_PLUS_RWANDA', displayName: 'Canal+ Rwanda' }] } };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/admins/page.js'), { modules: {
    'next/link': { __esModule: true, default: 'a' }, '@/lib/api': { api }, '@/components/DataTable': { DataTable: 'table' },
    '@/contexts/AuthContext': { useAuth: () => ({ session: { tokens: { accessToken: { payload: { 'cognito:groups': ['SUPER_ADMIN'] } } } }, refreshAdminProfile() {} }) }
  } }); t.after(() => view.unmount()); await view.flush(); await view.click('Add admin');
  const input = id => view.nodes().find(n => n.props.id === id).props;
  for (const [id, value] of Object.entries({ firstName: 'Partner', lastName: 'Reader', email: 'partner@example.test', phoneNumber: '+243812345678', role: 'ASSISTANT' })) { input(id).onChange({ target: { value } }); await view.flush(); }
  const check = (label, checked) => view.nodes().find(n => n.props['aria-label'] === label).props.onChange({ target: { checked } });
  check('Limit admin to selected reports', true); await view.flush(); await view.click('Create'); assert.equal(calls.length, 0);
  check('Allow REGIDESO', true); await view.flush(); check('Allow sales summaries', false); await view.flush(); await view.click('Create');
  assert.equal(calls.length, 1); assert.deepEqual(calls[0].reportAccess, { restricted: true, billProductIds: [9], permissions: ['TRANSACTIONS'], version: null });
  assert.equal(calls[0].role, 'ASSISTANT'); assert.equal(calls[0].email, 'partner@example.test');
});

async function adminEditor(t, options = {}) {
  const state = { row: { id: 8, role: 'ASSISTANT', firstName: 'Partner', lastName: 'Reader', email: 'partner@example.test', phoneNumber: '+243812345678', reportAccess: restricted(['TRANSACTIONS', 'SALES_SUMMARY']) } };
  const writes = [];
  const api = { admins: {
    list: async () => [state.row], get: async () => state.row,
    update: async (id, payload) => { writes.push({ id, payload }); if (options.update) return options.update(id, payload, state, writes); return { ...state.row, ...payload }; }
  }, partnerReports: { products: async () => [{ id: 9, displayName: 'REGIDESO' }] } };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/admins/page.js'), { modules: {
    'next/link': { __esModule: true, default: 'a' }, '@/lib/api': { api }, '@/components/DataTable': { DataTable: 'table' },
    '@/contexts/AuthContext': { useAuth: () => ({ session: { tokens: { accessToken: { payload: { 'cognito:groups': [options.role || 'SUPER_ADMIN'] } } } }, refreshAdminProfile() {} }) }
  } }); t.after(() => view.unmount()); await view.flush();
  const table = view.nodes().find(node => node.type === 'table').props;
  table.columns.find(column => column.key === 'actions').render(state.row).props.children.find(node => node.props?.children === 'Edit').props.onClick();
  await view.flush();
  const check = (label, checked) => view.nodes().find(node => node.props['aria-label'] === label).props.onChange({ target: { checked } });
  return { view, state, writes, check };
}

test('admin access edits keep their version and require an explicit reload after a conflict', async t => {
  const f = await adminEditor(t, { update: (_, payload, state, writes) => {
    if (writes.length === 1) { state.row = { ...state.row, reportAccess: { ...restricted(['SALES_SUMMARY']), version: 1 } }; throw Object.assign(new Error('Report access changed. Reload this admin before saving.'), { status: 409 }); }
    return { ...state.row, ...payload };
  } });
  f.check('Allow sales summaries', false); await f.view.flush(); await f.view.click('Save');
  assert.equal(f.writes[0].payload.reportAccess.version, 0); assert.deepEqual(f.writes[0].payload.reportAccess.permissions, ['TRANSACTIONS']);
  assert.match(f.view.text(), /Report access changed/); assert.equal(f.writes.length, 1);
  await f.view.click('Reload saved admin'); f.check('Allow transactions', true); await f.view.flush(); await f.view.click('Save');
  assert.equal(f.writes[1].payload.reportAccess.version, 1); assert.deepEqual(new Set(f.writes[1].payload.reportAccess.permissions), new Set(['TRANSACTIONS', 'SALES_SUMMARY']));
});

test('ordinary admin edits preserve scope by omitting report access', async t => {
  const f = await adminEditor(t, { role: 'ADMIN' });
  assert.equal(f.view.nodes().some(node => node.props['aria-label'] === 'Limit admin to selected reports'), false);
  const phone = f.view.nodes().find(node => node.props.id === 'phoneNumber').props;
  phone.onChange({ target: { value: '+243899999999' } }); await f.view.flush(); await f.view.click('Save');
  assert.equal(f.writes[0].payload.phoneNumber, '+243899999999'); assert.equal(Object.hasOwn(f.writes[0].payload, 'reportAccess'), false);
});
