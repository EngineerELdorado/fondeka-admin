'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';

export const BILL_RECEIPT_DOCUMENT_FLAG_KEY = 'bill_payments.receipt_document.enabled';

const COPY = {
  en: {
    label: 'Bill payment receipt documents',
    description: 'Allow customers to create and share a Fondeka receipt for completed TV, electricity and water payments.',
    enabled: 'Enabled', disabled: 'Disabled', loading: 'Loading…', saving: 'Saving…', checking: 'Checking the saved setting…', refresh: 'Refresh', retry: 'Retry', unavailable: 'Setting unavailable',
    saved: 'Receipt document setting saved.',
    failed: 'Unable to load or save the receipt document setting.',
    invalid: 'The backend did not return a valid receipt document setting. Refresh to try again.',
    uncertain: 'The save could not be confirmed. The current saved setting has been reloaded.',
    recoveryFailed: 'The save outcome is unknown. Refresh the setting before making another change.',
    lastConfirmed: 'Last confirmed setting:',
    readOnly: 'Read only. ADMIN and SUPER_ADMIN can change this setting.',
    scope: 'Global setting for all customer accounts. Account and country overrides do not apply.',
    propagation: 'Changes may take up to 30 seconds to reach other processes, then appear on the next transaction-details refresh.'
  },
  fr: {
    label: 'Documents des paiements de factures',
    description: 'Autoriser les clients à créer et partager un reçu Fondeka pour leurs paiements TV, électricité et eau terminés.',
    enabled: 'Activé', disabled: 'Désactivé', loading: 'Chargement…', saving: 'Enregistrement…', checking: 'Vérification du paramètre enregistré…', refresh: 'Actualiser', retry: 'Réessayer', unavailable: 'Paramètre indisponible',
    saved: 'Paramètre des documents de reçu enregistré.',
    failed: 'Impossible de charger ou d’enregistrer le paramètre des documents de reçu.',
    invalid: 'Le serveur n’a pas retourné de paramètre valide pour les documents de reçu. Actualisez pour réessayer.',
    uncertain: 'L’enregistrement n’a pas pu être confirmé. Le paramètre actuellement enregistré a été rechargé.',
    recoveryFailed: 'Le résultat de l’enregistrement est inconnu. Actualisez le paramètre avant toute nouvelle modification.',
    lastConfirmed: 'Dernier paramètre confirmé :',
    readOnly: 'Lecture seule. ADMIN et SUPER_ADMIN peuvent modifier ce paramètre.',
    scope: 'Paramètre global pour tous les comptes clients. Les exceptions par compte ou pays ne s’appliquent pas.',
    propagation: 'La propagation aux autres processus peut prendre jusqu’à 30 secondes, puis le changement apparaît à la prochaine actualisation des détails de transaction.'
  }
};

const savedResource = (value, message) => {
  if (value?.key !== BILL_RECEIPT_DOCUMENT_FLAG_KEY || typeof value.enabled !== 'boolean') throw new Error(message);
  return { key: value.key, enabled: value.enabled };
};
const uncertainWrite = error => !Number.isInteger(error?.status) || error.status >= 500 || error.status === 408;

export default function BillReceiptDocumentsPanel() {
  const { session } = useAuth(), { locale } = useLocale();
  const text = COPY[String(locale).startsWith('fr') ? 'fr' : 'en'];
  const access = session?.tokens?.accessToken?.payload || {}, id = session?.tokens?.idToken?.payload || {};
  const groups = [access['cognito:groups'], access.groups, id['cognito:groups'], id.groups]
    .flatMap(value => Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [])
    .map(value => String(value).trim().toUpperCase());
  const canWrite = groups.some(group => group === 'ADMIN' || group === 'SUPER_ADMIN');
  const scope = JSON.stringify([access.sub || id.sub || '', canWrite]);
  const [saved, setSaved] = useState(null), [verified, setVerified] = useState(false), [busy, setBusy] = useState('loading');
  const [error, setError] = useState(''), [info, setInfo] = useState(''), [writeDenied, setWriteDenied] = useState(false);
  const mounted = useRef(false), lock = useRef(false), sequence = useRef(0), verifiedRef = useRef(false), currentScope = useRef(scope);
  currentScope.current = scope;

  const load = useCallback(async () => {
    if (!mounted.current || lock.current) return;
    lock.current = true; const request = ++sequence.current;
    const current = () => mounted.current && request === sequence.current;
    verifiedRef.current = false; setBusy('loading'); setVerified(false); setError(''); setInfo('');
    try {
      const value = savedResource(await api.featureFlags.get(BILL_RECEIPT_DOCUMENT_FLAG_KEY), text.invalid);
      if (current()) { verifiedRef.current = true; setSaved(value); setVerified(true); setWriteDenied(false); }
    } catch (err) { if (current()) setError(err?.message || text.failed); }
    finally { if (current()) { lock.current = false; setBusy(''); } }
  }, [text]);

  useEffect(() => {
    mounted.current = true; lock.current = false; verifiedRef.current = false; setSaved(null); setVerified(false); setWriteDenied(false); void load();
    return () => { mounted.current = false; lock.current = false; verifiedRef.current = false; };
  }, [load, scope]);

  const save = async enabled => {
    if (!mounted.current || currentScope.current !== scope || lock.current || !canWrite || writeDenied || !verifiedRef.current || !saved || typeof enabled !== 'boolean' || enabled === saved.enabled) return;
    lock.current = true; const request = ++sequence.current;
    const current = () => mounted.current && request === sequence.current;
    setBusy('saving'); setError(''); setInfo('');
    try {
      const value = savedResource(await api.featureFlags.update(BILL_RECEIPT_DOCUMENT_FLAG_KEY, { enabled }), text.invalid);
      if (current()) { setSaved(value); setInfo(text.saved); }
    } catch (err) {
      if (!current()) return;
      if (uncertainWrite(err)) {
        verifiedRef.current = false; setBusy('checking'); setVerified(false);
        try {
          const value = savedResource(await api.featureFlags.get(BILL_RECEIPT_DOCUMENT_FLAG_KEY), text.invalid);
          if (current()) {
            verifiedRef.current = true; setSaved(value); setVerified(true);
            if (value.enabled === enabled) setInfo(text.saved); else setError(text.uncertain);
          }
        } catch (readError) { if (current()) setError(`${text.recoveryFailed} ${readError?.message || text.failed}`); }
      } else {
        setError(err?.message || text.failed);
        if (err.status === 401 || err.status === 403) setWriteDenied(true);
      }
    } finally { if (current()) { lock.current = false; setBusy(''); } }
  };

  const ready = verified && saved !== null;
  const status = busy === 'loading' ? text.loading : busy === 'saving' ? text.saving : busy === 'checking' ? text.checking : ready ? saved.enabled ? text.enabled : text.disabled : text.unavailable;
  return <section id="bill-receipt-documents" className="card" aria-labelledby="bill-receipt-documents-title" aria-busy={Boolean(busy)} style={{ maxWidth: '720px', display: 'grid', gap: '.85rem', minWidth: 0 }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 280px', minWidth: 0 }}><h2 id="bill-receipt-documents-title" style={{ margin: 0, fontSize: '1.1rem' }}>{text.label}</h2><p id="bill-receipt-documents-description" style={{ margin: '.4rem 0 0', color: 'var(--muted)', lineHeight: 1.6 }}>{text.description}</p></div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '.65rem' }}>
        <strong role="status">{status}</strong>
        {ready && canWrite ? <input type="checkbox" role="switch" aria-label={text.label} aria-describedby="bill-receipt-documents-description bill-receipt-documents-scope" checked={saved.enabled} disabled={Boolean(busy) || writeDenied} onChange={event => void save(event.target.checked)} style={{ width: '20px', height: '20px', margin: 0 }} /> : null}
      </div>
    </div>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {info && <div className="alert alert-success" role="status">{info}</div>}
    {!ready && saved && <small style={{ color: 'var(--muted)' }}>{text.lastConfirmed} {saved.enabled ? text.enabled : text.disabled}</small>}
    {!canWrite && <small style={{ color: 'var(--muted)' }}>{text.readOnly}</small>}
    <div id="bill-receipt-documents-scope" style={{ display: 'grid', gap: '.35rem', color: 'var(--muted)', fontSize: '13px', lineHeight: 1.6 }}><span>{text.scope}</span><span>{text.propagation}</span></div>
    <div><button type="button" className="btn-neutral btn-sm" disabled={Boolean(busy)} onClick={() => void load()}>{busy === 'loading' ? text.loading : ready ? text.refresh : text.retry}</button></div>
  </section>;
}
