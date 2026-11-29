'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import { osmoseAccess, osmoseOperation, osmoseCanRefetch, osmosePolling, osmoseError } from '@/lib/osmose';
import { useOsmoseMounted, useOsmoseClock, OsmoseFacts, osmoseDate } from './Common';
import styles from './Osmose.module.css';

const stateLabels = {
  PINNED: ['Fulfillment selected', 'Traitement sélectionné'], SEARCH: ['Finding subscriber', 'Recherche de l’abonné'], DETAILS: ['Reading contract', 'Lecture du contrat'], CONTEXT: ['Reading renewal context', 'Lecture du contexte de renouvellement'],
  ELIGIBILITY: ['Checking eligibility', 'Vérification de l’éligibilité'], CATALOG: ['Checking catalogue', 'Vérification du catalogue'], PRICE: ['Checking provider price', 'Vérification du prix prestataire'], ARMED: ['Prepared for submission', 'Prêt pour soumission'],
  SUBMITTING: ['Submission in progress / outcome uncertain', 'Soumission en cours / résultat incertain'], INQUIRY: ['Checking provider order', 'Vérification de la commande prestataire'], REVIEW: ['Staff review required', 'Vérification par le personnel requise'], RESOLVED: ['Worker resolved', 'Traitement terminé'], STOPPED: ['Worker stopped', 'Traitement arrêté']
};
const terminal = status => ['COMPLETED', 'FAILED', 'CANCELED', 'CANCELLED', 'REFUNDED'].includes(String(status).toUpperCase());

export default function OsmoseTransactionPanel({ transaction, onTransaction }) {
  const { session } = useAuth();
  const id = transaction?.transactionId || transaction?.id;
  if (!osmoseAccess(session) || !id || String(transaction?.action).toUpperCase() !== 'PAY_TV_SUBSCRIPTION') return null;
  const principal = session?.tokens?.accessToken?.payload?.sub || session?.tokens?.idToken?.payload?.sub || 'admin';
  return <TransactionOperation key={`${principal}:${id}`} transaction={transaction} onTransaction={onTransaction} />;
}

export function TransactionOperation({ transaction, onTransaction }) {
  const { locale } = useLocale(), fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en;
  const id = transaction.transactionId || transaction.id;
  const [operation, setOperation] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [info, setInfo] = useState(''), [reads, setReads] = useState(0), [automatic, setAutomatic] = useState(true), [cooldown, setCooldown] = useState(0), [status, setStatus] = useState(transaction.status), [denied, setDenied] = useState(false);
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden'), [watchInquiry, setWatchInquiry] = useState(false);
  const mounted = useOsmoseMounted(), lock = useRef(false), callback = useRef(onTransaction), now = useOsmoseClock();
  callback.current = onTransaction;
  useEffect(() => { setStatus(transaction.status); }, [transaction.status]);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const owner = document;
    const change = () => setVisible(owner.visibilityState !== 'hidden');
    owner.addEventListener('visibilitychange', change); return () => owner.removeEventListener('visibilitychange', change);
  }, []);
  const readResources = async () => {
    const value = osmoseOperation(await api.osmose.operation(id), id);
    if (!mounted.current) return;
    setOperation(value); setReads(previous => previous + 1);
    if (value.state === 'REVIEW' && !value.next_attempt_at || ['RESOLVED', 'STOPPED'].includes(value.state)) setWatchInquiry(false);
    if (value.mode === 'OSMOSE') {
      const resource = await api.transactions.get(id);
      if (String(resource?.transactionId || resource?.id) !== String(id) || typeof resource.status !== 'string') throw new Error(t('Transaction status could not be refreshed.', 'Le statut de la transaction n’a pas pu être actualisé.'));
      if (mounted.current) { setStatus(resource.status); callback.current?.(resource); }
    }
  };
  const load = async (manual = false) => {
    if (lock.current || denied) return;
    lock.current = true; setBusy(true); setError(''); if (manual) { setReads(0); setAutomatic(true); }
    try { await readResources(); }
    catch (err) { if (mounted.current) { setError(err.status === 404 ? t('OSMOSE operation details are unavailable on this backend.', 'Les détails OSMOSE sont indisponibles sur ce backend.') : osmoseError(err)); setAutomatic(false); if (err.status === 403) setDenied(true); } }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const running = osmosePolling(operation, status) || watchInquiry && operation?.mode === 'OSMOSE' && !terminal(status) && !['RESOLVED', 'STOPPED'].includes(operation.state);
  const polling = automatic && reads < 8 && !error && !busy && visible && running;
  useEffect(() => {
    if (!polling) return;
    const delay = [3000, 5000, 10000, 15000, 30000, 60000, 60000, 60000][Math.max(0, reads - 1)];
    const timer = setTimeout(() => void load(), delay); return () => clearTimeout(timer);
  }, [polling, reads, operation]); // eslint-disable-line react-hooks/exhaustive-deps
  const refetch = async () => {
    if (lock.current || denied || !osmoseCanRefetch(operation) || terminal(status) || now < cooldown) return;
    lock.current = true; setBusy(true); setError(''); setInfo('');
    try {
      const value = await api.osmose.refetch(id);
      if (value?.queued !== true) throw new Error(t('No provider inquiry was confirmed as queued.', 'Aucune interrogation prestataire confirmée comme mise en file.'));
      const next = osmoseOperation(value.operation, id);
      if (mounted.current) { setOperation(next); setCooldown(Date.now() + 30000); setReads(0); setAutomatic(true); setWatchInquiry(true); setInfo(t('Provider status inquiry queued. This is not a completed subscription.', 'Interrogation du statut prestataire mise en file. L’abonnement n’est pas confirmé comme terminé.')); }
      await readResources();
    } catch (err) {
      if (mounted.current) {
        setAutomatic(false);
        setError(err.status === 409 && err.data?.queued === false ? t('No inquiry was queued. The order is ineligible or was checked recently.', 'Aucune interrogation mise en file. Commande non éligible ou contrôlée récemment.') : osmoseError(err));
        if (err.status === 409) {
          setCooldown(Date.now() + 30000);
          try { if (err.data?.operation) setOperation(osmoseOperation(err.data.operation, id)); } catch { /* Retain the last verified operation. */ }
        }
        if (err.status === 403) setDenied(true);
      }
      // A failed/uncertain queue response is recovered with reads, never another POST.
      try { await readResources(); } catch { /* The explicit refresh remains available. */ }
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  const label = stateLabels[operation?.state];
  return <section className={`${styles.panel} ${styles.stack}`}>
    <div className={styles.heading}><h2>{t('OSMOSE fulfillment', 'Traitement OSMOSE')}{operation?.market ? ` · ${operation.market}` : ''}</h2><button type="button" className="btn-neutral" disabled={busy || denied} onClick={() => load(true)}>{busy ? t('Refreshing…', 'Actualisation…') : t('Refresh fulfillment', 'Actualiser le traitement')}</button></div>
    {error && <p className={styles.error} role="alert">{error}</p>}{info && <p className={styles.success} role="status">{info}</p>}
    {!operation && !error && <p role="status">{t('Loading fulfillment state…', 'Chargement de l’état du traitement…')}</p>}
    {operation?.mode === 'MANUAL' ? <p className={styles.muted}>{t('Manual handling. No OSMOSE operation is attached to this transaction. Use the existing reconciliation controls after staff verification.', 'Traitement manuel. Aucune opération OSMOSE liée à cette transaction. Utilisez les contrôles de rapprochement existants après vérification par le personnel.')}</p> : operation && <>
      <OsmoseFacts rows={[[t('Fondeka transaction status', 'Statut de transaction Fondeka'), status], [t('Worker state', 'État du traitement'), `${label ? t(...label) : operation.state} (${operation.state})`], [t('Provider order status', 'Statut commande prestataire'), operation.last_status], [t('Review reason / last error', 'Motif de vérification / dernière erreur'), operation.last_error]]} />
      <details><summary>{t('Provider references & worker details', 'Références prestataire et détails du traitement')}</summary><OsmoseFacts rows={[
        [t('Order ID', 'Identifiant commande'), operation.order_id], [t('Correlation ID', 'Identifiant corrélation'), operation.correlation_id], ['PSP reference', operation.psp_reference],
        [t('Person ID', 'Identifiant personne'), operation.person_id], [t('Contract ID', 'Identifiant contrat'), operation.contract_id], [t('Subscription sequence', 'Séquence abonnement'), operation.subscription_sequence],
        [t('Attempts', 'Tentatives'), operation.attempts], [t('Inquiries', 'Interrogations'), operation.inquiry_count], [t('Queued at', 'Mise en file'), osmoseDate(operation.queued_at, locale)], [t('Next attempt', 'Prochaine tentative'), osmoseDate(operation.next_attempt_at, locale)], [t('Updated', 'Mise à jour'), osmoseDate(operation.updated_at, locale)]
      ]} /></details>
      {!operation.order_id && ['SUBMITTING', 'REVIEW'].includes(operation.state) && <p className={styles.notice}>{t('No provider order ID is known. Reconcile the provider outcome manually before any further financial action. There is no renewal resubmission action here.', 'Aucun identifiant de commande prestataire connu. Rapprochez manuellement le résultat avant toute nouvelle action financière. Aucune relance de renouvellement ici.')}</p>}
      {osmoseCanRefetch(operation) && !terminal(status) && <div><button type="button" className="btn-neutral" disabled={busy || denied || now < cooldown} onClick={refetch}>{now < cooldown ? `${t('Wait', 'Attendez')} ${Math.ceil((cooldown - now) / 1000)}s` : t('Check provider status', 'Vérifier le statut prestataire')}</button><p className={styles.muted}>{t('Queues a read of the existing provider order. It never submits another renewal.', 'Met en file la lecture de la commande prestataire existante. Aucun nouveau renouvellement soumis.')}</p></div>}
      {running && <small className={styles.muted}>{!automatic || reads >= 8 ? t('Automatic checks paused. Use Refresh fulfillment for another bounded check.', 'Contrôles automatiques en pause. Utilisez Actualiser le traitement pour un nouveau suivi limité.') : !visible ? t('Automatic checks pause while this tab is hidden.', 'Les contrôles automatiques sont en pause quand cet onglet est masqué.') : t('Checking progress with increasing intervals, up to 8 reads. Provider processing is separate from payment completion.', 'Suivi à intervalles croissants, au plus 8 lectures. Le traitement prestataire est distinct de la finalisation du paiement.')}</small>}
    </>}
  </section>;
}
