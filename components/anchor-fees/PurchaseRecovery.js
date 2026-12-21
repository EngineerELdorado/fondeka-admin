'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { anchorFeeAccess, checkedFeeCharges, formatFeeAmount } from '@/lib/anchor-fee-collection';
import { checkedRecoveryList, recoveryApproved, recoveryDateBasis, recoveryMaySubmit, recoveryReviewBlockers, recoveryReviewKey } from '@/lib/anchor-purchase-recovery';
import usePurchaseRecovery from './usePurchaseRecovery';
import { ChargeDetails } from './Charges';
import { Field, FeeStatus, Notice, TransactionLink, feeDate, feeFailure, useFeeText } from './Common';
import { RecoveryAccess, RecoveryApproval, RecoveryItemDetails, RecoveryMoney, RecoveryProgress, recoveryReason } from './PurchaseRecoveryPanels';
import { LegacyFeeReview, ProviderFeeImport, ProviderFeeSources } from './ProviderFeeEvidence';
import styles from './anchor-fees.module.css';

export default function PurchaseRecovery(props) {
  const { adminProfile } = useAuth();
  return anchorFeeAccess(adminProfile) && Number.isSafeInteger(adminProfile.id) && adminProfile.id > 0 ? <PurchaseRecoveryWorkspace key={adminProfile.id} actor={String(adminProfile.id)} {...props} /> : null;
}
export function RecoveryBatches({ visible, disabled, onOpen, refreshVersion = 0 }) {
  const { text, locale } = useFeeText(), [expanded, setExpanded] = useState(false), [rows, setRows] = useState(null), [offset, setOffset] = useState(0), [limit, setLimit] = useState(20), [id, setId] = useState(''), [error, setError] = useState(null), [loading, setLoading] = useState(false);
  const alive = useRef(true), sequence = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const load = useCallback(async () => {
    const requestId = ++sequence.current;
    setLoading(true); setError(null);
    try { const result = checkedRecoveryList(await api.anchorPurchaseRecovery.list({ limit, offset }), limit); if (alive.current && requestId === sequence.current) setRows(result); }
    catch (problem) { if (alive.current && requestId === sequence.current) { setRows(null); setError(problem); } }
    finally { if (alive.current && requestId === sequence.current) setLoading(false); }
  }, [limit, offset]);
  useEffect(() => { if (visible && expanded) load(); }, [visible, expanded, load, refreshVersion]);
  return <details className={styles.advanced} onToggle={event => setExpanded(event.currentTarget.open)}><summary>{text('recoverySavedBatches')}</summary>
    <form className={styles.actions} onSubmit={event => { event.preventDefault(); if (!disabled) onOpen(id.trim()); }}><Field label={text('recoveryBatchId')}><input name="purchaseRecoveryBatchId" value={id} onChange={event => setId(event.target.value)} disabled={disabled} /></Field><button type="submit" className="btn-neutral" disabled={disabled || !id.trim()}>{text('recoveryOpen')}</button><button type="button" className="btn-neutral" disabled={loading} onClick={load}>{text('refresh')}</button></form>
    <Notice error>{error ? feeFailure(error, text) : null}</Notice>
    {loading ? <p role="status">{text('loading')}</p> : rows?.length ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['recoveryPeriod', 'recoveryDateBasis', 'code', 'recoveryCheckpoint', 'created', 'details'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>{rows.map(batch => <tr key={batch.id}><td>{batch.from}<small className={styles.sub}>{batch.to}</small></td><td>{text(`recoveryBasis_${recoveryDateBasis(batch.dateBasis)}`)}</td><td>{batch.feeCode}</td><td>{text(`recoveryCheckpoint_${batch.status}`)}</td><td>{feeDate(batch.createdAt, locale)}</td><td><button className="btn-neutral btn-sm" disabled={disabled} onClick={() => onOpen(batch.id)}>{text('recoveryOpen')}</button></td></tr>)}</tbody></table></div> : rows ? <p className={styles.hint}>{text('recoveryNoBatches')}</p> : null}
    <div className={styles.actions}><button className="btn-neutral btn-sm" disabled={loading || offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>{text('previous')}</button><span>{text('page', { page: offset / limit + 1 })}</span><button className="btn-neutral btn-sm" disabled={loading || !rows || rows.length < limit} onClick={() => setOffset(offset + limit)}>{text('next')}</button><select name="recoveryBatchLimit" aria-label={text('pageSize')} value={limit} disabled={loading} onChange={event => { setLimit(Number(event.target.value)); setOffset(0); }}>{[10, 20, 50].map(size => <option key={size} value={size}>{size}</option>)}</select></div><p className={styles.hint}>{text('recoveryBatchListHelp')}</p>
  </details>;
}
export function PurchaseRecoveryWorkspace({ actor, visible = true, onChargesChanged, onAttention }) {
  const { text, locale } = useFeeText(), work = usePurchaseRecovery({ actor, visible, onChargesChanged });
  const [review, setReview] = useState(null), [confirmed, setConfirmed] = useState(false), [reference, setReference] = useState(''), [providerConfirmed, setProviderConfirmed] = useState(false);
  const [selected, setSelected] = useState(null), [charge, setCharge] = useState(null), [chargeError, setChargeError] = useState(null), [chargeLoading, setChargeLoading] = useState(false);
  const [importReady, setImportReady] = useState(false);
  const alive = useRef(true), chargeSequence = useRef(0), section = useRef(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { onAttention?.(Boolean(work.locator?.request || work.locator?.submissionVersion != null || !work.ready && work.error)); }, [work.locator, work.ready, work.error, onAttention]);
  useEffect(() => { setProviderConfirmed(false); }, [work.view?.batch.id, work.view?.batch.version]);
  useEffect(() => { setReference(''); }, [work.view?.batch.id]);
  useEffect(() => { if (review && recoveryApproved(work.view)) { setReview(null); setConfirmed(false); } }, [work.view, review]);
  const locked = !work.ready || work.denied || work.loading || Boolean(work.operation), pending = Boolean(work.locator?.request || work.locator?.submissionVersion != null);
  const canOpenReview = !locked && work.fresh && work.rows != null && !work.rowsError && !work.sourcesError && !pending;
  const canReview = canOpenReview && recoveryMaySubmit(work.view, work.now);
  const reviewAllowed = canReview && recoveryReviewKey(work.view) === recoveryReviewKey(review);
  const loadCharge = async chargeReference => {
    const requestId = ++chargeSequence.current; setChargeLoading(true); setChargeError(null);
    try {
      const result = await api.anchorCharges.get(chargeReference); checkedFeeCharges([result]);
      if (result.reference !== chargeReference) throw Object.assign(new Error(), { code: 'recoveryInvalidResponse' });
      if (alive.current && requestId === chargeSequence.current) { setCharge(result); setSelected(null); }
    } catch (problem) { if (alive.current && requestId === chargeSequence.current) setChargeError(problem); }
    finally { if (alive.current && requestId === chargeSequence.current) setChargeLoading(false); }
  };
  const view = work.view, totals = view?.totals;
  const reviewBlockers = view && !recoveryApproved(view) ? recoveryReviewBlockers(view, work.now) : view?.blockingReasons || [];
  const changedReview = Boolean(review && view && recoveryReviewKey(view) !== recoveryReviewKey(review));
  const approvalBlockers = [...new Set([...reviewBlockers, ...(!canOpenReview ? [work.denied ? 'REVIEW_ACCESS_DENIED' : work.loading || work.operation ? 'REVIEW_LOADING' : 'REVIEW_REFRESH_REQUIRED'] : []), ...(changedReview ? ['REVIEW_CHANGED'] : [])])];
  const accessBlocked = approvalBlockers.some(code => ['REVENUE_ACCOUNT_UNVERIFIED', 'PROVIDER_ACCESS_FORBIDDEN', 'PROVIDER_ACCESS_UNVERIFIED', 'ACCESS_CHECK_REQUIRED'].includes(code));
  const needsNewPreview = approvalBlockers.some(code => ['PREVIEW_EXPIRED', 'SETTINGS_CHANGED', 'REVENUE_ACCOUNT_CHANGED', 'RULE_CHANGED', 'PRICE_CHANGED', 'PAYMENT_OR_CARD_CHANGED'].includes(code));
  const selectedRow = work.rows?.find(row => row.item.paymentId === selected?.item.paymentId) || selected;
  return <section ref={section} id="purchase-fee-recovery" className={`card ${styles.section}`} aria-busy={work.loading || Boolean(work.operation)}>
    <div className={styles.sectionHead}><div><h2>{text('recoveryTitle')}</h2><p>{text('recoveryHelp')}</p></div>{work.locator && !pending ? <button className="btn-neutral" disabled={locked} onClick={() => { work.reset(); setReview(null); setSelected(null); }}>{text('recoveryNew')}</button> : null}</div>
    <Notice error>{work.error ? feeFailure(work.error, text) : null}</Notice><Notice>{work.message ? text(work.message) : null}</Notice>
    {work.operation ? <div className={styles.actions} role="status"><span className={styles.batchSpinner} aria-hidden="true" />{text(`recoveryWorking_${work.operation}`)}</div> : null}
    {(view ? recoveryDateBasis(view.batch.dateBasis) : recoveryDateBasis(work.draft.dateBasis)) === 'PROVIDER_FEE_DATE' ? <ProviderFeeImport visible={visible} disabled={locked} onReady={setImportReady} /> : null}
    {!work.locator || work.locator.request ? <form className={styles.fieldset} onSubmit={event => { event.preventDefault(); if (!locked && (work.locator?.request || work.draft.dateBasis !== 'PROVIDER_FEE_DATE' || importReady)) work.preview(); }}>
      <fieldset className={styles.fieldset} disabled={locked || Boolean(work.locator?.request)}>
        <Field label={text('recoveryDateBasis')} hint={text(work.draft.dateBasis === 'PROVIDER_FEE_DATE' ? 'recoveryBasisProviderHelp' : 'recoveryBasisPurchaseHelp')}><select name="recoveryDateBasis" value={work.draft.dateBasis || 'PURCHASE_DATE'} onChange={event => { setImportReady(false); work.setDraft(value => ({ ...value, dateBasis: event.target.value })); }}><option value="PURCHASE_DATE">{text('recoveryBasis_PURCHASE_DATE')}</option><option value="PROVIDER_FEE_DATE">{text('recoveryBasis_PROVIDER_FEE_DATE')}</option></select></Field>
        <div className={styles.formGrid}>{['from', 'to'].map(key => <Field key={key} label={text(key === 'from' ? 'recoveryFrom' : 'recoveryTo')}><input name={`recovery${key}`} type="datetime-local" step="0.000001" value={work.draft[key]} min="2026-12-18T00:00:00" onChange={event => work.setDraft(value => ({ ...value, [key]: event.target.value }))} required /></Field>)}</div>
        <p className={styles.hint}>{text('recoveryPeriodHelp')}</p>
        <details className={styles.advanced} open={work.error?.code === 'recoveryInvalidCode' || undefined}><summary>{text('recoveryAdvanced')}</summary><Field label={text('code')}><input name="recoveryFeeCode" value={work.draft.feeCode} maxLength={64} onChange={event => work.setDraft(value => ({ ...value, feeCode: event.target.value }))} /></Field></details>
      </fieldset>
      {work.locator?.request ? <Notice>{text('recoveryPreviewPending')}</Notice> : null}
      <div className={styles.actions}><button type="submit" className="btn-primary" disabled={locked || !work.locator?.request && work.draft.dateBasis === 'PROVIDER_FEE_DATE' && !importReady}>{text(work.locator?.request ? 'recoveryRecoverPreview' : 'recoveryCreatePreview')}</button>{work.rejected ? <button type="button" className="btn-neutral" disabled={locked} onClick={() => work.reset(true)}>{text('recoveryEditRejected')}</button> : null}</div>
      {!work.locator?.request && work.draft.dateBasis === 'PROVIDER_FEE_DATE' && !importReady ? <p className={styles.hint}>{text('providerFeeImportRequired')}</p> : null}
      <p className={styles.hint}>{text('recoveryPreviewHelp')}</p>
    </form> : null}
    {work.locator?.batchId && !view ? <button className="btn-neutral" disabled={locked} onClick={work.refresh}>{text('batchCheckProgress')}</button> : null}
    {view ? <>
      <div className={styles.batchMeta}><strong>{text(`recoveryBasis_${recoveryDateBasis(view.batch.dateBasis)}`)}</strong><span>{view.batch.from} → {view.batch.to}</span><span>{view.batch.feeCode} · {text('recoveryEndExclusive')}</span></div>
      <RecoveryProgress work={work} />
      {view.providerFeeScope ? <ProviderFeeSources work={work} reasonText={recoveryReason} /> : null}
      <div className={styles.section}><h3>{text('recoveryNewFees')}</h3><dl className={styles.batchCounts}>{[['recoveryConsidered', totals.considered], ['recoveryEligible', totals.eligible], ['recoveryExisting', totals.existing], ['recoveryExcluded', totals.excluded], ['recoveryReviewCount', totals.review]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{value.toLocaleString(locale)}</dd></div>)}</dl><RecoveryMoney totals={totals} /><p className={styles.hint}>{text('recoveryExistingHelp')}</p></div>
      <div className={styles.evidence}><strong>{text('recoveryFundingEstimate', { count: totals.fundedAtPreview, amount: formatFeeAmount(totals.fundedAtPreviewTotalMinor, locale, true) })}</strong><p className={styles.hint}>{text('recoveryFundsHelp')}</p></div>
      {reviewBlockers.length ? <div className={styles.batchBlockers}><strong>{text('recoveryBlockers')}</strong><ul>{reviewBlockers.map(code => <li key={code}>{recoveryReason(code, text)}</li>)}</ul></div> : null}
      <details className={styles.advanced}><summary>{text('recoveryBatchDetails')}</summary><dl className={styles.detailGrid}>{[['recoveryBatchId', view.batch.id], ['recoveryCheckpoint', text(`recoveryCheckpoint_${view.batch.status}`)], ['recoveryVersion', view.batch.version], ['destination', view.batch.revenueAccountId], ['created', feeDate(view.batch.createdAt, locale)], ['batchExpires', feeDate(view.batch.expiresAt, locale)], ['recoveryCreatedBy', view.batch.createdByAdminId], ['recoveryApprovedBy', view.batch.submittedByAdminId]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{value ?? '—'}</dd></div>)}</dl></details>
      <details className={styles.advanced} open={reviewBlockers.some(code => /ACCESS|REVENUE_ACCOUNT_UNVERIFIED/.test(code)) || undefined}><summary>{text('recoveryAccess')}</summary><RecoveryAccess work={work} reference={reference} setReference={setReference} confirmed={providerConfirmed} setConfirmed={setProviderConfirmed} /></details>
      {work.locator?.submissionVersion != null ? <div className={styles.inquiry}><strong>{text('recoverySubmissionPending')}</strong><p className={styles.hint}>{text('recoverySubmissionHelp')}</p><button className="btn-neutral" disabled={locked || !work.fresh || !work.rows || Boolean(work.rowsError)} onClick={() => work.submit('')}>{text('recoveryRetryApproval')}</button></div> : null}
      {recoveryApproved(view) ? <div className={styles.section}><h3>{text('recoveryOutcomes')}</h3><RecoveryMoney totals={totals} collected /><p className={styles.hint}>{text('recoveryCollectedHelp')}</p><dl className={styles.batchCounts}>{[['recoveryToQueue', totals.toQueue], ['recoveryWaitingFunds', totals.waitingForFunds], ['recoveryWaitingAccess', totals.waitingForProviderAccess], ['recoveryAccountingPending', totals.accountingPending]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{value}</dd></div>)}</dl>
      </div> : null}
      <div className={styles.formGrid}>{[['recoveryNewChargeStates', totals.newChargesByStatus], ['recoveryExistingChargeStates', totals.existingChargesByStatus]].map(([label, statuses]) => <div className={styles.evidence} key={label}><strong>{text(label)}</strong>{Object.entries(statuses).length ? Object.entries(statuses).map(([status, value]) => <div className={styles.actions} key={status}><FeeStatus status={status} /><span>{value}</span></div>) : <span>{text('recoveryNoCharges')}</span>}</div>)}</div>
      <details className={styles.advanced}><summary>{text('recoveryReasons')}</summary><ul className={styles.exclusionList}>{Object.entries(view.reasons).map(([reason, count]) => <li key={reason}><span>{recoveryReason(reason, text)}</span><strong>{count}</strong></li>)}</ul>{!Object.keys(view.reasons).length ? <p className={styles.hint}>{text('recoveryNoReasons')}</p> : null}</details>
      <div className={styles.sectionHead}><h3>{text('recoveryPaymentReview')}</h3><select name="recoveryItemLimit" aria-label={text('pageSize')} value={work.limit} disabled={locked} onChange={event => { work.setLimit(Number(event.target.value)); work.setOffset(0); }}>{[25, 50, 100, 200].map(size => <option key={size} value={size}>{size}</option>)}</select></div>
      <Notice error>{work.rowsError ? feeFailure(work.rowsError, text) : null}</Notice>
      {work.rows?.length ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['paymentsPayment', 'paymentsCardAccount', 'recoveryCustomerFee', 'recoveryItemState', 'status', 'details'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>{work.rows.map(row => <tr key={row.item.paymentId}>
        <td><strong className={styles.code}>{row.item.paymentId}</strong><small className={styles.sub}>{feeDate(row.item.paymentAt, locale)}</small><TransactionLink id={row.item.originTransactionId} label={text('originalTransaction')} /></td>
        <td><Link className={styles.link} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(row.item.cardId)}`}>#{row.item.cardId} ↗</Link>{row.item.accountId ? <small className={styles.sub}><Link className={styles.link} href={`/dashboard/accounts?accountId=${encodeURIComponent(row.item.accountId)}`}>{text('batchAccount')} #{row.item.accountId} ↗</Link></small> : null}</td>
        <td className={styles.money}>{formatFeeAmount(row.item.amountMinor, locale, true)}</td><td>{text(`recoveryItem_${row.item.state}`)}{row.item.reason ? <small className={styles.sub}>{recoveryReason(row.item.reason, text)}</small> : null}</td>
        <td>{row.chargeStatus ? <FeeStatus status={row.chargeStatus} /> : <small className={styles.hint}>{text('recoveryNotSubmitted')}</small>}{row.chargeErrorCode ? <small className={styles.sub}>{recoveryReason(row.chargeErrorCode, text)}</small> : null}{row.chargeStatus === 'COMPLETED' && !row.accounted ? <small className={styles.sub}>{text('recoveryAccountingPending')}</small> : null}</td>
        <td><button className="btn-neutral btn-sm" disabled={chargeLoading} onClick={() => { setSelected(row); setChargeError(null); }}>{text('details')}</button></td>
      </tr>)}</tbody></table></div> : work.rows ? <p className={styles.hint}>{text('recoveryNoItems')}</p> : null}
      <div className={styles.actions}><button className="btn-neutral btn-sm" disabled={locked || work.offset === 0} onClick={() => work.setOffset(Math.max(0, work.offset - work.limit))}>{text('previous')}</button><span>{text('page', { page: work.offset / work.limit + 1 })}</span><button className="btn-neutral btn-sm" disabled={locked || !work.rows || work.offset + work.limit >= totals.considered} onClick={() => work.setOffset(work.offset + work.limit)}>{text('next')}</button></div>
      <p className={styles.hint}>{text('recoveryPageHelp', { count: totals.considered })}</p>
      {work.locator?.submissionVersion == null && !recoveryApproved(view) ? <><button type="button" className="btn-primary" disabled={!canOpenReview} onClick={() => { if (canOpenReview) { setReview(view); setConfirmed(false); } }}>{text('recoveryReview')}</button>{canOpenReview && !canReview ? <p className={styles.hint}>{text('recoveryReviewOnly')}</p> : null}</> : null}
    </> : null}
    <RecoveryBatches visible={visible} disabled={locked || pending} onOpen={work.open} refreshVersion={view?.batch.version} />
    {visible && review ? <RecoveryApproval view={review} allowed={reviewAllowed} blockingReasons={approvalBlockers} confirmed={confirmed} onConfirm={setConfirmed} busy={work.loading || Boolean(work.operation)}
      error={work.error ? feeFailure(work.error, text) : work.rowsError ? feeFailure(work.rowsError, text) : work.sourcesError ? feeFailure(work.sourcesError, text) : null}
      onRefresh={!locked && !work.denied ? work.refresh : null}
      onReviewLatest={changedReview && canOpenReview ? () => { setReview(view); setConfirmed(false); } : null}
      onNewPreview={needsNewPreview && !locked && !pending ? () => { setReview(null); setConfirmed(false); work.reset(); section.current?.scrollIntoView?.({ block: 'start' }); } : null}
      accessControls={accessBlocked && view ? <RecoveryAccess work={work} reference={reference} setReference={setReference} confirmed={providerConfirmed} setConfirmed={setProviderConfirmed} /> : null}
      onClose={() => { if (!work.operation) setReview(null); }} onSubmit={() => { if (reviewAllowed && confirmed) { work.submit(recoveryReviewKey(review)); setReview(null); } }} /> : null}
    {visible && selectedRow ? <RecoveryItemDetails row={selectedRow} legacyControls={view?.providerFeeScope ? <LegacyFeeReview work={work} item={selectedRow.item} /> : null} onClose={() => setSelected(null)} onCharge={loadCharge} chargeError={chargeError ? feeFailure(chargeError, text) : null} /> : null}
    {visible && charge ? <ChargeDetails charge={charge} rules={[]} settings={null} onClose={() => setCharge(null)} onRefresh={async () => { await loadCharge(charge.reference); await work.refresh(); onChargesChanged?.(); }} /> : null}
  </section>;
}
