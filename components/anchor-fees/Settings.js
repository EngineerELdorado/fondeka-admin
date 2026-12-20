'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { checkedFeeSettings, maintenanceModes, purchaseFeeTimings, uncertainFeeSave } from '@/lib/anchor-fee-collection';
import { Field, Notice, feeDate, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

const settingsDraft = saved => ({ enabled: saved.enabled, revenueAccountId: saved.revenueAccountId ?? '', maintenanceMode: saved.maintenanceMode ?? '', purchaseFeeTiming: saved.purchaseFeeTiming ?? '' });
export default function Settings({ rules, onSettings, onMonthlyFees, onStatus }) {
  const { text, locale } = useFeeText();
  const [saved, setSaved] = useState(null), [draft, setDraft] = useState(null), [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [error, setError] = useState(null), [message, setMessage] = useState(null), [blocked, setBlocked] = useState(false);
  const alive = useRef(true), lock = useRef(false);
  const load = useCallback(async () => {
    setLoading(true);onStatus?.('loading');
    try { const result = checkedFeeSettings(await api.anchorCharges.settings()); if (!alive.current) return; setSaved(result); setDraft(settingsDraft(result)); setBlocked(false); setError(null); onSettings(result);onStatus?.('ready');return result; }
    catch (failure) { if (alive.current) { setError(failure); setBlocked(true);onSettings(null);onStatus?.('error'); } throw failure; }
    finally { if (alive.current) setLoading(false); }
  }, [onSettings, onStatus]);
  useEffect(() => { alive.current = true; load().catch(() => {}); return () => { alive.current = false; }; }, [load]);
  const save = async event => {
    event?.preventDefault();
    if (lock.current || loading || blocked || !saved || !draft || draft.enabled && !draft.revenueAccountId.trim()) return;
    lock.current = true; setSaving(true); setError(null); setMessage(null);
    try {
      const body = { enabled: draft.enabled, revenueAccountId: draft.revenueAccountId.trim() || null, version: saved.version, ...(maintenanceModes.includes(draft.maintenanceMode) ? { maintenanceMode: draft.maintenanceMode } : {}), ...(purchaseFeeTimings.includes(draft.purchaseFeeTiming) ? { purchaseFeeTiming: draft.purchaseFeeTiming } : {}) };
      const result = checkedFeeSettings(await api.anchorCharges.saveSettings(body));
      if (body.maintenanceMode && result.maintenanceMode !== body.maintenanceMode || body.purchaseFeeTiming && result.purchaseFeeTiming !== body.purchaseFeeTiming) throw Object.assign(new Error(), { code: 'invalidResponse' });
      if (!alive.current) return;
      setSaved(result); setDraft(settingsDraft(result)); onSettings(result); setMessage('settingsSaved');
    } catch (failure) {
      if (!alive.current) return;
      if (failure.status === 409 || uncertainFeeSave(failure)) {
        setBlocked(true);
        try { await load(); if (alive.current) setMessage(failure.status === 409 ? 'stale' : 'uncertain'); }
        catch { if (alive.current) setMessage('recoveryFailed'); }
      } else setError(failure);
    } finally { lock.current = false; if (alive.current) setSaving(false); }
  };
  const state = !saved ? null : !saved.enabled ? saved.revenueAccountId ? 'off' : 'waiting' : rules && !rules.some(rule => rule.enabled) ? 'noRules' : 'on';
  const dirty = saved && draft && (draft.enabled !== saved.enabled || (draft.revenueAccountId.trim() || null) !== saved.revenueAccountId || draft.maintenanceMode !== (saved.maintenanceMode ?? '') || draft.purchaseFeeTiming !== (saved.purchaseFeeTiming ?? ''));
  return <section id="collection-settings" className={`card ${styles.section}`} aria-busy={loading || saving}>
    <div className={styles.sectionHead}><div><h2>{text('settings')}</h2><p>{text('setupHelp')}</p></div>{state ? <span className={styles.badge} data-tone={saved.enabled ? 'success' : 'neutral'}>{text(state)}</span> : null}</div>
    <Notice error>{error ? feeFailure(error, text) : null}</Notice><Notice>{message ? text(message) : null}</Notice>
    {!draft ? <div className={styles.actions}>{loading ? text('loading') : <button className="btn-neutral" onClick={() => load().catch(() => {})}>{text('retry')}</button>}</div> : <form onSubmit={save}>
      <fieldset disabled={loading || saving || blocked} className={styles.fieldset}>
        <div className={styles.setupStep}><span className={styles.stepNumber}>1</span><div className={styles.fieldset}>
          <Field label={text('account')} hint={text('accountHelp')}><input name="revenueAccountId" value={draft.revenueAccountId} maxLength={384} autoComplete="off" onChange={event => setDraft(value => ({ ...value, revenueAccountId: event.target.value }))} /></Field>
        </div></div>
        <div className={styles.setupStep}><span className={styles.stepNumber}>2</span><div className={styles.fieldset}>
        {saved.maintenanceMode != null ? <Field label={text('maintenanceMode')} hint={text('maintenanceModeHelp')}><select name="maintenanceMode" value={draft.maintenanceMode} onChange={event => setDraft(value => ({ ...value, maintenanceMode: event.target.value }))}>{maintenanceModes.map(mode => <option key={mode} value={mode}>{text(`mode${mode}`)}</option>)}</select></Field> : <p className={styles.hint}>{text('maintenanceModeUnavailable')}</p>}
        {saved.purchaseFeeTiming != null ? <Field label={text('purchaseFeeTiming')} hint={text('purchaseFeeTimingHelp')}><select name="purchaseFeeTiming" value={draft.purchaseFeeTiming} onChange={event => setDraft(value => ({ ...value, purchaseFeeTiming: event.target.value }))}>{purchaseFeeTimings.map(timing => <option key={timing} value={timing}>{text(`timing${timing}`)}</option>)}</select></Field> : <p className={styles.hint}>{text('purchaseFeeTimingUnavailable')}</p>}
        </div></div>
        <div className={styles.setupStep}><span className={styles.stepNumber}>3</span><div className={styles.fieldset}>
        <label className={styles.switchRow}><input type="checkbox" checked={draft.enabled} disabled={!draft.enabled && !draft.revenueAccountId.trim()} onChange={event => setDraft(value => ({ ...value, enabled: event.target.checked }))} /><span><strong>{text('collect')}</strong><small>{text('switchHelp')}</small></span></label>
        {!draft.revenueAccountId.trim() ? <p className={styles.hint}>{text('activationNeedsAccount')}</p> : null}
        </div></div>
        <details className={styles.advanced}><summary>{text('settingsDetails')}</summary><p className={styles.hint}>{text(draft.maintenanceMode === 'MANUAL' ? 'manualModeHelp' : 'automaticModeHelp')}</p><p className={styles.hint}>{text('activated')}: {saved.enabledAt ? feeDate(saved.enabledAt, locale) : text('never')}</p></details>
        {saved.maintenanceMode === 'MANUAL' ? <a className={styles.link} href="#maintenance-batches" onClick={event => { if (onMonthlyFees) { event.preventDefault();onMonthlyFees(); } }}>{text('openMonthlyFees')} →</a> : null}
        <div className={styles.actions}><button type="submit" className="btn-primary" disabled={!dirty || draft.enabled && !draft.revenueAccountId.trim()}>{saving ? text('saving') : text('save')}</button>{dirty ? <button type="button" className="btn-neutral" onClick={() => setDraft(settingsDraft(saved))}>{text('cancel')}</button> : null}</div>
      </fieldset>
      {blocked ? <button type="button" className="btn-neutral" disabled={loading || saving} onClick={() => load().then(() => setMessage('uncertain')).catch(() => {})}>{text('reload')}</button> : null}
    </form>}
  </section>;
}
