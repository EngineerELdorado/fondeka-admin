'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import { crossBorderActions, crossBorderActionLabel, crossBorderChoice, crossBorderPayload, crossBorderAllowanceChanges } from '@/lib/cross-border-policy';
import CrossBorderTransactionsPanel from './CrossBorderTransactionsPanel';
import CrossBorderDestinationsPanel from './CrossBorderDestinationsPanel';
import styles from './CrossBorderTransactionsPanel.module.css';

export function InternationalTransactionsSettings() {
  const [generalEnabled, setGeneralEnabled] = useState(null);
  return <><CrossBorderTransactionsPanel onPolicyRead={(_key, policy) => setGeneralEnabled(policy.enabled)} /><CrossBorderActionsPanel generalEnabled={generalEnabled} /><CrossBorderDestinationsPanel /></>;
}

export default function CrossBorderActionsPanel({ generalEnabled } = {}) {
  const { session } = useAuth(), { locale } = useLocale();
  const fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en;
  const access = session?.tokens?.accessToken?.payload || {}, identity = session?.tokens?.idToken?.payload || {};
  const scope = JSON.stringify([access.sub || identity.sub || '', access['cognito:groups'], access.groups, identity['cognito:groups'], identity.groups]);
  const [resource, setResource] = useState({ scope: '', rows: null, error: '', busy: true });
  const [selection, setSelection] = useState({ scope: '', key: '' });
  const [bulkBusy, setBulkBusy] = useState(false);
  const [editorRevision, setEditorRevision] = useState(0);
  const [pickerRevision, setPickerRevision] = useState(0);
  const active = useRef(scope), sequence = useRef(0); active.current = scope;
  const previousGeneral = useRef(generalEnabled);
  const refresh = useCallback(async ({ restoreSelection = false } = {}) => {
    const request = ++sequence.current;
    setResource(previous => ({ scope, rows: previous.scope === scope ? previous.rows : null, error: '', busy: true }));
    try {
      const rows = crossBorderActions(await api.featureFlags.crossBorderActions());
      if (request === sequence.current && active.current === scope) {
        setResource({ scope, rows, error: '', busy: false });
        if (restoreSelection) setPickerRevision(previous => previous + 1);
      }
    } catch (error) {
      if (request === sequence.current && active.current === scope) setResource(previous => ({ scope, rows: previous.scope === scope ? previous.rows : null, error: error?.message || 'International action settings are unavailable.', busy: false }));
    }
  }, [scope]);
  useEffect(() => { setSelection({ scope, key: '' }); setBulkBusy(false); }, [scope]);
  useEffect(() => { const requests = sequence; void refresh(); return () => { ++requests.current; }; }, [refresh]);
  useEffect(() => {
    const previous = previousGeneral.current; previousGeneral.current = generalEnabled;
    if (previous != null && previous !== generalEnabled) void refresh();
  }, [generalEnabled, refresh]);
  const rows = resource.scope === scope ? resource.rows : null;
  const selected = rows?.find(row => selection.scope === scope && row.featureFlagKey === selection.key);
  const choice = row => row.enabled == null ? t('Inherit', 'Hériter') : row.enabled ? t('Allow international', 'Autoriser à l’international') : t('Domestic only', 'National uniquement');
  const allowed = rows?.filter(row => row.enabled === true) || [];
  const inheritedAllowed = rows?.filter(row => row.enabled === null && row.effectiveGlobalEnabled).length || 0;
  const acceptRows = next => {
    if (active.current !== scope) return;
    ++sequence.current;
    setResource({ scope, rows: next, error: '', busy: false });
    setEditorRevision(previous => previous + 1);
  };
  return <section id="international-action-settings" className={`card ${styles.panel}`} aria-labelledby="international-action-title">
    <div className={styles.header}><h2 id="international-action-title">{t('International permissions by action', 'Autorisations internationales par opération')}</h2><button type="button" className="btn-neutral btn-sm" disabled={resource.busy || bulkBusy} onClick={() => void refresh({ restoreSelection: true })}>{t('Refresh actions', 'Actualiser les opérations')}</button></div>
    <p className={styles.description}>{t('Check actions to allow them globally. Uncheck a saved allowance to restore the general policy, then save your changes. Account and country overrides keep their priority.', 'Cochez les opérations à autoriser globalement. Décochez une autorisation enregistrée pour rétablir la politique générale, puis enregistrez. Les exceptions par compte et par pays restent prioritaires.')}</p>
    {resource.busy && <p role="status">{t('Loading action settings…', 'Chargement des opérations…')}</p>}
    {resource.error && <div className="alert alert-error" role="alert">{resource.error}</div>}
    {rows && <section className={styles.savedAllowances} aria-label={t('Saved global action allowances', 'Autorisations globales enregistrées par opération')}>
      <strong>{resource.busy || resource.error ? t('Last loaded global allowances', 'Dernières autorisations globales chargées') : t('Saved global action allowances', 'Autorisations globales enregistrées par opération')}</strong>
      {allowed.length ? <ul>{[...allowed].sort((a, b) => crossBorderActionLabel(a.action, locale).localeCompare(crossBorderActionLabel(b.action, locale), locale)).map(row => <li key={row.featureFlagKey}>{crossBorderActionLabel(row.action, locale)}</li>)}</ul> : <p className={styles.help}>{t('No explicit global action allowances are saved.', 'Aucune autorisation globale explicite n’est enregistrée par opération.')}</p>}
      {inheritedAllowed > 0 && <p className={styles.help}>{t(`${inheritedAllowed} ${inheritedAllowed === 1 ? 'action also inherits' : 'actions also inherit'} Allow from the general policy.`, `${inheritedAllowed} ${inheritedAllowed === 1 ? 'opération hérite' : 'opérations héritent'} aussi de l’autorisation générale.`)}</p>}
      <small>{t('Global settings only. Account and country overrides can change the effective permission.', 'Réglages globaux uniquement. Les exceptions par compte et par pays peuvent modifier l’autorisation effective.')}</small>
    </section>}
    {rows && <CrossBorderActionsBulkEditor key={`${scope}:${pickerRevision}`} editAllowances rows={rows} unavailable={resource.busy || Boolean(resource.error) || bulkBusy} onBusy={setBulkBusy} onRowsRead={acceptRows} />}
    {rows && <details className={styles.individualActions}>
      <summary>{t('Bulk permission changes', 'Modifications groupées des autorisations')}</summary>
      <p className={styles.help}>{t('Choose which actions to update, then apply Allow, Domestic only or Inherit. Removing a selection here only removes it from this bulk update.', 'Choisissez les opérations à modifier, puis appliquez Autoriser, National uniquement ou Hériter. Retirer une sélection ici la retire uniquement de cette modification groupée.')}</p>
      <CrossBorderActionsBulkEditor key={`${scope}:batch:${pickerRevision}`} rows={rows} unavailable={resource.busy || Boolean(resource.error) || bulkBusy} onBusy={setBulkBusy} onRowsRead={acceptRows} />
    </details>}
    {rows && <details className={styles.individualActions}>
      <summary>{t('Individual action settings and overrides', 'Réglages et exceptions par opération')}</summary>
      <label className={styles.field}>{t('Transaction action', 'Opération')}<select aria-label={t('Transaction action', 'Opération')} disabled={bulkBusy} value={selected?.featureFlagKey || ''} onChange={event => setSelection({ scope, key: event.target.value })}>
      <option value="">{t('Choose an action', 'Choisir une opération')}</option>
      {[...rows].sort((a, b) => crossBorderActionLabel(a.action, locale).localeCompare(crossBorderActionLabel(b.action, locale), locale)).map(row => <option key={row.featureFlagKey} value={row.featureFlagKey}>{crossBorderActionLabel(row.action, locale)} · {choice(row)}</option>)}
    </select></label>
    {rows?.length === 0 && <p className={styles.help}>{t('No actions are available from the server.', 'Aucune opération disponible sur le serveur.')}</p>}
    {selected && <>
      <code className={styles.actionCode}>{selected.action}</code>
      {['REQUEST_PAYMENT', 'PAY_REQUEST'].includes(selected.action) && <p className={styles.help}>{t('Creating a payment request moves no money. PAY_REQUEST controls its collection.', 'Créer une demande de paiement ne déplace aucun fonds. PAY_REQUEST contrôle son encaissement.')}</p>}
      {!bulkBusy && <CrossBorderTransactionsPanel key={`${scope}:${selected.featureFlagKey}:${editorRevision}`} flagKey={selected.featureFlagKey} actionLabel={crossBorderActionLabel(selected.action, locale)} onPolicyRead={(key, policy) => {
        if (active.current !== scope) return;
        setResource(previous => previous.scope !== scope || !previous.rows ? previous : { ...previous, rows: previous.rows.map(row => row.featureFlagKey === key ? { ...row, enabled: policy.enabled, effectiveGlobalEnabled: policy.effectiveGlobalEnabled } : row) });
      }} />}
    </>}
    </details>}
  </section>;
}

export function CrossBorderActionsBulkEditor({ rows = [], unavailable = false, onRowsRead, onBusy, editAllowances = false } = {}) {
  const { session } = useAuth(), { locale } = useLocale();
  const fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en;
  const access = session?.tokens?.accessToken?.payload || {}, identity = session?.tokens?.idToken?.payload || {};
  const groups = [access['cognito:groups'], access.groups, identity['cognito:groups'], identity.groups]
    .flatMap(value => Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []).map(value => String(value).trim().toUpperCase());
  const canWrite = groups.some(group => ['ADMIN', 'SUPER_ADMIN'].includes(group));
  const owner = JSON.stringify([access.sub || identity.sub || '', canWrite]);
  const [selectionDraft, setSelectionDraft] = useState(null), [query, setQuery] = useState(''), [permissionDraft, setPermissionDraft] = useState(null);
  const [allowanceDraft, setAllowanceDraft] = useState({});
  const savedSelection = rows.filter(row => row.enabled === true).map(row => row.featureFlagKey);
  const selection = editAllowances ? rows.filter(row => Object.hasOwn(allowanceDraft, row.featureFlagKey) ? allowanceDraft[row.featureFlagKey] : row.enabled === true).map(row => row.featureFlagKey) : selectionDraft ?? savedSelection;
  const permission = editAllowances ? 'allow' : permissionDraft ?? (savedSelection.length ? 'allow' : '');
  const setSelection = next => setSelectionDraft(previous => typeof next === 'function' ? next(previous ?? savedSelection) : next);
  const setPermission = setPermissionDraft;
  const [progress, setProgress] = useState(''), [error, setError] = useState(''), [info, setInfo] = useState('');
  const [results, setResults] = useState([]), [needsRefresh, setNeedsRefresh] = useState(false), [denied, setDenied] = useState(false);
  const mounted = useRef(false), lock = useRef(false), active = useRef(owner); active.current = owner;
  const previousOwner = useRef(owner);
  useEffect(() => {
    const sameOwner = previousOwner.current === owner; previousOwner.current = owner;
    mounted.current = true; lock.current = false;
    setSelectionDraft(sameOwner ? null : []); setAllowanceDraft({}); setQuery(''); setPermissionDraft(sameOwner ? null : ''); setResults([]); setError(''); setInfo(''); setProgress(''); setNeedsRefresh(false); setDenied(false);
    return () => { mounted.current = false; };
  }, [owner]);
  useEffect(() => {
    setResults(previous => previous.length ? previous.map(row => ({ ...row, current: rows.find(item => item.featureFlagKey === row.featureFlagKey) })) : previous);
  }, [rows]);
  const choiceLabel = value => value === 'allow' ? t('Allow international', 'Autoriser à l’international') : value === 'domestic' ? t('Domestic only', 'National uniquement') : t('Inherit', 'Hériter');
  const selected = rows.filter(row => selection.includes(row.featureFlagKey));
  const visible = [...rows].filter(row => `${crossBorderActionLabel(row.action, locale)} ${row.action}`.toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale)))
    .sort((a, b) => crossBorderActionLabel(a.action, locale).localeCompare(crossBorderActionLabel(b.action, locale), locale));
  const disabled = Boolean(progress) || unavailable || !canWrite || needsRefresh || denied;
  const knownDraft = Object.fromEntries(rows.filter(row => Object.hasOwn(allowanceDraft, row.featureFlagKey)).map(row => [row.featureFlagKey, allowanceDraft[row.featureFlagKey]]));
  const changes = editAllowances ? crossBorderAllowanceChanges(rows, knownDraft) : selected.filter(row => crossBorderChoice(row.enabled) !== permission);
  const stillHere = () => mounted.current && active.current === owner;
  const toggle = key => {
    if (lock.current || disabled) return;
    if (editAllowances) setAllowanceDraft(previous => ({ ...previous, [key]: !(Object.hasOwn(previous, key) ? previous[key] : rows.find(row => row.featureFlagKey === key)?.enabled === true) }));
    else setSelection(previous => previous.includes(key) ? previous.filter(value => value !== key) : [...previous, key]);
    setInfo(''); setError(''); setResults([]);
  };
  const reload = async () => {
    if (lock.current || !stillHere()) return;
    lock.current = true; setProgress(t('Refreshing saved settings…', 'Actualisation des réglages enregistrés…')); onBusy?.(true);
    try {
      const current = crossBorderActions(await api.featureFlags.crossBorderActions());
      if (stillHere()) { onRowsRead?.(current); if (editAllowances) setAllowanceDraft({}); setNeedsRefresh(false); setDenied(false); setError(''); setInfo(t('Current settings loaded. Review before applying again.', 'Réglages actuels chargés. Vérifiez-les avant de réappliquer.')); }
    } catch (failure) { if (stillHere()) { setNeedsRefresh(true); setError(failure.message); } }
    finally { if (stillHere()) { lock.current = false; setProgress(''); onBusy?.(false); } }
  };
  const apply = async () => {
    if (lock.current || disabled || !stillHere() || (!editAllowances && !selection.length) || !permission) return;
    let plan;
    try {
      crossBorderPayload(permission);
      const validated = crossBorderActions(rows);
      if (selection.some(key => !validated.some(row => row.featureFlagKey === key))) throw new Error(t('Refresh the action list before applying.', 'Actualisez les opérations avant d’appliquer.'));
      plan = editAllowances ? crossBorderAllowanceChanges(validated, allowanceDraft) : validated.filter(row => selection.includes(row.featureFlagKey) && crossBorderChoice(row.enabled) !== permission).map(row => ({ ...row, choice: permission }));
    } catch (failure) { setError(failure.message); return; }
    if (!plan.length) return;
    if (!editAllowances) setSelection([...selection]);
    lock.current = true; onBusy?.(true); setInfo(''); setError(''); setResults([]);
    const outcomes = [];
    let stopped = null;
    for (let index = 0; index < plan.length; index++) {
      if (!stillHere()) return;
      const row = plan[index];
      if (stopped) { outcomes.push({ ...row, outcome: 'notAttempted' }); continue; }
      setProgress(t(`Saving action ${index + 1} of ${plan.length}…`, `Enregistrement de l’opération ${index + 1} sur ${plan.length}…`));
      try {
        const payload = crossBorderPayload(row.choice);
        if (payload === null) await api.featureFlags.remove(row.featureFlagKey);
        else await api.featureFlags.update(row.featureFlagKey, payload);
        outcomes.push({ ...row, outcome: 'accepted' });
      } catch (failure) {
        stopped = failure;
        outcomes.push({ ...row, outcome: 'unconfirmed' });
        if (stillHere() && [401, 403].includes(failure.status)) setDenied(true);
      }
    }
    if (!stillHere()) return;
    setProgress(t('Checking saved settings…', 'Vérification des réglages enregistrés…'));
    try {
      const current = crossBorderActions(await api.featureFlags.crossBorderActions());
      if (!stillHere()) return;
      onRowsRead?.(current);
      const checked = outcomes.map(row => ({ ...row, current: current.find(item => item.featureFlagKey === row.featureFlagKey) }));
      setResults(checked);
      if (stopped) {
        const accepted = outcomes.filter(row => row.outcome === 'accepted').length;
        setError(t(`Stopped after ${accepted} ${accepted === 1 ? 'accepted update' : 'accepted updates'}. ${stopped.message || 'The save could not be confirmed.'} Current settings were refreshed; review the results before applying again.`, `Arrêt après ${accepted} ${accepted === 1 ? 'modification acceptée' : 'modifications acceptées'}. ${stopped.message || 'Enregistrement non confirmé.'} Les réglages actuels ont été rechargés ; vérifiez les résultats avant de réappliquer.`));
      }
      else if ((editAllowances ? plan : selected).every(row => {
        const saved = current.find(item => item.featureFlagKey === row.featureFlagKey);
        return saved && crossBorderChoice(saved.enabled) === (editAllowances ? row.choice : permission);
      })) {
        if (editAllowances) { setAllowanceDraft({}); setInfo(t('Allowed actions saved. Removed allowances now follow the general policy.', 'Opérations autorisées enregistrées. Les autorisations retirées suivent désormais la politique générale.')); }
        else setInfo(t(`Global permission confirmed for ${selected.length} ${selected.length === 1 ? 'action' : 'actions'}.`, `Autorisation globale confirmée pour ${selected.length} ${selected.length === 1 ? 'opération' : 'opérations'}.`));
      }
      else setError(t('The saved choices changed or could not be verified. Review the current settings before applying again.', 'Les choix enregistrés ont changé ou n’ont pas pu être vérifiés. Vérifiez les réglages actuels avant de réappliquer.'));
    } catch (failure) {
      if (stillHere()) { setResults(outcomes); setNeedsRefresh(true); setError(t(`Some updates may have been saved. Refresh the saved settings before continuing. ${failure.message || ''}`, `Certaines modifications peuvent avoir été enregistrées. Actualisez les réglages avant de continuer. ${failure.message || ''}`)); }
    } finally { if (stillHere()) { lock.current = false; setProgress(''); onBusy?.(false); } }
  };

  if (!canWrite) return null;
  return <div className={styles.bulkEditor} aria-busy={Boolean(progress)}>
    <details className={styles.actionPicker}>
      <summary>{editAllowances ? t(`${selected.length} ${selected.length === 1 ? 'allowed action' : 'allowed actions'}`, `${selected.length} ${selected.length === 1 ? 'opération autorisée' : 'opérations autorisées'}`) : selected.length ? t(`${selected.length} ${selected.length === 1 ? 'action selected' : 'actions selected'}`, `${selected.length} ${selected.length === 1 ? 'opération sélectionnée' : 'opérations sélectionnées'}`) : t('Choose actions', 'Choisir des opérations')}</summary>
      <div className={styles.pickerContent}>
        <label className={styles.field}>{editAllowances ? t('Search allowed actions', 'Rechercher les opérations à autoriser') : t('Search actions', 'Rechercher des opérations')}<input aria-label={editAllowances ? t('Search allowed actions', 'Rechercher les opérations à autoriser') : t('Search actions', 'Rechercher des opérations')} type="search" value={query} disabled={disabled} onChange={event => setQuery(event.target.value)} /></label>
        <div className={styles.actions}><button type="button" className="btn-neutral btn-sm" disabled={disabled || !visible.length} onClick={() => { if (!lock.current && !disabled) {
          if (editAllowances) setAllowanceDraft(previous => ({ ...previous, ...Object.fromEntries(visible.map(row => [row.featureFlagKey, true])) }));
          else setSelection(previous => [...new Set([...previous, ...visible.map(row => row.featureFlagKey)])]);
          setResults([]); setInfo('');
        } }}>{t('Select all shown', 'Tout sélectionner')}</button><button type="button" className="btn-neutral btn-sm" disabled={disabled || !selected.length} onClick={() => { if (!lock.current && !disabled) {
          if (editAllowances) setAllowanceDraft(Object.fromEntries(rows.map(row => [row.featureFlagKey, false])));
          else setSelection([]);
          setResults([]); setInfo('');
        } }}>{editAllowances ? t('Clear allowed actions', 'Retirer toutes les autorisations') : t('Clear selection', 'Effacer la sélection')}</button></div>
        <div className={styles.actionOptions} role="group" aria-label={editAllowances ? t('Allowed global actions', 'Opérations autorisées globalement') : t('Transaction actions', 'Opérations')}>
          {visible.map(row => <label key={row.featureFlagKey} className={styles.actionOption}><input type="checkbox" aria-label={`${editAllowances ? t('Allow', 'Autoriser') : t('Select', 'Sélectionner')} ${crossBorderActionLabel(row.action, locale)}`} checked={selection.includes(row.featureFlagKey)} disabled={disabled} onChange={() => toggle(row.featureFlagKey)} /><span><strong>{crossBorderActionLabel(row.action, locale)}</strong><small>{editAllowances && changes.some(change => change.featureFlagKey === row.featureFlagKey) ? selection.includes(row.featureFlagKey) ? t('Will allow', 'Sera autorisée') : t('Will follow the general policy', 'Suivra la politique générale') : choiceLabel(crossBorderChoice(row.enabled))}</small></span></label>)}
          {!visible.length && <p className={styles.help}>{t('No matching actions.', 'Aucune opération correspondante.')}</p>}
        </div>
      </div>
    </details>
    {selected.length > 0 && <div className={styles.selectedActions} aria-label={t('Selected actions', 'Opérations sélectionnées')}>{selected.map(row => <button key={row.featureFlagKey} type="button" disabled={disabled} aria-label={`${t('Remove', 'Retirer')} ${crossBorderActionLabel(row.action, locale)}`} onClick={() => toggle(row.featureFlagKey)}>{crossBorderActionLabel(row.action, locale)} <span aria-hidden="true">×</span></button>)}</div>}
    <div className={styles.bulkToolbar}>
      {!editAllowances && <label className={styles.field}>{t('Global permission for selected actions', 'Autorisation globale des opérations sélectionnées')}<select aria-label={t('Global permission for selected actions', 'Autorisation globale des opérations sélectionnées')} disabled={disabled || !selected.length} value={permission} onChange={event => { if (!lock.current) { setPermission(event.target.value); setInfo(''); setError(''); setResults([]); } }}>
        <option value="" disabled>{t('Choose a permission', 'Choisir une autorisation')}</option><option value="inherit">{t('Inherit general policy', 'Hériter de la politique générale')}</option><option value="allow">{t('Allow international transactions', 'Autoriser les transactions internationales')}</option><option value="domestic">{t('Domestic only', 'Transactions nationales uniquement')}</option>
      </select></label>}
      <button type="button" className="btn-primary btn-sm" disabled={disabled || !permission || !changes.length} onClick={() => void apply()}>{editAllowances ? t('Save allowed actions', 'Enregistrer les opérations autorisées') : t('Apply to selected actions', 'Appliquer aux opérations sélectionnées')}</button>
      {editAllowances && changes.length > 0 && <span className={styles.help}>{t(`${changes.length} unsaved ${changes.length === 1 ? 'change' : 'changes'}`, `${changes.length} ${changes.length === 1 ? 'modification non enregistrée' : 'modifications non enregistrées'}`)}</span>}
    </div>
    <p className={styles.help}>{editAllowances ? t('Removing a saved allowance restores the general policy. The action can still be allowed if that policy allows it. Account and country overrides are preserved.', 'Retirer une autorisation enregistrée rétablit la politique générale. L’opération peut rester autorisée si cette politique le permet. Les exceptions par compte et par pays sont conservées.') : t('Only selected global action settings change. Clearing the selection does not disable saved permissions. Inherit removes explicit global choices. Account and country overrides are preserved.', 'Seuls les choix globaux sélectionnés changent. Effacer la sélection ne désactive pas les autorisations enregistrées. Hériter supprime les choix globaux explicites. Les exceptions par compte et par pays sont conservées.')}</p>
    {progress && <p role="status">{progress}</p>}
    {error && <div className="alert alert-error" role="alert">{error}</div>}{info && <div className="alert alert-success" role="status">{info}</div>}
    {(needsRefresh || denied) && <button className="btn-neutral btn-sm" type="button" disabled={Boolean(progress)} onClick={() => void reload()}>{t('Refresh saved settings', 'Actualiser les réglages enregistrés')}</button>}
    {results.length > 0 && <details className={styles.batchResults} open={Boolean(error)}><summary>{t('Action results', 'Résultats par opération')}</summary><ul>{results.map(row => <li key={row.featureFlagKey}><strong>{crossBorderActionLabel(row.action, locale)}</strong><span>{row.outcome === 'notAttempted' ? t('Not attempted', 'Non tenté') : row.outcome === 'unconfirmed' ? t('Response not confirmed', 'Réponse non confirmée') : t('Update accepted', 'Modification acceptée')} · {row.current ? `${t('Current', 'Actuel')}: ${choiceLabel(crossBorderChoice(row.current.enabled))}` : t('Refresh required', 'Actualisation requise')}</span></li>)}</ul></details>}
  </div>;
}
