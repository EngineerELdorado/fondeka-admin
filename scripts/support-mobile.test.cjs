const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const React = require('react');
const { compileComponent, mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const source = path.join(root, 'components/SupportInbox.js');
const viewportSource = path.join(root, 'components/useSupportViewport.js');
const noop = () => {};

function viewportEnvironment(t, { visual = true } = {}) {
  const previous = global.window, listeners = new Map(), viewportListeners = new Map(), mediaListeners = new Map(), properties = new Map();
  const events = map => ({ addEventListener: (key, fn) => map.set(key, fn), removeEventListener: (key, fn) => { if (map.get(key) === fn) map.delete(key); } });
  const viewport = { height: 760, offsetTop: 0, ...events(viewportListeners) };
  const media = { matches: true, ...events(mediaListeners) };
  global.window = { innerHeight: 700, ...events(listeners), ...(visual ? { visualViewport: viewport } : {}), matchMedia: () => media };
  t.after(() => { global.window = previous; });
  const element = { current: { style: { setProperty: (key, value) => properties.set(key, value), removeProperty: key => properties.delete(key) } } };
  return { listeners, viewportListeners, mediaListeners, media, viewport, properties, element };
}
test('mobile support follows the visual viewport when the keyboard shrinks or pans it, and removes listeners on exit', async t => {
  const env = viewportEnvironment(t), cleanups = [];
  const compiled = await compileComponent(viewportSource), hooks = compiled({ ...React, useEffect: effect => cleanups.push(effect()) });
  hooks.useSupportViewport(env.element, true); assert.equal(env.properties.get('--support-viewport-height'), '760px');
  env.viewport.height = 420; env.viewport.offsetTop = 24; env.viewportListeners.get('resize')();
  assert.equal(env.properties.get('--support-viewport-height'), '420px'); assert.equal(env.properties.get('--support-viewport-top'), '24px');
  cleanups[0](); assert.equal(env.viewportListeners.size, 0); assert.equal(env.listeners.size, 0); assert.equal(env.properties.size, 0);
});
test('viewport sizing falls back to innerHeight and does not subscribe for a denied workspace', async t => {
  const env = viewportEnvironment(t, { visual: false }), cleanups = [], compiled = await compileComponent(viewportSource), hooks = compiled({ ...React, useEffect: effect => cleanups.push(effect()) });
  hooks.useSupportViewport(env.element, false); assert.equal(env.listeners.size, 0);
  hooks.useSupportViewport(env.element, true); assert.equal(env.properties.get('--support-viewport-height'), '700px'); cleanups[1]();
});
test('mobile workspace locks the background, follows keyboard panning and restores scroll and styles when leaving mobile', async t => {
  const env = viewportEnvironment(t), previous = global.document, cleanups = [], positions = [];
  const body = { position: 'relative', top: '', left: '', right: '', width: '', overflow: 'auto' }, html = { overflow: '', overscrollBehavior: '' };
  global.document = { body: { style: body }, documentElement: { style: html } }; t.after(() => { global.document = previous; });
  global.window.scrollY = 180; global.window.scrollTo = (...value) => positions.push(value);
  const compiled = await compileComponent(viewportSource), hooks = compiled({ ...React, useEffect: effect => cleanups.push(effect()) });
  hooks.useSupportViewport(env.element, true, global.document.body);
  assert.equal(body.position, 'fixed'); assert.equal(body.top, '-180px'); assert.equal(html.overflow, 'hidden');
  env.viewport.height = 320; env.viewport.offsetTop = 42; env.viewportListeners.get('resize')();
  assert.equal(env.properties.get('--support-viewport-height'), '320px'); assert.equal(env.properties.get('--support-viewport-top'), '42px'); assert.equal(env.properties.get('--support-safe-bottom'), '0px');
  env.media.matches = false; env.mediaListeners.get('change')();
  assert.equal(body.position, 'relative'); assert.equal(body.overflow, 'auto'); assert.equal(html.overflow, ''); assert.deepEqual(positions, [[0, 180]]);
  cleanups[0](); assert.equal(env.mediaListeners.size, 0);
  assert.equal(env.properties.size, 0); assert.equal(env.listeners.size, 0);
});
test('mobile composer growth leaves room for messages and preserves the reading position for older history', async t => {
  const env = viewportEnvironment(t), cleanups = [], compiled = await compileComponent(viewportSource), hooks = compiled({ ...React, useEffect: effect => cleanups.push(effect()) });
  const input = { current: { scrollHeight: 500, style: { removeProperty(key) { delete this[key]; } } } }, positions = [], scroll = { current: { scrollHeight: 1800, scrollTo: value => positions.push(value) } }, nearBottom = { current: true };
  hooks.useSupportComposer(input, 'Long draft', true, scroll, nearBottom); assert.equal(input.current.style.height, '120px'); assert.equal(positions.length, 1);
  nearBottom.current = false; env.viewport.height = 300; env.viewportListeners.get('resize')(); assert.equal(input.current.style.height, '72px'); assert.equal(positions.length, 1);
  global.window.matchMedia = () => ({ matches: false }); env.listeners.get('resize')(); assert.equal(input.current.style.height, undefined); cleanups[0]();
});

async function thread(t, options = {}) {
  const previous = { document: global.document, window: global.window, crypto: global.crypto };
  let view;
  global.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  global.window = { matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }), addEventListener() {}, removeEventListener() {}, innerHeight: 760 };
  Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID: () => 'synthetic-message-intent' } });
  let disposed = false;
  const dispose = () => { if (disposed) return; disposed = true; view?.unmount(); global.document = previous.document; global.window = previous.window; Object.defineProperty(global, 'crypto', { configurable: true, value: previous.crypto }); };
  t.after(dispose);
  const support = await import('../lib/support.mjs');
  const calls = { events: 0, sends: [], updates: [], reads: [], resolved: 0, refreshes: 0 }, drafts = options.drafts || new Map();
  const current = { id: 1, version: 3, customerName: 'Amina Kabasele', customerAccountId: 9, customerEmail: 'synthetic@example.test', countryCode: 'CD', subject: 'Finding my receipt', status: 'OPEN', assignedAdminId: null, lastMessageId: options.lastMessageId || 0 };
  const api = { support: {
    configuration: async () => ({ mediaEnabled: true, maxAttachmentBytes: 2000000 }), agents: async () => [{ id: 5, name: 'Support agent' }], get: async () => current,
    messages: async () => ({ content: options.messages ? options.messages() : [], hasMore: false }), read: async (_, id) => { calls.reads.push(id); return options.read?.(id); },
    events: async () => { calls.events++; return []; }, update: async (_id, body) => { calls.updates.push(body); if (options.update) return options.update(body); return { ...current, ...body }; },
    send: async (_id, body) => { calls.sends.push(body); if (options.send) return options.send(body, calls.sends.length); return { id: 1, body: body.body, visibility: body.internalNote ? 'INTERNAL' : 'CUSTOMER', authorType: 'ADMIN', authorName: 'Support agent', createdAt: new Date().toISOString(), attachments: [] }; }
  } };
  const viewportFactory = await compileComponent(viewportSource), factory = await compileComponent(source);
  const baseModules = { 'next/link': { __esModule: true, default: 'a' }, '@/lib/api': { api }, '@/contexts/AuthContext': {}, '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en' }) }, '@/contexts/DashboardNavigationContext': { DashboardMenuButton: 'menu-button' }, '@/components/ContentModal': { ContentModal: 'modal' }, './SupportAlerts': { SupportBell: 'support-bell' }, '@/lib/support.mjs': support, './SupportInbox.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) } };
  const copy = factory(React, { ...baseModules, './useSupportViewport': {} }).supportCopy[options.locale || 'en'];
  const props = { id: 1, drafts, canReply: options.canReply ?? true, canManage: options.canManage ?? true, staff: options.staff, text: copy, locale: options.locale || 'en', onChange: () => { calls.refreshes++; }, onBack: noop, onResolved: () => { calls.resolved++; } };
  view = await mountComponent(source, { exportName: 'SupportThread', props, modules: hooks => ({ ...baseModules, './useSupportViewport': viewportFactory(hooks, {}) }) });
  await view.flush();
  const button = name => view.nodes().find(node => node.type === 'button' && node.props['aria-label'] === name).props;
  const write = async body => { view.nodes().find(node => node.type === 'textarea').props.onChange({ target: { value: body } }); await view.flush(); };
  const send = async () => { view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); await view.flush(); };
  return { view, props, calls, drafts, copy, button, write, send, current, baseModules, dispose };
}
test('mobile details and history open only on demand and returning to the room preserves the draft', async t => {
  const f = await thread(t); await f.write('Draft reply'); assert.equal(f.calls.events, 0); assert.equal(f.calls.sends.length, 0);
  f.button('Conversation details').onClick(); await f.view.flush(); let modal = f.view.nodes().find(node => node.type === 'modal'); assert.equal(modal.props.title, 'Conversation details');
  await f.view.click('Activity history'); assert.equal(f.calls.events, 1); modal = f.view.nodes().find(node => node.type === 'modal'); assert.equal(modal.props.title, 'Activity history'); modal.props.onClose(); await f.view.flush();
  assert.equal(f.view.nodes().find(node => node.type === 'textarea').props.value, 'Draft reply'); assert.equal(f.drafts.get(1).body, 'Draft reply'); assert.equal(f.calls.sends.length, 0);
});
test('compact note/reply actions retain explicit accessible labels and send an internal note only when selected', async t => {
  const f = await thread(t); f.button('Internal note').onClick(); await f.view.flush(); await f.write('Private investigation note');
  assert.match(f.view.text(), /Private · admins only/); assert.equal(f.button('Add note').disabled, false); await f.send();
  assert.equal(f.calls.sends.length, 1); assert.equal(f.calls.sends[0].internalNote, true); assert.equal(f.calls.sends[0].body, 'Private investigation note');
});
test('a lost send keeps the same message intent and does not allow switching a frozen private note into a public reply', async t => {
  const f = await thread(t, { send: (body, count) => { if (count === 1) throw new Error('Lost response'); return { id: 2, body: body.body, visibility: 'INTERNAL', authorType: 'ADMIN', createdAt: new Date().toISOString(), attachments: [] }; } });
  f.button('Internal note').onClick(); await f.view.flush(); await f.write('Only for admins'); await f.send(); assert.equal(f.button('Reply to customer').disabled, true); assert.equal(f.button('Retry the same message').disabled, false);
  await f.send(); assert.deepEqual(f.calls.sends[1], f.calls.sends[0]); assert.equal(f.calls.sends[1].internalNote, true); assert.equal(f.drafts.get(1).retry, null);
});
test('read-only support keeps the conversation and details available without a composer', async t => {
  const f = await thread(t, { canReply: false, canManage: false }); assert.equal(f.view.nodes().some(node => node.type === 'form'), false); assert.match(f.view.text(), /read-only/); f.button('Conversation details').onClick(); await f.view.flush(); assert.ok(f.view.nodes().some(node => node.type === 'modal'));
});
test('French mobile controls retain their full labels for assistive technology', async t => {
  const f = await thread(t, { locale: 'fr' }); assert.equal(f.button('Retour à la messagerie').type, 'button'); assert.equal(f.button('Répondre au client')['aria-pressed'], true); f.button('Détails de la conversation').onClick(); await f.view.flush(); assert.equal(f.view.nodes().find(node => node.type === 'modal').props.closeLabel, 'Fermer');
});

test('resolution feedback counts only an acknowledged transition and keeps the existing version contract', async t => {
  const f = await thread(t); assert.equal(f.calls.resolved, 0); f.button('Resolve conversation').onClick(); await f.view.flush();
  assert.deepEqual(f.calls.updates, [{ version: 3, status: 'RESOLVED', assignedAdminId: null }]); assert.equal(f.calls.resolved, 1); assert.match(f.view.text(), /Conversation resolved. Nice work/);
  f.button('Reopen conversation').onClick(); await f.view.flush(); assert.equal(f.calls.resolved, 1); assert.equal(f.calls.updates[1].status, 'OPEN'); assert.doesNotMatch(f.view.text(), /Nice work/);
  f.dispose(); const failed = await thread(t, { update: () => { throw Object.assign(new Error('Conflict'), { status: 409 }); } }); failed.button('Resolve conversation').onClick(); await failed.view.flush(); assert.equal(failed.calls.resolved, 0); assert.doesNotMatch(failed.view.text(), /Nice work/);
});
test('sending retains a focusable composer and an uncertain result freezes its exact draft', async t => {
  let release; const f = await thread(t, { send: () => new Promise((_resolve, reject) => { release = reject; }) });
  await f.write('Keep my reply'); const textarea = () => f.view.nodes().find(node => node.type === 'textarea');
  const input = { focus() {} }; textarea().ref.current = input; global.document.activeElement = input;
  let prevented = false; f.button('Send reply').onPointerDown({ preventDefault() { prevented = true; } }); assert.equal(prevented, true);
  f.view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); await f.view.flush();
  assert.equal(textarea().props.readOnly, true); assert.notEqual(textarea().props.disabled, true);
  release(new Error('Uncertain delivery')); await f.view.flush(); assert.equal(textarea().props.readOnly, true); assert.equal(textarea().props.value, 'Keep my reply'); assert.equal(f.calls.sends.length, 1);
});
test('keyboard send respects composition and does not turn an ordinary Enter into a send', async t => {
  const f = await thread(t); await f.write('A considered reply'); const key = () => f.view.nodes().find(node => node.type === 'textarea').props.onKeyDown;
  key()({ key: 'Enter', preventDefault() {} }); await f.view.flush(); assert.equal(f.calls.sends.length, 0);
  key()({ key: 'Enter', ctrlKey: true, nativeEvent: { isComposing: true }, preventDefault() {} }); await f.view.flush(); assert.equal(f.calls.sends.length, 0);
  key()({ key: 'Enter', ctrlKey: true, preventDefault() {} }); await f.view.flush(); assert.equal(f.calls.sends.length, 1); assert.match(f.view.text(), /Reply sent/);
});
test('new incoming messages offer an explicit jump while older history stays in place', async t => {
  const original = global.setInterval, clear = global.clearInterval; let tick; global.setInterval = fn => { tick = fn; return 1; }; global.clearInterval = noop;
  t.after(() => { global.setInterval = original; global.clearInterval = clear; });
  const incoming = [{ id: 1, authorType: 'CUSTOMER', visibility: 'CUSTOMER', body: 'First', createdAt: new Date().toISOString() }];
  const f = await thread(t, { messages: () => [...incoming].reverse() });
  const pane = f.view.nodes().find(node => node.props['aria-label'] === 'Messages'); const positions = [];
  pane.ref.current = { scrollHeight: 1800, scrollTop: 200, clientHeight: 400, addEventListener: noop, removeEventListener: noop, scrollTo: value => positions.push(value) };
  pane.props.onScroll({ currentTarget: pane.ref.current }); await f.view.flush();
  incoming.push({ ...incoming[0], id: 2, body: 'Another question' }); await tick(); await f.view.flush();
  assert.equal(positions.length, 0); assert.equal(f.button('Jump to latest messages').type, 'button'); f.button('Jump to latest messages').onClick(); await f.view.flush(); assert.equal(positions.length, 1); assert.equal(positions[0].top, 1800);
});

async function threadDetails(t, clipboard, locale = 'en') {
  const f = await thread(t, { canReply: false, canManage: false, locale });
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(global, 'navigator');
  Object.defineProperty(global, 'navigator', { configurable: true, value: { clipboard } });
  t.after(() => { if (navigatorDescriptor) Object.defineProperty(global, 'navigator', navigatorDescriptor); else delete global.navigator; });
  const props = { thread: { ...f.current }, id: 1, text: f.copy, agents: [], canReply: false, canManage: false, busy: false, onUpdate: () => { throw new Error('Copy must not update a conversation'); } };
  const view = await mountComponent(source, { exportName: 'SupportThreadDetails', props, modules: { ...f.baseModules, './useSupportViewport': {} } });
  t.after(() => view.unmount()); await view.flush();
  return { view, props, copy: () => view.nodes().find(node => node.type === 'button' && node.props['aria-label'] === f.copy.copyEmail)?.props };
}
test('shared desktop/mobile details copy the exact email for read-only support and confirm only after clipboard success', async t => {
  const writes = []; let complete;
  const f = await threadDetails(t, { writeText: value => { writes.push(value); return new Promise(resolve => { complete = resolve; }); } });
  assert.equal(f.copy().type, 'button'); assert.equal(f.copy().disabled, false);
  const pending = f.copy().onClick(); await f.view.flush();
  assert.deepEqual(writes, ['synthetic@example.test']); assert.equal(f.copy().disabled, true); assert.doesNotMatch(f.view.text(), /Email copied to clipboard/);
  complete(); await pending; await f.view.flush(); assert.match(f.view.text(), /Email copied to clipboard/);
  f.props.thread = { ...f.props.thread, customerEmail: 'another@example.test' }; await f.view.flush();
  assert.doesNotMatch(f.view.text(), /Email copied to clipboard/); assert.equal(f.copy()['data-copied'], false);
});
test('French details keep a selectable email when clipboard is denied or unavailable, and omit copying when no email exists', async t => {
  const f = await threadDetails(t, { writeText: async () => { throw new Error('Clipboard denied'); } }, 'fr');
  await f.copy().onClick(); await f.view.flush(); assert.match(f.view.text(), /La copie automatique a échoué/); assert.doesNotMatch(f.view.text(), /E-mail copié dans/); assert.equal(f.copy().disabled, false);
  global.navigator.clipboard = undefined;
  await f.copy().onClick(); await f.view.flush(); assert.match(f.view.text(), /Sélectionnez l’e-mail et copiez-le/); assert.match(f.view.text(), /synthetic@example.test/);
  f.props.thread = { ...f.props.thread, customerEmail: null }; await f.view.flush(); assert.equal(f.copy(), undefined);
});

test('reply-only staff can send and attach, without management, account links or a previous private retry', async t => {
  const drafts = new Map([[1, { body: 'Private', files: [{ id: 'secret' }], internalNote: true, retry: { internalNote: true } }]]);
  const f = await thread(t, { canManage: false, staff: true, drafts });
  assert.equal(f.view.nodes().find(n => n.type === 'textarea').props.value, '');
  assert.equal(f.view.nodes().find(n => n.props.type === 'file').props.disabled, false);
  assert.ok(!f.view.nodes().some(n => ['Internal note', 'Resolve conversation'].includes(n.props['aria-label'])));
  for (const details of f.view.nodes().filter(n => n.type === f.view.modules.SupportThreadDetails)) {
    assert.equal(details.props.canManage, false);
    assert.equal(details.props.staff, true);
  }
  await f.write('Here to help'); await f.send();
  assert.equal(f.calls.sends[0].internalNote, false);
  assert.deepEqual(f.calls.sends[0].attachmentIds, []);
  assert.equal(f.calls.refreshes, 1);
});

test('public and private composers retain separate drafts', async t => {
  const f = await thread(t);
  await f.write('Public'); f.button('Internal note').onClick(); await f.view.flush();
  assert.equal(f.drafts.get(1).body, '');
  await f.write('Private'); f.button('Reply to customer').onClick(); await f.view.flush();
  assert.equal(f.drafts.get(1).body, 'Public');
  await f.send(); assert.equal(f.calls.sends[0].body, 'Public');
  f.button('Internal note').onClick(); await f.view.flush();
  assert.equal(f.drafts.get(1).body, 'Private');
});

test('only rendered, focused customer messages at the bottom are acknowledged, retrying failed receipts', async t => {
  let focused = false, fail = true;
  const messages = [{ id: 104, authorType: 'CUSTOMER', createdAt: new Date().toISOString() }];
  const f = await thread(t, {
    messages: () => messages, lastMessageId: 105,
    read: async () => { if (fail) throw new Error('offline'); }
  });
  assert.deepEqual(f.calls.reads, []);
  global.document.hasFocus = () => focused;
  const pane = f.view.nodes().find(n => n.props['aria-label'] === 'Messages');
  const listeners = {};
  pane.ref.current = {
    clientHeight: 300, scrollHeight: 900, scrollTop: 600, scrollTo() {},
    addEventListener: (key, fn) => { listeners[key] = fn; }, removeEventListener() {}
  };
  f.props.revision = 1; await f.view.flush();
  assert.deepEqual(f.calls.reads, []);
  focused = true; global.document.hidden = true;
  await listeners.scroll();
  global.document.hidden = false; pane.ref.current.scrollTop = 570; await listeners.scroll();
  assert.deepEqual(f.calls.reads, []);
  pane.ref.current.scrollTop = 600;
  await listeners.scroll(); fail = false; await listeners.scroll(); await listeners.scroll();
  assert.deepEqual(f.calls.reads, [104, 104]); assert.equal(f.calls.refreshes, 1);
  messages.push({ ...messages[0], id: 105 });
  f.props.revision = 2; f.props.obscured = true; await f.view.flush();
  assert.deepEqual(f.calls.reads, [104, 104]);
  f.props.obscured = false; await f.view.flush();
  assert.deepEqual(f.calls.reads, [104, 104, 105]);
});
