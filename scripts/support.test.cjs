const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const helpers = () => import(pathToFileURL(path.join(__dirname, '../lib/support.mjs')));
const { mountComponent } = require('./helpers/component-harness.cjs');
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : node && typeof node === 'object' && node.props ? textOf(node.props.children) : node == null || typeof node === 'boolean' ? '' : String(node);
async function inbox(t, locale = 'en') {
  const previous = global.document, calls = [];
  global.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  let view;
  t.after(() => { view?.unmount(); global.document = previous; });
  view = await mountComponent(path.join(__dirname, '../components/SupportInbox.js'), {
    exportName: 'SupportInboxView', props: { permissions: { canRead: true, canReply: true, canManage: true }, alerts: { allowed: true } }, modules: {
      'next/link': { __esModule: true, default: 'link' }, '@/lib/api': { api: { support: {
        list: async query => { calls.push(query); return { content: [], totalElements: 100 }; },
        counts: async () => ({ open: 30, pending: 50, resolved: 20, unread: 2 })
      } } },
      '@/components/ContentModal': { ContentModal: 'modal' }, './useSupportViewport': { useSupportViewport() {}, useSupportComposer() {} }, '@/contexts/AuthContext': {}, '@/contexts/LocaleContext': { useLocale: () => ({ locale }) }, '@/contexts/DashboardNavigationContext': { DashboardMenuButton: 'menu-button' },
      './SupportAlerts': { SupportBell: 'support-bell' }, '@/lib/support.mjs': await import('../lib/support.mjs'),
      './SupportInbox.module.css': { __esModule: true, default: {} }
    }
  });
  await view.flush();
  const choose = async label => { view.nodes().find(node => node.type === 'button' && Object.hasOwn(node.props, 'aria-pressed') && textOf(node).startsWith(label)).props.onClick(); await view.flush(); };
  return { view, calls, choose };
}

test('the inbox defaults to all statuses and explicitly choosing a queue filters from page zero', async t => {
  const f = await inbox(t);
  assert.equal(Object.hasOwn(f.calls[0], 'status'), false);assert.equal(f.calls[0].page, 0);
  assert.ok(f.view.nodes().some(node => node.type === 'button' && node.props['aria-pressed'] === true && textOf(node) === 'All conversations100'));
  for (const [label, status] of [['Needs reply', 'OPEN'], ['Waiting for customer', 'PENDING'], ['Resolved', 'RESOLVED']]) {
    await f.choose(label);assert.equal(f.calls.at(-1).status, status);assert.equal(f.calls.at(-1).page, 0);
    f.view.nodes().find(node => node.type === 'button' && node.props['aria-label'] === 'Next').props.onClick();await f.view.flush();assert.equal(f.calls.at(-1).page, 1);
  }
  await f.choose('All conversations');assert.equal(Object.hasOwn(f.calls.at(-1), 'status'), false);assert.equal(f.calls.at(-1).page, 0);
});

test('clearing filters restores all statuses and the French inbox has the same unfiltered default', async t => {
  const f = await inbox(t, 'fr');
  assert.equal(Object.hasOwn(f.calls[0], 'status'), false);
  assert.ok(f.view.nodes().some(node => node.type === 'button' && node.props['aria-pressed'] === true && textOf(node) === 'Toutes les conversations100'));
  await f.choose('À répondre');
  f.view.nodes().find(node => node.type === 'input' && node.props['aria-label'] === 'Code pays').props.onChange({ target: { value: 'CD' } });await f.view.flush();
  assert.equal(f.calls.at(-1).status, 'OPEN');assert.equal(f.calls.at(-1).country, 'CD');
  await f.view.click('Effacer les filtres');assert.equal(Object.hasOwn(f.calls.at(-1), 'status'), false);assert.equal(f.calls.at(-1).country, '');
  assert.equal(f.calls.at(-1).assignment, 'ALL');assert.equal(f.calls.at(-1).page, 0);
});
test('message polling deduplicates and refreshes signed attachment URLs without losing older history', async () => {
  const { mergeSupportMessages } = await helpers();
  assert.deepEqual(mergeSupportMessages([{ id: 1 }, { id: 3, url: 'old' }], [{ id: 2 }, { id: 3, url: 'fresh' }]), [{ id: 1 }, { id: 2 }, { id: 3, url: 'fresh' }]);
});
test('private uploads validate MIME, configuration and byte limits', async () => {
  const { validSupportFile } = await helpers(); const config = { mediaEnabled: true, maxAttachmentBytes: 20 };
  assert.equal(validSupportFile({ type: 'application/pdf', size: 20 }, config), true);
  for (const file of [{ type: 'image/svg+xml', size: 5 }, { type: 'image/png', size: 0 }, { type: 'image/png', size: 21 }]) assert.equal(validSupportFile(file, config), false);
  assert.equal(validSupportFile({ type: 'image/png', size: 1 }, { ...config, mediaEnabled: false }), false);
});
test('direct storage upload never forwards account credentials or follows redirects', async () => {
  const { uploadSupportFile } = await helpers(); const original = global.fetch; let seen;
  try {
    global.fetch = async (url, options) => { seen = { url, options }; return { ok: true }; };
    assert.equal(await uploadSupportFile({ uploadUrl: 'https://storage.example/file', method: 'PUT', headers: { 'content-type': 'image/png' }, attachmentId: 'upload-1' }, 'bytes'), 'upload-1');
    assert.equal(seen.options.credentials, 'omit'); assert.equal(seen.options.redirect, 'error'); assert.equal(seen.options.headers.Authorization, undefined);
    await assert.rejects(uploadSupportFile({ uploadUrl: 'http://storage.example/file', method: 'PUT' }, 'bytes'));
  } finally { global.fetch = original; }
});
