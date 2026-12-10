const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const helpers = () => import(pathToFileURL(path.join(__dirname, '../lib/support.mjs')));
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
