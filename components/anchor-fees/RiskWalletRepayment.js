'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatFeeAmount } from '@/lib/anchor-fee-collection';
import { checkedRiskIntent, checkedRiskRepayment, riskAccountQuote, riskRepaymentKey } from '@/lib/anchor-card-risk';
import { Field, Notice, TransactionLink, feeDate, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export default function RiskWalletRepayment({ adminId, accountId, onChanged }) {
  const { text, locale } = useFeeText(), [account, setAccount] = useState(accountId || ''), [quote, setQuote] = useState(null), [confirmed, setConfirmed] = useState(false);
  const [intent, setIntent] = useState(null), [result, setResult] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false), [restored, setRestored] = useState(false), [storageError, setStorageError] = useState(false), [rejected, setRejected] = useState(false), [denied, setDenied] = useState(false);
  const alive = useRef(true), lock = useRef(false), pending = useRef(null), storageKey = riskRepaymentKey(adminId);
  useEffect(() => {
    alive.current = true;
    try { const raw = sessionStorage.getItem(storageKey); if (raw) { const saved = checkedRiskIntent(JSON.parse(raw)); pending.current = saved; setIntent(saved); setAccount(saved.accountId); } }
    catch { setStorageError(true); setError({ code: 'riskStorageError' }); }
    setRestored(true); return () => { alive.current = false; };
  }, [storageKey]);
  useEffect(() => { if (!pending.current) { setAccount(accountId || ''); setQuote(null); setConfirmed(false); } }, [accountId]);
  const loadQuote = async event => {
    event?.preventDefault(); if (lock.current || pending.current || storageError || !restored) return;
    lock.current = true; setBusy(true); setQuote(null); setConfirmed(false); setResult(null); setError(null);
    try { const fresh = await riskAccountQuote(account.trim(), api.anchorCardRisk.debts); if (alive.current) setQuote(fresh); }
    catch (failure) { if (alive.current) setError(failure); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const pay = async () => {
    if (lock.current || storageError || !restored || rejected || denied) return;
    let saved = pending.current;
    if (!saved && (!quote || quote.blocked || !confirmed || quote.accountId !== account.trim() || Date.now() - quote.capturedAt > 120000)) { setError({ code: 'riskRefreshQuote' }); return; }
    lock.current = true; setBusy(true); setError(null);
    try {
      if (!saved) {
        saved = checkedRiskIntent({ accountId: quote.accountId, body: { requestId: crypto.randomUUID(), expectedOutstandingMinor: Number(quote.amountMinor) } });
        // Persist before sending. A lost response must replay this exact account/body/UUID.
        try { sessionStorage.setItem(storageKey, JSON.stringify(saved)); }
        catch { throw Object.assign(new Error(), { code: 'riskStorageError' }); }
        pending.current = saved; setIntent(saved);
      }
      const response = checkedRiskRepayment(await api.anchorCardRisk.repay(saved.accountId, saved.body), saved);
      if (!alive.current) return;
      sessionStorage.removeItem(storageKey); pending.current = null; setIntent(null); setQuote(null); setConfirmed(false); setResult(response);
      await onChanged();
    } catch (failure) { if (alive.current) { setError(failure); setRejected([400, 409, 422].includes(failure.status)); setDenied([401, 403].includes(failure.status)); } }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const clearRejected = () => {
    if (!rejected || busy) return;
    try { sessionStorage.removeItem(storageKey); pending.current = null; setIntent(null); setQuote(null); setConfirmed(false); setRejected(false); setError(null); }
    catch { setStorageError(true); setError({ code: 'riskStorageError' }); }
  };
  return <details className={`card ${styles.section}`} open={intent || result ? true : undefined}>
    <summary className={styles.riskSummary}>{text('riskWallet')}</summary>
    <div className={styles.editor} aria-busy={busy}><p className={styles.hint}>{text('riskWalletHelp')}</p><Notice error>{error ? feeFailure(error, text) : null}</Notice>
      {intent ? <div className={styles.inquiry}><strong>{text('riskWalletPending')}</strong><dl className={styles.detailGrid}>{[[text('riskAccount'), `#${intent.accountId}`], [text('riskCustomerFee'), formatFeeAmount(intent.body.expectedOutstandingMinor, locale, true)], [text('riskRequest'), intent.body.requestId]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><button className="btn-primary" type="button" disabled={busy || rejected || denied} onClick={pay}>{text(busy ? 'saving' : 'riskResumeWallet')}</button>{rejected ? <button className="btn-neutral" type="button" onClick={clearRejected}>{text('riskNewQuote')}</button> : null}</div> : null}
      {result ? <Notice><strong>{text('riskWalletPaid')}</strong><div>{text('riskWalletResult', { amount: formatFeeAmount(result.collectedMinor, locale, true), outstanding: formatFeeAmount(result.outstandingMinor, locale, true) })}</div><div className={styles.actions}>{result.transactionIds.map(id => <TransactionLink key={id} id={id} label={`${text('feeEntry')} #${id}`} />)}</div><p>{text('riskAfterPayment')}</p></Notice> : null}
      {!intent ? <form onSubmit={loadQuote} className={styles.editor}><div className={styles.actions}><Field label={text('riskAccount')}><input name="riskRepayAccount" inputMode="numeric" disabled={busy || storageError} value={account} onChange={event => { setAccount(event.target.value); setQuote(null); setConfirmed(false); }} required /></Field><button className="btn-neutral" type="submit" disabled={busy || storageError || !restored}>{text(busy ? 'loading' : 'riskQuote')}</button></div>
        {quote ? <div className={styles.inquiry}><strong>{text('riskQuoteAmount', { count: quote.count, amount: formatFeeAmount(quote.amountMinor, locale, true) })}</strong><p className={styles.hint}>{text('riskQuoteTime')}: {feeDate(new Date(quote.capturedAt).toISOString(), locale)}</p>{quote.blocked ? <Notice error>{text('riskWalletBlocked')}</Notice> : <><label className={styles.switchRow}><input name="riskWalletConsent" type="checkbox" disabled={busy} checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /><span>{text('riskWalletConsent')}</span></label><button className="btn-primary" type="button" disabled={busy || !confirmed} onClick={pay}>{text(busy ? 'saving' : 'riskPay')}</button></>}</div> : null}
      </form> : null}
    </div>
  </details>;
}
