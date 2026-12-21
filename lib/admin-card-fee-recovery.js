const fail = code => { throw Object.assign(new Error(), { code }); };
const object = value => value && typeof value === 'object' && !Array.isArray(value);
export const recoveryUuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const recoveryId = value => ['number', 'string'].includes(typeof value) && /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value));
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
export const defaultRecoveryStrategy = 'CHARGE_THEN_CUSTOMER_PAYMENT';
export const automaticFeeRecovery = value => value?.automatic === true;
export const recoveryStrategies = [defaultRecoveryStrategy, 'CHARGE_CARD', 'CUSTOMER_PAYMENT'];
export const recoveryStates = ['ELIGIBLE', 'QUEUED', 'COLLECTING', 'FREEZING', 'CUSTOMER_PAYMENT_REQUIRED', 'COLLECTED', 'CHARGE_FAILED', 'REVIEW_REQUIRED', 'SKIPPED'];
export const recoveryMoneyKeys = ['amount_minor', 'provider_cost_minor', 'expected_fondeka_revenue_minor', 'unknown_outcome_minor', 'collected_minor', 'recovered_provider_cost_minor', 'realized_fondeka_revenue_minor', 'excess_collected_minor', 'outstanding_minor'];
export function recoveryMinor(value) {
  if (!['string', 'number'].includes(typeof value) || !/^\d+$/.test(String(value)) || typeof value === 'number' && !Number.isSafeInteger(value)) return fail('invalid');
  return BigInt(value);
}
const money = (row, keys) => keys.forEach(key => recoveryMinor(row[key]));
const allocation = (amount, cost, own) => { if (recoveryMinor(cost) > recoveryMinor(amount) || own != null && recoveryMinor(cost) + recoveryMinor(own) !== recoveryMinor(amount)) fail('invalid'); };
export function recoveryPreviewBody(draft) {
  const strategy = draft.strategy ?? defaultRecoveryStrategy;
  if (!recoveryStrategies.includes(strategy) || !String(draft.reason || '').trim() || draft.reason.trim().length > 500) return fail('reasonRequired');
  let cardIds;
  if (!draft.allCards) {
    const raw = String(draft.cardIds || '').trim().split(/[\s,;]+/).filter(Boolean);
    if (!raw.length || raw.some(id => !recoveryId(id))) return fail('cardsRequired');
    cardIds = [...new Set(raw.map(Number))];
    if (cardIds.length > 1000) return fail('cardsRequired');
  }
  return { strategy, ...(cardIds ? { cardIds } : {}), includeRejectedCharges: draft.includeRejected === true, forceUnknownOutcomes: draft.forceUnknown === true, reason: draft.reason.trim() };
}
export function checkedFeeRecoveryList(rows) {
  if (!Array.isArray(rows) || rows.length > 200 || new Set(rows.map(row => row?.id)).size !== rows.length || rows.some(row => !object(row) || !recoveryUuid(row.id) || !recoveryStrategies.includes(row.strategy) || !['PREVIEW', 'SUBMITTED', 'FINISHED'].includes(row.status) || typeof row.force_unknown !== 'boolean' || !date(row.created_at) || typeof row.reason !== 'string')) return fail('invalid');
  for (const row of rows) {
    if (row.automatic !== undefined && typeof row.automatic !== 'boolean' || row.created_by != null && !recoveryId(row.created_by) || row.submitted_by != null && !recoveryId(row.submitted_by)) return fail('invalid');
    if (automaticFeeRecovery(row) && (row.strategy !== 'CUSTOMER_PAYMENT' || row.force_unknown || row.include_rejected === true || row.created_by != null || row.submitted_by != null || row.status === 'PREVIEW')) return fail('invalid');
  }
  return rows;
}
export function checkedFeeRecovery(value, expectedId) {
  checkedFeeRecoveryList([value]);
  if (expectedId && value.id !== expectedId || value.currency !== 'USD' || typeof value.preview_hash !== 'string' || !/^[a-f0-9]{64}$/i.test(value.preview_hash) || !date(value.expires_at) || !Array.isArray(value.summary) || !Array.isArray(value.cards) || value.cards.length > 200) return fail('invalid');
  const states = new Set(); let considered = 0;
  for (const row of value.summary) {
    if (!object(row) || !recoveryStates.includes(row.state) || states.has(row.state) || !Number.isSafeInteger(row.cards) || row.cards < 1) return fail('invalid');
    states.add(row.state); considered += row.cards; money(row, recoveryMoneyKeys); allocation(row.amount_minor, row.provider_cost_minor, row.expected_fondeka_revenue_minor);
  }
  if (considered > 1000 || value.cards.length > considered || new Set(value.cards.map(row => row?.id)).size !== value.cards.length || new Set(value.cards.map(row => String(row?.card_id))).size !== value.cards.length) return fail('invalid');
  for (const card of value.cards) {
    if (!object(card) || !recoveryUuid(card.id) || !recoveryId(card.card_id) || !recoveryId(card.account_id) || !states.has(card.state) || typeof card.card_reference !== 'string' || typeof card.card_status !== 'string' || typeof card.freeze_confirmed !== 'boolean' || card.last_error != null && typeof card.last_error !== 'string' || !Array.isArray(card.fees) || !card.fees.length) return fail('invalid');
    money(card, recoveryMoneyKeys.filter(key => !['recovered_provider_cost_minor', 'realized_fondeka_revenue_minor'].includes(key))); money(card, ['recovered_cost_minor', 'realized_revenue_minor']); allocation(card.amount_minor, card.provider_cost_minor, card.expected_fondeka_revenue_minor);
    let amount = 0n, cost = 0n; const keys = new Set();
    for (const fee of card.fees) {
      if (!object(fee) || typeof fee.key !== 'string' || !fee.key || keys.has(fee.key) || typeof fee.held !== 'boolean' || typeof fee.kind !== 'string' || fee.origin != null && !recoveryId(fee.origin)) return fail('invalid');
      keys.add(fee.key); allocation(fee.amount, fee.cost); amount += recoveryMinor(fee.amount); cost += recoveryMinor(fee.cost);
    }
    if (amount !== recoveryMinor(card.amount_minor) || cost !== recoveryMinor(card.provider_cost_minor)) return fail('invalid');
  }
  if (!object(value.reimbursementLiability) || !Number.isSafeInteger(value.reimbursementLiability.items) || value.reimbursementLiability.items < 0) return fail('invalid');
  recoveryMinor(value.reimbursementLiability.amount_minor);
  return value;
}
export function recoveryTotals(view, state) {
  const rows = (view?.summary || []).filter(row => !state || row.state === state);
  return { cards: rows.reduce((sum, row) => sum + row.cards, 0), ...Object.fromEntries(recoveryMoneyKeys.map(key => [key, rows.reduce((sum, row) => sum + recoveryMinor(row[key]), 0n).toString()])) };
}
export const recoveryPending = view => view?.status === 'SUBMITTED' && view.summary.some(row => ['QUEUED', 'COLLECTING', 'FREEZING'].includes(row.state));
export function recoveryApprovalBlockers(work) {
  const blockers = [], { view } = work;
  if (automaticFeeRecovery(view)) return ['automaticReadOnly'];
  if (work.loading || work.operation) blockers.push('approvalLoading');
  if (!work.storageReady) blockers.push('storage');
  if (!work.fresh && !work.loading && !work.operation) blockers.push('approvalRefresh');
  if (work.conflict) blockers.push('conflict');
  if (view && Date.parse(view.expires_at) <= work.now && !work.intent) blockers.push('expired');
  if (!view || view.status !== 'PREVIEW' || !recoveryTotals(view, 'ELIGIBLE').cards) blockers.push('noEligible');
  if (!work.reviewed) blockers.push('approvalConfirm');
  if (view?.force_unknown && !work.acknowledged) blockers.push('riskRequired');
  if (work.denied) blockers.push('denied');
  return blockers;
}
export function recoverySubmitBody(view, reviewed, acknowledged, now = Date.now(), savedIntent = null) {
  checkedFeeRecovery(view);
  if (automaticFeeRecovery(view)) return fail('automaticReadOnly');
  if (savedIntent) { checkedRecoveryIntent(savedIntent); if (savedIntent.id !== view.id || savedIntent.body.previewHash !== view.preview_hash) return fail('conflict'); }
  if (view.status !== 'PREVIEW' || Date.parse(view.expires_at) <= now && !savedIntent || !reviewed || !recoveryTotals(view, 'ELIGIBLE').cards) return fail('freshPreview');
  if (view.force_unknown && !acknowledged) return fail('riskRequired');
  const body = { previewHash: view.preview_hash, acknowledgeDoubleCollectionRisk: view.force_unknown && acknowledged === true };
  if (savedIntent && JSON.stringify(body) !== JSON.stringify(savedIntent.body)) return fail('conflict');
  return body;
}
export const recoveryDiagnostic = (code, text) => ['CARD_BALANCE_UNVERIFIED', 'CUSTOMER_RECOVERY_REQUIRES_REVIEW'].includes(code) ? text(`reason_${code}`) : null;
export function checkedRecoveryEvents(rows) {
  if (!Array.isArray(rows) || rows.length > 200 || rows.some(row => !object(row) || !recoveryId(row.id) || !recoveryUuid(row.recovery_id) || typeof row.event !== 'string' || !date(row.created_at) || !object(row.details))) return fail('invalid');
  return rows;
}
export function checkedReimbursements(rows) {
  if (!Array.isArray(rows) || rows.length > 200) return fail('invalid');
  const keys = new Set();
  for (const row of rows) {
    if (!object(row) || !recoveryUuid(row.recovery_item_id) || typeof row.item_key !== 'string' || !row.item_key || keys.has(row.item_key) || !recoveryId(row.card_id) || !recoveryId(row.account_id) || row.status !== 'REVIEW_REQUIRED' || !Array.isArray(row.evidence)) return fail('invalid');
    keys.add(row.item_key); money(row, ['amount_minor', 'provider_cost_minor', 'reimbursed_minor', 'outstanding_reimbursement_minor', 'fondeka_revenue_adjustment_minor']);
    if (recoveryMinor(row.outstanding_reimbursement_minor) <= 0n || recoveryMinor(row.amount_minor) - recoveryMinor(row.reimbursed_minor) !== recoveryMinor(row.outstanding_reimbursement_minor)) return fail('invalid');
    row.evidence.forEach(proof => { if (!object(proof) || typeof proof.source !== 'string' || typeof proof.reference !== 'string' || proof.transaction_id != null && !recoveryId(proof.transaction_id)) fail('invalid'); recoveryMinor(proof.amount_minor); });
  }
  return rows;
}
export const recoveryStorageKey = adminId => `admin-card-fee-recovery:${adminId}`;
export function checkedRecoveryIntent(intent) {
  if (!object(intent) || !recoveryUuid(intent.id) || !object(intent.body) || !/^[a-f0-9]{64}$/i.test(intent.body.previewHash) || typeof intent.body.acknowledgeDoubleCollectionRisk !== 'boolean') return fail('storage');
  return intent;
}
