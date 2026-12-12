const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const React = require('react');
const { mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64'));
const helpers = load('lib/regideso.js');
const mappingFilters = load('lib/bill-product-provider-filters.js');
const profile = { role: 'ADMIN', reportAccess: { restricted: false } };
const transaction = { transactionId: 124121, reference: 'TX123456789012', service: 'BILL_PAYMENTS', action: 'PAY_WATER_BILL', billProductName: 'Regideso', status: 'MANUAL_INTERVENTION_REQUIRED' };
const sites = [{ id: 'province-1', name: 'Development Equateur', acronym: 'EQT', simulated: true }, { id: 'province-2', name: 'Katanga', acronym: 'KAT' }];
const failure = (status, message = 'Request failed') => Object.assign(new Error(message), { status });
const walk = node => Array.isArray(node) ? node.flatMap(walk) : React.isValidElement(node) ? [node, ...walk(node.props.children)] : [];

test('REGIDESO access excludes scoped partners and reconciliation requires an unresolved unrefunded bill payment', async () => {
  const h = await helpers;
  for (const role of ['ADMIN', 'SUPER_ADMIN']) assert.equal(h.regidesoAdminAccess({ ...profile, role }), true);
  for (const value of [null, { role: 'ADMIN' }, { ...profile, role: 'ASSISTANT' }, { ...profile, reportAccess: { restricted: true } }]) assert.equal(h.regidesoAdminAccess(value), false);
  assert.equal(h.regidesoCanCheck(transaction), true);
  assert.equal(h.regidesoCanCheck({ ...transaction, action: 'BUSINESS_API_BILL_PAYMENT' }), true);
  for (const patch of [{ transactionId: 'TX124121' }, { transactionId: 0 }, { billProductName: 'Another water provider' }, { service: 'WALLET' }, { action: 'REFUND_TO_WALLET' }, { status: 'PROCESSING' }, { status: 'COMPLETED' }, { refunded: true }, { refundedAt: '2026-12-01T10:00:00Z' }]) assert.equal(h.regidesoCanCheck({ ...transaction, ...patch }), false);
  assert.deepEqual(h.regidesoSites(sites), sites);
  for (const value of [{ data: sites }, [{ ...sites[0], acronym: sites[0].id }], [...sites, sites[0]], [{ ...sites[0], name: null }]]) assert.throws(() => h.regidesoSites(value));
});

test('API uses authenticated no-store site reads and numeric-ID inquiry POSTs, preserving 409', async t => {
  const savedFetch = global.fetch; t.after(() => { global.fetch = savedFetch; });
  const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin'); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, ...init }); return Response.json(sites); };
  await api.regideso.sites(); await api.regideso.reconcile(124121);
  assert.match(calls[0].url, /\/regideso\/sites$/); assert.equal(calls[0].method || 'GET', 'GET');
  assert.match(calls[1].url, /\/regideso\/transactions\/124121\/reconcile$/); assert.equal(calls[1].method, 'POST'); assert.equal(calls[1].body, undefined);
  assert.ok(calls.every(call => call.cache === 'no-store' && call.headers.Authorization === 'Bearer synthetic-admin'));
  global.fetch = async () => Response.json({ message: 'Not awaiting review' }, { status: 409 });
  await assert.rejects(api.regideso.reconcile(124121), error => error.status === 409);
});

async function province(t, fetchSites, value = 'OLD') {
  const state = { calls: 0, values: [] };
  const view = await mountComponent(path.join(root, 'components/regideso/ProvinceSelect.js'), { props: { value, onChange: value => state.values.push(value) }, modules: {
    '@/lib/regideso': await helpers, '@/lib/api': { api: { regideso: { sites: async () => { state.calls++; return fetchSites(state.calls); } } } }
  } }); t.after(() => view.unmount()); await view.flush(); return { view, state, select: () => view.nodes().find(node => node.props.id === 'regidesoProvince').props };
}

test('province selector keeps the saved acronym during failures and retries without substituting UUIDs or names', async t => {
  let release;
  const f = await province(t, count => count === 1 ? new Promise(resolve => { release = resolve; }) : sites);
  assert.equal(f.select().value, 'OLD'); assert.equal(f.select().disabled, true); assert.match(f.view.text(), /Loading/);
  release(sites); await f.view.flush(); assert.match(f.view.text(), /Simulated/); assert.match(f.view.text(), /OLD — saved province/);
  f.select().onChange({ target: { value: sites[0].id } }); assert.deepEqual(f.state.values, []);
  f.select().onChange({ target: { value: 'EQT' } }); assert.deepEqual(f.state.values, ['EQT']);
  const g = await province(t, count => { if (count === 1) throw failure(404); return sites; }, 'EQT');
  assert.equal(g.select().value, 'EQT'); assert.deepEqual(g.state.values, []); assert.match(g.view.text(), /unavailable on this backend/);
  await g.view.click('Retry provinces'); assert.equal(g.state.calls, 2); assert.equal(g.select().disabled, false); assert.deepEqual(g.state.values, []);
});

async function mapping(t, options = {}) {
  const row = { id: 8, billProductId: 91, billProviderId: 12, billProviderName: 'REGIDESO', billProductName: 'Water', regidesoProvince: 'EQT', providerCurrency: 'CDF', rank: 2, active: true, commissionPercentage: 1.75, kwhPerUsd: 4, cegawebProfileKey: 'preserved', ...options.row };
  const state = { writes: [], row, products: [{ id: 91, code: 'REGIDESO', name: 'REGIDESO', displayName: 'Water' }, { id: 92, code: 'SOCODEE' }] };
  const api = { billProducts: { options: async () => state.products }, billProviders: { options: async () => [{ id: 12, name: 'REGIDESO' }, { id: 13, name: 'UMEME' }] },
    cegawebProfiles: { list: async () => { throw failure(503); } }, billProductBillProviders: { listAll: async () => [state.row], create: async body => { state.writes.push({ body }); return options.save?.(body); }, update: async (id, body) => { state.writes.push({ id, body }); return options.save?.(body); } } };
  const view = await mountComponent(path.join(root, 'app/(dashboard)/dashboard/bills/product-providers/page.js'), { props: {}, modules: {
    '@/lib/api': { api }, '@/lib/regideso': await helpers, '@/lib/bill-product-provider-filters': await mappingFilters, '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: options.profile || profile, enableRegulatorMode: false }) },
    '@/components/regideso/ProvinceSelect': { __esModule: true, default: 'province-selector' }, '@/components/ResponsiveTable': { __esModule: true, default: 'table' },
    '@/components/CatalogSelect': { CatalogSelect: 'select' }, '@/components/DataTable': { DataTable: 'data-table' }, '@/components/RegulatorPresentation': { RegulatorRecord: 'div', PresentationLink: 'a', RegulatorField: 'div' }, '@/lib/regulator-presentation': { regulatorVisibleFields: values => values }
  } }); t.after(() => view.unmount()); await view.flush();
  const table = () => view.nodes().find(node => node.type === 'data-table').props;
  const act = async label => { walk(table().columns.find(column => column.key === 'actions').render(row)).find(node => node.type === 'button' && node.props.children === label).props.onClick(); await view.flush(); };
  const field = id => view.nodes().find(node => node.props.id === id)?.props;
  const change = async (id, value) => { field(id).onChange({ target: { value } }); await view.flush(); };
  return { view, state, table, act, field, change };
}

test('REGIDESO mapping edits preserve province and unrelated fees/settings even if the CegaWeb catalogue fails', async t => {
  const f = await mapping(t); await f.act('Edit');
  const selector = f.view.nodes().find(node => node.type === 'province-selector'); assert.equal(selector.props.value, 'EQT');
  assert.equal(f.field('providerCurrency').children.filter(Boolean).flat().filter(node => node.type === 'option').length, 2);
  await f.change('rank', '7'); await f.view.click('Save');
  assert.deepEqual(f.state.writes[0], { id: 8, body: { billProductId: 91, billProviderId: 12, providerCurrency: 'CDF', regidesoProvince: 'EQT', rank: 7, commissionPercentage: 1.75, kwhPerUsd: 4, active: true, cegawebProfileKey: 'preserved', zenditBrand: null, zenditCountry: null, zenditSubType: null, reloadlyBillerId: null, reloadlyServiceType: null, reloadlyDenominationType: null, reloadlyRequiresInvoice: null } });
  await f.act('View'); const details = f.view.nodes().find(node => node.type?.name === 'DetailGrid').props.rows;
  assert.equal(details.find(row => row.label === 'REGIDESO province').value, 'EQT');
});

test('new mappings require a province, the REGIDESO product, and supported invoice currency', async t => {
  const f = await mapping(t); await f.view.click('Add mapping'); await f.change('billProductId', '91'); await f.change('billProviderId', '12');
  await f.view.click('Create'); assert.match(f.view.text(), /Select a REGIDESO province/); assert.equal(f.state.writes.length, 0);
  f.view.nodes().find(node => node.type === 'province-selector').props.onChange('KAT'); await f.view.flush();
  await f.change('providerCurrency', 'EUR'); await f.view.click('Create'); assert.match(f.view.text(), /Choose CDF or USD/);
  await f.change('providerCurrency', 'USD'); await f.change('billProductId', '92'); await f.view.click('Create'); assert.match(f.view.text(), /Select the REGIDESO bill product/);
  await f.change('billProductId', '91'); await f.view.click('Create'); assert.equal(f.state.writes.length, 1); assert.equal(f.state.writes[0].body.regidesoProvince, 'KAT');
});

test('mapping writes are locked while pending and errors remain inside the editor without losing the saved province', async t => {
  let reject;
  const f = await mapping(t, { save: () => new Promise((_resolve, fail) => { reject = fail; }) }); await f.act('Edit');
  const save = f.view.button('Save').onClick; const pending = save(); await f.view.flush(); await save(); assert.equal(f.state.writes.length, 1);
  reject(failure(502, 'Save could not be confirmed')); await pending; await f.view.flush();
  assert.equal(f.view.nodes().find(node => node.type === 'province-selector').props.value, 'EQT');
  const modal = f.view.nodes().find(node => node.props.className === 'modal-surface'); assert.ok(walk(modal).some(node => node.props.role === 'alert'));
});

test('report-only partners and assistants cannot expose REGIDESO mapping controls', async t => {
  for (const value of [{ ...profile, reportAccess: { restricted: true } }, { ...profile, role: 'ASSISTANT' }]) {
    const f = await mapping(t, { profile: value });
    assert.ok(!walk(f.table().columns.find(column => column.key === 'actions').render(f.state.row)).some(node => node.props.children === 'Edit'));
    await f.view.click('Add mapping'); assert.ok(!walk(f.field('billProviderId').children).some(node => node.props.value === 12));
  }
});

function clock(t) {
  const saved = [global.setTimeout, global.clearTimeout], timers = new Map(); let number = 0;
  global.setTimeout = (fn, delay) => { const id = ++number; timers.set(id, { fn, delay }); return id; }; global.clearTimeout = id => timers.delete(id);
  t.after(() => { [global.setTimeout, global.clearTimeout] = saved; });
  return { timers, async next(view) { const entry = [...timers.entries()].sort((a, b) => a[1].delay - b[1].delay)[0]; assert.ok(entry); timers.delete(entry[0]); entry[1].fn(); await view.flush(); } };
}

async function inquiry(t, options = {}) {
  const state = { posts: [], gets: [], received: [], profiles: 0 };
  const view = await mountComponent(path.join(root, 'components/regideso/PaymentCheck.js'), { props: { transaction: options.transaction || transaction, onTransaction: value => state.received.push(value) }, exportName: options.wrapper ? 'default' : 'PaymentInquiry', modules: {
    '@/lib/regideso': await helpers, '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: options.profile || profile, refreshAdminProfile: async () => { state.profiles++; } }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'en' }) },
    '@/lib/api': { api: { regideso: { reconcile: async id => { state.posts.push(id); if (options.post) return options.post(); return { transactionId: id, queued: true }; } }, transactions: { get: async id => { state.gets.push(id); return options.get ? options.get(id) : { ...transaction }; } } } }
  } }); t.after(() => view.unmount()); await view.flush(); return { view, state };
}

test('payment check queues one inquiry by numeric ID, blocks repeated clicks, and only follows with bounded GETs', async t => {
  const time = clock(t); let release;
  const f = await inquiry(t, { post: () => new Promise(resolve => { release = resolve; }) });
  const check = f.view.button('Check REGIDESO payment').onClick, pending = check(); await f.view.flush(); await check(); assert.deepEqual(f.state.posts, [124121]);
  release({ transactionId: 124121, queued: true }); await pending; await f.view.flush(); assert.match(f.view.text(), /not payment confirmation/);
  for (let i = 0; i < 3; i++) await time.next(f.view);
  assert.equal(f.state.gets.length, 4); assert.equal(f.state.posts.length, 1); assert.match(f.view.text(), /Automatic status reads paused/);
  await f.view.click('Refresh status'); assert.equal(f.state.gets.length, 5); assert.equal(f.state.posts.length, 1);
  f.view.unmount(); assert.equal(time.timers.size, 0);
});

test('409, unavailable endpoints and lost queue responses cannot be displayed as payment confirmation or retried automatically', async t => {
  clock(t);
  for (const error of [failure(409), failure(404), failure(502), new Error('Connection lost')]) {
    const f = await inquiry(t, { post: () => { throw error; } }); await f.view.button('Check REGIDESO payment').onClick(); await f.view.flush();
    assert.equal(f.state.posts.length, 1); assert.doesNotMatch(f.view.text(), /payment check queued/); assert.ok(f.view.nodes().some(node => node.props.role === 'alert'));
    if (error.status === 409) { assert.match(f.view.text(), /No check queued/); assert.equal(f.state.gets.length, 1); }
    if (error.status === 404) { assert.match(f.view.text(), /unavailable on this backend/); assert.equal(f.state.gets.length, 0); }
  }
});

test('payment reads reject mismatched IDs and ignore late responses after leaving the transaction', async t => {
  clock(t);
  const f = await inquiry(t, { get: async () => ({ ...transaction, transactionId: 99 }) }); await f.view.button('Check REGIDESO payment').onClick(); await f.view.flush();
  assert.match(f.view.text(), /could not be refreshed/); assert.deepEqual(f.state.received, []);
  let release; const g = await inquiry(t, { post: () => new Promise(resolve => { release = resolve; }) }); const pending = g.view.button('Check REGIDESO payment').onClick(); g.view.unmount(); release({ transactionId: 124121, queued: true }); await pending; assert.equal(g.state.gets.length, 0);
});

test('payment action wrapper refuses restricted partners, unsupported roles, and terminal transactions', async t => {
  for (const options of [{ profile: { ...profile, reportAccess: { restricted: true } } }, { profile: { ...profile, role: 'ASSISTANT' } }, { transaction: { ...transaction, status: 'COMPLETED' } }]) {
    const f = await inquiry(t, { ...options, wrapper: true }); assert.equal(f.view.nodes().length, 0); assert.deepEqual(f.state.posts, []);
  }
});
