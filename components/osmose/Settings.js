'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { api } from '@/lib/api';
import { useLocale } from '@/contexts/LocaleContext';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { OSMOSE_MARKETS, osmoseProfile, osmoseClone, osmoseEqual, osmoseAccountId, osmoseSettingsPayload, osmoseJwt, osmoseError, osmoseCredentialExpiry } from '@/lib/osmose';
import { useOsmoseMounted, useOsmoseClock, OsmoseFacts, osmoseDate } from './Common';
import Mappings from './Mappings';
import CredentialReminders from './CredentialReminders';
import BrowserTokenSync from './BrowserTokenSync';
import styles from './Osmose.module.css';

const listKeys = ['contextFilterIds', 'personIdLengths', 'equipmentIdLengths'];
const listText = settings => Object.fromEntries(listKeys.map(key => [key, settings[key].join(', ')]));
const list = value => value.split(/[\n,]/).map(s => s.trim()).filter(Boolean);
const assembled = (settings, text) => ({ ...settings, contextFilterIds: list(text.contextFilterIds), personIdLengths: list(text.personIdLengths).map(Number), equipmentIdLengths: list(text.equipmentIdLengths).map(Number) });
const labels = {
  userId: ['Operator user ID', 'Identifiant de l’opérateur'], distributorId: ['Distributor ID', 'Identifiant du distributeur'], regionId: ['Provider region ID', 'Identifiant de région prestataire'], countryId: ['Provider country ID', 'Identifiant pays prestataire'],
  saleDeviceId: ['Sale device ID', 'Identifiant du dispositif de vente'], applicationName: ['Application name', 'Nom de l’application'], defaultMedia: ['Default media', 'Média par défaut'], paymentMeanId: ['Payment method ID', 'Identifiant du moyen de paiement'], timeZone: ['Business timezone', 'Fuseau horaire métier']
};

export default function OsmoseSettings() {
  const { locale } = useLocale(), fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en;
  const [profiles, setProfiles] = useState(null), [market, setMarket] = useState(OSMOSE_MARKETS[0]), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const mounted = useOsmoseMounted(), lock = useRef(false), navigationGuards = useRef({});
  const load = async () => {
    if (lock.current) return; lock.current = true; setBusy(true); setError('');
    try {
      const rows = await api.osmose.markets();
      if (!Array.isArray(rows) || rows.length !== 2 || new Set(rows.map(row => row.market)).size !== 2) throw new Error(t('Both OSMOSE market profiles are required.', 'Les deux profils de marché OSMOSE sont requis.'));
      rows.forEach(row => osmoseProfile(row));
      if (mounted.current) setProfiles(Object.fromEntries(rows.map(row => [row.market, row])));
    } catch (err) { if (mounted.current) setError(err.status === 404 ? t('OSMOSE settings are unavailable on this backend. Deploy the market-scoped backend support first.', 'Les réglages OSMOSE sont indisponibles sur ce backend. Déployez d’abord la prise en charge des marchés.') : osmoseError(err)); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <main className={styles.page}>
    <header className={styles.header}><div><Link className={styles.back} href="/dashboard/bills">{t('← Bills', '← Factures')}</Link><h1>OSMOSE · Canal+</h1></div><Link className="btn-neutral" href="/dashboard/bills/manual-tv">{t('Manual TV queue', 'File TV manuelle')} ↗</Link></header>
    {error && <div className={styles.error} role="alert">{error}</div>}
    {!profiles ? <section className={styles.panel}>{busy ? <p role="status">{t('Loading market profiles…', 'Chargement des profils…')}</p> : <button className="btn-neutral" onClick={load}>{t('Retry loading', 'Réessayer le chargement')}</button>}</section> : <>
      <div className={styles.marketPicker} aria-label={t('Canal+ market', 'Marché Canal+')}>
        {OSMOSE_MARKETS.map(code => <button type="button" className={styles.marketChoice} key={code} aria-pressed={market === code} onClick={() => { if (code !== market && navigationGuards.current[market]?.() !== false) setMarket(code); }}><Image className={styles.marketFlag} src={`/flags/${code.toLowerCase()}.svg`} alt="" width={32} height={24} unoptimized /><span className={styles.marketCode}>{code}</span><strong>{code === 'RW' ? 'Rwanda' : t('DR Congo', 'RD Congo')}</strong><small>{profiles[code].settings.providerCurrency}</small></button>)}
      </div>
      {OSMOSE_MARKETS.map(code => <div key={code} hidden={market !== code}><MarketSettings initial={profiles[code]} active={market === code} navigationGuards={navigationGuards} onSaved={next => setProfiles(previous => ({ ...previous, [code]: next }))} /></div>)}
    </>}
  </main>;
}

export function MarketSettings({ initial, active, onSaved, navigationGuards }) {
  const { locale } = useLocale(), fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en;
  const market = initial.market;
  const [profile, setProfile] = useState(initial), [draft, setDraft] = useState(() => osmoseClone(initial.settings)), [texts, setTexts] = useState(() => listText(initial.settings)), [version, setVersion] = useState(initial.version);
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [info, setInfo] = useState(''), [review, setReview] = useState(false), [reload, setReload] = useState(false), [denied, setDenied] = useState(false);
  const [account, setAccount] = useState(''), [decision, setDecision] = useState('false'), [jwt, setJwt] = useState(''), [check, setCheck] = useState(null), [checkError, setCheckError] = useState(''), [cooldown, setCooldown] = useState(0);
  const [section, setSection] = useState('overview'), [credentialEditor, setCredentialEditor] = useState(false);
  const mounted = useOsmoseMounted(), lock = useRef(false), now = useOsmoseClock(active), leaveGuard = useRef(null), draftState = useRef(null), pendingCredentialRefresh = useRef(false);
  const [syncRevision, setSyncRevision] = useState(0);
  const selectSection = next => { if (leaveGuard.current?.() === false) return false; setSection(next); return true; };
  useEffect(() => {
    if (!navigationGuards) return;
    const guards = navigationGuards.current;
    guards[market] = () => leaveGuard.current?.() !== false;
    return () => { delete guards[market]; };
  }, [market, navigationGuards]);
  const settingsForm = `${market}-settings-form`;
  const tabs = [['overview', 'Overview', 'Vue d’ensemble'], ['accounts', 'Accounts', 'Comptes'], ['catalogue', 'Catalogue', 'Catalogue'], ['provider', 'Provider settings', 'Réglages prestataire']];
  const tabKey = event => {
    const keys = tabs.map(([key]) => key);
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const next = event.key === 'Home' ? keys[0] : event.key === 'End' ? keys.at(-1) : delta ? keys[(keys.indexOf(section) + delta + keys.length) % keys.length] : null;
    if (!next) return;
    event.preventDefault(); if (!selectSection(next)) return;
    event.currentTarget.parentElement?.querySelector(`[id="${market}-tab-${next}"]`)?.focus();
  };
  const current = assembled(draft, texts), dirty = !osmoseEqual(current, profile.settings), trueOverrides = Object.values(current.accountOverrides).filter(Boolean).length;
  draftState.current = { dirty, version };
  const frozen = Boolean(busy) || denied;
  useEffect(() => { if (!active || section !== 'overview') { setJwt(''); setCredentialEditor(false); } }, [active, section]);
  const reset = next => { setDraft(osmoseClone(next.settings)); setTexts(listText(next.settings)); setVersion(next.version); setReview(false); setReload(false); };
  const receive = (value, preserve = true) => {
    const next = osmoseProfile(value, market); setProfile(next); onSaved?.(next); setReload(false);
    if (!preserve || !draftState.current.dirty) reset(next); else if (draftState.current.version !== next.version) setReview(true);
    return next;
  };
  const refresh = async () => {
    if (lock.current || denied) return; lock.current = true; setBusy('refresh'); setError(''); setInfo('');
    try { const value = await api.osmose.get(market); if (mounted.current) receive(value); }
    catch (err) { if (mounted.current) { setReload(true); setError(osmoseError(err)); if (err.status === 403) setDenied(true); } }
    finally { lock.current = false; if (mounted.current) setBusy(''); }
  };
  useEffect(() => {
    if (!pendingCredentialRefresh.current || busy || lock.current || denied || !active) return;
    pendingCredentialRefresh.current = false; void refresh();
  }, [syncRevision, busy, denied, active]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = (key, value) => { setDraft(previous => ({ ...previous, [key]: value })); setInfo(''); };
  const override = (id, value) => {
    setDraft(previous => { const map = { ...previous.accountOverrides }; if (value === '') delete map[id]; else map[id] = value === 'true'; return { ...previous, accountOverrides: map }; }); setInfo('');
  };
  const addOverride = () => {
    if (frozen) return;
    try { const id = osmoseAccountId(account); override(id, decision); setAccount(''); setError(''); } catch (err) { setError(osmoseError(err)); }
  };
  const save = async event => {
    event.preventDefault(); if (lock.current || denied || review || reload || !dirty || !active) return;
    let body; try { body = osmoseSettingsPayload({ ...profile, version }, current); } catch (err) { setError(osmoseError(err)); return; }
    lock.current = true; setBusy('settings'); setError(''); setInfo('');
    try {
      const value = osmoseProfile(await api.osmose.update(market, body), market);
      if (value.version <= version || !osmoseEqual(value.settings, body.settings)) throw new Error(t('The save response could not be verified. Reload the profile before retrying.', 'La réponse d’enregistrement n’a pas pu être vérifiée. Actualisez le profil avant de réessayer.'));
      if (mounted.current) { receive(value, false); setInfo(t('Market settings saved.', 'Réglages du marché enregistrés.')); }
    }
    catch (err) {
      if (mounted.current) { setError(osmoseError(err)); if (err.status === 403) setDenied(true); if (!err.status || err.status === 409 || err.status >= 500) { setReload(true); setReview(true); } }
    } finally { lock.current = false; if (mounted.current) setBusy(''); }
  };
  const rotate = async event => {
    event.preventDefault(); if (lock.current || denied || reload || !active) return;
    let body; try { body = osmoseJwt(jwt); } catch (err) { setError(osmoseError(err)); return; }
    lock.current = true; setBusy('credentials'); setError(''); setInfo(''); setCheck(null); setCheckError('');
    try { const value = await api.osmose.credentials(market, body); if (mounted.current) { setJwt(''); setCredentialEditor(false); receive(value); setInfo(t('Credential replaced. Run the access check to verify provider access.', 'Identifiant remplacé. Lancez le contrôle d’accès au prestataire.')); } }
    catch (err) { if (mounted.current) { setError(osmoseError(err)); if (err.status === 403) setDenied(true); if (!err.status || err.status >= 500) { setReload(true); setReview(true); } } }
    finally { lock.current = false; if (mounted.current) setBusy(''); }
  };
  const checkAccess = async () => {
    if (lock.current || denied || now < cooldown || !active) return;
    lock.current = true; setBusy('check'); setCheck(null); setCheckError('');
    try {
      const value = await api.osmose.check(market);
      if (value?.market !== market || value.available !== true || typeof value.simulated !== 'boolean') throw new Error(t('Unsupported access-check response.', 'Réponse de contrôle d’accès incompatible.'));
      if (mounted.current) setCheck(value);
    } catch (err) { if (mounted.current) { setCheckError(osmoseError(err)); if (err.status === 429) setCooldown(Date.now() + Math.max(2, Number(err.retryAfterSeconds) || 2) * 1000); if (err.status === 403) setDenied(true); } }
    finally {
      try { const value = await api.osmose.get(market); if (mounted.current) receive(value); } catch (err) { if (mounted.current) { setReload(true); setError(osmoseError(err)); } }
      lock.current = false; if (mounted.current) setBusy('');
    }
  };
  const expiry = osmoseCredentialExpiry(profile, now);
  const credentialLabel = expiry.state === 'missing' ? t('No credential', 'Aucun identifiant') : expiry.state === 'unknown' ? t('Expiry unavailable', 'Expiration inconnue') : expiry.state === 'expired' ? t('Expired / unusable', 'Expiré / inutilisable') : expiry.state === 'rejected' ? t('Credential rejected', 'Identifiant rejeté') : t('Credential present', 'Identifiant présent');
  const expirySignal = { normal: t('Expires in', 'Expire dans'), warning: t('Expiring soon', 'Expire bientôt'), critical: t('Replace now', 'Remplacer maintenant'), expired: t('Expired', 'Expiré'), rejected: t('Credential rejected', 'Identifiant rejeté'), missing: t('No credential', 'Aucun identifiant'), unknown: t('Expiry unavailable', 'Expiration inconnue') }[expiry.state];
  const changed = Array.from(new Set([...Object.keys(profile.settings), ...Object.keys(current)])).filter(key => !osmoseEqual(profile.settings[key], current[key]));
  return <div className={styles.stack}>
    <div className={styles.profileToolbar}><span className={styles.profileMeta}>{market === 'RW' ? 'Canal+ Rwanda' : 'Canal+ DRC'} <span>· {t('Revision', 'Révision')} {profile.version}</span></span><button className="btn-neutral btn-sm" type="button" disabled={frozen} onClick={refresh}>{busy === 'refresh' ? t('Refreshing…', 'Actualisation…') : t('Refresh saved profile', 'Actualiser le profil enregistré')}</button></div>
    <div className={`${styles.expirySignal} ${styles[`expirySignal_${expiry.tone}`]}`} data-expiry-state={expiry.state}>
      <div className={styles.expiryDate}><span>{t('JWT expires at · Local time', 'Expiration du JWT · Heure locale')}</span>{expiry.seconds == null ? <strong>—</strong> : <time dateTime={profile.credentialExpiresAt}>{osmoseDate(profile.credentialExpiresAt, locale, 'local')}</time>}</div>
      <div className={styles.expiryTimer}><span className={styles.expirySignalLabel} role="status" aria-live="polite" aria-atomic="true">{expirySignal}</span>{expiry.clock && <strong role="timer" aria-live="off" aria-label={`${t('Time until JWT expiry', 'Temps avant expiration du JWT')} · ${expiry.clock}`} className={styles.countdown}>{expiry.clock}</strong>}</div>
      <button className={expiry.tone === 'critical' ? 'btn-danger' : 'btn-neutral'} type="button" disabled={frozen} aria-expanded={credentialEditor} aria-controls={`${market}-credential-editor`} onClick={() => { if (!selectSection('overview')) return; setCredentialEditor(previous => section === 'overview' ? !previous : true); setJwt(''); }}>{credentialEditor ? t('Cancel replacement', 'Annuler le remplacement') : t('Replace credential', 'Remplacer l’identifiant')}</button>
    </div>
    <CredentialReminders key={market} market={market} active={active && !denied} />
    <div className={styles.sectionTabs} role="tablist" aria-label={t('Market settings sections', 'Sections du marché')}>
      {tabs.map(([key, en, french]) => <button key={key} type="button" role="tab" id={`${market}-tab-${key}`} aria-controls={`${market}-panel-${key}`} aria-selected={section === key} tabIndex={section === key ? 0 : -1} onClick={() => selectSection(key)} onKeyDown={tabKey}>{t(en, french)}{key === 'accounts' && <span className={styles.tabCount}>{Object.keys(draft.accountOverrides).length}</span>}</button>)}
    </div>
    {error && <div className={styles.error} role="alert">{error}</div>}{info && <div className={styles.success} role="status">{info}</div>}
    {denied && <div className={styles.error}>{t('Access denied. Refresh your admin session before continuing.', 'Accès refusé. Actualisez votre session administrateur.')}</div>}
    {market === 'CD' && <details className={styles.inlineWarning}><summary>{t('DRC live renewals await verification', 'Renouvellements réels en RDC à vérifier')}</summary><p>{t('DRC live renewal acknowledgement and confirmation still need verification. Keep automation off until acceptance is complete.', 'L’accusé de réception et la confirmation des renouvellements réels en RDC restent à vérifier. Gardez l’automatisation désactivée avant validation.')}</p></details>}
    {(review || reload) && <section className={`${styles.panel} ${styles.stack}`} aria-label={t('Review changed configuration', 'Vérifier la configuration modifiée')}><h2>{t('Review before saving again', 'Vérifiez avant de réenregistrer')}</h2><p className={styles.muted}>{t('Your draft is retained. Reload the saved profile, compare changes, then choose which settings to keep. No automatic retry is made.', 'Votre brouillon est conservé. Actualisez le profil enregistré, comparez les changements, puis choisissez les réglages à conserver. Aucune nouvelle tentative automatique.')}</p>
      {reload ? <button className="btn-neutral" type="button" disabled={frozen} onClick={refresh}>{t('Load latest settings for comparison', 'Charger les réglages récents pour comparaison')}</button> : <><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t('Field', 'Champ')}</th><th>{t('Latest saved', 'Dernière valeur enregistrée')}</th><th>{t('Your draft', 'Votre brouillon')}</th></tr></thead><tbody>{changed.map(key => <tr key={key}><td>{key}</td><td>{JSON.stringify(profile.settings[key])}</td><td>{JSON.stringify(current[key])}</td></tr>)}</tbody></table></div><div className={styles.actions}><button className="btn-neutral" disabled={frozen} onClick={() => reset(profile)}>{t('Use latest saved settings', 'Utiliser les réglages enregistrés')}</button><button className="btn-neutral" disabled={frozen} onClick={() => { setVersion(profile.version); setReview(false); }}>{t('I reviewed the changes · keep my draft', 'Changements vérifiés · conserver mon brouillon')}</button></div></>}
    </section>}
    <div id={`${market}-panel-overview`} className={styles.stack} role="tabpanel" aria-labelledby={`${market}-tab-overview`} hidden={section !== 'overview'}>
      <div className={styles.overviewGrid}>
        <section className={`${styles.panel} ${styles.overviewCard}`}><h2>{t('Automation', 'Automatisation')}</h2>
          <fieldset disabled={frozen}><label className={styles.field}>{t('Market default', 'Choix par défaut du marché')}<select form={settingsForm} aria-label="Market default" value={draft.enabled ? 'true' : 'false'} onChange={event => edit('enabled', event.target.value === 'true')}><option value="false">{t('Keep manual handling', 'Conserver le traitement manuel')}</option><option value="true">{t('Use OSMOSE', 'Utiliser OSMOSE')}</option></select></label></fieldset>
          <button type="button" className={styles.summaryRow} onClick={() => selectSection('accounts')}><span>{t('Account exceptions', 'Exceptions par compte')}</span><span>{Object.keys(draft.accountOverrides).length} →</span></button>
          {!draft.enabled && trueOverrides > 0 && <p className={styles.notice}>{trueOverrides} {t('account exception(s) still enable OSMOSE while the market default is off.', 'exception(s) de compte activent encore OSMOSE malgré le choix manuel par défaut.')}</p>}
          <details className={styles.help}><summary>{t('How routing works', 'Fonctionnement du routage')}</summary><p>{t('Account exception → market default. The server master switch and fulfillment checks still apply.', 'Exception du compte → choix du marché. Le commutateur serveur et les contrôles de traitement s’appliquent toujours.')}</p><p>{t('Routing changes affect new work. They do not resubmit old manual payments, cancel orders or refund money.', 'Le routage concerne les nouveaux traitements. Il ne relance pas les paiements manuels, n’annule aucune commande et ne rembourse aucun montant.')}</p></details>
        </section>
        <section className={`${styles.panel} ${styles.overviewCard}`}><div className={styles.heading}><h2>{t('Provider credential', 'Identifiant prestataire')}</h2><span className={`${styles.credentialState} ${expiry.tone === 'normal' ? styles.present : styles.attention}`}><span aria-hidden="true" />{credentialLabel}</span></div>
          <div className={styles.actions}><button className="btn-neutral" type="button" disabled={frozen || now < cooldown} onClick={checkAccess}>{busy === 'check' ? t('Checking…', 'Contrôle…') : now < cooldown ? `${t('Wait', 'Attendez')} ${Math.ceil((cooldown - now) / 1000)}s` : t('Check provider access', 'Contrôler l’accès prestataire')}</button></div>
          {credentialEditor && <form id={`${market}-credential-editor`} data-osmose-form="credentials" onSubmit={rotate} className={`${styles.credentialEditor} ${styles.stack}`}>
            <div id={`${market}-credential-country`} className={styles.credentialMarket}><Image className={styles.marketFlag} src={`/flags/${market.toLowerCase()}.svg`} alt="" width={32} height={24} unoptimized /><strong>{t('JWT for', 'JWT pour')} Canal+ {market === 'RW' ? 'Rwanda' : t('DR Congo', 'RD Congo')}</strong><span className={styles.marketCode}>{market}</span></div>
            <label className={styles.field}>{t('Replacement JWT · raw token only', 'JWT de remplacement · jeton brut uniquement')}<input type="password" autoFocus aria-label="Replacement JWT" aria-describedby={`${market}-credential-country`} autoComplete="new-password" spellCheck={false} maxLength={16000} value={jwt} disabled={frozen} onChange={event => setJwt(event.target.value)} /><small>{t('Write only. Not saved in browser storage. Valid for more than 60 seconds and at most 24 hours.', 'Écriture uniquement. Aucun stockage dans le navigateur. Validité supérieure à 60 secondes et au plus 24 heures.')}</small></label><div><button className="btn-primary" type="submit" disabled={frozen || reload || !jwt}>{busy === 'credentials' ? t('Replacing…', 'Remplacement…') : t('Save credential', 'Enregistrer l’identifiant')}</button></div>
          </form>}
          {checkError && <div className={styles.error} role="alert">{checkError}</div>}
          {check && <div className={styles.stack}><p className={check.simulated ? styles.notice : styles.success} role="status">{check.simulated ? t('Simulated access check · no live connectivity verified.', 'Contrôle simulé · aucune connexion réelle vérifiée.') : t('Live sale-device access check succeeded.', 'Contrôle réel d’accès au dispositif de vente réussi.')}</p><details className={styles.help}><summary>{t('Access-check response', 'Réponse du contrôle d’accès')}</summary><pre className={styles.raw}>{JSON.stringify(check.provider, null, 2)}</pre></details></div>}
          <details className={styles.help}><summary>{t('Credential details & rules', 'Détails et règles de l’identifiant')}</summary><OsmoseFacts rows={[[t('Last access check', 'Dernier contrôle d’accès'), osmoseDate(profile.lastCheckedAt, locale)]]} /><p>{t('Credential presence and local expiry are not proof of provider access. This read-only check does not submit a renewal or verify every payment permission.', 'La présence du jeton et son expiration locale ne prouvent pas l’accès. Ce contrôle en lecture seule ne soumet aucun renouvellement et ne vérifie pas toutes les autorisations de paiement.')}</p></details>
        </section>
      </div>
      <BrowserTokenSync market={market} active={active && !denied && section === 'overview'} profile={profile} navigationGuard={leaveGuard} blocked={frozen}
        onCredentialSync={() => { pendingCredentialRefresh.current = true; setSyncRevision(previous => previous + 1); }}
        onEditCredential={() => { if (selectSection('overview')) { setCredentialEditor(true); setJwt(''); } }} onEditProfile={() => selectSection('provider')} />
    </div>
    <div id={`${market}-panel-accounts`} role="tabpanel" aria-labelledby={`${market}-tab-accounts`} hidden={section !== 'accounts'}>
      <section className={`${styles.panel} ${styles.stack}`}><div className={styles.heading}><h2>{t('Account exceptions', 'Exceptions par compte')}</h2><span className={styles.profileMeta}>{t('Overrides the market default', 'Prioritaires sur le choix du marché')}</span></div>
        {!draft.enabled && trueOverrides > 0 && <p className={styles.notice}>{trueOverrides} {t('account exception(s) still enable OSMOSE while the market default is off.', 'exception(s) de compte activent encore OSMOSE malgré le choix manuel par défaut.')}</p>}
        <fieldset disabled={frozen}>
          {Object.entries(draft.accountOverrides).map(([id, value]) => <div className={styles.override} key={id}><Link href={`/dashboard/accounts/accounts/${id}`}>#{id}</Link><select form={settingsForm} aria-label={`Account ${id} decision`} value={String(value)} onChange={event => override(id, event.target.value)}><option value="">{t('Follow market default', 'Suivre le choix du marché')}</option><option value="true">{t('Use OSMOSE', 'Utiliser OSMOSE')}</option><option value="false">{t('Keep manual handling', 'Conserver le traitement manuel')}</option></select><button type="button" className="btn-neutral" onClick={() => override(id, '')}>{t('Remove', 'Retirer')}</button></div>)}
          {!Object.keys(draft.accountOverrides).length && <p className={styles.muted}>{t('No exceptions. All accounts follow the market default.', 'Aucune exception. Tous les comptes suivent le choix du marché.')}</p>}
          <div className={styles.add}><label className={styles.field}>{t('Account ID', 'Identifiant du compte')}<input inputMode="numeric" aria-label="Account ID" value={account} onChange={event => setAccount(event.target.value)} /></label><label className={styles.field}>{t('Decision', 'Décision')}<select aria-label="New account decision" value={decision} onChange={event => setDecision(event.target.value)}><option value="false">{t('Keep manual handling', 'Conserver le traitement manuel')}</option><option value="true">{t('Use OSMOSE', 'Utiliser OSMOSE')}</option><option value="">{t('Follow market default', 'Suivre le choix du marché')}</option></select></label><button type="button" className="btn-neutral" onClick={addOverride}>{t('Apply to draft', 'Appliquer au brouillon')}</button></div>
        </fieldset>
      </section>
    </div>
    <div id={`${market}-panel-provider`} role="tabpanel" aria-labelledby={`${market}-tab-provider`} hidden={section !== 'provider'}>
      <section className={`${styles.panel} ${styles.stack}`}><h2>{t('Provider settings & identifier formats', 'Réglages prestataire et formats d’identifiants')}</h2><fieldset disabled={frozen} className={styles.grid}>
        {Object.entries(labels).map(([key, names]) => <label key={key} className={styles.field}>{t(...names)}<input form={settingsForm} aria-label={key} value={draft[key]} maxLength={key === 'timeZone' ? 100 : 64} onChange={event => edit(key, event.target.value)} /></label>)}
        <label className={styles.field}>{t('Country code', 'Code pays')}<input form={settingsForm} aria-label="countryCode" readOnly value={draft.countryCode} /></label>
        <label className={styles.field}>{t('Provider currency', 'Devise prestataire')}<select form={settingsForm} aria-label="providerCurrency" value={draft.providerCurrency} onChange={event => edit('providerCurrency', event.target.value)}>{(market === 'RW' ? ['RWF'] : ['CDF', 'USD']).map(value => <option key={value}>{value}</option>)}</select></label>
        {listKeys.map(key => <label key={key} className={styles.field}>{key === 'contextFilterIds' ? t('Context filter IDs', 'Identifiants de filtre de contexte') : key === 'personIdLengths' ? t('Verified person ID lengths', 'Longueurs vérifiées des identifiants personne') : t('Verified equipment ID lengths', 'Longueurs vérifiées des identifiants équipement')}<input form={settingsForm} aria-label={key} value={texts[key]} onChange={event => { setTexts(previous => ({ ...previous, [key]: event.target.value })); setInfo(''); }} /></label>)}
      </fieldset><details className={styles.help}><summary>{t('Provider field guidance', 'Guide des champs prestataire')}</summary><p>{t('Use verified operator-account values. Provider country ID is not an ISO country number. No values are copied between markets.', 'Utilisez les valeurs vérifiées du compte opérateur. L’identifiant pays prestataire n’est pas un code ISO numérique. Aucune valeur n’est copiée entre marchés.')}</p><p>{market === 'CD' ? t('DRC client input is a 14-digit decoder number only. Keep person ID lengths empty and equipment ID lengths at 14 unless another input format has been verified. Internal person IDs returned by lookup are not client inputs.', 'En RDC, le client saisit uniquement un numéro de décodeur à 14 chiffres. Gardez les longueurs de personne vides et celle du décodeur à 14, sauf vérification d’un autre format. Les identifiants internes retournés ne sont pas des saisies client.') : t('Rwanda supports an 8-digit subscriber ID or a 14-digit decoder number.', 'Le Rwanda accepte un identifiant abonné à 8 chiffres ou un numéro de décodeur à 14 chiffres.')}</p><p>{t('Context filter IDs: comma-separated provider IDs. Identifier lengths: comma-separated, 1–18. Blank means unsupported; lists must not overlap.', 'Filtres de contexte : identifiants séparés par des virgules. Longueurs d’identifiants : séparées par des virgules, 1–18. Vide signifie non pris en charge ; aucun chevauchement.')}</p></details></section>
    </div>
    <div id={`${market}-panel-catalogue`} role="tabpanel" aria-labelledby={`${market}-tab-catalogue`} hidden={section !== 'catalogue'}><Mappings market={market} active={active && !denied && section === 'catalogue'} /></div>
    <form id={settingsForm} className={styles.settingsSubmit} data-osmose-form="settings" onSubmit={save}>
      <footer className={styles.draftBar} hidden={!dirty && !review && !reload}><div><strong>{dirty ? t('Unsaved market settings', 'Réglages du marché non enregistrés') : t('Saved market settings', 'Réglages du marché enregistrés')}</strong><small>{t('Saves automation, account exceptions and all provider settings together.', 'Enregistre ensemble automatisation, exceptions et tous les réglages prestataire.')}</small></div><div className={styles.actions}><button type="button" className="btn-neutral" disabled={frozen || reload || !dirty} onClick={() => reset(profile)}>{t('Discard draft', 'Annuler le brouillon')}</button><button type="submit" className="btn-primary" disabled={frozen || review || reload || !dirty}>{busy === 'settings' ? t('Saving…', 'Enregistrement…') : t('Save market settings', 'Enregistrer le marché')}</button></div></footer>
    </form>
    <details className={styles.help}><summary>{t('About this integration', 'À propos de cette intégration')}</summary><p>{t('Manage automatic fulfillment independently for Rwanda and DR Congo.', 'Gérez séparément le traitement automatique au Rwanda et en RD Congo.')} · ADMIN / SUPER_ADMIN</p><p>{t('Use Manual TV fulfillment for operational reconciliation. Saving this configuration never activates historical payments. The runtime master switch is managed on the server and is not reported here.', 'Utilisez Activation TV manuelle pour le rapprochement opérationnel. Enregistrer cette configuration n’active jamais les anciens paiements. Le commutateur global est géré sur le serveur et n’est pas affiché ici.')} <Link href="/dashboard/bills/manual-tv">{t('Open manual queue →', 'Ouvrir la file manuelle →')}</Link></p></details>
  </div>;
}
