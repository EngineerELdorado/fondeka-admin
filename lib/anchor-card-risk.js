import { feeDecimal } from '@/lib/anchor-fee-collection';

const invalid = code => { throw Object.assign(new Error(), { code }); };
export const riskId = value => /^[1-9]\d*$/.test(String(value ?? '')) && Number.isSafeInteger(Number(value));
export const riskMinor = value => {
  if (!/^\d+$/.test(String(value ?? '')) || typeof value === 'number' && !Number.isSafeInteger(value)) return invalid('riskInvalidResponse');
  return BigInt(value);
};
export function riskMoneyToMinor(value) {
  if (value == null || String(value).trim() === '') return invalid('riskOwnRequired');
  const [whole, fraction = ''] = feeDecimal(value).split('.');
  if (fraction.length > 2) return invalid('riskOwnRequired');
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0') || 0);
  if (cents > 10000n) return invalid('riskOwnRequired');
  return Number(cents);
}
export const riskMajor = value => { const cents = riskMinor(value); return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`; };
export const riskMapping = row => row?.cardProviderName === 'BRIDGECARD' && (row.providerCurrency || row.currency) === 'USD' && riskId(row.id);
export function checkedRiskPolicies(rows) {
  if (!Array.isArray(rows) || rows.some(row => !riskId(row?.product_id) || row.profile_code !== 'ANCHOR_USD_5000_2026' || typeof row.enabled !== 'boolean' || !Number.isSafeInteger(row.version) || row.version < 0 || !Array.isArray(row.insufficient_reasons) || typeof row.allow_frozen_card_repayment !== 'boolean')) return invalid('riskInvalidResponse');
  rows.forEach(row => riskMinor(row.own_decline_fee_minor)); return rows;
}
export function checkedRiskProfiles(rows) {
  if (!Array.isArray(rows) || rows.some(row => !row?.code || row.currency !== 'USD' || !row.costs || typeof row.costs !== 'object')) return invalid('riskInvalidResponse');
  return rows;
}
export function riskPolicyBody(draft, policy, mapping, settings) {
  if (!riskMapping(mapping) || !draft.tierConfirmed) return invalid('riskVerifyProduct');
  if (draft.enabled && (!settings?.enabled || !settings.revenueAccountId)) return invalid('riskCollectionNeeded');
  if (draft.allowFrozenCardRepayment && !policy?.allow_frozen_card_repayment && !draft.frozenConfirmed) return invalid('riskFrozenConfirm');
  const reasons = [...new Set(String(draft.reasons || '').split(/[\n,]+/).map(reason => reason.trim().toUpperCase().replace(/[ -]+/g, '_')).filter(Boolean))];
  if (!reasons.length || reasons.length > 30 || reasons.some(reason => !/^[A-Z0-9_]{1,100}$/.test(reason))) return invalid('riskReasonsInvalid');
  return { enabled: Boolean(draft.enabled), ownDeclineFeeMinor: riskMoneyToMinor(draft.own), insufficientReasons: reasons, version: policy?.version ?? 0, applyProviderPricing: Boolean(draft.applyProviderPricing), allowFrozenCardRepayment: Boolean(draft.allowFrozenCardRepayment) };
}
export function checkedRiskDebts(rows) {
  if (!Array.isArray(rows) || rows.some(row => !row?.id || !riskId(row.account_id) || !riskId(row.card_id) || !['OUTSTANDING', 'COLLECTED', 'WAIVED'].includes(row.status) || row.attempts != null && !Array.isArray(row.attempts))) return invalid('riskInvalidResponse');
  rows.forEach(row => { if (riskMinor(row.provider_cost_minor) > riskMinor(row.amount_minor)) invalid('riskInvalidResponse'); }); return rows;
}
export function checkedRiskExposure(row) {
  if (!row) return invalid('riskInvalidResponse');
  ['outstanding_fees', 'outstanding_minor', 'unrecovered_cost_minor', 'waived_provider_cost_minor', 'collected_fondeka_fee_minor', 'unconfirmed_freezes'].forEach(key => riskMinor(row[key])); return row;
}
export function inactivityBody(profile, provider, own) {
  if (!Number.isSafeInteger(profile?.version) || profile.version < 1 || profile.currency !== 'USD' || profile.costs?.autoDeleteAfterMonths !== 4) return invalid('riskInvalidResponse');
  try {
    const providerCostMinor = riskMoneyToMinor(provider), ownFeeMinor = riskMoneyToMinor(own);
    if (providerCostMinor > 0) return { providerCostMinor, ownFeeMinor, version: profile.version };
  } catch { /* Use the limits for this pair of prices. */ }
  return invalid('riskInactivityInvalid');
}
export const riskInactivity = debt => debt?.policy_snapshot?.feeKind === 'INACTIVITY_DELETION';
export const riskCanRetry = debt => !riskInactivity(debt) && !debt?.customer_recovery_only && debt?.status === 'OUTSTANDING' && (debt.attempts || []).every(attempt => ['FAILED', 'CANCELED'].includes(attempt.status));
export const riskCanWaive = debt => debt?.status === 'OUTSTANDING' && (debt.attempts || []).every(attempt => ['QUEUED', 'FAILED', 'CANCELED'].includes(attempt.status));
// Fetch the complete account inventory; a visible page must never become a repayment quote.
// The server rechecks the exact amount under locks before collecting it.
export async function riskAccountQuote(accountId, list) {
  if (!riskId(accountId)) return invalid('riskAccountRequired');
  const debts = [], seen = new Set();
  for (let offset = 0; offset < 20000; offset += 200) {
    const page = checkedRiskDebts(await list({ accountId, limit: 200, offset }));
    for (const row of page) { if (String(row.account_id) !== String(accountId) || seen.has(row.id)) return invalid('riskQuoteChanged'); seen.add(row.id); debts.push(row); }
    if (page.length < 200) {
      const outstanding = debts.filter(row => row.status === 'OUTSTANDING');
      const amount = outstanding.reduce((sum, row) => sum + riskMinor(row.amount_minor), 0n);
      if (amount <= 0n || amount > BigInt(Number.MAX_SAFE_INTEGER)) return invalid('riskNoQuote');
      return { accountId: String(accountId), amountMinor: amount.toString(), count: outstanding.length, blocked: outstanding.some(row => !riskCanWaive(row)), capturedAt: Date.now() };
    }
  }
  return invalid('riskQuoteIncomplete');
}
export const riskRepaymentKey = adminId => `anchor-card-fee-repayment:${adminId}`;
export function checkedRiskIntent(value) {
  if (!value || !riskId(value.accountId) || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.body?.requestId || '') || riskMinor(value.body.expectedOutstandingMinor) <= 0n || riskMinor(value.body.expectedOutstandingMinor) > BigInt(Number.MAX_SAFE_INTEGER)) return invalid('riskStorageError');
  return value;
}
export function checkedRiskRepayment(value, intent) {
  if (value?.requestId !== intent.body.requestId || value.currency !== 'USD' || riskMinor(value.collectedMinor) !== riskMinor(intent.body.expectedOutstandingMinor) || riskMinor(value.outstandingMinor) !== 0n || !Array.isArray(value.transactionIds) || !value.transactionIds.length || value.transactionIds.some(id => !riskId(id))) return invalid('riskRepaymentUnknown');
  return value;
}
export const riskHref = accountId => `/dashboard/cards/fee-protection${riskId(accountId) ? `?accountId=${encodeURIComponent(accountId)}` : ''}`;
