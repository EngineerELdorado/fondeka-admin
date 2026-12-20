const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { mountComponent } = require('./helpers/date-filter-modules.cjs');

async function dashboard(t) {
  const queries = [], originalInterval = global.setInterval, originalClear = global.clearInterval;
  global.setInterval = () => 1; global.clearInterval = () => {};
  const empty = { list: async () => [], options: async () => [] };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/page.js'), { modules: {
    '@/lib/api': { api: { getDashboard: async query => { queries.push(new URLSearchParams(query)); return {}; }, transactions: { fundedStuckReport: async () => ({}) }, paymentMethods: empty, paymentProviders: empty, billProducts: empty, billProviders: empty, countries: empty } },
    '@/contexts/LocaleContext': { useLocale: () => ({ t: key => key }) }, '@/contexts/AuthContext': { useAuth: () => ({ enableRegulatorMode: false }) },
    'next/navigation': { useRouter: () => ({ push() {} }) }, '@/components/CountrySelect': { CountrySelect: 'country' }, '@/components/TableActions': { default: 'actions' },
    '@/components/ResponsiveTable': { default: 'table' }, '@/components/CatalogSelect': { CatalogSelect: 'catalog' }, '@/components/RegulatorOverview': { RegulatorOverview: 'regulator' },
    '@/components/RevenueReportExport': { default: 'export' }, '@/lib/payment-method-labels': { paymentMethodAdminLabel: row => row.name },
    '@/components/SupportInboxShortcut': { __esModule: true, default: 'support-inbox-shortcut' },
    recharts: Object.fromEntries(['ResponsiveContainer', 'LineChart', 'Line', 'BarChart', 'Bar', 'CartesianGrid', 'XAxis', 'YAxis', 'Tooltip', 'Legend'].map(name => [name, name]))
  } });
  let disposed = false;
  const dispose = () => { if (disposed) return; disposed = true; view.unmount(); global.setInterval = originalInterval; global.clearInterval = originalClear; };
  t.after(dispose);
  await view.flush();
  const field = id => view.nodes().find(node => node.props.id === id)?.props;
  const open = async () => { if (!field('startDate')) await view.click('common.showFilters'); };
  const set = async (id, value) => { await open(); field(id).onChange({ target: { value } }); await view.flush(); };
  const apply = () => view.click('dashboard.applyFilters');
  return { view, queries, field, open, set, apply, dispose };
}
function clock(t, zone, instant) {
  const previousZone = process.env.TZ, previousNow = Date.now, state = { now: Date.parse(instant) };
  process.env.TZ = zone; Date.now = () => state.now;
  t.after(() => { Date.now = previousNow; if (previousZone == null) delete process.env.TZ; else process.env.TZ = previousZone; });
  return state;
}
const sentDates = fixture => ['startDate', 'endDate'].map(key => new Date(Number(fixture.queries.at(-1).get(key))).toISOString());

test('month summary and request share local midnight and the complete final second across timezones', async t => {
  const previousZone = process.env.TZ, previousNow = Date.now;
  t.after(() => { Date.now = previousNow; if (previousZone == null) delete process.env.TZ; else process.env.TZ = previousZone; });
  for (const [zone, now, expected] of [
    ['Europe/Luxembourg', '2026-11-15T12:00:00Z', ['2026-10-31T23:00:00.000Z', '2026-11-30T22:59:59.999Z']],
    ['Europe/Luxembourg', '2026-07-15T12:00:00Z', ['2026-06-30T22:00:00.000Z', '2026-07-31T21:59:59.999Z']],
    ['America/New_York', '2026-11-15T12:00:00Z', ['2026-11-01T04:00:00.000Z', '2026-12-01T04:59:59.999Z']],
    ['Pacific/Honolulu', '2026-11-15T12:00:00Z', ['2026-11-01T10:00:00.000Z', '2026-12-01T09:59:59.999Z']]
  ]) {
    process.env.TZ = zone; Date.now = () => Date.parse(now);
    const f = await dashboard(t); await f.open();
    assert.match(f.field('startDate').value, /-01T00:00:00$/); assert.match(f.field('endDate').value, /T23:59:59$/);
    assert.deepEqual(sentDates(f), expected, zone);
    assert.match(f.view.text(), /00:00:00 → .*23:59:59/); assert.doesNotMatch(f.view.text(), /dashboard.localTime/);
    f.dispose();
  }
});

test('quick presets and reset explicitly retain midnight and end-of-day, including leap months', async t => {
  clock(t, 'Europe/Luxembourg', '2028-02-10T12:00:00Z'); const f = await dashboard(t);
  for (const [preset, start, end] of [
    ['today', '2028-02-10T00:00:00', '2028-02-10T23:59:59'],
    ['last7Days', '2028-02-04T00:00:00', '2028-02-10T23:59:59'],
    ['thisMonth', '2028-02-01T00:00:00', '2028-02-29T23:59:59'],
    ['thisYear', '2028-01-01T00:00:00', '2028-02-10T23:59:59']
  ]) {
    await f.open(); await f.view.click(`dashboard.${preset}`);
    assert.equal(f.field('startDate').value, start); assert.equal(f.field('endDate').value, end); await f.apply();
    const bounds = sentDates(f); assert.equal(new Date(bounds[0]).getHours(), 0); assert.equal(new Date(bounds[1]).getHours(), 23); assert.equal(new Date(bounds[1]).getMilliseconds(), 999);
  }
});

test('legacy date-only values display the end boundary, while explicit times remain visible and unchanged', async t => {
  clock(t, 'Europe/Luxembourg', '2026-11-15T12:00:00Z'); const f = await dashboard(t);
  await f.set('startDate', '2026-11-01'); await f.set('endDate', '2026-11-30'); await f.apply();
  assert.match(f.view.text(), /Nov 1, 2026, 00:00:00 → Nov 30, 2026, 23:59:59/);
  await f.set('endDate', '2026-11-30T14:30:15'); await f.apply();
  assert.match(f.view.text(), /Nov 30, 2026, 14:30:15/); assert.doesNotMatch(f.view.text(), /dashboard.viewingThisMonth/);
  assert.equal(sentDates(f)[1], '2026-11-30T13:30:15.999Z');
  await f.set('endDate', '2026-11-30T14:30:15.123'); await f.apply();
  assert.match(f.view.text(), /14:30:15\.123/); assert.equal(sentDates(f)[1], '2026-11-30T13:30:15.123Z');
});

test('reset recalculates the current month instead of reusing the module-load month', async t => {
  const time = clock(t, 'Europe/Luxembourg', '2026-11-30T12:00:00Z'), f = await dashboard(t);
  time.now = Date.parse('2026-12-01T12:00:00Z'); await f.open(); await f.view.click('dashboard.reset');
  assert.equal(f.field('startDate').value, '2026-12-01T00:00:00'); assert.equal(f.field('endDate').value, '2026-12-31T23:59:59');
  assert.deepEqual(sentDates(f), ['2026-11-30T23:00:00.000Z', '2026-12-31T22:59:59.999Z']);
});
