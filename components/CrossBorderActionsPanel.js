'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import { crossBorderActions, crossBorderActionLabel } from '@/lib/cross-border-policy';
import CrossBorderTransactionsPanel from './CrossBorderTransactionsPanel';
import styles from './CrossBorderTransactionsPanel.module.css';

export function InternationalTransactionsSettings() {
  const [generalEnabled, setGeneralEnabled] = useState(null);
  return <><CrossBorderTransactionsPanel onPolicyRead={(_key, policy) => setGeneralEnabled(policy.enabled)} /><CrossBorderActionsPanel generalEnabled={generalEnabled} /></>;
}

export default function CrossBorderActionsPanel({ generalEnabled } = {}) {
  const { session } = useAuth(), { locale } = useLocale();
  const fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en;
  const access = session?.tokens?.accessToken?.payload || {}, identity = session?.tokens?.idToken?.payload || {};
  const scope = JSON.stringify([access.sub || identity.sub || '', access['cognito:groups'], access.groups, identity['cognito:groups'], identity.groups]);
  const [resource, setResource] = useState({ scope: '', rows: null, error: '', busy: true });
  const [selection, setSelection] = useState({ scope: '', key: '' });
  const active = useRef(scope), sequence = useRef(0); active.current = scope;
  const previousGeneral = useRef(generalEnabled);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    setResource({ scope, rows: null, error: '', busy: true });
    try {
      const rows = crossBorderActions(await api.featureFlags.crossBorderActions());
      if (request === sequence.current && active.current === scope) setResource({ scope, rows, error: '', busy: false });
    } catch (error) {
      if (request === sequence.current && active.current === scope) setResource({ scope, rows: null, error: error?.message || 'International action settings are unavailable.', busy: false });
    }
  }, [scope]);
  useEffect(() => { setSelection({ scope, key: '' }); }, [scope]);
  useEffect(() => { const requests = sequence; void refresh(); return () => { ++requests.current; }; }, [refresh]);
  useEffect(() => {
    const previous = previousGeneral.current; previousGeneral.current = generalEnabled;
    if (previous != null && previous !== generalEnabled) void refresh();
  }, [generalEnabled, refresh]);
  const rows = resource.scope === scope ? resource.rows : null;
  const selected = rows?.find(row => selection.scope === scope && row.featureFlagKey === selection.key);
  const choice = row => row.enabled == null ? t('Inherit', 'Hériter') : row.enabled ? t('Allow international', 'Autoriser à l’international') : t('Domestic only', 'National uniquement');
  return <section id="international-action-settings" className={`card ${styles.panel}`} aria-labelledby="international-action-title">
    <div className={styles.header}><h2 id="international-action-title">{t('International permissions by action', 'Autorisations internationales par opération')}</h2><button type="button" className="btn-neutral btn-sm" disabled={resource.busy} onClick={() => void refresh()}>{t('Refresh actions', 'Actualiser les opérations')}</button></div>
    <p className={styles.description}>{t('Keep the general policy and choose exceptions for individual operations.', 'Conservez la politique générale et choisissez des exceptions pour certaines opérations.')}</p>
    {resource.busy && <p role="status">{t('Loading action settings…', 'Chargement des opérations…')}</p>}
    {resource.error && <div className="alert alert-error" role="alert">{resource.error}</div>}
    {rows && <label className={styles.field}>{t('Transaction action', 'Opération')}<select aria-label={t('Transaction action', 'Opération')} value={selected?.featureFlagKey || ''} onChange={event => setSelection({ scope, key: event.target.value })}>
      <option value="">{t('Choose an action', 'Choisir une opération')}</option>
      {[...rows].sort((a, b) => crossBorderActionLabel(a.action, locale).localeCompare(crossBorderActionLabel(b.action, locale), locale)).map(row => <option key={row.featureFlagKey} value={row.featureFlagKey}>{crossBorderActionLabel(row.action, locale)} · {choice(row)}</option>)}
    </select></label>}
    {rows?.length === 0 && <p className={styles.help}>{t('No actions are available from the server.', 'Aucune opération disponible sur le serveur.')}</p>}
    {selected && <>
      <code className={styles.actionCode}>{selected.action}</code>
      {['REQUEST_PAYMENT', 'PAY_REQUEST'].includes(selected.action) && <p className={styles.help}>{t('Creating a payment request moves no money. PAY_REQUEST controls its collection.', 'Créer une demande de paiement ne déplace aucun fonds. PAY_REQUEST contrôle son encaissement.')}</p>}
      <CrossBorderTransactionsPanel key={`${scope}:${selected.featureFlagKey}`} flagKey={selected.featureFlagKey} actionLabel={crossBorderActionLabel(selected.action, locale)} onPolicyRead={(key, policy) => {
        if (active.current !== scope) return;
        setResource(previous => previous.scope !== scope || !previous.rows ? previous : { ...previous, rows: previous.rows.map(row => row.featureFlagKey === key ? { ...row, enabled: policy.enabled, effectiveGlobalEnabled: policy.effectiveGlobalEnabled } : row) });
      }} />
    </>}
  </section>;
}
