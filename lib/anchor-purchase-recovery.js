import { feeStatuses } from '@/lib/anchor-fee-collection';

const fail = code => { throw Object.assign(new Error(), { code }); };
export const recoveryBatchStates = ['BUILDING', 'READY', 'SUBMITTED', 'QUEUED'];
export const recoveryItemStates = ['VERIFY', 'ELIGIBLE', 'EXCLUDED', 'EXISTING', 'QUEUED', 'REVIEW'];
export const recoveryProgressStates = ['BUILDING', 'READY', 'QUEUING', 'PROCESSING', 'BLOCKED_BY_PROVIDER', 'PAUSED', 'WAITING_FOR_FUNDS', 'ACCOUNTING_PENDING', 'NEEDS_REVIEW', 'COMPLETED_WITH_FAILURES', 'COMPLETED'];
export const recoveryMoneyFields = ['plannedTotalMinor', 'plannedProviderCostMinor', 'plannedRevenueMinor', 'fundedAtPreviewTotalMinor', 'collectedTotalMinor', 'collectedProviderCostMinor', 'realizedRevenueMinor'];
const counts = ['considered', 'evaluated', 'eligible', 'existing', 'excluded', 'review', 'verifying', 'fundedAtPreview', 'toQueue', 'waitingForFunds', 'waitingForProviderAccess', 'accountingPending'];
const count = value => Number.isSafeInteger(value) && value >= 0;
const id = value => typeof value === 'string' && /^[1-9]\d*$/.test(value) || Number.isSafeInteger(value) && value > 0;
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const nullableDate = value => value == null || date(value);
export const validRecoveryId = value => typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
const minor = (value, signed = false) => {
  if (!(signed ? /^-?\d+$/ : /^\d+$/).test(String(value)) || typeof value === 'number' && !Number.isSafeInteger(value) || value == null || typeof value === 'boolean') return fail('recoveryInvalidResponse');
  return BigInt(value);
};
const split = (total, cost, revenue) => { if (minor(cost) > minor(total) || minor(revenue) !== minor(total) - minor(cost)) fail('recoveryInvalidResponse'); };
export function recoveryMicros(value) {
  const match = typeof value === 'string' && value.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?Z$/);
  if (!match) return fail('recoveryInvalidPeriod');
  const ms = Date.parse(match[1] + 'Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 19) !== match[1]) return fail('recoveryInvalidPeriod');
  return BigInt(ms) * 1000n + BigInt((match[2] || '').padEnd(6, '0'));
}
const instant = value => {
  let result = String(value || '');
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(result)) result += ':00';
  if (!result.endsWith('Z')) result += 'Z';
  recoveryMicros(result);
  return result;
};
export const defaultRecoveryDraft = (now = new Date()) => ({ from: new Date(Math.max(Date.parse('2026-12-18T00:00:00Z'), now.getTime() - 7 * 86400000)).toISOString().slice(0, 19), to: now.toISOString().slice(0, 19), feeCode: 'CARD_PURCHASE' });
export function recoveryPreviewRequest(draft, requestId, now = Date.now()) {
  const from = instant(draft.from), to = instant(draft.to), start = recoveryMicros(from), end = recoveryMicros(to);
  if (start < recoveryMicros('2026-12-18T00:00:00Z') || start >= end || end > BigInt(now) * 1000n || end - start > 31n * 86400n * 1000000n) return fail('recoveryInvalidPeriod');
  const feeCode = String(draft.feeCode || '').trim();
  if (!validRecoveryId(requestId) || !/^[A-Z][A-Z0-9_]{0,63}$/.test(feeCode)) return fail('recoveryInvalidCode');
  return { requestId, from, to, feeCode };
}
export function checkedRecoveryBatch(batch) {
  if (!batch || !validRecoveryId(batch.id) || !recoveryBatchStates.includes(batch.status) || !count(batch.version) || !count(batch.settingsVersion) || !date(batch.createdAt) || !nullableDate(batch.expiresAt) || !nullableDate(batch.submittedAt) || !/^[A-Z][A-Z0-9_]{0,63}$/.test(batch.feeCode) || typeof batch.revenueVerified !== 'boolean' || !nullableDate(batch.accessCheckedAt) || !nullableDate(batch.accessConfirmedAt) || batch.accessHttpStatus != null && (!Number.isInteger(batch.accessHttpStatus) || batch.accessHttpStatus < 100 || batch.accessHttpStatus > 599) || batch.revenueAccountId != null && (typeof batch.revenueAccountId !== 'string' || !batch.revenueAccountId.trim())) return fail('recoveryInvalidResponse');
  try { if (recoveryMicros(batch.from) >= recoveryMicros(batch.to)) return fail('recoveryInvalidResponse'); }
  catch { return fail('recoveryInvalidResponse'); }
  if (batch.status === 'READY' && !date(batch.expiresAt)) return fail('recoveryInvalidResponse');
  return batch;
}
export function checkedRecoveryView(view, expectedId, request) {
  const batch = checkedRecoveryBatch(view?.batch), totals = view?.totals;
  if (expectedId && batch.id !== expectedId || request && (request.requestId !== batch.id || request.feeCode !== batch.feeCode || recoveryMicros(request.from) !== recoveryMicros(batch.from) || recoveryMicros(request.to) !== recoveryMicros(batch.to)) || view.currency !== 'USD' || typeof view.canSubmit !== 'boolean' || !recoveryProgressStates.includes(view.progressStatus) || !Array.isArray(view.blockingReasons) || view.blockingReasons.some(code => typeof code !== 'string' || !code) || !view.reasons || Array.isArray(view.reasons) || typeof view.reasons !== 'object' || Object.values(view.reasons).some(value => !count(value)) || !totals || counts.some(key => !count(totals[key]))) return fail('recoveryInvalidResponse');
  recoveryMoneyFields.forEach(key => minor(totals[key]));
  split(totals.plannedTotalMinor, totals.plannedProviderCostMinor, totals.plannedRevenueMinor);
  split(totals.collectedTotalMinor, totals.collectedProviderCostMinor, totals.realizedRevenueMinor);
  for (const key of ['newChargesByStatus', 'existingChargesByStatus']) if (!totals[key] || Array.isArray(totals[key]) || typeof totals[key] !== 'object' || Object.entries(totals[key]).some(([status, value]) => !feeStatuses.includes(status) || !count(value))) return fail('recoveryInvalidResponse');
  if (totals.considered > 10000 || totals.evaluated > totals.considered || totals.fundedAtPreview > totals.eligible || view.canSubmit && (batch.status !== 'READY' || view.blockingReasons.length || !totals.eligible || totals.verifying)) return fail('recoveryInvalidResponse');
  return view;
}
export function checkedRecoveryItems(rows, batchId, limit = 200) {
  if (!Array.isArray(rows) || rows.length > limit) return fail('recoveryInvalidResponse');
  const seen = new Set();
  for (const row of rows) {
    const item = row?.item;
    if (!item || item.batchId !== batchId || typeof item.paymentId !== 'string' || !item.paymentId || seen.has(item.paymentId) || !id(item.cardId) || !recoveryItemStates.includes(item.state) || typeof item.eligible !== 'boolean' || typeof row.accounted !== 'boolean' || row.chargeStatus != null && !feeStatuses.includes(row.chargeStatus) || item.accountId != null && !id(item.accountId) || item.originTransactionId != null && !id(item.originTransactionId) || row.feeTransactionId != null && !id(row.feeTransactionId)) return fail('recoveryInvalidResponse');
    seen.add(item.paymentId);
    if (minor(item.providerCostMinor) > minor(item.amountMinor)) return fail('recoveryInvalidResponse');
    if (item.availableMinor != null) minor(item.availableMinor, true);
    for (const key of ['basisMinor', 'collectedMinor']) if (item[key] != null) minor(item[key]);
  }
  return rows;
}
export function checkedRecoveryList(rows, limit = 50) {
  if (!Array.isArray(rows) || rows.length > limit) return fail('recoveryInvalidResponse');
  rows.forEach(checkedRecoveryBatch); return rows;
}
export const recoveryApproved = view => ['SUBMITTED', 'QUEUED'].includes(view?.batch.status);
export const recoveryNeedsPolling = view => ['BUILDING', 'QUEUING', 'PROCESSING', 'ACCOUNTING_PENDING', 'WAITING_FOR_FUNDS'].includes(view?.progressStatus);
export const recoveryPollDelay = view => view?.progressStatus === 'WAITING_FOR_FUNDS' ? 30000 : 10000;
export const recoveryReviewKey = view => view ? JSON.stringify([view.batch.id, view.batch.version, view.batch.from, view.batch.to, view.batch.feeCode, view.batch.settingsVersion, view.batch.revenueAccountId, view.batch.expiresAt, view.batch.accessHttpStatus, view.batch.accessCheckedAt, view.batch.accessConfirmedAt, view.batch.accessConfirmationReference, view.batch.revenueVerified, view.canSubmit, view.blockingReasons, view.totals.eligible, view.totals.fundedAtPreview, ...recoveryMoneyFields.map(key => view.totals[key])]) : '';
export const recoveryMaySubmit = (view, now = Date.now()) => Boolean(view?.canSubmit && view.batch.status === 'READY' && Date.parse(view.batch.expiresAt) > now && view.batch.revenueVerified && Date.parse(view.batch.accessCheckedAt) >= now - 900000 && (view.batch.accessHttpStatus === 200 && Date.parse(view.batch.accessCheckedAt) >= now - 900000 || Date.parse(view.batch.accessConfirmedAt) >= now - 900000));
// Review is read-only. Explain expired client-side evidence as well as server blockers;
// submission still uses recoveryMaySubmit and the exact reviewed snapshot.
export function recoveryReviewBlockers(view, now = Date.now()) {
  if (!view) return ['PREVIEW_NOT_READY'];
  const blockers = new Set(view.blockingReasons), batch = view.batch;
  const recent = value => Number.isFinite(Date.parse(value)) && Date.parse(value) >= now - 900000;
  if (batch.status !== 'READY') { blockers.add('PREVIEW_NOT_READY'); return [...blockers]; }
  if (!(Date.parse(batch.expiresAt) > now)) blockers.add('PREVIEW_EXPIRED');
  if (!batch.revenueVerified || !recent(batch.accessCheckedAt)) blockers.add('REVENUE_ACCOUNT_UNVERIFIED');
  if (!(batch.accessHttpStatus === 200 && recent(batch.accessCheckedAt) || recent(batch.accessConfirmedAt))) {
    blockers.add(batch.accessHttpStatus === 403 ? 'PROVIDER_ACCESS_FORBIDDEN' : batch.accessCheckedAt || batch.accessConfirmedAt ? 'ACCESS_CHECK_REQUIRED' : 'PROVIDER_ACCESS_UNVERIFIED');
  }
  if (!view.totals.eligible) blockers.add('NO_NEW_ELIGIBLE_FEES');
  if (!view.canSubmit && !blockers.size) blockers.add('SERVER_APPROVAL_REQUIRED');
  return [...blockers];
}
export function recoveryConfirmation(version, value) {
  const confirmationReference = String(value || '').trim();
  if (!count(version) || !confirmationReference || confirmationReference.length > 200 || /[\u0000-\u001f\u007f-\u009f]/.test(confirmationReference)) return fail('recoveryInvalidConfirmation');
  return { version, confirmationReference };
}
export const recoveryStorageKey = actor => `fondeka:anchor-purchase-recovery:${actor}`;
export function readRecoveryIntent(raw, actor) {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw);
    if (saved.actor !== String(actor) || !validRecoveryId(saved.batchId) || saved.submissionVersion != null && !count(saved.submissionVersion)) throw new Error();
    if (saved.request) {
      const request = recoveryPreviewRequest(saved.request, saved.request.requestId);
      if (request.requestId !== saved.batchId || Object.keys(saved.request).sort().join() !== Object.keys(request).sort().join() || Object.entries(request).some(([key, value]) => saved.request[key] !== value)) throw new Error();
    }
    return { actor: saved.actor, batchId: saved.batchId, ...(saved.request ? { request: saved.request } : {}), ...(saved.submissionVersion != null ? { submissionVersion: saved.submissionVersion } : {}) };
  } catch { return fail('recoveryStorageUnreadable'); }
}
