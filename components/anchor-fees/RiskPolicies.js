'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatFeeAmount, uncertainFeeSave } from '@/lib/anchor-fee-collection';
import { checkedRiskPolicies, checkedRiskProfiles, inactivityBody, riskMajor, riskMapping, riskMoneyToMinor, riskPolicyBody } from '@/lib/anchor-card-risk';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { ContentModal } from '@/components/ContentModal';
import { Field, Notice, feeDate, feeFailure, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

const productName = row => `${row.cardProductDisplayName || row.cardProductName || row.name || 'Anchor USD'} · #${row.id}`;
export function RiskPolicyEditor({ policy, mappings, profile, settings, initialProductId, onSaved, onReload, onClose }) {
  const { text, locale } = useFeeText();
  const [productId, setProductId] = useState(String(policy?.product_id || initialProductId || ''));
  const [draft, setDraft] = useState(() => ({ enabled: policy?.enabled || false, own: policy ? riskMajor(policy.own_decline_fee_minor) : '', reasons: (policy?.insufficient_reasons || ['INSUFFICIENT_FUNDS']).join('\n'), tierConfirmed: false, applyProviderPricing: false, allowFrozenCardRepayment: policy?.allow_frozen_card_repayment || false, frozenConfirmed: false }));
  const [busy, setBusy] = useState(false), [blocked, setBlocked] = useState(false), [error, setError] = useState(null);
  const alive = useRef(true), lock = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const change = key => event => setDraft(value => ({ ...value, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
  let preview = null;
  try { const own = riskMoneyToMinor(draft.own), cost = riskMoneyToMinor(profile.costs.insufficientFundsDecline); preview = { own, cost, total: own + cost }; } catch { /* An explicit valid own fee is required before preview. */ }
  const submit = async event => {
    event.preventDefault(); if (lock.current || blocked) return;
    let body; try { body = riskPolicyBody(draft, policy, mappings.find(row => String(row.id) === productId), settings); } catch (failure) { setError(failure); return; }
    lock.current = true; setBusy(true); setError(null);
    try {
      const saved = checkedRiskPolicies([await api.anchorCardRisk.savePolicy(productId, body)])[0];
      if (String(saved.product_id) !== productId || saved.version !== body.version + 1 || saved.enabled !== body.enabled || String(saved.own_decline_fee_minor) !== String(body.ownDeclineFeeMinor) || saved.allow_frozen_card_repayment !== body.allowFrozenCardRepayment || JSON.stringify([...saved.insufficient_reasons].sort()) !== JSON.stringify([...body.insufficientReasons].sort())) throw { code: 'riskInvalidResponse' };
      if (alive.current) onSaved(saved);
    } catch (failure) { if (alive.current) { setError(failure); if (uncertainFeeSave(failure) || failure.status === 409) setBlocked(true); } }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  return <ContentModal title={text(policy ? 'riskEditPolicy' : 'riskEnroll')} closeLabel={text('close')} closeActionLabel={text('close')} onClose={() => { if (!busy) onClose(); }}>
    <form className={styles.editor} onSubmit={submit}>
      <Notice error>{error ? feeFailure(error, text) : null}</Notice>
      {blocked ? <Notice>{text('riskPolicyUncertain')}<div><button className="btn-neutral" type="button" disabled={busy} onClick={onReload}>{text('riskPolicyReload')}</button></div></Notice> : null}
      <fieldset className={styles.fieldset} disabled={busy || blocked}>
        <Field label={text('riskProduct')} hint={text('riskMappingHelp')}><select name="riskProductId" value={productId} disabled={Boolean(policy)} required onChange={event => { setProductId(event.target.value); setDraft(value => ({ ...value, tierConfirmed: false })); }}><option value="">{text('riskSelectProduct')}</option>{mappings.filter(row => riskMapping(row) || policy && String(row.id) === String(policy.product_id)).map(row => <option key={row.id} value={row.id}>{productName(row)}</option>)}</select></Field>
        <p className={styles.hint}>{text('riskProfileHelp')}</p>
        <label className={styles.switchRow}><input name="riskTierConfirmed" type="checkbox" checked={draft.tierConfirmed} onChange={change('tierConfirmed')} /><span>{text('riskTierConfirm')}</span></label>
        <label className={styles.switchRow}><input name="riskPolicyEnabled" type="checkbox" checked={draft.enabled} disabled={!draft.enabled && (!settings?.enabled || !settings.revenueAccountId)} onChange={change('enabled')} /><span>{text('riskEnable')}</span></label>
        {!settings?.enabled || !settings.revenueAccountId ? <Notice>{text('riskCollectionNeeded')} <Link className={styles.link} href="/dashboard/cards/anchor-fees#collection-settings">{text('riskBack')} ↗</Link></Notice> : null}
        <Field label={text('riskOwnAmount')} hint={text('riskOwnHelp')}><input name="riskOwnDeclineFee" inputMode="decimal" value={draft.own} onChange={change('own')} required /></Field>
        {preview ? <div className={styles.pricePreview}><strong>{text('riskCombined', { total: formatFeeAmount(preview.total, locale, true), cost: formatFeeAmount(preview.cost, locale, true), own: formatFeeAmount(preview.own, locale, true) })}</strong><p className={styles.hint}>{text('riskPerDecline')}</p></div> : null}
        <Field label={text('riskReasons')} hint={text('riskReasonsHelp')}><textarea name="riskInsufficientReasons" value={draft.reasons} rows={3} onChange={change('reasons')} required /></Field>
        <details className={styles.advanced}><summary>{text('riskAdvanced')}</summary><div className={styles.editor}>
          <label className={styles.switchRow}><input name="riskApplyProviderPrices" type="checkbox" checked={draft.applyProviderPricing} onChange={change('applyProviderPricing')} /><span>{text('riskApplyPrices')}<small>{text('riskApplyPricesHelp')}</small></span></label>
          <Link className={styles.link} href="/dashboard/cards/product-providers">{text('riskEditPrices')} ↗</Link>
          <label className={styles.switchRow}><input name="riskFrozenCardRepayment" type="checkbox" checked={draft.allowFrozenCardRepayment} onChange={change('allowFrozenCardRepayment')} /><span>{text('riskFrozen')}<small>{text('riskFrozenHelp')}</small></span></label>
          {draft.allowFrozenCardRepayment && !policy?.allow_frozen_card_repayment ? <label className={styles.switchRow}><input name="riskFrozenConfirmed" type="checkbox" checked={draft.frozenConfirmed} onChange={change('frozenConfirmed')} /><span>{text('riskFrozenConsent')}</span></label> : null}
        </div></details>
        {policy ? <dl className={styles.detailGrid}><div><dt>{text('riskVersion')}</dt><dd>{policy.version}</dd></div><div><dt>{text('riskActivated')}</dt><dd>{feeDate(policy.enabled_at, locale)}</dd></div></dl> : null}
        <button type="submit" className="btn-primary">{text(busy ? 'saving' : 'riskSavePolicy')}</button>
      </fieldset>
    </form>
  </ContentModal>;
}
export function InactivityPricing({ profile, onReload, onSaved }) {
  const { text, locale } = useFeeText();
  const [provider, setProvider] = useState(profile.costs.inactivity);
  const [own, setOwn] = useState(profile.costs.ownInactivity);
  const [busy, setBusy] = useState(false), [blocked, setBlocked] = useState(false), [error, setError] = useState(null);
  const lock = useRef(false);
  let body, changed = false;
  try {
    body = inactivityBody(profile, provider, own);
    changed = body.providerCostMinor !== riskMoneyToMinor(profile.costs.inactivity) || body.ownFeeMinor !== riskMoneyToMinor(profile.costs.ownInactivity);
  } catch { /* Invalid prices are never submitted. */ }
  const submit = async event => {
    event.preventDefault();
    if (lock.current || blocked || !body || !changed) return;
    lock.current = true; setBusy(true); setError(null);
    try {
      const row = checkedRiskProfiles([await api.anchorCardRisk.saveInactivity(profile.code, body)])[0];
      if (row.code !== profile.code || row.version !== body.version + 1 || riskMoneyToMinor(row.costs.inactivity) !== body.providerCostMinor || riskMoneyToMinor(row.costs.ownInactivity) !== body.ownFeeMinor) throw { code: 'riskInvalidResponse' };
      onSaved();
    } catch (failure) {
      setError(failure);
      if (uncertainFeeSave(failure) || failure.status === 409 || failure.code === 'riskInvalidResponse') setBlocked(true);
    } finally { lock.current = false; setBusy(false); }
  };
  return <form className={styles.editor} onSubmit={submit}>
    <h3>{text('riskInactivity')}</h3>
    <p className={styles.hint}>{text('riskInactivityHelp')}</p>
    <Notice error>{error ? feeFailure(error, text) : null}</Notice>
    {blocked ? <button className="btn-neutral" type="button" onClick={onReload}>{text('riskPolicyReload')}</button> : null}
    <fieldset className={styles.fieldset} disabled={busy || blocked}>
      <div className={styles.detailGrid}>
        <Field label={text('riskInactivityProvider')}><input name="inactivityProvider" inputMode="decimal" value={provider} onChange={event => setProvider(event.target.value)} required /></Field>
        <Field label={text('riskInactivityOwn')}><input name="inactivityOwn" inputMode="decimal" value={own} onChange={event => setOwn(event.target.value)} required /></Field>
      </div>
      {body ? <strong aria-live="polite">{text('riskInactivityTotal', { total: formatFeeAmount(body.providerCostMinor + body.ownFeeMinor, locale, true) })}</strong> : <Notice error>{text('riskInactivityInvalid')}</Notice>}
      <div><button className="btn-primary btn-sm" type="submit" disabled={!body || !changed || busy || blocked}>{text(busy ? 'saving' : 'riskInactivitySave')}</button></div>
    </fieldset>
  </form>;
}

export default function RiskPolicies({ settings, onSettingsChanged }) {
  const { text, locale } = useFeeText(), [policies, setPolicies] = useState(null), [profiles, setProfiles] = useState([]), [mappings, setMappings] = useState([]), [editor, setEditor] = useState(null), [loading, setLoading] = useState(true), [error, setError] = useState(null), [message, setMessage] = useState(null);
  const alive = useRef(true), sequence = useRef(0);
  const load = useCallback(async () => {
    const id = ++sequence.current; setLoading(true); setError(null);
    try {
      const [saved, costs, products] = await Promise.all([api.anchorCardRisk.policies(), api.anchorCardRisk.profiles(), api.cardProductCardProviders.options()]);
      const checked = checkedRiskPolicies(saved), checkedProfiles = checkedRiskProfiles(costs);
      if (!Array.isArray(products)) throw { code: 'riskInvalidResponse' };
      if (alive.current && id === sequence.current) { setPolicies(checked); setProfiles(checkedProfiles); setMappings(products); }
    } catch (failure) { if (alive.current && id === sequence.current) { setError(failure); setPolicies(null); } }
    finally { if (alive.current && id === sequence.current) setLoading(false); }
  }, []);
  useEffect(() => { alive.current = true; load(); return () => { alive.current = false; }; }, [load]);
  const profile = profiles.find(row => row.code === 'ANCHOR_USD_5000_2026'), candidates = mappings.filter(riskMapping);
  const entries = [...new Map([...candidates.map(row => [String(row.id), row]), ...(policies || []).map(policy => [String(policy.product_id), mappings.find(row => String(row.id) === String(policy.product_id)) || { id: policy.product_id }])]).values()];
  return <section className={`card ${styles.section}`} aria-busy={loading}>
    <div className={styles.sectionHead}><div><h2>{text('riskPolicies')}</h2><p>{text('riskProfileHelp')}</p></div><div className={styles.actions}><button className="btn-neutral btn-sm" type="button" disabled={loading} onClick={load}>{text('riskRefresh')}</button><button className="btn-primary btn-sm" type="button" disabled={loading || !policies || !profile || !candidates.some(row => !policies.some(policy => String(policy.product_id) === String(row.id)))} onClick={() => setEditor({ policy: null })}>{text('riskEnroll')}</button></div></div>
    <Notice error>{error ? feeFailure(error, text) : null}</Notice><Notice>{message ? text(message) : null}</Notice>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{['riskProduct', 'status', 'riskOwn', 'riskActivated', 'riskActions'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead><tbody>{entries.map(mapping => { const policy = policies?.find(row => String(row.product_id) === String(mapping.id)); return <tr key={mapping.id}><td>{productName(mapping)}<span className={styles.sub}>{mapping.cardProviderName || '—'} · {mapping.providerCurrency || mapping.currency || '—'}</span></td><td><span className={styles.badge} data-tone={policy?.enabled ? 'success' : 'neutral'}>{text(!policy ? 'riskNotEnrolled' : policy.enabled ? 'riskPolicyOn' : 'riskPolicyOff')}</span></td><td>{policy ? formatFeeAmount(policy.own_decline_fee_minor, locale, true) : '—'}</td><td>{feeDate(policy?.enabled_at, locale)}</td><td><button className="btn-neutral btn-sm" type="button" disabled={loading || !policies || !profile || !riskMapping(mapping)} onClick={() => setEditor({ policy: policy || null, productId: mapping.id })}>{text(policy ? 'riskEditPolicy' : 'riskEnroll')}</button></td></tr>; })}</tbody></table></div>
    {!loading && policies && !entries.length ? <Notice>{text('riskNoProducts')}</Notice> : null}
    {!loading && policies && profile?.costs.ownInactivity != null && profile.costs.autoDeleteAfterMonths === 4 ?
      <InactivityPricing key={profile.version} profile={profile} onReload={load} onSaved={() => { setMessage('riskInactivitySaved'); load(); }} /> : null}
    {profile ? <details className={styles.advanced}><summary>{text('riskProfile')} · {profile.code}</summary><p className={styles.hint}>{text('riskProgramHelp')}</p><dl className={styles.detailGrid}>{[['programMonthly', 'riskProgramMonthly'], ['issuing', 'riskIssueCost'], ['maintenanceMonthly', 'riskMaintenanceCost'], ['insufficientFundsDecline', 'riskDeclineCost'], ['debitRate', 'riskPurchaseRate'], ['debitMinimum', 'riskPurchaseMin'], ['debitMaximum', 'riskPurchaseMax']].map(([key, label]) => <div key={key}><dt>{text(label)}</dt><dd>{profile.costs[key] ?? '—'}</dd></div>)}</dl><details className={styles.advanced}><summary>{text('riskOtherCosts')}</summary><pre className={styles.snapshot}>{JSON.stringify(profile.costs, null, 2)}</pre></details></details> : null}
    {editor && profile ? <RiskPolicyEditor key={`${editor.policy?.product_id || editor.productId || 'new'}`} policy={editor.policy || (editor.productId ? null : undefined)} mappings={editor.policy ? mappings : candidates.filter(row => !policies.some(policy => String(policy.product_id) === String(row.id)))} profile={profile} settings={settings} initialProductId={editor.productId} onClose={() => setEditor(null)} onReload={async () => { setEditor(null); await Promise.all([load(), onSettingsChanged()]); }} onSaved={() => { setEditor(null); setMessage('riskSaved'); load(); onSettingsChanged(); }} /> : null}
  </section>;
}
