'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dashboardAccess } from '@/lib/dashboard-access.mjs';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { ContentModal } from '@/components/ContentModal';
import { DataTable } from '@/components/DataTable';
import { emptyExpenseEntry, expenseEntryFilters, expenseEntryRequest, expenseMonthFilters, expenseVoidRequest, financeOptions, financePage, localFinanceDate } from '@/lib/finance-registers';
import { CategorySelect, CurrencyField, Evidence, ReadStatus, WriteStatus, categoryName, timestamp, useFinanceRead, useFinanceText, useFinanceWrite } from './RegisterCommon';
import styles from './registers.module.css';

export default function ExpenseEntries(props) {
  const auth = useAuth(), text = useFinanceText();
  const { id, write: canWrite } = dashboardAccess(auth);
  const actor = id === null ? null : String(id);
  return actor ? <ExpenseEntriesWorkspace {...props} key={actor + "/" + canWrite} actor={actor} canWrite={canWrite} /> : <p role="alert">{text('Admin access is required.', 'Un accès administrateur est nécessaire.')}</p>;
}
const emptyFilters = () => ({ from: '', to: '', currency: '', categoryId: '', uncategorized: false, search: '', includeVoided: false });
export function ExpenseEntriesWorkspace({ canWrite, actor, month = null, currency = '', refreshToken = 0, showAddAction = true, createRequested = false, onCreateHandled, onManageCategories, onRecorded }) {
  const text = useFinanceText(), fr = text(false, true);
  const [form, setForm] = useState(null), [selected, setSelected] = useState(null), [voidReason, setVoidReason] = useState(''), [voidOpen, setVoidOpen] = useState(false);
  const [draft, setDraft] = useState(emptyFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState({ includeVoided: false }), [page, setPage] = useState(0), [revision, setRevision] = useState(0), [filterError, setFilterError] = useState('');
  const period = useMemo(() => { try { return { filters: month == null ? {} : expenseMonthFilters(month, currency) }; } catch (failure) { return { error: failure.message }; } }, [month, currency]);
  const previousPeriod = useRef(JSON.stringify([month, currency]));
  useEffect(() => {
    const identity = JSON.stringify([month, currency]);
    if (previousPeriod.current !== identity) { previousPeriod.current = identity; setDraft(emptyFilters()); setFilters({ includeVoided: false }); setPage(0); setFilterError(''); }
  }, [month, currency]);
  const write = useFinanceWrite(canWrite ? actor : null, 'expenses', result => {
    setForm(null); setSelected(null); setVoidOpen(false); setVoidReason(''); setPage(0); setRevision(value => value + 1);
    if (result?.status === 'POSTED') { setDraft(emptyFilters()); setFilters({ includeVoided: false }); setFilterError(''); onRecorded?.(result); }
  }, request => setForm(previous => previous || { ...emptyExpenseEntry(), ...request, expenseItemId: request.expenseItemId ?? '', payee: request.payee ?? '', reference: request.reference ?? '', note: request.note ?? '' }));
  useEffect(() => { if (canWrite && createRequested && !write.frozen) { setForm(emptyExpenseEntry()); onCreateHandled?.(); } }, [canWrite, createRequested, write.frozen, onCreateHandled]);
  const appliedFilters = useMemo(() => ({ ...filters, ...period.filters }), [filters, period]);
  const query = useMemo(() => ({ ...appliedFilters, page, size: 20 }), [appliedFilters, page]);
  const load = useCallback(async signal => financePage(await api.expenseEntries.list(query, { signal })), [query]);
  const resource = useFinanceRead(actor, JSON.stringify([query, revision, refreshToken]), load, !period.error);
  const loadTotals = useCallback(async signal => {
    const result = await api.expenseEntries.totals(appliedFilters, { signal });
    if (!Array.isArray(result)) throw new Error('Expense totals could not be read.');
    return result;
  }, [appliedFilters]);
  const totals = useFinanceRead(actor, JSON.stringify(['totals', appliedFilters, revision, refreshToken]), loadTotals, !period.error);
  const loadOptions = useCallback(signal => financeOptions(api.expenses.items, signal), []);
  const options = useFinanceRead(actor, 'expense-categories', loadOptions, Boolean(form) || filtersOpen);
  const loadDetail = useCallback(async signal => {
    const row = await api.expenseEntries.get(selected, { signal });
    if (row?.id !== selected || !Number.isSafeInteger(row.version) || !['POSTED', 'VOIDED'].includes(row.status)) throw new Error('Expense details could not be confirmed.');
    return row;
  }, [selected]);
  const detail = useFinanceRead(actor, selected, loadDetail, Boolean(selected));
  const entry = detail.data, data = resource.data;
  const change = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  function apply(event) { event.preventDefault(); try { setFilters(expenseEntryFilters(draft)); setPage(0); setFilterError(''); } catch (failure) { setFilterError(failure.message); } }
  function save(event) { event.preventDefault(); try { write.save('createExpense', expenseEntryRequest(form)); } catch (failure) { write.setError(failure.message); } }
  function voidEntry(event) { event.preventDefault(); try { write.save('voidExpense', expenseVoidRequest({ expectedVersion: entry.version, reason: voidReason }), entry.id); } catch (failure) { write.setError(failure.message); } }
  const field = (key, label, props = {}) => <label>{label}<input aria-label={label} disabled={write.frozen} value={form[key]} onChange={event => change(key, event.target.value)} {...props} /></label>;
  const columns = [
    { key: 'label', label: text('Expense', 'Dépense'), priority: 0, render: row => <span className={styles.identity}><strong>{row.label}</strong><small>{row.reference || '—'}</small></span> },
    { key: 'spentOn', label: text('Date', 'Date'), priority: 1 }, { key: 'payee', label: text('Payee', 'Bénéficiaire') },
    { key: 'category', label: text('Category', 'Catégorie'), render: row => categoryName(row, fr) },
    { key: 'amount', label: text('Amount', 'Montant'), priority: 1, render: row => `${row.amount} ${row.currency}` },
    { key: 'createdByAdminId', label: text('Recorded by', 'Enregistré par') },
    { key: 'status', label: text('Status', 'Statut'), render: row => row.status === 'VOIDED' ? text('Voided', 'Annulée') : row.status === 'POSTED' ? text('Recorded', 'Enregistrée') : row.status },
    { key: 'actions', label: text('Actions', 'Actions'), render: row => <button type="button" className="btn-neutral btn-sm" onClick={() => { setSelected(row.id); setVoidOpen(false); setVoidReason(''); }}>{text('Details', 'Détails')}</button> }
  ];
  return <section className={styles.page}>
    <div className={styles.header}><div><h2>{month == null ? text('All expenses', 'Toutes les dépenses') : text('Expenses this month', 'Dépenses du mois')}</h2><p>{month == null ? text('Record each payment once. These entries are added to manually entered monthly actuals.', 'Enregistrez chaque paiement une seule fois. Ces écritures s’ajoutent aux montants mensuels saisis manuellement.') : text('Recorded payments for the selected month and currency. A budget is optional.', 'Paiements enregistrés pour le mois et la devise sélectionnés. Le budget est facultatif.')}</p></div>{canWrite && showAddAction && <button type="button" className="btn-primary" disabled={write.frozen} onClick={() => setForm(emptyExpenseEntry())}>{text('Add expense', 'Ajouter une dépense')}</button>}</div>
    {canWrite && <WriteStatus write={write} />}
    {period.error && <p className="alert alert-error" role="alert">{period.error}</p>}
    <details className="filter-section" onToggle={event => setFiltersOpen(event.currentTarget.open)}><summary>{text('Filters', 'Filtres')}</summary><form onSubmit={apply} className="filter-section__body"><div className={styles.fields}>
      {month == null && <><label>{text('From (inclusive)', 'Du (inclus)')}<input type="date" min="2000-01-01" value={draft.from} onChange={event => setDraft({ ...draft, from: event.target.value })} /></label>
      <label>{text('To (inclusive)', 'Au (inclus)')}<input type="date" min="2000-01-01" value={draft.to} onChange={event => setDraft({ ...draft, to: event.target.value })} /></label>
      <CurrencyField required={false} value={draft.currency} onChange={currency => setDraft({ ...draft, currency })} /></>}
      <CategorySelect categories={options.data || []} value={draft.categoryId} label={text('Category filter', 'Filtrer par catégorie')} emptyLabel={text('All categories', 'Toutes les catégories')} onChange={categoryId => setDraft({ ...draft, categoryId, uncategorized: false })} />
      <label>{text('Search', 'Rechercher')}<input maxLength={200} value={draft.search} onChange={event => setDraft({ ...draft, search: event.target.value })} /></label>
      <label className={styles.check}><input type="checkbox" checked={draft.uncategorized} onChange={event => setDraft({ ...draft, uncategorized: event.target.checked, categoryId: '' })} />{text('Uncategorized only', 'Sans catégorie uniquement')}</label>
      <label className={styles.check}><input type="checkbox" checked={draft.includeVoided} onChange={event => setDraft({ ...draft, includeVoided: event.target.checked })} />{text('Include voided entries', 'Inclure les écritures annulées')}</label>
    </div>{filterError && <p role="alert">{filterError}</p>}<div className={styles.actions}><button className="btn-primary">{text('Apply filters', 'Appliquer les filtres')}</button><button type="button" className="btn-neutral" onClick={() => { const clean = { from: '', to: '', currency: '', categoryId: '', uncategorized: false, search: '', includeVoided: false }; setDraft(clean); setFilters(expenseEntryFilters(clean)); setPage(0); setFilterError(''); }}>{text('Reset', 'Réinitialiser')}</button></div></form></details>
    <ReadStatus resource={resource} /><ReadStatus resource={totals} /><ReadStatus resource={options} />
    {totals.data && <><div className={styles.cards}>{totals.data.map(total => <div className={styles.card} key={total.currency}><span>{text('Recorded expenses', 'Dépenses enregistrées')} · {total.currency}</span><strong>{total.amount} {total.currency}</strong><small>{total.entryCount} {text('posted entries · all filtered pages', 'écritures · toutes les pages filtrées')}</small></div>)}</div><small className={styles.muted}>{text('Voided entries are excluded from totals. Different currencies are kept separate.', 'Les écritures annulées sont exclues des totaux. Les devises restent séparées.')}</small></>}
    {data && <><DataTable columns={columns} rows={data.content} page={data.page.number} pageSize={data.page.size} totalElements={data.page.totalElements} totalPages={data.page.totalPages} onPageChange={setPage} canPrev={page > 0} canNext={page + 1 < data.page.totalPages} showIndex={false} showAccountQuickNav={false} emptyLabel={text('No expense entries match these filters.', 'Aucune dépense ne correspond aux filtres.')} />
      <button type="button" className="btn-neutral" onClick={() => setRevision(value => value + 1)}>{text('Refresh entries', 'Actualiser les dépenses')}</button></>}
    {canWrite && form && <ContentModal title={text('Add expense', 'Ajouter une dépense')} onClose={() => setForm(null)}><form className={styles.form} onSubmit={save}>
      <div className={styles.fields}>{field('label', text('Label', 'Libellé'), { required: true, maxLength: 200 })}{field('amount', text('Amount', 'Montant'), { required: true, inputMode: 'decimal', placeholder: '35.50' })}<CurrencyField disabled={write.frozen} value={form.currency} onChange={value => change('currency', value)} />{field('spentOn', text('Expense date', 'Date de la dépense'), { required: true, type: 'date', min: '2000-01-01', max: localFinanceDate() })}<CategorySelect activeOnly categories={options.data || []} value={form.expenseItemId} disabled={write.frozen} onChange={value => change('expenseItemId', value)} />{field('payee', text('Payee (optional)', 'Bénéficiaire (facultatif)'), { maxLength: 200 })}{field('reference', text('Reference (optional)', 'Référence (facultatif)'), { maxLength: 200 })}<label className={styles.wide}>{text('Notes (optional)', 'Notes (facultatif)')}<textarea maxLength={4000} disabled={write.frozen} value={form.note} onChange={event => change('note', event.target.value)} /></label></div>
      <small className={styles.muted}>{text('Leave the category empty if needed. Do not record a payment already included in a monthly actual.', 'La catégorie est facultative. Ne saisissez pas un paiement déjà inclus dans un montant mensuel réalisé.')}</small>
      {onManageCategories && <button type="button" className="btn-neutral" disabled={write.frozen} onClick={onManageCategories}>{text('Manage expense categories', 'Gérer les catégories de dépenses')}</button>}
      <WriteStatus write={write} /><button className="btn-primary" disabled={write.frozen}>{text('Record expense', 'Enregistrer la dépense')}</button>
    </form></ContentModal>}
    {selected && <ContentModal title={text('Expense details', 'Détails de la dépense')} onClose={() => setSelected(null)}><ReadStatus resource={detail} />{entry && <>
      <Evidence rows={[[text('Label', 'Libellé'), entry.label], [text('Amount', 'Montant'), `${entry.amount} ${entry.currency}`], [text('Expense date', 'Date de la dépense'), entry.spentOn], [text('Category', 'Catégorie'), categoryName(entry, fr)], [text('Payee', 'Bénéficiaire'), entry.payee], [text('Reference', 'Référence'), entry.reference], [text('Notes', 'Notes'), entry.note], [text('Recorded by', 'Enregistré par'), entry.createdByAdminId], [text('Recorded at', 'Enregistré le'), timestamp(entry.createdAt)], [text('Status', 'Statut'), entry.status], ...(entry.status === 'VOIDED' ? [[text('Void reason', 'Motif de l’annulation'), entry.voidReason], [text('Voided by', 'Annulé par'), entry.voidedByAdminId], [text('Voided at', 'Annulé le'), timestamp(entry.voidedAt)]] : [])]} />
      {canWrite && entry.status === 'POSTED' && !voidOpen && <button type="button" className="btn-danger" disabled={write.frozen} onClick={() => setVoidOpen(true)}>{text('Void incorrect entry', 'Annuler cette écriture erronée')}</button>}
      {canWrite && voidOpen && <form className={styles.form} onSubmit={voidEntry}><p>{text('This retains the original entry and excludes it from future reports. Add a replacement separately if needed.', 'L’écriture initiale est conservée et exclue des futurs rapports. Ajoutez séparément une écriture de remplacement si nécessaire.')}</p><label>{text('Void reason', 'Motif de l’annulation')}<textarea aria-label={text('Void reason', 'Motif de l’annulation')} required maxLength={1000} disabled={write.frozen} value={voidReason} onChange={event => setVoidReason(event.target.value)} /></label><WriteStatus write={write} /><button className="btn-danger" disabled={write.frozen}>{text('Confirm void', 'Confirmer l’annulation')}</button></form>}
    </>}</ContentModal>}
  </section>;
}
