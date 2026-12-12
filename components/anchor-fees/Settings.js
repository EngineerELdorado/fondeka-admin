'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { checkedFeeSettings, uncertainFeeSave } from '@/lib/anchor-fee-collection';
import { Field, Notice, feeDate, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export default function Settings({ rules, onSettings }) {
  const { text, locale } = useFeeText();
  const [saved, setSaved] = useState(null), [draft, setDraft] = useState(null), [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [error, setError] = useState(null), [message, setMessage] = useState(null), [blocked, setBlocked] = useState(false);
  const alive = useRef(true), lock = useRef(false);
  const load = useCallback(async () => {
    setLoading(true);
    try { const result = checkedFeeSettings(await api.anchorCharges.settings()); if (!alive.current) return; setSaved(result); setDraft({ enabled: result.enabled, revenueAccountId: result.revenueAccountId ?? '' }); setBlocked(false); setError(null); onSettings(result); return result; }
    catch (failure) { if (alive.current) { setError(failure); setBlocked(true); } throw failure; }
    finally { if (alive.current) setLoading(false); }
  }, [onSettings]);
  useEffect(() => { alive.current = true; load().catch(() => {}); return () => { alive.current = false; }; }, [load]);
  const save = async event => {
    event?.preventDefault();
    if (lock.current || loading || blocked || !saved || !draft || draft.enabled && !draft.revenueAccountId.trim()) return;
    lock.current = true; setSaving(true); setError(null); setMessage(null);
    try {
      const body = { enabled: draft.enabled, revenueAccountId: draft.revenueAccountId.trim() || null, version: saved.version };
      const result = checkedFeeSettings(await api.anchorCharges.saveSettings(body));
      if (!alive.current) return;
      setSaved(result); setDraft({ enabled: result.enabled, revenueAccountId: result.revenueAccountId ?? '' }); onSettings(result); setMessage('settingsSaved');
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
  const dirty = saved && draft && (draft.enabled !== saved.enabled || (draft.revenueAccountId.trim() || null) !== saved.revenueAccountId);
  return <section id="collection-settings" className={`card ${styles.section}`} aria-busy={loading || saving}>
    <div className={styles.sectionHead}><h2>{text('settings')}</h2>{state ? <span className={styles.badge} data-tone={saved.enabled ? 'success' : 'neutral'}>{text(state)}</span> : null}</div>
    <Notice error>{error ? feeFailure(error, text) : null}</Notice><Notice>{message ? text(message) : null}</Notice>
    {!draft ? <div className={styles.actions}>{loading ? text('loading') : <button className="btn-neutral" onClick={() => load().catch(() => {})}>{text('retry')}</button>}</div> : <form onSubmit={save}>
      <fieldset disabled={loading || saving || blocked} className={styles.fieldset}>
        <label className={styles.switchRow}><input type="checkbox" checked={draft.enabled} disabled={!draft.enabled && !draft.revenueAccountId.trim()} onChange={event => setDraft(value => ({ ...value, enabled: event.target.checked }))} /><span><strong>{text('collect')}</strong><small>{text('switchHelp')}</small></span></label>
        <div className={styles.settingsGrid}>
          <Field label={text('account')} hint={text('accountHelp')}><input name="revenueAccountId" value={draft.revenueAccountId} maxLength={384} autoComplete="off" onChange={event => setDraft(value => ({ ...value, revenueAccountId: event.target.value }))} /></Field>
          <div className={styles.evidence}><span>{text('activated')}</span><strong>{saved.enabledAt ? feeDate(saved.enabledAt, locale) : text('never')}</strong></div>
        </div>
        <div className={styles.actions}><button type="submit" className="btn-primary" disabled={!dirty || draft.enabled && !draft.revenueAccountId.trim()}>{saving ? text('saving') : text('save')}</button>{dirty ? <button type="button" className="btn-neutral" onClick={() => setDraft({ enabled: saved.enabled, revenueAccountId: saved.revenueAccountId ?? '' })}>{text('cancel')}</button> : null}</div>
      </fieldset>
      {blocked ? <button type="button" className="btn-neutral" disabled={loading || saving} onClick={() => load().then(() => setMessage('uncertain')).catch(() => {})}>{text('reload')}</button> : null}
    </form>}
  </section>;
}
