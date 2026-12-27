import { useEffect, useRef, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import { ReviewBadge } from '@/components/commerce/Catalog';
import { api } from '@/lib/api';
import styles from './verification.module.css';

export const verification = api.businessTools.verification;
const terms = {
  PENDING: ['Pending', 'En attente'],
  APPROVED: ['Approved', 'Approuvé'],
  REJECTED: ['Rejected', 'Refusé'],
  SUPERSEDED: ['Superseded', 'Remplacé'],
  OFF: ['Off', 'Désactivée'],
  EXEMPT: ['Exempt', 'Exempté'],
  GRACE: ['Grace period', 'Délai de grâce'],
  REQUIRED: ['Documents required', 'Documents requis'],
  VERIFIED: ['Verified', 'Vérifié'],
  INHERIT: ['Use default', 'Règle par défaut'],
  ALL: ['All owners', 'Tous les titulaires'],
  NEW_OWNERS: ['New owners only', 'Nouveaux titulaires'],
  OWNER: ['Owner', 'Titulaire'],
  BUSINESS: ['Business', 'Entreprise'],
  PAYOUTS: ['Payouts only', 'Décaissements seuls'],
  ALL_PAYMENTS: ['Payouts and collections', 'Tous les paiements'],
  LIFETIME: ['All activity', 'Tout l’historique'],
  SINCE_ACTIVATION: ['Since activation', 'Depuis l’activation'],
  SUBMITTED: ['Submitted', 'Envoyé']
};

export function useCopy() {
  const { locale } = useLocale();
  const t = (en, fr) => (locale === 'fr' ? fr : en);
  return {
    t,
    locale,
    label: (code) => (terms[code] ? t(...terms[code]) : String(code || '—').replaceAll('_', ' ')),
    title: (doc) => t(doc.titleEn, doc.titleFr) || doc.code,
    date: (value) => (value ? new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : '—')
  };
}

export function Read({ load, children }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const { t } = useCopy();
  useEffect(() => {
    let current = true;
    load()
      .then((data) => {
        if (current) setResult({ load, attempt, data });
      })
      .catch((error) => {
        if (current) setResult({ load, attempt, error });
      });
    return () => {
      current = false;
    };
  }, [load, attempt]);
  if (result?.load !== load || result.attempt !== attempt) return <p role="status">{t('Loading…', 'Chargement…')}</p>;
  if (result.error || result.data == null)
    return (
      <div className={styles.row} role="alert">
        {result.error?.status === 404
          ? t('No matching record found.', 'Aucun résultat trouvé.')
          : result.error?.status === 403
            ? t('Access denied.', 'Accès refusé.')
            : t('Couldn’t load the data.', 'Chargement impossible.')}
        <button className="btn-neutral btn-sm" onClick={() => setAttempt((n) => n + 1)}>
          {t('Retry', 'Réessayer')}
        </button>
      </div>
    );
  return children(result.data);
}

export function Dialog({ heading, onClose, busy, children }) {
  const ref = useRef(null);
  const { t } = useCopy();
  useEffect(() => {
    const element = ref.current;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      className={styles.dialog}
      ref={ref}
      aria-label={heading}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header className={styles.between}>
        <h2>{heading}</h2>
        <button type="button" className="btn-neutral btn-sm" onClick={onClose} disabled={busy}>
          {t('Close', 'Fermer')}
        </button>
      </header>
      <div className={styles.body}>{children}</div>
    </dialog>
  );
}

export function Badge({ value }) {
  const { label } = useCopy();
  const tone = ['VERIFIED', 'APPROVED'].includes(value)
    ? 'success'
    : ['REJECTED', 'REQUIRED'].includes(value)
      ? 'danger'
      : ['GRACE', 'PENDING'].includes(value)
        ? 'warning'
        : 'neutral';
  return <ReviewBadge tone={tone}>{label(value)}</ReviewBadge>;
}

export function Status({ data, compact = false }) {
  const { t, title, locale } = useCopy();
  const docs = data.missingDocuments;
  return (
    <div className={styles.stack}>
      <dl className={styles.facts}>
        <div>
          <dt>{t('Verification', 'Vérification')}</dt>
          <dd>
            <Badge value={data.status} />
          </dd>
        </div>
        <div>
          <dt>{t('LIVE payouts', 'Décaissements LIVE')}</dt>
          <dd>
            {data.payoutBlocked === true ? (
              <span className={styles.danger}>{t('Payouts paused', 'Décaissements suspendus')}</span>
            ) : data.payoutBlocked === false ? (
              t('No verification block', 'Aucun blocage lié à la vérification')
            ) : (
              '—'
            )}
          </dd>
        </div>
        <div>
          <dt>{t('Grace remaining', 'Franchise restante')}</dt>
          <dd>
            {docs.length
              ? `${data.graceRemaining.toLocaleString(locale)} transaction${data.graceRemaining === 1 ? '' : 's'}`
              : '—'}
          </dd>
        </div>
      </dl>
      <div>
        <strong>{t('Outstanding documents', 'Documents manquants')}</strong>
        {docs.length ? (
          <ul className={styles.list}>
            {docs.map((doc) => (
              <li key={doc.code}>{title(doc)}</li>
            ))}
          </ul>
        ) : (
          <span> · {t('None', 'Aucun')}</span>
        )}
      </div>
      {!compact && data.status === 'GRACE' && (
        <p>{t('The owner can submit documents now.', 'Le titulaire peut déjà envoyer ses documents.')}</p>
      )}
      {data.rejectionReason && <p className={styles.note}>{data.rejectionReason}</p>}
    </div>
  );
}

export function History({ load, children, heading }) {
  const { t } = useCopy();
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)} className={styles.history}>
      <summary>{heading}</summary>
      {open && (
        <Read load={load}>
          {(items) => (items.length ? items.map(children) : <p>{t('No changes recorded.', 'Aucun changement enregistré.')}</p>)}
        </Read>
      )}
    </details>
  );
}
