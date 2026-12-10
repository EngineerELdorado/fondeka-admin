'use client';

import { CountryListField } from '@/components/CountrySelect';
import styles from './maintenance.module.css';

import { cloneElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { NonRegulatorContent, PresentationSelect } from '@/components/RegulatorPresentation';
import { isRegulatorRestrictedService } from '@/lib/regulator-presentation';
import {
  MAINTENANCE_AUDIENCE_LISTS, MAINTENANCE_AUDIENCE_BOOLEANS, MAINTENANCE_AUDIENCE_COUNTS,
  MAINTENANCE_TRANSACTION_SERVICES, MAINTENANCE_TRANSACTION_ACTIONS,
  maintenancePolicyPayload, maintenancePolicyFingerprint, newMaintenanceRule, maintenanceListText, maintenanceUtcInput
} from '@/lib/mobile-maintenance';

const clone = (value) => JSON.parse(JSON.stringify(value));
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))', gap: '0.8rem' };
const field = { display: 'grid', gap: '0.3rem', minWidth: 0, alignContent: 'start' };
const checkbox = { width: '18px', height: '18px', margin: 0 };
const tokens = (value) => Array.isArray(value) ? value : String(value || '').split(/[,\n]/).map((item) => item.trim()).filter(Boolean);
const restrictedRule = (rule) => [rule.name, rule.titleEn, rule.messageEn, rule.titleFr, rule.messageFr].some(isRegulatorRestrictedService)
  || MAINTENANCE_AUDIENCE_BOOLEANS.some(([key, , restricted]) => restricted && rule.audience?.[key] !== undefined)
  || ['transactionServices', 'transactionActions'].some((key) => tokens(rule.audience?.[key]).some(isRegulatorRestrictedService));

function TextField({ label, children }) {
  return <label style={field}><span>{label}</span>{cloneElement(children, { 'aria-label': label })}</label>;
}

export default function MobileMaintenancePage() {
  const { session, refreshSession, enableRegulatorMode } = useAuth();
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const version = useRef(0), writeLock = useRef(false);
  const [exceptionsSupported, setExceptionsSupported] = useState(false);
  const [identifierType, setIdentifierType] = useState('email'), [identifier, setIdentifier] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false), [lookupError, setLookupError] = useState('');
  const [accountDetails, setAccountDetails] = useState({}), [accountDetailsError, setAccountDetailsError] = useState('');
  const [messageLanguage, setMessageLanguage] = useState('En');
  const canManage = useMemo(() => {
    const access = session?.tokens?.accessToken?.payload || {};
    const id = session?.tokens?.idToken?.payload || {};
    const groups = [access['cognito:groups'], access.groups, id['cognito:groups'], id.groups].flatMap((value) => Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []).map((value) => String(value).trim().toUpperCase());
    return groups.includes('ADMIN') || groups.includes('SUPER_ADMIN');
  }, [session]);

  const applySaved = useCallback((policy) => {
    let normalized;
    try { normalized = maintenancePolicyPayload(policy, { draft: false }); }
    catch (err) { err.code = 'MAINTENANCE_POLICY_UNAVAILABLE'; throw err; }
    setExceptionsSupported(Object.hasOwn(policy, 'excludedAccountIds'));
    setSaved(normalized);
    setDraft(clone(normalized));
  }, []);
  const showError = useCallback(async (err, prefix = '') => {
    if (err?.status === 401) await refreshSession(true);
    setError(`${prefix}${err?.status === 403 ? 'Permission denied. ' : ''}${err?.message || 'Unable to load or save the maintenance policy. Please retry.'}`);
  }, [refreshSession]);

  const load = useCallback(async () => {
    const current = ++version.current;
    setLoading(true); setError(null); setInfo(null);
    try {
      const policy = await api.mobileMaintenance.get();
      if (current === version.current) applySaved(policy);
    } catch (err) {
      if (current === version.current) {
        setSaved(null);
        await showError(err);
      }
    } finally {
      if (current === version.current) setLoading(false);
    }
  }, [applySaved, showError]);
  useEffect(() => { void load(); return () => { version.current += 1; }; }, [load]);

  const validation = useMemo(() => {
    if (!draft) return { payload: null, message: null };
    try { return { payload: maintenancePolicyPayload(draft), message: null }; }
    catch (err) { return { payload: null, message: err.message }; }
  }, [draft]);
  const changed = Boolean(saved && draft && maintenancePolicyFingerprint(validation.payload || draft) !== maintenancePolicyFingerprint(saved));
  const disabled = !canManage || loading || saving || !saved;
  const updateRule = (index, key, value) => setDraft((previous) => ({ ...previous, rules: previous.rules.map((rule, at) => at === index ? { ...rule, [key]: value } : rule) }));
  const updateAudience = (index, key, value) => setDraft((previous) => ({
    ...previous,
    rules: previous.rules.map((rule, at) => {
      if (at !== index) return rule;
      const audience = { ...rule.audience };
      if (value === '') delete audience[key]; else audience[key] = value;
      const result = { ...rule };
      if (Object.keys(audience).length) result.audience = audience; else delete result.audience;
      return result;
    })
  }));
  const moveRule = (index, offset) => setDraft((previous) => {
    const rules = [...previous.rules];
    [rules[index], rules[index + offset]] = [rules[index + offset], rules[index]];
    return { ...previous, rules };
  });

  const persist = async (turnOff = false) => {
    if (writeLock.current || !canManage || loading || saving || !saved || (!turnOff && (!changed || !validation.payload))) return;
    writeLock.current = true; setSaving(true); setError(null); setInfo(null);
    let payload;
    try {
      const latest = maintenancePolicyPayload(await api.mobileMaintenance.get(), { draft: false });
      if (!turnOff && maintenancePolicyFingerprint(latest) !== maintenancePolicyFingerprint(saved)) throw new Error('The saved policy changed. Refresh and review it before saving your edits.');
      payload = turnOff ? { ...latest, enabled: false } : validation.payload;
      const response = maintenancePolicyPayload(await api.mobileMaintenance.update(payload), { draft: false });
      if (maintenancePolicyFingerprint(response) !== maintenancePolicyFingerprint(payload)) throw new Error('The server did not confirm these settings. Refresh to check the saved policy.');
      applySaved(response);
      setInfo(turnOff ? 'Maintenance is off for everyone. Rules and account exceptions were retained.' : 'Maintenance settings saved. The app receives the change on its next status check.');
    } catch (err) {
      // A lost write response is not proof of failure. Verify it before offering another save.
      if (payload && (!err.status || err.status >= 500)) {
        try {
          const actual = maintenancePolicyPayload(await api.mobileMaintenance.get(), { draft: false });
          if (maintenancePolicyFingerprint(actual) === maintenancePolicyFingerprint(payload)) {
            applySaved(actual); setInfo('The saved settings were confirmed.'); return;
          }
          if (maintenancePolicyFingerprint(actual) !== maintenancePolicyFingerprint(saved)) setSaved(null);
        } catch { setSaved(null); }
      }
      await showError(err);
    } finally { writeLock.current = false; setSaving(false); }
  };

  const exceptionIds = draft?.excludedAccountIds || [];
  const exceptionKey = JSON.stringify(exceptionIds);
  useEffect(() => {
    if (!exceptionsSupported) return;
    const ids = JSON.parse(exceptionKey); let active = true;
    setAccountDetailsError('');
    if (ids.length) {
      const chunks = Array.from({ length: Math.ceil(ids.length / 200) }, (_, index) => ids.slice(index * 200, (index + 1) * 200));
      Promise.all(chunks.map(chunk => api.mobileMaintenance.accounts(chunk))).then(groups => {
        if (!active) return;
        if (groups.some(group => !Array.isArray(group))) throw new Error('Account details are unavailable.');
        setAccountDetails(previous => ({ ...previous, ...Object.fromEntries(groups.flat().filter(row => ids.includes(row.accountId)).map(row => [row.accountId, row])) }));
      }).catch(() => { if (active) setAccountDetailsError('Some account details could not be loaded. Saved account IDs are retained.'); });
    }
    return () => { active = false; };
  }, [exceptionsSupported, exceptionKey]);

  const addException = async event => {
    event.preventDefault();
    if (disabled || lookupBusy || !exceptionsSupported) return;
    const value = identifier.trim();
    setLookupError('');
    if (!value) { setLookupError('Enter an email address or account ID.'); return; }
    if (identifierType === 'accountId' && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1)) { setLookupError('Enter a positive account ID.'); return; }
    if (exceptionIds.length >= 1000) { setLookupError('Up to 1,000 accounts can be excluded.'); return; }
    setLookupBusy(true);
    try {
      const row = await api.mobileMaintenance.lookupAccount({ [identifierType]: identifierType === 'accountId' ? Number(value) : value });
      if (!Number.isSafeInteger(row?.accountId) || row.accountId < 1 || identifierType === 'accountId' && row.accountId !== Number(value)
        || identifierType === 'email' && String(row.email || '').trim().toLowerCase() !== value.toLowerCase()) throw new Error('The account could not be confirmed.');
      setAccountDetails(previous => ({ ...previous, [row.accountId]: row }));
      if (exceptionIds.includes(row.accountId)) { setIdentifier(''); setInfo('This account already has an exception.'); return; }
      setDraft(previous => ({ ...previous, excludedAccountIds: [...new Set([...(previous.excludedAccountIds || []), row.accountId])] }));
      setIdentifier(''); setInfo('Account added to the draft. Save changes to keep maintenance off for this account.');
    } catch (err) { setLookupError(err.message || 'Account lookup failed.'); }
    finally { setLookupBusy(false); }
  };

  const hiddenRules = draft?.rules.filter((rule) => enableRegulatorMode !== false && restrictedRule(rule)).length || 0;
  const hasUnrestrictedRule = validation.payload?.rules.some((rule) => rule.enabled && !rule.audience && !rule.targetAccountIds);
  const generalIndex = draft?.rules.findIndex(rule => !rule.targetAccountIds && !rule.audience && !rule.platforms?.length && !rule.appVersionAtLeast && !rule.appVersionLessThan && !rule.startAt && !rule.endAt) ?? -1;
  const general = draft?.rules[generalIndex];
  const toggleGlobal = enabled => setDraft(previous => ({ ...previous, enabled, rules: enabled && !previous.rules.length ? [newMaintenanceRule()] : enabled && !previous.rules.some(rule => rule.enabled) && generalIndex >= 0 ? previous.rules.map((rule, index) => index === generalIndex ? { ...rule, enabled: true } : rule) : previous.rules }));
  return <div className={styles.page}>
    <header className={styles.header}>
      <div><h1>Mobile maintenance</h1><p>Control app availability and keep selected accounts open.</p></div>
      <div className={styles.headerActions}>
        <span className={styles.status} data-active={saved ? saved.enabled ? 'true' : 'false' : 'unknown'} role="status" data-testid="mobile-maintenance-status">{saved ? saved.enabled ? 'Global policy on' : 'Maintenance off' : 'Status unavailable'}</span>
        <button type="button" className="btn-neutral" disabled={loading || saving} onClick={load}>{loading ? 'Refreshing…' : 'Refresh'}</button>
        {canManage && saved?.enabled && <button type="button" className="btn-danger" disabled={disabled} onClick={() => void persist(true)}>Turn off for everyone</button>}
      </div>
    </header>
    {error && <div role="alert" className="card alert alert-error">{error}</div>}
    {info && <div role="status" className="card alert alert-success">{info}</div>}
    {draft && <>
      <section className={`card ${styles.section}`}>
        <div className={styles.sectionHeading}><div><h2>Global maintenance</h2><p>Off opens the app for everyone. On applies the enabled maintenance rules.</p></div>
          <label className={styles.toggle}><input type="checkbox" role="switch" aria-label="Enable maintenance" aria-checked={draft.enabled} checked={draft.enabled} disabled={disabled} onChange={event => toggleGlobal(event.target.checked)} /><span>{draft.enabled ? 'On' : 'Off'}</span></label>
        </div>
        {!draft.enabled && <div className={styles.offNotice}>{saved?.enabled ? 'After saving, maintenance will be off for everyone.' : 'Everyone can access the app. Rules and exceptions are retained.'}</div>}
        {general ? <div className={styles.messageEditor}>
          <div className={styles.sectionHeading}><h3>Customer message</h3><div className={styles.languages} role="group" aria-label="Message language">{[['En','English'],['Fr','Français']].map(([value,label]) => <button type="button" key={value} aria-pressed={messageLanguage === value} onClick={() => setMessageLanguage(value)}>{label}</button>)}</div></div>
          <div className={styles.messageFields}><TextField label={`Title (${messageLanguage === 'En' ? 'English' : 'French'})`}><input maxLength={200} disabled={disabled} value={general[`title${messageLanguage}`] || ''} onChange={event => updateRule(generalIndex, `title${messageLanguage}`, event.target.value)} /></TextField>
          <TextField label={`Message (${messageLanguage === 'En' ? 'English' : 'French'})`}><textarea rows={3} maxLength={4000} disabled={disabled} value={general[`message${messageLanguage}`] || ''} onChange={event => updateRule(generalIndex, `message${messageLanguage}`, event.target.value)} /></TextField></div>
        </div> : draft.rules.length ? <p className={styles.muted}>Custom rules control the message and audience. You can edit them under Advanced rules.</p> : null}
        {draft.enabled && !draft.rules.some(rule => rule.enabled) && <p role="alert">No enabled rule matches anyone yet. Enable a rule below.</p>}
      </section>
      <section className={`card ${styles.section}`}>
        <div className={styles.sectionHeading}><div><h2>Accounts that stay open</h2><p>Maintenance stays off for these accounts, even when a general or targeted rule matches.</p></div><span className={styles.count}>{exceptionIds.length} {exceptionIds.length === 1 ? 'account' : 'accounts'}</span></div>
        {!exceptionsSupported ? <p role="alert" className={styles.muted}>Account exceptions need the updated backend. Existing rules remain available below.</p> : <>
          {canManage && <form className={styles.addAccount} onSubmit={addException}>
            <TextField label="Find account by"><select value={identifierType} disabled={disabled || lookupBusy} onChange={event => { setIdentifierType(event.target.value); setIdentifier(''); setLookupError(''); }}><option value="email">Email</option><option value="accountId">Account ID</option></select></TextField>
            <TextField label={identifierType === 'email' ? 'Account email' : 'Account ID'}><input type={identifierType === 'email' ? 'email' : 'text'} inputMode={identifierType === 'email' ? 'email' : 'numeric'} value={identifier} maxLength={254} required disabled={disabled || lookupBusy} placeholder={identifierType === 'email' ? 'name@example.com' : '123'} onChange={event => { setIdentifier(event.target.value); setLookupError(''); }} /></TextField>
            <button type="submit" className="btn-primary" disabled={disabled || lookupBusy || !identifier.trim()}>{lookupBusy ? 'Finding account…' : 'Keep account open'}</button>
          </form>}
          {lookupError && <p role="alert" className={styles.inlineError}>{lookupError}</p>}
          {accountDetailsError && <p className={styles.muted}>{accountDetailsError}</p>}
          {exceptionIds.length ? <ul className={styles.accounts}>{exceptionIds.map(id => <li key={id}><div><strong>{accountDetails[id]?.name || `Account #${id}`}</strong><span>{[accountDetails[id]?.email, `#${id}`].filter(Boolean).join(' · ')}</span></div><span className={styles.accessBadge}>{saved?.excludedAccountIds?.includes(id) ? 'Maintenance off' : 'Off after save'}</span>{canManage && <button type="button" className="btn-neutral btn-sm" aria-label={`Remove exception for account ${id}`} disabled={disabled} onClick={() => setDraft(previous => ({ ...previous, excludedAccountIds: previous.excludedAccountIds.filter(value => value !== id) }))}>Remove</button>}</li>)}</ul> : <div className={styles.emptyAccounts}>No account exceptions. Accounts follow the global policy and enabled rules.</div>}
        </>}
      </section>
      <details className={`card ${styles.advanced}`}>
        <summary><strong>Advanced rules</strong><span>{draft.rules.length} {draft.rules.length === 1 ? 'rule' : 'rules'} · targeting, schedules and app versions</span></summary>
        <div className={styles.advancedBody}>
          <p className={styles.muted}>Rules select who sees maintenance. Disabling a rule does not exempt an account from another rule. Use Accounts that stay open above for exceptions.</p>
          {canManage && <div className={styles.ruleActions}><button type="button" className="btn-neutral" disabled={disabled || draft.rules.length >= 50} onClick={() => setDraft(previous => ({ ...previous, rules: [...previous.rules, newMaintenanceRule()] }))}>Add rule</button><button type="button" className="btn-danger" disabled={disabled || !draft.rules.length} onClick={() => setDraft(previous => ({ ...previous, enabled: false, rules: [] }))}>Disable and remove all rules</button></div>}
          {hasUnrestrictedRule && <p className={styles.muted}>A general rule is present. Account exceptions take precedence over it.</p>}
          {hiddenRules > 0 && <p>{hiddenRules} rules are hidden in this presentation and retained on save.</p>}
      {draft.rules.map((rule, index) => enableRegulatorMode !== false && restrictedRule(rule) ? null : <section className="card" key={index} aria-label={`Maintenance rule ${index + 1}`} style={{ display: 'grid', gap: '0.9rem', minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.7rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Rule {index + 1}</h2>
          {canManage ? <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" aria-label={`Move rule ${index + 1} up`} disabled={disabled || index === 0} onClick={() => moveRule(index, -1)}>Move up</button>
            <button type="button" className="btn-neutral btn-sm" aria-label={`Move rule ${index + 1} down`} disabled={disabled || index === draft.rules.length - 1} onClick={() => moveRule(index, 1)}>Move down</button>
            <button type="button" className="btn-danger btn-sm" aria-label={`Remove rule ${index + 1}`} disabled={disabled} onClick={() => setDraft((previous) => ({ ...previous, rules: previous.rules.filter((_, at) => at !== index) }))}>Remove</button>
          </div> : null}
        </div>
        <div style={grid}>
          <TextField label="Rule name"><input value={rule.name ?? ''} disabled={disabled} onChange={(event) => updateRule(index, 'name', event.target.value)} /></TextField>
          <TextField label="Priority"><input type="number" step="1" value={rule.priority ?? 0} disabled={disabled} onChange={(event) => updateRule(index, 'priority', event.target.value)} /></TextField>
        </div>
        <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}><input type="checkbox" style={checkbox} checked={rule.enabled} disabled={disabled} onChange={(event) => updateRule(index, 'enabled', event.target.checked)} />Rule enabled</label>
        <div style={grid}>
          {['En', 'Fr'].map((language) => <div key={language} style={{ display: 'grid', gap: '0.65rem', minWidth: 0 }}>
            <TextField label={`Title (${language === 'En' ? 'English' : 'French'})`}><input value={rule[`title${language}`] ?? ''} maxLength={200} disabled={disabled} onChange={(event) => updateRule(index, `title${language}`, event.target.value)} /></TextField>
            <TextField label={`Message (${language === 'En' ? 'English' : 'French'})`}><textarea rows={4} value={rule[`message${language}`] ?? ''} maxLength={4000} disabled={disabled} onChange={(event) => updateRule(index, `message${language}`, event.target.value)} /></TextField>
            <span style={{ color: 'var(--muted)', fontSize: '12px' }}>{(rule[`message${language}`] || '').length}/4,000 message characters</span>
          </div>)}
        </div>
        <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Plain text only. Line breaks are preserved. Empty localized copy lets the mobile app use its fallback.</div>
        <details><summary style={{ cursor: 'pointer', fontWeight: 700 }}>Target accounts and audience</summary>
          <div style={{ display: 'grid', gap: '0.85rem', marginTop: '0.75rem' }}>
            <TextField label="Target account IDs"><textarea rows={2} value={maintenanceListText(rule.targetAccountIds)} disabled={disabled} placeholder="123, 456 — leave blank for all accounts" onChange={(event) => updateRule(index, 'targetAccountIds', event.target.value)} /></TextField>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>IDs and audience selectors are combined with AND. Lists accept commas or line breaks, up to 1,000 entries. Leave a selector blank to impose no condition. Dates include the entire selected day in UTC.</div>
            <div style={grid}>
              {MAINTENANCE_AUDIENCE_LISTS.map(([key, label]) => {
                const choices = key === 'transactionServices' ? MAINTENANCE_TRANSACTION_SERVICES : key === 'transactionActions' ? MAINTENANCE_TRANSACTION_ACTIONS : null;
                return <TextField key={key} label={label}>{key === 'countryIds' || key === 'countryCodes' ? <CountryListField valueType={key === 'countryIds' ? 'id' : 'code'} value={maintenanceListText(rule.audience?.[key])} disabled={disabled} onChange={(value) => updateAudience(index, key, value)} /> : choices ? <PresentationSelect multiple size={5} value={tokens(rule.audience?.[key])} disabled={disabled} onChange={(event) => updateAudience(index, key, Array.from(event.target.selectedOptions, (option) => option.value).length ? Array.from(event.target.selectedOptions, (option) => option.value) : '')}>
                  {[...new Set([...choices, ...tokens(rule.audience?.[key])])].map((value) => <option key={value} value={value}>{value}</option>)}
                </PresentationSelect> : <input value={maintenanceListText(rule.audience?.[key])} disabled={disabled} onChange={(event) => updateAudience(index, key, event.target.value)} />}</TextField>;
              })}
              {['accountCreatedFrom', 'accountCreatedTo'].map((key) => <TextField key={key} label={key.endsWith('From') ? 'Account created from (UTC date)' : 'Account created through (UTC date)'}><input type="date" value={rule.audience?.[key] || ''} disabled={disabled} onChange={(event) => updateAudience(index, key, event.target.value)} /></TextField>)}
              {MAINTENANCE_AUDIENCE_BOOLEANS.map(([key, label, restricted]) => {
                const control = <TextField label={label}><select value={rule.audience?.[key] === true ? 'true' : rule.audience?.[key] === false ? 'false' : ''} disabled={disabled} onChange={(event) => updateAudience(index, key, event.target.value === '' ? '' : event.target.value === 'true')}><option value="">Any</option><option value="true">Yes</option><option value="false">No</option></select></TextField>;
                return restricted ? <NonRegulatorContent key={key}>{control}</NonRegulatorContent> : <div key={key}>{control}</div>;
              })}
              {MAINTENANCE_AUDIENCE_COUNTS.map(([key, label]) => <TextField key={key} label={label}><input type="number" min="0" step="1" value={rule.audience?.[key] ?? ''} disabled={disabled} onChange={(event) => updateAudience(index, key, event.target.value)} /></TextField>)}
            </div>
          </div>
        </details>
        <details><summary style={{ cursor: 'pointer', fontWeight: 700 }}>Platforms, versions, and schedule</summary>
          <div style={{ display: 'grid', gap: '0.8rem', marginTop: '0.75rem' }}>
            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>{['ios', 'android'].map((platform) => <label key={platform} style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}><input type="checkbox" style={checkbox} checked={rule.platforms?.includes(platform) || false} disabled={disabled} onChange={(event) => updateRule(index, 'platforms', event.target.checked ? [...(rule.platforms || []), platform] : (rule.platforms || []).filter((value) => value !== platform))} />{platform === 'ios' ? 'iOS' : 'Android'}</label>)}</div>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>No platform selected means all platforms. Version matching uses request headers, not a stored account version.</div>
            <div style={grid}>
              <TextField label="Minimum app version (inclusive)"><input value={rule.appVersionAtLeast || ''} placeholder="1.2.3" disabled={disabled} onChange={(event) => updateRule(index, 'appVersionAtLeast', event.target.value)} /></TextField>
              <TextField label="Maximum app version (exclusive)"><input value={rule.appVersionLessThan || ''} placeholder="2.0.0" disabled={disabled} onChange={(event) => updateRule(index, 'appVersionLessThan', event.target.value)} /></TextField>
              <TextField label="Start (UTC, inclusive)"><input type="datetime-local" step="1" value={maintenanceUtcInput(rule.startAt)} disabled={disabled} onChange={(event) => updateRule(index, 'startAt', event.target.value)} /></TextField>
              <TextField label="End (UTC, exclusive)"><input type="datetime-local" step="1" value={maintenanceUtcInput(rule.endAt)} disabled={disabled} onChange={(event) => updateRule(index, 'endAt', event.target.value)} /></TextField>
            </div>
            <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}><input type="checkbox" style={checkbox} checked={rule.includeMissingAppVersion === true} disabled={disabled} onChange={(event) => updateRule(index, 'includeMissingAppVersion', event.target.checked)} />Include clients with missing or invalid app versions when version bounds apply</label>
          </div>
        </details>
      </section>)}
        </div>
      </details>
      {validation.message && <div role="alert" className="card alert alert-error">{validation.message}</div>}
      {canManage ? <footer className={styles.saveBar}><div><strong>{!saved ? 'Saved state unavailable' : changed ? 'Unsaved changes' : 'All changes saved'}</strong><span>{!saved ? 'Refresh to verify the saved policy before editing.' : changed ? 'Save to apply the global policy and account exceptions.' : 'The status above reflects the saved policy.'}</span></div><div className={styles.ruleActions}><button type="button" className="btn-neutral" disabled={disabled || !changed} onClick={() => { setDraft(clone(saved)); setError(null); setInfo(null); }}>Discard</button><button type="button" className="btn-primary" disabled={disabled || lookupBusy || !changed || !validation.payload} onClick={() => void persist(false)}>{saving ? 'Saving…' : 'Save changes'}</button></div></footer> : <p className={styles.muted}>Read only. An administrator can update these settings.</p>}
      <NonRegulatorContent><details className={styles.technical}><summary>Technical details</summary><p>Account exceptions require a compatible app with maintenance contexts. Active maintenance refreshes about every 30 seconds; changes do not use push activation. Forced updates remain separate.</p><pre>{JSON.stringify(validation.payload || draft, null, 2)}</pre></details></NonRegulatorContent>
    </>}
  </div>;
}
