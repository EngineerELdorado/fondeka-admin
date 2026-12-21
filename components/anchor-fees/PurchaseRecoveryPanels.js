'use client';

import { ContentModal } from '@/components/ContentModal';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { formatFeeAmount } from '@/lib/anchor-fee-collection';
import { recoveryDateBasis } from '@/lib/anchor-purchase-recovery';
import { ProviderFeeProof, ProviderFeeScopeSummary } from './ProviderFeeEvidence';
import { FeeStatus, Notice, TransactionLink, feeDate, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

const reasons = new Set(['COLLECTION_DISABLED', 'REVENUE_ACCOUNT_REQUIRED', 'REVENUE_ACCOUNT_UNVERIFIED', 'PROVIDER_ACCESS_FORBIDDEN', 'PROVIDER_ACCESS_UNVERIFIED', 'ACCESS_CHECK_REQUIRED', 'PREVIEW_NOT_READY', 'PREVIEW_EXPIRED', 'SETTINGS_CHANGED', 'NO_NEW_ELIGIBLE_FEES', 'REVENUE_ACCOUNT_CHANGED', 'EXISTING_OBLIGATION', 'MULTIPLE_EXISTING_OBLIGATIONS', 'EXISTING_ASSESSMENT_REQUIRES_REVIEW', 'RULE_CHANGED', 'PRICE_CHANGED', 'PAYMENT_OR_CARD_CHANGED', 'APPROVING_ADMIN_UNAVAILABLE', 'PAYMENT_IDENTITY_UNVERIFIED', 'PAYMENT_NOT_AUTHORIZED_OR_SETTLED', 'PAYMENT_DATE_UNVERIFIED', 'OUTSIDE_APPROVED_PERIOD', 'ZERO_AUTHORIZATION', 'LOCAL_CARD_UNAVAILABLE', 'LOCAL_CARD_IDENTITY_UNVERIFIED', 'PROVIDER_CARD_IDENTITY_UNVERIFIED', 'CARD_NOT_ACTIVE', 'PURCHASE_ACTIVITY_UNVERIFIED', 'PURCHASE_ALREADY_HAS_FEES', 'NO_ENABLED_PURCHASE_RULE', 'PRIOR_CUSTOMER_COLLECTION_UNVERIFIED', 'PROVIDER_COST_ALREADY_REPORTED', 'NO_UNCOLLECTED_FEE', 'VERIFICATION_UNAVAILABLE', 'APPROVAL_OR_SETTINGS_CHANGED', 'WAITING_FOR_CARD_FUNDS', 'CARD_BALANCE_UNVERIFIED', 'CHARGE_API_FORBIDDEN', 'PROVIDER_ACCESS_UNCHECKED', 'SUBMISSION_OUTCOME_UNKNOWN']);
export const recoveryReason = (code, text) => reasons.has(code) || ['CUSTOMER_PAYMENT_RECOVERY', 'CUSTOMER_FEE_RECOVERY', 'CUSTOMER_RECOVERY_REQUIRES_REVIEW', 'PROVIDER_BILLED_PRODUCT_PRICE_REQUIRED', 'LEGACY_PRIOR_FEE_REVIEW_REQUIRED', 'PRIOR_CUSTOMER_FEE_REQUIRES_RECONCILIATION', 'EXISTING_FEE_PROVIDER_COST_REVIEW', 'MULTIPLE_PROVIDER_FEES_REQUIRE_REVIEW', 'PROVIDER_FEE_CREDIT_REQUIRES_RECONCILIATION', 'PROVIDER_FEE_PAYMENT_NOT_IMPORTED', 'PROVIDER_FEE_IDENTITY_REQUIRED', 'PROVIDER_FEE_CARD_IDENTITY_CHANGED', 'PROVIDER_FEE_EVIDENCE_CHANGED', 'OUTSIDE_APPROVED_PROVIDER_FEE_PERIOD', 'PROVIDER_FEE_EVIDENCE_MISSING', 'PROVIDER_FEE_NOT_A_BILLABLE_PURCHASE', 'PROVIDER_FEE_PAYMENT_IDENTITY_UNVERIFIED', 'PROVIDER_FEE_WALLET_UNVERIFIED', 'SERVER_APPROVAL_REQUIRED', 'REVIEW_LOADING', 'REVIEW_REFRESH_REQUIRED', 'REVIEW_CHANGED', 'REVIEW_ACCESS_DENIED'].includes(code) ? text(`recoveryReason_${code}`) : `${text('recoveryOtherReason')} (${code})`;
export function RecoveryMoney({ totals, collected = false }) {
  const { text, locale } = useFeeText();
  const fields = collected ? [['recoveryCollected', 'collectedTotalMinor'], ['batchRecovered', 'collectedProviderCostMinor'], ['batchRealized', 'realizedRevenueMinor']] : [['recoveryPlanned', 'plannedTotalMinor'], ['batchPlannedCost', 'plannedProviderCostMinor'], ['batchPlannedFee', 'plannedRevenueMinor']];
  return <dl className={styles.priceTotals}>{fields.map(([label, key]) => <div key={key}><dt>{text(label)}</dt><dd>{formatFeeAmount(totals[key], locale, true)}</dd></div>)}</dl>;
}
export function RecoveryProgress({ work }) {
  const { text } = useFeeText(), { view, loading, now, nextCheckAt } = work;
  const verifying = view.progressStatus === 'BUILDING', waiting = nextCheckAt == null ? null : Math.max(0, Math.ceil((nextCheckAt - now) / 1000));
  return <div className={styles.batchProgress}>
    <div className={styles.actions} role="status">{loading || waiting != null ? <span className={styles.batchSpinner} aria-hidden="true" /> : null}<strong>{text(`recoveryProgress_${view.progressStatus}`)}</strong>{verifying ? <span>{text('recoveryEvaluated', { done: view.totals.evaluated, count: view.totals.considered })}</span> : null}</div>
    {verifying ? <progress className={styles.batchTrack} value={view.totals.evaluated} max={Math.max(1, view.totals.considered)} aria-label={text('recoveryVerificationProgress')} /> : null}
    <p className={styles.hint}>{loading ? text('batchChecking') : waiting != null ? text('batchNextCheck', { seconds: waiting }) : text('recoveryPollingPaused')}</p>
    <button className="btn-neutral btn-sm" disabled={loading || Boolean(work.operation)} onClick={work.refresh}>{text('batchCheckProgress')}</button>
  </div>;
}
export function RecoveryApproval({ view, allowed, blockingReasons = [], confirmed, onConfirm, onSubmit, onClose, busy, onRefresh, onReviewLatest, onNewPreview, accessControls, error }) {
  const { text, locale } = useFeeText();
  return <ContentModal title={text('recoveryReview')} closeLabel={text('close')} closeActionLabel={text('close')} onClose={onClose}>
    <div className={styles.editor}>
      <strong>{text('recoveryDateBasis')}: {text(`recoveryBasis_${recoveryDateBasis(view.batch.dateBasis)}`)}</strong>
      <dl className={styles.detailGrid}>{[['recoveryFrom', view.batch.from], ['recoveryTo', view.batch.to], ['code', view.batch.feeCode], ['destination', view.batch.revenueAccountId], ['recoveryEligible', view.totals.eligible], ['batchExpires', feeDate(view.batch.expiresAt, locale)]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{value ?? '—'}</dd></div>)}</dl>
      <ProviderFeeScopeSummary scope={view.providerFeeScope} />
      <RecoveryMoney totals={view.totals} /><Notice>{text('recoveryApproveAll')}</Notice><p className={styles.hint}>{text('recoveryFundsHelp')}</p><p className={styles.hint}>{text('recoveryExistingHelp')}</p>
      <Notice error>{error}</Notice>
      {!allowed ? <div className={styles.batchBlockers} role="status"><strong>{text('recoveryApprovalUnavailable')}</strong><ul>{(blockingReasons.length ? blockingReasons : ['REVIEW_CHANGED']).map(code => <li key={code}>{recoveryReason(code, text)}</li>)}</ul><div className={styles.actions}>
        {onRefresh ? <button type="button" className="btn-neutral" disabled={busy} onClick={onRefresh}>{text('recoveryRefreshPlan')}</button> : null}
        {onReviewLatest ? <button type="button" className="btn-primary" disabled={busy} onClick={onReviewLatest}>{text('recoveryReviewLatest')}</button> : null}
        {onNewPreview ? <button type="button" className="btn-neutral" disabled={busy} onClick={onNewPreview}>{text('recoveryPrepareFresh')}</button> : null}
        {blockingReasons.some(code => ['COLLECTION_DISABLED', 'REVENUE_ACCOUNT_REQUIRED', 'SETTINGS_CHANGED', 'REVENUE_ACCOUNT_CHANGED'].includes(code)) ? <Link className={styles.link} href="/dashboard/cards/anchor-fees#collection-settings" onClick={onClose}>{text('openSetup')} ↗</Link> : null}
        {blockingReasons.includes('NO_NEW_ELIGIBLE_FEES') && view.totals.existing > 0 ? <Link className={styles.link} href="/dashboard/cards/fee-recoveries" onClick={onClose}>{text('recoverUnpaidFees')} ↗</Link> : null}
      </div></div> : null}
      {accessControls}
      <form className={styles.editor} onSubmit={event => { event.preventDefault(); if (allowed && confirmed && !busy) onSubmit(); }}>
        <label className={styles.switchRow}><input name="confirmPurchaseRecovery" type="checkbox" checked={confirmed} disabled={!allowed || busy} onChange={event => onConfirm(event.target.checked)} /><span>{text('recoveryApprovalConsent')}</span></label>
        <button type="submit" className="btn-primary" disabled={!allowed || !confirmed || busy}>{text(busy ? 'saving' : 'recoverySubmit')}</button>
      </form>
    </div>
  </ContentModal>;
}
export function RecoveryAccess({ work, reference, setReference, confirmed, setConfirmed }) {
  const { text, locale } = useFeeText(), batch = work.view.batch;
  const mutable = work.ready && work.fresh && work.rows && !work.rowsError && !work.sourcesError && !work.loading && !work.operation && !work.denied && work.locator?.submissionVersion == null && !work.locator?.request;
  const revenueFresh = batch.revenueVerified && Date.parse(batch.accessCheckedAt) >= work.now - 900000;
  return <div className={styles.paymentSync}>
    <div className={styles.sectionHead}><h3>{text('recoveryAccess')}</h3><span className={styles.badge} data-tone={revenueFresh ? 'success' : 'warning'}>{text(revenueFresh ? 'recoveryRevenueVerified' : 'recoveryRevenueUnverified')}</span></div>
    <p className={styles.hint}>{text('recoveryAccessHelp')}</p>
    <dl className={styles.detailGrid}>
      {[[text('recoveryDiagnostic'), batch.accessHttpStatus == null ? text('recoveryUnknown') : `HTTP ${batch.accessHttpStatus}`], [text('recoveryCheckedAt'), feeDate(batch.accessCheckedAt, locale)], [text('destination'), batch.revenueAccountId || '—'], [text('recoveryOperatorAssertion'), batch.accessConfirmedAt ? `${feeDate(batch.accessConfirmedAt, locale)} · #${batch.accessConfirmedByAdminId}` : text('recoveryNoAssertion')], [text('recoverySupportReference'), batch.accessConfirmationReference || '—']].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    <button className="btn-neutral btn-sm" disabled={!mutable} onClick={work.checkAccess}>{text(work.operation === 'probe' ? 'recoveryCheckingAccess' : 'recoveryCheckAccess')}</button>
    <details className={styles.advanced}><summary>{text('recoveryRecordConfirmation')}</summary>
      <p className={styles.hint}>{text('recoveryConfirmationHelp')}</p>
      <form className={styles.fieldset} onSubmit={event => { event.preventDefault(); if (mutable && confirmed && batch.status !== 'BUILDING') work.confirmAccess(reference); }}>
        <label className={styles.field}><span>{text('recoverySupportReference')}</span><input name="providerConfirmationReference" value={reference} maxLength={200} disabled={!mutable || batch.status === 'BUILDING'} onChange={event => setReference(event.target.value)} required /></label>
        <label className={styles.switchRow}><input name="confirmProviderAccess" type="checkbox" checked={confirmed} disabled={!mutable || batch.status === 'BUILDING'} onChange={event => setConfirmed(event.target.checked)} /><span>{text('recoveryProviderConsent')}</span></label>
        <button type="submit" className="btn-neutral" disabled={!mutable || !confirmed || !reference.trim() || batch.status === 'BUILDING'}>{text('recoverySaveConfirmation')}</button>
      </form>
    </details>
  </div>;
}
export function RecoveryItemDetails({ row, onClose, onCharge, chargeError, legacyControls }) {
  const { text, locale } = useFeeText(), item = row.item;
  const available = item.availableMinor == null ? null : String(item.availableMinor);
  const money = [['recoveryCustomerFee', formatFeeAmount(item.amountMinor, locale, true)], ['providerCost', formatFeeAmount(item.providerCostMinor, locale, true)], ['fondekaRevenue', formatFeeAmount((BigInt(item.amountMinor) - BigInt(item.providerCostMinor)).toString(), locale, true)]];
  return <ContentModal title={item.paymentId} closeLabel={text('close')} closeActionLabel={text('close')} onClose={onClose}>
    <div className={styles.editor}><dl className={styles.detailGrid}>
      {[[text('recoveryItemState'), text(`recoveryItem_${item.state}`)], [text('recoveryReason'), item.reason ? recoveryReason(item.reason, text) : '—'], [text('card'), <Link key="card" className={styles.link} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(item.cardId)}`}>#{item.cardId} ↗</Link>], [text('batchAccount'), item.accountId ? <Link key="account" className={styles.link} href={`/dashboard/accounts/accounts/${encodeURIComponent(item.accountId)}`}>#{item.accountId} ↗</Link> : '—'], [text('originalTransaction'), <TransactionLink key="original" id={item.originTransactionId} label={text('originalTransaction')} />], [text('feeEntry'), <TransactionLink key="fee" id={row.feeTransactionId} label={text('feeEntry')} />], [text('sourceCard'), item.sourceId], [text('recoveryPurchaseAt'), feeDate(item.paymentAt, locale)], [text('batchVerified'), feeDate(item.verifiedAt, locale)], [text('recoveryAuthorizationBasis'), formatFeeAmount(item.basisMinor, locale, true)], [text('recoveryPriorCollection'), formatFeeAmount(item.collectedMinor, locale, true)], [text('recoveryAvailableSnapshot'), available == null ? text('recoveryUnknown') : available.startsWith('-') ? `−${formatFeeAmount(available.slice(1), locale, true)}` : formatFeeAmount(available, locale, true)], ...money, [text('chargeId'), row.providerChargeId], [text('recoveryProviderHttp'), row.providerHttpStatus ?? text('recoveryUnknown')], [text('recoveryAccounting'), text(row.accounted ? 'recoveryAccounted' : 'recoveryNotAccounted')]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}
    </dl>
    {row.chargeStatus ? <FeeStatus status={row.chargeStatus} /> : null}
    {row.chargeErrorCode ? <Notice>{recoveryReason(row.chargeErrorCode, text)} <code>{row.chargeErrorCode}</code></Notice> : null}
    <p className={styles.hint}>{text('recoverySeparateStatus')}</p>
    <ProviderFeeProof proof={item.providerFeeProof} />
    {legacyControls}
    {item.chargeReference ? <div className={styles.actions}><strong>{item.chargeReference}</strong><button className="btn-neutral" onClick={() => onCharge(item.chargeReference)}>{text('batchOpenCharge')}</button></div> : null}
    <Notice error>{chargeError}</Notice>
    {item.price || item.config ? <details className={styles.advanced}><summary>{text('batchPricingSnapshot')}</summary><pre className={styles.snapshot}>{JSON.stringify({ rule: item.config, resolvedPrice: item.price }, null, 2)}</pre></details> : null}
    </div>
  </ContentModal>;
}
