'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { ContentModal } from '@/components/ContentModal';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { formatFeeAmount } from '@/lib/anchor-fee-collection';
import { checkedProviderFeeImport, checkedProviderFeeSync, providerFeeImportFresh, recoveryDateBasis } from '@/lib/anchor-purchase-recovery';
import { Field, Notice, TransactionLink, feeDate, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export function ProviderFeeImport({ visible, disabled, onReady }) {
  const { text, locale } = useFeeText(), [status, setStatus] = useState(null), [result, setResult] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false), [denied, setDenied] = useState(false), [now, setNow] = useState(Date.now);
  const alive = useRef(true), lock = useRef(false), polls = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const read = useCallback(async () => {
    const saved = checkedProviderFeeSync(await api.anchorPurchaseRecovery.providerFeeSyncStatus());
    if (alive.current) { setStatus(saved); setNow(Date.now()); }
    return saved;
  }, []);
  const run = useCallback(async (importEvidence = false) => {
    if (lock.current || denied) return;
    lock.current = true; setBusy(true); setError(null);
    try {
      if (importEvidence) {
        const response = checkedProviderFeeImport(await api.anchorPurchaseRecovery.syncProviderFees());
        if (alive.current) { setResult(response); polls.current = 0; }
      }
      await read();
    } catch (problem) {
      if (alive.current) { setError(problem); if ([401, 403].includes(problem.status)) setDenied(true); }
      // Establish the saved scan status after a lost POST response. Never repeat POST here.
      if (importEvidence && ![401, 403].includes(problem.status)) {
        try { await read(); } catch { /* The visible error keeps the outcome unconfirmed. */ }
      }
    } finally { lock.current = false; if (alive.current) setBusy(false); }
  }, [denied, read]);
  useEffect(() => { if (visible && !denied) run(); }, [visible, denied, run]);
  useEffect(() => {
    if (!visible || denied) return;
    const timer = setInterval(() => { setNow(Date.now()); if (!error && polls.current < 12 && (typeof document === 'undefined' || !document.hidden)) { polls.current++; run(); } }, 10000);
    return () => clearInterval(timer);
  }, [visible, denied, error, run]);
  const fresh = !error && !denied && providerFeeImportFresh(status, now);
  useEffect(() => { onReady?.(fresh); }, [fresh, onReady]);
  return <div className={styles.paymentSync}>
    <div className={styles.sectionHead}><h3>{text('providerFeeImport')}</h3><span className={styles.badge} data-tone={fresh ? 'success' : 'warning'}>{text(fresh ? 'providerFeeImportFresh' : 'providerFeeImportNeeded')}</span></div>
    <p className={styles.hint}>{text('providerFeeImportHelp')}</p>
    <Notice error>{error ? feeFailure(error, text) : null}</Notice>
    {status ? <dl className={styles.detailGrid}>{[['providerFeeWallet', status.provider_account_id], ['providerFeeLastRun', feeDate(status.last_run_at, locale)], ['providerFeeCompletedScan', feeDate(status.completed_scan_at, locale)], ['providerFeeNextPage', status.next_page], ['providerFeeLease', feeDate(status.lease_until, locale)], ['providerFeeImportError', status.last_error]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{value ?? '—'}</dd></div>)}</dl> : null}
    {result ? <Notice>{text(!result.acquired ? 'providerFeeImportLeased' : result.complete ? 'providerFeeImportComplete' : 'providerFeeImportPartial', { scanned: result.scanned, imported: result.imported, failed: result.failed, page: result.nextPage })}{result.error ? <code className={styles.sub}>{result.error}</code> : null}</Notice> : null}
    <div className={styles.actions}><button type="button" className="btn-neutral" disabled={disabled || busy || denied} onClick={() => { if (!disabled) run(true); }}>{text(busy ? 'loading' : 'providerFeeImportRun')}</button><button type="button" className="btn-neutral btn-sm" disabled={busy || denied} onClick={() => { polls.current = 0; run(); }}>{text('providerFeeImportRefresh')}</button></div>
    <p className={styles.hint}>{text('providerFeeImportNoCharge')}</p>
  </div>;
}

export function ProviderFeeScopeSummary({ scope }) {
  const { text, locale } = useFeeText();
  if (!scope) return null;
  return <div className={styles.evidence}>
    <h3>{text('providerFeeScope')}</h3>
    <dl className={styles.batchCounts}>{[['providerFeeDebitCount', scope.debits], ['providerFeeBilledAmount', formatFeeAmount(scope.billedAmountMinor, locale, true)], ['providerFeeUnmatchedCount', scope.unmatchedDebits], ['providerFeeUnmatchedAmount', formatFeeAmount(scope.unmatchedAmountMinor, locale, true)]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{value}</dd></div>)}</dl>
    <p className={styles.hint}>{text('providerFeeFrozenHelp')}</p>
    {scope.unmatchedDebits > 0 ? <Notice>{text('providerFeeUnmatchedHelp')}</Notice> : null}
    <small className={styles.sub}>{text('providerFeeCompletedScan')}: {feeDate(scope.completedImportAt, locale)}</small>
    {scope.importError ? <Notice error>{text('providerFeeImportError')}: <code>{scope.importError}</code></Notice> : null}
  </div>;
}

export function ProviderFeeProof({ proof }) {
  const { text, locale } = useFeeText();
  if (!proof) return null;
  const dollars = value => String(value).startsWith('-') ? `−${formatFeeAmount(String(value).slice(1), locale, true)}` : formatFeeAmount(value, locale, true);
  return <div className={styles.evidence}><h3>{text('providerFeeProof')}</h3><dl className={styles.detailGrid}>{[['providerFeeId', proof.providerId], ['providerFeeWallet', proof.accountId], ['sourceCard', proof.nativeCardId], ['paymentsPayment', proof.paymentId], ['providerFeeBilledAt', feeDate(proof.createdAt, locale)], ['providerFeeBilledAmount', dollars(proof.amountMinor)], ['providerFeeBalanceBefore', dollars(proof.balanceBefore)], ['providerFeeBalanceAfter', dollars(proof.balanceAfter)]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{value ?? '—'}</dd></div>)}</dl></div>;
}

export function ProviderFeeSources({ work, reasonText }) {
  const { text, locale } = useFeeText(), [selected, setSelected] = useState(null), scope = work.view.providerFeeScope;
  const locked = work.loading || Boolean(work.operation) || work.denied;
  return <div className={styles.section}>
    <ProviderFeeScopeSummary scope={scope} />
    <Notice error>{work.sourcesError ? feeFailure(work.sourcesError, text) : null}</Notice>
    <details className={styles.advanced}><summary>{text('providerFeeSources', { count: scope.debits })}</summary>
      {work.sources?.length ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['providerFeeId', 'providerFeeBilledAt', 'providerFeeBilledAmount', 'recoveryItemState', 'details'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>{work.sources.map(row => <tr key={row.proof.providerId}>
        <td><span className={styles.code}>{row.proof.providerId}</span><small className={styles.sub}>{row.proof.paymentId || text('providerFeeUnmatched')}</small>{row.cardId ? <Link className={styles.link} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(row.cardId)}`}>{text('card')} #{row.cardId} ↗</Link> : null}<TransactionLink id={row.originalTransactionId} label={text('originalTransaction')} /></td>
        <td>{feeDate(row.proof.createdAt, locale)}</td><td className={styles.money}>{formatFeeAmount(row.proof.amountMinor, locale, true)}</td><td>{text(row.state === 'UNMATCHED' ? 'providerFeeUnmatched' : `recoveryItem_${row.state}`)}{row.reason ? <small className={styles.sub}>{reasonText(row.reason, text)}</small> : null}</td><td><button type="button" className="btn-neutral btn-sm" onClick={() => setSelected(row)}>{text('details')}</button></td>
      </tr>)}</tbody></table></div> : work.sources ? <p>{text('providerFeeNoSources')}</p> : null}
      <div className={styles.actions}><button type="button" className="btn-neutral btn-sm" disabled={locked || work.sourceOffset === 0} onClick={() => work.setSourceOffset(Math.max(0, work.sourceOffset - work.sourceLimit))}>{text('previous')}</button><span>{text('page', { page: work.sourceOffset / work.sourceLimit + 1 })}</span><button type="button" className="btn-neutral btn-sm" disabled={locked || !work.sources || work.sourceOffset + work.sourceLimit >= scope.debits} onClick={() => work.setSourceOffset(work.sourceOffset + work.sourceLimit)}>{text('next')}</button><select name="providerFeeSourceLimit" aria-label={text('pageSize')} value={work.sourceLimit} disabled={locked} onChange={event => { work.setSourceLimit(Number(event.target.value)); work.setSourceOffset(0); }}>{[25, 50, 100, 200].map(size => <option key={size} value={size}>{size}</option>)}</select></div>
      <p className={styles.hint}>{text('providerFeeSourcePageHelp', { count: scope.debits })}</p>
    </details>
    {selected ? <ContentModal title={text('providerFeeProof')} closeLabel={text('close')} closeActionLabel={text('close')} onClose={() => setSelected(null)}><ProviderFeeProof proof={selected.proof} />{selected.reason ? <Notice>{reasonText(selected.reason, text)}</Notice> : null}</ContentModal> : null}
  </div>;
}

export function LegacyFeeReview({ work, item }) {
  const { text, locale } = useFeeText(), [confirmed, setConfirmed] = useState(false), [reference, setReference] = useState('');
  const fingerprint = JSON.stringify([work.view.batch.id, work.view.batch.version, item.paymentId, item.cardId, item.accountId, item.sourceId, item.originTransactionId, item.amountMinor, item.providerCostMinor, item.providerFeeProof, item.config, item.price, item.reason]);
  useEffect(() => { setConfirmed(false); setReference(''); }, [fingerprint]);
  const mutable = work.ready && work.fresh && work.rows && !work.rowsError && !work.sourcesError && !work.loading && !work.operation && !work.denied && work.locator?.submissionVersion == null && !work.locator?.request;
  const eligible = recoveryDateBasis(work.view.batch.dateBasis) === 'PROVIDER_FEE_DATE' && work.view.batch.status === 'READY' && item.state === 'REVIEW' && item.reason === 'LEGACY_PRIOR_FEE_REVIEW_REQUIRED' && item.providerFeeProof;
  return <div className={styles.inquiry}>
    <Notice error>{work.error ? feeFailure(work.error, text) : work.rowsError ? feeFailure(work.rowsError, text) : work.sourcesError ? feeFailure(work.sourcesError, text) : null}</Notice>
    {item.legacyReviewedAt ? <dl className={styles.detailGrid}>{[['providerFeeLegacyAdmin', item.legacyReviewAdminId], ['providerFeeLegacyReference', item.legacyReviewReference], ['providerFeeLegacyAt', feeDate(item.legacyReviewedAt, locale)]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{value ?? '—'}</dd></div>)}</dl> : null}
    {eligible ? <form className={styles.fieldset} onSubmit={event => { event.preventDefault(); if (mutable && confirmed && reference.trim()) { setConfirmed(false); work.confirmNoPriorFee({ paymentId: item.paymentId, version: work.view.batch.version, evidenceReference: reference, confirmed }); } }}>
      <h3>{text('providerFeeLegacyReview')}</h3><p className={styles.hint}>{text('providerFeeLegacyHelp')}</p>
      <Field label={text('providerFeeLegacyReference')}><input name="legacyFeeEvidenceReference" value={reference} maxLength={500} required disabled={!mutable} onChange={event => setReference(event.target.value)} /></Field>
      <label className={styles.switchRow}><input name="confirmNoPriorCustomerFee" type="checkbox" checked={confirmed} disabled={!mutable} onChange={event => setConfirmed(event.target.checked)} /><span>{text('providerFeeLegacyConsent')}</span></label>
      <div className={styles.actions}><button type="submit" className="btn-neutral" disabled={!mutable || !confirmed || !reference.trim()}>{text('providerFeeLegacySave')}</button><button type="button" className="btn-neutral btn-sm" disabled={work.loading || Boolean(work.operation) || work.denied} onClick={work.refresh}>{text('recoveryRefreshPlan')}</button></div><p className={styles.hint}>{text('providerFeeLegacyNoApproval')}</p>
    </form> : null}
  </div>;
}
