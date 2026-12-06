'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { CountrySelect } from '@/components/CountrySelect';
import { DataTable } from '@/components/DataTable';
import { api } from '@/lib/api';
import { CROSS_BORDER_FLAG_KEY, crossBorderActions, crossBorderChoice, crossBorderPayload, crossBorderSettings, crossBorderTarget } from '@/lib/cross-border-policy';
import styles from './CrossBorderTransactionsPanel.module.css';

export { CROSS_BORDER_FLAG_KEY } from '@/lib/cross-border-policy';

const COPY = {
  en: {
    title: 'Allow international transactions', description: 'Set the general country permission for Fondeka transfers and Mobile Money collections and payouts.',
    allow: 'Allow', domestic: 'Domestic only', inherit: 'Inherit', unavailable: 'Unavailable', loading: 'Loading…', saving: 'Saving…',
    global: 'Global default', globalChoice: 'Default permission', saveGlobal: 'Save global default', refresh: 'Refresh policy', retry: 'Retry policy',
    countries: 'Country overrides', country: 'Account country', countryChoice: 'Country permission', saveCountry: 'Save country choice',
    accounts: 'Account overrides', findBy: 'Find account by', accountId: 'Account ID', email: 'Account email', accountChoice: 'Account permission', saveAccount: 'Save account choice',
    savedChoice: 'Saved choice', saved: 'International transaction policy saved.', removed: 'Override removed. Inherited settings apply.',
    noCountries: 'No country overrides. Each country follows the global default.', noAccounts: 'No account overrides. Accounts follow their country, then the global default.',
    existingCountries: 'Existing country overrides', existingAccounts: 'Existing account overrides', edit: 'Edit', remove: 'Restore inheritance', actions: 'Actions', permission: 'Permission',
    precedence: 'Account override → account country override → global default. Without a configured global value, cross-border transactions are allowed.',
    countryHelp: 'A country choice applies to accounts registered there. An explicit account choice takes precedence.',
    accountHelp: 'Inherit removes the account override and uses its country policy, then the global default.',
    scope: 'Domestic only keeps same-country operations available. Destination exceptions can allow specific international payments. Both accounts must permit a cross-border transfer. Bank and crypto rails have separate controls.',
    readOnly: 'Read only. ADMIN and SUPER_ADMIN can change this policy.',
    failed: 'Unable to load or save the cross-border policy.', reload: 'Refresh the saved policy before making another change.',
    uncertain: 'The save outcome could not be confirmed. The current policy has been reloaded; review it before saving again.',
    accepted: 'The update was accepted, but the saved policy could not be refreshed.',
    validation: 'Check the selected country, account and permission.',
    actionGlobal: 'Global action setting', effectiveGlobal: 'Effective global permission', actionChoice: 'Action permission', saveAction: 'Save action setting',
    actionDescription: 'Country permission for this action. Other eligibility, payment-method and account restrictions still apply.',
    actionPrecedence: 'Account action → account general → country action → country general → global action → global general → allowed by default.',
    actionCountryHelp: 'Inherit removes this action’s country choice. An account setting still takes precedence; otherwise the country’s general choice applies before global settings.',
    actionAccountHelp: 'Inherit removes this action’s account choice. The account’s general choice applies next, before country and global settings.',
    actionScope: 'The effective global permission is not an account’s authorization. Domestic only permits same-country operations; it does not disable the action. Destination exceptions can allow specific international payments.',
    noActionCountries: 'No explicit country choices for this action.', noActionAccounts: 'No explicit account choices for this action.'
  },
  fr: {
    title: 'Autoriser les transactions internationales', description: 'Définir l’autorisation générale par pays des transferts Fondeka, encaissements et retraits Mobile Money.',
    allow: 'Autoriser', domestic: 'Opérations nationales uniquement', inherit: 'Hériter', unavailable: 'Indisponible', loading: 'Chargement…', saving: 'Enregistrement…',
    global: 'Valeur globale', globalChoice: 'Autorisation par défaut', saveGlobal: 'Enregistrer la valeur globale', refresh: 'Actualiser la politique', retry: 'Réessayer',
    countries: 'Exceptions par pays', country: 'Pays du compte', countryChoice: 'Autorisation du pays', saveCountry: 'Enregistrer le choix du pays',
    accounts: 'Exceptions par compte', findBy: 'Rechercher le compte par', accountId: 'ID du compte', email: 'E-mail du compte', accountChoice: 'Autorisation du compte', saveAccount: 'Enregistrer le choix du compte',
    savedChoice: 'Choix enregistré', saved: 'Politique des transactions internationales enregistrée.', removed: 'Exception supprimée. Les paramètres hérités s’appliquent.',
    noCountries: 'Aucune exception par pays. Chaque pays suit la valeur globale.', noAccounts: 'Aucune exception par compte. Les comptes suivent leur pays, puis la valeur globale.',
    existingCountries: 'Exceptions existantes par pays', existingAccounts: 'Exceptions existantes par compte', edit: 'Modifier', remove: 'Rétablir l’héritage', actions: 'Actions', permission: 'Autorisation',
    precedence: 'Exception du compte → exception du pays du compte → valeur globale. Sans valeur globale configurée, les transactions transfrontalières sont autorisées.',
    countryHelp: 'Le choix du pays s’applique aux comptes qui y sont enregistrés. Une exception du compte est prioritaire.',
    accountHelp: 'Hériter supprime l’exception du compte et applique la politique de son pays, puis la valeur globale.',
    scope: 'Les opérations nationales restent disponibles. Des exceptions de destination peuvent autoriser certains paiements internationaux. Les deux comptes doivent autoriser un transfert transfrontalier. Les services bancaires et crypto ont des contrôles distincts.',
    readOnly: 'Lecture seule. ADMIN et SUPER_ADMIN peuvent modifier cette politique.',
    failed: 'Impossible de charger ou d’enregistrer la politique.', reload: 'Actualisez la politique enregistrée avant toute nouvelle modification.',
    uncertain: 'L’enregistrement n’a pas pu être confirmé. La politique actuelle a été rechargée ; vérifiez-la avant un nouvel enregistrement.',
    accepted: 'La modification a été acceptée, mais la politique enregistrée n’a pas pu être actualisée.',
    validation: 'Vérifiez le pays, le compte et l’autorisation sélectionnés.',
    actionGlobal: 'Choix global de l’opération', effectiveGlobal: 'Autorisation globale effective', actionChoice: 'Autorisation de l’opération', saveAction: 'Enregistrer l’opération',
    actionDescription: 'Autorisation par pays pour cette opération. Les autres critères d’éligibilité, moyens de paiement et restrictions du compte restent applicables.',
    actionPrecedence: 'Opération du compte → général du compte → opération du pays → général du pays → opération globale → général global → autorisé par défaut.',
    actionCountryHelp: 'Hériter supprime le choix du pays pour cette opération. Un choix du compte reste prioritaire ; sinon le choix général du pays précède les paramètres globaux.',
    actionAccountHelp: 'Hériter supprime le choix du compte pour cette opération. Le choix général du compte s’applique ensuite, avant les paramètres du pays et globaux.',
    actionScope: 'L’autorisation globale effective n’est pas celle d’un compte. Le choix national permet les opérations dans le même pays ; il ne désactive pas l’opération. Des exceptions de destination peuvent autoriser certains paiements internationaux.',
    noActionCountries: 'Aucun choix explicite par pays pour cette opération.', noActionAccounts: 'Aucun choix explicite par compte pour cette opération.'
  }
};

const uncertainWrite = error => !Number.isInteger(error?.status) || error.status >= 500 || error.status === 408;

export default function CrossBorderTransactionsPanel({ flagKey = CROSS_BORDER_FLAG_KEY, actionLabel = '', onPolicyRead } = {}) {
  const { session } = useAuth(), { locale } = useLocale();
  const action = flagKey !== CROSS_BORDER_FLAG_KEY;
  const copy = COPY[String(locale).startsWith('fr') ? 'fr' : 'en'];
  const text = action ? { ...copy, title: actionLabel, description: copy.actionDescription, allow: String(locale).startsWith('fr') ? 'Autoriser les transactions internationales' : 'Allow international transactions', domestic: String(locale).startsWith('fr') ? 'Transactions nationales uniquement' : 'Domestic only', global: copy.actionGlobal, globalChoice: copy.actionChoice, saveGlobal: copy.saveAction, precedence: copy.actionPrecedence, countryHelp: copy.actionCountryHelp, accountHelp: copy.actionAccountHelp, scope: copy.actionScope, noCountries: copy.noActionCountries, noAccounts: copy.noActionAccounts } : copy;
  const access = session?.tokens?.accessToken?.payload || {}, id = session?.tokens?.idToken?.payload || {};
  const groups = [access['cognito:groups'], access.groups, id['cognito:groups'], id.groups]
    .flatMap(value => Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []).map(value => String(value).trim().toUpperCase());
  const canWrite = groups.some(group => group === 'ADMIN' || group === 'SUPER_ADMIN');
  const scope = JSON.stringify([access.sub || id.sub || '', canWrite, text.title, flagKey]);
  const [saved, setSaved] = useState(null), [ready, setReady] = useState(false), [busy, setBusy] = useState('loading'), [denied, setDenied] = useState(false);
  const [error, setError] = useState(''), [info, setInfo] = useState('');
  const [globalChoice, setGlobalChoice] = useState(''), [country, setCountry] = useState(''), [countryChoice, setCountryChoice] = useState('inherit');
  const [targetType, setTargetType] = useState('accountId'), [target, setTarget] = useState(''), [accountChoice, setAccountChoice] = useState('inherit');
  const [countryPage, setCountryPage] = useState(0), [accountPage, setAccountPage] = useState(0);
  const mounted = useRef(false), lock = useRef(false), sequence = useRef(0), currentScope = useRef(scope), verified = useRef(false);
  currentScope.current = scope;
  const readListener = useRef(onPolicyRead); readListener.current = onPolicyRead;

  const read = useCallback(async () => {
    const values = await Promise.all([
      action ? api.featureFlags.crossBorderActions().then(rows => {
        const found = crossBorderActions(rows).find(row => row.featureFlagKey === flagKey);
        if (!found) throw new Error('This action is unavailable. Refresh the action list.');
        return { ...found, key: flagKey };
      }) : api.featureFlags.get(flagKey),
      api.featureFlags.listOverrides(flagKey), api.featureFlags.listCountryOverrides(flagKey)
    ]);
    return crossBorderSettings(...values, flagKey);
  }, [action, flagKey]);
  const refresh = useCallback(async () => {
    if (!mounted.current || currentScope.current !== scope || lock.current) return;
    lock.current = true; verified.current = false; const request = ++sequence.current;
    const current = () => mounted.current && request === sequence.current && currentScope.current === scope;
    setBusy('loading'); setReady(false); setError(''); setInfo('');
    try {
      const next = await read();
      if (current()) { setSaved(next); setReady(true); verified.current = true; setDenied(false); setGlobalChoice(''); setCountryPage(0); setAccountPage(0); readListener.current?.(flagKey, next); }
    } catch (err) { if (current()) setError(err?.message || copy.failed); }
    finally { if (current()) { lock.current = false; setBusy(''); } }
  }, [read, scope, copy.failed, flagKey]);

  useEffect(() => {
    mounted.current = true; lock.current = false; verified.current = false; setSaved(null); setDenied(false);
    setCountry(''); setCountryChoice('inherit'); setTarget(''); setTargetType('accountId'); setAccountChoice('inherit'); void refresh();
    return () => { mounted.current = false; verified.current = false; };
  }, [refresh]);

  const save = async (type, input, choice) => {
    if (!mounted.current || currentScope.current !== scope || lock.current || !verified.current || !canWrite || denied) return;
    let value, payload;
    try { value = type === 'global' ? null : crossBorderTarget(type, input); payload = crossBorderPayload(choice); if (type === 'global' && payload === null && !action) return; }
    catch (err) { setError(String(locale).startsWith('fr') ? text.validation : err.message); return; }
    lock.current = true; const request = ++sequence.current;
    const current = () => mounted.current && request === sequence.current && currentScope.current === scope;
    setBusy('saving'); setError(''); setInfo(''); let accepted = false;
    const update = next => {
      setSaved(next); setReady(true); verified.current = true; if (type === 'global') setGlobalChoice(''); setCountryPage(0); setAccountPage(0);
      readListener.current?.(flagKey, next);
      if (type === 'country' && country === value) setCountryChoice(crossBorderChoice(next.countries.find(row => row.countryCode === value)?.enabled));
      if (type === 'accountId' && targetType === 'accountId' && target.trim() === value) setAccountChoice(crossBorderChoice(next.accounts.find(row => row.accountId === value)?.enabled));
    };
    try {
      if (type === 'global') {
        if (payload === null) await api.featureFlags.remove(flagKey);
        else await api.featureFlags.update(flagKey, payload);
      }
      else if (type === 'country') {
        if (payload === null) await api.featureFlags.removeCountryOverride(flagKey, value);
        else await api.featureFlags.upsertCountryOverride(flagKey, value, payload);
      } else if (type === 'email') {
        if (payload === null) await api.featureFlags.removeOverrideByEmail(flagKey, value);
        else await api.featureFlags.upsertOverrideByEmail(flagKey, value, payload);
      } else if (payload === null) await api.featureFlags.removeOverride(flagKey, value);
      else await api.featureFlags.upsertOverride(flagKey, value, payload);
      accepted = true;
      if (!current()) return;
      const next = await read();
      if (current()) { update(next); setInfo(payload === null ? text.removed : text.saved); }
    } catch (err) {
      if (!current()) return;
      if (accepted) { verified.current = false; setReady(false); setError(`${text.accepted} ${text.reload} ${err?.message || ''}`); }
      else if (uncertainWrite(err)) {
        verified.current = false; setReady(false);
        try { const next = await read(); if (current()) { update(next); setError(text.uncertain); } }
        catch (readError) { if (current()) setError(`${text.reload} ${readError?.message || text.failed}`); }
      } else { setError(err?.message || text.failed); if (err.status === 401 || err.status === 403) setDenied(true); }
    } finally { if (current()) { lock.current = false; setBusy(''); } }
  };

  const disabled = Boolean(busy) || !ready || !canWrite || denied;
  const label = choice => choice === 'allow' ? text.allow : choice === 'domestic' ? text.domestic : text.inherit;
  const choices = inherit => <>{inherit && <option value="inherit">{text.inherit}</option>}<option value="allow">{text.allow}</option><option value="domestic">{text.domestic}</option></>;
  const savedCountry = saved?.countries.find(row => row.countryCode === country);
  const savedAccount = targetType === 'accountId' ? saved?.accounts.find(row => row.accountId === target.trim()) : null;
  const countryName = code => {
    try { return `${new Intl.DisplayNames([locale || 'en'], { type: 'region' }).of(code)} (${code})`; } catch { return code; }
  };
  const table = (type, rows, page, onPageChange) => <DataTable columns={[
    { key: 'target', label: type === 'country' ? text.country : text.accountId, render: row => type === 'country' ? countryName(row.countryCode) : row.accountId },
    { key: 'enabled', label: text.permission, render: row => label(crossBorderChoice(row.enabled)) },
    ...(canWrite && !denied ? [{ key: 'actions', label: text.actions, render: row => <div className={styles.actions}>
      <button type="button" className="btn-neutral btn-sm" disabled={disabled} onClick={() => {
        if (lock.current) return;
        if (type === 'country') { setCountry(row.countryCode); setCountryChoice(crossBorderChoice(row.enabled)); }
        else { setTargetType('accountId'); setTarget(row.accountId); setAccountChoice(crossBorderChoice(row.enabled)); }
      }}>{text.edit}</button>
      <button type="button" className="btn-neutral btn-sm" disabled={disabled} onClick={() => void save(type, type === 'country' ? row.countryCode : row.accountId, 'inherit')}>{text.remove}</button>
    </div> }] : [])
  ]} rows={rows.slice(page * 10, page * 10 + 10)} page={page} pageSize={10} totalElements={rows.length} totalPages={Math.ceil(rows.length / 10)} onPageChange={onPageChange} canPrev={page > 0} canNext={(page + 1) * 10 < rows.length} showIndex={false} showAccountQuickNav={false} emptyLabel={type === 'country' ? text.noCountries : text.noAccounts} />;

  const titleId = action ? `international-${flagKey}-title` : 'cross-border-title';
  return <section id={action ? undefined : 'cross-border-transactions'} className={`${action ? styles.actionEditor : 'card'} ${styles.panel}`} aria-labelledby={titleId} aria-busy={Boolean(busy)}>
    <div className={styles.header}><h2 id={titleId}>{text.title}</h2><button type="button" className="btn-neutral btn-sm" disabled={Boolean(busy)} onClick={() => void refresh()}>{ready ? text.refresh : text.retry}</button></div>
    <p className={styles.description}>{text.description}</p>
    {busy && <div role="status">{busy === 'saving' ? text.saving : text.loading}</div>}
    {error && <div className="alert alert-error" role="alert">{error}</div>}{info && <div className="alert alert-success" role="status">{info}</div>}
    {(!canWrite || denied) && <small className={styles.help}>{text.readOnly}</small>}
    <div className={styles.global}>
      <div><span className={styles.help}>{text.global}</span><strong>{ready ? label(crossBorderChoice(saved.enabled)) : text.unavailable}</strong></div>
      {canWrite && <div className={styles.actions}><label className={styles.field}>{text.globalChoice}<select aria-label={text.globalChoice} disabled={disabled} value={globalChoice || (ready ? crossBorderChoice(saved.enabled) : '')} onChange={event => { if (!lock.current) setGlobalChoice(event.target.value); }}><option value="" disabled>{text.unavailable}</option>{choices(action)}</select></label><button type="button" className="btn-primary btn-sm" disabled={disabled || !globalChoice || globalChoice === crossBorderChoice(saved?.enabled)} onClick={() => void save('global', null, globalChoice)}>{text.saveGlobal}</button></div>}
      {action && ready && <small className={styles.effective}>{copy.effectiveGlobal}: <strong>{label(crossBorderChoice(saved.effectiveGlobalEnabled))}</strong></small>}
    </div>
    <p className={styles.help}>{text.precedence}</p>
    <div className={styles.section}>
      <h3>{text.countries}</h3>
      {canWrite && <><div className={styles.fields}>
        <label className={styles.field}>{text.country}<CountrySelect aria-label={text.country} disabled={disabled} emptyLabel={text.country} value={country} onChange={event => {
          if (lock.current) return; const code = event.target.value; setCountry(code); setCountryChoice(crossBorderChoice(saved?.countries.find(row => row.countryCode === code)?.enabled));
        }} /></label>
        <label className={styles.field}>{text.countryChoice}<select aria-label={text.countryChoice} disabled={disabled} value={countryChoice} onChange={event => { if (!lock.current) setCountryChoice(event.target.value); }}>{choices(true)}</select></label>
      </div>{country && ready && <small className={styles.help}>{text.savedChoice}: {label(crossBorderChoice(savedCountry?.enabled))}</small>}
      <div><button type="button" className="btn-primary btn-sm" disabled={disabled || !country} onClick={() => void save('country', country, countryChoice)}>{text.saveCountry}</button></div></>}
      <p className={styles.help}>{text.countryHelp}</p>
      {ready && <details><summary>{text.existingCountries} ({saved.countries.length})</summary><div className={styles.list}>{table('country', saved.countries, countryPage, setCountryPage)}</div></details>}
    </div>
    <div className={styles.section}>
      <h3>{text.accounts}</h3>
      {canWrite && <><div className={styles.fields}>
        <label className={styles.field}>{text.findBy}<select aria-label={text.findBy} disabled={disabled} value={targetType} onChange={event => { if (!lock.current) { setTargetType(event.target.value); setTarget(''); setAccountChoice('inherit'); } }}><option value="accountId">{text.accountId}</option><option value="email">{text.email}</option></select></label>
        <label className={styles.field}>{targetType === 'email' ? text.email : text.accountId}<input aria-label={targetType === 'email' ? text.email : text.accountId} type={targetType === 'email' ? 'email' : 'text'} inputMode={targetType === 'email' ? 'email' : 'numeric'} disabled={disabled} value={target} onChange={event => {
          if (lock.current) return; setTarget(event.target.value); setAccountChoice(crossBorderChoice(targetType === 'accountId' ? saved?.accounts.find(row => row.accountId === event.target.value.trim())?.enabled : undefined));
        }} /></label>
        <label className={styles.field}>{text.accountChoice}<select aria-label={text.accountChoice} disabled={disabled} value={accountChoice} onChange={event => { if (!lock.current) setAccountChoice(event.target.value); }}>{choices(true)}</select></label>
      </div>{target && targetType === 'accountId' && ready && <small className={styles.help}>{text.savedChoice}: {label(crossBorderChoice(savedAccount?.enabled))}</small>}
      <div><button type="button" className="btn-primary btn-sm" disabled={disabled || !target.trim()} onClick={() => void save(targetType, target, accountChoice)}>{text.saveAccount}</button></div></>}
      <p className={styles.help}>{text.accountHelp}</p>
      {ready && <details><summary>{text.existingAccounts} ({saved.accounts.length})</summary><div className={styles.list}>{table('accountId', saved.accounts, accountPage, setAccountPage)}</div></details>}
    </div>
    <p className={styles.help}>{text.scope}</p>
  </section>;
}
