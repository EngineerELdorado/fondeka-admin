'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { anchorUsdProduct, checkedFeeRules, feeTriggers, feePricingSources, feePricingSource, feePricingAllowed, feeMonthlyPrice, feeRuleDraft, feeRuleRequest, feeFractionToPercent, formatFeeAmount, uncertainFeeSave } from '@/lib/anchor-fee-collection';
import { FeePricePreview } from './ProductPurchasePrices';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { ContentModal } from '@/components/ContentModal';
import { Field, Notice, feeDate, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export function FeeRuleEditor({ rule, mappings, rules = [], onSaved, onRecover, onClose }) {
  const { text, locale } = useFeeText(), [draft, setDraft] = useState(() => feeRuleDraft(rule)), [busy, setBusy] = useState(false), [blocked, setBlocked] = useState(false), [error, setError] = useState(null);
  const [previewMapping, setPreviewMapping] = useState('');
  const lock = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const change = key => event => setDraft(value => ({ ...value, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value, ...(key === 'trigger' && !feePricingAllowed(value.pricingSource, event.target.value) ? { pricingSource: 'RULE' } : {}) }));
  const recover = async () => { setBusy(true); try { await onRecover(); } catch (failure) { if (alive.current) setError(failure); } finally { if (alive.current) setBusy(false); } };
  const save = async event => {
    event?.preventDefault(); if (lock.current || blocked) return;
    let body; try { body = feeRuleRequest(draft, rule, mappings, rules); } catch (failure) { setError(failure); return; }
    lock.current = true; setBusy(true); setError(null);
    try {
      const result = rule ? await api.anchorCharges.updateRule(rule.id, body) : await api.anchorCharges.createRule(body);
      checkedFeeRules([result]); if (rule && result.id !== rule.id || feePricingSource(result) !== body.pricingSource) throw Object.assign(new Error(), { code: 'invalidResponse' });
      if (alive.current) onSaved(result);
    } catch (failure) {
      if (!alive.current) return;
      if (uncertainFeeSave(failure) || failure.status === 409 || failure.status === 404) { setBlocked(true); try { await onRecover(); } catch { if (alive.current) setError(Object.assign(new Error(), { code: 'recoveryFailed' })); } }
      else setError(failure);
    } finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const hasSavedScope = rule?.cardProductProviderId != null && !mappings.some(row => row.id === rule.cardProductProviderId);
  const productPricing = draft.pricingSource !== 'RULE', monthlyPricing = draft.pricingSource === 'CARD_PRODUCT_MONTHLY';
  const previewProduct = mappings.find(row => String(row.id) === (draft.cardProductProviderId || previewMapping));
  return <ContentModal title={rule ? `${text('edit')}: ${text(rule.trigger)}` : text('newRule')} closeLabel={text('close')} closeActionLabel={text('close')} onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={save} className={styles.editor}>
      <Notice error>{error ? feeFailure(error, text) : null}</Notice>
      {blocked ? <Notice>{text('recoveryFailed')}</Notice> : null}
      <fieldset disabled={busy || blocked} className={styles.fieldset}>
        <details className={styles.advanced} open={!rule || undefined}><summary>{text('ruleIdentity')}</summary><div className={styles.fieldset}>
        <div className={styles.formGrid}>
          <Field label={text('code')}><input name="code" value={draft.code} onChange={change('code')} disabled={Boolean(rule)} maxLength={64} required /></Field>
          <Field label={text('trigger')}><select name="trigger" value={draft.trigger} onChange={change('trigger')} disabled={Boolean(rule)}>{feeTriggers.map(value => <option key={value} value={value}>{text(value)}</option>)}</select></Field>
        </div>
        <Field label={text('scope')}><select name="cardProductProviderId" value={draft.cardProductProviderId} onChange={change('cardProductProviderId')} disabled={Boolean(rule)}>
          <option value="">{text('allProducts')}</option>{hasSavedScope ? <option value={rule.cardProductProviderId}>{text('mapping')} #{rule.cardProductProviderId}</option> : null}
          {mappings.map(row => <option key={row.id} value={row.id}>{row.label || row.cardBrandName || text('mapping')} · #{row.id} · USD</option>)}
        </select></Field>
        {rule ? <p className={styles.hint}>{text('immutableRule')}</p> : null}
        </div></details>
        <Field label={text('pricingSource')}><select name="pricingSource" value={draft.pricingSource} onChange={change('pricingSource')}>{feePricingSources.map(value => <option key={value} value={value} disabled={!feePricingAllowed(value, draft.trigger)}>{text(value)}</option>)}</select></Field>
        {productPricing ? <div className={styles.evidence}><strong>{text(monthlyPricing ? 'monthlyPriceHelp' : 'productPriceHelp')}</strong><span>{text('productPriceSummary')}</span><Link className={styles.link} href="/dashboard/cards/product-providers">{text('editProductPrices')} ↗</Link>
          <details className={styles.advanced}><summary>{text('previewCustomerFee')}</summary><div className={styles.fieldset}>
          {!draft.cardProductProviderId ? <Field label={text('previewProduct')} hint={text('previewProductHelp')}><select name="previewProduct" value={previewMapping} onChange={event => setPreviewMapping(event.target.value)}><option value="">{text('choosePreviewProduct')}</option>{mappings.map(row => <option key={row.id} value={row.id}>{row.label || text('mapping')} · #{row.id}</option>)}</select></Field> : null}
          {previewProduct ? <FeePricePreview key={`${draft.pricingSource}:${previewProduct.id}`} product={previewProduct} source={draft.pricingSource} showComponents /> : <p className={styles.hint}>{text(draft.cardProductProviderId ? 'mappingsError' : 'choosePreviewProduct')}</p>}
          </div></details>
        </div> : null}
        <fieldset hidden={productPricing} disabled={productPricing} className={styles.fieldset}>
        <div className={styles.formGrid}>
          {[['fixedAmount', 'fixed'], ['percentage', 'percentage'], ['minimumAmount', 'minimum'], ['maximumAmount', 'maximum']].map(([key, label]) => <Field key={key} label={text(label)}><input name={key} inputMode="decimal" value={draft[key]} onChange={change(key)} placeholder={key === 'maximumAmount' ? text('optionalCap') : undefined} /></Field>)}
        </div>
        </fieldset>
        {!productPricing ? <p className={styles.hint}>{text('formulaHelp')} {text('zeroPrice')}</p> : null}
        {draft.trigger === 'MONTHLY' && (monthlyPricing || draft.code === 'MONTHLY_MAINTENANCE') ? <p className={styles.hint}>{text('monthlySchedule')}</p> : null}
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
  const loadMappings = useCallback(async () => { try { const rows = await api.cardProductCardProviders.options(); if (alive.current) { setMappings(rows.filter(anchorUsdProduct)); setMappingError(false); } } catch { if (alive.current) setMappingError(true); } }, []);
  useEffect(() => { alive.current = true; load().catch(() => {}); loadMappings(); return () => { alive.current = false; }; }, [load, loadMappings]);
  const saved = result => { const next = [...rules.filter(row => row.id !== result.id), result].sort((a, b) => a.code.localeCompare(b.code)); setRules(next); onRules(next); onChargesChanged(); setEditor(null); setMessage('ruleSaved'); load().catch(() => {}); };
  const recover = async () => { await load(); if (alive.current) { onChargesChanged(); setEditor(null); setMessage('uncertain'); } };
  return <section id="fee-rules" className={`card ${styles.section}`} aria-busy={loading}>
    <div className={styles.sectionHead}><div><h2>{text('feeTypesTitle')}</h2><p>{text('feeTypesHelp')}</p></div><button className="btn-neutral btn-sm" disabled={loading} onClick={() => load().catch(() => {})}>{text('refresh')}</button></div>
    <Notice error>{error ? feeFailure(error, text) : null}</Notice><Notice>{message ? text(message) : null}</Notice>
    {mappingError ? <div className={styles.hint}>{text('mappingsError')} <button className="btn-neutral btn-sm" onClick={loadMappings}>{text('retry')}</button></div> : null}
    {loading && !rules ? <p role="status">{text('loading')}</p> : rules ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['feeType', 'scope', 'price', 'collectionState'].map(key => <th key={key}>{text(key)}</th>)}<th><span className={styles.srOnly}>{text('edit')}</span></th></tr></thead><tbody>
      {[...rules].sort((a, b) => feeTriggers.indexOf(a.trigger) - feeTriggers.indexOf(b.trigger) || a.code.localeCompare(b.code)).map(rule => { const source = feePricingSource(rule); let monthlyMissing = false;
        if (source === 'CARD_PRODUCT_MONTHLY') { const products = mappings.filter(row => rule.cardProductProviderId == null ? !rules.some(override => override.code === rule.code && override.cardProductProviderId === row.id) : rule.cardProductProviderId === row.id); try { if (!products.length) monthlyMissing = true; products.forEach(feeMonthlyPrice); } catch { monthlyMissing = true; } }
        return <tr key={rule.id}><td><strong>{text(rule.trigger)}</strong><small className={`${styles.sub} ${styles.code}`}>{rule.code}</small></td><td>{rule.cardProductProviderId == null ? text('allProducts') : <>{mappings.find(row => row.id === rule.cardProductProviderId)?.label || `${text('mapping')} #${rule.cardProductProviderId}`}<small className={styles.sub}>{text('override')}</small></>}</td><td>{source !== 'RULE' ? <><Link className={styles.link} href="/dashboard/cards/product-providers">{text(source)} ↗</Link><small className={styles.sub}>{text(source === 'CARD_PRODUCT_MONTHLY' && monthlyMissing ? 'monthlyUnconfigured' : 'productPricesVary')}</small></> : <><strong>{formatFeeAmount(rule.fixedAmount, locale)}</strong>{rule.trigger !== 'MONTHLY' ? ` + ${feeFractionToPercent(rule.percentage)}%` : ''}<small className={styles.sub}>{text('minimum')}: {formatFeeAmount(rule.minimumAmount, locale)}{rule.maximumAmount == null ? '' : ` · ${text('maximum')}: ${formatFeeAmount(rule.maximumAmount, locale)}`}</small></>}</td><td><span className={styles.badge} data-tone={rule.enabled && settings?.enabled ? 'success' : 'neutral'}>{text(!rule.enabled ? 'disabled' : settings == null ? 'unknownCollection' : settings.enabled ? 'enabled' : 'paused')}</span></td><td><button className="btn-neutral btn-sm" disabled={loading} onClick={() => { setEditor({ rule }); setMessage(null); }}>{text('edit')}</button></td></tr>; })}
      {!rules.length ? <tr><td colSpan={5}>{text('noRulesYet')}</td></tr> : null}
    </tbody></table></div> : <button className="btn-neutral" onClick={() => load().catch(() => {})}>{text('retry')}</button>}
    <details className={styles.advanced}><summary>{text('advancedRules')}</summary><p className={styles.hint}>{text('overrideHelp')}</p><button className="btn-neutral btn-sm" disabled={!rules || loading} onClick={() => { setEditor({ rule: null });setMessage(null); }}>{text('addRule')}</button></details>
    {editor ? <FeeRuleEditor key={editor.rule?.id || 'new'} rule={editor.rule} mappings={mappings} rules={rules} onSaved={saved} onRecover={recover} onClose={() => setEditor(null)} /> : null}
  </section>;
}
