'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { osmoseAccess, osmoseError, osmoseTokenSyncStatus, osmoseTokenSyncPayload, osmoseTokenSyncIssued, osmoseTokenSyncRevoked, osmoseSyncOrigin } from '@/lib/osmose';
import { OsmoseFacts, osmoseDate, useOsmoseClock } from './Common';
import styles from './Osmose.module.css';

const GUIDE = 'https://github.com/EngineerELdorado/fondeka-backend/blob/main/tools/osmose-token-sync-extension/README.md';
const accepted = ['ROTATED', 'UNCHANGED', 'IGNORED_OLDER'];
const resultLabels = {
  WAITING: ['Waiting for browser', 'En attente du navigateur'], RECEIVED: ['Checking token', 'Vérification du jeton'],
  ROTATED: ['Token updated', 'Jeton mis à jour'], UNCHANGED: ['Token already current', 'Jeton déjà à jour'],
  IGNORED_OLDER: ['Newer token already stored', 'Un jeton plus récent est déjà enregistré'],
  FAILED: ['Last sync failed', 'Échec de la dernière synchronisation'], REVOKED: ['Browser access revoked', 'Accès navigateur révoqué']
};
const errorGuidance = {
  SIGNING_KEYS_UNAVAILABLE: ['Token verification is temporarily unavailable. The extension can retry.', 'La vérification du jeton est temporairement indisponible. L’extension peut réessayer.'],
  PROVIDER_CHECK_UNAVAILABLE: ['The Canal+ access check is temporarily unavailable. The extension can retry.', 'Le contrôle d’accès Canal+ est temporairement indisponible. L’extension peut réessayer.'],
  PROVIDER_CHECK_INTERRUPTED: ['The access check was interrupted. A retry can recover.', 'Le contrôle d’accès a été interrompu. Une nouvelle tentative peut aboutir.'],
  TOKEN_SYNC_REJECTED: ['Check the market, saved operator/subject and browser login.', 'Vérifiez le marché, l’opérateur et le sujet enregistrés, ainsi que la connexion dans le navigateur.'],
  INVALID_REQUEST: ['The browser upload was malformed or too large. Check the helper and its setup.', 'L’envoi du navigateur était mal formé ou trop volumineux. Vérifiez l’assistant et sa configuration.']
};

export default function BrowserTokenSync(props) {
  const { session, logout } = useAuth();
  const identity = session?.tokens?.accessToken?.payload?.sub || session?.tokens?.idToken?.payload?.sub;
  const authTime = session?.tokens?.accessToken?.payload?.auth_time || session?.tokens?.idToken?.payload?.auth_time || '';
  if (!osmoseAccess(session) || !identity) return null;
  return <BrowserTokenSyncPanel key={`${identity}:${authTime}:${props.market}`} {...props} onExpiredSession={logout} />;
}

// No query/mutation cache: status and the one-time setup have separate, volatile state.
export function BrowserTokenSyncPanel({ market, active, profile, navigationGuard, onCredentialSync, onEditCredential, onEditProfile, onExpiredSession, blocked = false }) {
  const { locale } = useLocale(), fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en;
  const [status, setStatus] = useState(null), [ready, setReady] = useState(false), [busy, setBusy] = useState('');
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [denied, setDenied] = useState(false);
  const [subject, setSubject] = useState(''), [issued, setIssued] = useState(null), [copied, setCopied] = useState(false), [copyFeedback, setCopyFeedback] = useState('');
  const [invalidated, setInvalidated] = useState(false);
  const [foreground, setForeground] = useState(() => typeof document === 'undefined' || !document.hidden);
  const [failures, setFailures] = useState(0), [stopped, setStopped] = useState(false), [retryAt, setRetryAt] = useState(0), [watch, setWatch] = useState(null);
  const live = useRef(false), epoch = useRef(0), flight = useRef(null), statusRef = useRef(null), latest = useRef(null), copying = useRef(false), copyEpoch = useRef(0), oneTime = useRef(null);
  oneTime.current = issued;
  latest.current = { active, profile, onCredentialSync, onExpiredSession, blocked };
  const now = useOsmoseClock(active && foreground);
  const origin = osmoseSyncOrigin(process.env.NEXT_PUBLIC_ADMIN_API_BASE, process.env.NEXT_PUBLIC_OSMOSE_API_ORIGIN);
  const current = ticket => live.current && latest.current.active && epoch.current === ticket;
  const clearSetup = () => { ++copyEpoch.current; oneTime.current = null; setIssued(null); setInvalidated(false); setCopied(false); setCopyFeedback(''); copying.current = false; };
  const discard = () => !issued || copied || window.confirm(t('This setup has not been copied. Close and discard its one-time secret?', 'Cette configuration n’a pas été copiée. Fermer et supprimer son secret à usage unique ?'));
  useEffect(() => {
    if (!navigationGuard) return;
    navigationGuard.current = () => {
      if (flight.current?.mutation || !discard()) return false;
      clearSetup(); return true;
    };
    return () => { navigationGuard.current = null; };
  }, [navigationGuard, issued, copied, busy]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const change = () => setForeground(!document.hidden);
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);

  const requestError = (err, mutation = false) => {
    const code = err.status;
    if (code === 401 || code === 403) {
      clearSetup(); setDenied(true); setStopped(true); setWatch(null);
      if (code === 401) void latest.current.onExpiredSession?.();
      return t('Access denied. Refresh your admin session before continuing.', 'Accès refusé. Actualisez votre session administrateur.');
    }
    if (code === 404) return t('Browser sync is unavailable. Deploy backend support and migration 20270160_osmose_browser_token_sync.sql first.', 'La synchronisation navigateur est indisponible. Déployez le backend et la migration 20270160_osmose_browser_token_sync.sql.');
    if (code === 400) return t('Check the saved provider settings and trusted identity. Save a credential in the normal JWT editor, or supply its trusted subject under Advanced identity.', 'Vérifiez les réglages prestataire enregistrés et l’identité de confiance. Enregistrez un identifiant dans l’éditeur JWT habituel, ou renseignez son sujet dans Identité avancée.');
    if (code === 409) return t('Browser sync configuration changed. Review refreshed status, then choose an action again.', 'La configuration de synchronisation a changé. Vérifiez l’état actualisé, puis choisissez à nouveau une action.');
    return mutation ? t('The request outcome could not be verified. Reload status before continuing.', 'Le résultat de la demande n’a pas pu être vérifié. Actualisez l’état avant de continuer.')
      : t('Browser sync status could not be loaded or verified. Retry status.', 'L’état de synchronisation n’a pas pu être chargé ou vérifié. Réessayez.');
  };
  const receive = next => {
    const previous = statusRef.current;
    const setup = oneTime.current;
    if (setup && (next.keyId !== setup.configuration.keyId || next.version !== setup.configuration.version || !next.enabled)) {
      clearSetup(); setInvalidated(true);
    }
    statusRef.current = next; setStatus(next); setReady(true);
    if (next.credentialExpiresAt !== latest.current.profile.credentialExpiresAt
      || accepted.includes(next.lastResult) && next.lastSyncedAt && next.lastSyncedAt !== previous?.lastSyncedAt) latest.current.onCredentialSync?.();
    setWatch(previousWatch => {
      if (!previousWatch) return null;
      if (next.keyId !== previousWatch.keyId || next.version !== previousWatch.version) return null;
      return accepted.includes(next.lastResult) && next.lastSyncedAt ? null : previousWatch;
    });
  };
  const load = async (automatic = false, fresh = false) => {
    if (!live.current || !latest.current.active || flight.current || !fresh && (denied || Date.now() < retryAt)) return;
    const ticket = epoch.current, controller = new AbortController();
    const pending = { controller, mutation: false }; flight.current = pending;
    const timeout = setTimeout(() => controller.abort(), 20000);
    setBusy('status'); setError('');
    try {
      const next = osmoseTokenSyncStatus(await api.osmose.tokenSync(market, { signal: controller.signal }), market);
      if (!current(ticket)) return;
      receive(next); setFailures(0); setStopped(false); setRetryAt(0);
      if (automatic) setWatch(previous => previous ? { ...previous, remaining: previous.remaining - 1 } : null);
    } catch (err) {
      if (!current(ticket)) return;
      setReady(false); setError(requestError(err)); setFailures(previous => previous + 1);
      const transient = !err.status || err.status === 429 || err.status >= 500;
      setStopped(!transient); setRetryAt(Date.now() + Math.max(Number(err.retryAfterSeconds) || 0, transient ? Math.min(300, 30 * 2 ** failures) : 0) * 1000);
      if (automatic) setWatch(previous => previous ? { ...previous, remaining: previous.remaining - 1 } : null);
    } finally {
      clearTimeout(timeout);
      if (flight.current === pending) flight.current = null;
      if (current(ticket)) setBusy('');
    }
  };
  useEffect(() => {
    live.current = true; ++epoch.current;
    setStatus(null); statusRef.current = null; setReady(false); setBusy(''); clearSetup(); setSubject(''); setWatch(null);
    setError(''); setNotice(''); setDenied(false); setStopped(false); setFailures(0); setRetryAt(0);
    if (active) void load(false, true);
    return () => {
      live.current = false;
      ++epoch.current; // eslint-disable-line react-hooks/exhaustive-deps -- request generation, not a DOM ref
      flight.current?.controller.abort(); flight.current = null;
    };
  }, [active, market]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!active || !foreground || busy || denied || stopped || failures >= 3 || watch?.remaining <= 0) return;
    const delay = Math.max(watch ? 5000 : 30000, retryAt - Date.now());
    const timer = setTimeout(() => void load(true), delay);
    return () => clearTimeout(timer);
  }, [active, foreground, busy, denied, stopped, failures, retryAt, watch, status]); // eslint-disable-line react-hooks/exhaustive-deps

  const mutate = async action => {
    // Capture the reviewed market, routing and independent sync version before awaiting anything.
    if (flight.current || !ready || !active || denied || latest.current.blocked || Date.now() < retryAt || !statusRef.current || issued || invalidated) return;
    const before = statusRef.current, settings = { ...latest.current.profile.settings }, ticket = epoch.current;
    if (action === 'issue' && !origin) return;
    let payload;
    try { payload = osmoseTokenSyncPayload(before.version, action === 'issue' ? subject : ''); }
    catch { setError(t('Enter a trusted subject of at most 255 characters without control characters.', 'Saisissez un sujet de confiance de 255 caractères maximum, sans caractères de contrôle.')); return; }
    const question = action === 'revoke'
      ? t('Revoke browser access for this market? Future and in-flight uploads will be blocked. The stored JWT and payment automation remain in place.', 'Révoquer l’accès navigateur pour ce marché ? Les envois futurs et en cours seront bloqués. Le JWT enregistré et l’automatisation des paiements sont conservés.')
      : t('Replace this market’s browser setup? The previous key stops working immediately, including uploads in flight. Every existing installation needs the new setup. One active key exists per market.', 'Remplacer la configuration navigateur de ce marché ? L’ancienne clé cesse immédiatement de fonctionner, y compris pour les envois en cours. Chaque installation devra recevoir la nouvelle configuration. Une seule clé est active par marché.');
    if ((action === 'revoke' || before.enabled) && !window.confirm(`${market} · ${settings.userId} / ${settings.distributorId}\n\n${question}`)) return;
    const controller = new AbortController(), pending = { controller, mutation: true }; flight.current = pending;
    const timeout = setTimeout(() => controller.abort(), 20000);
    setBusy(action); setError(''); setNotice(''); setReady(false); clearSetup();
    let recover = false, deferRecovery = false;
    try {
      if (action === 'issue') {
        const value = await api.osmose.issueTokenSyncKey(market, payload, { signal: controller.signal });
        if (!current(ticket)) return;
        const setup = osmoseTokenSyncIssued(value, market, before.version, settings);
        if (settings.userId !== latest.current.profile.settings.userId || settings.distributorId !== latest.current.profile.settings.distributorId) throw new Error('Saved routing changed.');
        receive(osmoseTokenSyncStatus(setup.configuration, market)); setIssued(setup); setCopied(false);
        setWatch({ keyId: setup.configuration.keyId, version: setup.configuration.version, remaining: 12 });
        setStopped(false); setFailures(0);
      } else {
        const value = await api.osmose.revokeTokenSyncKey(market, before.version, { signal: controller.signal });
        if (!current(ticket)) return;
        receive(osmoseTokenSyncRevoked(value, market, before.version)); setWatch(null);
        setNotice(t('Browser access revoked. The last stored JWT and payment automation were retained.', 'Accès navigateur révoqué. Le dernier JWT enregistré et l’automatisation des paiements sont conservés.'));
      }
    } catch (err) {
      if (!current(ticket)) return;
      setError(requestError(err, true)); setReady(false);
      recover = err.status === 409 || !err.status || err.status >= 500;
      if (recover && Number(err.retryAfterSeconds) > 0) {
        deferRecovery = true; setRetryAt(Date.now() + Number(err.retryAfterSeconds) * 1000);
      }
      if (!recover && err.status !== 429) setStopped(true);
      if (recover && err.status !== 409) setNotice(action === 'issue'
        ? t('The setup may have been created, but its secret could not be retrieved. Refresh status, then explicitly replace the setup if needed.', 'La configuration a peut-être été créée, mais son secret n’a pas pu être récupéré. Actualisez l’état, puis remplacez explicitement la configuration si nécessaire.')
        : t('Revocation could not be verified. Refresh status: disabled access confirms revocation. Review any active configuration before explicitly revoking again.', 'La révocation n’a pas pu être vérifiée. Actualisez l’état : un accès désactivé confirme la révocation. Vérifiez toute configuration active avant de la révoquer explicitement à nouveau.'));
      if (err.status === 409) setNotice(requestError(err));
      if (err.status === 429) setRetryAt(Date.now() + Math.max(30, Number(err.retryAfterSeconds) || 0) * 1000);
    } finally {
      clearTimeout(timeout);
      if (flight.current === pending) flight.current = null;
      if (current(ticket)) { setBusy(''); if (recover && !deferRecovery) void load(); }
    }
  };
  const copy = async () => {
    if (!issued || copying.current) return;
    const ticket = epoch.current, copyTicket = copyEpoch.current; copying.current = true; setCopyFeedback('');
    try {
      await navigator.clipboard.writeText(JSON.stringify(issued, null, 2));
      if (current(ticket) && copyTicket === copyEpoch.current) { setCopied(true); setCopyFeedback(t('Extension setup copied.', 'Configuration de l’extension copiée.')); }
    } catch {
      if (current(ticket) && copyTicket === copyEpoch.current) setCopyFeedback(t('Clipboard unavailable. Select and copy the complete JSON below. The setup remains available.', 'Presse-papiers indisponible. Sélectionnez et copiez le JSON complet ci-dessous. La configuration reste disponible.'));
    } finally { if (copyTicket === copyEpoch.current) copying.current = false; }
  };
  if (!active) return null;
  const label = status?.lastResult == null ? status?.enabled ? t('No sync recorded', 'Aucune synchronisation') : t('Not set up', 'Non configuré')
    : resultLabels[status.lastResult] ? t(...resultLabels[status.lastResult]) : t('Unknown sync status', 'État de synchronisation inconnu');
  const historical = !status?.enabled || !accepted.includes(status?.lastResult);
  const historicalReceive = !status?.enabled || ['WAITING', 'REVOKED'].includes(status?.lastResult);
  const date = value => value == null ? t('Not yet', 'Pas encore') : osmoseDate(value, locale);
  const frozen = !ready || Boolean(busy) || denied || blocked || Boolean(issued) || invalidated || now < retryAt;
  const marketLabel = market === 'RW' ? 'Rwanda' : t('DR Congo', 'RD Congo');
  return <section className={`${styles.panel} ${styles.stack} ${styles.syncPanel}`} aria-label={t('Browser token sync', 'Synchronisation du jeton navigateur')}>
    <div className={styles.heading}><h2>{t('Browser token sync', 'Synchronisation du jeton navigateur')}</h2><button type="button" className="btn-neutral btn-sm" disabled={Boolean(busy) || denied || now < retryAt} onClick={() => { setWatch(null); void load(); }}>{busy === 'status' ? t('Refreshing…', 'Actualisation…') : t('Refresh status', 'Actualiser l’état')}</button></div>
    <p className={styles.muted}>{t('Allow this market’s browser helper to supply fresh access JWTs. Payment automation, account overrides and expiry reminders are managed separately. Manual or cancelled payments are never resumed.', 'Autorisez l’assistant navigateur de ce marché à fournir de nouveaux JWT d’accès. L’automatisation des paiements, les exceptions par compte et les rappels d’expiration se gèrent séparément. Aucun paiement manuel ou annulé n’est relancé.')}</p>
    <div className={styles.credentialMarket}><strong>{marketLabel} · {market}</strong><span>{t('Saved operator', 'Opérateur enregistré')} <b>{profile.settings.userId || '—'}</b></span><span>{t('Distributor', 'Distributeur')} <b>{profile.settings.distributorId || '—'}</b></span></div>
    {error && <p className={styles.error} role="alert">{error}</p>}{notice && <p className={styles.notice} role="status">{notice}</p>}
    {status ? <>
      <div className={styles.statusLine} role="status"><strong>{t('Sync key', 'Clé de synchronisation')} · {status.enabled ? t('Enabled', 'Activée') : t('Disabled', 'Désactivée')}</strong><span className={styles.badge}>{label}</span></div>
      {!ready && <p className={styles.muted}>{t('Last known status. Refresh successfully before managing access.', 'Dernier état connu. Actualisez avec succès avant de gérer l’accès.')}</p>}
      <OsmoseFacts rows={[
        [historicalReceive ? t('Last received · historical', 'Dernière réception · historique') : t('Last received', 'Dernière réception'), date(status.lastReceivedAt)],
        [historical ? t('Last synchronized · historical', 'Dernière synchronisation · historique') : t('Last synchronized', 'Dernière synchronisation'), date(status.lastSyncedAt)],
        [t('Stored JWT expiry', 'Expiration du JWT enregistré'), date(status.credentialExpiresAt)]
      ]} />
      {historical && status.lastSyncedAt && <p className={styles.muted}>{t('Historical activity does not confirm synchronization with the current setup.', 'L’activité historique ne confirme pas une synchronisation avec la configuration actuelle.')}</p>}
      {status.lastResult === 'RECEIVED' && status.lastReceivedAt && now - Date.parse(status.lastReceivedAt) >= 30000 && <p className={styles.notice}>{t('The 30-second checking lease has elapsed. Refresh status and check the extension; this state does not prove that checking is still running.', 'Le délai de vérification de 30 secondes est écoulé. Actualisez l’état et vérifiez l’extension ; cet état ne prouve pas que le contrôle est toujours en cours.')}</p>}
      {status.lastError && <p className={styles.notice}>{errorGuidance[status.lastError] ? t(...errorGuidance[status.lastError]) : t('Check the extension and refresh status for the latest result.', 'Vérifiez l’extension et actualisez l’état pour obtenir le dernier résultat.')}</p>}
      <details className={styles.help}><summary>{t('Technical details', 'Détails techniques')}</summary><OsmoseFacts rows={[[t('Sync revision', 'Révision de synchronisation'), status.version], [t('Key ID', 'Identifiant de clé'), status.keyId], [t('Expected subject', 'Sujet attendu'), osmoseError({ message: status.expectedSubject || '—' })], [t('Result code', 'Code de résultat'), osmoseError({ message: status.lastResult || '—' })], [t('Diagnostic code', 'Code de diagnostic'), osmoseError({ message: status.lastError || '—' })]]} /></details>
    </> : <p role="status" className={styles.muted}>{busy ? t('Loading browser sync status…', 'Chargement de l’état de synchronisation…') : t('No authoritative sync status loaded. Refresh to retry.', 'Aucun état de synchronisation de référence chargé. Actualisez pour réessayer.')}</p>}
    {!profile.credentialsPresent && <p className={styles.notice}>{t('No provider credential is saved. Use the normal JWT editor to bind the operator identity.', 'Aucun identifiant prestataire enregistré. Utilisez l’éditeur JWT habituel pour lier l’identité de l’opérateur.')}</p>}
    {profile.credentialsPresent && !profile.credentialValid && <p className={styles.notice}>{t('The saved profile reports an unusable or rejected credential. Check the manual credential controls.', 'Le profil enregistré indique un identifiant inutilisable ou rejeté. Vérifiez les contrôles manuels de l’identifiant.')}</p>}
    <div className={styles.actions}><button type="button" className="btn-neutral btn-sm" onClick={onEditCredential}>{t('Open manual JWT editor', 'Ouvrir l’éditeur JWT manuel')}</button><button type="button" className="btn-neutral btn-sm" onClick={onEditProfile}>{t('Review saved provider settings', 'Vérifier les réglages prestataire enregistrés')}</button></div>
    <details className={styles.help}><summary>{t('Advanced identity', 'Identité avancée')}</summary><label className={styles.field}>{t('Trusted Canal+ access-token subject (optional)', 'Sujet du jeton d’accès Canal+ de confiance (facultatif)')}<input aria-label={t('Trusted subject', 'Sujet de confiance')} value={subject} maxLength={255} autoComplete="off" disabled={frozen} onChange={event => setSubject(event.target.value)} /><small>{t('Normally leave blank: the server reads sub from the saved JWT, even if expired. This is the Okta sub, never an operator, distributor, phone or subscriber number.', 'Laissez normalement vide : le serveur lit sub dans le JWT enregistré, même expiré. Il s’agit du sub Okta, jamais d’un numéro d’opérateur, de distributeur, de téléphone ou d’abonné.')}</small></label></details>
    {!origin && <p className={styles.notice}>{t('A canonical backend API origin must be configured before generating a browser setup. Contact the deployment administrator.', 'Une origine API backend canonique doit être configurée avant de générer une configuration navigateur. Contactez l’administrateur du déploiement.')}</p>}
    <div className={styles.actions}><button type="button" className="btn-primary" disabled={frozen || !origin} onClick={() => void mutate('issue')}>{busy === 'issue' ? t('Generating…', 'Génération…') : status?.enabled ? t('Replace browser setup', 'Remplacer la configuration navigateur') : t('Generate browser setup', 'Générer la configuration navigateur')}</button>{status?.enabled && <button type="button" className="btn-danger" disabled={frozen} onClick={() => void mutate('revoke')}>{busy === 'revoke' ? t('Revoking…', 'Révocation…') : t('Revoke browser access', 'Révoquer l’accès navigateur')}</button>}</div>
    <p className={styles.muted}>{t('Uses saved provider settings, including when automation is off. Unsaved drafts are not used. One active key per market; an enabled key or a copied setup does not confirm installation. No browser heartbeat is available.', 'Utilise les réglages prestataire enregistrés, même si l’automatisation est désactivée. Les brouillons ne sont pas utilisés. Une clé active par marché ; une clé activée ou une configuration copiée ne confirme pas l’installation. Aucun signal de présence du navigateur n’est disponible.')}</p>
    {(failures >= 3 || watch?.remaining <= 0) && <p className={styles.notice}>{t('Automatic checks paused. Check the extension, then use Refresh status.', 'Vérifications automatiques suspendues. Vérifiez l’extension, puis utilisez Actualiser l’état.')}</p>}
    {now < retryAt && <p className={styles.muted}>{t('Retry available after', 'Nouvelle tentative possible après')} {date(new Date(retryAt).toISOString())}</p>}
    <a className={styles.back} href={GUIDE} target="_blank" rel="noreferrer">{t('Extension installation guide ↗', 'Guide d’installation de l’extension ↗')}</a>
    {(issued || invalidated) && <SyncSetupDialog title={t('One-time browser setup', 'Configuration navigateur à usage unique')} onClose={() => { if (discard()) clearSetup(); }}>
      {issued ? <div className={styles.stack}>
        <div className={styles.credentialMarket}><strong>{marketLabel} · {issued.configuration.market}</strong><span>{t('Operator', 'Opérateur')} <b>{issued.userId}</b></span><span>{t('Distributor', 'Distributeur')} <b>{issued.distributorId}</b></span></div>
        <label className={styles.field}>{t('Fondeka API origin · enter separately', 'Origine API Fondeka · à saisir séparément')}<input readOnly value={origin || ''} aria-label={t('Fondeka API origin', 'Origine API Fondeka')} onFocus={event => event.target.select()} /></label>
        <p className={styles.notice}>{t('This key is shown once. Closing removes the dashboard copy. Keep it only in the intended extension profile. Never paste administrator credentials into the extension.', 'Cette clé n’est affichée qu’une fois. Fermer supprime la copie du tableau de bord. Conservez-la uniquement dans le profil d’extension prévu. Ne collez jamais d’identifiants administrateur dans l’extension.')}</p>
        <div><button type="button" className="btn-primary" onClick={() => void copy()}>{t('Copy extension setup', 'Copier la configuration de l’extension')}</button></div>
        {copyFeedback && <p role="status" className={copied ? styles.success : styles.notice}>{copyFeedback}</p>}
        <label className={styles.field}>{t('Complete extension setup JSON', 'JSON complet de configuration de l’extension')}<textarea className={styles.syncSecret} readOnly rows={12} value={JSON.stringify(issued, null, 2)} aria-label={t('Complete extension setup JSON', 'JSON complet de configuration de l’extension')} autoComplete="off" spellCheck={false} onFocus={event => event.target.select()} /></label>
        <ol className={styles.syncChecklist}>
          <li>{t('Load the extension in the matching browser profile and open Extension options.', 'Chargez l’extension dans le profil navigateur correspondant et ouvrez ses options.')}</li>
          <li>{t('Enter the API origin above, paste the complete JSON and approve backend access.', 'Saisissez l’origine API ci-dessus, collez le JSON complet et autorisez l’accès au backend.')}</li>
          <li>{t('Sign in to the matching OSMOSE operator, reload once, then perform a subscriber lookup.', 'Connectez-vous avec l’opérateur OSMOSE correspondant, rechargez une fois, puis recherchez un abonné.')}</li>
          <li>{t('Refresh dashboard status until a new accepted synchronization appears. Later verify that a naturally renewed JWT advances the expiry.', 'Actualisez l’état du tableau de bord jusqu’à une nouvelle synchronisation acceptée. Vérifiez ensuite qu’un JWT renouvelé naturellement repousse l’expiration.')}</li>
        </ol>
        <p className={styles.muted}>{t('The browser handles Canal+ login and refresh-token rotation. The extension forwards observed access JWTs; the dashboard does not refresh them.', 'Le navigateur gère la connexion Canal+ et la rotation des jetons de renouvellement. L’extension transmet les JWT d’accès observés ; le tableau de bord ne les renouvelle pas.')}</p>
        <div><button type="button" className="btn-neutral" onClick={() => { if (discard()) clearSetup(); }}>{t('Done', 'Terminé')}</button></div>
      </div> : <div className={styles.stack}><p className={styles.notice} role="status">{t('This setup was replaced or revoked. Its secret has been removed. Close this dialog, review current status and explicitly generate a replacement if needed.', 'Cette configuration a été remplacée ou révoquée. Son secret a été supprimé. Fermez cette fenêtre, vérifiez l’état actuel et générez explicitement une nouvelle configuration si nécessaire.')}</p><div><button type="button" className="btn-neutral" onClick={clearSetup}>{t('Done', 'Terminé')}</button></div></div>}
    </SyncSetupDialog>}
  </section>;
}

export function SyncSetupDialog({ title, onClose, children }) {
  const surface = useRef(null);
  useEffect(() => {
    const previous = document.activeElement, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; surface.current?.focus();
    return () => { document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, []);
  const keyDown = event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
    if (event.key !== 'Tab') return;
    const controls = Array.from(surface.current.querySelectorAll('button, a, input, textarea')).filter(element => !element.disabled);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && [first, surface.current].includes(document.activeElement)) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && [last, surface.current].includes(document.activeElement)) { event.preventDefault(); first?.focus(); }
  };
  // Capture exclusion markers also protect the read-only JSON field if replay is added later.
  return createPortal(<div className="modal-backdrop rr-block ph-no-capture" data-private="true" data-dd-privacy="hidden" data-sentry-mask="true" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={`modal-surface ${styles.syncDialog}`} ref={surface} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onKeyDown={keyDown}>
      <h2>{title}</h2>{children}
    </div>
  </div>, document.body);
}
