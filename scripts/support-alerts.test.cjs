const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent } = require('./helpers/component-harness.cjs');
require('fake-indexeddb/auto');

const subscriptionId = '05a30803-fe24-44da-a5d6-c08db504e901';
const conversationId = 'b2100ab1-d6fe-4c72-9471-ab57605454e7';
const data = { event: 'SUPPORT_CUSTOMER_MESSAGE', subscriptionId, conversationId, messageId: '105' };
const subscription = { id: subscriptionId, expiresAt: new Date(Date.now() + 86400000).toISOString() };
const session = role => ({ tokens: { accessToken: { payload: { 'cognito:groups': [role] } } } });
const profile = role => ({ id: 2, role, reportAccess: { restricted: false } });

test('support requires both a valid unrestricted profile and access-token authority', async () => {
  const { supportPermissions, supportPath } = await import('../lib/support.mjs');
  for (const role of ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT', 'STAFF']) {
    const rights = supportPermissions(session(role), profile(role));
    assert.equal(rights.canRead && rights.canReply, true);
    assert.equal(rights.canManage, ['ADMIN', 'SUPER_ADMIN'].includes(role));
    assert.equal(supportPermissions(session(role), { ...profile(role), reportAccess: { restricted: true } }).canRead, false);
  }
  assert.equal(supportPermissions(session('ADMIN'), profile('STAFF')).canManage, false);
  assert.equal(supportPermissions(session('ASSISTANT'), profile('SUPER_ADMIN')).canManage, false);
  assert.equal(supportPermissions(session('ADMIN'), null).canRead, false);
  assert.equal(supportPermissions({ tokens: { idToken: session('ADMIN').tokens.accessToken } }, profile('ADMIN')).canRead, false);
  assert.equal(supportPermissions(session('CUSTOMER'), profile('ADMIN')).canRead, false);
  assert.equal(supportPath(conversationId), '/dashboard/support?conversationId=' + conversationId);
  for (const id of ['https://example.test', '../', conversationId + '&redirect=other']) assert.equal(supportPath(id), '/dashboard/support');
});

test('support transport uses bearer credentials, installation IDs and an exclusive notification cursor', async t => {
  const source = readFileSync(path.join(__dirname, '../lib/api.js'), 'utf8');
  const { api } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const original = global.fetch, calls = [];
  t.after(() => { global.fetch = original; });
  global.fetch = async (url, init) => { calls.push({ url, init }); return new Response(null, { status: 204 }); };
  api.setAuthToken('test');
  await api.support.notifications({ size: 2, before: 104 });
  await api.support.registerBrowser('synthetic-installation');
  await api.support.unregisterBrowser(subscriptionId);
  assert.match(calls[0].url, /\/support\/notifications\?size=2&before=104$/);
  assert.match(calls[1].url, /\/support\/web-push$/);
  assert.equal(calls[1].init.method, 'PUT');
  assert.deepEqual(JSON.parse(calls[1].init.body), { installationId: 'synthetic-installation' });
  assert.ok(calls[2].url.endsWith('/support/web-push/' + subscriptionId));
  assert.equal(calls[2].init.method, 'DELETE');
  assert.ok(calls.every(call => call.init.cache === 'no-store' && call.init.headers.Authorization === 'Bearer test'));
});

test('the notification list discards stale pages, skips hidden tabs, preserves totals on errors and stops on denial', async t => {
  const { watchSupportFeed } = await import('../lib/support-feed.mjs');
  const before = { window: global.window, document: global.document };
  global.window = new EventTarget(); global.document = new EventTarget();
  global.document.hidden = true;
  const calls = [], pages = [];
  let denied = 0, failed = 0;
  const watcher = watchSupportFeed({
    fetchPage: (query, signal) => new Promise((resolve, reject) => calls.push({ query, signal, resolve, reject })),
    publish: page => pages.push(page), denied: () => denied++, failed: () => failed++, onFocus() {}
  });
  t.after(() => { watcher.stop(); Object.assign(global, before); });
  assert.equal(calls.length, 0);
  global.document.hidden = false; global.window.dispatchEvent(new Event('focus'));
  const latest = watcher.refresh();
  assert.ok(calls[0].signal.aborted);
  const page = { content: [{ messageId: 105 }], unreadMessages: 2, unreadConversations: 1, hasMore: true, nextBefore: 105 };
  calls[1].resolve(page); await latest;
  calls[0].resolve({ unreadMessages: 0 }); await Promise.resolve();
  assert.deepEqual(pages, [page]);
  const next = watcher.more();
  assert.equal(calls[2].query.before, 105);
  calls[2].resolve({ ...page, content: [{ messageId: 104 }], hasMore: false }); await next;
  assert.equal(pages.at(-1).content.length, 2);
  const first = watcher.refresh(); assert.deepEqual(calls[3].query, { size: 30 });
  calls[3].resolve({ ...page, content: [{ messageId: 106 }] }); await first;
  assert.deepEqual(pages.at(-1).content, [{ messageId: 106 }]);
  const retry = watcher.refresh(); calls[4].reject(new Error('offline')); await retry;
  assert.equal(failed, 1); assert.equal(pages.at(-1).unreadMessages, 2);
  const last = watcher.refresh(); calls[5].reject({ status: 403 }); await last;
  global.window.dispatchEvent(new Event('focus')); await watcher.refresh();
  assert.equal(denied, 1); assert.equal(calls.length, 6);
});

test('only one tab or worker displays each valid message, with localized text and no customer fields', async () => {
  const store = await import('../lib/support-push-store.mjs');
  assert.equal(await store.beginRegistration(2, 'fr', false), null);
  const current = await store.beginRegistration(2, 'fr', true);
  await store.confirmRegistration(current.epoch, subscription);
  const displayed = [];
  const registration = { showNotification: async (title, options) => displayed.push({ title, options }) };
  const display = values => store.displaySupportPush(registration, { ...data, ...values });
  await display({ event: 'OTHER' }); await display({ conversationId: '//elsewhere' });
  await display({ subscriptionId: conversationId }); await display({ messageId: '-1' });
  assert.equal(displayed.length, 0);
  await Promise.all([display({ body: 'customer content' }), display(), display()]);
  assert.equal(displayed.length, 1); assert.deepEqual(displayed[0].options.data, data);
  assert.match(displayed[0].options.body, /Nouveau/);
  assert.equal(store.matchesPush({ ...subscription, expiresAt: '2020-01-01' }, data), false);
  const closed = [];
  const items = [104, 105, 106].map(id => ({ data: { ...data, messageId: String(id) }, close: () => closed.push(id) }));
  store.reconcileNotifications(items, { content: [{ messageId: 105 }], hasMore: true, nextBefore: 105 });
  assert.deepEqual(closed, [106]);
  await store.clearRegistration(2, true);
});

test('logout invalidates late callbacks and opt-in remains specific to the signed-in owner', async () => {
  const store = await import('../lib/support-push-store.mjs');
  const { stopSupportPush } = await import('../lib/support-push.mjs');
  const current = await store.beginRegistration(3, 'en', true);
  await store.confirmRegistration(current.epoch, subscription);
  const removals = [];
  await stopSupportPush({ unregisterBrowser: async id => { removals.push(id); throw new Error('offline'); } });
  assert.deepEqual(removals, [subscriptionId]); assert.equal(await store.currentBrowser(), undefined);
  assert.equal(await store.beginRegistration(4, 'en', false), null);
  const next = await store.beginRegistration(3, 'en', false);
  assert.notEqual(current.epoch, next.epoch);
  assert.equal(await store.confirmRegistration(current.epoch, subscription), null);
  assert.equal((await store.currentBrowser()).id, undefined);
  await store.clearRegistration(3, true);
  assert.equal(await store.beginRegistration(3, 'en', false), null);
});

test('an unrestricted staff sign-in lands directly on support without mounting overview queries', async t => {
  const redirects = [];
  const adminProfile = { ...profile('STAFF'), enableRegulatorMode: false };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/layout.js'), {
    props: { children: 'restricted overview' }, modules: {
      'next/link': { __esModule: true, default: 'a' }, 'next/navigation': { usePathname: () => '/dashboard', useRouter: () => ({ replace: path => redirects.push(path) }) },
      '@/contexts/AuthContext': { useAuth: () => ({ initialized: true, isAuthenticated: true, session: session('STAFF'), adminProfile, enableRegulatorMode: false, refreshSession() {} }), PreservedAdminPresentation: 'div' },
      '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'en', t: key => key }) },
      '@/contexts/DashboardNavigationContext': { DashboardNavigationContext: { Provider: 'nav-context' } },
      '@/components/RegulatorPresentation': { RegulatorRouteBoundary: 'div' }, '@/lib/regulator-presentation': { isRegulatorRestrictedRoute: () => false },
      '@/lib/business-api-sandbox': {}, '@/lib/admin-report-access': { reportAccessReady: () => true },
      '@/components/SupportAlerts': { SupportAlertsProvider: 'support-provider', SupportBadge: 'badge', SupportBell: 'bell' },
      '@/lib/support.mjs': await import('../lib/support.mjs'), './navigation.module.css': { __esModule: true, default: {} }
    }
  });
  t.after(() => view.unmount());
  assert.doesNotMatch(view.text(), /restricted overview/);
  assert.deepEqual(redirects, ['/dashboard/support']);
  assert.ok(view.nodes().some(n => n.type === 'a' && n.props.href === '/dashboard/support'));
});

test('the compiled worker receives FCM data with no open clients and validates clicks against the active subscription', async t => {
  const { buildSync } = require('esbuild');
  const vm = require('node:vm');
  const store = await import('../lib/support-push-store.mjs');
  const current = await store.beginRegistration(5, 'en', true);
  await store.confirmRegistration(current.epoch, subscription);
  t.after(() => store.clearRegistration(5, true));
  const { outputFiles } = buildSync({
    entryPoints: [path.join(__dirname, 'firebase-messaging-sw.js')], platform: 'browser', bundle: true, write: false,
    define: Object.fromEntries(['API_KEY', 'APP_ID', 'MESSAGING_SENDER_ID', 'PROJECT_ID', 'VAPID_KEY']
      .map(key => ['process.env.NEXT_PUBLIC_FIREBASE_' + key, '"synthetic"']))
  });
  const listeners = {}, displayed = [], destinations = [];
  class ServiceWorkerRegistration {
    async showNotification(title, options) { displayed.push({ title, ...options }); }
  }
  class PushSubscription { getKey() {} }
  const scope = {
    ...require('fake-indexeddb'), URL, TextEncoder, TextDecoder, setTimeout, clearTimeout, console, crypto,
    ServiceWorkerRegistration, PushSubscription, PushManager: class {}, Notification: class {},
    location: { origin: 'https://admin.example.test' }, navigator: { userAgent: 'test' },
    registration: new ServiceWorkerRegistration(),
    addEventListener(type, handler) { (listeners[type] ??= []).push(handler); },
    clients: { matchAll: async () => [], openWindow: url => destinations.push(url) }
  };
  scope.self = scope;
  vm.runInNewContext(outputFiles[0].text, scope);
  let pending;
  const waitUntil = promise => { pending = promise; };
  listeners.push[0]({ data: { json: () => ({ data }) }, waitUntil });
  await pending;
  assert.equal(displayed.length, 1);
  assert.equal(displayed[0].body, 'New support message');
  let closed = 0;
  async function click(payload) {
    listeners.notificationclick[0]({ notification: { data: payload, close() { closed++; } }, stopImmediatePropagation() {}, waitUntil });
    await pending;
  }
  await click({ ...data, conversationId: 'https://other.example.test/' });
  await click({ ...data, url: 'https://other.example.test/' });
  await store.clearRegistration(5, true);
  await click(data);
  assert.equal(closed, 3);
  assert.deepEqual(destinations, [scope.location.origin + '/dashboard/support?conversationId=' + conversationId]);
});

test('browser opt-in waits for server confirmation, rotates IDs, survives tab closure and unregisters on opt-out', async t => {
  const { compileComponent } = require('./helpers/component-harness.cjs');
  const store = await import('../lib/support-push-store.mjs');
  const original = Object.getOwnPropertyDescriptors(global);
  const calls = [], statuses = [], shown = [];
  const worker = { showNotification: async (_, options) => shown.push(options), getNotifications: async () => [] };
  const notification = { permission: 'default', requestPermission: async () => (notification.permission = 'granted') };
  const serviceWorker = { register: async () => worker, ready: Promise.resolve(worker), getRegistration: async () => worker };
  const globals = { window: { isSecureContext: true, Notification: notification, PushManager: class {}, indexedDB }, Notification: notification, navigator: { serviceWorker } };
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(global, key, { configurable: true, value });
  let registered, message, controller, confirm, refreshed = 0;
  t.after(async () => {
    controller?.dispose();
    for (const key of Object.keys(globals)) {
      if (original[key]) Object.defineProperty(global, key, original[key]);
      else delete global[key];
    }
    await store.clearRegistration(9, true);
  });
  const sdk = {
    getMessaging: () => ({}), isSupported: async () => true,
    onRegistered(_, fn) { registered = fn; return () => { registered = null; }; },
    onMessage(_, fn) { message = fn; return () => { message = null; }; },
    register: async (_, options) => {
      assert.equal(options.serviceWorkerRegistration, worker);
      assert.equal(options.vapidKey, 'public-key');
      registered('synthetic-installation');
    },
    unregister: async () => calls.push('unregister')
  };
  const { startSupportPush } = (await compileComponent(path.join(__dirname, '../lib/support-push.mjs')))({}, {
    './support-push-store.mjs': store, './support-firebase.mjs': { configured: true, vapidKey: 'public-key' },
    '@firebase/app': { initializeApp: () => ({}) }, '@firebase/messaging': sdk
  });
  const api = {
    registerBrowser: fid => new Promise(resolve => { calls.push('put:' + fid); confirm = resolve; }),
    unregisterBrowser: async id => calls.push('delete:' + id)
  };
  const start = () => startSupportPush({ api, owner: 9, locale: 'en', refresh: () => refreshed++, setStatus: status => statuses.push(status), deny: assert.fail });
  async function until(predicate) {
    for (let i = 0; i < 100 && !predicate(); i++) await new Promise(resolve => setImmediate(resolve));
    assert.ok(predicate());
  }
  controller = start();
  await until(() => statuses.at(-1) === 'off');
  assert.deepEqual(calls, []);
  await controller.enable();
  await until(() => calls.length === 1);
  assert.equal(statuses.at(-1), 'pending');
  confirm(subscription); await until(() => statuses.at(-1) === 'enabled');
  await message({ data }); await message({ data });
  assert.equal(shown.length, 1); assert.ok(refreshed);
  registered('new-installation');
  await until(() => calls.length === 2);
  confirm({ ...subscription, id: conversationId });
  await until(() => calls.length === 3);
  assert.equal(calls[2], 'delete:' + subscriptionId);
  const late = registered;
  controller.dispose();
  assert.equal((await store.currentBrowser()).id, conversationId);
  controller = start();
  await until(() => calls.length === 4);
  confirm({ ...subscription, id: conversationId });
  await until(() => statuses.at(-1) === 'enabled');
  await controller.disable();
  assert.equal(await store.currentBrowser(), undefined);
  assert.deepEqual(calls.slice(-2), ['delete:' + conversationId, 'unregister']);
  assert.equal(registered, null); assert.equal(message, null);
  late('old-session');
  assert.equal(await store.beginRegistration(9, 'en', false), null);
  assert.equal(calls.length, 6);
});
