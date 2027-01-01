const { dashboardAuth } = require('./helpers/component-harness.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const helpers = import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, 'lib/profitability-reports.js'), 'utf8')).toString('base64')}`);
const id = '9265b38b-922e-4711-a084-d89b5ba67405';

async function panel(t, options = {}) {
  const h = await helpers, saved = new Map(), timers = new Map(), listeners = new Map(), views = [];
  const original = Object.fromEntries(['Date', 'sessionStorage', 'document', 'setTimeout', 'clearTimeout'].map(key => [key, Object.getOwnPropertyDescriptor(global, key)]));
  const clock = { now: Date.parse(options.now || '2026-11-22T13:00:00Z') }; let timerId = 0;
  const RealDate = Date;
  global.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock.now])); } static now() { return clock.now; } };
  const storage = { get length() { return saved.size; }, key: i => [...saved.keys()][i], getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, String(value)), removeItem: key => saved.delete(key) };
  global.sessionStorage = storage;
  global.document = { hidden: false, addEventListener: (key, fn) => listeners.set(key, fn), removeEventListener: key => listeners.delete(key) };
  global.setTimeout = (fn, delay) => { const key = ++timerId; timers.set(key, { fn, delay, at: clock.now + delay }); return key; };
  global.clearTimeout = key => timers.delete(key);
  t.after(() => { views.forEach(view => view.unmount()); for (const [key, descriptor] of Object.entries(original)) { if (descriptor) Object.defineProperty(global, key, descriptor); else delete global[key]; } });
  const state = { profile: { id: 1, role: 'ADMIN' }, posts: [], gets: [] };
  let request;
  const resource = (status = 'QUEUED', extra = {}) => ({ id, reportType: 'COMPANY_PROFITABILITY', status, fromDate: `${request.month}-01`, toDate: new Date(Date.UTC(Number(request.month.slice(0, 4)), Number(request.month.slice(5, 7)), 0)).toISOString().slice(0, 10),
    currency: 'USD', format: request.format, comparisonMode: request.comparisonMode, monthToDate: false, partialExpenseMonths: false, language: request.language, timeZone: request.timeZone, includeDetails: request.includeDetails,
    expiresAt: new Date(clock.now + 86400000).toISOString(), downloadUrl: null, downloadUrlExpiresAt: null, ...extra });
  const api = { profitabilityReports: {
    create: async (body, key, config) => { request = body; state.posts.push({ body, key, config }); return options.create ? options.create(resource, state.posts.length) : resource(); },
    analysis: async () => { state.analysisReads = (state.analysisReads || 0) + 1; return options.analysis ? options.analysis() : null; },
    get: async (jobId, config) => { state.gets.push({ jobId, config }); return options.get ? options.get(resource, state.gets.length) : resource('PROCESSING'); }
  } };
  const mount = async () => {
    const view = await mountComponent(path.join(root, 'components/ProfitabilityReportPage.js'), { props: {}, modules: {
      '@/contexts/AuthContext': { useAuth: () => dashboardAuth(state.profile) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'en' }) },
      'next/link': { __esModule: true, default: 'a' }, recharts: Object.fromEntries(['Bar','BarChart','CartesianGrid','Legend','ReferenceLine','ResponsiveContainer','Tooltip','XAxis','YAxis'].map(key => [key, key])), '@/components/ExportProgress': { __esModule: true, default: 'export-progress', ReportExportProgress: 'report-export-progress' }, '@/lib/api': { api }, '@/lib/profitability-reports': h, '@/components/MonthPicker': { __esModule: true, default: 'month-picker' }, './ProfitabilityReport.module.css': { __esModule: true, default: {} }
    } }); views.push(view); await view.flush(); return view;
  };
  const view = await mount();
  return { view, mount, state, h, storage, resource, clock,
    async tick() {
      const [key, timer] = [...timers].sort((a,b) => a[1].at - b[1].at)[0] || [];
      if (!timer || timer.at - clock.now > 15000) return false;
      timers.delete(key); clock.now = timer.at; await timer.fn(); await view.flush(); return true;
    },
    async visible(value) { document.hidden = !value; listeners.get('visibilitychange')(); await view.flush(); }
  };
}
const send = async view => { await view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); await view.flush(); };
const monthPicker = view => view.nodes().find(node => node.type === 'month-picker').props;
const changeZone = async (view, value) => { view.nodes().find(node => node.type === 'input' && node.props.list === 'profitability-zones').props.onChange({ target: { value } }); await view.flush(); };

test('new reports select the current month and submit without the removed conversion options', async t => {
  const p = await panel(t, { now: '2026-12-01T13:00:00Z' });
  assert.equal(monthPicker(p.view).value, '2026-12');
  assert.doesNotMatch(p.view.text(), /Include original expense amounts|Historical conversion rates|Add a historical rate/);
  assert.equal(p.view.nodes().some(node => node.type === 'input' && node.props.type === 'checkbox'), false);
  await send(p.view);
  assert.equal(p.state.posts[0].body.month, '2026-12');
  assert.equal(p.state.posts[0].body.includeDetails, false);
  assert.deepEqual(p.state.posts[0].body.expenseFxRates, []);
});

test('the default month follows the reporting timezone at year rollover while explicit month choices stay selected', async t => {
  const p = await panel(t, { now: '2026-12-31T23:30:00Z' });
  assert.equal(monthPicker(p.view).value, '2026-12');
  await changeZone(p.view, 'Africa/Lubumbashi');
  assert.equal(monthPicker(p.view).value, '2027-01');
  await changeZone(p.view, 'Invalid/Timezone');
  assert.equal(monthPicker(p.view).value, '2027-01');
  monthPicker(p.view).onChange('2026-03'); await p.view.flush();
  await changeZone(p.view, 'UTC');
  assert.equal(monthPicker(p.view).value, '2026-03');
});

test('New report selects the current month in the retained reporting timezone', async t => {
  const p = await panel(t, { create: resource => resource('FAILED') });
  await changeZone(p.view, 'Africa/Lubumbashi'); await send(p.view);
  const firstKey = p.state.posts[0].key;
  p.clock.now = Date.parse('2026-12-31T23:30:00Z');
  await p.view.click('New report');
  assert.equal(monthPicker(p.view).value, '2027-01');
  await send(p.view);
  assert.equal(p.state.posts[1].body.month, '2027-01');
  assert.equal(p.state.posts[1].body.timeZone, 'Africa/Lubumbashi');
  assert.notEqual(p.state.posts[1].key, firstKey);
});

test('lost export acceptance survives reload with the same body/key, and a known job recovers using GET only', async t => {
  const p = await panel(t, { create: async (resource, attempt) => { if (attempt === 1) throw new Error('Lost response'); return resource(); } });
  await send(p.view); assert.match(p.view.text(), /Lost response/);
  p.clock.now = Date.parse('2026-12-01T13:00:00Z');
  p.view.unmount(); const restored = await p.mount(); await restored.click('Retry this submission');
  assert.equal(p.state.posts.length, 2); assert.equal(p.state.posts[0].key, p.state.posts[1].key); assert.deepEqual(p.state.posts[0].body, p.state.posts[1].body);
  restored.unmount(); const accepted = await p.mount(); await accepted.click('Check progress');
  assert.equal(p.state.posts.length, 2); assert.equal(p.state.gets.length, 1);
  const recovery = JSON.parse(p.storage.getItem(p.h.reportStorageKey(1))); assert.equal(recovery.jobId, id); assert.equal(recovery.downloadUrl, undefined);
});

test('automatic expense checks pause while hidden and stop at twelve; a manual read does not restart polling', async t => {
  const p = await panel(t); await send(p.view);
  await p.visible(false); assert.equal(await p.tick(), false); assert.equal(p.state.gets.length, 0);
  await p.visible(true);
  for (let i = 0; i < 12; i++) assert.equal(await p.tick(), true);
  assert.equal(p.state.gets.length, 12); assert.equal(await p.tick(), false); assert.match(p.view.text(), /Automatic checks paused/);
  await p.view.click('Check progress'); assert.equal(p.state.gets.length, 13); assert.equal(await p.tick(), false);
  assert.equal(p.state.posts.length, 1);
});

test('status errors pause checks, retain the last job and never repeat creation', async t => {
  const p = await panel(t, { get: async () => { throw new Error('Progress unavailable'); } });
  await send(p.view); await p.tick();
  assert.match(p.view.text(), /Progress unavailable/); assert.equal(p.view.nodes().find(node => node.type === 'report-export-progress').props.job.status, 'QUEUED'); assert.equal(await p.tick(), false);
  assert.equal(p.state.posts.length, 1); assert.equal(p.state.gets.length, 1);
});

test('switching accounts aborts in-flight reads and ignores late private download links', async t => {
  let finish;
  const p = await panel(t, { get: resource => new Promise(resolve => { finish = () => resolve(resource('COMPLETED', { downloadUrl: 'https://files.example/private.pdf', downloadUrlExpiresAt: new Date(Date.now() + 300000).toISOString() })); }) });
  await send(p.view);
  const read = p.view.button('Check progress').onClick(); await p.view.flush();
  p.state.profile = { id: 2, role: 'ADMIN' }; await p.view.flush();
  assert.equal(p.state.gets[0].config.signal.aborted, true); assert.equal(p.storage.getItem(p.h.reportStorageKey(1)), null);
  finish(); await read; await p.view.flush();
  assert.equal(p.view.nodes().some(node => node.type === 'a' && String(node.props.href).startsWith('https://files.example')), false); assert.doesNotMatch(p.view.text(), /Report ready/);
});


test('uncertain 5xx retains frozen criteria and key, without allowing a new intent', async t => {
  const p = await panel(t, { create: () => { throw Object.assign(new Error('Unavailable'), { status: 503 }); } });
  await send(p.view); assert.match(p.view.text(), /Unavailable/);
  assert.equal(p.view.nodes().some(node => node.type === 'button' && node.props.children === 'New report'), false);
  await p.view.click('Retry this submission'); assert.equal(p.state.posts.length, 2);
  assert.deepEqual(p.state.posts[0].body, p.state.posts[1].body); assert.equal(p.state.posts[0].key, p.state.posts[1].key);
});

test('customers cannot submit a report and stale account recovery is removed', async t => {
  const p = await panel(t); await send(p.view); p.state.profile = { id: 2, role: 'CUSTOMER' }; await p.view.flush();
  assert.match(p.view.text(), /Admin access is required/); assert.equal(p.storage.getItem(p.h.reportStorageKey(1)), null);
  assert.equal(p.view.nodes().some(node => node.type === 'form'), false);
});

function snapshot(basisVersion) {
  const section = { totals: { netRevenue: '100.00', knownExpenses: '20.00', actualExpenses: '20.00', operatingResult: '80.00', marginPercent: '80.00', plannedExpenses: '30.00', budgetVariance: '10.00' }, months: [], services: [], expenses: [], missingFxRates: [], missingMonths: [] };
  const period = { fromDate: '2026-11-01', toDate: '2026-11-30', language: 'en', timeZone: 'UTC', comparisonMode: 'PREVIOUS_PERIOD' };
  return { documentId: id, currency: 'USD', capturedAt: new Date().toISOString(), basisVersion, period,
    current: section, previous: section, comparison: {}, insights: [] };
}

for (const basis of ['COMPANY_PROFITABILITY_V1', 'COMPANY_PROFITABILITY_V2', 'COMPANY_PROFITABILITY_V3']) {
  test(`completed ${basis} reports display the analysis without persisting it or the signed link`, async t => {
    const p = await panel(t, { get: resource => resource('COMPLETED', { downloadUrl: 'https://files.example/private.pdf', downloadUrlExpiresAt: new Date(Date.now() + 300000).toISOString() }),
      analysis: () => snapshot(basis) });
    await send(p.view); await p.tick(); assert.equal(p.state.analysisReads, 1);
    assert.equal(p.view.nodes().find(node => node.props.role === 'alert')?.props.children, undefined);
    assert.equal(p.view.nodes().find(node => node.type === p.view.modules.ProfitabilityAnalysis)?.props.analysis.basisVersion, basis);
    assert.equal(p.view.nodes().filter(node => node.type === 'a' && node.props.href === 'https://files.example/private.pdf').length, 1);
    const saved = p.storage.getItem(p.h.reportStorageKey(1)); assert.doesNotMatch(saved, /private.pdf|operatingResult|downloadUrl/);
    assert.equal(await p.tick(), false);
  });
}

test('unsupported analysis versions, mismatched reports and incomplete data remain distinct errors', async () => {
  const { checkedAnalysis } = await helpers;
  const data = snapshot('COMPANY_PROFITABILITY_V3');
  const job = { id, ...data.period };
  assert.throws(() => checkedAnalysis({ ...data, basisVersion: 'COMPANY_PROFITABILITY_V99' }, job), /analysis version/);
  assert.throws(() => checkedAnalysis({ ...data, documentId: '9619772f-cc17-49bb-b00a-a477d3b52106' }, job), /does not match/);
  assert.throws(() => checkedAnalysis({ ...data, period: { ...data.period, toDate: '2026-11-29' } }, job), /does not match/);
  assert.throws(() => checkedAnalysis({ ...data, comparison: null }, job), /Incomplete/);
  assert.throws(() => checkedAnalysis({ ...data, current: { ...data.current, totals: { netRevenue: 'invalid' } } }, job), /Invalid financial amount/);
});
