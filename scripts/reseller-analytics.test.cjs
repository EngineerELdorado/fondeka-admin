const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent, compileComponent, dashboardAuth } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64')}`);
const session = (role = 'ADMIN', sub = 'admin-1') => ({ tokens: { accessToken: { payload: { sub, 'cognito:groups': [role] } } } });
const fail = (status, message) => Object.assign(new Error(message), { status });
const period = { from: '2026-11-01', to: '2026-11-30', timeZone: 'Africa/Kinshasa', start: '2026-10-31T23:00:00Z', endExclusive: '2026-11-30T23:00:00Z', allTime: false };
const envelope = data => ({ period, snapshotAt: '2026-12-02T10:00:00Z', data });
const metrics = { activityCount: 12, saleAttempts: 12, salesCount: 10, ownSalesCount: 4, inviteeSalesCount: 6, failedCount: 1, pendingCount: 1, refundedCount: 0, buyerCount: 7, productCount: 3, rewardSyncPendingCount: 2, usd: { volume: '1234.56', knownVolume: '1234.56', platformRevenue: '100.00', referralCost: '1.00', resellerCost: '4.00', netRevenue: '95.00', averageSale: '123.46', missingConversionCount: 0 } };
const reseller = { accountId: 42, accountReference: 'FDK-example', displayName: 'Example reseller', countryCode: 'CD', countryName: 'DR Congo', enrollmentState: 'ACTIVE', currentInviteeCount: 8, metrics };
// Match the backend's Spring Data VIA_DTO serialization, including the nested
// page inside the analytics result envelope.
const page = (content = [], number = 0, size = 20) => envelope({ content, page: { totalElements: 41, totalPages: 3, size, number } });
const detail = () => envelope({ reseller, enrollment: { accountId: 42, reseller: true, version: 3, notes: 'Existing notes' }, currentPointsAndEligibility: { accountId: 42, reseller: true, earningEnabled: true, pointsByCurrency: [{ currency: 'USD', available: '1.123456789012345678', held: '2.00' }, { currency: 'CDF', available: '1000.00', held: '0' }], billProducts: [] }, commissionRules: [], behaviorPolicies: [] });
const styles = { __esModule: true, default: new Proxy({}, { get: (_value, name) => String(name) }) };

async function options() { const h = await load('lib/reseller-analytics.js'); return { currency: 'USD', enrollmentStates: ['ACTIVE', 'SUSPENDED', 'REMOVED', 'NOT_ENROLLED'], groupBy: ['PRODUCT', 'SERVICE', 'ACTION', 'BILL_PROVIDER', 'BUYER_COUNTRY', 'PAYMENT_METHOD', 'ORIGIN', 'STATUS', 'REWARD_STATUS', 'DAY', 'MONTH'], ordering: [...new Set(Object.values(h.ANALYTICS_SORTS).flat())], activityPresence: ['WITH_ACTIVITY', 'WITHOUT_ACTIVITY'], defaultDays: 30, defaultSalesOnly: true, maximumPageSize: 100, usdBasis: 'CAPTURED_TRANSACTION_VALUES', attributionBasis: 'CAPTURED_ROUTING_WITH_LEGACY_REWARD_FALLBACK' }; }

async function fixture(t, file, props = {}, handlers = {}, exportName = 'default') {
  const h = await load('lib/reseller-analytics.js'), resellerHelpers = await load('lib/resellers.js'), opts = await options();
  const state = { auth: session(), locale: 'en', calls: [], handlers, options: opts };
  const defaults = {
    options: () => opts, summary: () => envelope({ resellerCount: 100, metrics }), directory: query => page([reseller], Number(query.page), Number(query.size)),
    detail: () => detail(), activities: (_id, query) => page([], Number(query.page), Number(query.size)), breakdown: (_id, query) => page([{ key: 'tv', label: 'TV', metrics }], Number(query.page), Number(query.size)), invitees: (_id, query) => page([], Number(query.page), Number(query.size))
  };
  const api = { resellers: { analytics: Object.fromEntries(Object.keys(defaults).map(name => [name, async (...args) => { state.calls.push({ name, args }); return (state.handlers[name] || defaults[name])(...args); }])) } };
  const commonCompile = await compileComponent(path.join(root, 'components/resellers/AnalyticsCommon.js'));
  const resolvedProps = { options: opts, filters: h.analyticsFilters(h.analyticsDefaults(opts)), onManage: id => { state.managed = id; }, ...props };
  const view = await mountComponent(path.join(root, file), { props: resolvedProps, exportName, modules: hooks => {
    const modules = {
      '@/contexts/AuthContext': { useAuth: () => ({ ...dashboardAuth({ id: 1, role: state.auth.tokens.accessToken.payload['cognito:groups'][0] }), session: state.auth }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: state.locale }) },
      '@/lib/api': { api }, '@/lib/reseller-analytics': h, '@/lib/resellers': resellerHelpers,
      '@/components/RegulatorPresentation': { PresentationLink: 'a' }, '@/components/DataTable': { DataTable: 'data-table' }, '@/components/ContentModal': { ContentModal: 'modal' }, '@/components/TransactionStatusBadge': { __esModule: true, default: 'status-badge' },
      './Common': { Card: 'section', Alert: 'alert', Facts: 'facts', Field: 'field', BehaviorFacts: 'behavior-facts' }, './analytics.module.css': styles,
      './AnalyticsFilters': { __esModule: true, default: 'analytics-filters' }, './AnalyticsTables': { __esModule: true, default: 'analytics-table' }, './AnalyticsDetail': { __esModule: true, default: 'analytics-detail' }
    };
    return { ...modules, './AnalyticsCommon': commonCompile(hooks, modules) };
  } });
  t.after(() => view.unmount()); await view.flush();
  const control = label => view.nodes().find(node => node.props['aria-label'] === label)?.props;
  const change = async (label, value) => { control(label).onChange({ target: { value } }); await view.flush(); };
  const table = () => view.nodes().find(node => node.type === 'data-table')?.props;
  const resource = () => view.nodes().find(node => node.type?.name === 'AnalyticsStatus')?.props.resource;
  return { view, state, h, props: resolvedProps, control, change, table, resource };
}

test('all analytics endpoints are read-only, no-store and authenticated, retain envelopes, encode filters, and preserve sessions on 403', async t => {
  const previousFetch = global.fetch, previousWindow = global.window;
  t.after(() => { global.fetch = previousFetch; if (previousWindow === undefined) delete global.window; else global.window = previousWindow; });
  const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token');
  const calls = [], events = [], signal = new AbortController().signal;
  global.window = { dispatchEvent: event => events.push(event.type) };
  global.fetch = async (url, init) => { calls.push({ url, init }); return Response.json(envelope({})); };
  const query = { from: '2026-11-01', to: '2026-11-30', timeZone: 'Africa/Kinshasa', query: 'alice+ops@example.test', countryCodes: 'CD,RW', statuses: 'UNKNOWN,MANUAL_INTERVENTION_REQUIRED', salesOnly: false, minNetRevenueUsd: '-10.50', page: 2, size: 25, sortBy: 'VOLUME_USD', direction: 'ASC' };
  const a = api.resellers.analytics;
  const operations = [() => a.options(signal), () => a.directory(query, signal), () => a.summary(query, signal), () => a.detail(42, query, signal), () => a.activities(null, query, signal), () => a.activities(42, query, signal), () => a.breakdown(null, { ...query, groupBy: 'PRODUCT' }, signal), () => a.breakdown(42, { ...query, groupBy: 'MONTH' }, signal), () => a.invitees(42, query, signal)];
  for (const operation of operations) assert.equal((await operation()).snapshotAt, envelope({}).snapshotAt);
  assert.deepEqual(calls.map(call => new URL(call.url, 'https://local.test').pathname), ['/admin-api/resellers/analytics/options', '/admin-api/resellers/analytics', '/admin-api/resellers/analytics/summary', '/admin-api/resellers/analytics/42', '/admin-api/resellers/analytics/activities', '/admin-api/resellers/analytics/42/activities', '/admin-api/resellers/analytics/breakdown', '/admin-api/resellers/analytics/42/breakdown', '/admin-api/resellers/analytics/42/invitees']);
  for (const { init } of calls) { assert.ok(!init.method || init.method === 'GET'); assert.equal(init.body, undefined); assert.equal(init.cache, 'no-store'); assert.equal(init.headers.Authorization, 'Bearer synthetic-admin-token'); assert.equal(init.signal, signal); }
  const actual = new URL(calls[1].url, 'https://local.test').searchParams; for (const [key, value] of Object.entries(query)) assert.equal(actual.get(key), String(value));
  global.fetch = async () => Response.json({ message: 'Not an authorized admin' }, { status: 403 });
  for (const operation of operations) await assert.rejects(operation(), err => err.status === 403 && err.message === 'Not an authorized admin'); assert.deepEqual(events, []);
});

test('defaults use the server options and a fresh complete 30-day calendar interval; all-time never sends from/to', async () => {
  const h = await load('lib/reseller-analytics.js'), opts = h.readAnalyticsOptions(await options());
  const draft = h.analyticsDefaults(opts, new Date('2026-12-02T00:30:00Z'));
  assert.equal(draft.from, '2026-11-03'); assert.equal(draft.to, '2026-12-02'); assert.equal(draft.timeZone, 'UTC');
  assert.equal(draft.enrollmentStates, 'ACTIVE,SUSPENDED'); assert.equal(draft.salesOnly, true);
  const all = h.analyticsFilters({ ...draft, allTime: true, salesOnly: false, blacklisted: false });
  assert.equal(all.allTime, true); assert.equal(all.salesOnly, false); assert.equal(all.blacklisted, 'false'); assert.equal(all.from, undefined); assert.equal(all.to, undefined);
  for (const value of [null, {}, { ...opts, ordering: [] }, { ...opts, defaultDays: 0 }]) assert.throws(() => h.readAnalyticsOptions(value));
});

test('filter validation preserves dates, exact reference and negative revenue bounds while rejecting invalid IDs/ranges/timezones/lists', async () => {
  const h = await load('lib/reseller-analytics.js'), base = h.analyticsDefaults(await options());
  const filters = h.analyticsFilters({ ...base, from: '2026-03-29', to: '2026-03-29', timeZone: 'Europe/Luxembourg', query: ' Alice ', countryCodes: ' cd, rw ', buyerAccountIds: '1,2', transactionReference: ' tx123 ', minSales: '0', minNetRevenueUsd: '-10.00', maxNetRevenueUsd: '-1.00', enrolledFrom: '2026-11-01T00:00:00', enrolledTo: '2026-11-30T23:59:59' });
  assert.equal(filters.from, '2026-03-29'); assert.equal(filters.to, '2026-03-29'); assert.equal(filters.countryCodes, 'CD,RW'); assert.equal(filters.query, 'Alice'); assert.equal(filters.minSales, '0'); assert.equal(filters.transactionReference, 'tx123'); assert.equal(filters.minNetRevenueUsd, '-10.00'); assert.equal(filters.enrolledTo, '2026-12-01T00:00:00.000Z');
  for (const bad of [{ to: '2026-02-30' }, { from: '2027-01-01', to: '2026-01-01' }, { timeZone: 'Moon/City' }, { buyerAccountIds: '1,0' }, { countryCodes: 'CD,' }, { countryCodes: 'DRC' }, { accountIds: Array.from({ length: 51 }, (_, i) => i + 1).join(',') }, { minSales: '-1' }, { minVolumeUsd: '-1' }, { minSales: '5', maxSales: '4' }, { minNetRevenueUsd: '-1', maxNetRevenueUsd: '-2' }, { query: 'x'.repeat(121) }]) assert.throws(() => h.analyticsFilters({ ...base, ...bad }));
});

test('single-reseller views strip directory/profile thresholds but retain all date and transaction filters', async () => {
  const h = await load('lib/reseller-analytics.js');
  const filters = h.analyticsFilters({ ...h.analyticsDefaults(await options()), query: 'alice', accountIds: '42,43', countryCodes: 'CD', enrollmentStates: 'SUSPENDED', blacklisted: false, minSales: '20', lastActiveFrom: '2026-01-01T00:00:00', statuses: 'FAILED,UNKNOWN', origins: 'INVITEE_PURCHASE', buyerAccountIds: '12', rewardModes: 'RESELLER', currencies: 'USD' });
  const single = h.analyticsSingleFilters(filters);
  for (const key of ['query', 'accountIds', 'countryCodes', 'enrollmentStates', 'blacklisted', 'minSales', 'lastActiveFrom']) assert.equal(single[key], undefined);
  for (const key of ['from', 'to', 'timeZone', 'salesOnly', 'statuses', 'origins', 'buyerAccountIds', 'rewardModes', 'currencies']) assert.equal(single[key], filters[key]);
});

test('rankings preserve financial filters, and endpoint ordering cannot leak an unsupported sort into activities', async () => {
  const h = await load('lib/reseller-analytics.js'), opts = await options(), filters = { from: '2026-11-01', to: '2026-11-30', timeZone: 'UTC', statuses: 'COMPLETED', salesOnly: false };
  const inactive = h.analyticsRanking('inactive', filters); assert.equal(inactive.filters.activity, 'WITHOUT_ACTIVITY'); assert.equal(inactive.filters.salesOnly, false);
  const volume = h.analyticsRanking('volume', inactive.filters); assert.equal(volume.filters.activity, undefined); assert.equal(volume.sortBy, 'VOLUME_USD'); assert.equal(volume.filters.statuses, 'COMPLETED');
  const commission = h.analyticsRanking('commission', filters); assert.equal(commission.sortBy, 'REWARD_COST_USD'); assert.equal(commission.filters.statuses, 'COMPLETED');
  assert.throws(() => h.analyticsPageQuery(filters, 'activities', { sortBy: 'SALES_COUNT' }, opts));
  assert.throws(() => h.analyticsPageQuery(filters, 'directory', { page: 100001 }, opts)); assert.throws(() => h.analyticsPageQuery(filters, 'directory', { size: 101 }, opts));
  assert.equal(h.analyticsPageQuery(filters, 'activities', {}, opts).sortBy, 'CREATED_AT'); assert.equal(h.analyticsPageQuery(filters, 'breakdown', { groupBy: 'MONTH' }, opts).groupBy, 'MONTH');
});

test('native amounts retain decimal precision; missing money stays unavailable and zero stays zero', async () => {
  const h = await load('lib/reseller-analytics.js');
  assert.equal(h.analyticsDecimal('44.920000001186440679', 'en'), '44.920000001186440679'); assert.equal(h.analyticsDecimal('12345678901234567890.12345678', 'en'), '12,345,678,901,234,567,890.12345678');
  assert.equal(h.analyticsDecimal(1e-8, 'en'), '0.00000001'); assert.equal(h.analyticsDecimal('-0.0123', 'en'), '-0.0123'); assert.equal(h.analyticsUsd(null, 'en'), 'Unavailable'); assert.equal(h.analyticsUsd(0, 'en'), '0.00 USD');
  assert.equal(h.analyticsDecimal('1.2345', 'fr'), '1,2345');
  assert.equal(h.readAnalyticsResult(envelope({ resellerCount: 0, metrics: { ...metrics, usd: { volume: null, netRevenue: null } } }), 'summary').data.metrics.usd.volume, null);
  assert.throws(() => h.readAnalyticsResult({ data: {} }, 'summary')); assert.throws(() => h.readAnalyticsResult(envelope({ content: [], totalElements: -1 }), 'page'));
});

test('analytics pages accept nested Spring metadata and legacy flat pages without changing the report or rows', async () => {
  const h = await load('lib/reseller-analytics.js');
  const nested = page([reseller], 1, 20), actual = h.readAnalyticsResult(nested, 'page');
  assert.equal(actual.period, nested.period); assert.equal(actual.snapshotAt, nested.snapshotAt);
  assert.equal(actual.data.content, nested.data.content); assert.equal(actual.data.content[0].metrics, metrics);
  assert.deepEqual([actual.data.number, actual.data.size, actual.data.totalElements, actual.data.totalPages], [1, 20, 41, 3]);
  assert.equal(nested.data.number, undefined, 'normalization does not mutate the response');
  const legacy = envelope({ content: [reseller], ...nested.data.page, first: false, last: false });
  assert.equal(h.readAnalyticsResult(legacy, 'page'), legacy);
  const empty = envelope({ content: [], page: { number: 0, size: 20, totalElements: 0, totalPages: 0 } });
  assert.deepEqual(h.readAnalyticsResult(empty, 'page').data.content, []);
  for (const metadata of [{}, { ...nested.data.page, size: 0 }, { ...nested.data.page, number: -1 }, { ...nested.data.page, totalPages: '3' }, { ...nested.data.page, totalElements: -1 }]) {
    assert.throws(() => h.readAnalyticsResult(envelope({ content: [reseller], page: metadata }), 'page'), /page could not be read/);
  }
  assert.throws(() => h.readAnalyticsResult(envelope({ content: null, page: nested.data.page }), 'page'));
});

test('every analytics table renders nested backend pages and preserves server pagination', async t => {
  for (const kind of ['directory', 'activities', 'breakdown', 'invitees']) await t.test(kind, async t => {
    const row = kind === 'activities' ? { transactionId: 7, transactionReference: 'TX-example', status: 'COMPLETED' } : kind === 'breakdown' ? { key: 'tv', label: 'TV', metrics } : reseller;
    const result = query => page([row], query.page, query.size);
    const handler = kind === 'directory' ? result : (_id, query) => result(query);
    const f = await fixture(t, 'components/resellers/AnalyticsTables.js', { kind, ...(kind === 'invitees' ? { accountId: 42 } : {}) }, { [kind]: handler });
    assert.equal(f.resource().error, undefined); assert.deepEqual(f.table().rows, [row]);
    assert.equal(f.table().totalElements, 41); assert.equal(f.table().totalPages, 3);
    assert.equal(f.table().page, 0); assert.equal(f.table().pageSize, 20); assert.equal(f.table().canPrev, false); assert.equal(f.table().canNext, true);
    f.table().onPageChange(2); await f.view.flush();
    const args = f.state.calls.at(-1).args, query = args[kind === 'directory' ? 0 : 1];
    assert.equal(query.page, 2); assert.equal(f.table().page, 2); assert.equal(f.table().canPrev, true); assert.equal(f.table().canNext, false);
    f.state.handlers[kind] = () => envelope({ content: [], page: { number: 0, size: 20, totalElements: 0, totalPages: 0 } });
    f.table().onPageChange(0); await f.view.flush();
    assert.deepEqual(f.table().rows, []); assert.equal(f.table().totalElements, 0); assert.equal(f.table().canNext, false); assert.equal(f.resource().error, undefined);
  });
});

test('summary cards disclose incomplete USD and pending reward synchronization without zeroing unknown values', async t => {
  const f = await fixture(t, 'components/resellers/AnalyticsCommon.js', { resellerCount: 100, metrics: { ...metrics, usd: { ...metrics.usd, volume: null, netRevenue: null, knownVolume: '900.10', missingConversionCount: 2 } } }, {}, 'MetricCards');
  assert.match(f.view.text(), /Resellers100/); assert.match(f.view.text(), /Sale volumeUnavailable/); assert.match(f.view.text(), /Known portion: 900.10 USD/); assert.match(f.view.text(), /Fondeka net revenueUnavailable/); assert.match(f.view.text(), /2 sales have incomplete/); assert.match(f.view.text(), /2 transactions await reward synchronization/);
});

test('reseller commission appears in summary and profile cards and every aggregate table without substituting available points', async t => {
  for (const resellerCount of [100, undefined]) {
    const f = await fixture(t, 'components/resellers/AnalyticsCommon.js', { resellerCount, metrics }, {}, 'MetricCards');
    assert.match(f.view.text(), /Reseller commission4.00 USD/);
  }
  for (const kind of ['directory', 'breakdown', 'invitees']) {
    const f = await fixture(t, 'components/resellers/AnalyticsTables.js', { kind, ...(kind === 'invitees' ? { accountId: 42 } : {}) });
    const column = f.table().columns.find(column => column.key === 'resellerCommission');
    assert.equal(column.label, 'Reseller commission'); assert.equal(column.render({ metrics }), '4.00 USD');
    assert.equal(column.render({ metrics: { usd: { resellerCost: null } } }), 'Unavailable');
    assert.equal(column.render({ metrics: { usd: { resellerCost: 0 } } }), '0.00 USD');
  }
});

test('purchase commission uses the captured USD cost independently of native reward points', async t => {
  const f = await fixture(t, 'components/resellers/AnalyticsTables.js', { kind: 'activities' });
  const column = f.table().columns.find(column => column.key === 'resellerCommission');
  assert.equal(column.render({ resellerCostUsd: '2.50', rewardPoints: '5000', rewardCurrency: 'CDF' }), '2.50 USD');
  assert.equal(column.render({ resellerCostUsd: 0 }), '0.00 USD');
  assert.equal(column.render({ rewardPoints: 5, rewardCurrency: 'USD' }), 'Unavailable');
  const d = await fixture(t, 'components/resellers/AnalyticsTables.js', { row: { transactionId: 7, resellerCostUsd: '2.50' } }, {}, 'ActivityDetails');
  const rows = d.view.nodes().filter(node => node.type === 'facts').flatMap(node => node.props.rows);
  assert.deepEqual(rows.find(([label]) => label === 'Reseller commission'), ['Reseller commission', '2.50 USD']);
});

test('workspace fetches summary totals for the full applied filter set, never from a displayed page, and drafts do not trigger reads', async t => {
  const f = await fixture(t, 'components/resellers/AnalyticsPanel.js', {}, {}, 'AnalyticsWorkspace');
  const filters = () => f.view.nodes().find(node => node.type === 'analytics-filters').props;
  const table = () => f.view.nodes().find(node => node.type === 'analytics-table').props;
  const cards = () => f.view.nodes().find(node => node.type?.name === 'MetricCards').props;
  assert.equal(cards().resellerCount, 100); assert.equal(cards().metrics.usd.volume, '1234.56');
  assert.equal(filters().dirty, false);
  assert.deepEqual(f.state.calls[0].args[0], table().filters); assert.equal(f.state.calls[0].args[0].page, undefined);
  filters().setDraft(previous => ({ ...previous, countryCodes: 'CD', statuses: 'FAILED', blacklisted: false })); await f.view.flush(); assert.equal(f.state.calls.length, 1); assert.equal(filters().dirty, true);
  filters().onApply(); await f.view.flush(); assert.equal(f.state.calls.length, 2);
  assert.equal(table().filters.statuses, 'FAILED'); assert.equal(table().filters.blacklisted, 'false'); assert.deepEqual(f.state.calls[1].args[0], table().filters);
  assert.equal(filters().dirty, false);
  table().onOpenReseller(42); await f.view.flush(); assert.equal(f.view.nodes().find(node => node.type === 'analytics-detail').props.accountId, 42);
  f.view.nodes().find(node => node.type === 'analytics-detail').props.onManage(42); await f.view.flush(); assert.equal(f.state.managed, 42);
  await f.view.click('All activities'); assert.equal(table().kind, 'activities'); assert.equal(f.state.calls.length, 2);
});

test('directory pagination and sorting use correct server queries and do not request summary on each page', async t => {
  const f = await fixture(t, 'components/resellers/AnalyticsTables.js', { kind: 'directory' });
  assert.equal(f.table().totalElements, 41); assert.equal(f.table().rows.length, 1);
  f.table().onPageChange(1); await f.view.flush(); assert.equal(f.state.calls.at(-1).args[0].page, 1);
  await f.change('Sort by', 'NET_REVENUE_USD'); assert.equal(f.state.calls.at(-1).args[0].page, 0); assert.equal(f.state.calls.at(-1).args[0].sortBy, 'NET_REVENUE_USD');
  await f.change('Rows per page', '100'); assert.equal(f.state.calls.at(-1).args[0].size, 100); assert.ok(f.state.calls.every(call => call.name === 'directory'));
});

test('activities and group breakdowns select endpoint-specific sorts, keep all filters and paginate independently', async t => {
  const a = await fixture(t, 'components/resellers/AnalyticsTables.js', { kind: 'activities', accountId: 42, filters: { from: '2026-11-01', to: '2026-11-30', timeZone: 'UTC', statuses: 'FAILED,UNKNOWN', origins: 'INVITEE_PURCHASE', salesOnly: false } });
  assert.equal(a.state.calls[0].args[0], 42); assert.equal(a.state.calls[0].args[1].sortBy, 'CREATED_AT'); assert.equal(a.state.calls[0].args[1].statuses, 'FAILED,UNKNOWN');
  const sorts = a.view.nodes().find(node => node.props['aria-label'] === 'Sort by').props.children.map(option => option.props.value); assert.ok(!sorts.includes('SALES_COUNT'));
  await a.change('Sort by', 'REWARD_POINTS'); assert.match(a.view.text(), /native numbers/);
  const b = await fixture(t, 'components/resellers/AnalyticsTables.js', { kind: 'breakdown', accountId: 42 }); await b.change('Group by', 'MONTH');
  assert.equal(b.state.calls.at(-1).args[1].groupBy, 'MONTH'); assert.equal(b.state.calls.at(-1).args[1].page, 0); assert.match(b.view.text(), /counts overlap across groups/);
});

test('activity status composes with the real shared badge and a missing attribution is never presented as inheritance', async t => {
  const f = await fixture(t, 'components/resellers/AnalyticsTables.js', { kind: 'activities' });
  const columns = f.table().columns;
  const cell = columns.find(column => column.key === 'status').render({ status: 'COMPLETED' });
  const badgeProps = cell.props.children[0].props;
  const compileBadge = await compileComponent(path.join(root, 'components/TransactionStatusBadge.js'));
  const Badge = compileBadge(require('react')).default;
  assert.equal(Badge(badgeProps).props.title, 'COMPLETED');
  assert.equal(columns.find(column => column.key === 'origin').render({ origin: null }), 'Not captured');
});

test('reseller detail drops directory thresholds, separates current points, and exposes read-only rules plus existing management navigation', async t => {
  const f = await fixture(t, 'components/resellers/AnalyticsDetail.js', { accountId: 42, filters: { from: '2026-11-01', to: '2026-11-30', timeZone: 'UTC', minSales: '100', countryCodes: 'RW', statuses: 'UNKNOWN', origins: 'INVITEE_PURCHASE' }, onClose: () => {} });
  const sent = f.state.calls[0].args[1]; assert.equal(sent.minSales, undefined); assert.equal(sent.countryCodes, undefined); assert.equal(sent.statuses, 'UNKNOWN');
  assert.equal(f.view.nodes().find(node => node.type === 'analytics-table').props.kind, 'activities');
  await f.view.click('Invitees'); assert.equal(f.view.nodes().find(node => node.type === 'analytics-table').props.kind, 'invitees');
  await f.view.click('Current points & eligibility'); assert.match(f.view.text(), /independent of the selected reporting period/);
  const points = f.view.nodes().find(node => node.type === 'data-table').props;
  assert.equal(points.rows.length, 2); assert.equal(points.columns.find(column => column.key === 'available').render(points.rows[0]), '1.123456789012345678');
  await f.view.click('Account rules & behavior'); assert.ok(f.view.nodes().some(node => node.type === 'data-table' && node.props.emptyLabel.includes('commission overrides')));
  await f.view.click('Enrollment & account settings'); assert.equal(f.state.managed, 42); assert.ok(f.state.calls.every(call => call.name === 'detail'));
});

test('late filter/session responses are discarded, active reads are aborted, and failed loads do not show stale financial rows', async t => {
  let release;
  const f = await fixture(t, 'components/resellers/AnalyticsTables.js', { kind: 'directory' }, { directory: query => query.query === 'second' ? page([{ ...reseller, displayName: 'Second account scope' }]) : new Promise(resolve => { release = resolve; }) });
  assert.equal(f.table(), undefined); const firstSignal = f.state.calls[0].args[1];
  f.props.filters = { ...f.props.filters, query: 'second' }; await f.view.flush(); assert.equal(firstSignal.aborted, true); assert.equal(f.table().rows[0].displayName, 'Second account scope');
  release(page([reseller])); await f.view.flush(); assert.equal(f.table().rows[0].displayName, 'Second account scope');
  f.state.handlers.directory = () => { throw fail(403, 'Denied by server'); }; f.state.auth = session('ADMIN', 'admin-2'); await f.view.flush();
  assert.equal(f.table(), undefined); assert.match(f.resource().error, /Denied by server/);
  f.state.handlers.directory = () => page([]); f.resource().reload(); await f.view.flush(); assert.equal(f.table().rows.length, 0);
});

test('all dashboard roles can request analytics; missing deployment and permission errors are honest unavailable states', async t => {
  for (const role of ['STAFF', 'ASSISTANT', 'ADMIN', 'SUPER_ADMIN']) {
    const f = await fixture(t, 'components/resellers/AnalyticsPanel.js'); f.state.auth = session(role, role); await f.view.flush(); assert.ok(f.view.nodes().some(node => node.type?.name === 'AnalyticsWorkspace'));
  }
  const denied = await fixture(t, 'components/resellers/AnalyticsPanel.js'); denied.state.calls.length = 0; denied.state.auth = session('CUSTOMER'); await denied.view.flush(); assert.match(denied.view.text(), /Permission denied/); assert.equal(denied.state.calls.length, 0); assert.ok(!denied.view.nodes().some(node => node.type?.name === 'AnalyticsWorkspace'));
  const missing = await fixture(t, 'components/resellers/AnalyticsPanel.js', {}, { options: () => { throw fail(404, 'Not deployed'); } }); assert.ok(!missing.view.nodes().some(node => node.type?.name === 'AnalyticsWorkspace')); assert.equal(missing.state.calls.length, 1);
  missing.state.handlers.options = () => missing.state.options; missing.resource().reload(); await missing.view.flush(); assert.ok(missing.view.nodes().some(node => node.type?.name === 'AnalyticsWorkspace'));
});

test('analytics errors and retry controls render the backend error without claiming an empty result', async t => {
  let retries = 0;
  const f = await fixture(t, 'components/resellers/AnalyticsCommon.js', { resource: { error: 'Backend not deployed', loading: false, reload: () => { retries++; } } }, {}, 'AnalyticsStatus');
  assert.match(f.view.text(), /Backend not deployed/); assert.doesNotMatch(f.view.text(), /No matching records/); await f.view.click('Retry analytics'); assert.equal(retries, 1);
});


test('current roster defaults exclude removed enrollments and clearing filters cannot add them implicitly', async () => {
  const h = await load('lib/reseller-analytics.js'), server = await options();
  const defaults = h.analyticsDefaults(server);
  assert.equal(h.analyticsFilters(defaults).enrollmentStates, 'ACTIVE,SUSPENDED');
  for (const enrollmentStates of ['', null, undefined, []]) assert.equal(h.analyticsFilters({ ...defaults, enrollmentStates }).enrollmentStates, 'ACTIVE,SUSPENDED');
  assert.equal(h.analyticsFilters({ ...defaults, enrollmentStates: 'REMOVED' }).enrollmentStates, 'REMOVED');
  assert.equal(h.analyticsSingleFilters(h.analyticsFilters(defaults)).enrollmentStates, undefined);
  for (const [preset] of h.ANALYTICS_RANKINGS) assert.equal(h.analyticsRanking(preset, h.analyticsFilters(defaults)).filters.enrollmentStates, 'ACTIVE,SUSPENDED');
});
