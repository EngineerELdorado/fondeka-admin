'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { anchorFeeAccess, checkedManualFee, feeChargeSplit, formatFeeAmount, manualFeeBody, manualFeeRecoveryKey, manualFeeRevenue, readManualFeeIntent } from '@/lib/anchor-fee-collection';
import { Field, FeeStatus, Notice, TransactionLink, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';

const empty = () => ({ cardId: '', amount: '', providerCostAmount: '', reason: '', originTransactionId: '' });
export function ManualFeeLink({ cardId }) {
  const { adminProfile } = useAuth(), { text } = useFeeText();
  return anchorFeeAccess(adminProfile) && Number.isSafeInteger(Number(cardId)) && Number(cardId) > 0 ? <Link className="btn-neutral btn-sm" href={`/dashboard/cards/anchor-fees?cardId=${encodeURIComponent(cardId)}#manual-card-fee`}>{text('manualTitle')}</Link> : null;
}
export default function ManualCharge(props) {
  const { adminProfile } = useAuth();
  if (!anchorFeeAccess(adminProfile) || !Number.isSafeInteger(adminProfile.id) || adminProfile.id <= 0) return null;
  return <ManualChargeEditor key={adminProfile.id} {...props} actor={String(adminProfile.id)} />;
}

export function ManualChargeEditor({ actor, settings, onChargesChanged, embedded = false, onAttention }) {
  const { text, locale } = useFeeText();
  const [draft, setDraft] = useState(empty), [ready, setReady] = useState(false), [intent, setIntent] = useState(null), [review, setReview] = useState(null), [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(null), [result, setResult] = useState(null), [rejected, setRejected] = useState(false), [denied, setDenied] = useState(false);
  const alive = useRef(true), lock = useRef(false), pending = useRef(null), receipt = useRef(null);
  const storageKey = manualFeeRecoveryKey(actor);
  useEffect(() => {
    alive.current = true;
    try {
      const saved = readManualFeeIntent(sessionStorage.getItem(storageKey), actor);
      if (saved) { pending.current = saved; setIntent(saved); setDraft({ cardId: String(saved.cardId), ...saved.request, originTransactionId: saved.request.originTransactionId ?? '' }); }
      else { const cardId = new URLSearchParams(window.location.search).get('cardId'); if (/^[1-9]\d*$/.test(cardId || '') && Number.isSafeInteger(Number(cardId))) setDraft(value => ({ ...value, cardId })); }
      setReady(true);
    } catch (failure) { setError(failure.code ? failure : Object.assign(new Error(), { code: 'manualStorageError' })); }
    return () => { alive.current = false; };
  }, [actor, storageKey]);
  useEffect(() => { onAttention?.(Boolean(intent) || ['manualRecoveryError', 'manualStorageError'].includes(error?.code)); }, [intent, error?.code, onAttention]);
  const available = Boolean(settings?.enabled && settings?.revenueAccountId);
  const frozen = !ready || busy || Boolean(intent) || Boolean(result) || denied;
  const change = key => event => { if (!frozen) { setDraft(value => ({ ...value, [key]: event.target.value })); setReview(null); setConfirmed(false); } };
  const prepare = event => {
    event.preventDefault(); if (frozen || !available) return;
    try { setReview(manualFeeBody(draft)); setConfirmed(false); setError(null); } catch (failure) { setError(failure); }
  };
  const submit = async () => {
    if (lock.current || !ready || denied || result || !pending.current && (!review || !confirmed || !available)) return;
    lock.current = true; setBusy(true); setError(null); setRejected(false);
    try {
      let next = pending.current;
      if (!next) {
        next = { actor, cardId: review.cardId, request: { ...review.request, requestId: crypto.randomUUID() } };
        sessionStorage.setItem(storageKey, JSON.stringify(next)); pending.current = next; setIntent(next);
      }
      const saved = checkedManualFee(await api.anchorCharges.createManual(next.cardId, next.request), next);
      if (!alive.current) return;
      // Retain the saved intent if browser recovery storage cannot be cleared.
      sessionStorage.removeItem(storageKey); receipt.current = next; pending.current = null; setIntent(null); setResult(saved); setReview(null);
      onChargesChanged?.();
    } catch (failure) {
      if (alive.current) { setError(pending.current ? failure : Object.assign(new Error(), { code: 'manualStorageError' })); setRejected([400, 422].includes(failure.status)); setDenied([401, 403].includes(failure.status)); }
    } finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const editRejected = () => {
    if (!rejected || busy) return;
    try { sessionStorage.removeItem(storageKey); pending.current = null; setIntent(null); setRejected(false); setReview(null); setConfirmed(false); setError(null); }
    catch { setError(Object.assign(new Error(), { code: 'manualStorageError' })); }
  };
  const refresh = async () => {
    if (lock.current || !result || !receipt.current) return;
    lock.current = true; setBusy(true); setError(null);
    try { const saved = checkedManualFee(await api.anchorCharges.get(result.reference), receipt.current); if (alive.current) { setResult(saved); onChargesChanged?.(); } }
    catch (failure) { if (alive.current) setError(failure); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const split = result ? feeChargeSplit(result) : null;
  return <section id="manual-card-fee" className={`${embedded ? styles.inquiry : 'card'} ${styles.section}`} aria-busy={busy}>
    <div className={styles.sectionHead}><div><h2>{text('taskSingle')}</h2><p>{text('manualHelp')}</p></div></div>
    <Notice error>{error ? feeFailure(error, text) : null}</Notice>
    {!available && !result ? <Notice>{text('manualPaused')}</Notice> : null}
    {intent ? <div className={styles.inquiry}><strong>{text('manualRecovery')}</strong><p className={styles.hint}>{text('manualRetryHelp')}</p><dl className={styles.detailGrid}>
      {[[text('card'), `#${intent.cardId}`], [text('requestId'), intent.request.requestId], [text('totalDebit'), formatFeeAmount(intent.request.amount, locale)], [text('providerCost'), formatFeeAmount(intent.request.providerCostAmount, locale)], [text('description'), intent.request.reason], [text('originalTransaction'), intent.request.originTransactionId || '—']].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl><button type="button" className="btn-primary" disabled={busy || denied || rejected} onClick={submit}>{text(busy ? 'saving' : 'manualRetry')}</button>{rejected ? <button className="btn-neutral" type="button" onClick={editRejected}>{text('manualEditRejected')}</button> : null}</div> : null}
    {result ? <div className={styles.editor}><div className={styles.sectionHead}><strong>{result.reference}</strong><FeeStatus status={result.status} /></div><p className={styles.hint}>{text('manualAccepted')}</p><dl className={styles.detailGrid}>{[[text('totalDebit'), formatFeeAmount(result.amountMinor, locale, true)], [text('providerCost'), formatFeeAmount(split.provider, locale, true)], [text('fondekaRevenue'), formatFeeAmount(split.revenue, locale, true)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><TransactionLink id={result.originTransactionId || result.transactionId} label={text(result.originTransactionId ? 'originalTransaction' : 'feeEntry')} /><button className="btn-neutral" type="button" disabled={busy} onClick={refresh}>{text('refresh')}</button><button type="button" className="btn-neutral" disabled={busy} onClick={() => { setResult(null); receipt.current = null; setDraft(empty()); setConfirmed(false); setError(null); }}>{text('manualNew')}</button></div> : <form onSubmit={prepare} className={styles.editor}>
      <fieldset className={styles.fieldset} disabled={frozen}>
        <div className={styles.monthPicker}><Field label={text('card')} hint={text('manualCardHelp')}><input name="manualCardId" inputMode="numeric" value={draft.cardId} onChange={change('cardId')} required /></Field></div>
        <div className={styles.formGrid}><Field label={text('totalDebit')}><input name="manualAmount" inputMode="decimal" value={draft.amount} onChange={change('amount')} required /></Field><Field label={text('providerCost')} hint={text('manualCostHelp')}><input name="manualProviderCostAmount" inputMode="decimal" value={draft.providerCostAmount} onChange={change('providerCostAmount')} required /></Field></div>
        <p className={styles.hint}>{text('fondekaRevenue')}: {formatFeeAmount(manualFeeRevenue(draft), locale)}</p>
        <Field label={text('manualReason')}><textarea name="manualReason" maxLength={200} rows={2} value={draft.reason} onChange={change('reason')} required /></Field>
        <details className={styles.advanced} open={Boolean(draft.originTransactionId) || undefined}><summary>{text('linkOriginalPurchase')}</summary><Field label={text('originalTransaction')} hint={text('manualOriginHelp')}><input name="manualOriginTransactionId" inputMode="numeric" value={draft.originTransactionId} onChange={change('originTransactionId')} /></Field></details>
        <button type="submit" className="btn-neutral" disabled={!available}>{text('manualReview')}</button>
      </fieldset>
      {review && !intent ? <div className={styles.inquiry}><strong>{text('manualReview')}</strong><p>{text('card')} #{review.cardId} · {formatFeeAmount(review.request.amount, locale)}</p><p className={styles.hint}>{text('providerCost')}: {formatFeeAmount(review.request.providerCostAmount, locale)} · {text('fondekaRevenue')}: {formatFeeAmount(manualFeeRevenue(draft), locale)}</p><p className={styles.hint}>{review.request.reason}</p>{review.request.originTransactionId && <div className={styles.actions}>
        <TransactionLink id={review.request.originTransactionId} label={`${text('originalTransaction')} #${review.request.originTransactionId}`} />
        <TransactionLink id={review.request.originTransactionId} timeline label={text('reportOriginalTimeline')} />
      </div>}<label className={styles.switchRow}><input name="manualConfirmed" type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} /><span>{text('manualConfirm')}</span></label><button type="button" className="btn-primary" disabled={!confirmed || busy || !available} onClick={submit}>{text(busy ? 'saving' : 'manualQueue')}</button></div> : null}
    </form>}
  </section>;
}
