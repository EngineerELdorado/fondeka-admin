import { decimalAmount, checkedBudgetResult } from './expense-budgets';

export const FINANCE_KINDS = ['AVAILABLE', 'IN_TRANSIT', 'RECEIVABLE', 'LIABILITY'];
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const version = value => Number.isSafeInteger(value) && value >= 0;
const categoryId = value => value == null || value === '' ? null : Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : (() => { throw new Error('Choose a valid category.'); })();
const text = (value, limit, required = false) => {
  const result = String(value ?? '').trim();
  if (result.length > limit || required && !result) throw new Error(`Enter ${required ? 'required text of ' : 'text of '}at most ${limit} characters.`);
  return result || null;
};
export const localFinanceDate = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
export function financeDate(value, { future = false, optional = false } = {}) {
  if (optional && !value) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '2000-01-01' || !Number.isFinite(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value || !future && value > localFinanceDate()) throw new Error('Choose a valid date from 2000 through today.');
  return value;
}
export function financeCurrency(value) {
  const currency = String(value ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Choose a three-letter currency.');
  decimalAmount('0', currency); return currency;
}
export function expenseEntryRequest(form) {
  const currency = financeCurrency(form.currency), amount = decimalAmount(form.amount, currency);
  if (amount == null || BigInt(amount.replace('.', '')) <= 0n) throw new Error('Enter a positive expense amount.');
  return { label: text(form.label, 200, true), amount, currency, spentOn: financeDate(form.spentOn), expenseItemId: categoryId(form.expenseItemId), payee: text(form.payee, 200), reference: text(form.reference, 200), note: text(form.note, 4000) };
}
export function expenseUpdateRequest(form) {
  if (!version(form.expectedVersion)) throw new Error('Reload the expense before editing it.');
  return { ...expenseEntryRequest(form), expectedVersion: form.expectedVersion };
}
const budgetExpenseRequest = request => {
  if (!version(request.expectedVersion) || !Array.isArray(request.lines) || request.lines.length > 500) throw new Error('Reload the expenses before saving.');
  const ids = new Set();
  const lines = request.lines.map(row => {
    if (!Number.isSafeInteger(row.expenseItemId) || row.expenseItemId < 1 || ids.has(row.expenseItemId)) throw new Error('Choose each expense once.');
    ids.add(row.expenseItemId);
    for (const key of ['planned', 'actual']) if (row[key] != null && !/^-?\d+(?:\.\d+)?$/.test(String(row[key]))) throw new Error('Use decimal amounts.');
    return { expenseItemId: row.expenseItemId, planned: row.planned ?? null, actual: row.actual ?? null, note: text(row.note, 2000) };
  });
  return { expectedVersion: request.expectedVersion, lines, note: text(request.note, 4000) };
};
export function expenseVoidRequest(form) {
  if (!version(form.expectedVersion)) throw new Error('Reload the expense before voiding it.');
  return { expectedVersion: form.expectedVersion, reason: text(form.reason, 1000, true) };
}
export function liquiditySourceRequest(form, update = false) {
  const currency = financeCurrency(form.currency), kind = form.kind;
  if (!FINANCE_KINDS.includes(kind)) throw new Error('Choose a balance classification.');
  const amount = decimalAmount(form.amount, currency);
  if (kind !== 'AVAILABLE' && amount != null && BigInt(amount.replace('.', '')) < 0n) throw new Error('Only available balances may be negative.');
  const reference = String(form.reference ?? '').trim().toUpperCase();
  if (reference && (!/^[A-Z0-9._:-]{1,100}$/.test(reference) || reference === 'ARCHIVED_LOANS')) throw new Error('Choose a valid reference. ARCHIVED_LOANS is reserved for the read-only loan balance.');
  if (typeof form.active !== 'boolean') throw new Error('Choose the source activation setting.');
  if (update && !version(form.expectedVersion)) throw new Error('Reload the source before recording a revision.');
  return { ...(update ? { expectedVersion: form.expectedVersion } : {}), reference: reference || null, name: text(form.name, 200, true), currency, categoryId: categoryId(form.categoryId), kind, amount, effectiveDate: financeDate(form.effectiveDate), active: form.active, note: text(form.note, 4000), ...(update ? { reason: text(form.reason, 1000, true) } : {}) };
}
export function liquidityDeleteRequest(form) {
  if (!version(form.expectedVersion)) throw new Error('Reload the liquidity source before deleting it.');
  return { expectedVersion: form.expectedVersion };
}
export function liquidityCategoryRequest(form, update = false) {
  const displayOrder = Number(form.displayOrder);
  if (!Number.isSafeInteger(displayOrder) || displayOrder < 0 || displayOrder > 1000000 || typeof form.active !== 'boolean' || update && !version(form.version)) throw new Error('Check the category order, activation and version.');
  return { nameEn: text(form.nameEn, 200, true), nameFr: text(form.nameFr, 200), active: form.active, displayOrder, ...(update ? { version: form.version } : {}) };
}
export function liquidityImportRequest(form) {
  if (form.templateVersion !== 'LIQUIDITY_REGISTRY_V1' || form.confirmBalances !== true) throw new Error('Review the starter balances and confirm their currency and date.');
  return { templateVersion: form.templateVersion, currency: financeCurrency(form.currency), effectiveDate: financeDate(form.effectiveDate), confirmBalances: true };
}
const operations = {
  updateExpense: ['expenses', expenseUpdateRequest], deleteExpense: ['expenses', form => { if (!version(form.expectedVersion)) throw new Error('Reload the expense.'); return { expectedVersion: form.expectedVersion }; }],
  updateExpenseBudget: ['expenses', budgetExpenseRequest],
  createExpenseCategory: ['expenses', form => liquidityCategoryRequest(form)], updateExpenseCategory: ['expenses', form => liquidityCategoryRequest(form, true)],
  createExpense: ['expenses', expenseEntryRequest], voidExpense: ['expenses', expenseVoidRequest],
  deleteSource: ['liquidity', liquidityDeleteRequest],
  createSource: ['liquidity', form => liquiditySourceRequest(form)], updateSource: ['liquidity', form => liquiditySourceRequest(form, true)],
  createCategory: ['liquidity', form => liquidityCategoryRequest(form)], updateCategory: ['liquidity', form => liquidityCategoryRequest(form, true)], importRegistry: ['liquidity', liquidityImportRequest]
};
export const financeRecoveryKey = (actor, scope) => `fondeka:finance-register:v1:${actor}:${scope}`;
export function clearFinanceRecovery(storage, keepActor = null) {
  for (let i = storage.length - 1; i >= 0; i--) { const key = storage.key(i); if (key?.startsWith('fondeka:finance-register:v1:') && (keepActor == null || !key.startsWith(`fondeka:finance-register:v1:${keepActor}:`))) storage.removeItem(key); }
}
export function readFinanceIntent(raw, actor, scope) {
  try {
    if (!raw || raw.length > 1500000) return null;
    const value = JSON.parse(raw), operation = operations[value.operation];
    if (String(value.actor) !== String(actor) || !operation || operation[0] !== scope || !uuid(value.key) || !value.request) return null;
    if (['voidExpense', 'updateExpense', 'deleteExpense', 'updateExpenseBudget', 'deleteSource', 'updateSource'].includes(value.operation) && !uuid(value.id) || ['updateCategory', 'updateExpenseCategory'].includes(value.operation) && (!Number.isSafeInteger(value.id) || value.id < 1)) return null;
    const request = operation[1](value.request);
    return { actor: String(actor), key: value.key, operation: value.operation, ...(['voidExpense', 'updateExpense', 'deleteExpense', 'updateExpenseBudget', 'deleteSource', 'updateSource', 'updateCategory', 'updateExpenseCategory'].includes(value.operation) ? { id: value.id } : {}), request };
  } catch { return null; }
}
export function checkedFinanceWrite(result, intent) {
  const fail = () => { throw new Error('The saved result could not be confirmed. Retry the same saved change.'); };
  if (!result) fail();
  if (intent.operation === 'updateExpenseBudget') return checkedBudgetResult(result, { ...intent, operation: 'updateBudget' });
  if (intent.operation === 'importRegistry') {
    if (result.templateVersion !== intent.request.templateVersion || !Array.isArray(result.sources) || result.sources.length !== 26 || result.sources.some(row => !uuid(row.id) || row.currency !== intent.request.currency || row.effectiveDate !== intent.request.effectiveDate)) fail();
  } else {
    if (!version(result.version) || (intent.operation.endsWith('Category') ? !Number.isSafeInteger(result.id) || result.id < 1 : !uuid(result.id))) fail();
    if (intent.id != null && result.id !== intent.id) fail();
    if (['createExpense', 'updateExpense'].includes(intent.operation) && (result.currency !== intent.request.currency || result.label !== intent.request.label || result.amount !== intent.request.amount || result.spentOn !== intent.request.spentOn || result.status !== 'POSTED')) fail();
    if (['voidExpense', 'deleteExpense'].includes(intent.operation) && result.status !== 'VOIDED') fail();
    if (['updateExpense', 'deleteExpense'].includes(intent.operation) && result.version !== intent.request.expectedVersion + 1) fail();
    if (intent.operation === 'deleteSource' && (!uuid(result.revisionId) || result.active !== false || result.version !== intent.request.expectedVersion + 1 || result.revisionVersion !== result.version)) fail();
    if (['createSource', 'updateSource'].includes(intent.operation) && (!uuid(result.revisionId) || result.currency !== intent.request.currency || result.name !== intent.request.name || result.kind !== intent.request.kind || result.amount !== intent.request.amount || result.active !== intent.request.active || result.effectiveDate !== intent.request.effectiveDate)) fail();
    if (intent.operation.endsWith('Category') && (result.nameEn !== intent.request.nameEn || result.active !== intent.request.active || result.displayOrder !== intent.request.displayOrder)) fail();
  }
  return result;
}
export function financePage(value) {
  const page = value?.page ?? value;
  if (!Array.isArray(value?.content) || !['number', 'size', 'totalElements', 'totalPages'].every(key => Number.isSafeInteger(page?.[key]) && page[key] >= 0) || page.size < 1) throw new Error('The finance list could not be read. Refresh to retry.');
  return { ...value, page };
}
export async function financeOptions(fetchPage, signal) {
  const rows = [];
  for (let number = 0; number < 1000; number++) {
    if (signal?.aborted) throw new Error('Lookup cancelled.');
    const result = await fetchPage({ page: number, size: 200, includeArchived: true }, { signal });
    if (Array.isArray(result)) return result;
    const value = financePage(result); if (value.page.number !== number) throw new Error('The category catalogue could not be read completely.');
    rows.push(...value.content); if (number + 1 >= value.page.totalPages) return rows;
  }
  throw new Error('The category catalogue is too large to load completely.');
}
export function expenseEntryFilters(form) {
  const query = {};
  if (form.from) query.from = financeDate(form.from, { future: true }); if (form.to) query.to = financeDate(form.to, { future: true });
  if (query.from && query.to && query.from > query.to) throw new Error('Start date must be on or before end date.');
  if (form.currency) query.currency = financeCurrency(form.currency);
  if (form.categoryId && form.uncategorized) throw new Error('Choose a category or uncategorized, not both.');
  if (form.categoryId) query.categoryId = categoryId(form.categoryId);
  if (form.uncategorized) query.uncategorized = true;
  const search = text(form.search, 200); if (search) query.search = search;
  query.includeVoided = form.includeVoided === true; return query;
}
export function expenseMonthFilters(month, currency) {
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < '2000-01') throw new Error('Choose a month from January 2000.');
  const [year, number] = month.split('-').map(Number);
  return { from: `${month}-01`, to: new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10), currency: financeCurrency(currency) };
}
export const emptyExpenseEntry = () => ({ label: '', amount: '', currency: 'USD', spentOn: localFinanceDate(), expenseItemId: '', payee: '', reference: '', note: '' });
export const emptyLiquiditySource = () => ({ name: '', reference: '', currency: 'USD', categoryId: '', kind: 'AVAILABLE', amount: '', effectiveDate: localFinanceDate(), active: true, note: '', reason: '' });


export function checkedReviewLiquidity(value) {
  const money = amount => typeof amount === 'string' && /^-?\d+(?:\.\d+)?$/.test(amount);
  if (!value?.capturedAt || value.reviewScope?.version !== 1 || !value.reviewScope.excludedParts?.includes('CUSTOMER_FUNDS') || !value.reviewScope.excludedParts.includes('ARCHIVED_LOANS')
    || Object.hasOwn(value, 'customerFunds') || Object.hasOwn(value, 'recoveringLoans') || !Array.isArray(value.sources) || !Array.isArray(value.totals)
    || value.sources.some(row => !['AVAILABLE', 'IN_TRANSIT', 'RECEIVABLE'].includes(row.kind) || row.currency === 'RWF' || row.amount !== null && !money(row.amount))
    || value.totals.some(row => Object.hasOwn(row, 'liabilities') || row.currency === 'RWF' || typeof row.complete !== 'boolean' || !Number.isSafeInteger(row.unknownBalanceCount) || row.unknownBalanceCount < 0 || !['available', 'inTransit', 'receivables', 'totalAssets', 'netPosition'].every(key => money(row[key])))) {
    throw new Error('The scoped liquidity overview could not be confirmed. Update the backend, then refresh.');
  }
  return value;
}

export function reviewLiquidityPage(sources, filters, page = 0, size = 20) {
  const query = String(filters.search || '').trim().toLocaleLowerCase();
  const rows = sources.filter(row => (filters.includeInactive || row.active) && (!filters.currency || row.currency === filters.currency) && (!query || `${row.name} ${row.reference}`.toLocaleLowerCase().includes(query)));
  const totalPages = Math.ceil(rows.length / size), current = Math.min(Math.max(0, page), Math.max(0, totalPages - 1));
  return { content: rows.slice(current * size, (current + 1) * size), page: { number: current, size, totalElements: rows.length, totalPages } };
}
