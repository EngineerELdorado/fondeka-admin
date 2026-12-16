'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { overrideVisibilityOptions, overrideModeOptions, presentationOptions, supportsExitOnly, readServiceAccountOverride, accountOverrideDraft, accountOverrideConfigured, accountOverridePayload, accountOverrideConfirmed } from '@/lib/service-visibility-policies';
import styles from './service-visibility-policies.module.css';

export default function ServiceVisibilityAccountOverrides({ service, owner, canWrite, disabled = false, locale = 'en', onEditingChange }) {
  const fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en, label = pair => pair[fr ? 1 : 0];
  const [query, setQuery] = useState(''), [saved, setSaved] = useState(null), [draft, setDraft] = useState(null);
  const [rows, setRows] = useState([]), [page, setPage] = useState(0), [total, setTotal] = useState(0), [reload, setReload] = useState(0);
  const [listLoading, setListLoading] = useState(true), [loading, setLoading] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [listError, setListError] = useState(''), [info, setInfo] = useState(''), [stale, setStale] = useState(false), [denied, setDenied] = useState(false);
  const alive = useRef(true), lock = useRef(false), reads = useRef(0), lists = useRef(0), identity = JSON.stringify([service, owner]), active = useRef(identity);
  active.current = identity;
  const dirty = Boolean(saved && draft && ['visibility', 'mode', 'unmatchedPresentation'].some(key => saved[key] !== draft[key]));
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { onEditingChange?.(busy || dirty); return () => onEditingChange?.(false); }, [busy, dirty, onEditingChange]);
  useEffect(() => {
    setSaved(null); setDraft(null); setQuery(''); setError(''); setInfo(''); setStale(false); setDenied(false); setPage(0); reads.current++; lock.current = false; setBusy(false); setLoading(false);
  }, [identity]);
  useEffect(() => {
    const request = ++lists.current; let mounted = true; setListLoading(true); setListError(''); setRows([]); setTotal(0);
    api.serviceVisibilityPolicies.listOverrides(service, { page, size: 20 }).then(data => {
      if (!data || !Array.isArray(data.content) || !Number.isSafeInteger(data.totalElements) || data.totalElements < data.content.length) throw new Error(t('The account override list could not be read.', 'La liste des dérogations est illisible.'));
      const records = data.content.map(row => readServiceAccountOverride(row, service));
      if (mounted && alive.current && active.current === identity && lists.current === request) {
        setRows(records); setTotal(data.totalElements);
        if (page > 0 && !records.length) setPage(0);
      }
    }).catch(failure => {
      if (mounted && alive.current && active.current === identity && lists.current === request) {
        setListError(failure.status === 404 ? t('Account overrides require the matching backend and migration 20270184.', 'Les dérogations nécessitent le backend correspondant et la migration 20270184.') : failure.message || t('Unable to load account overrides.', 'Impossible de charger les dérogations.'));
        if (failure.status === 401 || failure.status === 403) setDenied(true);
      }
    }).finally(() => { if (mounted && alive.current && active.current === identity && lists.current === request) setListLoading(false); });
    return () => { mounted = false; };
    // Locale changes must preserve drafts and avoid refetching.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity, page, reload]);
  const find = async (value = query, discardDraft = false) => {
    if (lock.current || loading || disabled || dirty && !discardDraft) return;
    const target = String(value).trim(); if (!target) return;
    if (!target.includes('@') && (!/^\d+$/.test(target) || !Number.isSafeInteger(Number(target)) || Number(target) <= 0)) { setError(t('Enter an account ID or email.', 'Saisissez un identifiant de compte ou un e-mail.')); return; }
    const request = ++reads.current; setLoading(true); setSaved(null); setDraft(null); setStale(false); setError(''); setInfo('');
    try {
      const result = await (target.includes('@') ? api.serviceVisibilityPolicies.getOverrideByEmail(service, target) : api.serviceVisibilityPolicies.getOverride(service, Number(target)));
      const row = readServiceAccountOverride(result, service, target.includes('@') ? null : Number(target));
      if (alive.current && active.current === identity && reads.current === request) { setSaved(row); setDraft(accountOverrideDraft(row)); setQuery(String(row.accountId)); }
    } catch (failure) {
      if (alive.current && active.current === identity && reads.current === request) { setError(failure.message || t('Unable to find this account.', 'Impossible de trouver ce compte.')); if (failure.status === 401 || failure.status === 403) setDenied(true); }
    } finally { if (alive.current && active.current === identity && reads.current === request) setLoading(false); }
  };
  const write = async (remove = false) => {
    if (!canWrite || denied || disabled || stale || lock.current || loading || !saved || !draft || (!remove && !dirty)) return;
    let payload;
    try { payload = remove ? { visibility: 'INHERIT', mode: 'INHERIT', unmatchedPresentation: 'HIDE', version: saved.version } : accountOverridePayload(saved, draft); }
    catch { setError(t('Choose a supported visibility, presentation and operation mode.', 'Choisissez une visibilité, une présentation et un mode valides.')); return; }
    lock.current = true; setBusy(true); setError(''); setInfo(''); const request = ++reads.current;
    try {
      const response = await (remove ? api.serviceVisibilityPolicies.removeOverride(service, saved.accountId, saved.version) : api.serviceVisibilityPolicies.saveOverride(service, saved.accountId, payload));
      const record = readServiceAccountOverride(response, service, saved.accountId);
      if (!accountOverrideConfirmed(saved, record, payload)) throw Object.assign(new Error(), { code: 'INVALID_SERVICE_POLICY' });
      if (alive.current && active.current === identity && reads.current === request) {
        setSaved(record); setDraft(accountOverrideDraft(record)); setReload(value => value + 1);
        setInfo(remove ? t('Override removed. This account follows the global policy.', 'Dérogation supprimée. Ce compte suit la règle globale.') : t('Account override saved. Visibility applies on the next account refresh; operation rules apply to new requests.', 'Dérogation enregistrée. La visibilité s’applique à la prochaine actualisation ; les règles d’opération s’appliquent aux nouvelles demandes.'));
      }
    } catch (failure) {
      if (alive.current && active.current === identity && reads.current === request) {
        const unknown = !Number.isInteger(failure.status) || failure.status >= 500 || failure.status === 408;
        if (failure.status === 409 || unknown) { setStale(true); setError(t('The change could not be confirmed or another admin edited this override. Your draft is retained. Reload the account before saving again.', 'La modification n’a pas pu être confirmée ou un autre administrateur a modifié cette dérogation. Votre brouillon est conservé. Rechargez le compte avant de réessayer.')); }
        else setError(failure.message || t('Unable to change this override.', 'Impossible de modifier cette dérogation.'));
        if (failure.status === 401 || failure.status === 403) setDenied(true);
      }
    } finally { if (alive.current && active.current === identity && reads.current === request) { lock.current = false; setBusy(false); } }
  };
  const blocked = disabled || busy || loading || !canWrite || denied || stale;
  const select = (name, title, options, extraDisabled = false) => <label className={styles.field}>{title}<select aria-label={title} value={draft[name]} disabled={blocked || extraDisabled} onChange={event => { if (!blocked && !extraDisabled && !lock.current) { setDraft(value => ({ ...value, [name]: event.target.value })); setInfo(''); setError(''); } }}>{Object.entries(options).map(([key, text]) => <option key={key} value={key}>{label(text)}</option>)}</select></label>;
  return <section className={styles.overrides} aria-label={t('Account overrides', 'Dérogations par compte')}>
    <div className={styles.heading}><h3>{t('Account overrides', 'Dérogations par compte')}</h3><button type="button" className="btn-neutral btn-sm" disabled={listLoading || busy || disabled} onClick={() => setReload(value => value + 1)}>{t('Reload overrides', 'Recharger les dérogations')}</button></div>
    <p className={styles.muted}>{t('Include or exclude an account and choose its operation mode. Feature flags and account restrictions still apply. Removing an override restores the global policy.', 'Incluez ou excluez un compte et choisissez son mode de fonctionnement. Les fonctionnalités et restrictions de compte restent applicables. Supprimer une dérogation rétablit la règle globale.')}</p>
    <div className={styles.lookup}><label className={styles.field}>{t('Account ID or email', 'Identifiant du compte ou e-mail')}<input aria-label={t('Account ID or email', 'Identifiant du compte ou e-mail')} value={query} disabled={disabled || busy || loading || dirty} onChange={event => setQuery(event.target.value)} /></label><button type="button" className="btn-neutral" disabled={disabled || busy || loading || dirty || !query.trim()} onClick={() => find()}>{loading ? t('Finding…', 'Recherche…') : t('Find account', 'Trouver le compte')}</button></div>
    {error ? <div className={styles.alert} role="alert">{error}</div> : null}{info ? <div className={styles.notice} role="status">{info}</div> : null}
    {saved && draft ? <div className={styles.overrideEditor}>
      <div><h4>{saved.name || t('Account', 'Compte')} · #{saved.accountId}</h4><p className={styles.muted}>{saved.email}</p><small>{accountOverrideConfigured(saved) ? t('Saved account override', 'Dérogation enregistrée') : t('Following global policy', 'Règle globale appliquée')}</small></div>
      {select('visibility', t('Account visibility', 'Visibilité du compte'), overrideVisibilityOptions)}
      {select('unmatchedPresentation', t('When excluded', 'En cas d’exclusion'), presentationOptions, draft.visibility !== 'EXCLUDE')}
      {select('mode', t('Account operations', 'Opérations du compte'), supportsExitOnly(service) ? overrideModeOptions : { INHERIT: overrideModeOptions.INHERIT, NORMAL: overrideModeOptions.NORMAL })}
      <p className={styles.muted}>{t('Visibility controls whether the service is shown. Operation mode controls new customer operations. Exclusion also applies to accounts with existing holdings.', 'La visibilité détermine l’affichage du service. Le mode contrôle les nouvelles opérations des clients. L’exclusion s’applique aussi aux comptes détenant des fonds.')}</p>
      <div className={styles.overrideActions}>{canWrite && !denied ? <><button type="button" className="btn-primary" disabled={blocked || !dirty} onClick={() => write()}>{busy ? t('Saving…', 'Enregistrement…') : t('Save account override', 'Enregistrer la dérogation')}</button>{accountOverrideConfigured(saved) ? <button type="button" className="btn-neutral" disabled={blocked || dirty} onClick={() => write(true)}>{t('Remove override', 'Supprimer la dérogation')}</button> : null}</> : <span>{t('Read only', 'Lecture seule')}</span>}
        <button type="button" className="btn-neutral" disabled={busy || loading || disabled || !dirty && !stale} onClick={() => { if (!lock.current) { if (stale) find(saved.accountId, true); else { setDraft(accountOverrideDraft(saved)); setError(''); setInfo(''); } } }}>{stale ? t('Reload account', 'Recharger le compte') : t('Cancel account changes', 'Annuler les modifications du compte')}</button>
      </div>
    </div> : null}
    {listError ? <div className={styles.alert} role="alert">{listError}</div> : listLoading ? <p role="status">{t('Loading overrides…', 'Chargement des dérogations…')}</p> : rows.length ? <>
      <div className={styles.overrideTable}><table><thead><tr><th>{t('Account', 'Compte')}</th><th>{t('Visibility', 'Visibilité')}</th><th>{t('Operations', 'Opérations')}</th><th>{t('Actions', 'Actions')}</th></tr></thead><tbody>{rows.map(row => <tr key={row.accountId}><td>{row.name || `#${row.accountId}`}<small>{row.email} · #{row.accountId}</small></td><td>{label(overrideVisibilityOptions[row.visibility])}</td><td>{label(overrideModeOptions[row.mode])}</td><td><button type="button" className="btn-neutral btn-sm" disabled={disabled || busy || loading || dirty} onClick={() => find(row.accountId)}>{t('Edit account', 'Modifier le compte')} {row.accountId}</button></td></tr>)}</tbody></table></div>
      <div className={styles.heading}><small>{t('Accounts with overrides', 'Comptes avec dérogation')}: {total}</small><div className={styles.overrideActions}><button type="button" className="btn-neutral btn-sm" disabled={disabled || busy || dirty || page === 0} onClick={() => setPage(value => value - 1)}>{t('Previous overrides', 'Dérogations précédentes')}</button><button type="button" className="btn-neutral btn-sm" disabled={disabled || busy || dirty || (page + 1) * 20 >= total} onClick={() => setPage(value => value + 1)}>{t('Next overrides', 'Dérogations suivantes')}</button></div></div>
    </> : <p className={styles.muted}>{t('No account overrides for this service.', 'Aucune dérogation par compte pour ce service.')}</p>}
  </section>;
}
