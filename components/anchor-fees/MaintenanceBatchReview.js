'use client';

import { ContentModal } from '@/components/ContentModal';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { feeFractionToPercent, feePricingSource, formatFeeAmount } from '@/lib/anchor-fee-collection';
import { feeDate, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

const reasons = new Set(['CARD_UNAVAILABLE', 'CLOSED_CARD', 'RESTRICTION_REVIEW', 'STATUS_EXCLUDED', 'NO_PROVIDER_EVIDENCE', 'EVIDENCE_MISMATCH', 'PROVIDER_COST_MISMATCH', 'ISSUE_DATE_UNVERIFIED', 'MINIMUM_AGE', 'ABSORBED_BY_FONDEKA', 'COVERAGE_CHANGED', 'PREVIEW_NOT_READY', 'MANUAL_MODE_REQUIRED', 'COLLECTION_DISABLED', 'REVENUE_ACCOUNT_REQUIRED', 'SETTINGS_CHANGED', 'PREVIEW_EXPIRED', 'NO_ELIGIBLE_CARDS', 'INACTIVE_CARD', 'NOT_ISSUED', 'NO_ENABLED_RULE', 'PRICING_UNCONFIGURED', 'IDENTITY_UNVERIFIED', 'NOT_ISSUED_IN_PERIOD', 'HISTORICAL_ISSUE_DATE_UNVERIFIED', 'LEGACY_DEBIT_REQUIRES_RECONCILIATION', 'ALREADY_ASSESSED_OR_LEGACY_DEBIT', 'EXISTING_QUEUE_REQUIRES_RECONCILIATION', 'ZERO_FEE', 'CARD_DATA_UNVERIFIED', 'CARD_CHANGED', 'RULE_CHANGED', 'PRICE_CHANGED', 'SOURCE_CHANGED', 'APPROVAL_OR_SETTINGS_CHANGED', 'ALREADY_ASSESSED']);
export function maintenanceReason(code, text) {
  if (reasons.has(code)) return text(`batchReason_${code}`);
  if (/^ALREADY_(QUEUED|SUBMITTING|PENDING|COMPLETED|REVIEW_REQUIRED|FAILED|CANCELED)$/.test(code || '')) return text('batchExistingStatus', { status: text(code.slice(8)) });
  return `${text('batchReasonOther')} (${code})`;
}
export function BatchMoney({ totals, outcomes = false }) {
  const { text, locale } = useFeeText();
  const fields = outcomes ? [['batchCollected', 'collectedTotalMinor'], ['batchRecovered', 'collectedProviderCostMinor'], ['batchRealized', 'realizedRevenueMinor']] : [['batchPlannedTotal', 'plannedTotalMinor'], ['batchPlannedCost', 'plannedProviderCostMinor'], ['batchPlannedFee', 'plannedRevenueMinor']];
  return <dl className={styles.priceTotals}>{fields.map(([label, key]) => <div key={key}><dt>{text(label)}</dt><dd>{formatFeeAmount(totals[key], locale, true)}</dd></div>)}</dl>;
}
export function BatchProgress({ view, now, nextCheckAt, checking, paused }) {
  const { text, locale } = useFeeText(), { batch, totals } = view;
  const evaluating = batch.status === 'BUILDING', step = ['BUILDING', 'READY', 'SUBMITTED', 'QUEUED'].indexOf(batch.status);
  const waiting = nextCheckAt == null ? null : Math.max(0, Math.ceil((nextCheckAt - now) / 1000));
  const active = !paused && (evaluating || batch.status === 'SUBMITTED' || totals.pendingCards > 0);
  const seconds = Math.max(0, Math.floor((now - Date.parse(batch.createdAt)) / 1000)), elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return <div className={styles.batchProgress}>
    <ol className={styles.batchSteps}>{['batchStagePreview', 'batchStageReview', 'batchStageQueue', 'batchStageOutcomes'].map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined} data-current={index === step}><b>{index < step ? '✓' : index + 1}</b>{text(label)}</li>)}</ol>
    <div role="status" className={styles.actions}>{active || checking ? <span className={styles.batchSpinner} aria-hidden="true" /> : null}<strong>{text(`batch${batch.status}`)}</strong>{evaluating ? <span>{text('batchEvaluatedProgress', { evaluated: totals.cardsEvaluated.toLocaleString(locale), considered: totals.cardsConsidered.toLocaleString(locale) })}</span> : null}</div>
    {evaluating ? <progress className={styles.batchTrack} value={totals.cardsEvaluated} max={Math.max(1, totals.cardsConsidered)} aria-label={text('batchEvaluationProgress')} /> : null}
    <small className={styles.hint}>{active ? `${text('batchElapsed', { elapsed })} · ` : ''}{checking ? text('batchChecking') : waiting != null ? text('batchNextCheck', { seconds: waiting }) : paused ? text('batchPaused') : text('batchRefreshHelp')}</small>
  </div>;
}
export function BatchApproval({ view, confirmed, onConfirm, allowed, busy, onSubmit, onClose }) {
  const { text, locale } = useFeeText(), { batch, totals } = view;
  return <ContentModal title={text('batchReviewTitle')} closeLabel={text('close')} closeActionLabel={text('close')} onClose={onClose}>
    <form className={styles.editor} onSubmit={event => { event.preventDefault();if (allowed && confirmed && !busy) onSubmit(); }}>
      <dl className={styles.detailGrid}>{[['batchMonth', batch.month], ['code', batch.feeCode], ['batchEligible', totals.eligibleCards.toLocaleString(locale)], ['destination', batch.revenueAccountId], ['batchExpires', feeDate(batch.expiresAt, locale)]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{value || '—'}</dd></div>)}</dl>
      <BatchMoney totals={totals} /><p className={styles.hint}>{text('batchPlanHelp')}</p>
      <label className={styles.switchRow}><input name="confirmMaintenanceBatch" type="checkbox" checked={confirmed} disabled={!allowed || busy} onChange={event => onConfirm(event.target.checked)} /><span>{text('batchConfirm')}</span></label>
      {!allowed ? <p role="alert" className={styles.hint}>{text('batchReviewChanged')}</p> : null}
      <button className="btn-primary" type="submit" disabled={!allowed || !confirmed || busy}>{text(busy ? 'saving' : 'batchSubmit')}</button>
    </form>
  </ContentModal>;
}
export function BatchCardDetails({ row, onClose, onCharge }) {
  const { text, locale } = useFeeText(), price = row.price;
  const method = { ACTIVE: 'batchDirect', USER_FROZEN: 'batchUserFrozen', FEE_ARREARS: 'batchFeeArrears', OVERDUE_LOAN: 'batchOverdue' }[row.coverageGroup];
  const repayment = method && row.coverageGroup !== 'ACTIVE';
  const charge = row.chargeReference || row.existingChargeReference;
  return <ContentModal title={`${text('card')} #${row.cardId}`} closeLabel={text('close')} closeActionLabel={text('close')} onClose={onClose}>
    <div className={styles.editor}><dl className={styles.detailGrid}>
      {[[text('status'), text(`batchItem${row.state}`)], [text('batchEligibility'), text(row.eligible ? 'batchEligibleRow' : 'batchExcludedRow')], [text('batchAccount'), row.accountId ? <Link className={styles.link} href={`/dashboard/accounts?accountId=${encodeURIComponent(row.accountId)}`}>#{row.accountId} ↗</Link> : null], [text('batchCardReference'), row.cardReference], [text('sourceCard'), row.sourceId], [text('mapping'), row.productProviderId], [text('batchVerified'), feeDate(row.verifiedAt, locale)], [text('batchExclusion'), row.exclusionCode ? maintenanceReason(row.exclusionCode, text) : null]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}
      {row.eligible && method && <div><dt>{text('batchCollectionMethod')}</dt><dd>{repayment ? text('batchRecoveryOnly') + ' · ' : ''}{text(method)}</dd></div>}
    </dl>
    {row.eligible && repayment && <p className={styles.hint}>{text('batchSeparatePayment')}</p>}
    {row.eligible ? <dl className={styles.priceTotals}>{[['batchPlannedTotal', row.amountMinor], ['batchPlannedCost', row.providerCostMinor], ['batchPlannedFee', row.revenueMinor]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{formatFeeAmount(value, locale, true)}</dd></div>)}</dl> : null}
    {charge ? <div className={styles.actions}><strong>{charge}</strong><button className="btn-neutral" onClick={() => onCharge(charge)}>{text('batchOpenCharge')}</button>{row.existingChargeReference ? <p className={styles.hint}>{text('batchAdoptedHelp')}</p> : null}</div> : null}
    {price ? <details className={styles.advanced}><summary>{text('batchPricingSnapshot')}</summary><dl className={styles.detailGrid}>
      {[[text('code'), price.code], [text('pricingSource'), text(feePricingSource(price))], [text('fixed'), formatFeeAmount(price.fixedAmount, locale)], [text('percentage'), `${feeFractionToPercent(price.percentage)}%`], [text('minimum'), formatFeeAmount(price.minimumAmount, locale)], [text('maximum'), price.maximumAmount == null ? text('noCap') : formatFeeAmount(price.maximumAmount, locale)], [text('batchProviderMinimum'), formatFeeAmount(price.providerPrice?.minimumAmount, locale)], [text('batchProviderMaximum'), price.providerPrice?.maximumAmount == null ? text('noCap') : formatFeeAmount(price.providerPrice.maximumAmount, locale)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl></details> : null}
    <p className={styles.hint}>{text('batchRowHelp')}</p></div>
  </ContentModal>;
}
