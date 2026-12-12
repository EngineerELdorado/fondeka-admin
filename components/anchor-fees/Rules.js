'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { checkedFeeRules, feeTriggers, feeRuleDraft, feeRuleRequest, feeFractionToPercent, formatFeeAmount, uncertainFeeSave } from '@/lib/anchor-fee-collection';
import { ContentModal } from '@/components/ContentModal';
import { Field, Notice, feeDate, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export function FeeRuleEditor({ rule, mappings, onSaved, onRecover, onClose }) {
  const { text, locale } = useFeeText(), [draft, setDraft] = useState(() => feeRuleDraft(rule)), [busy, setBusy] = useState(false), [blocked, setBlocked] = useState(false), [error, setError] = useState(null);
  const lock = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const change = key => event => setDraft(value => ({ ...value, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
  const recover = async () => { setBusy(true); try { await onRecover(); } catch (failure) { if (alive.current) setError(failure); } finally { if (alive.current) setBusy(false); } };
  const save = async event => {
    event?.preventDefault(); if (lock.current || blocked) return;
    let body; try { body = feeRuleRequest(draft, rule, mappings); } catch (failure) { setError(failure); return; }
    lock.current = true; setBusy(true); setError(null);
    try {
      const result = rule ? await api.anchorCharges.updateRule(rule.id, body) : await api.anchorCharges.createRule(body);
      checkedFeeRules([result]); if (rule && result.id !== rule.id) throw Object.assign(new Error(), { code: 'invalidResponse' });
      if (alive.current) onSaved(result);
    } catch (failure) {
      if (!alive.current) return;
      if (uncertainFeeSave(failure) || failure.status === 409 || failure.status === 404) { setBlocked(true); try { await onRecover(); } catch { if (alive.current) setError(Object.assign(new Error(), { code: 'recoveryFailed' })); } }
      else setError(failure);
    } finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const hasSavedScope = rule?.cardProductProviderId != null && !mappings.some(row => row.id === rule.cardProductProviderId);
  return <ContentModal title={text(rule ? 'editRule' : 'newRule')} closeLabel={text('close')} closeActionLabel={text('close')} onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={save} className={styles.editor}>
      <Notice error>{error ? feeFailure(error, text) : null}</Notice>
      {blocked ? <Notice>{text('recoveryFailed')}</Notice> : null}
      <fieldset disabled={busy || blocked} className={styles.fieldset}>
        <div className={styles.formGrid}>
          <Field label={text('code')}><input name="code" value={draft.code} onChange={change('code')} disabled={Boolean(rule)} maxLength={64} required /></Field>
          <Field label={text('trigger')}><select name="trigger" value={draft.trigger} onChange={change('trigger')} disabled={Boolean(rule)}>{feeTriggers.map(value => <option key={value} value={value}>{text(value)}</option>)}</select></Field>
        </div>
        <Field label={text('scope')}><select name="cardProductProviderId" value={draft.cardProductProviderId} onChange={change('cardProductProviderId')} disabled={Boolean(rule)}>
          <option value="">{text('allProducts')}</option>{hasSavedScope ? <option value={rule.cardProductProviderId}>{text('mapping')} #{rule.cardProductProviderId}</option> : null}
          {mappings.map(row => <option key={row.id} value={row.id}>{row.label || row.cardBrandName || text('mapping')} · #{row.id} · USD</option>)}
        </select></Field>
        {rule ? <p className={styles.hint}>{text('immutableRule')}</p> : null}
        <div className={styles.formGrid}>
          {[['fixedAmount', 'fixed'], ['percentage', 'percentage'], ['minimumAmount', 'minimum'], ['maximumAmount', 'maximum']].map(([key, label]) => <Field key={key} label={text(label)}><input name={key} inputMode="decimal" value={draft[key]} onChange={change(key)} placeholder={key === 'maximumAmount' ? text('optionalCap') : undefined} /></Field>)}
        </div>
        <p className={styles.hint}>{text('formulaHelp')} {text('zeroPrice')}</p>
        <Field label={text('description')}><textarea name="description" value={draft.description} maxLength={200} required rows={2} onChange={change('description')} /></Field>
        <details className={styles.advanced}><summary>{text('advanced')}{draft.trigger !== 'MONTHLY' && !draft.alreadyCollectedField ? ' *' : ''}</summary><div className={styles.fieldset}>
          <Field label={text('field')} hint={text('fieldHelp')}><input name="alreadyCollectedField" value={draft.alreadyCollectedField} onChange={change('alreadyCollectedField')} maxLength={64} /></Field>
          <label className={styles.switchRow}><input name="collectWhenUnreported" type="checkbox" checked={draft.collectWhenUnreported} onChange={change('collectWhenUnreported')} /><span><strong>{text('unreported')}</strong><small>{text('unreportedHelp')}</small></span></label>
        </div></details>
        <label className={styles.switchRow}><input name="enabled" type="checkbox" checked={draft.enabled} onChange={change('enabled')} /><span><strong>{text('enabled')}</strong><small>{text('disableHelp')}</small></span></label>
        {rule?.enabledAt ? <div className={styles.hint}>{text('activated')}: {feeDate(rule.enabledAt, locale)}</div> : null}
        <div className={styles.actions}><button type="submit" className="btn-primary">{busy ? text('saving') : text(rule ? 'save' : 'create')}</button></div>
      </fieldset>
      {blocked ? <button type="button" disabled={busy} className="btn-neutral" onClick={recover}>{text('reload')}</button> : null}
    </form>
  </ContentModal>;
}

export default function Rules({ settings, onRules, onChargesChanged }) {
  const { text, locale } = useFeeText(), [rules, setRules] = useState(null), [mappings, setMappings] = useState([]), [mappingError, setMappingError] = useState(false), [loading, setLoading] = useState(true), [error, setError] = useState(null), [message, setMessage] = useState(null), [editor, setEditor] = useState(null);
  const alive = useRef(true), requestId = useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current; setLoading(true); setError(null);
    try { const result = checkedFeeRules(await api.anchorCharges.rules()); if (alive.current && id === requestId.current) { setRules(result); onRules(result); } return result; }
    catch (failure) { if (alive.current && id === requestId.current) { setError(failure); setRules(null); onRules(null); } throw failure; }
    finally { if (alive.current && id === requestId.current) setLoading(false); }
  }, [onRules]);
  const loadMappings = useCallback(async () => { try { const rows = await api.cardProductCardProviders.options(); if (alive.current) { setMappings(rows.filter(row => row.cardProviderName === 'ANCHOR' && row.currency === 'USD')); setMappingError(false); } } catch { if (alive.current) setMappingError(true); } }, []);
  useEffect(() => { alive.current = true; load().catch(() => {}); loadMappings(); return () => { alive.current = false; }; }, [load, loadMappings]);
  const saved = result => { const next = [...rules.filter(row => row.id !== result.id), result].sort((a, b) => a.code.localeCompare(b.code)); setRules(next); onRules(next); onChargesChanged(); setEditor(null); setMessage('ruleSaved'); load().catch(() => {}); };
  const recover = async () => { await load(); if (alive.current) { onChargesChanged(); setEditor(null); setMessage('uncertain'); } };
  return <section id="fee-rules" className={`card ${styles.section}`} aria-busy={loading}>
    <div className={styles.sectionHead}><div><h2>{text('rules')}</h2><p>{text('ruleHelp')}</p></div><div className={styles.actions}><button className="btn-neutral" disabled={loading} onClick={() => load().catch(() => {})}>{text('refresh')}</button><button className="btn-primary" disabled={!rules || loading} onClick={() => { setEditor({ rule: null }); setMessage(null); }}>{text('addRule')}</button></div></div>
    <Notice error>{error ? feeFailure(error, text) : null}</Notice><Notice>{message ? text(message) : null}</Notice>
    {mappingError ? <div className={styles.hint}>{text('mappingsError')} <button className="btn-neutral btn-sm" onClick={loadMappings}>{text('retry')}</button></div> : null}
    {loading && !rules ? <p role="status">{text('loading')}</p> : rules ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['code', 'trigger', 'scope', 'price', 'status'].map(key => <th key={key}>{text(key)}</th>)}<th><span className={styles.srOnly}>{text('edit')}</span></th></tr></thead><tbody>
      {rules.map(rule => <tr key={rule.id}><td><strong className={styles.code}>{rule.code}</strong></td><td>{text(rule.trigger)}</td><td>{rule.cardProductProviderId == null ? text('allProducts') : <>{mappings.find(row => row.id === rule.cardProductProviderId)?.label || `${text('mapping')} #${rule.cardProductProviderId}`}<small className={styles.sub}>{text('override')}</small></>}</td><td><strong>{formatFeeAmount(rule.fixedAmount, locale)}</strong>{rule.trigger !== 'MONTHLY' ? ` + ${feeFractionToPercent(rule.percentage)}%` : ''}<small className={styles.sub}>{text('minimum')}: {formatFeeAmount(rule.minimumAmount, locale)}{rule.maximumAmount == null ? '' : ` · ${text('maximum')}: ${formatFeeAmount(rule.maximumAmount, locale)}`}</small></td><td><span className={styles.badge} data-tone={rule.enabled && settings?.enabled ? 'success' : 'neutral'}>{text(!rule.enabled ? 'disabled' : settings == null ? 'unknownCollection' : settings.enabled ? 'enabled' : 'paused')}</span></td><td><button className="btn-neutral btn-sm" disabled={loading} onClick={() => { setEditor({ rule }); setMessage(null); }}>{text('edit')}</button></td></tr>)}
      {!rules.length ? <tr><td colSpan={6}>{text('noRulesYet')}</td></tr> : null}
    </tbody></table></div> : <button className="btn-neutral" onClick={() => load().catch(() => {})}>{text('retry')}</button>}
    <p className={styles.hint}>{text('overrideHelp')}</p>
    {editor ? <FeeRuleEditor key={editor.rule?.id || 'new'} rule={editor.rule} mappings={mappings} onSaved={saved} onRecover={recover} onClose={() => setEditor(null)} /> : null}
  </section>;
}
