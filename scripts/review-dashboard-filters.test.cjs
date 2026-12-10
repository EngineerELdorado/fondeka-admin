const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { mountComponent } = require('./helpers/date-filter-modules.cjs');
const walk = node => Array.isArray(node) ? node.flatMap(walk) : node?.props ? [node, ...walk(node.props.children)] : [];
const text = node => Array.isArray(node) ? node.map(text).join('') : node?.props ? text(node.props.children) : node == null || typeof node === 'boolean' ? '' : String(node);
const scoped = () => ({ reviewScope: { version: 1, excludedCountryCodes: ['RW'], includedPaymentMethodCountryCodes: ['CD'], includedServices: ['CARD', 'BILL_PAYMENTS'] }, reviewMetrics: { newAccounts: 3, activeAccounts: 2, kycApproved: 1, cardsIssued: 1, cardTransactions: 1 }, services: [{ service: 'CARD', count: 1 }] });
async function fixture(t, { reviewMode = true, read } = {}) {
  const state = { reviewMode, queries: [], stuckReads: 0 };
  const previous = [global.setInterval, global.clearInterval]; global.setInterval = () => 1; global.clearInterval = () => {};
  const catalogues = {
    paymentMethods: [{ id: 1, name: 'AIRTEL_DRC', type: 'MOBILE_MONEY', countryId: 1 }, { id: 2, name: 'MTN_MOMO_RWANDA', type: 'MOBILE_MONEY', countryId: 2 }, { id: 3, name: 'Digital', type: 'CRYPTO' }],
    paymentProviders: [{ id: 1, name: 'PAWAPAY' }, { id: 2, name: 'COINBASE' }],
    billProducts: [{ id: 1, code: 'CANAL_PLUS_DRC', displayName: 'Canal+ Congo', type: 'TELEVISION', countryIds: [1] }, { id: 2, code: 'CANAL_PLUS_RWANDA', displayName: 'Canal+ Rwanda', type: 'TELEVISION', countryIds: [2] }],
    billProviders: [{ id: 1, name: 'OSMOSE' }], countries: [{ id: 1, name: 'DR Congo', alpha2Code: 'CD' }, { id: 2, name: 'Rwanda', alpha2Code: 'RW' }]
  };
  const api = { getDashboard: async query => { const params = new URLSearchParams(query); state.queries.push(params); return read ? read(params, state) : params.get('reviewMode') === 'true' ? scoped() : { metrics: {}, services: [{ service: 'CRYPTO', count: 900 }] }; }, transactions: { fundedStuckReport: async () => { state.stuckReads++; return {}; } } };
  for (const [key, values] of Object.entries(catalogues)) api[key] = { options: async () => values, list: async () => values };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/page.js'), { modules: {
    '@/lib/api': { api }, '@/contexts/AuthContext': { useAuth: () => ({ enableRegulatorMode: state.reviewMode }) }, '@/contexts/LocaleContext': { useLocale: () => ({ t: key => key }) },
    'next/navigation': { useRouter: () => ({ push() {} }) }, '@/components/CountrySelect': { CountrySelect: 'country' }, '@/components/TableActions': { default: 'actions' }, '@/components/ResponsiveTable': { default: 'table' }, '@/components/CatalogSelect': { CatalogSelect: 'catalog' }, '@/components/RegulatorOverview': { RegulatorOverview: 'review-overview' }, '@/components/RevenueReportExport': { default: 'export' }, '@/components/SupportInboxShortcut': { __esModule: true, default: 'support-inbox-shortcut' }, '@/lib/payment-method-labels': { paymentMethodAdminLabel: row => row.name }, recharts: Object.fromEntries(['ResponsiveContainer', 'LineChart', 'Line', 'BarChart', 'Bar', 'CartesianGrid', 'XAxis', 'YAxis', 'Tooltip', 'Legend'].map(name => [name, name]))
  } });
  t.after(() => { view.unmount(); [global.setInterval, global.clearInterval] = previous; }); await view.flush();
  const overview = () => view.nodes().find(node => node.type === 'review-overview')?.props;
  const nodes = () => overview() ? [...walk(overview().filterControls), ...walk(overview().filterPanel)] : view.nodes();
  const button = label => nodes().find(node => node.type === 'button' && text(node) === label)?.props;
  const click = async label => { button(label).onClick(); await view.flush(); };
  const field = id => nodes().find(node => node.props.id === id)?.props;
  const set = async (id, value) => { field(id).onChange({ target: { value } }); await view.flush(); };
  return { view, state, overview, nodes, button, click, field, set };
}

test('review filters start collapsed and expose only scoped actions, services, countries and catalogues', async t => {
  const f = await fixture(t); assert.equal(f.overview().headerActions.type, 'support-inbox-shortcut'); assert.equal(f.overview().filterPanel, false); assert.equal(f.state.queries[0].get('reviewMode'), 'true'); assert.equal(f.state.stuckReads, 0);
  await f.click('common.showFilters');
  const values = id => walk(f.field(id).children).filter(node => node.type === 'option').map(node => node.props.value);
  for (const hidden of ['BUSINESS_API', 'BUSINESS_TOOLS', 'PAYMENT_REQUEST', 'COMMERCE', 'CRYPTO', 'LENDING', 'SAVINGS', 'WALLET']) assert.ok(!values('service').includes(hidden));
  for (const hidden of ['BUY_CRYPTO', 'REPAY_LOAN', 'PAY_REQUEST', 'COMMERCE_CHECKOUT_PAYMENT', 'FUND_WALLET']) assert.ok(!values('action').includes(hidden));
  for (const id of ['countryId', 'paymentMethodId', 'paymentProviderId', 'billProductId']) assert.deepEqual(values(id), ['', 1], id);
  assert.doesNotMatch(text(f.overview().filterPanel), /Rwanda|Crypto|Loans|Savings|Commerce|Pay Request/);
});

test('date, identity, status and permitted product filters apply to one scoped request and collapse after save', async t => {
  const f = await fixture(t); await f.click('common.showFilters');
  for (const [id, value] of Object.entries({ startDate: '2026-12-01', endDate: '2026-12-09', countryId: '1', service: 'BILL_PAYMENTS', action: 'PAY_TV_SUBSCRIPTION', billProductId: '1', userEmail: 'owner@example.test', status: 'COMPLETED' })) await f.set(id, value);
  const before = f.state.queries.length; await f.click('dashboard.applyFilters'); assert.equal(f.state.queries.length, before + 1);
  const params = f.state.queries.at(-1); assert.equal(params.get('reviewMode'), 'true'); assert.equal(params.get('countryId'), '1'); assert.equal(params.get('billProductId'), '1'); assert.equal(params.get('userEmail'), 'owner@example.test');
  assert.equal(new Date(Number(params.get('startDate'))).getHours(), 0); assert.equal(new Date(Number(params.get('endDate'))).getHours(), 23); assert.equal(new Date(Number(params.get('endDate'))).getMilliseconds(), 999);
  assert.equal(f.overview().filterPanel, false); assert.equal(f.overview().metrics.newAccounts, 3);
});

test('entering review mode clears hidden normal-mode selections from both the UI and backend query', async t => {
  const f = await fixture(t, { reviewMode: false }); await f.click('common.showFilters');
  for (const [id, value] of Object.entries({ service: 'CRYPTO', action: 'BUY_CRYPTO', countryId: '2', paymentMethodId: '3', paymentProviderId: '2', billProductId: '2' })) await f.set(id, value);
  await f.click('dashboard.applyFilters'); assert.equal(f.state.queries.at(-1).get('service'), 'CRYPTO');
  f.state.reviewMode = true; await f.view.flush(); const params = f.state.queries.at(-1); assert.equal(params.get('reviewMode'), 'true');
  for (const key of ['service', 'action', 'countryId', 'paymentMethodId', 'paymentProviderId', 'billProductId']) assert.equal(params.has(key), false, key);
  await f.click('common.showFilters'); for (const key of ['service', 'action', 'countryId', 'paymentMethodId', 'billProductId']) assert.equal(f.field(key).value, '');
});

test('an older unscoped backend is shown as unavailable without displaying its global metrics', async t => {
  const f = await fixture(t, { read: async () => ({ metrics: { newAccounts: 999999 }, services: [{ service: 'CARD', volume: 999999 }] }) });
  assert.match(f.overview().error, /does not yet support/); assert.equal(f.overview().dashboardData, null); assert.equal(f.overview().metrics, undefined);
});

test('a mode change during a request queues the latest scope and ignores the earlier response', async t => {
  let release;
  const f = await fixture(t, { reviewMode: false, read: (params, state) => state.queries.length === 1 ? new Promise(resolve => { release = resolve; }) : Promise.resolve(scoped()) });
  f.state.reviewMode = true; await f.view.flush(); assert.equal(f.overview().dashboardData, null);
  release({ metrics: { newAccounts: 999999 } }); await f.view.flush();
  assert.equal(f.state.queries.length, 2); assert.equal(f.state.queries.at(-1).get('reviewMode'), 'true'); assert.equal(f.overview().metrics.newAccounts, 3); assert.equal(f.overview().loading, false);
});
