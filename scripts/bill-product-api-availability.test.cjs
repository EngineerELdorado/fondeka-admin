const test = require('node:test');
const assert = require('node:assert/strict');
const React = require('react');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { compileComponent, mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64')}`);
const componentPath = path.join(root, 'components/bills/BillProductApiAvailability.js');
const key = 'business_api.bill_products.snel_goma.enabled';
const rwKey = 'business_api.bill_products.canal_plus_rwanda.enabled';
const product = { id: 8, name: 'SNEL', code: 'SNEL_GOMA', displayName: 'SNEL Goma', type: 'ELECTRICITY', active: true, available: true, giftCard: false };
const auth = (role = 'ADMIN', sub = 'admin-1') => ({ tokens: { accessToken: { payload: { sub, 'cognito:groups': [role] } } } });
const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : React.isValidElement(value) ? [value, ...nodes(value.props.children)] : [];
const failure = (status, message = 'Request rejected') => Object.assign(new Error(message), { status });
async function fixture(t, options = {}) {
  const state = { auth: auth(options.role), flags: [{ key, enabled: false }, { key: rwKey, enabled: true }, { key: 'business_api.bill_products.socodee.enabled', enabled: true }], calls: [], catalogWrites: [], ...options.state };
  const api = {
    countries: { options: async () => [] },
    billProducts: {
      list: async () => ({ content: [product, { ...product, id: 9, code: 'CANAL_PLUS_RWANDA', type: 'TELEVISION' }] }),
      update: async (id, body) => state.catalogWrites.push({ id, body })
    },
    featureFlags: {
      list: async () => { state.calls.push({ method: 'LIST' }); return options.list ? options.list(state) : structuredClone(state.flags); },
      get: async requested => { state.calls.push({ method: 'GET', key: requested }); if (options.get) return options.get(state, requested); return structuredClone(state.flags.find(flag => flag.key === requested) || { key: requested, enabled: false }); },
      update: async (requested, body) => { state.calls.push({ method: 'PUT', key: requested, body }); if (options.write) return options.write(state, requested, body); state.flags = state.flags.map(flag => flag.key === requested ? { ...flag, enabled: body.enabled } : flag); return { key: requested, enabled: body.enabled }; }
    }
  };
  const compiled = await compileComponent(componentPath), tv = await load('lib/manual-tv.js');
  let module;
  const view = await mountComponent(path.join(root, 'app/(dashboard)/dashboard/bills/products/page.js'), { props: {}, modules: hooks => {
    const modules = {
      '@/contexts/AuthContext': { useAuth: () => ({ session: state.auth, enableRegulatorMode: false }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en' }) },
      '@/lib/api': { api }, '@/components/RegulatorPresentation': { PresentationSelect: 'select', NonRegulatorContent: 'div', PresentationLink: 'a' },
      '@/lib/regulator-presentation': { regulatorVisibleFields: rows => rows, isRegulatorRestrictedRecord: () => false },
      '@/components/CountrySelect': { CountrySelect: 'select' }, '@/components/DataTable': { DataTable: 'data-table' }, '@/components/TableCell': { __esModule: true, default: 'span' }, '@/lib/manual-tv': tv,
      './BillProductApiAvailability.module.css': { __esModule: true, default: {} }
    };
    module = compiled(hooks, modules);
    return { ...modules, '@/components/bills/BillProductApiAvailability': module };
  } });
  t.after(() => view.unmount()); await view.flush();
  const table = () => view.nodes().find(node => node.type === 'data-table').props;
  const cell = (row = product) => module.default(table().columns.find(column => column.key === 'apiAvailability').render(row).props);
  const control = (row = product) => nodes(cell(row)).find(node => node.props.role === 'switch')?.props;
  const toggle = async (enabled, row = product) => { control(row).onChange({ target: { checked: enabled } }); await view.flush(); };
  const action = async label => { nodes(table().columns.find(column => column.key === 'actions').render(product)).find(node => node.type === 'button' && node.props.children === label).props.onClick(); await view.flush(); };
  return { state, view, table, cell, control, toggle, action, module };
}

test('one list read supplies every visible product, preserving returned defaults without creating flags', async t => {
  const f = await fixture(t);
  assert.deepEqual(f.state.calls, [{ method: 'LIST' }]); assert.equal(f.control().checked, false);
  assert.equal(f.control({ ...product, code: 'SOCODEE' }).checked, true);
  assert.equal(f.control({ ...product, code: 'DSTV', type: 'TELEVISION' }), undefined);
  assert.equal(f.module.billProductApiKey('SNEL_GOMA'), key);
  for (const code of ['', '../snel', '123', ' SNEL', null]) assert.equal(f.module.billProductApiKey(code), null);
});

test('a toggle updates only the selected product API flag and reflects the saved response', async t => {
  const f = await fixture(t); await f.toggle(true);
  assert.deepEqual(f.state.calls, [{ method: 'LIST' }, { method: 'PUT', key, body: { enabled: true } }]);
  assert.equal(f.control().checked, true); assert.equal(f.control({ ...product, code: 'CANAL_PLUS_RWANDA', type: 'TELEVISION' }).checked, true);
  assert.deepEqual(f.state.catalogWrites, []); assert.equal(product.active, true);
});

test('only ADMIN and SUPER_ADMIN may toggle; unsupported categories and gift cards have no control', async t => {
  for (const role of ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT', 'CUSTOMER']) {
    const f = await fixture(t, { role }); assert.equal(Boolean(f.control()), ['ADMIN', 'SUPER_ADMIN'].includes(role));
  }
  const f = await fixture(t);
  for (const row of [{ ...product, giftCard: true }, { ...product, type: 'INTERNET' }, { ...product, code: null }]) assert.equal(f.control(row), undefined);
  assert.ok(f.control({ ...product, active: false }));
});

test('pending or malformed reads never fabricate a disabled or enabled value', async t => {
  let release;
  const f = await fixture(t, { list: () => new Promise(resolve => { release = resolve; }) });
  assert.equal(f.control(), undefined); release([{ key, enabled: false }]); await f.view.flush(); assert.equal(f.control().checked, false);
  for (const flags of [null, [{ key, enabled: 'false' }], [{ key, enabled: false }, { key, enabled: true }]]) {
    const bad = await fixture(t, { list: () => flags }); assert.equal(bad.control(), undefined);
    assert.ok(bad.table().rows.length > 0);
  }
});

test('in-flight writes block duplicate events and retain the confirmed switch position', async t => {
  let release;
  const f = await fixture(t, { write: () => new Promise(resolve => { release = resolve; }) });
  const old = f.control(); old.onChange({ target: { checked: true } }); old.onChange({ target: { checked: true } }); await f.view.flush();
  assert.equal(f.state.calls.filter(call => call.method === 'PUT').length, 1); assert.equal(f.control().checked, false); assert.equal(f.control().disabled, true);
  release({ key, enabled: true }); await f.view.flush(); assert.equal(f.control().checked, true);
});

test('definite failures retain the previous value and permission denial disables further changes', async t => {
  for (const status of [400, 403]) {
    const f = await fixture(t, { write: () => { throw failure(status); } }); await f.toggle(true);
    assert.equal(f.control().checked, false); assert.equal(f.control().disabled, status === 403);
    assert.equal(f.state.calls.filter(call => call.method === 'GET').length, 0);
  }
});

test('timeouts and malformed success responses recover through one GET without repeating the PUT', async t => {
  for (const status of [undefined, 503, 'malformed']) {
    const f = await fixture(t, { write: (state, requested, body) => { state.flags = [{ key: requested, enabled: body.enabled }]; if (status === 'malformed') return {}; throw failure(status); } });
    await f.toggle(true); assert.equal(f.control().checked, true);
    assert.deepEqual(f.state.calls.map(call => call.method), ['LIST', 'PUT', 'GET']);
  }
});

test('unresolved recovery blocks a second change until the individual setting is reloaded', async t => {
  let broken = true;
  const f = await fixture(t, { write: () => { throw failure(503); }, get: () => { if (broken) throw failure(503); return { key, enabled: true }; } });
  const stale = f.control(); await f.toggle(true); assert.equal(f.control(), undefined);
  stale.onChange({ target: { checked: true } }); await f.view.flush(); assert.equal(f.state.calls.filter(call => call.method === 'PUT').length, 1);
  broken = false; nodes(f.cell()).find(node => node.type === 'button').props.onClick(); await f.view.flush(); assert.equal(f.control().checked, true);
});

test('opening product details refreshes just that product and unsaved code changes disable the edit control', async t => {
  const f = await fixture(t); await f.action('Edit');
  assert.deepEqual(f.state.calls.map(call => call.method), ['LIST', 'GET']);
  let panel = f.view.nodes().find(node => node.type === f.module.default && node.props.detailed);
  assert.equal(panel.props.product.code, 'SNEL_GOMA'); assert.equal(panel.props.disabled, false);
  f.view.nodes().find(node => node.props.id === 'code').props.onChange({ target: { value: 'SNEL_BUKAVU' } }); await f.view.flush();
  panel = f.view.nodes().find(node => node.type === f.module.default && node.props.detailed); assert.equal(panel.props.disabled, true);
  await f.view.click('Save'); assert.equal(f.state.catalogWrites[0].body.code, 'SNEL_BUKAVU');
  assert.ok(!Object.keys(f.state.catalogWrites[0].body).some(key => /api/i.test(key)));
});

test('account changes and unmounts discard late flag responses', async t => {
  let release, count = 0;
  const f = await fixture(t, { list: () => ++count === 1 ? new Promise(resolve => { release = resolve; }) : [{ key, enabled: false }] });
  f.state.auth = auth('ADMIN', 'another-admin'); await f.view.flush(); release([{ key, enabled: true }]); await f.view.flush(); assert.equal(f.control().checked, false);
  let finish;
  const late = await fixture(t, { write: () => new Promise(resolve => { finish = resolve; }) });
  await late.toggle(true); late.view.unmount(); finish({ key, enabled: true }); await late.view.flush();
  assert.equal(late.state.calls.filter(call => call.method === 'GET').length, 0);
});

test('product API transport preserves authentication and no-store behavior without logging out on role denial', async t => {
  const previous = global.fetch, beforeWindow = global.window, calls = [], events = [];
  t.after(() => { global.fetch = previous; global.window = beforeWindow; });
  const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token');
  global.window = { dispatchEvent: event => events.push(event) };
  global.fetch = async (url, init) => { calls.push({ url, init }); return Response.json({ key, enabled: true }); };
  await api.featureFlags.update(key, { enabled: true });
  assert.deepEqual(JSON.parse(calls[0].init.body), { enabled: true }); assert.match(calls[0].url, /feature-flags\/business_api.bill_products.snel_goma.enabled$/);
  assert.equal(calls[0].init.cache, 'no-store'); assert.equal(calls[0].init.headers.Authorization, 'Bearer synthetic-admin-token');
  global.fetch = async () => Response.json({ message: 'Denied' }, { status: 403 });
  await assert.rejects(() => api.featureFlags.get(key), error => error.status === 403); await assert.rejects(() => api.featureFlags.update(key, { enabled: false }), error => error.status === 403);
  assert.deepEqual(events, []);
});
