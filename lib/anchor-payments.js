import { purchaseFeeTimings } from '@/lib/anchor-fee-collection';

const invalid = () => { throw Object.assign(new Error(), { code: 'paymentsInvalidResponse' }); };
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const count = value => Number.isSafeInteger(value) && value >= 0;
const identifier = value => typeof value === 'string' && value.length > 0 && value.length <= 384;
const localId = value => (typeof value === 'string' && /^[1-9]\d*$/.test(value)) || (Number.isSafeInteger(value) && value > 0);
const minor = value => (typeof value === 'string' && /^\d+$/.test(value)) || count(value);
const date = value => value == null || typeof value === 'string' && Number.isFinite(Date.parse(value));

export const validAnchorPaymentId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
export const anchorDeclineReason = row => ['DECLINED', 'FAILED'].includes(row?.provider_status) && typeof row.decline_reason === 'string' ? row.decline_reason : null;
export function anchorPaymentId(value) {
  const id = typeof value === 'string' ? value.trim() : '';
  if (!validAnchorPaymentId(id)) throw Object.assign(new Error(), { code: 'paymentsInvalidId' });
  return id;
}
export function checkedAnchorPayments(value) {
  if (!Array.isArray(value) || value.length > 200) return invalid();
  const ids = new Set();
  for (const row of value) {
    if (!object(row) || !identifier(row.payment_id) || ids.has(row.payment_id) || !identifier(row.native_card_id) || !localId(row.card_id) || !localId(row.account_id) || row.activity_transaction_id != null && !localId(row.activity_transaction_id) || typeof row.provider_status !== 'string' || !row.provider_status || !purchaseFeeTimings.includes(row.purchase_fee_timing) || typeof row.financially_posted !== 'boolean' || row.fee_review_reason != null && typeof row.fee_review_reason !== 'string' || row.decline_reason != null && typeof row.decline_reason !== 'string' || row.merchant_name != null && typeof row.merchant_name !== 'string') return invalid();
    if (!['authorized_minor', 'settled_minor', 'refunded_minor', 'reversed_minor'].every(key => minor(row[key])) || !['provider_created_at', 'provider_updated_at'].every(key => date(row[key]))) return invalid();
    ids.add(row.payment_id);
  }
  return value;
}
export function checkedAnchorPaymentSync(value) {
  if (!object(value) || !count(value.next_page) || !date(value.last_run_at) || !date(value.lease_until) || value.last_error != null && typeof value.last_error !== 'string' || !Array.isArray(value.failures) || value.failures.length > 100) return invalid();
  if (value.failures.some(row => !object(row) || !identifier(row.payment_id) || typeof row.error_code !== 'string' || !count(row.attempts) || row.attempts < 1 || !date(row.last_attempt_at))) return invalid();
  return value;
}
export function checkedAnchorPaymentScan(value) {
  if (!object(value) || typeof value.acquired !== 'boolean' || !['scanned', 'refreshed', 'failed', 'nextPage'].every(key => count(value[key])) || value.refreshed + value.failed > value.scanned) return invalid();
  return value;
}
export function paymentReviewText(reason, text) {
  if (reason == null) return text('paymentsNoMarker');
  if (reason === 'FEE_ASSESSMENT_PENDING') return text('paymentsFeePending');
  if (reason === 'FEE_ASSESSMENT_REQUIRES_REVIEW') return text('paymentsFeeReview');
  return text('paymentsFeeOther');
}
