const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const filename = path.join(__dirname, '../components/ExportProgress.js');
const css = { __esModule: true, default: new Proxy({}, { get: (_value, key) => String(key) }) };

async function fixture(t, extra = {}) {
  const before = { now: Date.now, document: global.document, setInterval: global.setInterval, clearInterval: global.clearInterval };
  const clock = { now: Date.parse('2026-12-03T10:00:00Z') }, timers = new Map(), listeners = new Map(); let sequence = 0;
  Date.now = () => clock.now;
  global.setInterval = fn => { timers.set(++sequence, fn); return sequence; };
  global.clearInterval = id => timers.delete(id);
  global.document = { hidden: false, addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name) };
  const state = { locale: 'en' };
  const props = { status: 'QUEUED', runKey: 'job-1', autoChecking: true, nextCheckDelayMs: 8000, readCount: 0, createdAt: new Date(clock.now).toISOString(), format: 'PDF', ...extra };
  const modules = { '@/contexts/LocaleContext': { useLocale: () => ({ locale: state.locale }) }, './ExportProgress.module.css': css };
  const view = await mountComponent(filename, { props, modules }); await view.flush();
  t.after(() => { view.unmount(); Date.now = before.now; global.setInterval = before.setInterval; global.clearInterval = before.clearInterval; if (before.document === undefined) delete global.document; else global.document = before.document; });
  return { view, props, timers, listeners, state, clock, async tick(milliseconds) { clock.now += milliseconds; [...timers.values()].forEach(fn => fn()); await view.flush(); } };
}

test('queued exports show real stages, elapsed time and the next check without inventing a percentage', async t => {
  const f = await fixture(t, { rowCount: 0 });
  assert.match(f.view.text(), /Export queued/); assert.match(f.view.text(), /Waiting for the export worker/); assert.match(f.view.text(), /0 rows processed/); assert.match(f.view.text(), /Elapsed\s+0:00/); assert.match(f.view.text(), /Next check in 8s/);
  await f.tick(3000); assert.match(f.view.text(), /Elapsed\s+0:03/); assert.match(f.view.text(), /Next check in 5s/);
  const bar = f.view.nodes().find(node => node.props.role === 'progressbar'); assert.ok(bar); assert.equal(bar.props['aria-valuenow'], undefined); assert.doesNotMatch(f.view.text(), /\d+%/);
  assert.equal(f.view.nodes().find(node => node.props['aria-current'] === 'step').props.children.at(-1), 'Queued');
});

test('status polling keeps the generation stage visible and the elapsed clock running', async t => {
  const f = await fixture(t, { status: 'PROCESSING' }); await f.tick(4000);
  f.props.checking = true; f.props.readCount = 1; await f.view.flush();
  assert.match(f.view.text(), /Generating your file/); assert.match(f.view.text(), /Checking for updates/); assert.match(f.view.text(), /Elapsed\s+0:04/); assert.doesNotMatch(f.view.text(), /Next check in/);
  await f.tick(2000); f.props.checking = false; await f.view.flush();
  assert.match(f.view.text(), /Elapsed\s+0:06/); assert.match(f.view.text(), /Next check in 8s/);
  assert.equal(f.view.nodes().find(node => node.props['aria-current'] === 'step').props.children.at(-1), 'Generating');
});

test('a paused/error state retains the last backend state and explains that manual checking is available', async t => {
  const f = await fixture(t, { status: 'RUNNING', paused: true, autoChecking: false, rowCount: 25 });
  assert.match(f.view.text(), /Last status: Generating your file/); assert.match(f.view.text(), /Automatic checks paused/); assert.match(f.view.text(), /25 rows processed/); assert.doesNotMatch(f.view.text(), /Next check in/);
  assert.equal(f.view.nodes().find(node => node.props.role === 'progressbar').props['aria-valuetext'], 'Automatic checks paused');
});

test('completed, failed and expired exports stop timers and leave existing result/error actions to their pages', async t => {
  const f = await fixture(t); assert.equal(f.timers.size, 1);
  for (const status of ['COMPLETED', 'READY', 'FAILED', 'EXPIRED']) { f.props.status = status; await f.view.flush(); assert.equal(f.view.nodes().length, 0); assert.equal(f.timers.size, 0); }
});

test('hidden dialogs and background tabs suspend the presentation timer and release it on exit', async t => {
  const f = await fixture(t); assert.equal(f.timers.size, 1);
  global.document.hidden = true; f.listeners.get('visibilitychange')(); await f.view.flush(); assert.equal(f.timers.size, 0);
  global.document.hidden = false; f.listeners.get('visibilitychange')(); await f.view.flush(); assert.equal(f.timers.size, 1);
  f.props.visible = false; await f.view.flush(); assert.equal(f.view.nodes().length, 0); assert.equal(f.timers.size, 0);
  f.view.unmount(); assert.equal(f.listeners.size, 0);
});

test('request-based downloads and document previews do not claim a queued background job', async t => {
  const f = await fixture(t, { status: 'REQUESTING', autoChecking: false });
  assert.match(f.view.text(), /Preparing your download/); assert.match(f.view.text(), /Please keep this window open/); assert.doesNotMatch(f.view.text(), /Queued|export worker/);
  f.props.destination = 'preview'; await f.view.flush(); assert.match(f.view.text(), /Preparing document preview/); assert.match(f.view.text(), /preview will open/); assert.doesNotMatch(f.view.text(), /file will download/);
});

test('unconfirmed submissions are not presented as accepted jobs, and French uses the same real states', async t => {
  const f = await fixture(t, { status: 'UNCONFIRMED', autoChecking: false, paused: true });
  assert.match(f.view.text(), /Submission awaiting confirmation/); assert.match(f.view.text(), /Retry the saved submission/);
  f.props.status = 'PROCESSING'; f.props.paused = false; f.state.locale = 'fr'; await f.view.flush(); assert.match(f.view.text(), /Génération du fichier/); assert.match(f.view.text(), /Durée écoulée/);
});

test('report progress follows existing automatic-check limits and never offers a fake resume or submits a job', async t => {
  const compile = await compileComponent(filename), module = compile(require('react'), { '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'en' }) }, './ExportProgress.module.css': css });
  const base = { intent: { key: 'intent-1', jobId: 'job-1' }, job: { status: 'PROCESSING', createdAt: '2026-12-03T10:00:00Z' }, reads: 12, autoPaused: true, format: 'CSV' };
  let child = module.ReportExportProgress(base); assert.equal(child.props.autoChecking, false); assert.equal(child.props.paused, true); assert.equal(child.props.format, 'CSV');
  child = module.ReportExportProgress({ ...base, operation: 'check' }); assert.equal(child.props.checking, true); assert.equal(child.props.paused, false); assert.equal(child.props.autoChecking, false);
  const unconfirmed = module.ReportExportProgress({ intent: { key: 'intent-1' }, operation: null, error: 'Lost submission response' });
  assert.equal(unconfirmed.props.status, 'UNCONFIRMED'); assert.equal(unconfirmed.props.paused, false);
  assert.equal(module.ReportExportProgress({ ...base, expired: true }).props.status, 'EXPIRED');
  assert.equal(module.elapsedExportTime(3661000), '1:01:01'); assert.equal(module.elapsedExportTime(-1000), '0:00');
});
