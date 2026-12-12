export const regidesoAdminAccess = profile => ['ADMIN', 'SUPER_ADMIN'].includes(profile?.role)
  && profile?.reportAccess?.restricted === false;

const code = value => String(value ?? '').trim().toUpperCase();
export const isRegidesoPayment = transaction => code(transaction?.service) === 'BILL_PAYMENTS'
  && [transaction?.billProductCode, transaction?.billProductName, transaction?.billProviderName].some(value => code(value) === 'REGIDESO');

export const regidesoCanCheck = transaction => isRegidesoPayment(transaction)
  && ['PAY_WATER_BILL', 'BUSINESS_API_BILL_PAYMENT'].includes(code(transaction.action))
  && code(transaction.status) === 'MANUAL_INTERVENTION_REQUIRED' && !transaction.refunded && !transaction.refundedAt
  && Number.isSafeInteger(Number(transaction.transactionId || transaction.id)) && Number(transaction.transactionId || transaction.id) > 0;

export function regidesoSites(value) {
  if (!Array.isArray(value) || value.some(site => !site || !(typeof site.id === 'string' && site.id.trim() || Number.isSafeInteger(site.id) && site.id > 0)
    || typeof site.name !== 'string' || !site.name.trim() || typeof site.acronym !== 'string'
    || !/^[A-Z0-9_-]{2,16}$/.test(site.acronym))) throw new Error('The REGIDESO province list could not be read.');
  if (new Set(value.map(site => site.acronym)).size !== value.length) throw new Error('The REGIDESO province list contains duplicate codes.');
  return value;
}
