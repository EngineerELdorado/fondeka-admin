const fail = code => { throw Object.assign(new Error(), { code }); };
export const evidenceId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,384}$/.test(value);
export const evidenceUuid = value => typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
export const evidenceLocalId = value => ['number', 'string'].includes(typeof value) && /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value));
const count = value => Number.isSafeInteger(value) && value >= 0;
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const nullableDate = value => value == null || date(value);
export const evidenceMinor = value => {
  if (!['string', 'number'].includes(typeof value) || !/^\d+$/.test(String(value)) || typeof value === 'number' && !Number.isSafeInteger(value)) return fail('evidenceInvalid');
  return BigInt(value);
};
export function evidenceText(value, max = 500) {
  const text = String(value || '').trim();
  if (!text || text.length > max || /[\u0000-\u001f\u007f-\u009f]/.test(text)) return fail('evidenceReasonRequired');
  return text;
}
export function selectedEvidenceIds(value, limit = 200, numeric = false) {
  const rows = Array.isArray(value) ? value : String(value || '').trim().split(/[\s,;]+/).filter(Boolean);
  if (!rows.length || rows.length > limit || rows.some(id => numeric ? !evidenceLocalId(id) : !evidenceId(id)) || new Set(rows.map(String)).size !== rows.length) return fail('evidenceSelectionRequired');
  return numeric ? rows.map(Number) : rows;
}
export function checkedProviderEvidence(rows) {
  if (!Array.isArray(rows) || rows.length > 200 || new Set(rows.map(row => row?.fee_id)).size !== rows.length) return fail('evidenceInvalid');
  rows.forEach(row => {
    if (!row || !evidenceId(row.fee_id) || !['NATIVE_FEE', 'WALLET_DEBIT'].includes(row.source_kind) || !['PENDING', 'CONFIRMED', 'REVIEW_REQUIRED'].includes(row.status) || row.currency !== 'USD' || !evidenceId(row.payment_id) || !evidenceId(row.native_card_id) || !evidenceLocalId(row.card_id) || !evidenceLocalId(row.account_id) || typeof row.review_reason !== 'string' || row.assessment_last_error != null && typeof row.assessment_last_error !== 'string' || row.debt_id != null && !evidenceUuid(row.debt_id) || row.debt_status != null && typeof row.debt_status !== 'string') return fail('evidenceInvalid');
    evidenceMinor(row.amount_minor);
    if (row.source_kind === 'WALLET_DEBIT' && (!row.fee_id.startsWith('wallet_') || !evidenceId(row.provider_transaction_id))) return fail('evidenceInvalid');
  });
  return rows;
}
export function checkedEvidenceSync(value) {
  if (!value || !['walletScans', 'issues', 'recentIssues', 'assessmentIssues'].every(key => Array.isArray(value[key]))) return fail('evidenceInvalid');
  value.walletScans.forEach(row => { if (!evidenceId(row.account_id) || !count(row.next_page) || !['last_run_at', 'completed_scan_at', 'lease_until'].every(key => nullableDate(row[key]))) fail('evidenceInvalid'); });
  value.issues.forEach(row => { if (typeof row.reason !== 'string' || !count(row.count)) fail('evidenceInvalid'); });
  if (value.recentIssues.length > 100 || value.assessmentIssues.length > 100 || value.recentIssues.some(row => !evidenceId(row.provider_transaction_id) || typeof row.reason !== 'string') || value.assessmentIssues.some(row => !evidenceId(row.fee_id) || typeof row.assessment_last_error !== 'string')) return fail('evidenceInvalid');
  return value;
}
export function checkedEvidencePass(value) {
  if (!value || !['scanned', 'recorded', 'review', 'assessmentAttempts'].every(key => count(value[key]))) return fail('evidenceInvalid');
  return value;
}
export function checkedEvidenceImport(rows, requested) {
  if (!Array.isArray(rows) || rows.length !== requested.length || new Set(rows.map(row => String(row.webhookId))).size !== rows.length || rows.some(row => !requested.some(id => String(id) === String(row.webhookId)) || typeof row.imported !== 'boolean')) return fail('evidenceInvalid');
  return rows;
}
export function declinePreviewBody(ids, ownUsd, reason) {
  const value = String(ownUsd || '').trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return fail('evidencePriceRequired');
  const [whole, fraction = ''] = value.split('.'), cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (cents > 10000n) return fail('evidencePriceRequired');
  return { feeIds: selectedEvidenceIds(ids), ownDeclineFeeMinor: Number(cents), reason: evidenceText(reason) };
}
export function checkedDeclineAssessment(value, expectedId, expectedHash) {
  const hash = value?.previewHash ?? value?.snapshot_hash, items = value?.items ?? value?.snapshot?.items;
  if (!evidenceUuid(value?.id) || expectedId && value.id !== expectedId || !/^[a-f\d]{64}$/i.test(hash || '') || expectedHash && hash !== expectedHash || !['PREVIEW', 'SUBMITTED'].includes(value.status) || !Array.isArray(items) || !items.length || items.length > 200 || new Set(items.map(item => item.feeId)).size !== items.length) return fail('evidenceInvalid');
  let cost = 0n, own = 0n, eligible = 0;
  items.forEach(item => {
    if (!evidenceId(item.feeId) || typeof item.eligibility !== 'string' || !count(item.feeVersion)) return fail('evidenceInvalid');
    const c = evidenceMinor(item.providerCostMinor), f = evidenceMinor(item.fondekaFeeMinor);
    if (item.eligibility === 'ELIGIBLE') {
      if (c === 0n || ![item.cardId, item.accountId, item.origin].every(evidenceLocalId) || !evidenceId(item.paymentId)) return fail('evidenceInvalid');
      cost += c; own += f; eligible++;
    }
  });
  const summary = { eligibleFees: eligible, heldFees: items.length - eligible, customerAmountMinor: (cost + own).toString(), providerCostMinor: cost.toString(), expectedFondekaRevenueMinor: own.toString(), currency: 'USD' };
  if (value.summary && (value.summary.currency !== 'USD' || value.summary.eligibleFees !== eligible || value.summary.heldFees !== items.length - eligible || ['customerAmountMinor', 'providerCostMinor', 'expectedFondekaRevenueMinor'].some(key => evidenceMinor(value.summary[key]) !== BigInt(summary[key])))) return fail('evidenceInvalid');
  if (value.expires_at != null && !date(value.expires_at) || value.debts != null && !Array.isArray(value.debts)) return fail('evidenceInvalid');
  return { ...value, previewHash: hash, items, summary, expiresAt: value.expires_at || null, debts: value.debts || [] };
}
export const assessmentReviewKey = value => JSON.stringify([value?.id, value?.previewHash, value?.status, value?.expiresAt, value?.items, value?.summary]);
export const assessmentCanSubmit = (value, now = Date.now()) => Boolean(value?.status === 'PREVIEW' && Date.parse(value.expiresAt) > now && value.summary.eligibleFees > 0);
export const assessmentEligibilityText = (code, text) => ['ELIGIBLE', 'ALREADY_ASSESSED', 'PROVIDER_FEE_UNCONFIRMED_OR_UNSUPPORTED', 'CARD_OWNERSHIP_CHANGED', 'DECLINE_ACTIVITY_UNVERIFIED', 'MULTIPLE_PROVIDER_FEES_FOR_PAYMENT', 'DUPLICATE_CONFIRMATION_EVIDENCE', 'RISK_POLICY_NOT_ACTIVE', 'PRICING_MISMATCH'].includes(code) ? text(`assessmentReason_${code}`) : `${text('assessmentOtherReason')} (${code})`;
export function checkedWithdrawalDispatch(value, id) {
  if (!value || String(value.id) !== String(id) || !count(value.version) || typeof value.status !== 'string' || typeof value.internal_reference !== 'string' || typeof value.hasSubmissionEvidence !== 'boolean' || value.requiresProviderReview !== true || !Array.isArray(value.events) || new Set(value.events.map(event => String(event.id))).size !== value.events.length) return fail('withdrawalInvalid');
  value.events.forEach(event => { if (!evidenceLocalId(event.id) || typeof event.status !== 'string' || !['locked_at', 'processed_at', 'handler_started_at'].every(key => nullableDate(event[key])) || event.stage_tracked != null && typeof event.stage_tracked !== 'boolean') fail('withdrawalInvalid'); });
  return value;
}
export const withdrawalEventEligible = (view, event, now = Date.now()) => Boolean(view && !view.hasSubmissionEvidence && view.refunded_at == null && ['INITIATED', 'PROCESSING', 'EXECUTING'].includes(view.status) && event?.status === 'FAILED' && event.processed_at == null && !(Date.parse(event.locked_at) > now - 300000) && ['STARTED', 'UNCERTAIN'].includes(event.dispatch_state) && String(event.last_error || '').startsWith('Provider dispatch requires reconciliation; automatic replay is blocked.'));
export function withdrawalResumeBody(view, eventId, confirmed, reference, reason, now = Date.now()) {
  const event = view.events.find(row => String(row.id) === String(eventId));
  if (confirmed !== true || !withdrawalEventEligible(view, event, now)) return fail('withdrawalReviewRequired');
  return { eventId: Number(event.id), transactionVersion: view.version, confirmedNoProviderSubmission: true, providerReviewReference: evidenceText(reference, 200), reason: evidenceText(reason) };
}
