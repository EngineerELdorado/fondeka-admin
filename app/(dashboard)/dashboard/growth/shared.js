import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import { transactionActionOption } from '@/lib/transaction-actions';
import { CatalogSelect } from '@/components/CatalogSelect';
import { api } from '@/lib/api';
import { appReturnPreview, percent, localeOptions } from '@/lib/growth';
import { GrowthInfo } from './GrowthInfo';
import s from './growth.module.css';

export const growth = api.growth;

export async function readAppReturn(audience, channels, signal) {
  const response = await growth.appReturn({ audience, channels }, signal);
  return appReturnPreview(response, audience.appReturn, channels);
}

const names = {
  REPEAT_DAYS: ['Success on multiple days', 'Réussite sur plusieurs jours'],
  ONE_DAY_SUCCESS: ['Success on one day', 'Réussite sur un seul jour'],
  TRIED_ONLY: ['Attempted without success', 'Tentative sans réussite'],
  RECENT_UNUSED: ['No attempt · joined in the last 30 days', 'Aucun essai · inscription ces 30 derniers jours'],
  OLDER_UNUSED: ['No attempt · earlier signup', 'Aucun essai · inscription plus ancienne'],
  NEVER_USED: ['No successful transaction', 'Aucune transaction réussie'],
  FAILED_FUNDING: ['Failed wallet funding', 'Échec de recharge'],
  FORMER_REGULAR: ['Former regulars', 'Anciens habitués'],
  RECENT_FAILURE: ['Recent failure', 'Échec récent'],
  OPEN_SUPPORT: ['Open support case', 'Dossier en cours'],
  LIVE_MERCHANT: ['Live merchants', 'Marchands en production'],
  anySignals: ['Any of these signals', 'Au moins un de ces signaux'],
  excludeSignals: ['Exclude signals', 'Signaux à exclure'],
  usedAny: ['Used any of', 'Au moins un produit utilisé'],
  usedAll: ['Used all of', 'Tous les produits utilisés'],
  usedNone: ['Never used any of', 'Aucun produit utilisé'],
  emailVerified: ['Verified email', 'E-mail vérifié'],
  phoneVerified: ['Verified phone', 'Téléphone vérifié'],
  platforms: ['Trusted devices', 'Appareils de confiance'],
  permissionChannels: ['Permission channels', 'Canaux autorisés'],
  permissionTopic: ['Permission topic', 'Thème autorisé'],
  locales: ['Languages', 'Langues'],
  contactedBy: ['Contacted by', 'Contactés par'],
  excludeContactedBy: ['Exclude contacts of', 'Exclure les contacts de'],
  activity: ['Activity', 'Activité'],
  actions: ['Products', 'Produits'],
  days: ['Last N days', 'Nombre de jours glissants'],
  registeredFrom: ['Signed up from', 'Inscrits à partir du'],
  registeredBefore: ['Signed up before', 'Inscrits avant le'],
  from: ['From', 'À partir du'],
  before: ['Before', 'Avant le'],
  maxSuccesses: ['Maximum successes', 'Réussites maximum'],
  minDaysSinceSuccess: [
    'Min. days since last success · all products',
    'Jours min. depuis la dernière réussite · tous produits'
  ],
  maxDaysSinceSuccess: [
    'Max. days since last success · all products',
    'Jours max. depuis la dernière réussite · tous produits'
  ],
  minFailures: ['Minimum failures', 'Échecs minimum'],
  maxFailures: ['Maximum failures', 'Échecs maximum'],
  minActiveDays: ['Min. active days', 'Jours actifs minimum'],
  maxActiveDays: ['Max. active days', 'Jours actifs maximum'],
  search: ['Campaign name', 'Nom de la campagne'],
  states: ['Status', 'État'],
  modes: ['Type', 'Type'],
  channels: ['Channels', 'Canaux'],
  topics: ['Topics', 'Thèmes'],
  goals: ['Goals', 'Objectifs'],
  authorId: ['Author ID', 'Identifiant auteur'],
  recurring: ['Recurring', 'Récurrente'],
  createdFrom: ['Created from', 'Créée à partir du'],
  createdBefore: ['Created before', 'Créée avant le'],
  INTERNAL: ['Fondeka', 'Fondeka'],
  CSV: ['Campaign CSV', 'CSV de campagne'],
  USER_CSV: ['User export', 'Export utilisateurs'],
  FINISHED: ['Finished', 'Terminée'],
  fr: ['Français', 'Français'],
  en: ['English', 'English'],
  IOS: ['iOS', 'iOS'],
  NAME: ['Name', 'Nom complet'],
  FIRST_NAME: ['First name', 'Prénom'],
  LAST_NAME: ['Last name', 'Nom'],
  PHONE: ['Phone', 'Téléphone'],
  COUNTRY: ['Country', 'Pays'],
  LANGUAGE: ['Language', 'Langue'],
  TIME_ZONE: ['Time zone', 'Fuseau horaire'],
  SIGNUP_DATE: ['Signup date', 'Date d’inscription'],
  EMAIL_REF: ['Email reference', 'Référence e-mail'],
  PHONE_REF: ['Phone reference', 'Référence téléphone'],
  EMAIL_UNSUBSCRIBE_URL: ['Email unsubscribe link', 'Lien de désinscription e-mail'],
  PHONE_UNSUBSCRIBE_URL: ['Phone unsubscribe link', 'Lien de désinscription téléphone'],
  ANNOUNCEMENT: ['Announcement', 'Annonce'],
  PUSH: ['Push', 'Push'],
  PUSH_PAIR: ['Push + announcement', 'Push + annonce'],
  EMAIL: ['Email', 'E-mail'],
  SMS: ['SMS', 'SMS'],
  WHATSAPP: ['WhatsApp', 'WhatsApp'],
  NO_RECORD: ['No activity', 'Sans activité'],
  NO_COMPLETION: ['No completion', 'Aucune réussite'],
  OTHER_ONLY: ['Other activity only', 'Autre activité uniquement'],
  ACTIVE: ['Active · <30 days', 'Actif · <30 jours'],
  LAPSED_30: ['30–59 days', '30–59 jours'],
  LAPSED_60: ['60–89 days', '60–89 jours'],
  LAPSED_90: ['90–179 days', '90–179 jours'],
  LAPSED_180: ['180+ days', '180 jours et plus'],
  TIPS: ['Tips', 'Conseils'],
  OFFERS: ['Offers', 'Offres'],
  NEWS: ['News', 'Actualités'],
  REMINDERS: ['Reminders', 'Rappels'],
  BUSINESS: ['Business', 'Entreprise'],
  HOME: ['Home', 'Accueil'],
  AIRTIME: ['Airtime', 'Crédit mobile'],
  BILLS: ['Bills', 'Factures'],
  CARDS: ['Cards', 'Cartes'],
  RESELLER: ['Reseller', 'Revendeur'],
  STORE: ['Store', 'Boutique'],
  FUNDING: ['Wallet funding', 'Recharge du portefeuille'],
  FEEDBACK: ['Feedback', 'Avis'],
  DRAFT: ['Draft', 'Brouillon'],
  RUNNING: ['Running', 'En cours'],
  PAUSED: ['Paused', 'En pause'],
  EXPORTED: ['Exported', 'Exportée'],
  CANCELED: ['Canceled', 'Annulée'],
  START: ['Start', 'Lancer'],
  PAUSE: ['Pause', 'Suspendre'],
  RESUME: ['Resume', 'Reprendre'],
  CANCEL: ['Cancel campaign', 'Annuler la campagne'],
  EXPORT: ['Download contacts', 'Télécharger les contacts'],
  TEMPLATE: ['Submit template', 'Soumettre le modèle'],
  API: ['API', 'API'],
  POS: ['POS', 'TPE'],
  ESIM: ['eSIM', 'eSIM'],
  stages: ['Stage', 'Étape'],
  signals: ['Signals', 'Signaux'],
  countries: ['Countries', 'Pays'],
  owns: ['Owns', 'Possède'],
  excludes: ['Does not own', 'Ne possède pas'],
  used: ['Used', 'Déjà utilisé'],
  neverUsed: ['Never used', 'Jamais utilisé'],
  lastSuccess: ['Last success', 'Dernière réussite'],
  lastFailure: ['Last failure', 'Dernier échec'],
  minAgeDays: ['Min. account age (days)', 'Ancienneté min. (jours)'],
  maxAgeDays: ['Max. account age (days)', 'Ancienneté max. (jours)'],
  minSuccesses: ['Minimum successes', 'Réussites minimum'],
  event: ['Event', 'Événement'],
  excludeEvent: ['Exclude event', 'Sans événement'],
  product: ['Event product key', 'Clé produit'],
  SECOND_DAY_DUE: ['Second visit due', 'Deuxième visite attendue'],
  SANDBOX_ONLY: ['Sandbox only', 'Test uniquement'],
  FIRST_SUCCESS: ['First success', 'Première réussite'],
  DECLINING: ['Declining activity', 'Activité en baisse'],
  QUIET: ['Quiet', 'Inactif depuis 14 jours'],
  UNRESOLVED: ['Unresolved transactions', 'Transactions en attente'],
  SIGNUP: ['Recent signup', 'Inscription récente'],
  REGULAR: ['Regular activity', 'Activité régulière'],
  REFERRED: ['Referred', 'Parrainé'],
  INVITER: ['Inviter', 'Parrain'],
  UNRESPONSIVE: ['Contacted, now inactive', 'Contacté et inactif'],
  SANDBOX_ACTIVE: ['Sandbox active', 'Actif en test'],
  RETAINED: ['Retained', 'Fidélisés'],
  RETURNED: ['Returned', 'De retour'],
  ONE_DAY: ['One active day', 'Un seul jour actif'],
  REPEAT: ['Multiple active days', 'Plusieurs jours actifs']
};

export function useGrowth() {
  const { locale } = useLocale();
  const t = useCallback((en, fr) => (locale === 'fr' ? fr : en), [locale]);
  const n = (value, digits = 0) =>
    value == null ? '—' : Number(value).toLocaleString(locale, { maximumFractionDigits: digits });
  const label = (code) =>
    names[code]
      ? t(...names[code])
      : String(code || '—')
          .toLowerCase()
          .replaceAll('_', ' ')
          .replace(/^./, (c) => c.toUpperCase())
          .replace(/\b(api|usd|sms)\b/g, (w) => w.toUpperCase());
  return {
    locale,
    t,
    n,
    label,
    action: (code) => transactionActionOption(code, locale).name,
    rate: (part, base) => (percent(part, base) == null ? '—' : n(percent(part, base), 1) + '%'),
    date: (at) =>
      at ? new Date(at).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC' : '—',
    month: (key) => new Date(key + '-01T00:00:00Z').toLocaleString(locale, { month: 'short', year: '2-digit', timeZone: 'UTC' })
  };
}

// Match each response to the exact applied query, even when requests finish out of order.
export function useRead(load) {
  const [result, setResult] = useState(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    const { signal } = controller;
    Promise.resolve()
      .then(() => (signal.aborted ? null : load(signal)))
      .then((data) => {
        if (!signal.aborted) setResult({ load, version, data });
      })
      .catch((error) => {
        if (!signal.aborted) setResult({ load, version, error });
      });
    return () => controller.abort();
  }, [load, version]);
  return { ...(result?.load === load && result?.version === version ? result : {}), retry: () => setVersion((v) => v + 1) };
}

export function ReadState({ query }) {
  const { t } = useGrowth();
  return query.error ? (
    <div className={s.row} role="alert">
      {query.error.code === 'PERIOD_UNSUPPORTED'
        ? t(
            'This server doesn’t support custom dates yet. Choose default dates.',
            'Ce serveur ne prend pas encore en charge ces dates. Choisissez les dates par défaut.'
          )
        : t('Unable to load this data.', 'Chargement impossible.')}
      <button className="btn-neutral btn-sm" type="button" onClick={query.retry}>
        {t('Retry', 'Réessayer')}
      </button>
    </div>
  ) : (
    <p role="status">{t('Loading…', 'Chargement…')}</p>
  );
}

export function Dialog({ heading, close, children, busy, compact }) {
  const ref = useRef();
  const { t } = useGrowth();
  useEffect(() => {
    const modal = ref.current;
    modal.showModal();
    return () => modal.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={s.dialog}
      data-compact={compact || undefined}
      aria-label={heading}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header className={s.between}>
        <h2>{heading}</h2>
        <button className="btn-neutral btn-sm" type="button" disabled={busy} onClick={close}>
          {t('Close', 'Fermer')}
        </button>
      </header>
      <div className={s.body}>{children}</div>
    </dialog>
  );
}

export function ActionField({ options, value, onChange, label, disabled, portal = true, placeholder, multiple = false }) {
  const { t, action, locale } = useGrowth();
  return (
    <div className={s.field}>
      <span>{label}</span>
      <CatalogSelect
        kind="action"
        portal={portal}
        aria-label={label}
        disabled={disabled}
        records={options.map((code) => transactionActionOption(code, locale))}
        multiple={multiple}
        value={value || (multiple ? [] : '')}
        onChange={(e) =>
          onChange(multiple ? Array.from(e.target.selectedOptions, (option) => option.value).filter(Boolean) : e.target.value)
        }
      >
        <option value="">{placeholder || t('Any product', 'Tous les produits')}</option>
        {options.map((code) => (
          <option key={code} value={code}>
            {action(code)}
          </option>
        ))}
      </CatalogSelect>
    </div>
  );
}

export function FilterSummary({ filter, remove }) {
  const { label, t, action, date } = useGrowth();
  function entries(obj) {
    return Object.entries(obj || {}).filter(([, v]) => v != null && v !== '' && (!Array.isArray(v) || v.length));
  }
  function format(key, value) {
    if (typeof value === 'boolean') return value ? t('Yes', 'Oui') : t('No', 'Non');
    if (Array.isArray(value) && ['signals', 'anySignals', 'excludeSignals', 'stages'].includes(key)) {
      return value.map((code, index) => (
        <Fragment key={code}>
          {index > 0 && ', '}
          {label(code)}
          <GrowthInfo term={code} label={label(code)} />
        </Fragment>
      ));
    }
    if (Array.isArray(value)) return value.map((item) => format(key, item)).join(', ');
    if (key === 'activity')
      return entries(value)
        .map(([field, item]) =>
          field === 'actions'
            ? format(field, item)
            : field === 'days'
              ? t('Last ' + item + ' days', 'Sur ' + item + ' jours')
              : label(field) + ' · ' + format(field, item)
        )
        .join(' / ');
    if (['used', 'neverUsed', 'lastSuccess', 'lastFailure', 'usedAny', 'usedNone', 'usedAll', 'actions', 'goals'].includes(key))
      return action(value);
    if (/(From|Before|^from|^before)$/.test(key)) return date(value);
    if (['countries', 'contactedBy', 'excludeContactedBy', 'product', 'search'].includes(key) || typeof value === 'number')
      return value;
    return label(value);
  }
  const filters = entries(filter);
  return filters.length ? (
    <div className={s.tags}>
      {filters.map(([key, value]) => (
        <span key={key}>
          {label(key)} · {format(key, value)}
          {remove && (
            <button
              type="button"
              className={s.remove}
              aria-label={t('Remove', 'Retirer') + ' · ' + label(key)}
              onClick={() => remove(key)}
            >
              ×
            </button>
          )}
        </span>
      ))}
    </div>
  ) : (
    <strong>{t('All accounts', 'Tous les comptes')}</strong>
  );
}

export function Languages({ catalog, value, onChange }) {
  const { t, label } = useGrowth();
  return (
    <label>
      {t('Message language', 'Langue du message')}
      <select value={value} onChange={(event) => onChange(event.target.value)} required>
        {!localeOptions(catalog).includes(value) && (
          <option value="" disabled>
            {t('Choose language', 'Choisir la langue')}
          </option>
        )}
        {localeOptions(catalog).map((code) => (
          <option key={code} value={code}>
            {label(code)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Table({ headers, rows, caption }) {
  const { t } = useGrowth();
  if (!rows.length)
    return <p className={s.empty}>{t('No results for this selection.', 'Aucun résultat pour cette sélection.')}</p>;
  return (
    <div className={s.scroll}>
      <table className={s.table} aria-label={caption}>
        <thead>
          <tr>
            {headers.map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, i) =>
                i === 0 ? (
                  <th scope="row" key={i}>
                    {cell}
                  </th>
                ) : (
                  <td key={i} data-label={headers[i]}>
                    {cell}
                  </td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function downloadCsv(blob, filename) {
  if (!(blob instanceof Blob) || !blob.size || !/^text\/csv\b/i.test(blob.type)) throw Error('CSV unavailable');
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
