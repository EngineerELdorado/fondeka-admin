'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { anchorFeeAccess, formatFeeAmount } from '@/lib/anchor-fee-collection';
import { canInspectCardFunding, checkedFundingLookup, fundingComplete, fundingMinorAmount, fundingPending, fundingProviderId, fundingReconcileRequest, fundingTransactionId } from '@/lib/card-funding';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { Field, Notice, feeDate, useFeeText } from '../anchor-fees/Common';
import styles from '../anchor-fees/anchor-fees.module.css';

export default function CardFundingCheck(props) {
  const { adminProfile, enableRegulatorMode } = useAuth();
  if (!anchorFeeAccess(adminProfile) || enableRegulatorMode !== false || !canInspectCardFunding(props.transaction)) return null;
  return <FundingInquiry key={`${adminProfile.id}:${fundingTransactionId(props.transaction)}`} {...props} />;
}
export function FundingInquiry({ transaction, onTransaction, onInvestigated }) {
  const { text, locale } = useFeeText(), { refreshAdminProfile } = useAuth();
  const id = fundingTransactionId(transaction);
  const [providerId, setProviderId] = useState(''), [lookup, setLookup] = useState(null), [candidates, setCandidates] = useState([]);
  const [confirmed, setConfirmed] = useState(false), [reason, setReason] = useState(''), [operation, setOperation] = useState(null), [denied, setDenied] = useState(false);
  const [error, setError] = useState(null), [refreshError, setRefreshError] = useState(null);
  const alive = useRef(true), lock = useRef(false), callbacks = useRef({ onTransaction, onInvestigated });
  callbacks.current = { onTransaction, onInvestigated };
  useEffect(() => { alive.current = true;return () => { alive.current = false; }; }, []);
  const fail = code => Object.assign(new Error(code), { code });
  const showError = problem => problem?.code ? text(problem.code)
    : problem?.status === 404 ? text('fundingNotFound') : problem?.status === 502 ? text('fundingUnavailable')
      : problem?.status === 409 ? `${text('fundingConflict')} ${problem.message || ''}` : problem?.message || text('fundingUnknown');
  const handleError = problem => {
    setError(problem);
    if ([401, 403].includes(problem.status)) { setDenied(true);void refreshAdminProfile?.(); }
  };
  const refreshRecord = async result => {
    const resource = await api.transactions.get(id);
    if (fundingTransactionId(resource) !== id || resource.action !== 'FUND_CARD' || typeof resource.status !== 'string' || fundingComplete(result) && resource.status !== 'COMPLETED') throw fail('fundingRefreshFailed');
    if (alive.current) await callbacks.current.onTransaction?.(resource);
  };
  const updateOriginal = async result => {
    try { await refreshRecord(result);if (alive.current) setRefreshError(null); }
    catch (problem) { if (alive.current) setRefreshError(problem); }
  };
  const investigate = async () => { try { await callbacks.current.onInvestigated?.(); } catch { /* The parent timeline keeps its own refresh error. */ } };
  const selectProvider = value => { if (!lock.current) { setProviderId(value);setLookup(null);setConfirmed(false);setReason('');setError(null); } };
  const read = async event => {
    event?.preventDefault();if (lock.current || denied) return;
    const selected = providerId.trim();
    if (selected && !fundingProviderId(selected)) { setError(fail('fundingInvalidProviderId'));return; }
    lock.current = true;setOperation('lookup');setLookup(null);setError(null);setRefreshError(null);setConfirmed(false);setReason('');
    try {
      const result = checkedFundingLookup(await api.cardFunding.lookup(id, selected || undefined), transaction, selected);
      if (!alive.current) return;
      setLookup(result);setCandidates(result.webhookCandidates);if (result.providerCredit) setProviderId(result.providerCredit.providerId);
      if (fundingComplete(result)) await updateOriginal(result);
    } catch (problem) { if (alive.current) handleError(problem); }
    finally { lock.current = false;if (alive.current) { setOperation(null);await investigate(); } }
  };
  const reconcile = async event => {
    event?.preventDefault();if (lock.current || denied || error) return;
    let body;try { body = fundingReconcileRequest(lookup, transaction, confirmed, reason, providerId.trim()); }
    catch (problem) { setError(problem);return; }
    lock.current = true;setOperation('reconcile');setError(null);setRefreshError(null);setConfirmed(false);
    try {
      const result = checkedFundingLookup(await api.cardFunding.reconcile(id, body), transaction, body.providerTransactionId);
      if (!fundingComplete(result)) throw fail('fundingUnknown');
      if (!alive.current) return;
      setLookup(result);setCandidates(result.webhookCandidates);setReason('');await updateOriginal(result);
    } catch (problem) { if (alive.current) { setLookup(null);setConfirmed(false);setReason('');handleError(problem); } }
    finally { lock.current = false;if (alive.current) { setOperation(null);await investigate(); } }
  };
  const refresh = async () => {
    if (lock.current || denied) return;
    lock.current = true;setOperation('refresh');await updateOriginal(lookup);
    lock.current = false;if (alive.current) { setOperation(null);await investigate(); }
  };
  const credit = lookup?.providerCredit, completed = fundingComplete(lookup), busy = Boolean(operation);
  const mayReconcile = Boolean(lookup?.canReconcile && credit && fundingPending(transaction) && canInspectCardFunding(transaction) && !completed);
  const canSubmit = mayReconcile && !busy && !denied && !error && Boolean(reason.trim()) && reason.trim().length <= 500 && (!lookup.requiresAdminConfirmation || confirmed);
  return <section className={styles.inquiry} aria-busy={busy} aria-label={text('fundingTitle')}>
    <div className={styles.sectionHead}><div><h3>{text('fundingTitle')}</h3><p>{text('fundingHelp')}</p></div>{lookup ? <span className={styles.badge} data-tone={completed ? 'success' : lookup.requiresAdminConfirmation ? 'warning' : 'neutral'}>{text(`funding${lookup.outcome}`)}</span> : null}</div>
    <form className={styles.editor} onSubmit={read}>
      <Field label={text('fundingProviderId')} hint={text('fundingProviderIdHelp')}><input name="fundingProviderId" value={providerId} autoComplete="off" maxLength={128} disabled={busy || denied} onChange={event => selectProvider(event.target.value)} /></Field>
      <div className={styles.actions}><button type="submit" className="btn-neutral" disabled={busy || denied}>{text(operation === 'lookup' ? 'fundingLookingUp' : 'fundingLookup')}</button><button type="button" className="btn-neutral" disabled={busy || denied} onClick={refresh}>{text(operation === 'refresh' ? 'fundingRefreshing' : 'fundingRefresh')}</button></div>
    </form>
    <Notice error>{error ? showError(error) : null}</Notice><Notice error>{refreshError ? `${text('fundingRefreshFailed')} ${refreshError.message && !refreshError.code ? refreshError.message : ''}` : null}</Notice>
    {['lookup', 'reconcile'].includes(operation) ? <p role="status" className={styles.actions}><span className={styles.batchSpinner} aria-hidden="true" />{text(operation === 'lookup' ? 'fundingLookupProgress' : 'fundingReconciling')}</p> : null}
    {candidates.length ? <details className={styles.advanced} open={lookup?.outcome === 'PROVIDER_ID_REQUIRED' || undefined}><summary>{text('fundingCandidates', { count: candidates.length })}</summary><p className={styles.hint}>{text('fundingCandidateHelp')}</p><fieldset className={styles.fieldset} disabled={busy || denied}>
      {candidates.map(candidate => <label key={candidate.webhookId} className={styles.switchRow}><input type="radio" name="fundingCandidate" value={candidate.providerTransactionId} checked={providerId === candidate.providerTransactionId} disabled={!fundingProviderId(candidate.providerTransactionId)} onChange={() => selectProvider(candidate.providerTransactionId)} /><span><strong className={styles.code}>{candidate.providerTransactionId}</strong><small>{text('fundingWebhook')} #{candidate.webhookId} · {candidate.status} · {feeDate(candidate.receivedAt, locale)}</small></span></label>)}
    </fieldset></details> : null}
    {lookup ? <>
      <p className={styles.hint} role="status">{text(`fundingHelp${lookup.outcome}`)}</p>
      <dl className={styles.detailGrid}>
        {[[text('fundingOriginalReference'), lookup.internalReference], [text('fundingLocalStatus'), lookup.localStatus], [text('fundingCard'), <Link key="card" className={styles.link} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(lookup.cardId)}`}>#{lookup.cardId} ↗</Link>], [text('fundingExpected'), formatFeeAmount(lookup.expectedAmount, locale)], [text('fundingSubmitted'), feeDate(lookup.submittedAt, locale)], ...(credit ? [[text('fundingProviderId'), credit.providerId], [text('fundingNativeCard'), credit.nativeCardId], [text('fundingCredit'), fundingMinorAmount(credit.amountMinor, locale)], [text('fundingBalanceBefore'), fundingMinorAmount(credit.balanceBefore, locale)], [text('fundingBalanceAfter'), fundingMinorAmount(credit.balanceAfter, locale)], [text('fundingCreditedAt'), feeDate(credit.createdAt, locale)], [text('fundingReference'), text(credit.referenceMatches ? 'fundingReferenceMatches' : 'fundingReferenceAbsent')]] : [])].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {mayReconcile ? <form className={styles.editor} onSubmit={reconcile}>
        {lookup.requiresAdminConfirmation ? <label className={styles.switchRow}><input name="fundingConfirm" type="checkbox" checked={confirmed} disabled={busy || denied} onChange={event => { setConfirmed(event.target.checked);setError(null); }} /><span><strong>{text('fundingConfirm')}</strong><small>{text('fundingConfirmHelp')}</small></span></label> : null}
        <Field label={text('fundingReason')} hint={text('fundingReasonHelp')}><textarea name="fundingReason" maxLength={500} required rows={3} value={reason} disabled={busy || denied} onChange={event => { setReason(event.target.value);setError(null); }} /></Field>
        <button type="submit" className="btn-primary" disabled={!canSubmit}>{text('fundingReconcile')}</button>
      </form> : null}
      {completed ? <Link className={styles.link} href="/dashboard/cards/card-activities">{text('fundingActivity')} ↗</Link> : null}
    </> : null}
  </section>;
}
