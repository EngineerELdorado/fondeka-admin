'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { CountrySelect } from '@/components/CountrySelect';
import { api } from '@/lib/api';
import { crossBorderDestinations, destinationChoice, destinationPayload, destinationCountryOverrides } from '@/lib/cross-border-destinations';
import styles from './CrossBorderTransactionsPanel.module.css';

const uncertain = error => !Number.isInteger(error?.status) || error.status >= 500 || error.status === 408;
const identity = session => {
  const access = session?.tokens?.accessToken?.payload || {}, id = session?.tokens?.idToken?.payload || {};
  const groups = [access['cognito:groups'], access.groups, id['cognito:groups'], id.groups].flatMap(value => Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []).map(value => String(value).trim().toUpperCase());
  return { owner: JSON.stringify([access.sub || id.sub || '', groups]), canWrite: groups.some(value => ['ADMIN', 'SUPER_ADMIN'].includes(value)) };
};
const useCopy = () => {
  const { locale } = useLocale();
  const fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en;
  return { locale, t, name: row => `${fr ? row.nameFr : row.nameEn} (${row.countryCode})`, choice: value => value === 'allow' ? t('Allow', 'Autoriser') : value === 'deny' ? t('Do not allow this exception', 'Ne pas autoriser cette exception') : t('Inherit', 'Hériter') };
};
const Choices = ({ copy }) => <><option value="inherit">{copy.choice('inherit')}</option><option value="allow">{copy.choice('allow')}</option><option value="deny">{copy.choice('deny')}</option></>;

export default function CrossBorderDestinationsPanel({ accountId = null } = {}) {
  const { session } = useAuth(), copy = useCopy(), { t, name, choice } = copy;
  const { owner, canWrite } = identity(session), account = accountId !== null;
  const scope = JSON.stringify([owner, accountId]);
  const [expanded, setExpanded] = useState(false), [snapshot, setSnapshot] = useState({ scope: '', rows: null });
  const [code, setCode] = useState(''), [draft, setDraft] = useState('inherit'), [busy, setBusy] = useState('');
  const [error, setError] = useState(''), [info, setInfo] = useState(''), [ready, setReady] = useState(false), [denied, setDenied] = useState(false), [countryOpen, setCountryOpen] = useState(false);
  const mounted = useRef(false), active = useRef(scope), sequence = useRef(0), lock = useRef(false), verified = useRef(false), controller = useRef(null), selectedCode = useRef(code);
  active.current = scope; selectedCode.current = code;
  const rows = snapshot.scope === scope ? snapshot.rows : null;
  const selected = rows?.find(row => row.countryCode === code);
  const read = useCallback(async signal => crossBorderDestinations(accountId === null ? await api.featureFlags.crossBorderDestinations({ signal }) : await api.featureFlags.accountCrossBorderDestinations(accountId, { signal }), accountId !== null), [accountId]);
  const load = useCallback(async () => {
    if (!mounted.current || active.current !== scope || lock.current) return;
    lock.current = true; verified.current = false; const request = ++sequence.current;
    const abort = new AbortController(); controller.current?.abort(); controller.current = abort;
    const current = () => mounted.current && active.current === scope && request === sequence.current;
    setBusy('loading'); setReady(false); setError(''); setInfo('');
    try {
      const next = await read(abort.signal);
      if (current()) { setSnapshot({ scope, rows: next }); setDraft(destinationChoice(next.find(row => row.countryCode === selectedCode.current)?.enabled)); verified.current = true; setReady(true); setDenied(false); }
    } catch (failure) { if (current()) setError(failure.message || 'Destination settings are unavailable.'); }
    finally { if (current()) { lock.current = false; setBusy(''); } }
  }, [scope, read]);
  useEffect(() => {
    const requests = sequence;
    mounted.current = true; lock.current = false; verified.current = false;
    setSnapshot({ scope, rows: null }); setCode(''); setDraft('inherit'); setReady(false); setDenied(false); setCountryOpen(false); setError(''); setInfo('');
    return () => { mounted.current = false; ++requests.current; controller.current?.abort(); };
  }, [scope]);
  useEffect(() => {
    if (expanded) void load();
    else { ++sequence.current; controller.current?.abort(); lock.current = false; verified.current = false; setReady(false); setBusy(''); }
  }, [expanded, load]);

  const save = async () => {
    if (!mounted.current || active.current !== scope || lock.current || !verified.current || !canWrite || denied || !selected || draft === destinationChoice(selected.enabled)) return;
    let payload;
    try { payload = destinationPayload(draft); } catch (failure) { setError(failure.message); return; }
    const target = selected, expected = payload?.enabled ?? null, request = ++sequence.current;
    const current = () => mounted.current && active.current === scope && request === sequence.current;
    lock.current = true; setBusy('saving'); setError(''); setInfo('');
    let accepted = false;
    const refresh = async () => {
      const next = await read();
      if (current()) {
        const row = next.find(row => row.countryCode === target.countryCode);
        if (!row) throw new Error('The saved destination is missing from the response.');
        setSnapshot({ scope, rows: next }); setDraft(destinationChoice(row.enabled)); verified.current = true; setReady(true);
        if (row.enabled === expected) setInfo(t('Destination setting confirmed.', 'Réglage de destination confirmé.'));
        else setError(t('The current setting differs from your request. Review it before saving again.', 'Le réglage actuel diffère de votre demande. Vérifiez-le avant de réenregistrer.'));
      }
    };
    try {
      if (account) {
        if (payload === null) await api.featureFlags.removeOverride(target.featureFlagKey, accountId);
        else await api.featureFlags.upsertOverride(target.featureFlagKey, accountId, payload);
      } else if (payload === null) await api.featureFlags.remove(target.featureFlagKey);
      else await api.featureFlags.update(target.featureFlagKey, payload);
      accepted = true;
      if (!current()) return;
      setBusy('checking'); await refresh();
    } catch (failure) {
      if (!current()) return;
      if (!accepted && uncertain(failure)) {
        setBusy('checking'); verified.current = false; setReady(false);
        try { await refresh(); } catch (readError) { if (current()) { verified.current = false; setReady(false); setError(t('Outcome unknown. Refresh destinations before making another change.', 'Résultat inconnu. Actualisez les destinations avant toute autre modification.')); } }
      } else {
        if (accepted) { verified.current = false; setReady(false); }
        if ([401, 403].includes(failure.status)) setDenied(true);
        setError(`${accepted ? t('Update accepted, but verification failed. Refresh before continuing. ', 'Modification acceptée, mais vérification impossible. Actualisez avant de continuer. ') : ''}${failure.message || ''}`);
      }
    } finally { if (current()) { lock.current = false; setBusy(''); } }
  };
  const disabled = Boolean(busy) || !ready || !canWrite || denied;
  const effective = row => account ? row.effectiveEnabled : row.effectiveGlobalEnabled;
  const source = row => row.source === 'ACCOUNT' ? t('Account override', 'Exception du compte') : row.source === 'COUNTRY' ? t('Account-country setting', 'Réglage du pays du compte') : row.source === 'GLOBAL' ? t('Global destination setting', 'Réglage global de destination') : t('Default: no exception', 'Par défaut : aucune exception');
  const configured = rows?.filter(row => row.enabled !== null || effective(row)) || [];
  const allowedCount = rows?.filter(effective).length || 0;
  return <details id={account ? 'account-international-destinations' : 'international-destinations'} className={`card ${styles.destinations}`} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary><strong>{t('Allowed international destinations', 'Destinations internationales autorisées')}</strong>{ready && <small>{allowedCount} {t(allowedCount === 1 ? 'exception allowed' : 'exceptions allowed', allowedCount === 1 ? 'exception autorisée' : 'exceptions autorisées')}</small>}</summary>
    {expanded && <div className={styles.destinationBody}>
      <div className={styles.header}><p className={styles.help}>{account ? t(`Account ${accountId} · Destination exceptions only`, `Compte ${accountId} · Exceptions de destination uniquement`) : t('Global destination exceptions', 'Exceptions globales de destination')}</p><button className="btn-neutral btn-sm" type="button" disabled={Boolean(busy)} onClick={() => void load()}>{t('Refresh destinations', 'Actualiser les destinations')}</button></div>
      <p className={styles.help}>{t('An exception can allow this destination while unrestricted international permission is off. Removing an exception does not block a permission already allowed by the general or action policy.', 'Une exception peut autoriser cette destination lorsque l’autorisation internationale générale est désactivée. Retirer l’exception ne bloque pas une autorisation déjà accordée par la politique générale ou par opération.')}</p>
      {busy && <p role="status">{busy === 'saving' ? t('Saving…', 'Enregistrement…') : busy === 'checking' ? t('Checking saved destinations…', 'Vérification des destinations enregistrées…') : t('Loading destinations…', 'Chargement des destinations…')}</p>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}{info && <div className="alert alert-success" role="status">{info}</div>}
      {!canWrite && <p className={styles.help}>{t('Read only. ADMIN and SUPER_ADMIN can change destination settings.', 'Lecture seule. ADMIN et SUPER_ADMIN peuvent modifier les destinations.')}</p>}
      {ready && <>
        <label className={styles.field}>{t('Destination country', 'Pays de destination')}<CountrySelect aria-label={t('Destination country', 'Pays de destination')} records={rows.map(row => ({ cca2: row.countryCode, name: name(row) }))} disabled={Boolean(busy)} value={code} onChange={event => {
          if (lock.current) return;
          const value = event.target.value; setCode(value); setDraft(destinationChoice(rows.find(row => row.countryCode === value)?.enabled)); setError(''); setInfo('');
        }}><option value="">{t('Choose a destination', 'Choisir une destination')}</option>{[...rows].sort((a, b) => name(a).localeCompare(name(b), copy.locale)).map(row => <option key={row.countryCode} value={row.countryCode}>{name(row)}</option>)}</CountrySelect></label>
        {selected && <div className={styles.destinationSelection}>
          <strong>{name(selected)}</strong><span>{effective(selected) ? t('Destination exception allowed', 'Exception de destination autorisée') : t('No destination exception', 'Aucune exception de destination')}</span>
          {account && <small>{t('Source', 'Source')} · {source(selected)}</small>}
          <small>{t('Saved choice', 'Choix enregistré')} · {choice(destinationChoice(selected.enabled))}</small>
          {canWrite && <div className={styles.fields}><label className={styles.field}>{account ? t('Account destination choice', 'Choix de destination du compte') : t('Global destination choice', 'Choix global de destination')}<select aria-label={account ? t('Account destination choice', 'Choix de destination du compte') : t('Global destination choice', 'Choix global de destination')} value={draft} disabled={disabled} onChange={event => { if (!lock.current) setDraft(event.target.value); }}><Choices copy={copy} /></select></label><button className="btn-primary btn-sm" type="button" disabled={disabled || draft === destinationChoice(selected.enabled)} onClick={() => void save()}>{t('Save destination choice', 'Enregistrer la destination')}</button></div>}
          {!account && <details className={styles.section} onToggle={event => { if (event.currentTarget === event.target) setCountryOpen(event.currentTarget.open); }}><summary>{t('Exceptions by account country', 'Exceptions par pays du compte')}</summary>{countryOpen && <DestinationCountryOverrides key={`${scope}:${code}`} destination={selected} countries={rows} />}</details>}
        </div>}
        <details className={styles.section}><summary>{t('Configured and inherited exceptions', 'Exceptions configurées et héritées')} ({configured.length})</summary><div className={styles.destinationList}>{configured.map(row => <button key={row.countryCode} type="button" disabled={Boolean(busy)} onClick={() => { if (!lock.current) { setCode(row.countryCode); setDraft(destinationChoice(row.enabled)); setInfo(''); setError(''); } }}><strong>{name(row)}</strong><span>{choice(destinationChoice(row.enabled))} · {effective(row) ? t('Exception allowed', 'Exception autorisée') : t('No exception', 'Aucune exception')}</span></button>)}</div>{!configured.length && <p className={styles.help}>{t('No explicit or inherited destination exceptions.', 'Aucune exception de destination explicite ou héritée.')}</p>}</details>
        {!rows.length && <p>{t('No destinations were returned by the server.', 'Le serveur n’a retourné aucune destination.')}</p>}
      </>}
      <details className={styles.section}><summary>{t('How destination rules work', 'Fonctionnement des destinations')}</summary><p className={styles.help}>{t('Transfers use the recipient account’s country. Mobile Money payouts use the payment method’s country; collections use the receiving Fondeka account’s country. Transfers still require both participants’ policies to permit the same destination. Provider routes, API rollout countries and all other eligibility checks still apply. The country list does not certify provider or regulatory availability.', 'Les transferts utilisent le pays du destinataire. Les retraits Mobile Money utilisent le pays du moyen de paiement ; les encaissements utilisent le pays du compte Fondeka receveur. Les politiques des deux participants doivent toujours autoriser la même destination. Les routes prestataires, pays de déploiement API et autres contrôles restent applicables. La liste ne certifie pas la disponibilité des prestataires ni les autorisations réglementaires.')}</p></details>
    </div>}
  </details>;
}

export function DestinationCountryOverrides({ destination, countries }) {
  const { session } = useAuth(), copy = useCopy(), { t, name, choice } = copy;
  const { owner, canWrite } = identity(session), scope = `${owner}:${destination.featureFlagKey}`;
  const [rows, setRows] = useState(null), [country, setCountry] = useState(''), [draft, setDraft] = useState('inherit');
  const [busy, setBusy] = useState(true), [error, setError] = useState(''), [info, setInfo] = useState(''), [denied, setDenied] = useState(false);
  const active = useRef(scope), mounted = useRef(false), lock = useRef(false), verified = useRef(false), sequence = useRef(0), controller = useRef(null); active.current = scope;
  const read = useCallback(async signal => destinationCountryOverrides(await api.featureFlags.listCountryOverrides(destination.featureFlagKey, { signal }), destination.featureFlagKey), [destination.featureFlagKey]);
  const load = useCallback(async () => {
    if (!mounted.current || active.current !== scope || lock.current) return;
    lock.current = true; verified.current = false; const request = ++sequence.current;
    const abort = new AbortController(); controller.current?.abort(); controller.current = abort;
    const current = () => mounted.current && active.current === scope && request === sequence.current;
    setBusy(true); setError(''); setInfo('');
    try { const next = await read(abort.signal); if (current()) { setRows(next); verified.current = true; setDenied(false); } }
    catch (failure) { if (current()) { setRows(null); setError(failure.message); } }
    finally { if (current()) { lock.current = false; setBusy(false); } }
  }, [read, scope]);
  useEffect(() => {
    const requests = sequence; mounted.current = true; lock.current = false; setRows(null); setCountry(''); setDraft('inherit'); void load();
    return () => { mounted.current = false; ++requests.current; controller.current?.abort(); };
  }, [load]);
  const save = async () => {
    if (!mounted.current || active.current !== scope || lock.current || !verified.current || !canWrite || denied || !countries.some(row => row.countryCode === country)) return;
    let payload;
    try { payload = destinationPayload(draft); } catch (failure) { setError(failure.message); return; }
    if (draft === destinationChoice(rows.find(row => row.countryCode === country)?.enabled)) return;
    lock.current = true; setBusy(true); setError(''); setInfo(''); const request = ++sequence.current;
    const current = () => mounted.current && active.current === scope && request === sequence.current;
    let accepted = false;
    const refresh = async () => {
      const next = await read();
      if (current()) { const saved = destinationChoice(next.find(row => row.countryCode === country)?.enabled); setRows(next); setDraft(saved); verified.current = true; if (saved === destinationChoice(payload?.enabled)) setInfo(t('Country choice confirmed.', 'Choix du pays confirmé.')); else setError(t('The current choice differs. Review before saving again.', 'Le choix actuel diffère. Vérifiez-le avant de réenregistrer.')); }
    };
    try {
      if (payload === null) await api.featureFlags.removeCountryOverride(destination.featureFlagKey, country);
      else await api.featureFlags.upsertCountryOverride(destination.featureFlagKey, country, payload);
      accepted = true; if (current()) await refresh();
    } catch (failure) {
      if (!current()) return;
      if (!accepted && uncertain(failure)) { verified.current = false; try { await refresh(); } catch { if (current()) { setRows(null); setError(t('Outcome unknown. Refresh country choices before continuing.', 'Résultat inconnu. Actualisez les choix des pays avant de continuer.')); } } }
      else { if (accepted) { verified.current = false; setRows(null); } if ([401, 403].includes(failure.status)) setDenied(true); setError(failure.message); }
    } finally { if (current()) { lock.current = false; setBusy(false); } }
  };
  return <div className={styles.destinationCountryEditor}>
    <p className={styles.help}>{t(`Destination: ${name(destination)}. This choice applies to accounts registered in the country below. This country selector does not change the destination.`, `Destination : ${name(destination)}. Ce choix s’applique aux comptes enregistrés dans le pays ci-dessous. Ce sélecteur ne change pas la destination.`)}</p>
    {error && <div role="alert">{error}</div>}{info && <p role="status">{info}</p>}{busy && <p role="status">{t('Reading or saving country choices…', 'Lecture ou enregistrement des choix des pays…')}</p>}
    <button className="btn-neutral btn-sm" type="button" disabled={busy} onClick={() => void load()}>{t('Refresh country choices', 'Actualiser les choix des pays')}</button>
    {rows && <><label className={styles.field}>{t('Accounts registered in', 'Comptes enregistrés dans')}<CountrySelect aria-label={t('Accounts registered in', 'Comptes enregistrés dans')} records={countries.map(row => ({ cca2: row.countryCode, name: name(row) }))} value={country} disabled={busy} onChange={event => { if (!lock.current) { setCountry(event.target.value); setDraft(destinationChoice(rows.find(row => row.countryCode === event.target.value)?.enabled)); setInfo(''); setError(''); } }}><option value="">{t('Choose account country', 'Choisir le pays du compte')}</option>{countries.map(row => <option key={row.countryCode} value={row.countryCode}>{name(row)}</option>)}</CountrySelect></label>
      {country && <><small>{t('Saved choice', 'Choix enregistré')} · {choice(destinationChoice(rows.find(row => row.countryCode === country)?.enabled))}</small>{canWrite && <div className={styles.fields}><label className={styles.field}>{t('Account-country destination choice', 'Choix de destination du pays du compte')}<select aria-label={t('Account-country destination choice', 'Choix de destination du pays du compte')} disabled={busy || denied} value={draft} onChange={event => { if (!lock.current) setDraft(event.target.value); }}><Choices copy={copy} /></select></label><button className="btn-primary btn-sm" type="button" disabled={busy || denied || draft === destinationChoice(rows.find(row => row.countryCode === country)?.enabled)} onClick={() => void save()}>{t('Save country exception', 'Enregistrer l’exception du pays')}</button></div>}</>}
    </>}
  </div>;
}
