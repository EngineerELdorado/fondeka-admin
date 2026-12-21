import { feeMoney } from '@/lib/anchor-fee-collection';
import { formatMoney } from '@/lib/profitability-reports';

const fail = code => { throw Object.assign(new Error(code), { code }); };
const id = value => (typeof value === 'number' || typeof value === 'string' && /^\d+$/.test(value)) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;
const pending = ['EXECUTING', 'PROCESSING', 'FUNDED', 'UNKNOWN', 'MANUAL_INTERVENTION_REQUIRED'];
export const fundingOutcomes = ['PROVIDER_ID_REQUIRED', 'PROVIDER_PENDING', 'PROVIDER_FAILED', 'REVIEW_REQUIRED', 'CONFIRMED', 'ALREADY_COMPLETED', 'COMPLETED'];
export const fundingSources = ['COMPLETED_CARD_TRANSFER', 'LEDGER_BALANCES'];
export const fundingProviderId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
export const fundingLedgerId = (value, reference) => fundingProviderId(value) && value !== reference && !/^TX\d+$/i.test(value) && !/-anc_(?:ctf|transfer|card_pymt|card)$/i.test(value);
export function fundingReceiptContext(transaction, receipt) {
  if (transaction?.action !== 'FUND_CARD') return null;
  const status = transaction.status, payload = receipt?.payload && typeof receipt.payload === 'object' && !Array.isArray(receipt.payload) ? receipt.payload : {};
  const notice = ['INITIATED', 'SUBMITTED', 'PROCESSING', 'FUNDED', 'EXECUTING'].includes(status) ? 'fundingReceiptProcessing'
    : ['UNKNOWN', 'MANUAL_INTERVENTION_REQUIRED'].includes(status) ? 'fundingReceiptChecking' : status === 'COMPLETED' ? 'fundingReceiptCompleted' : null;
  const transferId = fundingProviderId(payload.anchorFundingTransferId) && payload.anchorFundingTransferId !== transaction.internalReference && !/^TX\d+$/i.test(payload.anchorFundingTransferId) ? payload.anchorFundingTransferId : null;
  return { notice, status, message: receipt?.status === status && typeof receipt.humanMessage === 'string' ? receipt.humanMessage : null,
    transferId, transferStatus: transferId && typeof payload.anchorFundingTransferStatus === 'string' ? payload.anchorFundingTransferStatus : null,
    confirmationSource: transferId && fundingSources.includes(payload.anchorFundingConfirmationSource) ? payload.anchorFundingConfirmationSource : null };
}
export const fundingComplete = proof => ['ALREADY_COMPLETED', 'COMPLETED'].includes(proof?.outcome);
export const fundingTransactionId = transaction => Number(transaction?.transactionId || transaction?.id);
export const fundingPending = transaction => pending.includes(transaction?.status);
export const canInspectCardFunding = transaction => {
  const provider = String(transaction?.cardProviderName || transaction?.cardProvider?.name || '').toUpperCase();
  return id(fundingTransactionId(transaction)) && transaction?.action === 'FUND_CARD' && !transaction.refunded && !transaction.refundedAt
    && [...pending, 'COMPLETED'].includes(transaction.status) && (!provider || ['ANCHOR', 'BRIDGECARD'].includes(provider));
};
const minor = value => {
  if (!['number', 'string'].includes(typeof value) || !/^-?\d+$/.test(String(value)) || typeof value === 'number' && !Number.isSafeInteger(value)) return fail('fundingInvalidResponse');
  return BigInt(value);
};
export function fundingMinorAmount(value, locale = 'en') {
  try { const units = minor(value), digits = (units < 0n ? -units : units).toString().padStart(3, '0');return formatMoney(`${units < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`, locale) + ' USD'; }
  catch { return '—'; }
}
export function checkedFundingLookup(result, transaction, selectedProviderId = '') {
  const transactionId = fundingTransactionId(transaction), credit = result?.providerCredit;
  if (!result || result.transactionId !== transactionId || !id(result.cardId) || transaction.cardId != null && Number(transaction.cardId) !== result.cardId
    || !count(result.version) || result.currency !== 'USD' || !fundingOutcomes.includes(result.outcome) || typeof result.localStatus !== 'string'
    || typeof result.internalReference !== 'string' || !result.internalReference || transaction.internalReference && result.internalReference !== transaction.internalReference
    || !Number.isFinite(Date.parse(result.submittedAt)) || typeof result.message !== 'string' || typeof result.canReconcile !== 'boolean' || typeof result.requiresAdminConfirmation !== 'boolean'
    || !Array.isArray(result.webhookCandidates) || result.webhookCandidates.some(row => !id(row.webhookId) || typeof row.providerTransactionId !== 'string' || !Number.isFinite(Date.parse(row.receivedAt)) || typeof row.status !== 'string')) return fail('fundingInvalidResponse');
  let expected;
  try { expected = BigInt(feeMoney(result.expectedAmount).replace('.', '')); } catch { return fail('fundingInvalidResponse'); }
  if (expected <= 0n) return fail('fundingInvalidResponse');
  if (['PROVIDER_ID_REQUIRED', 'PROVIDER_PENDING', 'PROVIDER_FAILED'].includes(result.outcome)) {
    if (credit != null || result.canReconcile || result.requiresAdminConfirmation) return fail('fundingInvalidResponse');
  } else {
    if (!credit || !fundingLedgerId(credit.providerId, result.internalReference) || !fundingProviderId(credit.nativeCardId) || selectedProviderId && credit.providerId !== selectedProviderId || typeof credit.referenceMatches !== 'boolean' || !Number.isFinite(Date.parse(credit.createdAt))) return fail('fundingInvalidResponse');
    if (minor(credit.amountMinor) !== expected) return fail('fundingInvalidResponse');
    const transfer = credit.confirmationSource === 'COMPLETED_CARD_TRANSFER';
    if (credit.confirmationSource != null && !fundingSources.includes(credit.confirmationSource)) return fail('fundingInvalidResponse');
    if (transfer) {
      if (!fundingProviderId(credit.providerTransferId) || credit.providerTransferId === result.internalReference || /^TX\d+$/i.test(credit.providerTransferId) || credit.providerTransferStatus !== 'COMPLETED') return fail('fundingInvalidResponse');
    } else if (credit.providerTransferId != null || credit.providerTransferStatus != null || credit.balanceBefore == null || credit.balanceAfter == null) return fail('fundingInvalidResponse');
    const before = credit.balanceBefore == null ? null : minor(credit.balanceBefore), after = credit.balanceAfter == null ? null : minor(credit.balanceAfter);
    if (before != null && after != null && after - before !== expected) return fail('fundingInvalidResponse');
    if (result.outcome === 'REVIEW_REQUIRED' && (credit.referenceMatches || !result.requiresAdminConfirmation) || result.outcome === 'CONFIRMED' && result.requiresAdminConfirmation) return fail('fundingInvalidResponse');
  }
  if (result.canReconcile && (!pending.includes(result.localStatus) || !['REVIEW_REQUIRED', 'CONFIRMED'].includes(result.outcome)) || fundingComplete(result) && (result.localStatus !== 'COMPLETED' || result.canReconcile)) return fail('fundingInvalidResponse');
  return result;
}
export function fundingReconcileRequest(lookup, transaction, confirmed, reason, selectedId) {
  checkedFundingLookup(lookup, transaction, selectedId);
  if (!canInspectCardFunding(transaction) || !fundingPending(transaction) || !lookup.canReconcile || !lookup.providerCredit) return fail('fundingFreshLookup');
  if (lookup.requiresAdminConfirmation && !confirmed) return fail('fundingConfirmationRequired');
  const note = String(reason ?? '').trim();
  if (!note || note.length > 500) return fail('fundingReasonRequired');
  return { providerTransactionId: lookup.providerCredit.providerId, version: lookup.version, confirmWithoutReference: lookup.requiresAdminConfirmation && confirmed === true, reason: note };
}
