'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { anchorFeeAccess } from '@/lib/anchor-fee-collection';
import { checkedWithdrawalDispatch, evidenceLocalId, evidenceText, withdrawalEventEligible, withdrawalResumeBody } from '@/lib/anchor-fee-evidence';
import { Field, Notice, feeDate, feeFailure, useFeeText } from '../anchor-fees/Common';
import styles from '../anchor-fees/anchor-fees.module.css';

export default function WithdrawalDispatchCheck(props) {
  const { adminProfile, enableRegulatorMode } = useAuth(), id = props.transaction?.transactionId ?? props.transaction?.id;
  if (!anchorFeeAccess(adminProfile) || enableRegulatorMode !== false || props.transaction?.action !== 'WITHDRAW_FROM_CARD' || !evidenceLocalId(id)) return null;
  return <WithdrawalDispatchInquiry key={`${adminProfile.id}:${id}`} adminId={adminProfile.id} {...props} />;
}
export function WithdrawalDispatchInquiry({ adminId, transaction, onChanged }) {
  const { text, locale } = useFeeText(), id = transaction.transactionId ?? transaction.id, storage = `anchor-withdrawal-resume:${adminId}:${id}`;
  const [view, setView] = useState(null), [eventId, setEventId] = useState(''), [confirmed, setConfirmed] = useState(false), [reference, setReference] = useState(''), [reason, setReason] = useState('');
  const [operation, setOperation] = useState(null), [error, setError] = useState(null), [result, setResult] = useState(null), [intent, setIntent] = useState(null), [denied, setDenied] = useState(false), [rejected, setRejected] = useState(false), [fresh, setFresh] = useState(false);
  const alive = useRef(true), lock = useRef(false), saved = useRef(null), forbidden = useRef(false);
  const persist = body => { if (body) sessionStorage.setItem(storage, JSON.stringify(body)); else sessionStorage.removeItem(storage); saved.current = body; setIntent(body); };
  const reject = problem => { setError(problem); if ([401, 403].includes(problem.status)) { forbidden.current = true; setDenied(true); setView(null); } };
  useEffect(() => {
    alive.current = true;
    try { const raw = sessionStorage.getItem(storage), body = raw ? JSON.parse(raw) : null;
      if (body && (!evidenceLocalId(body.eventId) || !Number.isSafeInteger(body.transactionVersion) || body.transactionVersion < 0 || body.confirmedNoProviderSubmission !== true || typeof body.providerReviewReference !== 'string' || typeof body.reason !== 'string')) throw new Error();
      if (body) { evidenceText(body.providerReviewReference, 200); evidenceText(body.reason); if (Object.keys(body).sort().join() !== 'confirmedNoProviderSubmission,eventId,providerReviewReference,reason,transactionVersion') throw new Error(); }
      if (body) { saved.current = body; setIntent(body); }
    } catch { setError({ code: 'evidenceStorage' }); setDenied(true); forbidden.current = true; }
    return () => { alive.current = false; };
  }, [storage]);
  const read = async () => {
    const response = checkedWithdrawalDispatch(await api.anchorWithdrawalDispatch.get(id), id);
    if (alive.current) { setView(response); setFresh(true); setConfirmed(false); }
    return response;
  };
  const load = async () => {
    if (lock.current || forbidden.current) return;
    lock.current = true; setOperation('read'); setFresh(false); setError(null);
    try { await read(); } catch (problem) { if (alive.current) reject(problem); }
    finally { lock.current = false; if (alive.current) setOperation(null); }
  };
  const resume = async event => {
    event.preventDefault(); if (lock.current || forbidden.current || !fresh || rejected || result) return;
    let body;
    try { body = saved.current || withdrawalResumeBody(view, eventId, confirmed, reference, reason); persist(body); }
    catch (problem) { setError(problem.code ? problem : { code: 'evidenceStorage' }); return; }
    lock.current = true; setOperation('resume'); setError(null); setFresh(false); setConfirmed(false);
    let caught;
    try {
      const response = await api.anchorWithdrawalDispatch.resume(id, body);
      if (!response || String(response.transactionId) !== String(id) || String(response.eventId) !== String(body.eventId) || !['QUEUED', 'ALREADY_RESUMED'].includes(response.status)) throw Object.assign(new Error(), { code: 'evidenceUnconfirmed' });
      if (alive.current) { setResult(response.status); persist(null); }
    } catch (problem) { caught = problem; if (alive.current) { reject(problem); if ([400, 409, 422].includes(problem.status)) setRejected(true); } }
    finally {
      if (alive.current && !forbidden.current) {
        try { await read(); await onChanged?.(); } catch (problem) { reject(problem); }
        if (caught) setError(caught);
      }
      lock.current = false; if (alive.current) setOperation(null);
    }
  };
  const busy = Boolean(operation) || denied, selected = view?.events.find(row => String(row.id) === String(eventId)), allowed = fresh && withdrawalEventEligible(view, selected);
  return <section className={`card ${styles.section}`}>
    <div className={styles.sectionHead}><h3>{text('withdrawalTitle')}</h3><button className="btn-neutral" disabled={busy} onClick={load}>{text('withdrawalInspect')}</button></div><p>{text('withdrawalHelp')}</p>
    <Notice error>{error ? feeFailure(error, text) : null}</Notice>{intent ? <Notice>{text('withdrawalUnknown')}<pre className={styles.snapshot}>{JSON.stringify(intent, null, 2)}</pre></Notice> : null}
    {view ? <><dl className={styles.detailGrid}>{[['reference', view.internal_reference], ['status', view.status], ['recoveryVersion', view.version], ['withdrawalEvidence', text(view.hasSubmissionEvidence ? 'withdrawalEvidenceYes' : 'withdrawalEvidenceNo')]].map(([label, value]) => <div key={label}><dt>{text(label)}</dt><dd>{value}</dd></div>)}</dl>
      <Notice>{text('withdrawalExternalReview')}</Notice>
      <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['evidenceSelect', 'withdrawalEvent', 'status', 'withdrawalStage', 'withdrawalFailure'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>{view.events.map(row => <tr key={row.id}><td><input name="withdrawalEvent" aria-label={`${text('withdrawalEvent')} #${row.id}`} type="radio" value={row.id} checked={String(row.id) === String(eventId)} disabled={busy || Boolean(intent) || !withdrawalEventEligible(view, row)} onChange={() => { setEventId(String(row.id)); setConfirmed(false); }} /></td><td>#{row.id}<small className={styles.sub}>{text('recoveryVersion')}: {row.version}</small></td><td>{row.status}<small className={styles.sub}>{feeDate(row.locked_at, locale)}</small></td><td>{row.dispatch_state}<small className={styles.sub}>{feeDate(row.handler_started_at, locale)}</small>{!row.stage_tracked ? <small className={styles.paymentReview}>{text('withdrawalUnknownStage')}</small> : null}</td><td>{row.failure_code || '—'}<small className={styles.sub}>{row.last_error}</small></td></tr>)}</tbody></table></div>
      {view.hasSubmissionEvidence && !intent ? <Notice error>{text('withdrawalReconcileInstead')}</Notice> : null}
      {!result ? <form className={styles.fieldset} onSubmit={resume}>
        {!intent ? <><Field label={text('withdrawalReviewReference')}><input name="withdrawalReviewReference" maxLength={200} required disabled={busy || !allowed} value={reference} onChange={event => setReference(event.target.value)} /></Field><Field label={text('riskReason')}><textarea name="withdrawalReason" maxLength={500} required disabled={busy || !allowed} value={reason} onChange={event => setReason(event.target.value)} /></Field><label className={styles.switchRow}><input name="withdrawalConfirm" type="checkbox" checked={confirmed} disabled={busy || !allowed} onChange={event => setConfirmed(event.target.checked)} /><span>{text('withdrawalConsent')}</span></label></> : null}
        <button className="btn-primary" disabled={busy || !fresh || rejected || !intent && (!allowed || !confirmed || !reference.trim() || !reason.trim())}>{text(intent ? 'withdrawalRetrySaved' : 'withdrawalResume')}</button>
        {!allowed && !intent ? <p>{text('withdrawalUnavailable')}</p> : null}
      </form> : <Notice>{text('withdrawalQueued')}</Notice>}
      {rejected && intent ? <button className="btn-neutral" disabled={busy || !fresh} onClick={() => { persist(null); setRejected(false); setConfirmed(false); setEventId(''); }}>{text('withdrawalReviewAgain')}</button> : null}
    </> : null}
  </section>;
}
