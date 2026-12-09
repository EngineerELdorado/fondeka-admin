import { isRegulatorRestrictedRecord, isRegulatorRestrictedService } from './regulator-presentation';

// Review new service/action codes before including their aggregates in this view.
const services = new Set([
  'CARD', 'BILL_PAYMENTS', 'AIRTIME_AND_DATA', 'E_SIM', 'PAYMENT_REQUEST',
  'BANK_ACCOUNT', 'BANK_ACCOUNTS', 'COMMERCE', 'BUSINESS_API', 'BUSINESS_TOOLS'
]);
const actions = new Set([
  'PAY_INTERNET_BILL', 'PAY_TV_SUBSCRIPTION', 'PAY_ELECTRICITY_BILL', 'PAY_WATER_BILL',
  'BUY_GIFT_CARD', 'PAY_NETFLIX', 'FUND_CARD', 'WITHDRAW_FROM_CARD', 'BUY_CARD',
  'CARD_ONLINE_PAYMENT', 'CARD_PAYMENT_REVERSAL', 'CARD_MAINTENANCE', 'ORDER_BANK_ACCOUNT',
  'REQUEST_PAYMENT', 'PAY_REQUEST', 'BUSINESS_API_COLLECTION', 'BUSINESS_API_PAYOUT',
  'BUSINESS_API_BILL_PAYMENT', 'BUSINESS_TOOLS_ACCESS', 'BUSINESS_TOOLS_PAYMENT_REQUESTS_ACCESS',
  'BUSINESS_TOOLS_ONLINE_STORES_ACCESS', 'BUSINESS_TOOLS_POS_ACCESS', 'BUSINESS_TOOLS_API_ACCESS',
  'E_SIM_PURCHASE', 'E_SIM_TOPUP', 'SEND_AIRTIME', 'SEND_DATA_BUNDLES',
  'CREATE_COMMERCE_STORE', 'COMMERCE_CHECKOUT_PAYMENT'
]);
const code = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
const number = value => !['string', 'number'].includes(typeof value) || String(value).trim() === '' || !Number.isFinite(Number(value)) ? null : Number(value);
const restrictedLabel = value => isRegulatorRestrictedService(value) || /(?:^|[^a-z])credits?(?:$|[^a-z])/i.test(String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, ''));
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
