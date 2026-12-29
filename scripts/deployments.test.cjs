const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const React = require('react');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64'));
const helpers = load('lib/deployments.js'), dictionaries = load('lib/deployment-copy.js');
const first = '11111111-1111-4111-8111-111111111111', next = '22222222-2222-4222-8222-222222222222';
const profile = { id: 7, role: 'SUPER_ADMIN', reportAccess: { restricted: false, billProductIds: [], permissions: [], version: null } };
const session = role => ({ tokens: { accessToken: { payload: { 'cognito:groups': [role] } } } });
const failure = status => Object.assign(new Error(`Backend ${status}`), { status });
const release = (id = first, status = 'BUILDING', patch = {}) => ({ id, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), status, progressPercent: status === 'FAILED' ? 100 : 20, terminal: ['SUCCEEDED', 'FAILED', 'ROLLED_BACK', 'SUPERSEDED', 'CANCELLED'].includes(status), actor: 'admin:7', reason: 'Reviewed release', revision: 'a'.repeat(40), kind: 'ADMIN', ...patch });
const status = enabled => ({ enabled, target: 'digitalocean', branch: 'main', active: { id: 'baseline', revision: 'b'.repeat(40), image: 'registry/image@sha256:' + 'c'.repeat(64), candidateSlot: 'green' }, pendingCount: 1, automaticDeploymentConfigured: false, workerActivation: 'blocked', schemaReleaseOwner: 'heroku' });
const event = seq => ({ seq: String(seq), createdAt: new Date().toISOString(), status: 'WAITING_HEROKU', code: 'WAITING_FOR_MATCHING_HEROKU_REVISION' });
async function modules(hooks, options = {}) {
  const [h, dictionary, workflow] = await Promise.all([helpers, dictionaries, compileComponent(path.join(root, 'components/deployments/useDeployments.js'))]);
  const locale = options.locale || 'en';
  const all = { '@/lib/deployments': h, '@/lib/api': { api: options.api || {} }, '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: options.profile || profile, session: options.session || session('SUPER_ADMIN') }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale, t: (key, vars) => (dictionary.deploymentCopy[locale][key.replace('deployments.', '')] || key).replace(/\{\{(\w+)\}\}/g, (_, field) => String(vars?.[field] ?? '')) }) }, './deployments.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) } };
  return { ...all, './useDeployments': workflow(hooks, all) };
}
async function component(t, options = {}) {
  const resolved = await modules(React, options);
  const view = await mountComponent(path.join(root, 'components/deployments/DeploymentsPage.js'), { exportName: options.exportName || 'default', props: options.props || {}, modules: resolved });
  t.after(() => view.unmount()); await view.flush(); return view;
}
async function workspace(t, options = {}) {
  const previous = { window: global.window, document: global.document, sessionStorage: global.sessionStorage, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout, crypto: Object.getOwnPropertyDescriptor(global, 'crypto') };
  const timers = new Map(), listeners = new Map(), storage = options.storage || new Map(), calls = { status: 0, history: [], get: [], events: [], trigger: [], uuids: 0 };
  let timerId = 0, view, disposed = false;
  global.window = { location: { search: options.search || '' } };
  global.document = { hidden: false, addEventListener: (key, fn) => listeners.set(key, fn), removeEventListener: key => listeners.delete(key) };
  global.setTimeout = (fn, delay) => { timers.set(++timerId, { fn, delay }); return timerId; }; global.clearTimeout = id => timers.delete(id);
  global.sessionStorage = { getItem: key => storage.get(key) || null, setItem: (key, value) => { if (options.storageFailure) throw new Error('Storage unavailable'); storage.set(key, value); } };
  Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID: () => { calls.uuids++; return next; } } });
  const dispose = () => { if (disposed) return; disposed = true; view?.unmount(); for (const key of ['window', 'document', 'sessionStorage', 'setTimeout', 'clearTimeout']) global[key] = previous[key]; if (previous.crypto) Object.defineProperty(global, 'crypto', previous.crypto); else delete global.crypto; };
  t.after(dispose);
  const h = await helpers;
  if (options.saved) storage.set(h.deploymentStorageKey('7'), JSON.stringify(options.saved));
  const records = new Map([[first, release()]]);
  const api = { deployments: {
    status: async () => { calls.status++; return options.status ? options.status(calls.status) : status(options.enabled ?? true); },
    list: async query => { calls.history.push(query); return options.list ? options.list(query) : { items: [...records.values()], ...query, hasMore: false }; },
    get: async id => { calls.get.push(id); if (options.get) return options.get(id, records, calls.get.length); if (!records.has(id)) throw failure(404); return records.get(id); },
    events: async (id, after) => { calls.events.push({ id, after }); return options.events ? options.events(id, after) : { items: after === '0' ? [event(41), event(900)] : [] }; },
    trigger: async (id, reason) => { calls.trigger.push({ id, reason, stored: storage.get(h.deploymentStorageKey('7')) }); if (options.trigger) return options.trigger(id, reason, records); const row = release(id, 'REQUESTED', { reason }); records.set(id, row); return row; }
  } };
  // Compile the workflow with the mounted component's hooks, as it runs in React.
  const factory = await compileComponent(path.join(root, 'components/deployments/useDeployments.js'));
  const resolved = await modules(React, { api, locale: options.locale });
  view = await mountComponent(path.join(root, 'components/deployments/DeploymentsPage.js'), { exportName: 'DeploymentsWorkspace', props: { actor: '7' }, modules: hooks => ({ ...resolved, './useDeployments': factory(hooks, resolved) }) });
  const flush = async () => { for (let i = 0; i < 3; i++) await view.flush(); }; await flush();
  const work = () => view.nodes().find(node => node.type?.name === 'DeploymentDetails')?.props.work;
  const write = async reason => { view.nodes().find(node => node.type === 'textarea').props.onChange({ target: { value: reason } }); await flush(); };
  const submit = async () => { view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); await flush(); };
  return { view, work, write, submit, flush, calls, timers, listeners, storage, records, dispose };
}

test('deployment access requires both current registered SUPER_ADMIN and JWT authority, with no restricted profile', async t => {
  const h = await helpers;
  for (const role of ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT', 'STAFF']) {
    assert.equal(h.deploymentAccess({ ...profile, role }, session('SUPER_ADMIN')), role === 'SUPER_ADMIN');
    const view = await component(t, { profile: { ...profile, role } }); assert.equal(view.nodes().some(node => node.type?.name === 'DeploymentsWorkspace'), role === 'SUPER_ADMIN');
  }
  assert.equal(h.deploymentAccess(profile, session('ADMIN')), false); assert.equal(h.deploymentAccess({ ...profile, reportAccess: { restricted: true } }, session('SUPER_ADMIN')), false); assert.equal(h.deploymentAccess({ ...profile, id: null }, session('SUPER_ADMIN')), false);
  assert.equal(h.deploymentAccess(profile, { tokens: { ...session('ADMIN').tokens, idToken: { payload: { 'cognito:groups': ['SUPER_ADMIN'] } } } }), false);
});
test('disabled automation reads status only, offers no branch controls and cannot trigger', async t => {
  const f = await workspace(t, { enabled: false }); assert.equal(f.calls.status, 1); assert.equal(f.calls.history.length, 0); assert.equal(f.calls.get.length, 0); assert.match(f.view.text(), /Deployment automation is not enabled/);
  await f.write('Prepare release'); await f.submit(); assert.equal(f.calls.trigger.length, 0); assert.equal(f.view.nodes().some(node => node.type === 'select'), false);
});
test('entry reads history and progress, drains event pages using the last sequence with gaps, and performs no mutation', async t => {
  const f = await workspace(t); assert.deepEqual(f.calls.history[0], { limit: 20, offset: 0 }); assert.deepEqual(f.calls.events, [{ id: first, after: '0' }, { id: first, after: '900' }]); assert.deepEqual(f.work().events.map(row => row.seq), ['41', '900']); assert.equal(f.calls.trigger.length, 0);
});
test('trigger saves exact intent before POST, ignores duplicate clicks and does not call queued a successful deployment', async t => {
  let finish; const f = await workspace(t, { trigger: (id, reason, records) => new Promise(resolve => { finish = () => { const row = release(id, 'REQUESTED', { reason }); records.set(id, row); resolve(row); }; }) });
  await f.write('  Reviewed main release  '); await f.submit(); await f.submit(); assert.equal(f.calls.trigger.length, 1);
  const sent = f.calls.trigger[0], stored = JSON.parse(sent.stored); assert.deepEqual(stored.intent, { id: next, reason: 'Reviewed main release' }); assert.equal(f.calls.uuids, 1); assert.equal(f.view.nodes().find(node => node.type === 'textarea').props.readOnly, true);
  finish(); await f.flush(); assert.match(f.view.text(), /Deployment queued. This does not mean it is deployed/); assert.equal(f.work().view.status, 'REQUESTED'); assert.equal(f.work().saved.intent, null);
});
test('a lost accepted response checks the same UUID and recovers without a second POST', async t => {
  const f = await workspace(t, { trigger: (id, reason, records) => { records.set(id, release(id, 'DISPATCH_UNCERTAIN', { reason })); throw failure(503); } });
  await f.write('Reviewed release'); await f.submit(); assert.equal(f.calls.trigger.length, 1); assert.equal(f.calls.get.at(-1), next); assert.equal(f.work().saved.intent, null); assert.equal(f.work().view.status, 'DISPATCH_UNCERTAIN'); assert.match(f.view.text(), /saved deployment was found/);
});
test('an uncertain request survives reload, checks GET first, and explicitly retries the exact UUID/reason', async t => {
  const storage = new Map(); const a = await workspace(t, { storage, trigger: () => { throw failure(503); } }); await a.write('Retain this exact reason'); await a.submit(); assert.equal(a.calls.get.at(-1), next); a.dispose();
  const b = await workspace(t, { storage }); assert.equal(b.calls.trigger.length, 0); assert.equal(b.calls.get[0], next); assert.equal(b.calls.uuids, 0); await b.view.click('Retry the same request'); await b.flush(); assert.deepEqual(b.calls.trigger.map(({ id, reason }) => ({ id, reason })), [{ id: next, reason: 'Retain this exact reason' }]); assert.equal(b.calls.uuids, 0);
});
test('a recorded request discovered on retry is followed rather than POSTed again', async t => {
  let missing = true; const f = await workspace(t, { saved: { actor: '7', selectedId: next, intent: { id: next, reason: 'Saved reason' } }, get: id => { if (missing) throw failure(404); return release(id, 'REQUESTED', { reason: 'Saved reason' }); } });
  missing = false; await f.view.click('Retry the same request'); await f.flush(); assert.equal(f.calls.trigger.length, 0); assert.equal(f.work().saved.intent, null);
});
test('conflicting reuse cannot adopt another actor or generate/repost a replacement intent', async t => {
  const f = await workspace(t, { saved: { actor: '7', selectedId: next, intent: { id: next, reason: 'Saved reason' } }, get: id => release(id, 'REQUESTED', { reason: 'Saved reason', actor: 'admin:99' }) });
  assert.equal(f.view.button('Retry the same request').disabled, true); await f.view.click('Retry the same request'); await f.flush(); assert.equal(f.calls.trigger.length, 0); assert.equal(f.calls.uuids, 0); assert.ok(f.view.nodes().some(node => node.type?.name === 'Failure' && node.props.problem?.code === 'conflict')); assert.ok(JSON.parse([...f.storage.values()][0]).intent);
});
test('long event histories are paginated to empty and terminal outcomes stop only after the remaining events are read', async t => {
  const f = await workspace(t, { get: id => release(id, 'SUCCEEDED'), events: (_id, after) => ({ items: after === '0' ? Array.from({ length: 100 }, (_, index) => event(index * 2 + 1)) : after === '199' ? [event(1000)] : [] }) });
  assert.deepEqual(f.calls.events.map(call => call.after), ['0', '199', '1000']); assert.equal(f.work().events.length, 101); assert.equal(f.work().polling, false); assert.equal(f.calls.trigger.length, 0);
});
test('history pagination follows hasMore without using a page as a global count', async t => {
  const f = await workspace(t, { list: query => ({ ...query, items: query.offset ? [release(next, 'FAILED')] : [release()], hasMore: query.offset === 0 }) });
  await f.view.click('Next'); await f.flush(); assert.equal(f.calls.history.at(-1).offset, 20); assert.equal(f.view.button('Next').disabled, true); assert.equal(f.work().view.id, first); assert.match(f.view.text(), /not the complete release history/);
});
test('storage failure blocks new requests and malformed saved state cannot be overwritten by browsing history', async t => {
  const a = await workspace(t, { storageFailure: true }); await a.write('Release'); await a.submit(); assert.equal(a.calls.trigger.length, 0); a.dispose();
  const h = await helpers, storage = new Map([[h.deploymentStorageKey('7'), '{broken']]); const b = await workspace(t, { storage }); assert.equal(storage.get(h.deploymentStorageKey('7')), '{broken'); await b.write('Another reason'); await b.submit(); assert.equal(b.calls.trigger.length, 0); assert.equal(storage.get(h.deploymentStorageKey('7')), '{broken');
});
test('403 clears private deployment data and stops all monitoring and writes', async t => {
  let denied = false; const f = await workspace(t, { get: id => { if (denied) throw failure(403); return release(id); } }); assert.ok(f.work().view); denied = true; await f.view.click('Refresh'); await f.flush(); assert.equal(f.work(), undefined); assert.match(f.view.text(), /Monitoring has stopped/); assert.equal(f.timers.size, 0); assert.equal(f.calls.trigger.length, 0);
});
test('polling uses 5 seconds, slows while hidden or unavailable, and stops after terminal events are drained', async t => {
  let unavailable = false, done = false; const f = await workspace(t, { get: id => { if (unavailable) throw failure(503); return release(id, done ? 'FAILED' : 'BUILDING'); } });
  assert.ok([...f.timers.values()].some(timer => timer.delay === 5000)); global.document.hidden = true; f.listeners.get('visibilitychange')(); await f.flush(); assert.ok([...f.timers.values()].some(timer => timer.delay === 15000));
  unavailable = true; await [...f.timers.values()][0].fn(); await f.flush(); assert.ok([...f.timers.values()].some(timer => timer.delay === 30000));
  unavailable = false; done = true; await [...f.timers.values()][0].fn(); await f.flush(); assert.equal(f.work().view.status, 'FAILED'); assert.equal(f.work().polling, false);
});
test('an unavailable first visit resumes history and selected release monitoring after the control plane recovers', async t => {
  const f = await workspace(t, { status: call => { if (call === 1) throw failure(503); return status(true); } });
  assert.equal(f.calls.history.length, 0); assert.ok([...f.timers.values()].some(timer => timer.delay === 30000));
  await [...f.timers.values()][0].fn(); await f.flush(); assert.equal(f.calls.history.length, 1); assert.equal(f.work().view.id, first); assert.equal(f.calls.trigger.length, 0);
});
test('100% failed and rolled-back releases keep failure coloring; optional evidence can be absent', async t => {
  const h = await helpers; assert.equal(h.deploymentTone('FAILED'), 'danger'); assert.equal(h.deploymentTone('ROLLED_BACK'), 'danger'); assert.equal(h.deploymentTone('SUCCEEDED'), 'success');
  const view = await component(t, { exportName: 'DeploymentDetails', props: { work: { view: release(first, 'FAILED', { buildJobs: null, capacity: null, image: null, workflowUrl: null }), events: [], reading: false, polling: false } } });
  assert.ok(view.nodes().some(node => node.props['data-tone'] === 'danger')); assert.match(view.text(), /100%/); assert.equal(view.nodes().some(node => node.type === 'button'), false);
});
test('validators reject wrong resources, unordered events and unsafe workflow links without inventing fields', async () => {
  const h = await helpers; assert.throws(() => h.checkedDeployment(release(), next)); assert.throws(() => h.checkedDeploymentStatus({ ...status(true), branch: 'other' })); assert.throws(() => h.checkedDeploymentEvents({ items: [event(90), event(41)] })); assert.deepEqual(h.checkedDeploymentEvents({ items: [event(41), event(900)] }).cursor, '900');
  assert.equal(h.deploymentWorkflowUrl('javascript:alert(1)'), null); assert.equal(h.deploymentWorkflowUrl('https://github.com.evil.test/a/b/actions/runs/1'), null); assert.ok(h.deploymentWorkflowUrl('https://github.com/a/b/actions/runs/123')); assert.throws(() => h.deploymentReason(' '.repeat(5)));
});
test('API uses admin auth, no-store, exact sequence cursors and idempotent reason-only POST with HTTP 202', async t => {
  const previous = global.fetch; t.after(() => { global.fetch = previous; }); const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token'); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); return new Response(url.includes('/events') ? '{"items":[{"seq":9223372036854775807}]}' : JSON.stringify(release(next)), { status: init.method === 'POST' ? 202 : 200, headers: { 'content-type': 'application/json' } }); };
  await api.deployments.status(); await api.deployments.list({ limit: 20, offset: 0 }); const result = await api.deployments.events(first, '900'); await api.deployments.trigger(next, 'Reviewed main release');
  assert.equal(result.items[0].seq, '9223372036854775807'); assert.ok(calls.every(call => call.init.cache === 'no-store' && call.init.headers.Authorization === 'Bearer synthetic-admin-token')); assert.ok(calls[2].url.endsWith('/events?after=900')); assert.equal(calls[3].init.headers['Idempotency-Key'], next); assert.deepEqual(JSON.parse(calls[3].init.body), { reason: 'Reviewed main release' });
  global.fetch = async () => new Response('{}', { status: 200 }); await assert.rejects(api.deployments.trigger(next, 'Reviewed main release'), problem => problem.code === 'unconfirmed');
});
test('English and French copy cover all deployment outcomes, with no cancel/rollback/environment controls', async () => {
  const h = await helpers, copy = (await dictionaries).deploymentCopy; assert.deepEqual(Object.keys(copy.en).sort(), Object.keys(copy.fr).sort()); for (const state of h.deploymentStatuses) assert.ok(copy.fr[`status_${state}`]);
});
test('Deployments navigation uses both the stored role and session authority, including demoted SUPER_ADMIN tokens', async t => {
  const reports = await load('lib/admin-report-access.js');
  for (const [stored, token, visible] of [['SUPER_ADMIN', 'SUPER_ADMIN', true], ['ADMIN', 'SUPER_ADMIN', false], ['SUPER_ADMIN', 'ADMIN', false], ['ASSISTANT', 'ASSISTANT', false]]) {
    const view = await mountComponent(path.join(root, 'app/(dashboard)/dashboard/layout.js'), { props: { children: null }, modules: {
      '@/components/SupportAlerts': { SupportAlertsProvider: 'support-provider', SupportBadge: 'support-badge', SupportBell: 'support-bell' },
      '@/lib/support.mjs': await import('../lib/support.mjs'),
      'next/link': { __esModule: true, default: 'a' }, 'next/navigation': { useRouter: () => ({}), usePathname: () => '/dashboard' },
      '@/contexts/AuthContext': { PreservedAdminPresentation: 'div', useAuth: () => ({ isAuthenticated: true, initialized: true, loading: false, refreshSession: async () => {}, session: session(token), adminProfile: { ...profile, role: stored, enableRegulatorMode: false }, enableRegulatorMode: false }) },
      '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'en', t: key => key }) }, '@/contexts/DashboardNavigationContext': { DashboardNavigationContext: { Provider: 'provider' } }, '@/components/RegulatorPresentation': { RegulatorRouteBoundary: 'div' }, '@/lib/regulator-presentation': { isRegulatorRestrictedRoute: () => false }, '@/lib/admin-report-access': reports, '@/lib/business-api-sandbox': { canReadSandboxHistory: () => false }, './navigation.module.css': { __esModule: true, default: {} }
    } }); t.after(() => view.unmount()); await view.flush();
    view.nodes().find(node => node.props['aria-controls'] === 'system-submenu').props.onClick();
    await view.flush();
    const hasDeployments = () => view.nodes().some(node => node.type === 'a' && node.props.href === '/dashboard/deployments');
    assert.equal(hasDeployments(), visible);
    view.nodes().find(node => node.props.type === 'search').props.onChange({ target: { value: 'deployments' } });
    await view.flush();
    assert.equal(hasDeployments(), visible);
  }
});
