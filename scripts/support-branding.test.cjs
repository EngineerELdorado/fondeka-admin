const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const { mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const helpers = () => import(pathToFileURL(path.join(root, 'lib/support-branding.mjs')));
const translation = (values = {}) => ({ version: 0, content: { messengerTitle: 'Fondeka support', teamName: 'Support team' }, updatedAt: '2026-12-17T10:00:00Z', updatedBy: 'system:seed', ...values });
const settings = () => ({ en: translation(), fr: translation({ content: { messengerTitle: 'Assistance Fondeka', teamName: 'Service client' } }) });
async function editor(t, { canWrite = true, locale = 'en', read, write } = {}) {
  const state = { reads: 0, writes: [], closes: 0 }; let stored = settings();
  const api = { support: {
    branding: async () => { state.reads++; return read ? read() : structuredClone(stored); },
    updateBranding: async (language, payload) => {
      state.writes.push({ language, payload });
      if (write) return write(language, payload);
      stored[language] = translation({ version: payload.version + 1, content: { ...stored[language].content, ...payload.content }, updatedBy: 'admin:10' });
      return structuredClone(stored[language]);
    }
  } };
  const view = await mountComponent(path.join(root, 'components/SupportBrandingSettings.js'), {
    props: { canWrite, locale, onClose: () => { state.closes++; } },
    modules: { '@/lib/api': { api }, '@/components/ContentModal': { ContentModal: 'modal-stub' }, '@/lib/support-branding.mjs': await helpers() }
  });
  t.after(() => view.unmount()); await view.flush();
  const control = label => view.nodes().find(n => ['input', 'select'].includes(n.type) && n.props['aria-label'] === label);
  const change = async (label, value) => { control(label).props.onChange({ target: { value } }); await view.flush(); };
  const close = async () => { view.nodes().find(n => n.type === 'modal-stub').props.onClose(); await view.flush(); };
  return { view, state, change, control, close };
}
test('labels validate plain text and build sparse versioned patches', async () => {
  const h = await helpers();
  assert.deepEqual(h.supportBrandingPatch(translation(), { messengerTitle: '  Talk to us  ', teamName: 'Support team' }), { version: 0, content: { messengerTitle: 'Talk to us' } });
  assert.equal(h.supportBrandingPatch(translation(), translation().content), null);
  for (const bad of [null, 42, {}, '', ' \u00a0\ufeff ', 'x'.repeat(161), 'a\nb', 'a\u2028b']) assert.throws(() => h.supportLabel(bad));
  for (const bad of [null, {}, translation({ version: -1 }), translation({ version: '0' }), translation({ content: { messengerTitle: 'x' } }), translation({ updatedAt: 'bad' })]) assert.throws(() => h.supportTranslation(bad));
});
test('admin edits preview then saves only changed labels in the selected language', async t => {
  const f = await editor(t);
  await f.change('Messenger title', 'Customer care'); assert.match(f.view.text(), /Customer care/);
  assert.equal(f.control('Language').props.disabled, true);
  await f.view.click('Save labels');
  assert.deepEqual(f.state.writes, [{ language: 'en', payload: { version: 0, content: { messengerTitle: 'Customer care' } } }]);
  assert.match(f.view.text(), /Labels saved/); assert.equal(f.view.button('Save labels').disabled, true);
  await f.change('Language', 'fr'); assert.equal(f.control('Messenger title').props.value, 'Assistance Fondeka');
  await f.change('Support team name', 'Équipe Fondeka'); await f.view.click('Save labels');
  assert.deepEqual(f.state.writes[1], { language: 'fr', payload: { version: 0, content: { teamName: 'Équipe Fondeka' } } });
});
test('French editor defaults to French and preserves accented labels', async t => {
  const f = await editor(t, { locale: 'fr-CD' });
  assert.equal(f.control('Langue').props.value, 'fr'); await f.change('Titre du chat', 'Écrivez-nous'); await f.view.click('Enregistrer les libellés');
  assert.deepEqual(f.state.writes[0], { language: 'fr', payload: { version: 0, content: { messengerTitle: 'Écrivez-nous' } } });
});
test('read-only access shows saved values with no save action', async t => {
  const f = await editor(t, { canWrite: false }); assert.match(f.view.text(), /Read only/);
  assert.equal(f.control('Messenger title').props.disabled, true); assert(!f.view.nodes().some(n => n.type === 'button' && n.props.children === 'Save labels'));
  await f.change('Messenger title', 'No'); assert.equal(f.control('Messenger title').props.value, 'Fondeka support'); assert.equal(f.state.writes.length, 0);
});
test('failed or malformed reads never expose editable defaults', async t => {
  for (const read of [() => { throw Object.assign(new Error('Missing backend'), { status: 404 }); }, () => ({}), () => null]) {
    const f = await editor(t, { read }); assert.equal(f.view.button('Save labels').disabled, true); assert.equal(f.control('Messenger title'), undefined); assert.equal(f.state.writes.length, 0);
  }
});
test('invalid drafts cannot issue requests', async t => {
  const f = await editor(t); await f.change('Support team name', '   '); await f.view.click('Save labels');
  assert.match(f.view.text(), /1 to 160/); assert.equal(f.state.writes.length, 0);
});
test('conflicts and uncertain responses retain the draft and require an explicit reload', async t => {
  for (const write of [() => { throw Object.assign(new Error('Conflict'), { status: 409 }); }, () => { throw new Error('Connection lost'); }, () => translation({ version: 0 }), () => translation({ version: 1, content: { messengerTitle: 'Unconfirmed', teamName: 'Wrong team' } })]) {
    const f = await editor(t, { write }); await f.change('Messenger title', 'My draft'); await f.view.click('Save labels');
    assert.equal(f.control('Messenger title').props.value, 'My draft'); assert.match(f.view.text(), /draft is retained/);
    assert.equal(f.view.button('Save labels').disabled, true); await f.view.click('Save labels'); assert.equal(f.state.writes.length, 1);
    await f.view.click('Reload saved labels and discard draft'); assert.equal(f.control('Messenger title').props.value, 'Fondeka support'); assert.equal(f.state.reads, 2);
  }
});
test('lost authorization freezes the editor without losing the draft', async t => {
  const f = await editor(t, { write: () => { throw Object.assign(new Error('Forbidden'), { status: 403 }); } });
  await f.change('Messenger title', 'Keep my draft'); await f.view.click('Save labels');
  assert.match(f.view.text(), /access changed/); assert.equal(f.control('Messenger title').props.value, 'Keep my draft'); assert.equal(f.control('Messenger title').props.disabled, true);
  assert.equal(f.view.button('Reload saved labels and discard draft').disabled, true);
});
test('a pending save cannot be repeated or closed and late responses cannot affect another editor', async t => {
  let finish; const f = await editor(t, { write: () => new Promise(resolve => { finish = resolve; }) });
  await f.change('Messenger title', 'Changed'); const submit = f.view.button('Save labels').onClick;
  submit(); submit(); await f.view.flush(); await f.close(); assert.equal(f.state.writes.length, 1); assert.equal(f.state.closes, 0);
  f.view.unmount(); finish(translation({ version: 1, content: { messengerTitle: 'Changed', teamName: 'Support team' } })); await f.view.flush();
  assert.equal(f.state.closes, 0); assert.doesNotMatch(f.view.text(), /Labels saved/);
});
test('unsaved changes need an explicit discard before closing', async t => {
  const f = await editor(t); await f.change('Messenger title', 'Draft'); await f.close(); assert.equal(f.state.closes, 0);
  assert.match(f.view.text(), /Discard these unsaved/); await f.view.click('Keep editing'); await f.close(); await f.view.click('Discard draft and close');
  assert.equal(f.state.closes, 1); assert.equal(f.state.writes.length, 0);
});
test('API client uses uncached reads and a sparse PATCH with a saved version', async t => {
  const original = global.fetch; t.after(() => { global.fetch = original; }); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); return Response.json(settings()); };
  const source = readFileSync(path.join(root, 'lib/api.js'), 'utf8');
  const { api } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  await api.support.branding(); await api.support.updateBranding('fr', { version: 7, content: { teamName: 'Notre équipe' } });
  assert.match(calls[0].url, /\/admin-api\/support\/branding$/); assert.match(calls[1].url, /\/support\/branding\/fr$/);
  assert.equal(calls[1].init.method, 'PATCH'); assert.deepEqual(JSON.parse(calls[1].init.body), { version: 7, content: { teamName: 'Notre équipe' } });
  assert(calls.every(call => call.init.cache === 'no-store'));
});

test('support inbox keeps messenger label settings out of the conversation workspace', async t => {
  const previous = global.document; global.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  let view;
  t.after(() => { view?.unmount(); global.document = previous; });
  view = await mountComponent(path.join(root, 'components/SupportInbox.js'), {
    exportName: 'SupportInboxView', props: { permissions: { canRead: true, canReply: true, canManage: true }, alerts: { allowed: true } },
    modules: {
      'next/link': { __esModule: true, default: 'link' }, '@/lib/api': { api: { support: { list: async () => ({ content: [], totalElements: 0 }), counts: async () => ({}) } } },
      '@/components/ContentModal': { ContentModal: 'modal' }, './useSupportViewport': { useSupportViewport() {}, useSupportComposer() {} }, '@/contexts/AuthContext': {}, '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'en' }) }, '@/contexts/DashboardNavigationContext': { DashboardMenuButton: 'menu-button' },
      './SupportAlerts': { SupportBell: 'support-bell' }, '@/lib/support.mjs': await import('../lib/support.mjs'), './SupportInbox.module.css': { __esModule: true, default: {} }
    }
  });
  await view.flush(); assert.doesNotMatch(view.text(), /Messenger labels/);
});
async function brandingControl(t, { role = 'ADMIN', locale = 'en' } = {}) {
  const source = file => readFileSync(path.join(root, file), 'utf8');
  const uri = text => `data:text/javascript;base64,${Buffer.from(text).toString('base64')}`;
  const permissionsSource = source('lib/customer-service-visibility.js')
    .replace("'@/lib/contact-exports'", JSON.stringify(uri(source('lib/contact-exports.js'))))
    .replace("'@/lib/notification-business-audience'", JSON.stringify(uri(source('lib/notification-business-audience.js'))));
  const view = await mountComponent(path.join(root, 'components/SupportBrandingControl.js'), { props: {}, modules: {
    '@/contexts/AuthContext': { useAuth: () => ({ session: { tokens: { idToken: { payload: { sub: 'operator-1', 'cognito:groups': [role] } } } } }) },
    '@/contexts/LocaleContext': { useLocale: () => ({ locale }) }, '@/lib/customer-service-visibility': await import(uri(permissionsSource)),
    './SupportBrandingSettings': { __esModule: true, default: 'support-branding-settings' }
  } });
  t.after(() => view.unmount()); await view.flush();return view;
}
test('customer service control opens localized settings with the signed-in role and closes without changing flags', async t => {
  for (const [role, locale, label] of [['ADMIN', 'en', 'Messenger labels'], ['SUPER_ADMIN', 'fr', 'Libellés du chat'], ['ASSISTANT', 'en', 'Messenger labels']]) {
    const view = await brandingControl(t, { role, locale });
    assert(!view.nodes().some(n => n.type === 'support-branding-settings')); await view.click(label);
    const settings = view.nodes().find(n => n.type === 'support-branding-settings');assert.equal(settings.props.locale, locale);assert.equal(settings.props.canWrite, role !== 'ASSISTANT');
    settings.props.onClose(); await view.flush();assert(!view.nodes().some(n => n.type === 'support-branding-settings'));
  }
  const denied = await brandingControl(t, { role: 'CUSTOMER' });assert.equal(denied.nodes().length, 0);
});
