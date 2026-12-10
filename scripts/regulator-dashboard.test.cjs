const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const React = require('react');
const { compileComponent, mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const policySource = readFileSync(path.join(root, 'lib/regulator-presentation.js'), 'utf8');
const helper = import(`data:text/javascript;base64,${Buffer.from(policySource).toString('base64')}`).then(async policy =>
  (await compileComponent(path.join(root, 'lib/regulator-dashboard.js')))(React, { './regulator-presentation': policy }));
const row = values => ({ count: 3, volume: '123.45', providerFees: '0.50', revenue: '12.34', referralCost: '1.00', resellerCost: '2.00', ...values });
const rowsFor = (tables, key) => tables.find(table => table.key === key).rows;

test('review service tables exclude restricted, ambiguous and unknown services without changing allowed figures', async () => {
  const { regulatorDashboardTables } = await helper;
  const data = { services: ['CARD', 'BILL_PAYMENTS', 'AIRTIME_AND_DATA', 'E_SIM', 'PAYMENT_REQUEST', 'COMMERCE', 'BUSINESS_API', 'BUSINESS_TOOLS', 'CRYPTO', 'SAVINGS', 'LENDING', 'WALLET', 'CREDIT', 'OTHER', 'FUTURE_SERVICE', null].map(service => row({ service, countPercentage: 80, revenuePercentage: 60, interestRevenue: 0 })) };
  const selected = rowsFor(regulatorDashboardTables(data), 'services');
  assert.deepEqual(selected.map(item => item.key), ['CARD', 'BILL_PAYMENTS', 'AIRTIME_AND_DATA', 'E_SIM']);
  assert.deepEqual(selected[0], { key: 'CARD', label: 'CARD', count: 3, volume: 123.45, providerFees: .5, revenue: 12.34, netRevenue: 9.34 });
  assert.ok(selected.every(item => !Object.hasOwn(item, 'countPercentage') && !Object.hasOwn(item, 'revenuePercentage')));
  assert.equal(data.services.length, 16);
});

test('review actions retain known bill and card operations while hiding credit, savings, crypto and internal movements', async () => {
  const { regulatorDashboardTables } = await helper;
  const data = { actions: ['PAY_TV_SUBSCRIPTION', 'CARD_ONLINE_PAYMENT', 'BUSINESS_API_BILL_PAYMENT', 'BUY_CRYPTO', 'SELL_CRYPTO', 'LOAN_REQUEST', 'LOAN_DISBURSEMENT', 'REPAY_LOAN', 'PERSONAL_SAVING_DEPOSIT', 'GROUP_SAVING_PAYOUT', 'FUND_WALLET', 'INTER_TRANSFER', 'MANUAL_ADJUSTMENT', 'SETTLEMENT', 'OTHER', 'FUTURE_ACTION'].map(action => row({ action })) };
  assert.deepEqual(rowsFor(regulatorDashboardTables(data), 'actions').map(item => item.key), ['PAY_TV_SUBSCRIPTION', 'CARD_ONLINE_PAYMENT']);
});

test('bill tables reject restricted names, mixed metadata, interest-bearing rows and invalid identities', async () => {
  const { regulatorDashboardTables } = await helper;
  const data = {
    billProducts: [row({ billProductId: 1, billProductName: 'Canal+ Congo' }), ...['Crypto', 'BTC', 'Épargne', 'Likelemba', 'Prêts', 'Crédits', 'Canal+ Rwanda'].map((name, index) => row({ billProductId: index + 10, billProductName: name })), row({ billProductId: 20, billProductName: 'Other', service: 'LENDING' }), row({ billProductId: 21, billProductName: 'Other', interestRevenue: 1 }), row({ billProductName: 'Missing ID' }), null],
    billProviders: [row({ billProviderId: 2, billProviderName: 'UMEME' }), row({ billProviderId: 3, billProviderName: 'Loan provider' }), row({ billProviderId: 4, billProviderName: 'Other', paymentMethodType: 'CRYPTO' }), row({ billProviderId: 5, billProviderName: 'Other', interestRevenue: 'invalid' })]
  };
  const tables = regulatorDashboardTables(data);
  assert.deepEqual(rowsFor(tables, 'billProducts').map(item => item.label), ['Canal+ Congo']);
  assert.deepEqual(rowsFor(tables, 'billProviders').map(item => item.label), ['UMEME']);
});

test('missing financial values remain unknown, zero stays zero and complete net revenue deducts incentives once', async () => {
  const { regulatorDashboardTables } = await helper;
  const data = { services: [row({ service: 'CARD', count: 0, volume: '0', revenue: '0', providerFees: 0, referralCost: 0, resellerCost: 0 }), { service: 'BILL_PAYMENTS', count: 2 }, row({ service: 'E_SIM', referralCost: null }), row({ service: 'AIRTIME_AND_DATA', volume: [1], providerFees: false, revenue: Infinity })] };
  const result = rowsFor(regulatorDashboardTables(data), 'services');
  assert.deepEqual([result[0].count, result[0].volume, result[0].revenue, result[0].providerFees, result[0].netRevenue], [0, 0, 0, 0, 0]);
  assert.deepEqual([result[1].volume, result[1].revenue, result[1].providerFees, result[1].netRevenue, result[2].netRevenue], [null, null, null, null, null]);
  assert.deepEqual([result[3].volume, result[3].providerFees, result[3].revenue, result[3].netRevenue], [null, null, null, null]);
});

test('mixed global totals, holdings, geography, accounts and statuses never enter the review table model', async () => {
  const { regulatorDashboardTables } = await helper;
  const data = Object.freeze({ services: Object.freeze([Object.freeze(row({ service: 'CARD' }))]), totals: { totalCount: 999999, totalVolume: 999999 }, countries: [row({ countryName: 'Mixed country total' })], statuses: [row({ status: 'COMPLETED' })], topAccounts: [row({ walletBalance: 999999 })], paymentMethods: [row({ paymentMethodName: 'Mixed rail total' })], savingsAggregates: { all: 999999 }, holdings: { cryptoBalanceFiat: 999999 } });
  const tables = regulatorDashboardTables(data);
  assert.deepEqual(tables.map(table => table.key), ['services', 'actions', 'billProducts', 'billProviders']);
  assert.doesNotMatch(JSON.stringify(tables), /999999|walletBalance|countries|topAccounts|holdings/);
  for (const invalid of [null, undefined, {}, { services: {}, actions: [null, 'CARD', []] }]) assert.ok(regulatorDashboardTables(invalid).every(table => table.rows.length === 0));
});

async function overview(t, overrides = {}, locale = 'en') {
  const props = { metrics: {}, dashboardData: { services: [row({ service: 'CARD' }), row({ service: 'CRYPTO', volume: 999999 })], actions: [row({ action: 'REPAY_LOAN' })] }, periodLabel: 'December 2026', onRefresh() {}, ...overrides };
  const view = await mountComponent(path.join(root, 'components/RegulatorOverview.js'), { props, exportName: 'RegulatorOverview', modules: {
    'next/link': { __esModule: true, default: 'a' }, '@/components/StatCard': { StatCard: 'stat-card' }, '@/components/ResponsiveTable': { __esModule: true, default: 'table' },
    '@/contexts/LocaleContext': { useLocale: () => ({ locale }) }, '@/lib/regulator-dashboard': await helper
  } });
  t.after(() => view.unmount()); await view.flush(); return { props, view };
}

test('review overview renders scoped tables and keeps Commerce and Businesses shortcut cards out', async t => {
  const { view } = await overview(t);
  assert.equal(view.nodes().filter(node => node.type === 'table').length, 4);
  assert.match(view.text(), /December 2026/); assert.match(view.text(), /DR Congo payment methods/); assert.match(view.text(), /USD/);
  assert.match(view.text(), /Cards3\$123\.45\$0\.50\$12\.34\$9\.34/);
  assert.doesNotMatch(view.text(), /Crypto|Savings|Loan|Interest|999,999|Wallet|Commerce stores|Businesses/);
  assert.deepEqual(view.nodes().filter(node => node.type === 'a').map(node => node.props.href), ['/dashboard/accounts/accounts', '/dashboard/kycs', '/dashboard/cards', '/dashboard/bills']);
  assert.equal(view.nodes().filter(node => node.type === 'stat-card').length, 5);
});

test('loading and failed refreshes hide stale table values and offer the existing refresh action', async t => {
  let refreshed = 0;
  const { props, view } = await overview(t, { loading: true, onRefresh: () => { refreshed++; } });
  assert.match(view.text(), /Loading activity/); assert.doesNotMatch(view.text(), /123\.45/); assert.equal(view.button('Refreshing…').disabled, true);
  props.loading = false; props.error = 'Could not load'; await view.flush();
  assert.match(view.text(), /Data unavailable/); assert.doesNotMatch(view.text(), /123\.45/);
  await view.click('Refresh'); assert.equal(refreshed, 1);
  props.error = null; await view.flush(); assert.match(view.text(), /123\.45/);
});

test('French review tables retain the same filtered rows and distinguish unknown money from zero', async t => {
  const { view } = await overview(t, { dashboardData: { services: [{ service: 'CARD', count: 0, volume: 0 }] } }, 'fr-CD');
  assert.match(view.text(), /Répartition par service/); assert.match(view.text(), /moyens de paiement de RD Congo/); assert.match(view.text(), /Cartes/);
  const cells = view.nodes().filter(node => node.type === 'td' && !node.props.colSpan).map(node => node.props.children);
  assert.equal(cells[1], '0'); assert.match(cells[2], /0,00/); assert.deepEqual(cells.slice(3), ['—', '—', '—']);
});

test('review filter options omit the excluded services, Rwanda metadata and restricted payment rails', async () => {
  const { regulatorDashboardFilterOptions } = await helper;
  const options = regulatorDashboardFilterOptions({
    services: ['CARD', 'BILL_PAYMENTS', 'BUSINESS_API', 'BUSINESS_TOOLS', 'PAYMENT_REQUEST', 'COMMERCE', 'CRYPTO', 'LENDING', 'SAVINGS'],
    actions: ['BUY_CARD', 'BUY_CRYPTO', 'PAY_REQUEST', 'COMMERCE_CHECKOUT_PAYMENT', 'BUSINESS_TOOLS_ACCESS', 'PAY_TV_SUBSCRIPTION'],
    countries: [{ id: 1, alpha2Code: 'CD' }, { id: 2, alpha2Code: 'RW' }, { id: 3, name: 'Rwanda' }],
    paymentMethods: [{ id: 1, name: 'AIRTEL_DRC', type: 'MOBILE_MONEY', countryId: 1 }, { id: 2, name: 'MTN_MOMO_RWANDA', type: 'MOBILE_MONEY', countryId: 2 }, ...['CRYPTO', 'BALANCE', 'CREDIT'].map((type, id) => ({ id: id + 3, name: 'Other', type }))],
    paymentProviders: [{ id: 1, name: 'PAWAPAY' }, { id: 2, name: 'COINBASE' }, { id: 3, name: 'BTCPAY_SERVER' }, { id: 4, name: 'BITCART' }],
    billProducts: [{ id: 1, type: 'TELEVISION', code: 'CANAL_PLUS_DRC' }, { id: 2, type: 'TELEVISION', code: 'CANAL_PLUS_RWANDA' }, { id: 3, type: 'TELEVISION', name: 'Regional', countryIds: [1, 2] }, { id: 4, type: 'ELECTRICITY', __catalogCountries: [{ alpha2Code: 'RW' }] }],
    billProviders: [{ id: 1, name: 'UMEME' }, { id: 2, name: 'OSMOSE', countryCode: 'RW' }]
  });
  assert.deepEqual(options.services, ['CARD', 'BILL_PAYMENTS']); assert.deepEqual(options.actions, ['BUY_CARD', 'PAY_TV_SUBSCRIPTION']);
  for (const key of ['countries', 'paymentMethods', 'paymentProviders', 'billProducts', 'billProviders']) assert.deepEqual(options[key].map(record => record.id), [1], key);
});

test('hidden filters cannot remain active, while identity searches and full-day dates survive review scoping', async () => {
  const { regulatorDashboardFilters, regulatorDashboardFilterOptions } = await helper;
  const options = regulatorDashboardFilterOptions({ services: ['CARD'], actions: ['BUY_CARD'], countries: [{ id: 1, alpha2Code: 'CD' }] });
  const original = { service: 'CRYPTO', action: 'REPAY_LOAN', countryId: '2', paymentMethodId: '99', billProductId: '88', accountId: '5', userEmail: 'loans@example.test', startDate: '2026-12-01T00:00:00', endDate: '2026-12-31T23:59:59' };
  const result = regulatorDashboardFilters(original, options);
  for (const key of ['service', 'action', 'countryId', 'paymentMethodId', 'billProductId']) assert.equal(result[key], '');
  for (const key of ['accountId', 'userEmail', 'startDate', 'endDate']) assert.equal(result[key], original[key]);
  assert.equal(original.service, 'CRYPTO');
});

test('review payment-method and route selectors require a saved DR Congo country, independently of labels or currency', async () => {
  const { regulatorTransactionFilterOptions, regulatorTransactionFilters } = await helper;
  const options = regulatorTransactionFilterOptions({
    countries: [{ id: 1, alpha2Code: 'CD' }, { id: 2, alpha2Code: 'CG' }, { id: 3, alpha2Code: 'KE' }],
    paymentMethods: [
      { id: 1, name: 'AIRTEL_DRC', type: 'MOBILE_MONEY', countryId: 1, currency: 'USD' },
      { id: 2, __catalogEntity: { name: 'MPESA_DRC', type: 'MOBILE_MONEY', countryId: 1, currency: 'CDF' } },
      { id: 3, name: 'Congo Mobile Money', type: 'MOBILE_MONEY', countryId: 2 },
      { id: 4, name: 'DR Congo', type: 'MOBILE_MONEY', countryId: 3, currency: 'CDF' },
      { id: 5, name: 'MPESA_DRC', type: 'MOBILE_MONEY', currency: 'CDF' }
    ],
    paymentProviders: [{ id: 1, name: 'PAWAPAY' }],
    pmps: [1, 2, 3, 4, 5].map(id => ({ id, paymentMethodId: id, paymentProviderId: 1 }))
  });
  assert.deepEqual(options.paymentMethods.map(row => row.id), [1, 2]);
  assert.deepEqual(options.pmps.map(row => row.id), [1, 2]);
  const filters = regulatorTransactionFilters({ paymentMethodId: '4', paymentMethodPaymentProviderId: '4', accountId: '7' }, options);
  assert.equal(filters.paymentMethodId, ''); assert.equal(filters.paymentMethodPaymentProviderId, ''); assert.equal(filters.accountId, '7');
});

test('review dashboard refuses responses without the exclusive DRC payment-method scope', async () => {
  const { isReviewDashboardResponse } = await helper;
  const resource = { reviewScope: { version: 1, excludedCountryCodes: ['RW'], includedServices: ['CARD'] }, reviewMetrics: { newAccounts: 0, activeAccounts: 0, cardsIssued: 0, cardTransactions: 0, kycApproved: 0 } };
  for (const countries of [undefined, [], ['CG'], ['CD', 'KE']]) {
    assert.equal(Boolean(isReviewDashboardResponse({ ...resource, reviewScope: { ...resource.reviewScope, includedPaymentMethodCountryCodes: countries } })), false);
  }
});

test('review responses require explicit Rwanda exclusion and the supported backend scope before displaying metrics', async () => {
  const { isReviewDashboardResponse } = await helper;
  const resource = { reviewScope: { version: 1, excludedCountryCodes: ['RW'], includedPaymentMethodCountryCodes: ['CD'], includedServices: ['CARD', 'BILL_PAYMENTS'] }, reviewMetrics: { newAccounts: 0, activeAccounts: 0, cardsIssued: 0, cardTransactions: 0, kycApproved: 0 } };
  assert.equal(Boolean(isReviewDashboardResponse(resource)), true);
  for (const bad of [null, {}, { metrics: resource.reviewMetrics }, { ...resource, reviewScope: { ...resource.reviewScope, excludedCountryCodes: [] } }, { ...resource, reviewScope: { ...resource.reviewScope, includedServices: ['BUSINESS_API'] } }, { ...resource, reviewMetrics: { ...resource.reviewMetrics, activeAccounts: null } }]) assert.equal(Boolean(isReviewDashboardResponse(bad)), false);
});
