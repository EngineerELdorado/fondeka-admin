'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { anchorFeeAccess, checkedFeeCharges, formatFeeAmount } from '@/lib/anchor-fee-collection';
import { batchMaySubmit, batchNeedsPolling, currentMaintenanceMonth, maintenanceMonthLabel, maintenanceReviewKey } from '@/lib/anchor-maintenance';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { ChargeDetails } from './Charges';
import { BatchApproval, BatchCardDetails, BatchMoney, BatchProgress, maintenanceReason } from './MaintenanceBatchReview';
import MaintenanceCoverage from './MaintenanceCoverage';
import useMaintenanceBatch from './useMaintenanceBatch';
import { Field, Notice, feeDate, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export default function MaintenanceBatches(props) {
  const { adminProfile } = useAuth();
  if (!anchorFeeAccess(adminProfile) || !Number.isSafeInteger(adminProfile.id) || adminProfile.id <= 0) return null;
  return <MaintenanceWorkspace key={adminProfile.id} {...props} actor={String(adminProfile.id)} />;
}
export function MaintenanceWorkspace({ onCoverageSaved, actor, settings, rules, onChargesChanged, visible = true, onAttention }) {
  const { text, locale } = useFeeText(), work = useMaintenanceBatch({ actor, settings, onChargesChanged, visible });
  const [approval, setApproval] = useState(false), [confirmed, setConfirmed] = useState(''), [openId, setOpenId] = useState(''), [selected, setSelected] = useState(null);
  const [charge, setCharge] = useState(null), [chargeBusy, setChargeBusy] = useState(false), [chargeError, setChargeError] = useState(null);
  const alive = useRef(true), chargeSequence = useRef(0), chargeLock = useRef(false);
  const feeCodesId = useId();
  useEffect(() => { alive.current = true;return () => { alive.current = false; }; }, []);
  useEffect(() => { setSelected(null);setCharge(null);setChargeError(null);setApproval(false);setConfirmed('');chargeSequence.current++; }, [work.view?.batch.id]);
  const [writing, setWriting] = useState(false);
  const busy = writing || work.loading || Boolean(work.operation), pendingPreview = Boolean(work.locator?.request && !work.locator.batchId), pendingSubmission = work.locator?.submissionVersion != null;
  const savedBatch = Boolean(work.locator?.batchId);
  useEffect(() => { onAttention?.(pendingSubmission || pendingPreview || ['batchRecoveryError', 'batchStorageError'].includes(work.error?.code)); }, [pendingSubmission, pendingPreview, work.error?.code, onAttention]);
  const key = maintenanceReviewKey(work.view);
  const allowed = batchMaySubmit(work.view, settings, work.now) && !busy && !work.error && !work.cardsError && Boolean(work.rows) && !work.denied && !pendingSubmission;
  const blockers = work.view ? [...work.view.blockingReasons] : [];
  if (work.view?.batch.status === 'READY' && Date.parse(work.view.batch.expiresAt) <= work.now && !blockers.includes('PREVIEW_EXPIRED')) blockers.push('PREVIEW_EXPIRED');
  if (work.view?.batch.status === 'READY' && settings && settings.version !== work.view.batch.settingsVersion && !blockers.includes('SETTINGS_CHANGED')) blockers.push('SETTINGS_CHANGED');
  const paused = batchNeedsPolling(work.view) && (!visible || !work.foreground || work.polls >= 12 || work.error || work.cardsError || work.denied);
  const openCharge = async reference => {
    if (chargeLock.current) return;
    chargeLock.current = true;const id = ++chargeSequence.current;setChargeBusy(true);setChargeError(null);
    try { const result = await api.anchorCharges.get(reference);checkedFeeCharges([result]);if (result.reference !== reference) throw Object.assign(new Error(), { code: 'invalidResponse' });if (alive.current && id === chargeSequence.current) { setCharge(result);setSelected(null); } }
    catch (problem) { if (alive.current && id === chargeSequence.current) setChargeError(problem); }
    finally { chargeLock.current = false;if (alive.current) setChargeBusy(false); }
  };
  const refreshCharge = async () => { if (charge) await openCharge(charge.reference);await work.refresh();onChargesChanged?.(); };
  const reset = () => { work.reset();setApproval(false);setConfirmed('');setSelected(null);setCharge(null); };
  const totals = work.view?.totals, batch = work.view?.batch;
  const coverageMonth = savedBatch ? batch?.month : work.locator?.request?.month || work.draft.month;
  const coverage = work.ready && !work.denied && coverageMonth && <MaintenanceCoverage
    key={coverageMonth} month={coverageMonth} visible={visible || writing} settings={settings}
    readOnly={pendingPreview || pendingSubmission || savedBatch || !!work.operation}
    onSaved={onCoverageSaved} onWriting={setWriting} />;
  return <section id="maintenance-batches" className={`card ${styles.section}`} aria-busy={busy}>
    <div className={styles.sectionHead}><div><h3>{text('batchTitle')}</h3><p>{text('batchHelp')}</p></div><div className={styles.actions}>
      {savedBatch ? <><button type="button" className="btn-neutral" disabled={busy || work.denied} onClick={work.refresh}>{text('batchCheckProgress')}</button><button type="button" className="btn-neutral" disabled={busy || pendingSubmission} onClick={reset}>{text('batchNewPreview')}</button></> : null}
    </div></div>
    <Notice error>{work.error ? feeFailure(work.error, text) : null}</Notice><Notice>{work.message ? text(work.message) : null}</Notice>
    {!work.ready && !work.error ? <p role="status">{text('loading')}</p> : null}
    {pendingSubmission ? <div className={styles.inquiry}><strong>{text('batchSubmissionRecovery')}</strong><p className={styles.hint}>{text('batchSubmissionRetryHelp')}</p><span className={styles.code}>{work.locator.batchId} · {text('batchSavedVersion', { version: work.locator.submissionVersion })}</span><div className={styles.actions}><button type="button" className="btn-neutral" disabled={busy || work.denied} onClick={work.refresh}>{text('batchCheckProgress')}</button><button type="button" className="btn-neutral" disabled={busy || work.denied || !work.ready} onClick={() => work.submit()}>{text('batchRetrySubmission')}</button></div></div> : null}
    {!batch && savedBatch ? <p className={styles.hint} role="status">{work.locator.batchId} · {text(work.loading ? 'loading' : 'batchRefreshHelp')}</p> : null}
    {!batch && !savedBatch ? <fieldset className={styles.fieldset} disabled={!work.ready || busy || work.denied || pendingPreview}>
      <div className={styles.monthPicker}><Field label={text('batchMonth')}><input name="maintenanceMonth" type="month" max={currentMaintenanceMonth()} required value={work.draft.month} onChange={event => work.setDraft(value => ({ ...value, month: event.target.value }))} /></Field></div>
      {work.draft.month < currentMaintenanceMonth() ? <p className={styles.hint}>{text('batchMonthHelp')}</p> : null}
    </fieldset> : null}
    {!savedBatch && coverage}
    {!batch && !savedBatch ? <form className={styles.editor} onSubmit={event => { event.preventDefault();if (!busy) work.preview(); }}>
      {settings?.maintenanceMode !== 'MANUAL' && !pendingPreview ? <p className={styles.hint}>{text(settings?.maintenanceMode == null ? 'maintenanceModeUnavailable' : 'batchManualRequired')}</p> : null}
      {pendingPreview ? <><p className={styles.hint}>{text('batchPreviewRecovery')}</p><span className={styles.code}>{work.locator.request.requestId}</span></> : null}
      <div className={styles.actions}><button className="btn-primary" type="submit" disabled={!work.ready || busy || work.denied || !pendingPreview && settings?.maintenanceMode !== 'MANUAL'}>{text(work.operation === 'preview' ? 'batchPreparing' : pendingPreview ? 'batchRetryPreview' : 'batchCreatePreview')}</button>{pendingPreview && [400, 422].includes(work.error?.status) ? <button type="button" className="btn-neutral" onClick={work.discardRejectedPreview}>{text('batchEditRejected')}</button> : null}</div>
      <p className={styles.hint}>{text('batchPreviewOnly')}</p>
      <details className={styles.advanced} open={work.error?.code === 'invalidBatchCode' || undefined}><summary>{text('monthlyAdvanced')}</summary><fieldset className={styles.fieldset} disabled={!work.ready || busy || work.denied || pendingPreview}><Field label={text('batchFeeCode')}><input name="maintenanceFeeCode" list={feeCodesId} maxLength={64} value={work.draft.feeCode} onChange={event => work.setDraft(value => ({ ...value, feeCode: event.target.value }))} /></Field><datalist id={feeCodesId}>{[...new Set(rules.filter(rule => rule.trigger === 'MONTHLY').map(rule => rule.code))].map(code => <option key={code} value={code} />)}</datalist></fieldset></details>
    </form> : batch ? <>
      <div className={styles.batchMeta}><strong>{maintenanceMonthLabel(batch.month, locale)}</strong></div>
      <BatchProgress view={work.view} now={work.now} nextCheckAt={work.nextCheckAt} checking={work.loading} paused={paused} />
      <div className={styles.evidence}>
        <div className={styles.sectionHead}><h3>{text('batchPlan')}</h3><span className={styles.badge}>{text('batchEligibleCount', { count: totals.eligibleCards.toLocaleString(locale) })}</span></div>
        <BatchMoney totals={totals} /><p className={styles.hint}>{text('batchPlanHelp')}</p>
        {batch.status === 'READY' ? <p className={styles.hint}>{text('batchExpires')}: {feeDate(batch.expiresAt, locale)}</p> : null}
      </div>
      {['SUBMITTED', 'QUEUED'].includes(batch.status) ? <div className={styles.evidence}>
        <h3>{text('batchOutcomes')}</h3><BatchMoney totals={totals} outcomes />
        <dl className={styles.batchCounts}>{[['batchQueuedCards', 'queuedCards'], ['batchPendingCards', 'pendingCards'], ['batchReviewCards', 'reviewCards'], ['batchCompletedCards', 'completedCards'], ['batchFailedCards', 'failedCards']].map(([label, name]) => <div key={name}><dt>{text(label)}</dt><dd>{totals[name].toLocaleString(locale)}</dd></div>)}</dl><p className={styles.hint}>{text('batchQueuedHelp')}</p>
      </div> : null}
      {blockers.length ? <div className={styles.batchBlockers}><strong>{text('batchCannotSubmit')}</strong><ul>{blockers.map(reason => <li key={reason} title={reason}>{maintenanceReason(reason, text)}</li>)}</ul></div> : null}
      <details className={styles.advanced}><summary>{text('batchExclusions', { count: totals.excludedCards.toLocaleString(locale) })}</summary>{Object.entries(work.view.exclusions).length ? <ul className={styles.exclusionList}>{Object.entries(work.view.exclusions).map(([reason, count]) => <li key={reason} title={reason}><span>{maintenanceReason(reason, text)}</span><strong>{count.toLocaleString(locale)}</strong></li>)}</ul> : <p className={styles.hint}>{text('batchNoExclusions')}</p>}</details>
      <div className={styles.sectionHead}><h3>{text('batchCardReview')}</h3><Field label={text('pageSize')}><select name="maintenanceLimit" value={work.limit} disabled={busy} onChange={event => { work.setLimit(Number(event.target.value));work.setOffset(0); }}>{[25, 50, 100, 200].map(size => <option key={size} value={size}>{size}</option>)}</select></Field></div>
      <Notice error>{work.cardsError ? feeFailure(work.cardsError, text) : null}</Notice><Notice error>{chargeError ? feeFailure(chargeError, text) : null}</Notice>
      {work.rows ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['card', 'batchAccount', 'batchRowState', 'batchPlannedTotal', 'batchPlannedCost', 'batchPlannedFee', 'reference'].map(label => <th key={label}>{text(label)}</th>)}<th>{text('details')}</th></tr></thead><tbody>
        {work.rows.map(row => <tr key={row.cardId}><td><Link className={styles.link} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(row.cardId)}`}>#{row.cardId} ↗</Link><small className={styles.sub}>{row.sourceId || row.cardReference || '—'}</small></td><td>{row.accountId ? `#${row.accountId}` : '—'}</td><td><span className={styles.badge} data-tone={row.state === 'REVIEW' ? 'warning' : 'neutral'}>{text(`batchItem${row.state}`)}</span>{row.eligible && row.coverageGroup && row.coverageGroup !== 'ACTIVE' ? <small className={styles.sub}>{text('batchRecoveryOnly')}</small> : null}{row.exclusionCode ? <small title={row.exclusionCode} className={styles.sub}>{maintenanceReason(row.exclusionCode, text)}</small> : null}</td>
          {[row.amountMinor, row.providerCostMinor, row.revenueMinor].map((amount, index) => <td key={index} className={styles.money}>{row.eligible ? formatFeeAmount(amount, locale, true) : '—'}</td>)}
          <td>{row.chargeReference || row.existingChargeReference ? <button type="button" className={styles.referenceButton} disabled={chargeBusy} onClick={() => openCharge(row.chargeReference || row.existingChargeReference)}>{row.chargeReference || row.existingChargeReference} ↗</button> : '—'}</td><td><button type="button" className="btn-neutral btn-sm" onClick={() => setSelected(row)}>{text('details')}</button></td></tr>)}
        {!work.rows.length ? <tr><td colSpan={8}>{text('batchNoCards')}</td></tr> : null}
      </tbody></table></div> : <p role="status">{text(work.loading ? 'loading' : 'batchCardsUnavailable')}</p>}
      <div className={styles.sectionHead}><p className={styles.hint}>{text('batchPageNote', { from: totals.cardsConsidered ? work.offset + 1 : 0, to: Math.min(work.offset + work.limit, totals.cardsConsidered), count: totals.cardsConsidered.toLocaleString(locale) })}</p><div className={styles.actions}><button type="button" className="btn-neutral btn-sm" disabled={busy || !work.offset} onClick={() => work.setOffset(value => Math.max(0, value - work.limit))}>{text('previous')}</button><button type="button" className="btn-neutral btn-sm" disabled={busy || work.offset + work.limit >= totals.cardsConsidered} onClick={() => work.setOffset(value => value + work.limit)}>{text('next')}</button></div></div>
      {batch.status === 'READY' ? <div className={styles.actions}><button type="button" className="btn-primary" disabled={!allowed} onClick={() => { setApproval(true);setConfirmed(''); }}>{text('batchReviewTitle')}</button><span className={styles.hint}>{text('batchFinalSettings')}</span></div> : null}
    </> : null}
    {batch ? <details className={styles.advanced}><summary>{text('batchDetails')}</summary><dl className={styles.detailGrid}>{[['batchId', batch.id], ['code', batch.feeCode], ['destination', batch.revenueAccountId || text('notSet')], ['created', feeDate(batch.createdAt, locale)], ['batchExpires', feeDate(batch.expiresAt, locale)]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{value}</dd></div>)}</dl></details> : null}
    {savedBatch && coverage}
    <details className={styles.advanced}><summary>{text('batchOpenSaved')}</summary><form className={styles.actions} onSubmit={event => { event.preventDefault();work.open(openId.trim()); }}><Field label={text('batchId')}><input name="maintenanceBatchId" value={openId} onChange={event => setOpenId(event.target.value)} autoComplete="off" /></Field><button type="submit" className="btn-neutral" disabled={!work.ready || busy || pendingPreview || pendingSubmission || work.denied}>{text('batchOpen')}</button></form></details>
    {approval && work.view ? <BatchApproval view={work.view} confirmed={confirmed === key && allowed} onConfirm={value => setConfirmed(value ? key : '')} allowed={allowed} busy={Boolean(work.operation)} onSubmit={() => { if (allowed && confirmed === key) { setApproval(false);setConfirmed('');work.submit(work.view.batch.version); } }} onClose={() => { if (!work.operation) setApproval(false); }} /> : null}
    {selected ? <BatchCardDetails row={work.rows?.find(row => row.cardId === selected.cardId) || selected} onClose={() => setSelected(null)} onCharge={openCharge} /> : null}
    {charge ? <ChargeDetails key={charge.reference} charge={charge} rules={rules} settings={settings} onClose={() => { if (!chargeBusy) setCharge(null); }} onRefresh={refreshCharge} /> : null}
  </section>;
}
