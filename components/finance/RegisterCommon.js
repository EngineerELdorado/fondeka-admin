'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import { checkedFinanceWrite, clearFinanceRecovery, financeRecoveryKey, readFinanceIntent } from '@/lib/finance-registers';
import styles from './registers.module.css';

export function useFinanceText() { const { locale } = useLocale(); return (en, fr) => locale?.startsWith('fr') ? fr : en; }
export const categoryName = (row, fr) => (fr && row.categoryNameFr || row.categoryNameEn) || (fr ? 'Sans catégorie' : 'Uncategorized');
export function useFinanceRead(actor, key, load, enabled = true) {
  const [revision, setRevision] = useState(0), [state, setState] = useState(null);
  const identity = JSON.stringify([actor, key, revision]);
  useEffect(() => {
    if (!actor || !enabled) { setState(null); return; }
    const abort = new AbortController(); setState({ identity, loading: true });
    Promise.resolve().then(() => !abort.signal.aborted && load(abort.signal)).then(data => { if (!abort.signal.aborted) setState({ identity, data }); })
      .catch(error => { if (!abort.signal.aborted) setState({ identity, error: `${error?.status === 404 ? 'This finance resource is unavailable. ' : ''}${error.message || 'Could not load this resource.'}` }); });
    return () => abort.abort();
  }, [actor, identity, load, enabled]);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  return { ...(actor && enabled && state?.identity === identity ? state : { loading: Boolean(actor && enabled) }), reload };
}
const send = (intent, signal) => {
  const { operation, id, request, key } = intent, options = { signal };
  return ({ updateExpense: () => api.expenseEntries.update(id, request, key, options), deleteExpense: () => api.expenseEntries.remove(id, request.expectedVersion, key, options),
    updateExpenseBudget: () => api.expenses.update(id, request, key, options),
    createExpenseCategory: () => api.expenses.createItem(request, key, options), updateExpenseCategory: () => api.expenses.updateItem(id, request, key, options),
    createExpense: () => api.expenseEntries.create(request, key, options), voidExpense: () => api.expenseEntries.void(id, request, key, options),
    deleteSource: () => api.liquidity.removeSource(id, request.expectedVersion, key, options),
    createSource: () => api.liquidity.createSource(request, key, options), updateSource: () => api.liquidity.updateSource(id, request, key, options),
    createCategory: () => api.liquidity.createCategory(request, key, options), updateCategory: () => api.liquidity.updateCategory(id, request, key, options),
    importRegistry: () => api.liquidity.importRegistry(request, key, options) })[operation]();
};
export function useFinanceWrite(actor, scope, onSaved, onInvalid) {
  const owner = useRef(actor); owner.current = actor;
  const pending = useRef(null), controller = useRef(null), callback = useRef(onSaved); callback.current = onSaved;
  const invalidCallback = useRef(onInvalid); invalidCallback.current = onInvalid;
  const [ready, setReady] = useState(null), [intent, setIntent] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [rejected, setRejected] = useState(false), [message, setMessage] = useState('');
  useEffect(() => {
    controller.current?.abort(); controller.current = null; pending.current = null;
    setReady(null); setIntent(null); setBusy(false); setRejected(false); setError(''); setMessage('');
    try {
      clearFinanceRecovery(sessionStorage, actor); if (!actor) return;
      const key = financeRecoveryKey(actor, scope), raw = sessionStorage.getItem(key), saved = readFinanceIntent(raw, actor, scope);
      if (raw && !saved) throw new Error('The saved finance change is unreadable. Resolve it before recording another change in this register.');
      pending.current = saved; setIntent(saved); setReady(actor);
    } catch (failure) { setError(failure.message || 'Enable browser session storage to recover interrupted changes.'); }
    return () => { controller.current?.abort(); controller.current = null; };
  }, [actor, scope]);
  async function save(operation, request, id) {
    if (!actor || owner.current !== actor || ready !== actor || controller.current) return;
    const identity = actor, abort = new AbortController(); controller.current = abort; setBusy(true); setError(''); setMessage(''); setRejected(false);
    try {
      let next = pending.current;
      if (!next) {
        next = readFinanceIntent(JSON.stringify({ actor, operation, request, id, key: crypto.randomUUID() }), actor, scope);
        if (!next) throw new Error('Check the finance form before saving.');
        sessionStorage.setItem(financeRecoveryKey(actor, scope), JSON.stringify(next)); pending.current = next; setIntent(next);
      }
      const result = checkedFinanceWrite(await send(next, abort.signal), next);
      if (owner.current !== identity || abort.signal.aborted) return;
      sessionStorage.removeItem(financeRecoveryKey(actor, scope)); pending.current = null; setIntent(null); setMessage('Saved.'); callback.current?.(result);
    } catch (failure) {
      if (owner.current === identity && !abort.signal.aborted) {
        setError(failure.message || 'Outcome unconfirmed. Retry the saved change.');
        if (['createExpense', 'updateExpense'].includes(pending.current?.operation) && [400, 422].includes(failure.status)) {
          // A validation rejection did not record an expense. Keep the form so it
          // can be corrected; an uncertain outcome must still replay its intent.
          try { const request = pending.current.request, rejectedIntent = pending.current; sessionStorage.removeItem(financeRecoveryKey(actor, scope)); pending.current = null; setIntent(null); invalidCallback.current?.(request, rejectedIntent); }
          catch { setRejected(true); }
        } else setRejected([400, 401, 403, 404, 409, 422, 429].includes(failure.status));
      }
    } finally { if (controller.current === abort) { controller.current = null; if (owner.current === identity && !abort.signal.aborted) setBusy(false); } }
  }
  function dismiss() {
    if (!rejected || busy) return;
    try { sessionStorage.removeItem(financeRecoveryKey(actor, scope)); pending.current = null; setIntent(null); setError(''); setRejected(false); callback.current?.(null); }
    catch { setError('Could not clear the rejected change.'); }
  }
  return { intent: intent?.actor === actor ? intent : null, busy, error, message, rejected, save, dismiss, frozen: !actor || ready !== actor || busy || Boolean(intent), setError };
}
export function ReadStatus({ resource }) {
  const text = useFinanceText();
  return <>{resource.loading && <p role="status">{text('Loading…', 'Chargement…')}</p>}{resource.error && <div className="alert alert-error" role="alert">{resource.error} <button type="button" className="btn-neutral btn-sm" onClick={resource.reload}>{text('Retry', 'Réessayer')}</button></div>}</>;
}
export function WriteStatus({ write }) {
  const text = useFinanceText();
  return <>{write.busy && <p role="status">{text('Saving…', 'Enregistrement…')}</p>}{write.error && <p className="alert alert-error" role="alert">{write.error}</p>}{write.message && <p role="status">{text('Saved.', 'Enregistré.')}</p>}{write.intent && !write.busy && <section className={styles.notice}>
    <strong>{text('A saved change is awaiting confirmation', 'Une modification attend confirmation')}</strong>
    <p>{text('Retry the original change before recording another one.', 'Réessayez la modification initiale avant d’en enregistrer une autre.')}</p>
    <details><summary>{text('Review saved change', 'Consulter la modification')}</summary><pre>{JSON.stringify(write.intent.request, null, 2)}</pre></details>
    <div className={styles.actions}><button type="button" className="btn-primary" disabled={write.busy} onClick={() => write.save()}>{text('Retry saved change', 'Réessayer la modification')}</button>{write.rejected && <button type="button" className="btn-neutral" disabled={write.busy} onClick={write.dismiss}>{text('Dismiss rejected change and reload', 'Fermer la modification rejetée et recharger')}</button>}</div>
  </section>}</>;
}
export function CurrencyField({ value, onChange, disabled = false, required = true, label }) {
  const text = useFinanceText(), id = useId();
  return <label>{label || text('Currency', 'Devise')}<input aria-label={label || text('Currency', 'Devise')} required={required} maxLength={3} list={id} placeholder={required ? 'USD' : text('All currencies', 'Toutes les devises')} disabled={disabled} value={value} onChange={event => onChange(event.target.value.toUpperCase())} /><datalist id={id}>{['USD', 'CDF', 'RWF', 'EUR', 'GBP', 'KES', 'UGX', 'TZS', 'JPY', 'KWD'].map(code => <option key={code} value={code} />)}</datalist></label>;
}
export function Evidence({ rows }) { return <dl className={styles.facts}>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value == null || value === '' ? '—' : String(value)}</dd></div>)}</dl>; }
export const timestamp = value => value ? new Date(value).toLocaleString() : '—';
export function CategorySelect({ categories, value, onChange, disabled, label, emptyLabel, activeOnly = false }) {
  const text = useFinanceText(), fr = text(false, true);
  const rows = categories.filter(row => !activeOnly || row.active || String(row.id) === String(value));
  return <label>{label || text('Category (optional)', 'Catégorie (facultatif)')}<select aria-label={label || text('Category', 'Catégorie')} disabled={disabled} value={value ?? ''} onChange={event => onChange(event.target.value)}><option value="">{emptyLabel || text('Uncategorized', 'Sans catégorie')}</option>{value && !rows.some(row => String(row.id) === String(value)) && <option value={value}>{text('Current category', 'Catégorie actuelle')} · {value}</option>}{rows.map(row => <option key={row.id} value={row.id}>{fr && row.nameFr || row.nameEn}{!row.active ? text(' (archived)', ' (archivée)') : ''}</option>)}</select></label>;
}
