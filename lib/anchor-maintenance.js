const fail = code => { throw Object.assign(new Error(code), { code }); };
export const maintenanceBatchStates = ['BUILDING', 'READY', 'SUBMITTED', 'QUEUED'];
export const maintenanceItemStates = ['VERIFY', 'ELIGIBLE', 'EXCLUDED', 'QUEUED', 'REVIEW'];
export const maintenanceMoneyFields = ['plannedTotalMinor', 'plannedProviderCostMinor', 'plannedRevenueMinor', 'collectedTotalMinor', 'collectedProviderCostMinor', 'realizedRevenueMinor'];
const countFields = ['cardsConsidered', 'cardsEvaluated', 'pendingVerification', 'eligibleCards', 'excludedCards', 'queuedCards', 'pendingCards', 'reviewCards', 'completedCards', 'failedCards'];
export const validMaintenanceId = value => typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
const count = value => Number.isSafeInteger(value) && value >= 0;
const id = value => Number.isSafeInteger(value) && value > 0;
const minor = value => {
  if (!/^\d+$/.test(String(value)) || typeof value === 'number' && !Number.isSafeInteger(value)) return fail('invalidBatchResponse');
  return BigInt(value);
};
const split = (total, provider, revenue) => { if (minor(provider) > minor(total) || minor(revenue) !== minor(total) - minor(provider)) return fail('invalidBatchResponse'); };
export const currentMaintenanceMonth = (now = new Date()) => now.toISOString().slice(0, 7);
export const maintenanceMonthLabel = (month, locale = 'en') => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
export function maintenancePreviewRequest(draft, requestId, now = new Date()) {
  const month = String(draft.month ?? ''), feeCode = String(draft.feeCode ?? '').trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.slice(0, 4) === '0000' || month > currentMaintenanceMonth(now)) return fail('invalidBatchMonth');
  if (!validMaintenanceId(requestId) || !/^[A-Z][A-Z0-9_]{0,63}$/.test(feeCode)) return fail('invalidBatchCode');
  return { requestId, month, feeCode };
}
export function checkedMaintenanceBatch(view, expectedId, request) {
  const batch = view?.batch, totals = view?.totals;
  if (!batch || !validMaintenanceId(batch.id) || expectedId && batch.id !== expectedId || !maintenanceBatchStates.includes(batch.status) || !count(batch.version) || !count(batch.settingsVersion)
    || !/^\d{4}-(0[1-9]|1[0-2])$/.test(batch.month) || !/^[A-Z][A-Z0-9_]{0,63}$/.test(batch.feeCode) || !Number.isFinite(Date.parse(batch.createdAt))
    || batch.revenueAccountId != null && (typeof batch.revenueAccountId !== 'string' || !batch.revenueAccountId.trim()) || batch.status === 'READY' && !Number.isFinite(Date.parse(batch.expiresAt))
    || request && (request.month !== batch.month || request.feeCode !== batch.feeCode) || view.currency !== 'USD' || typeof view.canSubmit !== 'boolean'
    || !Array.isArray(view.blockingReasons) || view.blockingReasons.some(reason => typeof reason !== 'string' || !reason)
    || !view.exclusions || Array.isArray(view.exclusions) || typeof view.exclusions !== 'object' || Object.values(view.exclusions).some(value => !count(value))
    || !totals || countFields.some(key => !count(totals[key]))) return fail('invalidBatchResponse');
  maintenanceMoneyFields.forEach(key => minor(totals[key]));
  split(totals.plannedTotalMinor, totals.plannedProviderCostMinor, totals.plannedRevenueMinor);
  split(totals.collectedTotalMinor, totals.collectedProviderCostMinor, totals.realizedRevenueMinor);
  if (totals.cardsEvaluated > totals.cardsConsidered || totals.eligibleCards + totals.excludedCards + totals.pendingVerification !== totals.cardsConsidered
    || view.canSubmit && (batch.status !== 'READY' || view.blockingReasons.length || !totals.eligibleCards || totals.pendingVerification)) return fail('invalidBatchResponse');
  return view;
}
export function checkedMaintenanceCards(rows, batchId, limit = 200) {
  if (!Array.isArray(rows) || rows.length > limit || rows.some(row => row?.batchId !== batchId || !id(row.cardId) || !maintenanceItemStates.includes(row.state) || typeof row.eligible !== 'boolean')) return fail('invalidBatchResponse');
  const ids = new Set();
  for (const row of rows) {
    if (ids.has(row.cardId)) return fail('invalidBatchResponse');
    ids.add(row.cardId);split(row.amountMinor, row.providerCostMinor, row.revenueMinor);
  }
  return rows;
}
export const maintenanceRecoveryKey = actor => `fondeka:anchor-maintenance:${actor}`;
export function readMaintenanceRecovery(raw, actor) {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw);
    if (saved.actor !== String(actor) || !saved.batchId && !saved.request || saved.batchId && !validMaintenanceId(saved.batchId) || saved.submissionVersion != null && (!saved.batchId || !count(saved.submissionVersion))) return fail('batchRecoveryError');
    if (saved.request) {
      const request = maintenancePreviewRequest(saved.request, saved.request.requestId);
      if (Object.keys(saved.request).sort().join() !== Object.keys(request).sort().join() || Object.entries(request).some(([key, value]) => value !== saved.request[key])) return fail('batchRecoveryError');
    }
    return { actor: saved.actor, ...(saved.request ? { request: saved.request } : {}), ...(saved.batchId ? { batchId: saved.batchId } : {}), ...(saved.submissionVersion != null ? { submissionVersion: saved.submissionVersion } : {}) };
  } catch { return fail('batchRecoveryError'); }
}
export const batchNeedsPolling = view => Boolean(view && (['BUILDING', 'SUBMITTED'].includes(view.batch.status) || view.batch.status === 'QUEUED' && view.totals.pendingCards > 0));
export const maintenancePollDelay = view => view?.batch.status === 'QUEUED' ? 10000 : 5000;
export const maintenanceReviewKey = view => view ? JSON.stringify([view.batch.id, view.batch.version, view.batch.month, view.batch.feeCode, view.batch.settingsVersion, view.batch.revenueAccountId, view.totals.eligibleCards, ...maintenanceMoneyFields.slice(0, 3).map(key => view.totals[key])]) : '';
export const batchMaySubmit = (view, settings, now = Date.now()) => Boolean(view?.canSubmit && view.batch.status === 'READY' && Date.parse(view.batch.expiresAt) > now && settings?.maintenanceMode === 'MANUAL' && settings.enabled && settings.revenueAccountId === view.batch.revenueAccountId && settings.version === view.batch.settingsVersion);
