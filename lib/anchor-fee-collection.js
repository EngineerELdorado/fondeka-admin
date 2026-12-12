import { formatMoney } from '@/lib/profitability-reports';

export const feeStatuses = ['QUEUED', 'SUBMITTING', 'PENDING', 'COMPLETED', 'REVIEW_REQUIRED', 'FAILED', 'CANCELED'];
export const feeTriggers = ['MONTHLY', 'PAYMENT_SETTLED', 'PAYMENT_DECLINED'];
export const anchorFeeAccess = profile => ['ADMIN', 'SUPER_ADMIN'].includes(profile?.role) && profile?.reportAccess?.restricted === false;
export const canReconcileFee = charge => ['SUBMITTING', 'PENDING', 'REVIEW_REQUIRED'].includes(charge?.status);
export const uncertainFeeSave = error => !Number.isInteger(error?.status) || error.status >= 500 || error.status === 408;
const invalid = code => { throw Object.assign(new Error(code), { code }); };
const positiveId = value => Number.isSafeInteger(Number(value)) && Number(value) > 0;

// Work with decimal strings throughout. Java BigDecimal may serialize using exponents.
export function feeDecimal(value) {
  const match = String(value ?? '').trim().match(/^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
  if (!match) return invalid('invalidPrice');
  const exponent = Number(match[3] || 0), digits = match[1] + (match[2] || ''), point = match[1].length + exponent;
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 100) return invalid('invalidPrice');
  const plain = point <= 0 ? '0.' + '0'.repeat(-point) + digits : point >= digits.length ? digits + '0'.repeat(point - digits.length) : digits.slice(0, point) + '.' + digits.slice(point);
  const [whole, fraction = ''] = plain.split('.');
  return BigInt(whole).toString() + (fraction ? '.' + fraction : '');
}
function scaled(value, places, maxDigits = 16) {
  const plain = feeDecimal(value), [whole, fraction = ''] = plain.split('.');
  if (fraction.length > places || (whole === '0' ? 0 : whole.length) + places > maxDigits) return invalid('invalidPrice');
  return BigInt(whole) * 10n ** BigInt(places) + BigInt(fraction.padEnd(places, '0') || '0');
}
const fromUnits = (units, places) => {
  const digits = units.toString().padStart(places + 1, '0');
  return places ? digits.slice(0, -places) + '.' + digits.slice(-places) : digits;
};
export const feeMoney = value => fromUnits(scaled(value === '' || value == null ? '0' : value, 2), 2);
export function feePercentToFraction(value) {
  const units = scaled(value === '' ? '0' : value, 6);
  if (units > 100000000n) return invalid('invalidPercentage');
  return fromUnits(units, 8);
}
export const feeFractionToPercent = value => fromUnits(scaled(value ?? '0', 8) * 100n, 8).replace(/\.?0+$/, '') || '0';
export function formatFeeAmount(value, locale = 'en', minor = false) {
  if (value == null || typeof value === 'number' && !Number.isSafeInteger(value) && minor) return '—';
  try {
    const units = minor ? BigInt(String(value)) : scaled(value, 2);
    return formatMoney(fromUnits(units, 2), locale) + ' USD';
  } catch { return '—'; }
}
export function checkedFeeSettings(value) {
  if (!value || typeof value.enabled !== 'boolean' || !Number.isSafeInteger(value.version) || value.version < 0 || value.revenueAccountId != null && (typeof value.revenueAccountId !== 'string' || !value.revenueAccountId.trim()) || value.enabled && !value.revenueAccountId) return invalid('invalidResponse');
  return value;
}
export function checkedFeeRules(value) {
  if (!Array.isArray(value) || value.some(rule => !rule?.id || !/^[A-Z][A-Z0-9_]{0,63}$/.test(rule.code) || !feeTriggers.includes(rule.trigger) || typeof rule.enabled !== 'boolean' || typeof rule.description !== 'string' || !rule.description.trim() || typeof rule.collectWhenUnreported !== 'boolean' || rule.fixedAmount == null || rule.minimumAmount == null || rule.percentage == null || rule.cardProductProviderId != null && !positiveId(rule.cardProductProviderId))) return invalid('invalidResponse');
  for (const rule of value) { feeMoney(rule.fixedAmount); feeMoney(rule.minimumAmount); if (rule.maximumAmount != null) feeMoney(rule.maximumAmount); feeFractionToPercent(rule.percentage); }
  return value;
}
export function checkedFeeCharges(value) {
  if (!Array.isArray(value) || value.some(row => typeof row?.reference !== 'string' || !row.reference || !feeStatuses.includes(row.status) || row.currency !== 'USD' || !/^\d+$/.test(String(row.amountMinor)) || typeof row.amountMinor === 'number' && !Number.isSafeInteger(row.amountMinor))) return invalid('invalidResponse');
  return value;
}
export const emptyFeeRule = () => ({ code: '', trigger: 'MONTHLY', cardProductProviderId: '', enabled: false, fixedAmount: '0.00', percentage: '0', minimumAmount: '0.00', maximumAmount: '', description: '', alreadyCollectedField: '', collectWhenUnreported: false });
export function feeRuleDraft(rule) {
  return rule ? { ...rule, cardProductProviderId: rule.cardProductProviderId == null ? '' : String(rule.cardProductProviderId), percentage: feeFractionToPercent(rule.percentage), maximumAmount: rule.maximumAmount ?? '', alreadyCollectedField: rule.alreadyCollectedField ?? '' } : emptyFeeRule();
}
export function feeRuleRequest(draft, original, mappings) {
  const code = draft.code.trim(), description = draft.description.trim();
  if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(code)) return invalid('invalidCode');
  if (!feeTriggers.includes(draft.trigger) || !description || description.length > 200) return invalid('invalidDescription');
  const scope = draft.cardProductProviderId === '' ? null : Number(draft.cardProductProviderId);
  if (scope != null && !positiveId(scope)) return invalid('invalidScope');
  if (original && (code !== original.code || draft.trigger !== original.trigger || scope !== original.cardProductProviderId)) return invalid('immutableRule');
  if (!original && scope != null && !mappings.some(row => Number(row.id) === scope && row.cardProviderName === 'ANCHOR' && row.currency === 'USD')) return invalid('invalidScope');
  const fixedAmount = feeMoney(draft.fixedAmount), minimumAmount = feeMoney(draft.minimumAmount), maximumAmount = String(draft.maximumAmount ?? '').trim() === '' ? null : feeMoney(draft.maximumAmount), percentage = feePercentToFraction(draft.percentage);
  if (maximumAmount != null && scaled(maximumAmount, 2) < scaled(minimumAmount, 2)) return invalid('invalidCap');
  if (draft.trigger === 'MONTHLY' && scaled(percentage, 8) !== 0n) return invalid('monthlyPercentage');
  const field = draft.alreadyCollectedField.trim() || null;
  if (field != null && !/^[a-z][a-z0-9_]{0,63}$/.test(field) || draft.trigger !== 'MONTHLY' && !field) return invalid('invalidField');
  return { ...(original ? { id: original.id } : {}), code, trigger: draft.trigger, cardProductProviderId: scope, enabled: Boolean(draft.enabled), fixedAmount, percentage, minimumAmount, maximumAmount, description, alreadyCollectedField: field, collectWhenUnreported: Boolean(draft.collectWhenUnreported) };
}
export function feePrimaryTransaction(charge, rules) {
  if (positiveId(charge.originTransactionId)) return { id: charge.originTransactionId, kind: 'originalTransaction' };
  if (rules.find(rule => rule.id === charge.ruleId)?.trigger === 'MONTHLY' && positiveId(charge.transactionId)) return { id: charge.transactionId, kind: 'feeEntry' };
  return null;
}
export const feeTransactionHref = id => positiveId(id) ? `/dashboard/transactions?transactionId=${encodeURIComponent(id)}` : null;
export const feeAmountFields = row => row?.action === 'CARD_SERVICE_FEE'
  ? { ...row, amount: row.internalFeeAmount ?? row.grossAmount ?? row.allFees, usdAmount: row.usdInternalFeeAmount ?? row.usdGrossAmount ?? row.usdAllFees }
  : row;
export function feeErrorKey(code) {
  if (/ORIGIN|LINK/.test(code || '') && code !== 'CHARGE_LOOKUP_NOT_FOUND') return 'errorOrigin';
  return ({ SUBMISSION_OUTCOME_UNKNOWN: 'errorUnknown', CHARGE_LOOKUP_NOT_FOUND: 'errorNotFound', LOOKUP_UNAVAILABLE: 'errorLookup', CHARGE_RESPONSE_REQUIRES_REVIEW: 'errorReview' })[code] || 'errorOther';
}
