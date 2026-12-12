'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import { regidesoAdminAccess, regidesoCanCheck } from '@/lib/regideso';

export default function RegidesoPaymentCheck({ transaction, onTransaction }) {
  const { adminProfile } = useAuth();
  if (!regidesoAdminAccess(adminProfile) || !regidesoCanCheck(transaction)) return null;
  return <PaymentInquiry key={transaction.transactionId || transaction.id} transaction={transaction} onTransaction={onTransaction} />;
}

export function PaymentInquiry({ transaction, onTransaction }) {
  const { locale } = useLocale();
  const { refreshAdminProfile } = useAuth();
  const say = (en, fr) => String(locale).startsWith('fr') ? fr : en;
  const id = Number(transaction.transactionId || transaction.id);
  const [busy, setBusy] = useState(false), [cooldown, setCooldown] = useState(false), [denied, setDenied] = useState(false);
  const [info, setInfo] = useState(''), [error, setError] = useState(''), [watch, setWatch] = useState(false), [reads, setReads] = useState(0);
  const mounted = useRef(true), lock = useRef(false), callback = useRef(onTransaction);
  callback.current = onTransaction;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(false), 30000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const read = async () => {
    const resource = await api.transactions.get(id);
    if (Number(resource?.transactionId || resource?.id) !== id || typeof resource.status !== 'string') throw new Error(say('Transaction status could not be refreshed.', 'Le statut de la transaction n’a pas pu être actualisé.'));
    if (mounted.current) {
      setReads(count => count + 1);
      if (['COMPLETED', 'FAILED', 'CANCELED', 'CANCELLED', 'REFUNDED'].includes(resource.status)) setWatch(false);
      callback.current?.(resource);
    }
  };
  const refresh = async () => {
    if (lock.current || denied) return;
    lock.current = true; setBusy(true); setError('');
    try { await read(); }
    catch (error) { if (mounted.current) { setError(error.message); setWatch(false); } }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  useEffect(() => {
    if (!watch || busy || reads >= 4 || error || denied) return;
    const timer = setTimeout(() => { void refresh(); }, [3000, 8000, 15000][Math.max(0, reads - 1)] || 15000);
    return () => clearTimeout(timer);
  // Only GET reads follow a queued inquiry; at most four reads including the immediate refresh.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watch, busy, reads, error, denied]);
  const check = async () => {
    if (lock.current || cooldown || denied || !regidesoCanCheck(transaction)) return;
    lock.current = true; setBusy(true); setError(''); setInfo(''); setWatch(false);
    try {
      const result = await api.regideso.reconcile(id);
      if (!mounted.current) return;
      setCooldown(true);
      if (result?.queued !== true || Number(result.transactionId) !== id) throw new Error(say('The inquiry could not be confirmed as queued. Refresh status before checking again.', 'La mise en file n’a pas pu être confirmée. Actualisez le statut avant une nouvelle vérification.'));
      setInfo(say('REGIDESO payment check queued. This is not payment confirmation.', 'Vérification du paiement REGIDESO mise en file. Le paiement n’est pas encore confirmé.'));
      setReads(0); setWatch(true);
      try { await read(); } catch (error) { if (mounted.current) { setError(error.message); setWatch(false); } }
    } catch (error) {
      if (!mounted.current) return;
      setCooldown(true); setWatch(false);
      setError(error.status === 409
        ? say('No check queued: this payment is not awaiting review, or it was checked less than 30 seconds ago.', 'Aucune vérification mise en file : ce paiement n’attend pas de rapprochement ou a été contrôlé il y a moins de 30 secondes.')
        : error.status === 404 ? say('REGIDESO payment checks are unavailable on this backend.', 'Les vérifications REGIDESO sont indisponibles sur ce backend.')
          : error.message || say('The payment check could not be queued. Refresh status before trying again.', 'La vérification n’a pas pu être mise en file. Actualisez le statut avant de réessayer.'));
      if ([401, 403, 404].includes(error.status)) { setDenied(true); if (error.status !== 404) void refreshAdminProfile?.(); }
      if (![401, 403, 404].includes(error.status)) { try { await read(); } catch { /* Leave an explicit GET-only refresh available. */ } }
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  return <section style={{ display: 'grid', gap: '.5rem', padding: '.8rem', border: '1px solid var(--border)', borderRadius: '10px' }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem' }}>
      <button type="button" className="btn-primary" disabled={busy || cooldown || denied} onClick={check}>{busy ? say('Checking…', 'Vérification…') : say('Check REGIDESO payment', 'Vérifier le paiement REGIDESO')}</button>
      <button type="button" className="btn-neutral" disabled={busy || denied} onClick={refresh}>{say('Refresh status', 'Actualiser le statut')}</button>
    </div>
    <small style={{ color: 'var(--muted)' }}>{say('Checks the original payment reference without submitting another purchase.', 'Vérifie la référence du paiement d’origine sans soumettre un nouvel achat.')}</small>
    {info && <p role="status" style={{ margin: 0 }}>{info}</p>}
    {error && <p role="alert" style={{ margin: 0, color: 'var(--danger)' }}>{error}</p>}
    {cooldown && <small>{say('Wait 30 seconds before another payment check. Status refresh remains available.', 'Attendez 30 secondes avant une nouvelle vérification. L’actualisation du statut reste disponible.')}</small>}
    {watch && reads >= 4 && <small>{say('Automatic status reads paused. Refresh status for another read.', 'Le suivi automatique est en pause. Actualisez le statut pour une nouvelle lecture.')}</small>}
  </section>;
}
