const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64'));
const helpers = load('lib/bill-product-provider-filters.js');
const products = [{ id: 1, code: 'SOCODEE', displayName: 'Électricité Socodée', name: 'SOCODEE' }, { id: 2, code: 'REGIDESO', name: 'REGIDESO' }];
const providers = [{ id: 3, name: 'UMEME' }, { id: 4, name: 'REGIDESO' }];
const rows = Array.from({ length: 41 }, (_, index) => ({ id: index + 1, billProductId: index === 40 ? 2 : 1, billProductName: index === 40 ? 'REGIDESO' : 'SOCODEE', billProviderId: index === 40 ? 4 : 3, billProviderName: index === 40 ? 'REGIDESO' : 'UMEME', providerCurrency: index === 40 ? 'CDF' : index === 0 ? null : 'USD', active: index !== 40, regidesoProvince: index === 40 ? 'EQT' : null }));

test('mapping filters combine IDs, active state and currency and search product/provider metadata across the full catalogue', async () => {
  const h = await helpers;
  const filter = patch => h.filterBillProductMappings(rows, { ...h.emptyMappingFilters, ...patch }, products, providers).map(row => row.id);
  assert.deepEqual(filter({ billProductId: '2', billProviderId: '4', active: 'false', providerCurrency: 'CDF', q: 'regideso eqt' }), [41]);
  assert.equal(filter({ q: 'electricite socodee umeme' }).length, 40);
  assert.equal(filter({ q: 'electricite regideso' }).length, 0);
  assert.equal(filter({ active: 'true', providerCurrency: 'USD' }).length, 40, 'legacy null currency follows the existing USD display');
  assert.equal(h.mappingFilterCount({ ...h.emptyMappingFilters, active: 'false', q: '  ' }), 1);
  assert.deepEqual(h.mappingFilterOptions([], rows, 'product').map(row => row.id), [1, 2]);
});

test('mapping listAll reads every server page without loading unrelated catalogues or changing normal list pagination', async t => {
  const savedFetch = global.fetch; t.after(() => { global.fetch = savedFetch; });
  const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin'); const calls = [];
  global.fetch = async (url, init) => { const u = new URL(url, 'https://test.local'); calls.push({ url: u, ...init }); const page = Number(u.searchParams.get('page')); return Response.json({ content: page === 0 ? rows.slice(0, 20) : rows.slice(20), page: { number: page, size: 20, totalPages: 2, totalElements: 41 } }); };
  const result = await api.billProductBillProviders.listAll(); assert.equal(result.length, 41);
  assert.deepEqual(calls.map(call => call.url.searchParams.get('page')), ['0', '1']);
  assert.ok(calls.every(call => call.url.pathname === '/admin-api/bill-product-bill-providers' && call.cache === 'no-store' && call.headers.Authorization === 'Bearer synthetic-admin'));
  await api.billProductBillProviders.list({ page: 7, size: 20 }); assert.equal(calls.at(-1).url.searchParams.get('page'), '7');
});

async function fixture(t, options = {}) {
  const state = { reads: 0, rows: [...rows] };
  const api = { billProductBillProviders: { listAll: async () => { state.reads++; return options.read ? options.read(state.reads, state.rows) : state.rows; } }, billProducts: { options: async () => products }, billProviders: { options: async () => providers }, cegawebProfiles: { list: async () => [] } };
  const view = await mountComponent(path.join(root, 'app/(dashboard)/dashboard/bills/product-providers/page.js'), { modules: {
    '@/lib/api': { api }, '@/lib/bill-product-provider-filters': await helpers, '@/lib/regideso': await load('lib/regideso.js'), '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: { role: 'ADMIN', reportAccess: { restricted: false } }, enableRegulatorMode: false }) },
    '@/components/regideso/ProvinceSelect': { __esModule: true, default: 'province' }, '@/components/ResponsiveTable': { __esModule: true, default: 'responsive' }, '@/components/CatalogSelect': { CatalogSelect: 'catalog' }, '@/components/DataTable': { DataTable: 'data-table' }, '@/components/RegulatorPresentation': { PresentationLink: 'a', RegulatorRecord: 'record', RegulatorField: 'field' }, '@/lib/regulator-presentation': { regulatorVisibleFields: values => values }
  } }); t.after(() => view.unmount()); await view.flush();
  const table = () => view.nodes().find(node => node.type === 'data-table').props;
  const field = id => view.nodes().find(node => node.props.id === id)?.props;
  const change = async (id, value) => { field(id).onChange({ target: { value } }); await view.flush(); };
  const apply = async () => { view.nodes().find(node => node.type === 'form' && node.props.id === 'mapping-filters').props.onSubmit({ preventDefault() {} }); await view.flush(); };
  return { view, state, table, field, change, apply };
}

test('filters start collapsed, apply before pagination, reset the page and do not refetch for local filtering or paging', async t => {
  const f = await fixture(t); assert.equal(f.field('mapping-filters'), undefined); assert.equal(f.table().totalElements, 41); assert.equal(f.table().totalPages, 3); assert.equal(f.table().rows.length, 20);
  f.table().onPageChange(2); await f.view.flush(); assert.equal(f.table().rows[0].id, 41); assert.equal(f.state.reads, 1);
  await f.view.click('Show filters'); await f.change('mapping-provider', '4'); assert.equal(f.table().totalElements, 41, 'draft changes wait for Apply');
  await f.apply(); assert.deepEqual(f.table().rows.map(row => row.id), [41]); assert.equal(f.table().page, 0); assert.equal(f.table().totalElements, 1); assert.equal(f.table().totalPages, 1); assert.match(f.view.text(), /1 applied/); assert.equal(f.state.reads, 1);
  await f.view.click('Hide filters'); assert.equal(f.field('mapping-filters'), undefined); assert.equal(f.table().totalElements, 1);
  await f.view.click('Show filters'); await f.view.click('Reset'); assert.equal(f.table().totalElements, 41); assert.equal(f.table().page, 0); assert.equal(f.field('mapping-provider').value, '');
});

test('search combines with status/currency and empty results can be reset', async t => {
  const f = await fixture(t); await f.view.click('Show filters');
  for (const [id, value] of [['mapping-search', 'EQT'], ['mapping-active', 'false'], ['mapping-currency', 'CDF']]) await f.change(id, value);
  await f.apply(); assert.deepEqual(f.table().rows.map(row => row.id), [41]); assert.match(f.view.text(), /3 applied/);
  await f.change('mapping-active', 'true'); await f.apply(); assert.equal(f.table().rows.length, 0); assert.equal(f.table().totalElements, 0);
  await f.view.click('Reset'); assert.equal(f.table().totalElements, 41);
});

test('page size is bounded, refresh retains filters, and removal from the last page clamps pagination', async t => {
  const f = await fixture(t); await f.change('size', '0'); assert.equal(f.table().pageSize, 1); await f.change('size', '1000'); assert.equal(f.table().pageSize, 200);
  await f.change('size', '20'); f.table().onPageChange(2); await f.view.flush(); f.state.rows = rows.slice(0, 40); await f.view.click('Refresh'); assert.equal(f.table().page, 1); assert.equal(f.table().totalPages, 2);
  await f.view.click('Show filters'); await f.change('mapping-provider', '4'); await f.apply(); await f.view.click('Refresh'); assert.equal(f.field('mapping-provider').value, '4'); assert.equal(f.table().totalElements, 0);
});

test('failed or late refresh responses cannot replace a newer complete mapping catalogue', async t => {
  let release;
  const f = await fixture(t, { read: n => n === 1 ? new Promise(resolve => { release = resolve; }) : rows });
  const refresh = f.view.nodes().find(node => node.type === 'button' && node.props.children === 'Loading…').props.onClick;
  refresh(); await f.view.flush(); release([{ ...rows[0], id: 999 }]); await f.view.flush(); assert.equal(f.table().totalElements, 41); assert.equal(f.table().rows[0].id, 1);
  const g = await fixture(t, { read: n => { if (n > 1) throw new Error('Catalogue unavailable'); return rows; } });
  await g.view.click('Refresh'); assert.equal(g.table().rows.length, 0); assert.match(g.view.text(), /Catalogue unavailable/); assert.equal(g.table().emptyLabel, 'Mappings could not be loaded');
});
