const { dashboardAuth } = require('./helpers/component-harness.cjs');
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..'), read = file => readFileSync(path.join(root, file), 'utf8');
const data = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const helper = import(data(read('lib/finance-registers.js').replace("'./expense-budgets'", JSON.stringify(data(read('lib/expense-budgets.js'))))));
const id = '9265b38b-922e-4711-a084-d89b5ba67405', revisionId = '9265b38b-922e-4711-a084-d89b5ba67406';
const category = { id: 1, version: 2, nameEn: 'Providers', nameFr: 'Prestataires', active: true, displayOrder: 20 };
const source = { id, revisionId, version: 9, revisionVersion: 4, name: 'Provider wallet', reference: 'PROVIDER-USD', currency: 'USD', categoryId: 1, categoryNameEn: 'Providers', kind: 'AVAILABLE', amount: '125.00', effectiveDate: '2026-10-21', active: false, note: 'Retain evidence', reason: 'Opening', recordedByAdminId: 1, recordedAt: '2026-12-01T10:00:00Z' };
const entry = { id, version: 0, label: 'Internet invoice', amount: '35.50', currency: 'USD', spentOn: '2026-12-01', expenseItemId: null, payee: 'ISP', reference: 'INV-123', note: null, status: 'POSTED', createdByAdminId: 1, createdAt: '2026-12-01T10:00:00Z' };
const page = (content, number = 0, total = content.length) => ({ content, page: { number, size: 20, totalElements: total, totalPages: Math.ceil(total / 20) } });
const overview = () => ({ capturedAt: '2026-12-03T10:00:00Z', sources: [source], customerFunds: { key: 'CUSTOMER_FUNDS', currency: 'USD', amount: '20.00', byCurrency: { USD: '20.00' }, editable: false, calculatedAt: '2026-12-03T10:00:00Z' }, recoveringLoans: { key: 'ARCHIVED_LOANS', nameEn: 'Recovering loans', currency: 'USD', amount: '600.00', positiveLoanCount: 2, missingAmountCount: 1, complete: false, editable: false }, totals: [
  { currency: 'USD', available: null, inTransit: '0.00', receivables: null, totalAssets: null, liabilities: '20.00', netPosition: null, unknownBalanceCount: 2, complete: false },
  { currency: 'CDF', available: '250000.00', inTransit: '0.00', receivables: '0.00', totalAssets: '250000.00', liabilities: '0.00', netPosition: '250000.00', unknownBalanceCount: 0, complete: true }
] });
const starter = () => ({ version: 'LIQUIDITY_REGISTRY_V1', currency: null, effectiveDate: null, sources: Array.from({ length: 26 }, (_, i) => ({ reference: `REGISTRY-V1-${i + 1}`, name: i === 1 ? 'Avada CDF' : `Starter ${i + 1}`, referenceAmount: '100', kind: i === 25 ? 'LIABILITY' : 'AVAILABLE' })) });
const memory = () => { const map = new Map(); return { get length() { return map.size; }, key: i => [...map.keys()][i], getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key) }; };
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : node && typeof node === 'object' && node.props ? textOf(node.props.children) : node == null || typeof node === 'boolean' ? '' : String(node);
async function submit(view, label) { const form = view.nodes().find(node => node.type === 'form' && textOf(node).includes(label)); assert.ok(form, label); await form.props.onSubmit({ preventDefault() {} }); await view.flush(); }
const input = (view, label) => view.nodes().find(node => node.type === 'input' || node.type === 'textarea' ? node.props['aria-label'] === label : false)?.props;
const component = (view, name) => view.nodes().find(node => node.type?.name === name)?.props;
const tables = view => view.nodes().filter(node => node.type === 'data-table').map(node => node.props);
const write = view => component(view, 'WriteStatus').write;
const change = async (view, label, value) => { const field = input(view, label); assert.ok(field, label); field.onChange({ target: { value } }); await view.flush(); };
async function rowAction(view, label, row = source) { const column = tables(view)[0].columns.find(column => column.key === 'actions'); const cell = column.render(row); const buttons = Array.isArray(cell.props.children) ? cell.props.children : [cell]; const button = buttons.find(button => textOf(button) === label); assert.ok(button, label); button.props.onClick(); await view.flush(); }

async function fixture(t, file, { props = {}, handlers = {}, storage = memory(), role = 'SUPER_ADMIN', locale = 'en', exportName = 'default' } = {}) {
  const previous = Object.getOwnPropertyDescriptor(global, 'sessionStorage'); global.sessionStorage = storage;
  const h = await helper, state = { profile: { id: 1, role }, locale, calls: [], handlers }, views = [];
  const defaults = {
    'expenses.items': () => ({ content: [category], page: { number: 0, size: 200, totalElements: 1, totalPages: 1 } }),
    'expenseEntries.list': query => page([entry], query.page, 41), 'expenseEntries.totals': () => [{ currency: 'USD', entryCount: 41, amount: '1234.50' }], 'expenseEntries.get': () => entry,
    'expenseEntries.create': body => ({ ...entry, ...body }), 'expenseEntries.void': (_id, body) => ({ ...entry, version: body.expectedVersion + 1, status: 'VOIDED', voidReason: body.reason }),
    'liquidity.reviewOverview': () => ({ capturedAt: '2026-12-09T12:00:00Z', reviewScope: { version: 1, excludedParts: ['CUSTOMER_FUNDS', 'ARCHIVED_LOANS', 'RESTRICTED_SOURCES'] }, sources: [{ ...source, name: 'Operating bank', active: true }], totals: [{ currency: 'USD', available: '125.00', inTransit: '0.00', receivables: '0.00', totalAssets: '125.00', netPosition: '125.00', sourceCount: 1, unknownBalanceCount: 0, complete: true }] }),
    'liquidity.overview': overview, 'liquidity.sources': query => page([source], query.page, 41), 'liquidity.getSource': () => source,
    'liquidity.categories': () => ({ content: [category], page: { number: 0, size: 200, totalElements: 1, totalPages: 1 } }), 'liquidity.history': (_id, query) => page([source], query.page, 41),
    'liquidity.removeSource': (_id, expectedVersion) => ({ ...source, version: expectedVersion + 1, revisionVersion: expectedVersion + 1, active: false }),
    'liquidity.createSource': body => ({ ...source, ...body, version: 0, revisionVersion: 0 }), 'liquidity.updateSource': (_id, body) => ({ ...source, ...body, version: body.expectedVersion + 1 }),
    'liquidity.createCategory': body => ({ id: 2, version: 0, ...body }), 'liquidity.updateCategory': (_id, body) => ({ ...category, ...body, version: body.version + 1 }),
    'liquidity.template': starter, 'liquidity.importRegistry': body => ({ templateVersion: body.templateVersion, sources: starter().sources.map((row, i) => ({ ...source, ...row, id: `9265b38b-922e-4711-a084-${String(i).padStart(12, '0')}`, currency: body.currency, effectiveDate: body.effectiveDate })) })
  };
  const api = { expenses: {}, expenseEntries: {}, liquidity: {} };
  for (const [name, fallback] of Object.entries(defaults)) { const [scope, method] = name.split('.'); api[scope][method] = async (...args) => { state.calls.push({ name, args }); return (state.handlers[name] || fallback)(...args); }; }
  const common = await compileComponent(path.join(root, 'components/finance/RegisterCommon.js'));
  const viewProps = { actor: '1', canWrite: role === 'SUPER_ADMIN', ...props };
  const mount = async () => {
    const view = await mountComponent(path.join(root, file), { props: viewProps, exportName, modules: hooks => {
      const modules = { '@/contexts/AuthContext': { useAuth: () => dashboardAuth(state.profile) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: state.locale }) }, '@/lib/api': { api }, '@/lib/finance-registers': h,
        '@/components/ContentModal': { ContentModal: 'modal' }, '@/components/DataTable': { DataTable: 'data-table' }, './registers.module.css': { __esModule: true, default: {} } };
      return { ...modules, './RegisterCommon': common(hooks, modules) };
    } }); views.push(view); await view.flush(); return view;
  };
  t.after(() => { views.forEach(view => view.unmount()); if (previous) Object.defineProperty(global, 'sessionStorage', previous); else delete global.sessionStorage; });
  return { view: await mount(), mount, state, h, storage, props: viewProps };
}

test('finance amounts preserve precision, blank and zero, and separate expense amounts from balance observations', async () => {
  const h = await helper, form = { ...h.emptyExpenseEntry(), label: ' Internet ', amount: '35.5', spentOn: '2026-12-01' };
  assert.deepEqual(h.expenseEntryRequest(form), { label: 'Internet', amount: '35.50', currency: 'USD', spentOn: '2026-12-01', expenseItemId: null, payee: null, reference: null, note: null });
  for (const amount of ['', '0', '-1', '1.001']) assert.throws(() => h.expenseEntryRequest({ ...form, amount }));
  assert.equal(h.expenseEntryRequest({ ...form, currency: 'KWD', amount: '1.001' }).amount, '1.001');
  const balance = { ...h.emptyLiquiditySource(), name: 'Cash', effectiveDate: '2026-10-21' };
  assert.equal(h.liquiditySourceRequest(balance).amount, null); assert.equal(h.liquiditySourceRequest({ ...balance, amount: '0' }).amount, '0.00');
  assert.equal(h.liquiditySourceRequest({ ...balance, amount: '-1.5' }).amount, '-1.50');
  for (const kind of ['IN_TRANSIT', 'RECEIVABLE', 'LIABILITY']) assert.throws(() => h.liquiditySourceRequest({ ...balance, amount: '-1', kind }));
  assert.throws(() => h.liquiditySourceRequest({ ...balance, reference: 'ARCHIVED_LOANS' }));
  assert.throws(() => h.liquiditySourceRequest({ ...balance, expectedVersion: 9, reason: '' }, true));
  assert.equal(h.liquiditySourceRequest({ ...balance, expectedVersion: 9, reason: 'Confirmed', active: false }, true).active, false);
  assert.throws(() => h.financeDate('2026-02-30')); assert.throws(() => h.financeDate('1999-12-31'));
  assert.equal(h.localFinanceDate(new Date(2026, 11, 3, 0, 1)), '2026-12-03');
});

test('intents are actor/scoped, contain only allowed fields, preserve exact canonical requests and reject wrong write results', async () => {
  const h = await helper, request = h.expenseEntryRequest({ ...h.emptyExpenseEntry(), label: 'Internet invoice', amount: '35.50', spentOn: '2026-12-01' });
  const raw = JSON.stringify({ actor: '1', key: id, operation: 'createExpense', request: { ...request, downloadUrl: 'https://do-not-save', otp: '123456' }, jwt: 'do-not-save' });
  const intent = h.readFinanceIntent(raw, 1, 'expenses'); assert.deepEqual(intent.request, request); assert.equal(intent.jwt, undefined);
  assert.equal(h.readFinanceIntent(raw, 2, 'expenses'), null); assert.equal(h.readFinanceIntent(raw, 1, 'liquidity'), null);
  assert.equal(h.checkedFinanceWrite({ ...entry, ...request }, intent).id, id);
  assert.throws(() => h.checkedFinanceWrite({ ...entry, ...request, amount: '0.00' }, intent));
  const storage = memory(); storage.setItem(h.financeRecoveryKey(1, 'expenses'), raw); storage.setItem(h.financeRecoveryKey(1, 'liquidity'), raw); storage.setItem(h.financeRecoveryKey(2, 'liquidity'), raw); h.clearFinanceRecovery(storage, 1); assert.equal(storage.length, 2); h.clearFinanceRecovery(storage); assert.equal(storage.length, 0);
});

test('category lookups load every backend page and list normalization supports current and old pagination', async () => {
  const h = await helper, pages = [];
  const rows = await h.financeOptions(async query => { pages.push(query); return { content: [{ ...category, id: query.page + 1 }], page: { number: query.page, size: 200, totalElements: 401, totalPages: 3 } }; });
  assert.equal(rows.length, 3); assert.deepEqual(pages.map(query => query.page), [0, 1, 2]); assert.ok(pages.every(query => query.includeArchived));
  assert.equal(h.financePage({ content: [], number: 1, size: 20, totalElements: 25, totalPages: 2 }).page.number, 1);
  await assert.rejects(h.financeOptions(async () => ({ content: [], page: { number: 3, size: 200, totalElements: 10, totalPages: 1 } })));
});

test('finance APIs are authenticated no-store, preserve keys and bodies, encode IDs and avoid payment endpoints', async t => {
  const before = global.fetch; t.after(() => { global.fetch = before; }); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); return Response.json({}); };
  const { api } = await import(data(read('lib/api.js'))); api.setAuthToken('test-token');
  await api.expenseEntries.list({ from: '2026-12-01', search: 'ISP + rent', includeVoided: true }); await api.expenseEntries.totals({ currency: 'USD', includeVoided: true }); await api.expenseEntries.get(id);
  await api.expenseEntries.create({ label: 'Test', amount: '10.00' }, id); await api.expenseEntries.void(id, { expectedVersion: 0, reason: 'Duplicate' }, id);
  await api.liquidity.overview(); await api.liquidity.reviewOverview(); await api.liquidity.categories({ includeArchived: true }); await api.liquidity.createCategory({ nameEn: 'Test' }, id); await api.liquidity.updateCategory(2, { version: 0, active: false }, id);
  await api.liquidity.sources({ includeInactive: true }); await api.liquidity.getSource(id); await api.liquidity.createSource({ amount: null }, id); await api.liquidity.updateSource(id, { expectedVersion: 9, amount: '0.00' }, id); await api.liquidity.history(id, { page: 1, size: 20 }); await api.liquidity.template(); await api.liquidity.importRegistry({ currency: 'USD' }, id);
  assert.equal(new URL(calls[0].url, 'https://local.test').searchParams.get('search'), 'ISP + rent'); assert.equal(new URL(calls[1].url, 'https://local.test').searchParams.has('includeVoided'), false);
  for (const { url, init } of calls) { assert.equal(init.headers.Authorization, 'Bearer test-token'); assert.equal(init.cache, 'no-store'); assert.doesNotMatch(url, /payments|transactions|wallets/); if (['POST', 'PUT'].includes(init.method)) assert.equal(init.headers['Idempotency-Key'], id); }
  assert.equal(JSON.parse(calls.find(call => call.init.method === 'PUT' && call.url.includes('/sources/')).init.body).amount, '0.00');
  global.fetch = async () => Response.json({ message: 'Denied' }, { status: 403 }); await assert.rejects(api.liquidity.overview(), error => error.status === 403);
});

test('expense list uses complete filtered totals and server pagination; details never submit a financial operation', async t => {
  const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace' });
  assert.match(f.view.text(), /1234.50 USD/); assert.equal(tables(f.view)[0].totalElements, 41);
  tables(f.view)[0].onPageChange(1); await f.view.flush(); assert.equal(f.state.calls.filter(call => call.name === 'expenseEntries.list').at(-1).args[0].page, 1);
  assert.equal(f.state.calls.filter(call => call.name === 'expenseEntries.totals').length, 1, 'pagination must not recalculate unchanged totals');
  assert.deepEqual(f.state.calls.find(call => call.name === 'expenseEntries.totals').args[0], { includeVoided: false });
  await rowAction(f.view, 'Details', entry); assert.equal(f.state.calls.at(-1).name, 'expenseEntries.get'); assert.equal(component(f.view, 'Evidence').rows.find(([key]) => key === 'Reference')[1], 'INV-123');
  assert.ok(f.state.calls.every(call => !/create|void/.test(call.name)));
});

test('a failed totals read does not hide a successfully loaded expense table', async t => {
  const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', handlers: { 'expenseEntries.totals': () => { throw new Error('Totals unavailable'); } } });
  assert.equal(tables(f.view)[0].rows[0].id, id); assert.ok(f.view.nodes().filter(node => node.type?.name === 'ReadStatus').some(node => node.props.resource.error === 'Totals unavailable'));
});

test('monthly expense entries read only the selected calendar month/currency, including leap years, without writing monthly actuals', async t => {
  const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', props: { month: '2024-02', currency: 'CDF' } });
  const list = () => f.state.calls.filter(call => call.name === 'expenseEntries.list').at(-1).args[0];
  const totals = () => f.state.calls.filter(call => call.name === 'expenseEntries.totals').at(-1).args[0];
  assert.deepEqual(list(), { from: '2024-02-01', to: '2024-02-29', currency: 'CDF', includeVoided: false, page: 0, size: 20 });
  assert.deepEqual(totals(), { from: '2024-02-01', to: '2024-02-29', currency: 'CDF', includeVoided: false });
  assert.match(f.view.text(), /Expenses this month/);
  assert.equal(f.view.nodes().filter(node => node.type === 'input' && node.props.type === 'date').length, 0, 'month picker owns the period');
  tables(f.view)[0].onPageChange(1); await f.view.flush();
  f.props.month = '2025-01'; f.props.currency = 'USD'; await f.view.flush();
  assert.equal(list().from, '2025-01-01'); assert.equal(list().to, '2025-01-31'); assert.equal(list().currency, 'USD'); assert.equal(list().page, 0);
  assert.ok(f.state.calls.every(call => !/create|update|void/.test(call.name)));
});

test('recording an expense closes the form, refreshes the list and totals and reports its own month to the page', async t => {
  const recorded = [], rows = [];
  const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', props: { onRecorded: result => recorded.push(result) }, handlers: {
    'expenseEntries.list': query => page([...rows], query.page),
    'expenseEntries.create': body => { const result = { ...entry, ...body }; rows.push(result); return result; }
  } });
  await f.view.click('Add expense'); await change(f.view, 'Label', 'Internet invoice'); await change(f.view, 'Amount', '35.50'); await change(f.view, 'Expense date', '2026-12-01');
  await submit(f.view, 'Record expense');
  assert.equal(f.view.nodes().some(node => node.type === 'modal'), false);
  assert.equal(write(f.view).frozen, false); assert.equal(write(f.view).intent, null);
  assert.equal(recorded.length, 1); assert.equal(recorded[0].spentOn, '2026-12-01'); assert.equal(recorded[0].currency, 'USD');
  assert.equal(tables(f.view)[0].rows[0].label, 'Internet invoice');
  assert.equal(f.state.calls.filter(call => call.name === 'expenseEntries.create').length, 1);
  assert.equal(f.state.calls.filter(call => call.name === 'expenseEntries.totals').length, 2);
  assert.equal(f.storage.getItem(f.h.financeRecoveryKey(1, 'expenses')), null);
});

test('a definite expense validation rejection keeps the draft editable and a correction uses a fresh intent', async t => {
  let attempts = 0;
  const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', handlers: {
    'expenseEntries.create': body => { if (++attempts === 1) throw Object.assign(new Error('Choose a valid expense date'), { status: 400 }); return { ...entry, ...body }; }
  } });
  await f.view.click('Add expense'); await change(f.view, 'Label', 'Internet invoice'); await change(f.view, 'Amount', '35.50'); await change(f.view, 'Expense date', '2026-12-01');
  await submit(f.view, 'Record expense');
  assert.equal(write(f.view).frozen, false); assert.equal(write(f.view).intent, null); assert.equal(input(f.view, 'Label').value, 'Internet invoice'); assert.equal(input(f.view, 'Label').disabled, false);
  assert.match(write(f.view).error, /Choose a valid expense date/);
  await change(f.view, 'Expense date', '2026-12-02'); await submit(f.view, 'Record expense');
  const calls = f.state.calls.filter(call => call.name === 'expenseEntries.create');
  assert.equal(calls.length, 2); assert.notEqual(calls[0].args[1], calls[1].args[1]);
  assert.equal(calls[1].args[0].spentOn, '2026-12-02'); assert.equal(f.view.nodes().some(node => node.type === 'modal'), false);
});

test('a recovered expense rejected by validation reopens its saved draft for correction', async t => {
  const h = await helper, storage = memory(), request = h.expenseEntryRequest({ ...h.emptyExpenseEntry(), label: 'Internet invoice', amount: '35.50', spentOn: '2026-12-01' });
  storage.setItem(h.financeRecoveryKey(1, 'expenses'), JSON.stringify({ actor: '1', operation: 'createExpense', key: id, request }));
  const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', storage, handlers: {
    'expenseEntries.create': () => { throw Object.assign(new Error('Choose a valid expense date'), { status: 400 }); }
  } });
  assert.equal(f.state.calls.some(call => call.name === 'expenseEntries.create'), false);
  await write(f.view).save(); await f.view.flush();
  assert.equal(input(f.view, 'Label').value, request.label); assert.equal(input(f.view, 'Amount').value, request.amount); assert.equal(input(f.view, 'Expense date').value, request.spentOn);
  assert.equal(input(f.view, 'Label').disabled, false); assert.equal(f.view.nodes().find(node => node.type === 'textarea').props.value, '');
  assert.equal(write(f.view).frozen, false); assert.equal(storage.getItem(h.financeRecoveryKey(1, 'expenses')), null);
});

test('a pending expense save prevents duplicate submissions and returns to the list only after confirmation', async t => {
  let finish;
  const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', handlers: {
    'expenseEntries.create': body => new Promise(resolve => { finish = () => resolve({ ...entry, ...body }); })
  } });
  await f.view.click('Add expense'); await change(f.view, 'Label', 'Internet invoice'); await change(f.view, 'Amount', '35.50'); await change(f.view, 'Expense date', '2026-12-01');
  await submit(f.view, 'Record expense'); await submit(f.view, 'Record expense');
  assert.equal(write(f.view).busy, true); assert.equal(input(f.view, 'Label').disabled, true); assert.ok(f.view.nodes().some(node => node.type === 'modal'));
  assert.equal(f.state.calls.filter(call => call.name === 'expenseEntries.create').length, 1);
  finish(); await f.view.flush(); assert.equal(write(f.view).frozen, false); assert.equal(f.view.nodes().some(node => node.type === 'modal'), false);
});

test('an invalid monthly selection never requests an unscoped expense list or totals', async t => {
  const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', props: { month: '2025-13', currency: 'USD' } });
  assert.match(f.view.text(), /Choose a month/); assert.ok(!f.state.calls.some(call => call.name.startsWith('expenseEntries.')));
  assert.throws(() => f.h.expenseMonthFilters('2025-02', 'USDX'));
  assert.equal(f.h.expenseMonthFilters('2025-12', 'USD').to, '2025-12-31');
});

test('finance write feedback distinguishes a normal save in progress from an interrupted request', async t => {
  const h = await helper, props = { write: { busy: true, intent: { request: { label: 'Invoice' } } } };
  const view = await mountComponent(path.join(root, 'components/finance/RegisterCommon.js'), { props, exportName: 'WriteStatus', modules: {
    '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'en' }) }, '@/lib/api': { api: {} }, '@/lib/finance-registers': h, './registers.module.css': { __esModule: true, default: {} }
  } });
  t.after(() => view.unmount()); assert.match(view.text(), /Saving…/); assert.doesNotMatch(view.text(), /awaiting confirmation|Retry saved change|Review saved change/);
  props.write.busy = false; await view.flush(); assert.match(view.text(), /awaiting confirmation/); assert.match(view.text(), /Retry saved change/);
});

test('a lost expense submission is frozen and recovers after reload with the exact body, date and key', async t => {
  let attempts = 0;
  const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', handlers: { 'expenseEntries.create': body => { if (++attempts === 1) throw new Error('Lost response'); return { ...entry, ...body }; } } });
  await f.view.click('Add expense'); await change(f.view, 'Label', 'Internet invoice'); await change(f.view, 'Amount', '35.50'); await change(f.view, 'Expense date', '2026-12-01');
  assert.equal(component(f.view, 'CategorySelect').value, '');
  await submit(f.view, 'Record expense'); assert.equal(write(f.view).frozen, true); assert.equal(input(f.view, 'Label').disabled, true); assert.ok(f.storage.getItem(f.h.financeRecoveryKey(1, 'expenses')));
  const first = f.state.calls.find(call => call.name === 'expenseEntries.create'); f.view.unmount(); const restored = await f.mount(); await write(restored).save(); await restored.flush();
  const calls = f.state.calls.filter(call => call.name === 'expenseEntries.create'); assert.equal(calls.length, 2); assert.deepEqual(calls[1].args.slice(0, 2), first.args.slice(0, 2)); assert.equal(f.storage.getItem(f.h.financeRecoveryKey(1, 'expenses')), null);
});

test('a write is never submitted if the exact intent cannot first be persisted', async t => {
  const storage = memory(); storage.setItem = () => { throw new Error('Storage unavailable'); };
  const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', storage });
  await f.view.click('Add expense'); await change(f.view, 'Label', 'Internet'); await change(f.view, 'Amount', '35.50'); await change(f.view, 'Expense date', '2026-12-01'); await submit(f.view, 'Record expense');
  assert.equal(f.state.calls.filter(call => call.name === 'expenseEntries.create').length, 0); assert.match(write(f.view).error, /Storage unavailable/);
});

test('voiding uses the latest detail version and a deliberate reason, preserving the original expense', async t => {
  const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', handlers: { 'expenseEntries.get': () => ({ ...entry, version: 4 }) } });
  await rowAction(f.view, 'Details', entry); await f.view.click('Void incorrect entry'); await change(f.view, 'Void reason', 'Duplicate receipt'); await submit(f.view, 'Confirm void');
  const call = f.state.calls.find(call => call.name === 'expenseEntries.void'); assert.equal(call.args[0], id); assert.deepEqual(call.args[1], { expectedVersion: 4, reason: 'Duplicate receipt' });
  assert.equal(f.state.calls.filter(call => call.name === 'expenseEntries.create').length, 0);
});

test('liquidity keeps currencies separate and missing balances visible without a separate recovering-loans card', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace' });
  assert.match(f.view.text(), /Unknown USD/); assert.match(f.view.text(), /250000.00 CDF/); assert.doesNotMatch(f.view.text(), /Recovering loans|Live · read only|positive outstanding loans/);
  assert.ok(f.view.nodes().filter(node => node.type === 'details' && node.props.className === 'filter-section').every(node => !node.props.open));
  assert.ok(f.state.calls.every(call => !/create|update|import|history|template/.test(call.name)));
});

test('liquidity labels its backend-calculated liability as customer funds in both languages', async t => {
  for (const locale of ['en', 'fr']) {
    const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace', locale });
    assert.match(f.view.text(), locale === 'fr' ? /Fonds des clients/ : /Customer funds/);
    assert.doesNotMatch(f.view.text(), /Amounts owed|Montants dus/);
    assert.ok(!f.state.calls.some(call => call.name === 'liquidity.createSource' || call.name === 'liquidity.updateSource'));
  }
});

test('customer balance row is live and read only, refreshes with customer funds and retains the opening history', async t => {
  let amount = '12500.25';
  const historical = { ...source, name: 'Customer Balances', reference: 'REGISTRY-V1-26', kind: 'LIABILITY', amount: '13770.00', active: true };
  const live = () => ({ ...historical, amount, balanceMode: 'CALCULATED', balanceEditable: false,
    calculatedBalance: { key: 'CUSTOMER_FUNDS', recordedAmount: historical.amount, calculatedAt: '2026-12-13T12:00:00Z' } });
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace', handlers: {
    'liquidity.sources': () => page([live()]), 'liquidity.getSource': live, 'liquidity.history': () => page([historical]),
    'liquidity.overview': () => { const result = overview(); result.customerFunds.amount = amount; result.totals[0].liabilities = amount; result.sources = [live()]; return result; }
  } });
  const columns = () => tables(f.view)[0].columns;
  assert.equal(tables(f.view)[0].rows[0].amount, amount);
  assert.match(textOf(columns().find(column => column.key === 'amount').render(live())), /12500.25 USDLive customer funds/);
  assert.equal(textOf(columns().find(column => column.key === 'actions').render(live())), 'DetailsHistory');
  assert.equal(columns().find(column => column.key === 'kind').render(live()), 'Customer funds (calculated)');
  assert.equal(columns().find(column => column.key === 'recordedAt').render(live()), 'Calculated automatically');
  assert.notEqual(columns().find(column => column.key === 'effectiveDate').render(live()), historical.effectiveDate);
  await rowAction(f.view, 'Details', live());
  const facts = component(f.view, 'Evidence').rows;
  assert.equal(facts.find(([key]) => key === 'Balance')[1], '12500.25 USD');
  assert.equal(facts.find(([key]) => key === 'Historical recorded balance')[1], '13770.00 USD');
  assert.equal(facts.find(([key]) => key === 'Historical balance date')[1], historical.effectiveDate);
  assert.ok(facts.find(([key]) => key === 'Calculated at'));
  amount = '12600.50'; await f.view.click('Refresh register');
  assert.equal(tables(f.view)[0].rows[0].amount, amount);assert.match(f.view.text(), /12600.50 USD/);
  await rowAction(f.view, 'History', live());
  assert.match(f.view.text(), /13770.00 USD/);
  assert.ok(!f.state.calls.some(call => /create|update|remove|import/.test(call.name)));
});

test('calculated customer balance has French labels and never allows editing a legacy customer reference', async t => {
  const row = { ...source, reference: 'REGISTRY-V1-26', kind: 'LIABILITY', active: true,
    calculatedBalance: { key: 'CUSTOMER_FUNDS', recordedAmount: '13770.00', calculatedAt: '2026-12-13T12:00:00Z' } };
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace', locale: 'fr', handlers: { 'liquidity.sources': () => page([row]) } });
  const columns = tables(f.view)[0].columns;
  assert.equal(columns.find(column => column.key === 'kind').render(row), 'Fonds des clients (calculés)');
  assert.equal(columns.find(column => column.key === 'recordedAt').render(row), 'Calculé automatiquement');
  assert.equal(textOf(columns.find(column => column.key === 'actions').render(row)), 'DétailsHistorique');
  assert.equal(textOf(columns.find(column => column.key === 'actions').render({ ...row, calculatedBalance: null })), 'DétailsHistorique');
});

test('liquidity refuses to present a legacy manual liability as current customer funds', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace', handlers: {
    'liquidity.overview': () => { const result = overview(); delete result.customerFunds; return result; }
  } });
  assert.match(component(f.view, 'ReadStatus').resource.error, /Current customer funds could not be confirmed/);
  assert.doesNotMatch(f.view.text(), /250000.00 CDF/);
  assert.equal(tables(f.view)[0].rows[0].id, source.id, 'manual source management remains available');
});

test('balance editing sends the global version, preserves identity and disabled state, and keeps zero distinct from unknown', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace' });
  await rowAction(f.view, 'Record balance'); assert.equal(component(f.view, 'CurrencyField').required, false); // Filter remains independent of the edit form.
  await change(f.view, 'Balance', '0'); await change(f.view, 'Effective date', '2026-12-01'); await change(f.view, 'Revision reason', 'Reconciled statement'); await submit(f.view, 'Save balance');
  const call = f.state.calls.find(call => call.name === 'liquidity.updateSource'); assert.equal(call.args[0], id); assert.equal(call.args[1].expectedVersion, 9); assert.equal(call.args[1].active, false); assert.equal(call.args[1].reference, 'PROVIDER-USD'); assert.equal(call.args[1].currency, 'USD'); assert.equal(call.args[1].amount, '0.00'); assert.equal(call.args[1].note, 'Retain evidence');
});

test('a version conflict never silently retries or advances the version; dismiss reloads before a deliberate edit', async t => {
  let current = source;
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace', handlers: { 'liquidity.getSource': () => current, 'liquidity.updateSource': () => { throw Object.assign(new Error('Reload current version'), { status: 409 }); } } });
  await rowAction(f.view, 'Record balance'); await change(f.view, 'Revision reason', 'Checked'); await submit(f.view, 'Save balance'); assert.equal(write(f.view).rejected, true); assert.equal(f.state.calls.filter(call => call.name === 'liquidity.updateSource').length, 1);
  current = { ...source, version: 10 }; write(f.view).dismiss(); await f.view.flush(); await rowAction(f.view, 'Record balance'); await change(f.view, 'Revision reason', 'Checked again'); await submit(f.view, 'Save balance');
  const calls = f.state.calls.filter(call => call.name === 'liquidity.updateSource'); assert.equal(calls[1].args[1].expectedVersion, 10); assert.notEqual(calls[0].args[2], calls[1].args[2]);
});

test('source history is lazy and paginated, with effective and recording dates kept distinct', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace' }); await rowAction(f.view, 'History');
  assert.match(f.view.text(), /2026-10-21/); assert.match(f.view.text(), /current balance follows effective dates/); await f.view.click('Next'); assert.deepEqual(f.state.calls.at(-1).args.slice(0, 2), [id, { page: 1, size: 20 }]);
});

test('liquidity category edits are full versioned saves and archiving does not alter source flags', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace' });
  await f.view.click('Categories'); await rowAction(f.view, 'Edit', category);
  const active = f.view.nodes().find(node => node.type === 'input' && node.props.type === 'checkbox' && node.props.disabled !== undefined).props;
  active.onChange({ target: { checked: false } }); await f.view.flush(); await submit(f.view, 'Save category');
  const call = f.state.calls.find(call => call.name === 'liquidity.updateCategory');
  assert.equal(call.args[0], 1); assert.deepEqual(call.args[1], { nameEn: 'Providers', nameFr: 'Prestataires', active: false, displayOrder: 20, version: 2 });
  assert.ok(!f.state.calls.some(call => call.name === 'liquidity.updateSource'));
});

test('new liquidity sources allow an unknown balance and do not invent a value or perform an expense POST', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace' });
  await f.view.click('Add source'); await change(f.view, 'Source name', 'Office cash'); await change(f.view, 'Effective date', '2026-12-01'); await submit(f.view, 'Save balance');
  const call = f.state.calls.find(call => call.name === 'liquidity.createSource'); assert.equal(call.args[0].amount, null); assert.equal(call.args[0].currency, 'USD'); assert.equal(call.args[0].reference, null); assert.equal(call.args[0].active, true);
  assert.ok(!f.state.calls.some(call => call.name.startsWith('expenseEntries.')));
});

test('starter imports require explicit currency/date/balance confirmation and preserve three distinct settlement references', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace' }); await f.view.click('Starter registry');
  const currency = component(f.view, 'CurrencyField'); assert.equal(currency.value, ''); assert.equal(input(f.view, 'Confirmed balance date'), undefined);
  assert.equal(f.view.button('Import reviewed registry').disabled, true); assert.ok(!f.state.calls.some(call => call.name === 'liquidity.importRegistry'));
  currency.onChange('USD'); await f.view.flush(); const date = f.view.nodes().find(node => node.type === 'input' && node.props.type === 'date').props; assert.equal(date.value, ''); date.onChange({ target: { value: '2026-10-21' } }); await f.view.flush();
  const confirm = f.view.nodes().find(node => node.type === 'input' && node.props.type === 'checkbox').props; assert.equal(confirm.checked, false); confirm.onChange({ target: { checked: true } }); await f.view.flush();
  await submit(f.view, 'Import reviewed registry'); const call = f.state.calls.find(call => call.name === 'liquidity.importRegistry'); assert.deepEqual(call.args[0], { templateVersion: 'LIQUIDITY_REGISTRY_V1', currency: 'USD', effectiveDate: '2026-10-21', confirmBalances: true });
  assert.equal(f.state.calls.filter(call => call.name === 'liquidity.createSource').length, 0);
});

test('existing starter references block importing again, including inactive sources', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace', handlers: { 'liquidity.overview': () => ({ ...overview(), sources: [{ ...source, active: false, reference: 'REGISTRY-V1-1' }] }) } }); await f.view.click('Starter registry');
  assert.match(f.view.text(), /Starter references already exist/); assert.equal(f.view.button('Import reviewed registry').disabled, true); assert.ok(!f.state.calls.some(call => call.name === 'liquidity.importRegistry'));
});

test('a lost registry import replays its saved original criteria/key after reload without another deliberate import', async t => {
  let first = true;
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace', handlers: { 'liquidity.importRegistry': body => {
    if (first) { first = false; throw new Error('Lost response'); }
    return { templateVersion: body.templateVersion, sources: starter().sources.map((row, i) => ({ ...source, ...row, id: `9265b38b-922e-4711-a084-${String(i).padStart(12, '0')}`, currency: body.currency })) };
  } } });
  const request = { templateVersion: 'LIQUIDITY_REGISTRY_V1', currency: 'USD', effectiveDate: '2026-10-21', confirmBalances: true };
  await write(f.view).save('importRegistry', request); await f.view.flush(); assert.equal(write(f.view).frozen, true);
  f.view.unmount(); const restored = await f.mount(); await write(restored).save(); await restored.flush();
  const calls = f.state.calls.filter(call => call.name === 'liquidity.importRegistry'); assert.equal(calls.length, 2); assert.deepEqual(calls[0].args.slice(0, 2), calls[1].args.slice(0, 2)); assert.deepEqual(calls[1].args[0], request); assert.equal(f.storage.getItem(f.h.financeRecoveryKey(1, 'liquidity')), null);
});

test('all four dashboard roles can read finance registers but only Super Admins can update them', async t => {
  for (const role of ['CUSTOMER']) for (const file of ['ExpenseEntries', 'LiquidityRegister']) {
    const f = await fixture(t, `components/finance/${file}.js`, { role }); assert.match(f.view.text(), /Admin access is required/); assert.equal(f.state.calls.length, 0);
  }
  for (const role of ['ADMIN', 'SUPER_ADMIN', 'STAFF', 'ASSISTANT']) {
    const f = await fixture(t, 'components/finance/LiquidityRegister.js', { role });
    assert.equal(component(f.view, 'LiquidityWorkspace').canWrite, role === 'SUPER_ADMIN');
  }
});

test('late filtered reads are aborted and do not replace newer financial rows', async t => {
  const pending = []; const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', handlers: { 'expenseEntries.list': () => new Promise(resolve => { pending.push(resolve); }) } });
  const first = f.state.calls.find(call => call.name === 'expenseEntries.list'); const status = component(f.view, 'ReadStatus').resource; status.reload(); await f.view.flush(); assert.equal(first.args[1].signal.aborted, true);
  pending[0](page([{ ...entry, label: 'Old response' }], 0, 41)); await f.view.flush(); assert.equal(tables(f.view).length, 0);
  pending[1](page([{ ...entry, label: 'New response' }], 0, 41)); await f.view.flush(); assert.equal(tables(f.view)[0].rows[0].label, 'New response');
});

test('expense lists and totals do not wait for or fetch category selectors until needed', async t => {
  let finishCategories;
  const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', handlers: {
    'expenses.items': () => new Promise(resolve => { finishCategories = resolve; })
  } });
  assert.equal(f.state.calls.some(call => call.name === 'expenses.items'), false);
  assert.equal(tables(f.view)[0].rows[0].id, id);
  assert.match(f.view.text(), /1234.50 USD/);
  await f.view.click('Add expense');
  assert.equal(f.state.calls.filter(call => call.name === 'expenses.items').length, 1);
  assert.equal(f.state.calls.filter(call => call.name === 'expenseEntries.list').length, 1);
  assert.equal(f.state.calls.filter(call => call.name === 'expenseEntries.totals').length, 1);
  finishCategories({ content: [category], page: { number: 0, size: 200, totalElements: 1, totalPages: 1 } }); await f.view.flush();
  assert.equal(component(f.view, 'CategorySelect').categories[0].id, 1);
});

test('deleting a settlement reads its latest version, asks for confirmation, then refreshes rows and totals', async t => {
  const settlement = { ...source, active: true, kind: 'IN_TRANSIT', name: 'Received settlement', amount: '50.00' };
  let removed = false;
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace', handlers: {
    'liquidity.sources': query => page(removed ? [] : [settlement], query.page),
    'liquidity.getSource': () => ({ ...settlement, version: 12 }),
    'liquidity.removeSource': (_id, version) => { removed = true; return { ...settlement, version: version + 1, revisionVersion: version + 1, active: false }; }
  } });
  await rowAction(f.view, 'Delete', settlement);
  assert.match(f.view.text(), /For a received settlement, update the bank balance first/);
  assert.equal(f.state.calls.some(call => call.name === 'liquidity.removeSource'), false);
  await f.view.click('Confirm deletion');
  const call = f.state.calls.find(call => call.name === 'liquidity.removeSource'); assert.equal(call.args[0], id); assert.equal(call.args[1], 12);
  assert.equal(tables(f.view)[0].rows.length, 0); assert.equal(f.view.nodes().some(node => node.type === 'modal'), false);
  assert.equal(f.state.calls.filter(call => call.name === 'liquidity.overview').length, 2);
  assert.equal(f.state.calls.some(call => call.name === 'liquidity.updateSource'), false, 'deletion never silently credits a bank');
});

test('an interrupted liquidity deletion replays its exact target, version and key after reload', async t => {
  const active = { ...source, active: true };
  let attempts = 0;
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace', handlers: {
    'liquidity.getSource': () => active,
    'liquidity.removeSource': (_id, version) => { if (++attempts === 1) throw new Error('Deletion response lost'); return { ...active, version: version + 1, revisionVersion: version + 1, active: false }; }
  } });
  await rowAction(f.view, 'Delete', active); await f.view.click('Confirm deletion');
  assert.equal(write(f.view).frozen, true); assert.ok(f.storage.getItem(f.h.financeRecoveryKey(1, 'liquidity')));
  f.view.unmount(); const restored = await f.mount(); await write(restored).save(); await restored.flush();
  const calls = f.state.calls.filter(call => call.name === 'liquidity.removeSource'); assert.equal(calls.length, 2); assert.deepEqual(calls[0].args.slice(0, 3), calls[1].args.slice(0, 3));
  assert.equal(f.storage.getItem(f.h.financeRecoveryKey(1, 'liquidity')), null);
});

test('removed sources have no delete action and a concurrently removed source cannot be confirmed', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace' });
  const actions = tables(f.view)[0].columns.find(column => column.key === 'actions'); assert.doesNotMatch(textOf(actions.render(source)), /Delete/);
  await rowAction(f.view, 'Delete', { ...source, active: true });
  assert.equal(f.view.button('Confirm deletion').disabled, true); assert.equal(f.state.calls.some(call => call.name === 'liquidity.removeSource'), false);
});

test('liquidity deletion requires an exact saved version and a matching inactive response', async () => {
  const h = await helper, raw = { actor: '1', key: id, operation: 'deleteSource', id, request: { expectedVersion: 9 } };
  const intent = h.readFinanceIntent(JSON.stringify(raw), 1, 'liquidity'); assert.deepEqual(intent.request, { expectedVersion: 9 }); assert.equal(intent.id, id);
  const result = { ...source, active: false, version: 10, revisionVersion: 10 };
  assert.equal(h.checkedFinanceWrite(result, intent), result);
  for (const change of [{ active: true }, { version: 9 }, { revisionVersion: 4 }, { id: 'wrong' }]) assert.throws(() => h.checkedFinanceWrite({ ...result, ...change }, intent));
  assert.equal(h.readFinanceIntent(JSON.stringify({ ...raw, request: { expectedVersion: -1 } }), 1, 'liquidity'), null);
  assert.equal(h.readFinanceIntent(JSON.stringify(raw), 1, 'expenses'), null);
});

test('French liquidity deletion has a simple confirmation and settlement bank reminder', async t => {
  const settlement = { ...source, active: true, kind: 'IN_TRANSIT' };
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace', locale: 'fr', handlers: { 'liquidity.getSource': () => settlement } });
  await rowAction(f.view, 'Supprimer', settlement); assert.match(f.view.text(), /mettez d’abord à jour le solde de la banque/); assert.ok(f.view.button('Confirmer la suppression'));
});


test('review liquidity shows scoped source totals without customer funds, liabilities, loan balances or editing controls', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'ReviewLiquidityWorkspace' });
  assert.match(f.view.text(), /sources shown only/); assert.match(f.view.text(), /125.00/); assert.match(f.view.text(), /Net position · shown sources/);
  assert.doesNotMatch(f.view.text(), /Customer funds|Liabilities|Recovering loans|Add source|Starter registry|Record balance/);
  assert.deepEqual(tables(f.view)[0].rows.map(row => row.name), ['Operating bank']);
  assert.equal(tables(f.view)[0].columns.some(column => column.key === 'actions'), false);
  assert.deepEqual(f.state.calls.map(call => call.name), ['liquidity.reviewOverview']);
  assert.equal(f.view.nodes().find(node => node.type === 'details').props.open, undefined);
});

test('review liquidity never treats the full overview or a customer-funds payload as a supported scope', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'ReviewLiquidityWorkspace', handlers: { 'liquidity.reviewOverview': overview } });
  assert.equal(tables(f.view).length, 0);
  const resource = component(f.view, 'ReadStatus').resource;
  assert.match(resource.error, /scoped liquidity overview could not be confirmed/);
  assert.doesNotMatch(f.view.text(), /13770|250000|600.00/);
});

test('review list filters and pagination never recalculate or mix the scoped totals', async () => {
  const h = await helper;
  const rows = Array.from({ length: 25 }, (_, index) => ({ ...source, id: String(index), active: true, name: `Bank ${index}`, currency: index < 23 ? 'USD' : 'CDF', amount: '99999999999999.99' }));
  const result = h.reviewLiquidityPage(rows, { currency: 'USD' }, 1);
  assert.equal(result.page.totalElements, 23); assert.equal(result.content.length, 3); assert.ok(result.content.every(row => row.amount === '99999999999999.99'));
  assert.equal(h.reviewLiquidityPage(rows, { search: 'Bank 24' }, 4).page.number, 0);
  assert.equal(h.reviewLiquidityPage([{ ...source, active: false }], {}).page.totalElements, 0);
  assert.equal(h.reviewLiquidityPage([{ ...source, active: false }], { includeInactive: true }).page.totalElements, 1);
});

test('read-only liquidity keeps details and history but removes imports, changes and deletion', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { role: 'STAFF', exportName: 'LiquidityWorkspace' });
  assert.doesNotMatch(f.view.text(), /Add source|Starter registry|Retry saved change/);
  const actions = tables(f.view)[0].columns.find(column => column.key === 'actions');
  assert.equal(textOf(actions.render({ ...source, active: true })), 'DetailsHistory');
  await f.view.click('Categories');
  assert.doesNotMatch(f.view.text(), /Add category/);
  assert.equal(tables(f.view)[0].columns.some(column => column.key === 'actions'), false);
});
