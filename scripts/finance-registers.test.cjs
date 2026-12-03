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
const overview = () => ({ capturedAt: '2026-12-03T10:00:00Z', sources: [source], recoveringLoans: { key: 'ARCHIVED_LOANS', nameEn: 'Recovering loans', currency: 'USD', amount: '600.00', positiveLoanCount: 2, missingAmountCount: 1, complete: false, editable: false }, totals: [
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

async function fixture(t, file, { props = {}, handlers = {}, storage = memory(), role = 'ADMIN', locale = 'en', exportName = 'default' } = {}) {
  const previous = Object.getOwnPropertyDescriptor(global, 'sessionStorage'); global.sessionStorage = storage;
  const h = await helper, state = { profile: { id: 1, role }, locale, calls: [], handlers }, views = [];
  const defaults = {
    'expenses.items': () => ({ content: [category], page: { number: 0, size: 200, totalElements: 1, totalPages: 1 } }),
    'expenseEntries.list': query => page([entry], query.page, 41), 'expenseEntries.totals': () => [{ currency: 'USD', entryCount: 41, amount: '1234.50' }], 'expenseEntries.get': () => entry,
    'expenseEntries.create': body => ({ ...entry, ...body }), 'expenseEntries.void': (_id, body) => ({ ...entry, version: body.expectedVersion + 1, status: 'VOIDED', voidReason: body.reason }),
    'liquidity.overview': overview, 'liquidity.sources': query => page([source], query.page, 41), 'liquidity.getSource': () => source,
    'liquidity.categories': () => ({ content: [category], page: { number: 0, size: 200, totalElements: 1, totalPages: 1 } }), 'liquidity.history': (_id, query) => page([source], query.page, 41),
    'liquidity.createSource': body => ({ ...source, ...body, version: 0, revisionVersion: 0 }), 'liquidity.updateSource': (_id, body) => ({ ...source, ...body, version: body.expectedVersion + 1 }),
    'liquidity.createCategory': body => ({ id: 2, version: 0, ...body }), 'liquidity.updateCategory': (_id, body) => ({ ...category, ...body, version: body.version + 1 }),
    'liquidity.template': starter, 'liquidity.importRegistry': body => ({ templateVersion: body.templateVersion, sources: starter().sources.map((row, i) => ({ ...source, ...row, id: `9265b38b-922e-4711-a084-${String(i).padStart(12, '0')}`, currency: body.currency, effectiveDate: body.effectiveDate })) })
  };
  const api = { expenses: {}, expenseEntries: {}, liquidity: {} };
  for (const [name, fallback] of Object.entries(defaults)) { const [scope, method] = name.split('.'); api[scope][method] = async (...args) => { state.calls.push({ name, args }); return (state.handlers[name] || fallback)(...args); }; }
  const common = await compileComponent(path.join(root, 'components/finance/RegisterCommon.js'));
  const mount = async () => {
    const view = await mountComponent(path.join(root, file), { props: { actor: '1', ...props }, exportName, modules: hooks => {
      const modules = { '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: state.profile }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: state.locale }) }, '@/lib/api': { api }, '@/lib/finance-registers': h,
        '@/components/ContentModal': { ContentModal: 'modal' }, '@/components/DataTable': { DataTable: 'data-table' }, './registers.module.css': { __esModule: true, default: {} } };
      return { ...modules, './RegisterCommon': common(hooks, modules) };
    } }); views.push(view); await view.flush(); return view;
  };
  t.after(() => { views.forEach(view => view.unmount()); if (previous) Object.defineProperty(global, 'sessionStorage', previous); else delete global.sessionStorage; });
  return { view: await mount(), mount, state, h, storage };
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
  await api.liquidity.overview(); await api.liquidity.categories({ includeArchived: true }); await api.liquidity.createCategory({ nameEn: 'Test' }, id); await api.liquidity.updateCategory(2, { version: 0, active: false }, id);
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

test('liquidity keeps currencies separate, shows missing balances and exposes no edit for recovering loans', async t => {
  const f = await fixture(t, 'components/finance/LiquidityRegister.js', { exportName: 'LiquidityWorkspace' });
  assert.match(f.view.text(), /Unknown USD/); assert.match(f.view.text(), /250000.00 CDF/); assert.match(f.view.text(), /Known portion only/); assert.match(f.view.text(), /Live · read only/);
  assert.ok(f.view.nodes().filter(node => node.type === 'details' && node.props.className === 'filter-section').every(node => !node.props.open));
  assert.ok(f.state.calls.every(call => !/create|update|import|history|template/.test(call.name)));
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

test('only ADMIN and SUPER_ADMIN can open finance workspaces; other roles perform no financial reads', async t => {
  for (const role of ['ASSISTANT', 'STAFF', 'CUSTOMER']) for (const file of ['ExpenseEntries', 'LiquidityRegister']) {
    const f = await fixture(t, `components/finance/${file}.js`, { role }); assert.match(f.view.text(), /Admin access is required/); assert.equal(f.state.calls.length, 0);
  }
  for (const role of ['ADMIN', 'SUPER_ADMIN']) { const f = await fixture(t, 'components/finance/LiquidityRegister.js', { role }); assert.ok(f.view.nodes().some(node => node.type?.name === 'LiquidityWorkspace')); }
});

test('late filtered reads are aborted and do not replace newer financial rows', async t => {
  const pending = []; const f = await fixture(t, 'components/finance/ExpenseEntries.js', { exportName: 'ExpenseEntriesWorkspace', handlers: { 'expenseEntries.list': () => new Promise(resolve => { pending.push(resolve); }) } });
  const first = f.state.calls.find(call => call.name === 'expenseEntries.list'); const status = component(f.view, 'ReadStatus').resource; status.reload(); await f.view.flush(); assert.equal(first.args[1].signal.aborted, true);
  pending[0](page([{ ...entry, label: 'Old response' }], 0, 41)); await f.view.flush(); assert.equal(tables(f.view).length, 0);
  pending[1](page([{ ...entry, label: 'New response' }], 0, 41)); await f.view.flush(); assert.equal(tables(f.view)[0].rows[0].label, 'New response');
});
