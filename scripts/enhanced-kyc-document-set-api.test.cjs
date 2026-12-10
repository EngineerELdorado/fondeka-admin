const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

test('account document requests use one authenticated no-store PUT for the complete set', async t => {
  const oldFetch = global.fetch, calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify({ requestId: '4b8dbda6-91a6-42f3-a456-93a15d9fd090', requirements: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }); };
  t.after(() => { global.fetch = oldFetch; });
  const source = readFileSync(path.join(__dirname, '../lib/api.js'), 'utf8');
  const module = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  module.api.setAuthToken('test-admin');
  const input = { requestId: '4b8dbda6-91a6-42f3-a456-93a15d9fd090', requirements: [{ code: 'SELFIE', titleEn: 'Selfie', titleFr: 'Selfie' }, { code: 'POLICE_RECORD', titleEn: 'Police record', titleFr: 'Casier judiciaire' }] };
  await module.api.enhancedKycDocumentRequirements.replaceForAccount(7, input);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/admin-api\/kyc\/enhanced-verification\/document-requirements\/accounts\/7$/);
  assert.equal(calls[0].init.method, 'PUT'); assert.equal(calls[0].init.cache, 'no-store');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer test-admin'); assert.deepEqual(JSON.parse(calls[0].init.body), input);
});
