'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { checkedFeeCharges, formatFeeAmount } from '@/lib/anchor-fee-collection';
import { riskInactivity, riskCanRetry, riskCanWaive, riskMinor } from '@/lib/anchor-card-risk';
import { ContentModal } from '@/components/ContentModal';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { ChargeDetails } from './Charges';
import { Field, Notice, FeeStatus, TransactionLink, feeDate, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export function RiskState({ status }) {
  const { text } = useFeeText();
  return <span className={styles.badge} data-tone={status === 'COLLECTED' ? 'success' : 'warning'}>{text(`riskState_${status}`)}</span>;
}
export function RiskProtection({ state }) {
  const { text } = useFeeText();
  return <span className={styles.badge} data-tone={state === 'FROZEN' ? 'success' : state ? 'warning' : 'neutral'}>{text(state ? `riskFreeze_${state}` : 'riskNoFreeze')}</span>;
}
export default function RiskDebtReview({ debt, settings, onChanged, onClose }) {
  const closure = riskInactivity(debt);
  const { text, locale } = useFeeText(), [action, setAction] = useState(''), [reason, setReason] = useState(''), [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [message, setMessage] = useState(null), [error, setError] = useState(null), [charge, setCharge] = useState(null);
  const alive = useRef(true), lock = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const refreshCharge = async () => {
    if (charge) { const result = checkedFeeCharges([await api.anchorCharges.get(charge.reference)])[0]; if (alive.current) setCharge(result); }
    await onChanged();
  };
  const openCharge = async reference => {
    if (lock.current) return; lock.current = true; setBusy(true); setError(null);
    try { const row = checkedFeeCharges([await api.anchorCharges.get(reference)])[0]; if (alive.current) setCharge(row); }
    catch (failure) { if (alive.current) setError(failure); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const submit = async event => {
    event.preventDefault(); if (lock.current || sent || !confirmed || !['retry', 'waive'].includes(action)) return;
    if (!reason.trim() || reason.trim().length > 500) { setError({ code: 'riskReasonRequired' }); return; }
    if (action === 'retry' ? !riskCanRetry(debt) || !settings?.enabled || !settings.revenueAccountId : !riskCanWaive(debt)) return;
    lock.current = true; setBusy(true); setSent(true); setError(null);
    try { await api.anchorCardRisk[action](debt.id, reason.trim()); if (alive.current) setMessage('riskActionDone'); }
    catch (failure) { if (alive.current) { setError(failure); setMessage('riskActionUnknown'); } }
    finally { await onChanged(); lock.current = false; if (alive.current) setBusy(false); }
  };
  return <>
    <ContentModal title={text('riskReview')} closeLabel={text('close')} closeActionLabel={text('close')} onClose={() => { if (!busy) onClose(); }}>
      <div className={styles.editor}>
        <div className={styles.sectionHead}><strong className={styles.chargeAmount}>{formatFeeAmount(debt.amount_minor, locale, true)}</strong><RiskState status={debt.status} /></div>
        <p className={styles.hint}>{text(closure ? (debt.status === 'OUTSTANDING' ? 'riskInactivityDebt' : 'riskInactivity') : 'riskMerchantFailed')}</p>
        <dl className={styles.detailGrid}>
          {[[text('riskDebtId'), debt.id], [text('riskAccount'), <Link key="account" className={styles.link} href={`/dashboard/accounts/accounts/${encodeURIComponent(debt.account_id)}`}>#{debt.account_id} ↗</Link>], [text('card'), <Link key="card" className={styles.link} href={`/dashboard/cards/cards?cardId=${encodeURIComponent(debt.card_id)}`}>#{debt.card_id} ↗</Link>], closure ? [text('riskClosureEvent'), debt.policy_snapshot.webhookId] : [text('riskPayment'), debt.payment_id], [text('riskCost'), formatFeeAmount(debt.provider_cost_minor, locale, true)], [text('riskOwn'), formatFeeAmount((riskMinor(debt.amount_minor) - riskMinor(debt.provider_cost_minor)).toString(), locale, true)], [text('riskAssessed'), feeDate(debt.assessment_at, locale)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {!closure ? <><TransactionLink id={debt.origin_transaction_id} label={text('originalTransaction')} />
        <div className={styles.inquiry}><strong>{text('riskProtection')}</strong><div><RiskProtection state={debt.provider_freeze_state} /></div>{debt.provider_freeze_error ? <Notice error>{debt.provider_freeze_error}</Notice> : null}<p className={styles.hint}>{text('riskAfterPayment')}</p></div></> : null}
        {!closure ? <><h3>{text('riskAttempts')}</h3>
        {(debt.attempts || []).map(attempt => <div className={styles.inquiry} key={attempt.reference}><div className={styles.sectionHead}><strong className={styles.code}>{attempt.reference}</strong><FeeStatus status={attempt.status} /></div>{attempt.errorCode ? <div className={styles.hint}>{text('riskAttemptError')}: {attempt.errorCode}</div> : null}<div className={styles.hint}>{text('chargeId')}: {attempt.providerChargeId || '—'}</div><TransactionLink id={attempt.transactionId} label={text('feeEntry')} /><button className="btn-neutral btn-sm" type="button" disabled={busy} onClick={() => openCharge(attempt.reference)}>{text('riskInspectCharge')}</button></div>)}
        {!debt.attempts?.length ? <p className={styles.hint}>{text('riskNoAttempts')}</p> : null}</> : null}
        <details className={styles.advanced}><summary>{text('riskSnapshot')}</summary><pre className={styles.snapshot}>{JSON.stringify(debt.policy_snapshot, null, 2)}</pre></details>
        <Notice error>{error ? feeFailure(error, text) : null}</Notice><Notice>{message ? text(message) : null}</Notice>
        {debt.status === 'OUTSTANDING' && !sent ? <form className={styles.editor} onSubmit={submit}>
          <div className={styles.actions}>
            {!closure ? <button type="button" className="btn-neutral" disabled={busy || !riskCanRetry(debt) || !settings?.enabled || !settings.revenueAccountId} onClick={() => { setAction('retry'); setConfirmed(false); }}>{text('riskRetry')}</button> : null}
            <button type="button" className="btn-neutral" disabled={busy || !riskCanWaive(debt)} onClick={() => { setAction('waive'); setConfirmed(false); }}>{text('riskWaive')}</button>
          </div>
          {!closure && !riskCanRetry(debt) ? <p className={styles.hint}>{text('riskReconcileFirst')}</p> : null}
          {!closure && (!settings?.enabled || !settings.revenueAccountId) ? <p className={styles.hint}>{text('riskCollectionNeeded')}</p> : null}
          {action ? <div className={styles.inquiry}><strong>{text(action === 'retry' ? 'riskRetry' : 'riskWaive')}</strong><p className={styles.hint}>{text(action === 'retry' ? 'riskRetryHelp' : 'riskWaiveHelp')}</p><Field label={text('riskReason')}><textarea name="riskActionReason" maxLength={500} required rows={3} disabled={busy} value={reason} onChange={event => setReason(event.target.value)} /></Field><label className={styles.switchRow}><input name="riskActionConfirmed" type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} /><span>{text('riskConfirmAction')}</span></label><button className="btn-primary" type="submit" disabled={busy || !confirmed || !reason.trim()}>{text(busy ? 'saving' : action === 'retry' ? 'riskRetry' : 'riskWaive')}</button></div> : null}
        </form> : null}
      </div>
    </ContentModal>
    {charge ? <ChargeDetails key={charge.reference} charge={charge} rules={[]} settings={settings} onRefresh={refreshCharge} onClose={() => setCharge(null)} /> : null}
  </>;
}
