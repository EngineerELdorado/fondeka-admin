'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { api } from '@/lib/api';
import styles from './BillProductApiAvailability.module.css';

const prefix = 'business_api.bill_products.';
export const billProductApiKey = code => {
  if (typeof code !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,127}$/.test(code)) return null;
  return `${prefix}${code.toLowerCase()}.enabled`;
};
export const supportsBillProductApi = product => !product?.giftCard && ['ELECTRICITY', 'WATER', 'TELEVISION'].includes(product?.type) && Boolean(billProductApiKey(product?.code));
const savedFlag = (value, key) => {
  if (value?.key !== key || typeof value.enabled !== 'boolean') throw new Error('The saved API setting could not be read.');
  return { enabled: value.enabled, verified: true, phase: '', error: '', info: '', denied: false };
};

export function useBillProductApiAvailability() {
  const { session } = useAuth(), { locale } = useLocale();
  const fr = String(locale).startsWith('fr'), t = (en, french) => fr ? french : en;
  const access = session?.tokens?.accessToken?.payload || {}, identity = session?.tokens?.idToken?.payload || {};
  const canWrite = [access['cognito:groups'], access.groups, identity['cognito:groups'], identity.groups]
    .flatMap(value => Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []).some(value => ['ADMIN', 'SUPER_ADMIN'].includes(String(value).trim().toUpperCase()));
  const owner = JSON.stringify([access.sub || identity.sub || '', canWrite]);
  const [resource, setResource] = useState({ owner: '', entries: {}, loading: true, error: '' });
  const mounted = useRef(false), active = useRef(owner), generation = useRef(0), entries = useRef({}), locks = useRef(new Set()), listing = useRef(false), controller = useRef(null);
  active.current = owner;
  const update = (key, value) => {
    entries.current = { ...entries.current, [key]: value };
    setResource(previous => ({ ...previous, owner, entries: entries.current }));
  };
  const refresh = useCallback(async () => {
    if (!mounted.current || active.current !== owner || listing.current || locks.current.size) return;
    listing.current = true; const request = ++generation.current;
    const abort = new AbortController(); controller.current?.abort(); controller.current = abort;
    const current = () => mounted.current && active.current === owner && request === generation.current;
    setResource(previous => ({ ...previous, owner, loading: true, error: '' }));
    try {
      const flags = await api.featureFlags.list({ signal: abort.signal });
      if (!Array.isArray(flags)) throw new Error('API settings are unavailable.');
      const next = {};
      for (const flag of flags) {
        if (!String(flag?.key).startsWith(prefix)) continue;
        if (!/^business_api\.bill_products\.[a-z][a-z0-9_]{0,127}\.enabled$/.test(flag.key) || next[flag.key]) throw new Error('API settings could not be read.');
        next[flag.key] = savedFlag(flag, flag.key);
      }
      if (current()) { entries.current = next; setResource({ owner, entries: next, loading: false, error: '' }); }
    } catch (failure) {
      if (current()) {
        entries.current = Object.fromEntries(Object.entries(entries.current).map(([key, value]) => [key, { ...value, verified: false }]));
        setResource({ owner, entries: entries.current, loading: false, error: failure.message || 'API settings are unavailable.' });
      }
    } finally { if (current()) listing.current = false; }
  }, [owner]);
  useEffect(() => {
    const requests = generation;
    mounted.current = true; listing.current = false; locks.current = new Set(); entries.current = {};
    setResource({ owner, entries: {}, loading: true, error: '' }); void refresh();
    return () => { mounted.current = false; ++requests.current; controller.current?.abort(); };
  }, [owner, refresh]);

  const readCode = async code => {
    const key = billProductApiKey(code);
    if (!key || !mounted.current || active.current !== owner || locks.current.has(key) || listing.current) return;
    locks.current.add(key); const epoch = generation.current;
    const current = () => mounted.current && active.current === owner && epoch === generation.current;
    update(key, { ...entries.current[key], verified: false, phase: 'loading', error: '', info: '' });
    try { const next = savedFlag(await api.featureFlags.get(key), key); if (current()) update(key, next); }
    catch (failure) { if (current()) update(key, { ...entries.current[key], verified: false, phase: '', error: failure.message || 'API setting unavailable.' }); }
    finally { if (current()) locks.current.delete(key); }
  };
  const save = async (product, enabled) => {
    const key = billProductApiKey(product?.code), previous = entries.current[key];
    if (!supportsBillProductApi(product) || !canWrite || !mounted.current || active.current !== owner || listing.current || locks.current.has(key) || !previous?.verified || previous.denied || typeof enabled !== 'boolean' || previous.enabled === enabled) return;
    locks.current.add(key); const epoch = generation.current;
    const current = () => mounted.current && active.current === owner && epoch === generation.current;
    update(key, { ...previous, phase: 'saving', error: '', info: '' });
    try {
      const next = savedFlag(await api.featureFlags.update(key, { enabled }), key);
      if (current()) update(key, { ...next, info: t('API opt-in saved.', 'Activation API enregistrée.') });
    } catch (failure) {
      if (!current()) return;
      if (!Number.isInteger(failure.status) || failure.status >= 500 || failure.status === 408) {
        update(key, { ...previous, verified: false, phase: 'checking', error: '', info: '' });
        try {
          const next = savedFlag(await api.featureFlags.get(key), key);
          if (current()) update(key, { ...next, ...(next.enabled === enabled ? { info: t('API opt-in confirmed.', 'Activation API confirmée.') } : { error: t('The save was not confirmed. The current setting was reloaded.', 'Enregistrement non confirmé. Le réglage actuel a été rechargé.') }) });
        } catch (readError) { if (current()) update(key, { ...previous, phase: '', verified: false, error: t('Outcome unknown. Reload this setting before changing it again.', 'Résultat inconnu. Rechargez ce réglage avant de le modifier.') }); }
      } else update(key, { ...previous, phase: '', error: failure.message, denied: [401, 403].includes(failure.status) });
    } finally { if (current()) locks.current.delete(key); }
  };
  const own = resource.owner === owner;
  return { t, canWrite, entries: own ? resource.entries : {}, loading: !own || resource.loading, error: own ? resource.error : '', busy: resource.loading || Object.values(resource.entries).some(value => value.phase), refresh, readCode, save };
}

export default function BillProductApiAvailability({ product, settings, detailed = false, disabled = false }) {
  const { t } = settings;
  if (!supportsBillProductApi(product)) return <span className={styles.muted}>{t('Not supported', 'Non pris en charge')}</span>;
  const key = billProductApiKey(product.code), entry = settings.entries[key];
  const ready = entry?.verified && !settings.loading;
  const pending = entry?.phase || settings.loading;
  const label = pending === 'saving' ? t('Saving…', 'Enregistrement…') : pending === 'checking' ? t('Checking…', 'Vérification…') : pending ? t('Loading…', 'Chargement…') : ready ? entry.enabled ? t('Enabled', 'Activé') : t('Disabled', 'Désactivé') : t('Unavailable', 'Indisponible');
  return <section className={`${styles.setting} ${detailed ? styles.detailed : ''}`} aria-label={`${t('API opt-in for', 'Activation API de')} ${product.displayName || product.code}`}>
    {detailed && <div><h3>{t('Business API availability', 'Disponibilité API Business')}</h3><code>{product.code}</code></div>}
    <div className={styles.switchRow}>
      {ready && settings.canWrite && <input type="checkbox" role="switch" aria-label={`${t('API opt-in for', 'Activation API de')} ${product.code}`} checked={entry.enabled} disabled={disabled || Boolean(pending) || entry.denied} onChange={event => { if (!disabled) void settings.save(product, event.target.checked); }} />}
      <span className={ready && entry.enabled ? styles.enabled : styles.muted} role={pending ? 'status' : undefined}>{label}</span>
      {!pending && !ready && <button type="button" className="btn-neutral btn-sm" disabled={disabled} onClick={() => void settings.readCode(product.code)}>{t('Reload', 'Recharger')}</button>}
    </div>
    {entry?.error && <small className={styles.error} role="alert">{entry.error}</small>}{entry?.info && <small className={styles.enabled} role="status">{entry.info}</small>}
    {detailed && <>
      <p>{t('Global opt-in, saved immediately and separately from product edits. Account overrides, category rollout and the product’s activation and payment configuration still apply.', 'Activation globale, enregistrée immédiatement et séparément du produit. Les exceptions par compte, le déploiement de la catégorie, l’activation du produit et sa configuration de paiement restent applicables.')}</p>
      {disabled && <small>{t('Save the product’s code, type and gift-card changes before changing API availability.', 'Enregistrez les modifications du code, du type et de la carte-cadeau avant de changer la disponibilité API.')}</small>}
      {!product.active && <small>{t('This product is inactive.', 'Ce produit est inactif.')}</small>}{product.available === false && <small>{t('This product is currently unavailable.', 'Ce produit est actuellement indisponible.')}</small>}
      <Link href={`/dashboard/feature-flags?q=${encodeURIComponent(key)}`}>{t('Account overrides and advanced settings', 'Exceptions par compte et réglages avancés')}</Link>
    </>}
  </section>;
}
