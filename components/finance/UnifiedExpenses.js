'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { dashboardAccess } from '@/lib/dashboard-access.mjs';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import { ContentModal } from '@/components/ContentModal';
import { DataTable } from '@/components/DataTable';
import MonthPicker from '@/components/MonthPicker';
import ExpenseReportExport from '@/components/ExpenseReportExport';
import { budgetRecoveryKey, checkedBudgetResult, clearBudgetRecovery, readBudgetIntent, updateBudgetRequest } from '@/lib/expense-budgets';
import { emptyExpenseEntry, expenseEntryRequest, expenseUpdateRequest, financeOptions, liquidityCategoryRequest, localFinanceDate } from '@/lib/finance-registers';
import { CategorySelect, CurrencyField, ReadStatus, WriteStatus, categoryName, useFinanceRead, useFinanceText, useFinanceWrite } from './RegisterCommon';
import styles from './registers.module.css';

export default function UnifiedExpenses() {
  const auth = useAuth(), text = useFinanceText();
  const { id, write: canWrite } = dashboardAccess(auth);
  const actor = id === null ? null : String(id);
  return actor ? <ExpenseWorkspace key={actor + "/" + canWrite} actor={actor} canWrite={canWrite} /> : <p role="alert">{text('Admin access is required.', 'Un accès administrateur est nécessaire.')}</p>;
}
const emptyCategory = () => ({ nameEn: '', nameFr: '', active: true, displayOrder: 0 });
export function ExpenseWorkspace({ canWrite, actor }) {
  const text = useFinanceText(), fr = text(false, true), { locale } = useLocale();
  const [month, setMonth] = useState(() => localFinanceDate().slice(0, 7)), [currency, setCurrency] = useState('USD');
  const [form, setForm] = useState(null), [removing, setRemoving] = useState(null), [categoryForm, setCategoryForm] = useState(null);
  const [page, setPage] = useState(0), [search, setSearch] = useState(''), [legacy, setLegacy] = useState(undefined), [legacyBusy, setLegacyBusy] = useState(false), [legacyError, setLegacyError] = useState('');
  const label = row => fr && row.labelFr ? row.labelFr : row.label;
  const load = useCallback(async signal => {
    const value = await api.expenseEntries.monthly(month, currency, { signal });
    if (value?.month !== month || value.currency !== currency || !Array.isArray(value.rows) || !value.totals) throw new Error('The monthly expenses could not be confirmed.');
    return value;
  }, [month, currency]);
  const resource = useFinanceRead(actor, JSON.stringify([month, currency]), load);
  const loadCategories = useCallback(signal => financeOptions(api.expenses.items, signal), []);
  const categories = useFinanceRead(actor, 'expense-categories', loadCategories, Boolean(form || categoryForm));
  const write = useFinanceWrite(canWrite ? actor : null, 'expenses', result => {
    setForm(null); setRemoving(null); setCategoryForm(null); setPage(0); resource.reload(); categories.reload();
    if (!result) return;
    if (result.status === 'POSTED') { setMonth(result.spentOn.slice(0, 7)); setCurrency(result.currency); }
  }, (request, rejectedIntent) => setForm(previous => previous || { ...emptyExpenseEntry(), ...request, ...(rejectedIntent?.operation === 'updateExpense' ? { expenseId: rejectedIntent.id } : {}), expenseItemId: request.expenseItemId ?? '', payee: request.payee ?? '', reference: request.reference ?? '', note: request.note ?? '' }));
  // Previously interrupted budget changes retain their exact key/body until confirmed.
  useEffect(() => {
    if (!canWrite) return;
    try {
      clearBudgetRecovery(sessionStorage, actor);
      const raw = sessionStorage.getItem(budgetRecoveryKey(actor)), saved = readBudgetIntent(raw, actor);
      if (raw && !saved) throw new Error('The saved expense change could not be read.');
      setLegacy(saved);
    } catch (failure) { setLegacy({ invalid: true }); setLegacyError(failure.message); }
  }, [actor, canWrite]);
  useEffect(() => { setPage(0); }, [month, currency, search]);
  const blocked = write.frozen || legacy !== null || legacyBusy;
  const periodDisabled = canWrite && blocked || Boolean(form || removing || categoryForm);
  const rows = useMemo(() => (resource.data?.rows || []).filter(row => !search.trim() || [row.label, row.labelFr, row.categoryNameEn, row.categoryNameFr, row.payee, row.reference].some(value => value?.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))), [resource.data, search]);
  const total = resource.data?.totals;
  async function retryLegacy() {
    if (!canWrite || !legacy || legacyBusy || legacy.invalid) return;
    setLegacyBusy(true); setLegacyError('');
    try {
      const result = await ({ createBudget: () => api.expenses.create(legacy.request, legacy.key), updateBudget: () => api.expenses.update(legacy.id, legacy.request, legacy.key), createItem: () => api.expenses.createItem(legacy.request, legacy.key), updateItem: () => api.expenses.updateItem(legacy.id, legacy.request, legacy.key) })[legacy.operation]();
      checkedBudgetResult(result, legacy); sessionStorage.removeItem(budgetRecoveryKey(actor)); setLegacy(null); resource.reload();
    } catch (failure) { setLegacyError(failure.message); }
    finally { setLegacyBusy(false); }
  }
  function edit(row) {
    setForm({ ...emptyExpenseEntry(), ...row, label: label(row), amount: row.actual ?? '', planned: row.planned ?? '', expenseItemId: row.expenseItemId ?? '', spentOn: row.spentOn || localFinanceDate(), expectedVersion: row.version, currency, note: row.note || '', payee: row.payee || '', reference: row.reference || '', budgetRow: !row.expenseId, rowId: row.id });
  }
  function budgetRequest(row, remove = false) {
    const budget = resource.data?.budget;
    if (!budget || budget.version !== row.version && budget.version !== row.expectedVersion) throw new Error('Reload the expenses before editing.');
    const lines = remove ? budget.lines.filter(line => line.expenseItemId !== row.expenseItemId) : budget.lines.map(line => line.expenseItemId === row.expenseItemId ? { ...line, planned: row.planned, actual: row.amount, note: row.note } : line);
    return updateBudgetRequest(budget, lines, budget.note || '');
  }
  function save(event) {
    event.preventDefault();
    try {
      if (form.budgetRow) write.save('updateExpenseBudget', budgetRequest(form), resource.data.budget.id);
      else if (form.expenseId) write.save('updateExpense', expenseUpdateRequest(form), form.expenseId);
      else write.save('createExpense', expenseEntryRequest(form));
    } catch (failure) { write.setError(failure.message); }
  }
  function remove() {
    try {
      if (removing.expenseId) write.save('deleteExpense', { expectedVersion: removing.version }, removing.expenseId);
      else write.save('updateExpenseBudget', budgetRequest(removing, true), resource.data.budget.id);
    } catch (failure) { write.setError(failure.message); }
  }
  const change = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  const field = (key, title, props = {}) => <label>{title}<input aria-label={title} disabled={blocked} value={form[key]} onChange={event => change(key, event.target.value)} {...props} /></label>;
  const columns = [
    { key: 'label', label: text('Expense', 'Dépense'), priority: 0, render: row => label(row) },
    { key: 'category', label: text('Category', 'Catégorie'), render: row => categoryName(row, fr) },
    { key: 'spentOn', label: text('Date', 'Date'), render: row => row.spentOn || row.month },
    { key: 'planned', label: text('Planned', 'Prévu'), priority: 1, render: row => row.planned ?? '—' },
    { key: 'actual', label: text('Actual spent', 'Dépense réelle'), priority: 1, render: row => row.actual ?? '—' },
    { key: 'variance', label: text('Difference', 'Écart'), render: row => row.variance ?? '—' },
    { key: 'actions', label: text('Actions', 'Actions'), render: row => <div className={styles.actions}><button type="button" className="btn-neutral btn-sm" disabled={blocked || resource.loading} onClick={() => edit(row)}>{text('Edit', 'Modifier')}</button><button type="button" className="btn-danger btn-sm" disabled={blocked || resource.loading} onClick={() => setRemoving(row)}>{text('Delete', 'Supprimer')}</button></div> }
  ].filter(column => canWrite || column.key !== 'actions');
  return <main className={styles.page}>
    <header className={styles.header}><div><h1>{text('Expenses', 'Dépenses')}</h1><p>{text('All expenses, with or without a category.', 'Toutes les dépenses, avec ou sans catégorie.')}</p></div><div className={styles.actions}>{canWrite ? <><button className="btn-primary" disabled={blocked} onClick={() => setForm({ ...emptyExpenseEntry(), currency })}>{text('Add expense', 'Ajouter une dépense')}</button><button className="btn-neutral" disabled={blocked} onClick={() => setCategoryForm(emptyCategory())}>{text('Manage categories', 'Gérer les catégories')}</button></> : <small>{text('Read only', 'Lecture seule')}</small>}<ExpenseReportExport /></div></header>
    {canWrite && !form && !removing && !categoryForm && <WriteStatus write={write} />}
    {canWrite && legacy && <section className={styles.notice}><p>{text('A previous expense change is awaiting confirmation.', 'Une modification précédente attend confirmation.')}</p>{legacyError && <p role="alert">{legacyError}</p>}{!legacy.invalid && <button className="btn-primary" disabled={legacyBusy} onClick={retryLegacy}>{text('Retry saved change', 'Réessayer la modification')}</button>}</section>}
    <div className={styles.fields}><MonthPicker label={text('Month', 'Mois')} locale={locale} disabled={periodDisabled} value={month} onChange={setMonth} /><CurrencyField value={currency} disabled={periodDisabled} onChange={setCurrency} /><label>{text('Search expenses', 'Rechercher des dépenses')}<input value={search} onChange={event => setSearch(event.target.value)} /></label><button className="btn-neutral" disabled={resource.loading} onClick={resource.reload}>{text('Refresh', 'Actualiser')}</button></div>
    <ReadStatus resource={resource} />
    {total && <><div className={styles.cards}>{[['planned', text('Planned', 'Prévu')], ['actual', text('Actual spent', 'Dépense réelle')], ['variance', text('Difference', 'Écart')]].map(([key, title]) => <div className={styles.card} key={key}><span>{title}</span><strong>{total[key] ?? '—'} {currency}</strong></div>)}</div>{!total.complete && <small className={styles.muted}>{text('Totals include known amounts. Some existing expenses have blank planned or actual amounts.', 'Les totaux incluent les montants connus. Certaines dépenses ont un montant prévu ou réel non renseigné.')}</small>}</>}
    {resource.data && <DataTable columns={columns} rows={rows.slice(page * 20, (page + 1) * 20)} page={page} pageSize={20} totalElements={rows.length} totalPages={Math.ceil(rows.length / 20)} onPageChange={setPage} canPrev={page > 0} canNext={(page + 1) * 20 < rows.length} showIndex={false} showAccountQuickNav={false} emptyLabel={text('No expenses for this month.', 'Aucune dépense pour ce mois.')} />}
    {canWrite && form && <ContentModal title={form.expenseId || form.budgetRow ? text('Edit expense', 'Modifier la dépense') : text('Add expense', 'Ajouter une dépense')} onClose={() => !write.busy && setForm(null)}><form className={styles.form} onSubmit={save}>
      <div className={styles.fields}>{form.budgetRow ? <><p>{form.label}</p>{field('planned', text('Planned', 'Prévu'), { inputMode: 'decimal' })}{field('amount', text('Actual spent', 'Dépense réelle'), { inputMode: 'decimal' })}</> : <>{field('label', text('Label', 'Libellé'), { required: true, maxLength: 200 })}{field('amount', text('Amount', 'Montant'), { required: true, inputMode: 'decimal' })}{field('spentOn', text('Date', 'Date'), { required: true, type: 'date', min: '2000-01-01', max: localFinanceDate() })}<CategorySelect activeOnly categories={categories.data || []} value={form.expenseItemId} disabled={blocked} onChange={value => change('expenseItemId', value)} /></>}</div>
      <details><summary>{text('More details (optional)', 'Plus de détails (facultatif)')}</summary><div className={styles.fields}>{!form.budgetRow && <>{field('payee', text('Payee', 'Bénéficiaire'), { maxLength: 200 })}{field('reference', text('Reference', 'Référence'), { maxLength: 200 })}</>}<label>{text('Note', 'Note')}<textarea value={form.note} disabled={blocked} maxLength={form.budgetRow ? 2000 : 4000} onChange={event => change('note', event.target.value)} /></label></div></details>
      <ReadStatus resource={categories} /><WriteStatus write={write} /><button className="btn-primary" disabled={blocked}>{text('Save', 'Enregistrer')}</button>
    </form></ContentModal>}
    {canWrite && removing && <ContentModal title={text('Delete expense', 'Supprimer la dépense')} onClose={() => !write.busy && setRemoving(null)}><p>{text('Delete', 'Supprimer')} « {label(removing)} » ?</p><WriteStatus write={write} /><button className="btn-danger" disabled={blocked} onClick={remove}>{text('Delete', 'Supprimer')}</button></ContentModal>}
    {canWrite && categoryForm && <ContentModal title={text('Expense categories', 'Catégories de dépenses')} onClose={() => !write.busy && setCategoryForm(null)}><ReadStatus resource={categories} /><ul>{(categories.data || []).map(category => <li key={category.id}><button className="btn-neutral" disabled={blocked} onClick={() => setCategoryForm({ ...category, nameFr: category.nameFr || '' })}>{fr && category.nameFr || category.nameEn}{category.active ? '' : text(' (archived)', ' (archivée)')}</button></li>)}</ul><form className={styles.form} onSubmit={event => { event.preventDefault(); try { write.save(categoryForm.id ? 'updateExpenseCategory' : 'createExpenseCategory', liquidityCategoryRequest(categoryForm, Boolean(categoryForm.id)), categoryForm.id); } catch (failure) { write.setError(failure.message); } }}>
      <label>{text('English name', 'Nom anglais')}<input aria-label={text('English name', 'Nom anglais')} required value={categoryForm.nameEn} maxLength={200} disabled={blocked} onChange={event => setCategoryForm({ ...categoryForm, nameEn: event.target.value })} /></label><label>{text('French name', 'Nom français')}<input value={categoryForm.nameFr || ''} maxLength={200} disabled={blocked} onChange={event => setCategoryForm({ ...categoryForm, nameFr: event.target.value })} /></label><label><input type="checkbox" checked={categoryForm.active} disabled={blocked} onChange={event => setCategoryForm({ ...categoryForm, active: event.target.checked })} />{text('Active', 'Active')}</label><WriteStatus write={write} /><button className="btn-primary" disabled={blocked}>{text('Save category', 'Enregistrer la catégorie')}</button><button type="button" className="btn-neutral" disabled={blocked} onClick={() => setCategoryForm(emptyCategory())}>{text('New category', 'Nouvelle catégorie')}</button>
    </form></ContentModal>}
  </main>;
}
