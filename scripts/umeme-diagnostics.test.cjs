const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent } = require('./helpers/component-harness.cjs');
const filename = path.join(__dirname, '../components/UmemeProviderDiagnostics.js');
async function fixture(t, { provider = async () => ({ SNEL: { ouvert: true } }), locale = 'en' } = {}) {
  const calls = [];
  const view = await mountComponent(filename, { modules: {
    '@/lib/api': { api: { umemeInfrastructure: { provider: (...args) => { calls.push(args); return provider(...args); } } } },
    '@/contexts/LocaleContext': { useLocale: () => ({ locale }) },
    '@/app/(dashboard)/dashboard/bills/umeme-infrastructure/umeme-infrastructure.module.css': { __esModule: true, default: {} }
  } });
  t.after(() => view.unmount()); await view.flush();
  return { view, calls };
}

test('diagnostics start collapsed and perform no automatic provider request', async t => {
  const f = await fixture(t);
  assert.equal(f.calls.length, 0); assert.equal(f.view.nodes()[0].type, 'details'); assert.ok(!f.view.nodes()[0].props.open);
  await f.view.click('Services');
  assert.equal(f.calls[0][0], 'services'); assert.ok(f.calls[0][1].signal instanceof AbortSignal);
  assert.match(f.view.text(), /"ouvert": true/); assert.match(f.view.text(), /Received/);
});

test('only one diagnostic may run at a time, including direct repeated clicks', async t => {
  let resolve;
  const f = await fixture(t, { provider: () => new Promise(done => { resolve = done; }) });
  await f.view.click('Services');
  assert.equal(f.view.button('Configuration').disabled, true);
  await f.view.click('Configuration'); await f.view.click('Provider wallet'); assert.equal(f.calls.length, 1);
  resolve({ SNEL: { ouvert: true } }); await f.view.flush();
  assert.equal(f.view.button('Configuration').disabled, false);
});

test('a provider 429 honors its shared cooldown without an automatic retry', async t => {
  let clock = 100000, tick;
  t.mock.method(Date, 'now', () => clock);
  t.mock.method(global, 'setInterval', callback => { tick = callback; return 123; });
  t.mock.method(global, 'clearInterval', () => {});
  const f = await fixture(t, { provider: async () => { throw Object.assign(new Error('Provider request limit'), { status: 429, retryAfterSeconds: 4 }); } });
  await f.view.click('Services');
  assert.match(f.view.text(), /Try again in 4 s/); assert.equal(f.view.button('Provider wallet').disabled, true);
  await f.view.click('Provider wallet'); assert.equal(f.calls.length, 1);
  clock += 3000; tick(); await f.view.flush(); assert.match(f.view.text(), /Try again in 1 s/);
  clock += 1000; tick(); await f.view.flush(); assert.equal(f.view.button('Provider wallet').disabled, false);
  assert.equal(f.calls.length, 1);
});

test('failed or unavailable diagnostics never retain a misleading success result', async t => {
  let fail = false;
  const f = await fixture(t, { provider: async () => { if (fail) throw Object.assign(new Error('Provider unavailable'), { status: 502 }); return { ouvert: true }; } });
  await f.view.click('Services'); assert.match(f.view.text(), /"ouvert": true/);
  fail = true; await f.view.click('Configuration');
  assert.match(f.view.text(), /Provider unavailable/); assert.doesNotMatch(f.view.text(), /"ouvert": true|Received/);
  assert.equal(f.view.button('Services').disabled, false);
});

test('leaving the page aborts an in-flight read and ignores its late result', async t => {
  let resolve;
  const f = await fixture(t, { provider: () => new Promise(done => { resolve = done; }) });
  await f.view.click('Services'); f.view.unmount();
  assert.equal(f.calls[0][1].signal.aborted, true);
  resolve({ secretLateMarker: true }); await f.view.flush();
  assert.doesNotMatch(f.view.text(), /secretLateMarker/);
});

test('French diagnostic labels remain read only', async t => {
  const f = await fixture(t, { locale: 'fr' });
  assert.match(f.view.text(), /Lecture seule/);
  await f.view.click('Portefeuille du prestataire'); assert.equal(f.calls[0][0], 'portefeuille');
  assert.match(f.view.text(), /Reçu le/);
});

test('diagnostic transport authenticates read-only no-store calls, forwards cancellation and retains 429 metadata', async t => {
  const before = global.fetch, beforeWindow = global.window, calls = [], events = [];
  t.after(() => { global.fetch = before; global.window = beforeWindow; });
  global.window = { dispatchEvent: event => events.push(event) };
  const { api } = await import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(__dirname, '../lib/api.js'), 'utf8')).toString('base64')}#umeme-diagnostics`);
  api.setAuthToken('synthetic-admin-token');
  global.fetch = async (url, init) => { calls.push({ url, init }); return Response.json({ message: 'Not allowed' }, { status: 403 }); };
  const controller = new AbortController();
  await assert.rejects(() => api.umemeInfrastructure.provider('services', { signal: controller.signal }), error => error.status === 403);
  assert.equal(calls[0].url, '/admin-api/umeme-infrastructure/provider/services');
  assert.equal(calls[0].init.signal, controller.signal); assert.equal(calls[0].init.cache, 'no-store');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer synthetic-admin-token'); assert.equal(calls[0].init.method, undefined);
  assert.deepEqual(events, []);
  global.fetch = async () => Response.json({ message: 'Wait' }, { status: 429, headers: { 'Retry-After': '4' } });
  await assert.rejects(() => api.umemeInfrastructure.provider('configuration'), error => error.status === 429 && error.retryAfterSeconds === 4);
  assert.throws(() => api.umemeInfrastructure.provider('sales'), /Unsupported Umeme diagnostic/);
});
