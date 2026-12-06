const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const source = readFileSync(path.join(root, 'lib/provider-http-endpoint.js'), 'utf8');
const helpers = import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('all provider names use the same HTTP metadata display', async () => {
  const { providerHttpEndpoint } = await helpers;
  for (const providerName of ['ANCHOR', 'OSMOSE', 'UNIPAYMENT', 'AVADAPAY', 'UMEME', 'BRIDGECARD', 'MAPLERAD', 'OTHER_PROVIDER']) {
    const result = providerHttpEndpoint({ type: 'PROVIDER_REQUEST', providerName, httpExchange: { method: 'PUT', url: 'https://provider.test/v2/customers/123', httpStatus: 500 } });
    assert.equal(result.method, 'PUT'); assert.equal(result.endpoint, 'https://provider.test/v2/customers/123'); assert.equal(result.httpStatus, 500);
  }
});

test('historical metadata and exact operation paths remain usable', async () => {
  const { providerHttpEndpoint } = await helpers;
  assert.equal(providerHttpEndpoint({ type: 'PROVIDER_ERROR', payload: { method: 'PUT', path: '/api/v2/customers/123' } }).endpoint, '/api/v2/customers/123');
  const result = providerHttpEndpoint({ type: 'PROVIDER_RESPONSE', providerName: 'OSMOSE', operation: 'GET /api/v1/orders/123?userId=161-10405' });
  assert.equal(result.method, 'GET'); assert.equal(result.endpoint, '/api/v1/orders/123?userId=161-10405');
  assert.equal(result.source, 'RECORDED_OPERATION');
});

test('missing evidence, local events and callback URLs do not invent an outbound endpoint', async () => {
  const { providerHttpEndpoint } = await helpers;
  assert.deepEqual(providerHttpEndpoint({ type: 'PROVIDER_REQUEST', operation: 'CREATE_INVOICE', payload: { notify_url: 'https://fondeka.test/callback' } }), { unavailable: true });
  assert.deepEqual(providerHttpEndpoint({ type: 'PROVIDER_ERROR', payload: { providerRequestAttempted: false }, operation: 'POST /cards' }), { local: true });
  assert.equal(providerHttpEndpoint({ type: 'TRANSACTION_CREATED', payload: { method: 'POST', url: 'https://provider.test' } }), null);
  assert.equal(providerHttpEndpoint({ type: 'WEBHOOK_RECEIVED', payload: { method: 'POST', url: 'https://provider.test' } }), null);
});

test('credentials are removed from display and copy while encoded paths and normal parameters survive', async () => {
  const { providerHttpEndpoint } = await helpers;
  const result = providerHttpEndpoint({ type: 'PROVIDER_REQUEST', httpExchange: { method: 'POST', url: 'https://user:password@provider.test/v1/a%2Fb?userId=1&api_key=secret&access%5Ftoken=secret&signature=secret#secret' } });
  assert.equal(result.endpoint, 'https://provider.test/v1/a%2Fb?userId=1&api_key=%5Bredacted%5D&access_token=%5Bredacted%5D&signature=%5Bredacted%5D');
  for (const url of ['javascript:alert(1)', 'data:text/html,test', '//evil.test', 'bad\npath']) {
    assert.deepEqual(providerHttpEndpoint({ type: 'PROVIDER_REQUEST', httpExchange: { method: 'POST', url } }), { unavailable: true });
  }
});

test('the rendered request row exposes the method, endpoint and status and copies without making a request', async () => {
  const h = await helpers, copied = [];
  const component = await mountComponent(path.join(root, 'components/transactions/ProviderEndpoint.js'), {
    props: { event: { type: 'PROVIDER_RESPONSE', httpExchange: { method: 'PUT', url: 'https://api.getanchor.co/api/v2/customers/123', httpStatus: 500 } }, onCopy: (...args) => copied.push(args) },
    modules: { '@/lib/provider-http-endpoint': h }
  });
  assert.match(component.text(), /HTTP request/); assert.match(component.text(), /PUT/);
  assert.match(component.text(), /https:\/\/api.getanchor.co\/api\/v2\/customers\/123/); assert.match(component.text(), /HTTP 500/);
  await component.click('Copy endpoint');
  assert.deepEqual(copied, [['PUT https://api.getanchor.co/api/v2/customers/123', 'Provider endpoint']]);
});

test('unrecorded and local events are clearly labelled without a copy action', async () => {
  const h = await helpers;
  for (const [payload, expected] of [[{}, /Not recorded/], [{ providerRequestAttempted: false }, /Local event/]]) {
    const component = await mountComponent(path.join(root, 'components/transactions/ProviderEndpoint.js'), {
      props: { event: { type: 'PROVIDER_ERROR', payload } }, modules: { '@/lib/provider-http-endpoint': h }
    });
    assert.match(component.text(), expected); assert.doesNotMatch(component.text(), /Copy endpoint/);
  }
});

test('the transaction timeline renders endpoint details outside the collapsed payload for all events', () => {
  const page = readFileSync(path.join(root, 'app/(dashboard)/dashboard/transactions/page.js'), 'utf8');
  assert.match(page, /<NonRegulatorContent><ProviderEndpoint event=\{item\} onCopy=\{copyToClipboard\} \/><\/NonRegulatorContent>/);
  assert.ok(page.indexOf('<ProviderEndpoint event={item}') < page.indexOf('{hasPayload || hasError || hasLastError ? ('));
});
