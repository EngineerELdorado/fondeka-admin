import { formatMoney } from '@/lib/profitability-reports';

export const feeStatuses = ['QUEUED', 'SUBMITTING', 'PENDING', 'COMPLETED', 'REVIEW_REQUIRED', 'FAILED', 'CANCELED'];
export const feeTriggers = ['MONTHLY', 'PAYMENT_SETTLED', 'PAYMENT_DECLINED'];
export const maintenanceModes = ['MANUAL', 'AUTOMATIC'];
export const purchaseFeeTimings = ['AUTHORIZATION', 'SETTLEMENT'];
export const feePricingSources = ['RULE', 'CARD_PRODUCT_ONLINE', 'CARD_PRODUCT_MONTHLY'];
export const feePricingSource = rule => rule?.pricingSource ?? 'RULE';
export const anchorUsdProduct = row => ['ANCHOR', 'BRIDGECARD'].includes(row?.cardProviderName) && (row.providerCurrency || row.currency) === 'USD';
export const feePricingAllowed = (source, trigger) => source === 'RULE' || source === 'CARD_PRODUCT_ONLINE' && trigger === 'PAYMENT_SETTLED' || source === 'CARD_PRODUCT_MONTHLY' && trigger === 'MONTHLY';
export const anchorFeeAccess = profile => ['ADMIN', 'SUPER_ADMIN'].includes(profile?.role) && profile?.reportAccess?.restricted === false;
export const canReconcileFee = charge => ['SUBMITTING', 'PENDING', 'REVIEW_REQUIRED'].includes(charge?.status);
export const uncertainFeeSave = error => !Number.isInteger(error?.status) || error.status >= 500 || error.status === 408;
const invalid = code => { throw Object.assign(new Error(code), { code }); };
const positiveId = value => (typeof value === 'number' || typeof value === 'string' && /^[1-9]\d*$/.test(value)) && Number.isSafeInteger(Number(value)) && Number(value) > 0;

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
const configuredPrice = value => value != null && String(value).trim() !== '';
export function feeMonthlyPrice(product) {
  if (!configuredPrice(product?.monthlyMaintenanceCost) || !configuredPrice(product?.monthlyMaintenanceFeeAmount)) return invalid('monthlyUnconfigured');
  const provider = scaled(product.monthlyMaintenanceCost, 2), revenue = scaled(product.monthlyMaintenanceFeeAmount, 2);
  return { provider: fromUnits(provider, 2), revenue: fromUnits(revenue, 2), total: fromUnits(provider + revenue, 2) };
}
// Admin product percentages are ordinary percentages, not the rule API's fractions.
// Clamp each exact component before rounding half up to cents, then sum the cents.
export function feePurchasePrice(product, amount) {
  const basis = scaled(amount, 2), denominator = 100000000n;
  if (basis <= 0n) return invalid('invalidPreviewAmount');
  const component = (percentage, minimum, maximum) => {
    if (!configuredPrice(percentage) || !configuredPrice(minimum)) return invalid('purchaseUnconfigured');
    const rate = scaled(feePercentToFraction(String(percentage)), 8), floor = scaled(minimum, 2);
    const cap = configuredPrice(maximum) ? scaled(maximum, 2) : null;
    if (cap != null && cap < floor) return invalid('invalidCap');
    let value = basis * rate;
    if (value < floor * denominator) value = floor * denominator;
    if (cap != null && value > cap * denominator) value = cap * denominator;
    return (value + denominator / 2n) / denominator;
  };
  const revenue = component(product?.interchangeFeePercentage, product?.minInterchangeFeeAmount, product?.maxInterchangeFeeAmount);
  const provider = component(product?.providerTransactionFeePercentage, product?.minProviderTransactionFeeAmount, product?.maxProviderTransactionFeeAmount);
  return { provider: fromUnits(provider, 2), revenue: fromUnits(revenue, 2), total: fromUnits(provider + revenue, 2) };
}
export function feePercentToFraction(value) {
  const units = scaled(value === '' ? '0' : value, 6);
  if (units > 100000000n) return invalid('invalidPercentage');
  return fromUnits(units, 8);
}
export const feeFractionToPercent = value => fromUnits(scaled(value ?? '0', 8) * 100n, 8).replace(/\.?0+$/, '') || '0';
export function formatFeeAmount(value, locale = 'en', minor = false) {
  if (value == null || typeof value === 'number' && !Number.isSafeInteger(value) && minor) return '—';
  try {
    const units = minor ? BigInt(String(value)) : scaled(value, 2, 20);
    return formatMoney(fromUnits(units, 2), locale) + ' USD';
  } catch { return '—'; }
}
export function checkedFeeSettings(value) {
  if (!value || typeof value.enabled !== 'boolean' || !Number.isSafeInteger(value.version) || value.version < 0 || value.maintenanceMode != null && !maintenanceModes.includes(value.maintenanceMode) || value.purchaseFeeTiming != null && !purchaseFeeTimings.includes(value.purchaseFeeTiming) || value.revenueAccountId != null && (typeof value.revenueAccountId !== 'string' || !value.revenueAccountId.trim()) || value.enabled && !value.revenueAccountId) return invalid('invalidResponse');
  return value;
}
export function checkedFeeRules(value) {
  if (!Array.isArray(value) || value.some(rule => !rule?.id || !/^[A-Z][A-Z0-9_]{0,63}$/.test(rule.code) || !feeTriggers.includes(rule.trigger) || typeof rule.enabled !== 'boolean' || typeof rule.description !== 'string' || !rule.description.trim() || typeof rule.collectWhenUnreported !== 'boolean' || rule.fixedAmount == null || rule.minimumAmount == null || rule.percentage == null || rule.cardProductProviderId != null && !positiveId(rule.cardProductProviderId))) return invalid('invalidResponse');
  for (const rule of value) { if (!feePricingAllowed(feePricingSource(rule), rule.trigger)) return invalid('invalidResponse'); feeMoney(rule.fixedAmount); feeMoney(rule.minimumAmount); if (rule.maximumAmount != null) feeMoney(rule.maximumAmount); feeFractionToPercent(rule.percentage); }
  return value;
}
export function checkedFeeCharges(value) {
  if (!Array.isArray(value) || value.some(row => typeof row?.reference !== 'string' || !row.reference || !feeStatuses.includes(row.status) || row.currency !== 'USD' || !/^\d+$/.test(String(row.amountMinor)) || typeof row.amountMinor === 'number' && !Number.isSafeInteger(row.amountMinor))) return invalid('invalidResponse');
  for (const row of value) feeChargeSplit(row);
  return value;
}
export function feeChargeSplit(charge) {
  const minor = value => { if (!/^\d+$/.test(String(value)) || typeof value === 'number' && !Number.isSafeInteger(value)) return invalid('invalidResponse'); return BigInt(value); };
  const total = minor(charge.amountMinor);
  if (charge.providerCostMinor == null) return { provider: null, revenue: null };
  const provider = minor(charge.providerCostMinor);
  if (provider > total || charge.fondekaRevenueMinor != null && minor(charge.fondekaRevenueMinor) !== total - provider) return invalid('invalidResponse');
  return { provider: provider.toString(), revenue: (total - provider).toString() };
}
export const feePaidThroughRecovery = charge => charge?.status === 'CANCELED' && charge.errorCode === 'CUSTOMER_FEE_RECOVERY';
export function feeRecoveryPaymentId(charge) {
  const value = charge?.recoveryPaymentId ?? charge?.recovery_payment_id;
  return typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value) ? value : null;
}
export const emptyFeeRule = () => ({ code: '', trigger: 'MONTHLY', pricingSource: 'RULE', cardProductProviderId: '', enabled: false, fixedAmount: '0.00', percentage: '0', minimumAmount: '0.00', maximumAmount: '', description: '', alreadyCollectedField: '', collectWhenUnreported: false });
export function feeRuleDraft(rule) {
  return rule ? { ...rule, pricingSource: feePricingSource(rule), cardProductProviderId: rule.cardProductProviderId == null ? '' : String(rule.cardProductProviderId), percentage: feeFractionToPercent(rule.percentage), maximumAmount: rule.maximumAmount ?? '', alreadyCollectedField: rule.alreadyCollectedField ?? '' } : emptyFeeRule();
}
export function feeRuleRequest(draft, original, mappings, rules = []) {
  const code = draft.code.trim(), description = draft.description.trim();
  if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(code)) return invalid('invalidCode');
  if (!feeTriggers.includes(draft.trigger) || !description || description.length > 200) return invalid('invalidDescription');
  const scope = draft.cardProductProviderId === '' ? null : Number(draft.cardProductProviderId);
  if (scope != null && !positiveId(scope)) return invalid('invalidScope');
  if (original && (code !== original.code || draft.trigger !== original.trigger || scope !== (original.cardProductProviderId ?? null))) return invalid('immutableRule');
  if (!original && scope != null && !mappings.some(row => Number(row.id) === scope && anchorUsdProduct(row))) return invalid('invalidScope');
  const pricingSource = draft.pricingSource ?? feePricingSource(original);
  if (!feePricingAllowed(pricingSource, draft.trigger)) return invalid('invalidPricingSource');
  if (pricingSource === 'CARD_PRODUCT_MONTHLY' && draft.enabled) {
    const applicable = mappings.filter(row => anchorUsdProduct(row) && (scope != null ? Number(row.id) === scope : !rules.some(override => override.code === code && Number(override.cardProductProviderId) === Number(row.id))));
    if (!applicable.length) return invalid('monthlyUnconfigured');
    for (const product of applicable) feeMonthlyPrice(product);
  }
  const prices = pricingSource !== 'RULE' ? feeRuleDraft(original) : draft;
  const fixedAmount = feeMoney(prices.fixedAmount), minimumAmount = feeMoney(prices.minimumAmount), maximumAmount = String(prices.maximumAmount ?? '').trim() === '' ? null : feeMoney(prices.maximumAmount), percentage = feePercentToFraction(prices.percentage);
  if (maximumAmount != null && scaled(maximumAmount, 2) < scaled(minimumAmount, 2)) return invalid('invalidCap');
  if (draft.trigger === 'MONTHLY' && scaled(percentage, 8) !== 0n) return invalid('monthlyPercentage');
  const field = draft.alreadyCollectedField.trim() || null;
  if (field != null && !/^[a-z][a-z0-9_]{0,63}$/.test(field) || draft.trigger !== 'MONTHLY' && !field) return invalid('invalidField');
  return { ...(original ? { id: original.id } : {}), code, trigger: draft.trigger, pricingSource, cardProductProviderId: scope, enabled: Boolean(draft.enabled), fixedAmount, percentage, minimumAmount, maximumAmount, description, alreadyCollectedField: field, collectWhenUnreported: Boolean(draft.collectWhenUnreported) };
}
export function feePrimaryTransaction(charge, rules) {
  if (positiveId(charge.originTransactionId)) return { id: charge.originTransactionId, kind: 'originalTransaction' };
  if ((charge.manualRequest || rules.find(rule => rule.id === charge.ruleId)?.trigger === 'MONTHLY') && positiveId(charge.transactionId)) return { id: charge.transactionId, kind: 'feeEntry' };
  return null;
}
export const feeTransactionHref = (id, view = 'details') => positiveId(id) ? `/dashboard/transactions?transactionId=${encodeURIComponent(id)}&view=${view === 'timeline' ? 'timeline' : 'details'}` : null;
export function feeTransactionTarget(search) {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const id = params?.get('transactionId'), view = params?.get('view');
  return positiveId(id) && ['details', 'timeline'].includes(view) ? { id, view } : null;
}
export const manualFeeRecoveryKey = actor => `fondeka:anchor-card-fee:${actor}`;
export function manualFeeBody(draft) {
  if (!positiveId(draft.cardId)) return invalid('invalidCard');
  if (String(draft.amount ?? '').trim() === '' || String(draft.providerCostAmount ?? '').trim() === '') return invalid('invalidAllocation');
  const amount = feeMoney(draft.amount), providerCostAmount = feeMoney(draft.providerCostAmount);
  const total = scaled(amount, 2, 14), provider = scaled(providerCostAmount, 2, 14);
  if (total <= 0n || provider > total) return invalid('invalidAllocation');
  const reason = String(draft.reason ?? '').trim();
  if (!reason || reason.length > 200 || /[\u0000-\u001f\u007f-\u009f]/.test(reason)) return invalid('invalidReason');
  const origin = String(draft.originTransactionId ?? '').trim();
  if (origin && !positiveId(origin)) return invalid('invalidOrigin');
  return { cardId: Number(draft.cardId), request: { amount, providerCostAmount, reason, originTransactionId: origin ? Number(origin) : null } };
}
export function readManualFeeIntent(raw, actor) {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw);
    if (saved.actor !== String(actor) || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(saved.request?.requestId)) return invalid('manualRecoveryError');
    const normalized = manualFeeBody({ cardId: saved.cardId, ...saved.request });
    if (Object.keys(saved.request).sort().join() !== ['amount', 'originTransactionId', 'providerCostAmount', 'reason', 'requestId'].sort().join() || Object.entries(normalized.request).some(([key, value]) => value !== saved.request[key])) return invalid('manualRecoveryError');
    return { actor: saved.actor, cardId: normalized.cardId, request: saved.request };
  } catch { return invalid('manualRecoveryError'); }
}
export function checkedManualFee(charge, intent) {
  checkedFeeCharges([charge]);
  if (charge.cardId !== intent.cardId || charge.manualRequest?.requestId !== intent.request.requestId || String(charge.manualRequest?.adminId) !== intent.actor || charge.description !== intent.request.reason || (charge.originTransactionId ?? null) !== intent.request.originTransactionId || BigInt(charge.amountMinor) !== scaled(intent.request.amount, 2, 14) || charge.providerCostMinor == null || BigInt(charge.providerCostMinor) !== scaled(intent.request.providerCostAmount, 2, 14)) return invalid('manualUnconfirmed');
  return charge;
}
export function manualFeeRevenue(draft) {
  try { const { request } = manualFeeBody(draft); return fromUnits(scaled(request.amount, 2) - scaled(request.providerCostAmount, 2), 2); } catch { return null; }
}
export const feeAmountFields = row => row?.action === 'CARD_SERVICE_FEE'
  ? { ...row, amount: row.grossAmount ?? row.amount ?? row.allFees ?? row.internalFeeAmount, usdAmount: row.usdGrossAmount ?? row.usdAmount ?? row.usdAllFees ?? row.usdInternalFeeAmount }
  : row;
export function feeErrorKey(code) {
  if (code === 'MAINTENANCE_REVIEW_REQUIRED') return 'errorMaintenanceReview';
  if (/ORIGIN|LINK/.test(code || '') && code !== 'CHARGE_LOOKUP_NOT_FOUND') return 'errorOrigin';
  return ({ SUBMISSION_OUTCOME_UNKNOWN: 'errorUnknown', CHARGE_LOOKUP_NOT_FOUND: 'errorNotFound', LOOKUP_UNAVAILABLE: 'errorLookup', CHARGE_RESPONSE_REQUIRES_REVIEW: 'errorReview', CARD_BALANCE_UNVERIFIED: 'errorBalanceUnverified', CUSTOMER_RECOVERY_REQUIRES_REVIEW: 'errorCustomerRecoveryReview', CUSTOMER_PAYMENT_RECOVERY: 'errorCustomerRecoveryReserved', WAITING_FOR_CARD_FUNDS: 'errorWaitingFunds' })[code] || 'errorOther';
}
