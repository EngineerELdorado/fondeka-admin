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
  const previous = global.window, listeners = new Map(), viewportListeners = new Map(), properties = new Map();
  const events = map => ({ addEventListener: (key, fn) => map.set(key, fn), removeEventListener: (key, fn) => { if (map.get(key) === fn) map.delete(key); } });
  const viewport = { height: 760, offsetTop: 0, ...events(viewportListeners) };
  global.window = { innerHeight: 700, ...events(listeners), ...(visual ? { visualViewport: viewport } : {}), matchMedia: () => ({ matches: true }) };
  t.after(() => { global.window = previous; });
  const element = { current: { style: { setProperty: (key, value) => properties.set(key, value), removeProperty: key => properties.delete(key) } } };
  return { listeners, viewportListeners, viewport, properties, element };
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
  t.after(() => { view?.unmount(); global.document = previous.document; global.window = previous.window; Object.defineProperty(global, 'crypto', { configurable: true, value: previous.crypto }); });
  const support = await import('../lib/support.mjs');
  const calls = { events: 0, sends: [], updates: [] }, drafts = new Map();
  const current = { id: 1, version: 3, customerName: 'Amina Kabasele', customerAccountId: 9, customerEmail: 'synthetic@example.test', countryCode: 'CD', subject: 'Finding my receipt', status: 'OPEN', assignedAdminId: null, lastMessageId: 0 };
  const api = { support: {
    configuration: async () => ({ mediaEnabled: true, maxAttachmentBytes: 2000000 }), agents: async () => [{ id: 5, name: 'Support agent' }], get: async () => current,
    messages: async () => ({ content: [], hasMore: false }), read: async () => {},
    events: async () => { calls.events++; return []; }, update: async (_id, body) => { calls.updates.push(body); return { ...current, ...body }; },
    send: async (_id, body) => { calls.sends.push(body); if (options.send) return options.send(body, calls.sends.length); return { id: 1, body: body.body, visibility: body.internalNote ? 'INTERNAL' : 'CUSTOMER', authorType: 'ADMIN', authorName: 'Support agent', createdAt: new Date().toISOString(), attachments: [] }; }
  } };
  const viewportFactory = await compileComponent(viewportSource), factory = await compileComponent(source);
  const baseModules = { 'next/link': { __esModule: true, default: 'a' }, '@/lib/api': { api }, '@/contexts/AuthContext': {}, '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en' }) }, '@/contexts/DashboardNavigationContext': { DashboardMenuButton: 'menu-button' }, '@/components/ContentModal': { ContentModal: 'modal' }, '@/lib/customer-service-visibility': {}, '@/lib/support.mjs': support, './SupportInbox.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) } };
  const copy = factory(React, { ...baseModules, './useSupportViewport': {} }).supportCopy[options.locale || 'en'];
  const props = { id: 1, drafts, canWrite: options.canWrite ?? true, text: copy, locale: options.locale || 'en', onChange: noop, onBack: noop };
  view = await mountComponent(source, { exportName: 'SupportThread', props, modules: hooks => ({ ...baseModules, './useSupportViewport': viewportFactory(hooks, {}) }) });
  await view.flush();
  const button = name => view.nodes().find(node => node.type === 'button' && node.props['aria-label'] === name).props;
  const write = async body => { view.nodes().find(node => node.type === 'textarea').props.onChange({ target: { value: body } }); await view.flush(); };
  const send = async () => { view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); await view.flush(); };
  return { view, props, calls, drafts, copy, button, write, send, current, baseModules };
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
  const f = await thread(t, { canWrite: false }); assert.equal(f.view.nodes().some(node => node.type === 'form'), false); assert.match(f.view.text(), /read-only/); f.button('Conversation details').onClick(); await f.view.flush(); assert.ok(f.view.nodes().some(node => node.type === 'modal'));
});
test('French mobile controls retain their full labels for assistive technology', async t => {
  const f = await thread(t, { locale: 'fr' }); assert.equal(f.button('Retour à la messagerie').type, 'button'); assert.equal(f.button('Répondre au client')['aria-pressed'], true); f.button('Détails de la conversation').onClick(); await f.view.flush(); assert.equal(f.view.nodes().find(node => node.type === 'modal').props.closeLabel, 'Fermer');
});
