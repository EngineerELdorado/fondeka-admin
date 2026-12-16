'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { isRegulatorRestrictedService } from '@/lib/regulator-presentation';
import { visibilityPermissions } from '@/lib/customer-service-visibility';
import { serviceNames, audienceOptions, modeOptions, presentationOptions, supportsExitOnly, supportsServiceNames, servicePolicyFields, readServicePolicies, servicePolicyPayload, servicePolicyConfirmed, policyDraft } from '@/lib/service-visibility-policies';
import styles from './service-visibility-policies.module.css';
import ServiceVisibilityAccountOverrides from '@/components/ServiceVisibilityAccountOverrides';

const positionHelp = {
  SAVINGS: ['An active, stopped or past-due personal saving, remaining principal, a pending withdrawal, or active membership in an existing group. Empty inactive personal records do not qualify.', 'Une épargne personnelle active, arrêtée ou en retard, un capital restant, un retrait en attente ou une participation active à un groupe existant. Les dossiers personnels vides et inactifs ne sont pas inclus.'],
  LOANS: ['An open loan, or a linked archived loan with a positive amount remaining.', 'Un prêt en cours ou un prêt archivé lié avec un montant restant positif.'],
  CRYPTO: ['Combined positive crypto balances worth at least USD 0.005, using the latest stored USD prices. Smaller totals round to USD 0.00 and do not qualify. Balances without a usable price remain included.', 'Des soldes cryptos positifs dont la valeur totale atteint au moins 0,005 USD, selon les derniers prix USD enregistrés. Les totaux inférieurs sont arrondis à 0,00 USD et ne sont pas inclus. Les soldes sans prix exploitable restent inclus.'],
  CARDS: ['An active card.', 'Une carte active.'],
  BILL_PAYMENTS: ['A bill payment still being processed. There is no separate long-lived bill position.', 'Un paiement de facture en cours de traitement. Il n’existe pas d’encours durable distinct pour les factures.'],
  BANK_ACCOUNTS: ['An active bank account.', 'Un compte bancaire actif.']
};
const exitHelp = {
  SAVINGS: ['Customers can view existing savings, withdraw funds, receive interest and existing group payouts, repay group loans, and complete necessary closure or cancellation workflows. New savings, groups, deposits, contributions and group loans are blocked.', 'Les clients peuvent consulter leur épargne, retirer des fonds, recevoir les intérêts et versements de groupes existants, rembourser les prêts de groupe et effectuer les clôtures ou annulations nécessaires. Les nouvelles épargnes, adhésions, contributions, dépôts et prêts de groupe sont bloqués.'],
  LOANS: ['Customers can view and repay existing loans or cancel an existing application. New loans and Pay Later funding are blocked, including when funding a purchase in another service.', 'Les clients peuvent consulter et rembourser leurs prêts existants ou annuler une demande existante. Les nouveaux prêts et le financement à crédit sont bloqués, y compris pour un achat dans un autre service.'],
  CRYPTO: ['Customers can view, sell or send crypto already held in Fondeka. Buying, receiving and swapping are blocked.', 'Les clients peuvent consulter, vendre ou envoyer les cryptos déjà détenues chez Fondeka. Les achats, réceptions et échanges sont bloqués.']
};

export default function ServiceVisibilityPolicies() {
  const { session, adminProfile, adminProfileLoading, enableRegulatorMode } = useAuth(), { locale } = useLocale();
  const fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en, label = pair => pair[fr ? 1 : 0];
  const permissions = visibilityPermissions(session);
  const unrestrictedProfile = adminProfile?.reportAccess?.restricted === false;
  const canRead = !adminProfileLoading && permissions.canRead && unrestrictedProfile && ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT'].includes(adminProfile?.role);
  const canWrite = permissions.canWrite && unrestrictedProfile && ['ADMIN', 'SUPER_ADMIN'].includes(adminProfile?.role);
  const reviewMode = enableRegulatorMode !== false;
  const services = Object.keys(serviceNames).filter(key => !reviewMode || !isRegulatorRestrictedService(key));
  const owner = JSON.stringify([session?.tokens?.accessToken?.payload?.sub || session?.tokens?.idToken?.payload?.sub || '', adminProfile?.id, canRead, canWrite, reviewMode]);
  const [rows, setRows] = useState([]), [selected, setSelected] = useState(services[0]), [draft, setDraft] = useState(null), [loadedOwner, setLoadedOwner] = useState(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [info, setInfo] = useState(''), [stale, setStale] = useState(false), [denied, setDenied] = useState(false), [reload, setReload] = useState(0);
  const [accountEditing, setAccountEditing] = useState(false);
  const active = useRef(owner), generation = useRef(0), locked = useRef(false), alive = useRef(true);
  active.current = owner;
  const currentRows = loadedOwner === owner ? rows : [];
  const saved = currentRows.find(row => row.service === selected);
  const dirty = saved && draft && servicePolicyFields(saved).some(key => saved[key] !== draft[key]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const request = ++generation.current; let mounted = true;
    locked.current = false; setBusy(false); setAccountEditing(false); setRows([]); setDraft(null); setLoadedOwner(null); setLoading(true); setError(''); setInfo(''); setStale(false); setDenied(false);
    if (!canRead) { setLoading(false); return () => { mounted = false; }; }
    api.serviceVisibilityPolicies.list().then(data => {
      const policies = readServicePolicies(data);
      if (mounted && active.current === owner && generation.current === request) {
        const key = services.includes(selected) ? selected : services[0];
        setRows(policies); setLoadedOwner(owner); setSelected(key); setDraft(policyDraft(policies.find(row => row.service === key)));
      }
    }).catch(failure => {
      if (mounted && active.current === owner && generation.current === request) setError(failure.status === 404
        ? t('Service audience settings are unavailable on this backend. Deploy the backend and migration 20270181 before using this page.', 'Les réglages du public des services sont indisponibles sur ce serveur. Déployez le backend et la migration 20270181 avant d’utiliser cette page.')
        : failure.code === 'INVALID_SERVICE_POLICY' ? t('The saved service policies could not be read. Reload before editing.', 'Les règles enregistrées sont illisibles. Rechargez-les avant toute modification.')
          : failure.message || t('Unable to load settings.', 'Impossible de charger les réglages.'));
    }).finally(() => { if (mounted && active.current === owner && generation.current === request) setLoading(false); });
    return () => { mounted = false; };
    // Selection and locale edits must not refetch or replace an unsaved draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, reload]);

  const save = async () => {
    if (!canWrite || denied || accountEditing || active.current !== owner || !saved || !draft || !dirty || stale || locked.current || loading) return;
    let payload;
    try { payload = servicePolicyPayload(saved, draft); } catch { setError(t('Check the service settings and names (120 characters maximum per name).', 'Vérifiez les réglages et les noms du service (120 caractères maximum par nom).')); return; }
    locked.current = true; setBusy(true); setError(''); setInfo(''); const request = generation.current;
    try {
      const response = await api.serviceVisibilityPolicies.update(saved.service, payload);
      if (!alive.current || active.current !== owner || generation.current !== request) return;
      const validated = readServicePolicies(rows.map(row => row.service === saved.service ? response : row));
      if (!servicePolicyConfirmed(saved, response, payload)) throw Object.assign(new Error(), { code: 'INVALID_SERVICE_POLICY' });
      setRows(validated); setDraft(policyDraft(response));
      setInfo(t('Settings saved. They apply on the next account refresh.', 'Réglages enregistrés. Ils s’appliquent à la prochaine actualisation du compte.'));
    } catch (failure) {
      if (alive.current && active.current === owner && generation.current === request) {
        const unknown = !Number.isInteger(failure.status) || failure.status >= 500 || failure.status === 408;
        if (failure.status === 409 || unknown) {
          setStale(true); setError(failure.status === 409
            ? t('Another edit changed this service. Your draft is still shown. Reload the saved settings and review them before saving again.', 'Une autre modification a changé ce service. Votre brouillon est conservé. Rechargez les réglages enregistrés et vérifiez-les avant de réessayer.')
            : t('The save could not be confirmed. Your draft is still shown. Reload saved settings before another submission.', 'L’enregistrement n’a pas pu être confirmé. Votre brouillon est conservé. Rechargez les réglages enregistrés avant une nouvelle soumission.'));
        } else {
          setError(failure.message || t('Unable to save settings.', 'Impossible d’enregistrer les réglages.'));
          if (failure.status === 401 || failure.status === 403) setDenied(true);
        }
      }
    } finally { if (alive.current && active.current === owner && generation.current === request) { locked.current = false; setBusy(false); } }
  };
  if (adminProfileLoading) return <div className="card" role="status">{t('Loading access…', 'Chargement des droits…')}</div>;
  if (!canRead) return <div className="card" role="alert">{t('Admin, Super Admin or Assistant access is required. Restricted report profiles cannot manage service settings.', 'Un accès Admin, Super Admin ou Assistant est requis. Les profils de rapports restreints ne peuvent pas gérer les services.')}</div>;
  const disabled = !canWrite || denied || busy || stale || loading || accountEditing;
  const field = (name, title, options, extraDisabled = false) => <label className={styles.field}>{title}<select aria-label={title} value={draft?.[name] || ''} disabled={disabled || extraDisabled} onChange={event => { if (!disabled && !extraDisabled && !locked.current) { setDraft(value => ({ ...value, [name]: event.target.value })); setInfo(''); setError(''); } }}>{Object.entries(options).map(([key, text]) => <option key={key} value={key}>{label(text)}</option>)}</select></label>;
  return <div className={styles.page}>
    <header className={styles.heading}><div><h1>{t('Service names and access', 'Noms et accès aux services')}</h1><p>{t('Choose the names customers see, who can access each service and the operations available.', 'Choisissez les noms affichés aux clients, le public de chaque service et les opérations disponibles.')}</p></div><Link className="btn-neutral" href="/dashboard/feature-flags">{t('Feature flags', 'Fonctionnalités')}</Link></header>
    {error ? <div className={styles.alert} role="alert">{error}</div> : null}{info && loadedOwner === owner ? <div className={styles.notice} role="status">{info}</div> : null}
    <div className={styles.heading}><span className={styles.muted}>{!canWrite || denied ? t('Read only · Admin or Super Admin access is required to save.', 'Lecture seule · Un accès Admin ou Super Admin est requis pour enregistrer.') : dirty || accountEditing ? t('Unsaved changes · Save or cancel before changing services.', 'Modifications non enregistrées · Enregistrez ou annulez avant de changer de service.') : ''}</span><button type="button" className="btn-neutral btn-sm" disabled={busy || loading || accountEditing} onClick={() => { if (!locked.current && !accountEditing) setReload(value => value + 1); }}>{t('Reload settings', 'Recharger les réglages')}</button></div>
    {loading || loadedOwner !== owner && !error ? <div className="card" role="status">{t('Loading saved policies…', 'Chargement des règles enregistrées…')}</div> : null}
    {!loading && currentRows.length ? <div className={styles.layout}><nav className={styles.tabs} aria-label={t('Service', 'Service')}>{services.map(key => <button key={key} type="button" className="btn-neutral" aria-pressed={selected === key} disabled={busy || Boolean(dirty) || accountEditing} onClick={() => { if (!locked.current && !dirty && !accountEditing) { setSelected(key); setDraft(policyDraft(currentRows.find(row => row.service === key))); setInfo(''); } }}>{label(serviceNames[key])}</button>)}</nav>
      <section className={'card ' + styles.editor} aria-busy={busy}>
        <div className={styles.heading}><h2>{label(serviceNames[selected])}</h2><span className={styles.badge}>{saved.updatedAt ? t('Saved policy', 'Règle enregistrée') : t('Default policy', 'Règle par défaut')}</span></div>
        {draft ? <>
          {supportsServiceNames(saved) ? <section className={styles.names} aria-labelledby="service-names-heading">
            <h3 id="service-names-heading">{t('Customer-facing name', 'Nom affiché aux clients')}</h3>
            <p id="service-names-help" className={styles.muted}>{t('Set each language independently. Leave a name blank to keep the app’s usual label. This does not change service access or products.', 'Configurez chaque langue séparément. Laissez un nom vide pour conserver le libellé habituel de l’application. Cela ne change ni l’accès au service ni ses produits.')}</p>
            <div className={styles.nameFields}>{[['displayNameEn', t('English name', 'Nom en anglais'), 0], ['displayNameFr', t('French name', 'Nom en français'), 1]].map(([key, title, language]) => <label key={key} className={styles.field}>{title}<input type="text" aria-label={title} aria-describedby="service-names-help" maxLength={120} value={draft[key]} placeholder={serviceNames[selected][language]} disabled={disabled} onChange={event => { if (!disabled && !locked.current) { setDraft(value => ({ ...value, [key]: event.target.value })); setInfo(''); setError(''); } }} /></label>)}</div>
          </section> : <p className={styles.muted}>{t('Service names can be configured after the backend service-name update is deployed.', 'Les noms seront configurables après le déploiement de la mise à jour des noms de services sur le backend.')}</p>}
          {field('audience', t('Who can see this service?', 'Qui peut voir ce service ?'), audienceOptions)}
          {field('unmatchedPresentation', t('For everyone else', 'Pour les autres utilisateurs'), presentationOptions, draft.audience === 'EVERYONE')}
          {draft.audience === 'EVERYONE' ? <p className={styles.muted}>{t('Everyone matches this audience. The setting for other accounts has no effect.', 'Tout le monde correspond à ce public. Le réglage pour les autres comptes est sans effet.')}</p> : null}
          {field('mode', t('Operations allowed', 'Opérations autorisées'), supportsExitOnly(selected) ? modeOptions : { NORMAL: modeOptions.NORMAL }, !supportsExitOnly(selected))}
          {draft.mode === 'EXIT_ONLY' ? <div className={styles.note}><strong>{label(modeOptions.EXIT_ONLY)}</strong><p>{label(exitHelp[selected])}</p><p>{t('Existing positions and processing transactions stay accessible even when completed history is missing.', 'Les encours et opérations en cours restent accessibles même sans historique d’opérations terminées.')}</p></div> : null}
          <details className={styles.details}><summary>{t('How this audience works', 'Fonctionnement du public')}</summary><p>{label(positionHelp[selected])}</p><p>{t('Processing, funded, executing, manual-review and unresolved transactions in this service count as existing activity. Completed-history audiences require a completed transaction in this same service.', 'Les opérations en cours, financées, en exécution, en examen manuel ou non résolues dans ce service sont prises en compte. Les publics fondés sur l’historique exigent une opération terminée dans ce même service.')}</p></details>
          <p className={styles.muted}>{t('Feature flags and account restrictions still apply. Keep the service enabled if customers need to withdraw or repay. Saving here does not change those flags or cancel accepted operations.', 'Les fonctionnalités et restrictions de compte restent applicables. Gardez le service activé pour permettre les retraits ou remboursements. Cet enregistrement ne change pas ces fonctionnalités et n’annule pas les opérations acceptées.')}</p>
          <div className={styles.footer}><div>{canWrite ? <button type="button" className="btn-primary" disabled={disabled || !dirty} onClick={save}>{busy ? t('Saving…', 'Enregistrement…') : t('Save settings', 'Enregistrer')}</button> : null}<button type="button" className="btn-neutral" disabled={busy || !dirty} onClick={() => { if (!locked.current) { setDraft(policyDraft(saved)); setInfo(''); } }}>{t('Cancel changes', 'Annuler les modifications')}</button></div><small>{saved.updatedAt && Number.isFinite(Date.parse(saved.updatedAt)) ? t('Updated', 'Mis à jour') + ' ' + new Date(saved.updatedAt).toLocaleString(locale) : ''}</small></div>
        </> : null}
        <ServiceVisibilityAccountOverrides key={owner + selected} service={selected} owner={owner} canWrite={canWrite && !denied} disabled={busy || Boolean(dirty) || stale} locale={locale} onEditingChange={setAccountEditing} />
      </section></div> : null}
  </div>;
}
