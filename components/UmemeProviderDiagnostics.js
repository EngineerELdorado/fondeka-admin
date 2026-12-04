'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useLocale } from '@/contexts/LocaleContext';
import styles from '@/app/(dashboard)/dashboard/bills/umeme-infrastructure/umeme-infrastructure.module.css';

const resources = [
  { key: 'services', en: 'Services', fr: 'Services' },
  { key: 'configuration', en: 'Configuration', fr: 'Configuration' },
  { key: 'portefeuille', en: 'Provider wallet', fr: 'Portefeuille du prestataire' }
];

export default function UmemeProviderDiagnostics() {
  const { locale } = useLocale();
  const fr = String(locale).startsWith('fr');
  const say = (en, french) => fr ? french : en;
  const [pending, setPending] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [retryAt, setRetryAt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const request = useRef(null);
  const blockedUntil = useRef(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; request.current?.abort(); };
  }, []);
  useEffect(() => {
    if (!retryAt) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= retryAt) setRetryAt(0);
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAt]);

  const check = async resource => {
    if (request.current || Date.now() < blockedUntil.current || !resources.some(row => row.key === resource)) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(resource); setResult(null); setError('');
    try {
      const data = await api.umemeInfrastructure.provider(resource, { signal: controller.signal });
      if (!mounted.current || controller.signal.aborted) return;
      if (!data || typeof data !== 'object') throw new Error(say('The provider returned an unreadable response.', 'La réponse du prestataire est illisible.'));
      setResult({ resource, data, receivedAt: new Date().toISOString() });
    } catch (failure) {
      if (!mounted.current || controller.signal.aborted) return;
      if (failure.status === 429) {
        const delay = Math.max(1, Number(failure.retryAfterSeconds) || 2);
        blockedUntil.current = Date.now() + delay * 1000;
        setNow(Date.now()); setRetryAt(blockedUntil.current);
      }
      setError(failure.message || say('Unable to read provider diagnostics.', 'Impossible de consulter le diagnostic du prestataire.'));
    } finally {
      if (request.current === controller) request.current = null;
      if (mounted.current) setPending('');
    }
  };
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const label = resource => resources.find(row => row.key === resource)?.[fr ? 'fr' : 'en'];

  return <details className={`${styles.panel} ${styles.diagnostics}`}>
    <summary>{say('Provider diagnostics', 'Diagnostic du prestataire')} <span className={styles.badge}>{say('Read only', 'Lecture seule')}</span></summary>
    <p>{say('Check SNEL availability and daily limits in Services and Configuration. Requests run one at a time; they do not create sales or top up the provider wallet.', 'Vérifiez la disponibilité SNEL et les limites journalières dans Services et Configuration. Les consultations sont successives ; elles ne créent aucune vente et ne rechargent pas le portefeuille du prestataire.')}</p>
    <div className={styles.diagnosticActions}>{resources.map(resource => <button key={resource.key} type="button" className="btn-neutral" disabled={Boolean(pending) || remaining > 0} onClick={() => check(resource.key)}>
      {label(resource.key)}{pending === resource.key ? '…' : ''}
    </button>)}</div>
    {pending && <p role="status">{say('Reading', 'Consultation de')} {label(pending)}…</p>}
    {error && <div className={styles.error} role="alert">{error}</div>}
    {remaining > 0 && <p role="status">{say('Try again in', 'Réessayez dans')} {remaining} s.</p>}
    {result && <div className={styles.diagnosticResult}>
      <div><strong>{label(result.resource)}</strong><small>{say('Received', 'Reçu le')} · <time dateTime={result.receivedAt}>{new Date(result.receivedAt).toLocaleString(locale)}</time></small></div>
      <pre aria-label={say('Provider response', 'Réponse du prestataire')}>{JSON.stringify(result.data, null, 2)}</pre>
    </div>}
  </details>;
}
