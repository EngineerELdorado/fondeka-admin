'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { anchorFeeAccess, formatFeeAmount, uncertainFeeSave } from '@/lib/anchor-fee-collection';
import { anchorDeclineReason, anchorPaymentId, checkedAnchorPayments, checkedAnchorPaymentScan, checkedAnchorPaymentSync, paymentReviewText, validAnchorPaymentId } from '@/lib/anchor-payments';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { ContentModal } from '@/components/ContentModal';
import { Field, Notice, TransactionLink, feeDate, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export default function Payments(props) {
  const { adminProfile } = useAuth();
  return anchorFeeAccess(adminProfile) ? <PaymentMonitor {...props} /> : null;
}

export function PaymentMonitor({ visible = true, onChargesChanged, onViewCharges }) {
  const { text, locale } = useFeeText();
  const [rows, setRows] = useState(null), [sync, setSync] = useState(null);
  const [limit, setLimit] = useState(50), [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false), [listError, setListError] = useState(null), [syncError, setSyncError] = useState(null), [refreshRequired, setRefreshRequired] = useState(true);
  const [inspection, setInspection] = useState(null), [paymentId, setPaymentId] = useState(''), [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false), [attempted, setAttempted] = useState(false), [result, setResult] = useState(null), [actionError, setActionError] = useState(null), [unknown, setUnknown] = useState(false);
  const alive = useRef(true), sequence = useRef(0), lock = useRef(false);
  const invalidate = useCallback(() => { sequence.current++; }, []);
  useEffect(() => { alive.current = true; return () => { alive.current = false; invalidate(); }; }, [invalidate]);
  const load = useCallback(async () => {
    const requestId = ++sequence.current;
    setLoading(true); setListError(null); setSyncError(null);
    const results = await Promise.allSettled([
      api.anchorPayments.list({ limit, offset }).then(checkedAnchorPayments),
      api.anchorPayments.syncStatus().then(checkedAnchorPaymentSync)
    ]);
    if (!alive.current || requestId !== sequence.current) return false;
    const [page, status] = results;
    if (page.status === 'fulfilled') setRows(page.value); else { setRows(null); setListError(page.reason); }
    if (status.status === 'fulfilled') setSync(status.value); else { setSync(null); setSyncError(status.reason); }
    const ready = results.every(item => item.status === 'fulfilled');
    setRefreshRequired(!ready); setLoading(false);
    return ready;
  }, [limit, offset]);
  useEffect(() => {
    if (visible) load();
    return invalidate;
  }, [visible, load, invalidate]);
  const ready = !loading && !busy && !refreshRequired;
  const open = (kind, row = null, id = '') => {
    if ((!ready && !row) || busy || lock.current) return;
    setInspection({ kind, row }); setPaymentId(row?.payment_id || id); setConfirmed(false); setAttempted(false); setActionError(null); setUnknown(false); setResult(null);
  };
  const close = () => { if (!lock.current) setInspection(null); };
  const run = async event => {
    event.preventDefault();
    if (!ready || !inspection || !confirmed || attempted || lock.current) return;
    let id;
    try { if (inspection.kind === 'payment') id = anchorPaymentId(paymentId); }
    catch (failure) { setActionError(failure); return; }
    lock.current = true; setBusy(true); setAttempted(true); setRefreshRequired(true); setActionError(null); setResult(null);
    try {
      let response;
      if (inspection.kind === 'scan') response = checkedAnchorPaymentScan(await api.anchorPayments.scan());
      else { await api.anchorPayments.reconcile(id); response = { payment: true }; }
      if (alive.current) setResult(response);
    } catch (failure) {
      if (alive.current) { setActionError(failure); setUnknown(uncertainFeeSave(failure)); }
    } finally {
      if (alive.current) {
        onChargesChanged?.();
        await load();
      }
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const row = rows?.find(item => item.payment_id === inspection?.row?.payment_id) || inspection?.row;
  const failureText = failure => failure?.status === 404 ? text('paymentsUnavailable') : feeFailure(failure, text);
  return <section id="card-payments" className={`card ${styles.section}`} aria-busy={loading || busy}>
    <div className={styles.sectionHead}><div><h2>{text('taskPayments')}</h2><p>{text('paymentsHelp')}</p></div><div className={styles.actions}>
      {onViewCharges ? <button className="btn-neutral btn-sm" disabled={busy} onClick={onViewCharges}>{text('paymentsViewCharges')}</button> : null}
      <button className="btn-neutral" disabled={loading || busy} onClick={load}>{text('refresh')}</button>
    </div></div>
    <Notice error>{listError ? failureText(listError) : null}</Notice>
    <div className={styles.paymentSync}>
      <div className={styles.sectionHead}><div><h3>{text('paymentsRecovery')}</h3><p>{text('paymentsRecoveryHelp')}</p></div><div className={styles.actions}>
        <button className="btn-neutral btn-sm" disabled={!ready} onClick={() => open('payment')}>{text('paymentsFind')}</button>
        <button className="btn-neutral btn-sm" disabled={!ready} onClick={() => open('scan')}>{text('paymentsScan')}</button>
      </div></div>
      <Notice error>{syncError ? failureText(syncError) : null}</Notice>
      {sync ? <>
        <dl className={styles.detailGrid}>
          <div><dt>{text('paymentsLastScan')}</dt><dd>{sync.last_run_at ? feeDate(sync.last_run_at, locale) : text('paymentsNotScanned')}</dd></div>
          <div><dt>{text('paymentsNextPage')}</dt><dd>{sync.next_page}</dd></div>
        </dl>
        {sync.last_error ? <Notice error>{text('paymentsScanError')} <code>{sync.last_error}</code></Notice> : null}
        <details className={styles.advanced}><summary>{text('paymentsScanDetails', { count: sync.failures.length })}</summary>
          <p className={styles.hint}>{text('paymentsLease')}: {sync.lease_until ? feeDate(sync.lease_until, locale) : text('paymentsNoLease')}</p>
          <p className={styles.hint}>{text('paymentsRecoveryScope')}</p>
          {sync.failures.length ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['paymentsNativeId', 'diagnostic', 'paymentsAttempts', 'paymentsLastAttempt'].map(key => <th key={key}>{text(key)}</th>)}<th>{text('paymentsCheck')}</th></tr></thead><tbody>
            {sync.failures.map(failure => <tr key={failure.payment_id}><td className={styles.code}>{failure.payment_id}</td><td>{failure.error_code}</td><td>{failure.attempts}</td><td>{feeDate(failure.last_attempt_at, locale)}</td><td><button className="btn-neutral btn-sm" disabled={!ready || !validAnchorPaymentId(failure.payment_id)} onClick={() => open('payment', null, failure.payment_id)}>{text('paymentsCheck')}</button></td></tr>)}
          </tbody></table></div> : <p className={styles.hint}>{text('paymentsNoFailures')}</p>}
        </details>
      </> : loading ? <p role="status">{text('loading')}</p> : null}
    </div>
    <details className={styles.advanced}><summary>{text('filters')}</summary><div className={styles.monthPicker}><Field label={text('pageSize')}><select name="paymentLimit" value={limit} disabled={loading || busy} onChange={event => { setLimit(Number(event.target.value)); setOffset(0); setRows(null); setRefreshRequired(true); }}>{[25, 50, 100, 200].map(size => <option key={size} value={size}>{size}</option>)}</select></Field></div></details>
    {loading && !rows ? <p role="status">{text('loading')}</p> : rows?.length ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['paymentsPayment', 'paymentsCardAccount', 'paymentsAuthorized', 'paymentsSettled', 'paymentsProviderState', 'paymentsFeeCheck', 'details'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>
      {rows.map(payment => <tr key={payment.payment_id}>
        <td><button className={styles.referenceButton} disabled={loading || busy} onClick={() => open('payment', payment)}>{payment.payment_id}</button><small className={styles.sub}>{feeDate(payment.provider_created_at, locale)}</small>{payment.activity_transaction_id ? <TransactionLink id={payment.activity_transaction_id} label={text('originalTransaction')} /> : null}</td>
        <td><Link className={styles.link} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(payment.card_id)}`}>{text('card')} #{payment.card_id} ↗</Link><small className={styles.sub}><Link className={styles.link} href={`/dashboard/accounts/accounts/${encodeURIComponent(payment.account_id)}`}>{text('batchAccount')} #{payment.account_id} ↗</Link></small></td>
        <td className={styles.money}>{formatFeeAmount(payment.authorized_minor, locale, true)}</td><td className={styles.money}>{formatFeeAmount(payment.settled_minor, locale, true)}</td>
        <td><span className={styles.badge} data-tone={['DECLINED', 'FAILED'].includes(payment.provider_status) ? 'warning' : 'neutral'}>{payment.provider_status}</span>{anchorDeclineReason(payment) ? <small className={styles.paymentReview}>{text('paymentsDeclineReason')}: {anchorDeclineReason(payment)}</small> : null}<small className={styles.sub}>{text(payment.financially_posted ? 'paymentsPosted' : 'paymentsNotPosted')}</small></td>
        <td><span className={payment.fee_review_reason ? styles.paymentReview : styles.hint}>{paymentReviewText(payment.fee_review_reason, text)}</span><small className={styles.sub}>{text(`timing${payment.purchase_fee_timing}`)}</small></td>
        <td><button className="btn-neutral btn-sm" disabled={loading || busy} onClick={() => open('payment', payment)}>{text('details')}</button></td>
      </tr>)}
    </tbody></table></div> : rows ? <div className={styles.emptyState}><strong>{text('paymentsEmpty')}</strong><p>{text('paymentsEmptyHelp')}</p></div> : !loading ? <button className="btn-neutral" disabled={busy} onClick={load}>{text('retry')}</button> : null}
    <div className={styles.actions}><button className="btn-neutral btn-sm" disabled={loading || busy || offset === 0} onClick={() => { setOffset(Math.max(0, offset - limit)); setRows(null); setRefreshRequired(true); }}>{text('previous')}</button><span>{text('page', { page: offset / limit + 1 })}</span><button className="btn-neutral btn-sm" disabled={loading || busy || !rows || rows.length < limit} onClick={() => { setOffset(offset + limit); setRows(null); setRefreshRequired(true); }}>{text('next')}</button></div>
    <p className={styles.hint}>{text('paymentsPageNote')}</p><p className={styles.hint}>{text('paymentsSeparateStatus')}</p>
    <div><Link className={styles.link} href="/dashboard/transactions?action=CARD_SERVICE_FEE">{text('paymentsFeeEntries')} ↗</Link><p className={styles.hint}>{text('paymentsFeeFilterHelp')}</p></div>
    {visible && inspection ? <ContentModal title={text(inspection.kind === 'scan' ? 'paymentsScan' : 'paymentsDetails')} onClose={close} closeLabel={text('close')} closeActionLabel={text('close')}>
      <div className={styles.editor} aria-busy={busy}>
        <p className={styles.hint}>{text(inspection.kind === 'scan' ? 'paymentsScanHelp' : 'paymentsCheckHelp')}</p>
        {row ? <dl className={styles.detailGrid}>
          {[[text('paymentsNativeId'), row.payment_id], [text('paymentsNativeCard'), row.native_card_id], [text('paymentsProviderState'), row.provider_status], ...(anchorDeclineReason(row) ? [[text('paymentsDeclineReason'), anchorDeclineReason(row)]] : []), ...(row.merchant_name ? [[text('paymentsMerchant'), row.merchant_name]] : []), [text('purchaseFeeTiming'), text(`timing${row.purchase_fee_timing}`)], ...['authorized', 'settled', 'refunded', 'reversed'].map(key => [text(`payments${key[0].toUpperCase()}${key.slice(1)}`), formatFeeAmount(row[`${key}_minor`], locale, true)]), [text('paymentsProviderCreated'), feeDate(row.provider_created_at, locale)], [text('paymentsProviderUpdated'), feeDate(row.provider_updated_at, locale)], [text('paymentsPosting'), text(row.financially_posted ? 'paymentsPosted' : 'paymentsNotPosted')], [text('paymentsFeeCheck'), paymentReviewText(row.fee_review_reason, text)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          {row.fee_review_reason ? <div><dt>{text('diagnostic')}</dt><dd><code>{row.fee_review_reason}</code></dd></div> : null}
          <div><dt>{text('originalTransaction')}</dt><dd>{row.activity_transaction_id ? <TransactionLink id={row.activity_transaction_id} label={text('originalTransaction')} /> : text('missingOrigin')}</dd></div>
        </dl> : null}
        <Notice error>{actionError ? <>{failureText(actionError)}{unknown ? <p>{text('paymentsCheckUnknown')}</p> : null}</> : null}</Notice>
        {busy ? <div className={styles.actions} role="status"><span className={styles.batchSpinner} aria-hidden="true" />{text('paymentsChecking')}</div> : null}
        {result?.payment ? <Notice>{text('paymentsChecked')}</Notice> : result ? <div className={styles.paymentSync} role="status"><strong>{text(result.acquired ? 'paymentsScanResult' : 'paymentsScanLeased')}</strong>{result.acquired ? <><dl className={styles.batchCounts}>{[['paymentsScanned', result.scanned], ['paymentsRefreshed', result.refreshed], ['paymentsFailed', result.failed], ['paymentsNextPage', result.nextPage]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{value}</dd></div>)}</dl><p className={styles.hint}>{text('paymentsScanResultHelp')}</p></> : null}</div> : null}
        {!loading && !busy && refreshRequired ? <Notice error>{text('paymentsRefreshRequired')}</Notice> : null}
        {inspection.kind === 'scan' && sync?.last_error ? <Notice error>{text('paymentsScanError')} <code>{sync.last_error}</code></Notice> : null}
        <form className={styles.fieldset} onSubmit={run}>
          {inspection.kind === 'payment' ? <Field label={text('paymentsNativeId')} hint={text('paymentsNativeIdHelp')}><input name="nativePaymentId" value={paymentId} maxLength={128} readOnly={Boolean(inspection.row)} disabled={busy || attempted} onChange={event => { setPaymentId(event.target.value); setActionError(null); }} required /></Field> : null}
          <label className={styles.switchRow}><input name="confirmPaymentRecovery" type="checkbox" checked={confirmed} disabled={busy || attempted} onChange={event => setConfirmed(event.target.checked)} /><span>{text('paymentsConfirm')}</span></label>
          <div className={styles.actions}><button type="submit" className="btn-primary" disabled={!ready || !confirmed || attempted || inspection.kind === 'payment' && !validAnchorPaymentId(paymentId.trim())}>{text(inspection.kind === 'scan' ? 'paymentsRunScan' : 'paymentsCheck')}</button></div>
        </form>
      </div>
    </ContentModal> : null}
  </section>;
}
