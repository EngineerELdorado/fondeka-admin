export const METRIC_SORTS = ['ACTIVITY_COUNT', 'SALES_COUNT', 'OWN_SALES_COUNT', 'INVITEE_SALES_COUNT', 'VOLUME_USD', 'NET_REVENUE_USD', 'REWARD_COST_USD', 'AVERAGE_SALE_USD', 'FAILED_COUNT', 'PENDING_COUNT', 'REFUNDED_COUNT', 'BUYER_COUNT', 'PRODUCT_COUNT', 'LAST_ACTIVITY_AT', 'LAST_SALE_AT'];
export const ANALYTICS_SORTS = {
  directory: [...METRIC_SORTS, 'ACCOUNT_ID', 'NAME', 'COUNTRY', 'ENROLLED_AT', 'ENABLED_SINCE', 'INVITEE_COUNT'],
  activities: ['CREATED_AT', 'AMOUNT', 'STATUS', 'REWARD_POINTS', 'VOLUME_USD', 'NET_REVENUE_USD'],
  breakdown: [...METRIC_SORTS, 'NAME'], invitees: [...METRIC_SORTS, 'ACCOUNT_ID', 'NAME', 'COUNTRY']
};
export const ANALYTICS_RANKINGS = [['sales', 'Most sales', 'SALES_COUNT'], ['volume', 'Highest volume', 'VOLUME_USD'], ['commission', 'Highest commission', 'REWARD_COST_USD'], ['revenue', 'Highest net revenue', 'NET_REVENUE_USD'], ['recent', 'Recent activity', 'LAST_ACTIVITY_AT'], ['inactive', 'No activity', 'LAST_ACTIVITY_AT']];
export const ANALYTICS_FILTER_GROUPS = [
  ['Reseller profile', [
    ['accountIds', 'Reseller account IDs', 'ids'], ['kycStatuses', 'KYC statuses', 'list'], ['blacklisted', 'Blacklisted', 'boolean'],
    ['selfEnrollmentSuspended', 'Self-enrollment suspended', 'boolean'], ['inviterAccountId', 'Inviter account ID', 'id'],
    ['enrolledFrom', 'Enrolled from', 'start'], ['enrolledTo', 'Enrolled through', 'end'], ['lastActiveFrom', 'Last active from', 'start'], ['lastActiveTo', 'Last active through', 'end']
  ]],
  ['Purchases & attribution', [
    ['transactionReference', 'Exact transaction reference', 'reference'], ['buyerAccountIds', 'Buyer account IDs', 'ids'], ['buyerCountryCodes', 'Buyer countries', 'countries'],
    ['origins', 'Purchase origin', 'list'], ['statuses', 'Transaction status', 'list'], ['services', 'Services', 'list'], ['actions', 'Actions', 'list'],
    ['billProductIds', 'Bill product IDs', 'ids'], ['billProviderIds', 'Bill provider IDs', 'ids'], ['paymentMethodTypes', 'Payment method types', 'list'],
    ['currencies', 'Transaction currencies', 'currencies'], ['rewardStatuses', 'Reward status', 'list'], ['rewardModes', 'Captured reward mode', 'list']
  ]],
  ['Metric ranges', [
    ['minSales', 'Minimum successful sales', 'count'], ['maxSales', 'Maximum successful sales', 'count'],
    ['minVolumeUsd', 'Minimum volume (USD)', 'amount'], ['maxVolumeUsd', 'Maximum volume (USD)', 'amount'],
    ['minNetRevenueUsd', 'Minimum net revenue (USD)', 'signedAmount'], ['maxNetRevenueUsd', 'Maximum net revenue (USD)', 'signedAmount']
  ]]
];
const profileFields = new Set(['query', 'countryCodes', 'enrollmentStates', 'activity', ...ANALYTICS_FILTER_GROUPS[0][1].map(([key]) => key), ...ANALYTICS_FILTER_GROUPS[2][1].map(([key]) => key)]);
const filterFields = [['query', '', 'query'], ['countryCodes', '', 'countries'], ['enrollmentStates', '', 'list'], ['activity', '', 'value'], ...ANALYTICS_FILTER_GROUPS.flatMap(([, fields]) => fields)];
const day = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const integer = (value, zero = false) => /^\d+$/.test(value) && BigInt(value) >= (zero ? 0n : 1n) && BigInt(value) <= 9223372036854775807n;
const split = value => (Array.isArray(value) ? value : String(value).split(',')).map(item => String(item).trim());

export function readAnalyticsOptions(value) {
  if (!value || value.currency !== 'USD' || !['enrollmentStates', 'groupBy', 'ordering', 'activityPresence'].every(key => Array.isArray(value[key]) && value[key].length && value[key].every(item => typeof item === 'string')) || typeof value.defaultSalesOnly !== 'boolean' || !Number.isInteger(value.defaultDays) || value.defaultDays < 1 || !Number.isInteger(value.maximumPageSize) || value.maximumPageSize < 1) throw new Error('Reseller analytics is unavailable on this backend. Refresh after deployment.');
  return value;
}
export function analyticsDefaults(options, now = new Date()) {
  const to = now.toISOString().slice(0, 10), from = new Date(`${to}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - options.defaultDays + 1);
  return { from: from.toISOString().slice(0, 10), to, timeZone: 'UTC', allTime: false, salesOnly: options.defaultSalesOnly, query: '', countryCodes: '', enrollmentStates: ['ACTIVE', 'SUSPENDED'].filter(state => options.enrollmentStates.includes(state)).join(','), activity: '' };
}
const decimal = value => /^-?\d+(?:\.\d+)?$/.test(value) && value.length < 200;
const greater = (a, b) => {
  const parts = [a, b].map(value => value.split('.')), scale = Math.max(...parts.map(value => value[1]?.length || 0));
  return BigInt(parts[0][0] + (parts[0][1] || '').padEnd(scale, '0')) > BigInt(parts[1][0] + (parts[1][1] || '').padEnd(scale, '0'));
};
export function analyticsFilters(draft, single = false) {
  const timeZone = String(draft.timeZone || 'UTC').trim();
  try { new Intl.DateTimeFormat('en', { timeZone }).format(); } catch { throw new Error('Choose a valid IANA reporting timezone.'); }
  const out = { timeZone, salesOnly: draft.salesOnly !== false };
  if (draft.allTime === true) out.allTime = true;
  else {
    if (!day(draft.from) || !day(draft.to) || draft.from > draft.to || draft.from < '1970-01-01' || draft.to > '9998-12-31') throw new Error('Choose a valid start and end date, in order.');
    out.from = draft.from; out.to = draft.to;
  }
  for (const [key, label, type] of filterFields) {
    if (single && profileFields.has(key)) continue;
    const raw = draft[key];
    if (raw == null || raw === '' || Array.isArray(raw) && !raw.length) continue;
    const value = typeof raw === 'boolean' ? String(raw) : String(raw).trim();
    if (!value) continue;
    if (['ids', 'list', 'countries', 'currencies'].includes(type)) {
      const values = [...new Set(split(raw))];
      if (!values.length || values.length > 50 || values.some(item => !item || type === 'ids' && !integer(item) || type === 'countries' && !/^[a-z]{2}$/i.test(item) || type === 'currencies' && !/^[a-z]{3,16}$/i.test(item))) throw new Error(`Check ${label || key}: use at most 50 valid values.`);
      out[key] = (type === 'ids' ? values : values.map(item => item.toUpperCase())).join(',');
    } else if (type === 'id' || type === 'count') {
      if (!integer(value, type === 'count')) throw new Error(`${label} must be ${type === 'count' ? 'a nonnegative' : 'a positive'} whole number.`); out[key] = value;
    } else if (type === 'amount' || type === 'signedAmount') {
      if (!decimal(value) || type === 'amount' && value.startsWith('-')) throw new Error(`Enter a valid ${label.toLowerCase()}.`); out[key] = value;
    } else if (type === 'boolean') {
      if (!['true', 'false'].includes(value)) throw new Error(`Choose a valid ${label.toLowerCase()} filter.`); out[key] = value;
    } else if (type === 'start' || type === 'end') {
      // These controls are explicitly UTC. Include the selected end second using
      // the backend's exclusive upper bound, without changing the report timezone.
      const parsed = new Date(`${value}Z`);
      if (!Number.isFinite(parsed.getTime()) || !day(value.slice(0, 10)) || parsed.toISOString().slice(0, 10) !== value.slice(0, 10)) throw new Error(`Choose a valid ${label.toLowerCase()}.`);
      out[key] = new Date(parsed.getTime() + (type === 'end' ? value.includes('.') ? 1 : 1000 : 0)).toISOString();
    } else { if (value.length > (type === 'query' ? 120 : type === 'reference' ? 64 : 200)) throw new Error(`${label || 'Search'} is too long.`); out[key] = value; }
  }
  for (const [min, max] of [['minSales', 'maxSales'], ['minVolumeUsd', 'maxVolumeUsd'], ['minNetRevenueUsd', 'maxNetRevenueUsd']]) if (out[min] != null && out[max] != null && greater(out[min], out[max])) throw new Error('A minimum cannot exceed its maximum.');
  for (const [from, to] of [['enrolledFrom', 'enrolledTo'], ['lastActiveFrom', 'lastActiveTo']]) if (out[from] && out[to] && out[from] >= out[to]) throw new Error('Start must be before the exclusive end.');
  if (!single && !out.enrollmentStates) out.enrollmentStates = 'ACTIVE,SUSPENDED';
  return out;
}
export function analyticsSingleFilters(filters) { return Object.fromEntries(Object.entries(filters).filter(([key]) => !profileFields.has(key))); }
export function analyticsRanking(preset, filters) {
  const item = ANALYTICS_RANKINGS.find(([key]) => key === preset);
  if (!item) throw new Error('Choose a supported ranking.');
  const next = { ...filters };
  if (preset === 'inactive') next.activity = 'WITHOUT_ACTIVITY';
  else if (next.activity === 'WITHOUT_ACTIVITY') delete next.activity;
  return { filters: next, sortBy: item[2], direction: 'DESC' };
}
export function analyticsPageQuery(filters, kind, { page = 0, size = 20, sortBy, direction = 'DESC', groupBy } = {}, options) {
  if (!Number.isInteger(page) || page < 0 || page > 100000 || !Number.isInteger(size) || size < 1 || size > Math.min(100, options.maximumPageSize)) throw new Error('Invalid analytics page.');
  const sort = sortBy || (kind === 'activities' ? 'CREATED_AT' : kind === 'breakdown' ? 'VOLUME_USD' : 'SALES_COUNT');
  if (!ANALYTICS_SORTS[kind]?.includes(sort) || !options.ordering.includes(sort) || !['ASC', 'DESC'].includes(direction)) throw new Error('Choose a supported ordering for this view.');
  if (kind === 'breakdown' && !options.groupBy.includes(groupBy)) throw new Error('Choose a supported breakdown.');
  return { ...filters, page, size, sortBy: sort, direction, ...(kind === 'breakdown' ? { groupBy } : {}) };
}
export function readAnalyticsResult(value, kind) {
  if (!value?.period || !value.snapshotAt || !value.data || !value.period.timeZone || !value.period.start || !value.period.endExclusive) throw new Error('The backend returned an incomplete analytics response. Refresh to retry.');
  if (kind === 'page') {
    // Spring Data VIA_DTO nests pagination under data.page. Normalize it for
    // the tables while retaining compatibility with older flat Page responses.
    const page = value.data.page ?? value.data;
    if (!Array.isArray(value.data.content) || !Number.isInteger(page.totalElements) || page.totalElements < 0 || !Number.isInteger(page.totalPages) || page.totalPages < 0 || !Number.isInteger(page.number) || page.number < 0 || !Number.isInteger(page.size) || page.size < 1) throw new Error('The analytics page could not be read.');
    if (page !== value.data) return { ...value, data: { ...value.data, number: page.number, size: page.size, totalElements: page.totalElements, totalPages: page.totalPages } };
  }
  if (kind === 'summary' && (!Number.isInteger(value.data.resellerCount) || !value.data.metrics?.usd) || kind === 'detail' && (!value.data.reseller?.accountId || !value.data.reseller.metrics?.usd || String(value.data.currentPointsAndEligibility?.accountId) !== String(value.data.reseller.accountId) || String(value.data.enrollment?.accountId) !== String(value.data.reseller.accountId) || !Array.isArray(value.data.currentPointsAndEligibility?.pointsByCurrency) || !Array.isArray(value.data.currentPointsAndEligibility?.billProducts) || !Array.isArray(value.data.commissionRules) || !Array.isArray(value.data.behaviorPolicies))) throw new Error('The analytics totals or profile could not be read.');
  return value;
}
export function analyticsDecimal(value, locale = 'en', minimum = 0) {
  if (value == null || value === '') return 'Unavailable';
  let text = String(value);
  const scientific = /^(-?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(text);
  if (scientific) {
    const digits = scientific[2] + (scientific[3] || ''), index = scientific[2].length + Number(scientific[4]);
    if (Math.abs(index) > 400) return 'Unavailable';
    text = scientific[1] + (index <= 0 ? '0.' + '0'.repeat(-index) + digits : index >= digits.length ? digits + '0'.repeat(index - digits.length) : digits.slice(0, index) + '.' + digits.slice(index));
  }
  if (!decimal(text)) return 'Unavailable';
  const [whole, fraction = ''] = text.split('.'), separator = new Intl.NumberFormat(locale).formatToParts(1.1).find(part => part.type === 'decimal').value;
  const negativeZero = whole === '-0' ? '-' : '';
  return negativeZero + new Intl.NumberFormat(locale).format(BigInt(whole)) + (fraction.length || minimum ? separator + fraction.padEnd(minimum, '0') : '');
}
export const analyticsUsd = (value, locale) => value == null ? 'Unavailable' : `${analyticsDecimal(value, locale, 2)} USD`;
