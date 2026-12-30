const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..'), read = file => readFileSync(path.join(root, file), 'utf8');
const data = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const budgetHelpers = import(data(read('lib/expense-budgets.js')));
const helpers = import(data(read('lib/finance-registers.js').replace("'./expense-budgets'", JSON.stringify(data(read('lib/expense-budgets.js'))))));
const id = '9265b38b-922e-4711-a084-d89b5ba67405', budgetId = '9265b38b-922e-4711-a084-d89b5ba67406';
const month = `${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,'0')}`;
const expense = { id, version: 0, label: 'Printer ink', amount: '10.00', currency: 'USD', spentOn: month + '-01', expenseItemId: null, payee: null, reference: null, note: null, status: 'POSTED' };
const row = e => ({ ...e, id: `expense:${e.id}`, expenseId: e.id, month: e.spentOn.slice(0,7), planned: '0.00', actual: e.amount, variance: '-' + e.amount, categoryNameEn: null });
const budget = () => ({ id: budgetId, month, currency: 'USD', version: 0, note: null, lines: [{ expenseItemId: 1, nameEn: 'Office rent', nameFr: 'Loyer du bureau', planned: '40.00', actual: '20.00', note: null }] });
const memory = () => { const map = new Map(); return { get length() { return map.size; }, key: i => [...map.keys()][i], getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key) }; };
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : node?.props ? textOf(node.props.children) : node == null || typeof node === 'boolean' ? '' : String(node);
const table = view => view.nodes().find(node => node.type === 'data-table').props;
const write = view => view.nodes().find(node => node.type?.name === 'WriteStatus').props.write;
const field = (view, label) => view.nodes().find(node => (node.type === 'input' || node.type === 'textarea') && node.props['aria-label'] === label)?.props;
async function change(view, label, value) { assert.ok(field(view, label), label); field(view, label).onChange({ target: { value } }); await view.flush(); }
async function submit(view) { await view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); await view.flush(); }
async function action(view, title, target) { const cell = table(view).columns.find(column => column.key === 'actions').render(target); cell.props.children.find(child => textOf(child) === title).props.onClick(); await view.flush(); }
async function fixture(t, options = {}) {
  const previous = Object.getOwnPropertyDescriptor(global, 'sessionStorage'), storage = options.storage || memory(); global.sessionStorage = storage;
  const h = await helpers, b = await budgetHelpers, state = { expenses: [{ ...expense }], budget: options.noBudget ? null : budget(), calls: [], handlers: {}, locale: options.locale || 'en' };
  const monthly = (selectedMonth, currency) => {
    const plan = state.budget?.month === selectedMonth && state.budget.currency === currency ? state.budget : null;
    const rows = [...(plan?.lines || []).map(line => ({ id: `budget:${plan.id}:${line.expenseItemId}`, month: selectedMonth, expenseId: null, expenseItemId: line.expenseItemId, version: plan.version, label: line.nameEn, labelFr: line.nameFr, categoryNameEn: line.nameEn, categoryNameFr: line.nameFr, planned: line.planned, actual: line.actual, note: line.note })), ...state.expenses.filter(e => e.status === 'POSTED' && e.spentOn.startsWith(selectedMonth) && e.currency === currency).map(row)];
    return { month: selectedMonth, currency, budget: plan, rows, totals: { planned: plan ? '40.00' : '0.00', actual: plan ? '30.00' : '10.00', variance: plan ? '10.00' : '-10.00', complete: true } };
  };
  const defaults = {
    'expenseEntries.monthly': monthly,
    'expenseEntries.create': body => { const value = { ...expense, ...body }; state.expenses.push(value); return value; },
    'expenseEntries.update': (target, body) => { const value = { ...state.expenses.find(e => e.id === target), ...body, version: body.expectedVersion + 1 }; state.expenses = state.expenses.map(e => e.id === target ? value : e); return value; },
    'expenseEntries.remove': (target, version) => { const value = { ...state.expenses.find(e => e.id === target), version: version + 1, status: 'VOIDED' }; state.expenses = state.expenses.map(e => e.id === target ? value : e); return value; },
    'expenses.items': () => ({ content: [{ id: 1, version: 0, nameEn: 'Office', active: true }], page: { number: 0, size: 200, totalElements: 1, totalPages: 1 } }),
    'expenses.update': (target, body) => { state.budget = { ...state.budget, ...body, id: target, version: body.expectedVersion + 1, lines: body.lines.map(line => ({ ...line, nameEn: 'Office rent' })) }; return state.budget; },
    'expenses.createItem': body => ({ ...body, id: 2, version: 0 })
  };
  const api = { expenseEntries: {}, expenses: {} };
  for (const [name, fallback] of Object.entries(defaults)) { const [scope, method] = name.split('.'); api[scope][method] = async (...args) => { state.calls.push({ name, args }); return (state.handlers[name] || fallback)(...args); }; }
  Object.assign(state.handlers, options.handlers);
  const common = await compileComponent(path.join(root, 'components/finance/RegisterCommon.js')), views = [];
  const mount = async () => {
    const view = await mountComponent(path.join(root, 'components/finance/UnifiedExpenses.js'), { props: { actor: '1', canWrite: options.canWrite ?? true }, exportName: 'ExpenseWorkspace', modules: hooks => {
      const modules = { '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: { id: 1, role: 'ADMIN' } }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: state.locale }) }, '@/lib/api': { api }, '@/lib/finance-registers': h, '@/lib/expense-budgets': b, '@/components/ContentModal': { ContentModal: 'modal' }, '@/components/DataTable': { DataTable: 'data-table' }, '@/components/MonthPicker': { __esModule: true, default: 'month-picker' }, '@/components/ExpenseReportExport': { __esModule: true, default: 'expense-export' }, './registers.module.css': { __esModule: true, default: {} } };
      return { ...modules, './RegisterCommon': common(hooks, modules) };
    } }); views.push(view); await view.flush(); return view;
  };
  t.after(() => { views.forEach(view => view.unmount()); if (previous) Object.defineProperty(global, 'sessionStorage', previous); else delete global.sessionStorage; });
  return { view: await mount(), mount, state, h, b, api, storage };
}

test('one expense table combines categorized and uncategorized rows with one total and no category reads', async t => {
  const f = await fixture(t);
  assert.equal(f.view.nodes().filter(n => n.type === 'data-table').length, 1);
  assert.deepEqual(table(f.view).rows.map(r => [r.label, r.planned, r.actual]), [['Office rent','40.00','20.00'],['Printer ink','0.00','10.00']]);
  assert.match(f.view.text(), /30.00 USD/); assert.doesNotMatch(f.view.text(), /Individual expenses|Manual actuals|Monthly budgets/);
  assert.equal(f.state.calls.length, 1); assert.equal(f.state.calls[0].name, 'expenseEntries.monthly');
});
test('adding an expense needs no budget or category and sends today by default', async t => {
  const f = await fixture(t, { noBudget: true }); await f.view.click('Add expense');
  assert.equal(field(f.view, 'Date').value, f.h.localFinanceDate());
  await change(f.view, 'Label', 'Taxi'); await change(f.view, 'Amount', '12.5'); await submit(f.view);
  const call = f.state.calls.find(c => c.name === 'expenseEntries.create');
  assert.equal(call.args[0].expenseItemId, null); assert.equal(call.args[0].amount, '12.50');
  assert.equal(f.view.nodes().some(n => n.type === 'modal'), false);
  assert.equal(table(f.view).rows.at(-1).label, 'Taxi'); assert.equal(table(f.view).rows.at(-1).planned, '0.00');
});
test('editing a flexible expense updates that expense instead of creating another', async t => {
  const f = await fixture(t); await action(f.view, 'Edit', table(f.view).rows[1]);
  await change(f.view, 'Label', 'Ink invoice'); await change(f.view, 'Amount', '15'); await submit(f.view);
  const call = f.state.calls.find(c => c.name === 'expenseEntries.update'); assert.equal(call.args[0], id); assert.equal(call.args[1].expectedVersion, 0); assert.equal(call.args[1].amount, '15.00');
  assert.equal(f.state.calls.some(c => c.name === 'expenseEntries.create'), false); assert.equal(table(f.view).rows[1].label, 'Ink invoice');
});
test('deleting an expense only removes it after confirmation and preserves the other rows', async t => {
  const f = await fixture(t); await action(f.view, 'Delete', table(f.view).rows[1]);
  assert.equal(f.state.calls.some(c => c.name === 'expenseEntries.remove'), false);
  await f.view.click('Delete'); const call = f.state.calls.find(c => c.name === 'expenseEntries.remove'); assert.deepEqual(call.args.slice(0,2), [id, 0]);
  assert.equal(table(f.view).rows.length, 1); assert.equal(table(f.view).rows[0].label, 'Office rent');
});
test('editing a categorized monthly expense does not copy flexible amounts into its budget', async t => {
  const f = await fixture(t); await action(f.view, 'Edit', table(f.view).rows[0]);
  await change(f.view, 'Planned', '45'); await change(f.view, 'Actual spent', '22'); await submit(f.view);
  const call = f.state.calls.find(c => c.name === 'expenses.update'); assert.equal(call.args[0], budgetId); assert.equal(call.args[1].lines.length, 1); assert.equal(call.args[1].lines[0].actual, '22.00');
  assert.equal(f.state.calls.some(c => c.name === 'expenseEntries.create'), false); assert.equal(table(f.view).rows[1].actual, '10.00');
});
test('an interrupted update replays its exact body and key after reload', async t => {
  const f = await fixture(t); let response;
  f.state.handlers['expenseEntries.update'] = (_id, body) => { if (!response) { response = { ...expense, ...body, version: 1 }; throw new Error('Connection interrupted'); } return response; };
  await action(f.view, 'Edit', table(f.view).rows[1]); await change(f.view, 'Amount', '17'); await submit(f.view);
  assert.ok(write(f.view).intent); f.view.unmount(); const restored = await f.mount(); await write(restored).save(); await restored.flush();
  const calls = f.state.calls.filter(c => c.name === 'expenseEntries.update'); assert.equal(calls.length, 2); assert.deepEqual(calls[0].args.slice(0,3), calls[1].args.slice(0,3));
  assert.equal(f.storage.getItem(f.h.financeRecoveryKey(1, 'expenses')), null);
});
test('old pending budget edits remain blocked and recover with their original request/key', async t => {
  const storage = memory(), b = await budgetHelpers;
  const request = { expectedVersion: 0, lines: [{ expenseItemId: 1, planned: '40.00', actual: '21.00', note: null }], note: null };
  storage.setItem(b.budgetRecoveryKey(1), JSON.stringify({ actor: '1', operation: 'updateBudget', id: budgetId, key: id, request }));
  const f = await fixture(t, { storage }); assert.equal(f.view.button('Add expense').disabled, true);
  await f.view.click('Retry saved change'); const call = f.state.calls.find(c => c.name === 'expenses.update'); assert.deepEqual(call.args, [budgetId, request, id]); assert.equal(storage.getItem(b.budgetRecoveryKey(1)), null); assert.equal(f.view.button('Add expense').disabled, false);
});
test('French uses the same expense table and CRUD actions', async t => {
  const f = await fixture(t, { locale: 'fr' }); assert.equal(table(f.view).columns[0].label, 'Dépense'); assert.equal(table(f.view).columns[0].render(table(f.view).rows[0]), 'Loyer du bureau'); assert.ok(f.view.button('Ajouter une dépense')); assert.doesNotMatch(f.view.text(), /Dépenses individuelles/);
});

test('read-only expense registers keep filtering and exports without write recovery or row actions', async t => {
  const f = await fixture(t, { canWrite: false });
  assert.match(f.view.text(), /Read only/);
  assert.doesNotMatch(f.view.text(), /Add expense|Manage categories|Retry saved change/);
  assert.equal(table(f.view).columns.some(col => col.key === 'actions'), false);
  assert.equal(f.view.nodes().find(n => n.type === 'month-picker').props.disabled, false);
  assert.ok(f.view.nodes().some(n => n.type === 'expense-export'));
  assert.deepEqual(f.state.calls.map(call => call.name), ['expenseEntries.monthly']);
});
