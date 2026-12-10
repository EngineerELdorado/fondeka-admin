import { isRegulatorRestrictedRecord, isRegulatorRestrictedService } from './regulator-presentation';

// Review new service/action codes before including their aggregates in this view.
const services = new Set([
  'CARD', 'BILL_PAYMENTS', 'AIRTIME_AND_DATA', 'E_SIM', 'BANK_ACCOUNT', 'BANK_ACCOUNTS'
]);
const actions = new Set([
  'PAY_INTERNET_BILL', 'PAY_TV_SUBSCRIPTION', 'PAY_ELECTRICITY_BILL', 'PAY_WATER_BILL',
  'BUY_GIFT_CARD', 'PAY_NETFLIX', 'FUND_CARD', 'WITHDRAW_FROM_CARD', 'BUY_CARD',
  'CARD_ONLINE_PAYMENT', 'CARD_PAYMENT_REVERSAL', 'CARD_MAINTENANCE', 'ORDER_BANK_ACCOUNT',
  'E_SIM_PURCHASE', 'E_SIM_TOPUP', 'SEND_AIRTIME', 'SEND_DATA_BUNDLES'
]);
const code = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
const number = value => !['string', 'number'].includes(typeof value) || String(value).trim() === '' || !Number.isFinite(Number(value)) ? null : Number(value);
const restrictedLabel = value => isRegulatorRestrictedService(value) || /(?:^|[^a-z])(credits?|rwanda|rwandan|kigali|rw|rwa|coinbase|bitcart|btcpay|commerce|business[ _]+(?:api|tools|activations?)|api[ _]+transactions?|payment[ _]+requests?)(?:$|[^a-z])/i.test(String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, ''));
const visible = row => row && typeof row === 'object' && !Array.isArray(row)
  && !isRegulatorRestrictedRecord(row)
  && ![row.service, row.action, row.billProductName, row.billProviderName].some(restrictedLabel)
  // An aggregate with interest cannot be separated safely by hiding its column.
  && (row.interestRevenue == null || number(row.interestRevenue) === 0);

function financialRow(row, key, label) {
  const revenue = number(row.revenue), referralCost = number(row.referralCost), resellerCost = number(row.resellerCost);
  return {
    key, label,
    count: Number.isSafeInteger(number(row.count)) && number(row.count) >= 0 ? number(row.count) : null,
    volume: number(row.volume),
    providerFees: number(row.providerFees),
    revenue,
    netRevenue: [revenue, referralCost, resellerCost].every(value => value !== null) ? revenue - referralCost - resellerCost : null
  };
}

export function regulatorDashboardTables(data) {
  // Country, status, rail and account aggregates have no service dimension.
  // They need a scoped backend response before they can be included accurately.
  const list = key => Array.isArray(data?.[key]) ? data[key].filter(visible) : [];
  return [
    { key: 'services', rows: list('services').filter(row => services.has(code(row.service))).map(row => financialRow(row, code(row.service), code(row.service))) },
    { key: 'actions', rows: list('actions').filter(row => actions.has(code(row.action))).map(row => financialRow(row, code(row.action), code(row.action))) },
    { key: 'billProducts', rows: list('billProducts').filter(row => Number.isSafeInteger(number(row.billProductId)) && number(row.billProductId) > 0).map(row => financialRow(row, row.billProductId, row.billProductName || `#${row.billProductId}`)) },
    { key: 'billProviders', rows: list('billProviders').filter(row => Number.isSafeInteger(number(row.billProviderId)) && number(row.billProviderId) > 0).map(row => financialRow(row, row.billProviderId, row.billProviderName || `#${row.billProviderId}`)) }
  ];
}


const paymentTypes = new Set(['MOBILE_MONEY', 'BANK', 'AIRTIME']);
const paymentProviders = new Set(['FONDEKA', 'AVADAPAY', 'STRIPE', 'PAYPAL', 'CUSTOMIZED_BANK_PROVIDER', 'RELOADLY', 'UNIPAYMENT', 'ARAKAPAY', 'MAPLERAD', 'PAWAPAY']);
const billTypes = new Set(['TELEVISION', 'ELECTRICITY', 'INTERNET', 'WATER', 'STREAMING', 'AIRTIME', 'DATA', 'BUNDLES', 'ENTERTAINMENT', 'GAMING', 'SHOPPING', 'TRAVELLING', 'OTHERS']);
const billProviderCodes = new Set(['CGAWEB', 'RELOADLY', 'RELOADLY_UTILITIES', 'ZENDIT', 'ARAKA_PAY', 'UMEME', 'DUMMY', 'OSMOSE']);
const rwanda = country => country && [country.alpha2Code, country.alpha3Code, country.countryCode, country.code, country.name].some(value => /^(rw|rwa|rwanda)$/i.test(String(value || '').trim()));
const drcScope = scope => Array.isArray(scope?.includedPaymentMethodCountryCodes)
  && scope.includedPaymentMethodCountryCodes.length === 1 && scope.includedPaymentMethodCountryCodes[0] === 'CD';

export function regulatorDashboardFilterOptions(options) {
  const list = key => Array.isArray(options?.[key]) ? options[key] : [];
  const rwandaIds = new Set(list('countries').filter(rwanda).map(country => String(country.id)));
  const drcIds = new Set(list('countries').filter(country => code(country.alpha2Code) === 'CD').map(country => String(country.id)));
  const drcMethod = record => {
    const method = record?.__catalogEntity || record;
    const countryId = method?.countryId ?? method?.paymentMethodCountryId ?? method?.country?.id;
    if (countryId != null) return drcIds.has(String(countryId));
    return code(method?.country?.alpha2Code ?? method?.paymentMethodCountryCode ?? method?.countryCode) === 'CD';
  };
  const allowedRecord = record => {
    if (!record || typeof record !== 'object' || Array.isArray(record) || isRegulatorRestrictedRecord(record)) return false;
    if (['name', 'displayName', 'code', 'type', 'currency', 'countryName', 'countryCode', 'paymentMethodCountryName', 'paymentMethodCountryCode'].some(key => restrictedLabel(record[key]))) return false;
    if ([record.countryId, record.paymentMethodCountryId, ...(record.countryIds || [])].some(id => id != null && rwandaIds.has(String(id)))) return false;
    if ([...(record.countryCodes || []), ...(record.countryNames || [])].some(restrictedLabel)) return false;
    if ([record.country, ...(record.countries || []), ...(record.__catalogCountries || [])].some(rwanda)) return false;
    return !record.__catalogEntity || allowedRecord(record.__catalogEntity);
  };
  return {
    services: list('services').filter(value => services.has(code(value))),
    actions: list('actions').filter(value => actions.has(code(value))),
    countries: list('countries').filter(country => country && !rwanda(country)),
    paymentMethods: list('paymentMethods').filter(record => allowedRecord(record) && drcMethod(record) && paymentTypes.has(code(record.type || record.__catalogEntity?.type))),
    paymentProviders: list('paymentProviders').filter(record => allowedRecord(record) && paymentProviders.has(code(record.name))),
    billProducts: list('billProducts').filter(record => allowedRecord(record) && billTypes.has(code(record.type || record.__catalogEntity?.type))),
    billProviders: list('billProviders').filter(record => allowedRecord(record) && billProviderCodes.has(code(record.name)))
  };
}

export function regulatorDashboardFilters(filters, options) {
  const next = { ...filters };
  if (next.service && !options.services.includes(code(next.service))) next.service = '';
  if (next.action && !options.actions.includes(code(next.action))) next.action = '';
  for (const [field, group] of Object.entries({ countryId: 'countries', paymentMethodId: 'paymentMethods', paymentProviderId: 'paymentProviders', billProductId: 'billProducts', billProviderId: 'billProviders' })) {
    if (next[field] && !options[group].some(record => String(record.id) === String(next[field]))) next[field] = '';
  }
  return next;
}

export function isReviewDashboardResponse(data) {
  return data?.reviewScope?.version === 1 && data.reviewScope.excludedCountryCodes?.includes('RW')
    && drcScope(data.reviewScope)
    && Array.isArray(data.reviewScope.includedServices) && data.reviewScope.includedServices.length > 0
    && data.reviewScope.includedServices.every(service => services.has(service))
    && data.reviewMetrics && ['newAccounts', 'activeAccounts', 'kycApproved', 'cardsIssued', 'cardTransactions'].every(key => Number.isSafeInteger(data.reviewMetrics[key]) && data.reviewMetrics[key] >= 0);
}

export function regulatorTransactionFilterOptions(options) {
  const allowed = regulatorDashboardFilterOptions(options);
  return { ...allowed, pmps: (options.pmps || []).filter(route =>
    allowed.paymentMethods.some(method => String(method.id) === String(route.paymentMethodId ?? route.paymentMethod?.id ?? route.__catalogEntity?.paymentMethodId))
    && allowed.paymentProviders.some(provider => String(provider.id) === String(route.paymentProviderId ?? route.paymentProvider?.id ?? route.__catalogEntity?.paymentProviderId))) };
}

export function regulatorTransactionFilters(filters, options) {
  const next = regulatorDashboardFilters(filters, options);
  if (next.paymentMethodPaymentProviderId && !options.pmps.some(route => String(route.id) === String(next.paymentMethodPaymentProviderId))) next.paymentMethodPaymentProviderId = '';
  // Use the verified catalogue selector in this view rather than an unrestricted name.
  next.paymentMethodName = '';
  return next;
}

export function isReviewTransactionRow(row) {
  const normalized = value => code(value).replace(/[ -]+/g, '_');
  return visible(row) && services.has(code(row.service)) && actions.has(code(row.action))
    && !['BALANCE', 'CRYPTO', 'CREDIT'].includes(code(row.paymentMethodType))
    && !['FONDEKA_BALANCE', 'PAY_LATER'].includes(normalized(row.paymentMethodName))
    && ![row.billProductCode, row.paymentMethodName, row.countryCode, row.paymentMethodCountryCode].some(restrictedLabel)
    && (row.paymentMethodCountryCode == null || code(row.paymentMethodCountryCode) === 'CD')
    && code(row.currency) !== 'RWF'
    && !['COINBASE', 'BITCART', 'BTCPAY_SERVER'].includes(normalized(row.paymentProviderName))
    && !['fiatWalletBalanceEffect', 'cryptoWalletBalanceEffect'].some(key => code(row[key]) === 'DEBIT')
    && !row.businessApiRequestId;
}

export function reviewTransactionPage(resource) {
  const scope = resource?.reviewScope, meta = resource?.page;
  if (scope?.version !== 1 || !scope.excludedCountryCodes?.includes('RW')
    || !drcScope(scope)
    || !Array.isArray(scope.includedServices) || !scope.includedServices.length || !scope.includedServices.every(value => services.has(value))
    || !['BALANCE', 'CREDIT', 'CRYPTO'].every(type => scope.excludedPaymentMethodTypes?.includes(type))
    || !Array.isArray(resource.content) || !resource.content.every(isReviewTransactionRow)
    || !meta || !['number', 'size', 'totalElements', 'totalPages'].every(key => Number.isSafeInteger(meta[key]) && meta[key] >= 0)
    || meta.size < 1 || resource.content.length > meta.size || meta.totalElements < resource.content.length) {
    throw new Error('The backend could not confirm the filtered review transaction list. Deploy the updated backend, then refresh.');
  }
  return resource;
}
