const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = (file, tag = '') => import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64')}#${tag}`);
const helpers = load('lib/osmose.js');
const css = { __esModule: true, default: {} };
const clone = value => structuredClone(value);
const keyId = '11111111-1111-4111-8111-111111111111';
const status = (market = 'RW', extra = {}) => ({ market, version: 7, enabled: false, keyId: null, expectedSubject: null, lastReceivedAt: null, lastSyncedAt: null, lastResult: null, lastError: null, credentialExpiresAt: null, ...extra });
const profile = (market = 'RW') => ({ market, version: 51, credentialsPresent: true, credentialValid: true, credentialExpiresAt: null, settings: { userId: `${market}_saved_operator`, distributorId: `${market}_saved_distributor` } });
const issued = (market = 'RW', version = 8) => ({ configuration: status(market, { version, enabled: true, keyId, expectedSubject: `${market}_trusted_sub`, lastResult: 'WAITING' }), syncKey: `osk_${keyId}.${'A'.repeat(43)}`, userId: profile(market).settings.userId, distributorId: profile(market).settings.distributorId });
const failure = (status, message = 'Request rejected') => Object.assign(new Error(message), { status, data: { errorCode: 'INVALID_REQUEST' } });
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

async function fixture(t, options = {}) {
  const original = Object.fromEntries(['document', 'window', 'navigator', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'].map(key => [key, Object.getOwnPropertyDescriptor(global, key)]));
  const originalNow = Date.now, originalBase = process.env.NEXT_PUBLIC_ADMIN_API_BASE;
  const timers = new Map(), intervals = new Map(), events = new Map(); let nextId = 0, clock = Date.parse('2026-12-01T12:00:00Z');
  Date.now = () => clock;
  const state = { saved: status(options.market), reads: [], writes: [], revoked: [], confirmations: [], clipboard: [], refreshes: 0, expired: 0, confirm: true, ...options.state };
  const document = { hidden: false, addEventListener: (key, fn) => { if (!events.has(key)) events.set(key, new Set()); events.get(key).add(fn); }, removeEventListener: (key, fn) => events.get(key)?.delete(fn) };
  const globals = {
    document, window: { confirm: question => { state.confirmations.push(question); return state.confirm; } },
    navigator: { clipboard: { writeText: async value => { state.clipboard.push(value); if (state.copy) return state.copy(); if (state.copyError) throw state.copyError; } } },
    setTimeout: (callback, delay) => { const id = ++nextId; timers.set(id, { callback, at: clock + delay, delay }); return id; }, clearTimeout: id => timers.delete(id),
    setInterval: callback => { const id = ++nextId; intervals.set(id, callback); return id; }, clearInterval: id => intervals.delete(id)
  };
  Object.entries(globals).forEach(([key, value]) => Object.defineProperty(global, key, { configurable: true, writable: true, value }));
  process.env.NEXT_PUBLIC_ADMIN_API_BASE = 'https://api.example.test/admin-api';
  const props = { market: options.market || 'RW', active: options.active ?? true, profile: profile(options.market), navigationGuard: { current: null }, onCredentialSync: () => { state.refreshes++; }, onExpiredSession: () => { state.expired++; }, ...options.props };
  const api = { osmose: {
    tokenSync: async (market, request) => { state.reads.push({ market, signal: request.signal }); if (state.read) return state.read(market, request); if (state.readError) throw state.readError; return clone(state.saved); },
    issueTokenSyncKey: async (market, body, request) => { state.writes.push({ market, body: clone(body), signal: request.signal }); if (state.issue) return state.issue(market, body, request); if (state.issueError) throw state.issueError; const result = issued(market, body.version + 1); state.saved = clone(result.configuration); return result; },
    revokeTokenSyncKey: async (market, version, request) => { state.revoked.push({ market, version, signal: request.signal }); if (state.revoke) return state.revoke(market, version, request); if (state.revokeError) throw state.revokeError; state.saved = status(market, { version: version + 1, lastResult: 'REVOKED', expectedSubject: state.saved.expectedSubject }); return clone(state.saved); }
  } };
  const h = await helpers, common = await compileComponent(path.join(root, 'components/osmose/Common.js'));
  const view = await mountComponent(path.join(root, 'components/osmose/BrowserTokenSync.js'), { props, exportName: 'BrowserTokenSyncPanel', modules: hooks => ({
    '@/lib/api': { api }, '@/lib/osmose': h, '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en' }) }, '@/contexts/AuthContext': { useAuth: () => ({}) }, './Common': common(hooks, { './Osmose.module.css': css }), './Osmose.module.css': css
  }) });
  t.after(() => {
    view.unmount(); Date.now = originalNow;
    Object.entries(original).forEach(([key, descriptor]) => { if (descriptor) Object.defineProperty(global, key, descriptor); else delete global[key]; });
    if (originalBase == null) delete process.env.NEXT_PUBLIC_ADMIN_API_BASE; else process.env.NEXT_PUBLIC_ADMIN_API_BASE = originalBase;
  });
  await view.flush();
  const advance = async milliseconds => {
    const target = clock + milliseconds;
    for (let count = 0; count < 100; count++) {
      const next = [...timers.entries()].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]); clock = next[1].at; intervals.forEach(callback => callback()); next[1].callback(); await view.flush();
    }
    clock = target; intervals.forEach(callback => callback()); await view.flush();
  };
  return { view, state, props, timers, advance, facts: () => view.nodes().filter(node => node.props.rows).flatMap(node => node.props.rows).flat().join(' '), secret: () => view.nodes().find(node => node.type === 'textarea'), async hidden(value) { document.hidden = value; events.get('visibilitychange')?.forEach(fn => fn()); await view.flush(); }, async subject(value) { view.nodes().find(node => node.props['aria-label'] === 'Trusted subject').props.onChange({ target: { value } }); await view.flush(); } };
}

test('sync transport scopes both markets, validates inputs, bypasses caches and never adds an idempotency contract', async t => {
  const original = { fetch: global.fetch, base: process.env.NEXT_PUBLIC_ADMIN_API_BASE };
  t.after(() => { global.fetch = original.fetch; if (original.base == null) delete process.env.NEXT_PUBLIC_ADMIN_API_BASE; else process.env.NEXT_PUBLIC_ADMIN_API_BASE = original.base; });
  process.env.NEXT_PUBLIC_ADMIN_API_BASE = 'https://api.example.test/admin-api/';
  const { api } = await load('lib/api.js', 'sync'); api.setAuthToken('test-admin');
  const calls = []; global.fetch = async (url, init) => { calls.push({ url, ...init }); return Response.json(status()); };
  for (const market of ['RW', 'CD']) { await api.osmose.tokenSync(market); await api.osmose.issueTokenSyncKey(market, { version: 7, expectedSubject: ' trusted-sub ' }); await api.osmose.revokeTokenSyncKey(market, 8); }
  assert.deepEqual(calls.map(call => call.url), ['RW', 'CD'].flatMap(market => ['', '/key', '/key?version=8'].map(suffix => `https://api.example.test/admin-api/osmose/markets/${market}/token-sync${suffix}`)));
  for (const call of calls) { assert.equal(call.cache, 'no-store'); assert.equal(call.headers.Authorization, 'Bearer test-admin'); assert.equal(call.headers['Idempotency-Key'], undefined); }
  assert.equal(calls[0].body, undefined); assert.equal(calls[2].body, undefined); assert.equal(calls[2].method, 'DELETE');
  assert.deepEqual(JSON.parse(calls[1].body), { version: 7, expectedSubject: 'trusted-sub' });
  for (const market of ['CG', 'rw', '', '../RW']) assert.throws(() => api.osmose.tokenSync(market));
  for (const version of [undefined, -1, 1.1, '7', Number.MAX_SAFE_INTEGER + 1]) { assert.throws(() => api.osmose.issueTokenSyncKey('RW', { version })); assert.throws(() => api.osmose.revokeTokenSyncKey('RW', version)); }
  assert.equal(calls.length, 6);
  global.fetch = async () => Response.json({ errorCode: 'INVALID_REQUEST', message: 'Conflict' }, { status: 409, headers: { 'Retry-After': new Date(Date.now() + 60000).toUTCString() } });
  await assert.rejects(api.osmose.issueTokenSyncKey('RW', { version: 7 }), err => err.status === 409 && err.data.errorCode === 'INVALID_REQUEST' && err.retryAfterSeconds > 58);
  assert.equal(calls.length, 6);
});

test('status and issued validation reject mismatched identity, versions, dates and secret-bearing extra fields', async () => {
  const h = await helpers;
  for (const market of ['RW', 'CD']) {
    assert.deepEqual(h.osmoseTokenSyncStatus(status(market), market), status(market));
    assert.equal(h.osmoseTokenSyncIssued(issued(market), market, 7, profile(market).settings).configuration.version, 8);
  }
  assert.deepEqual(h.osmoseTokenSyncPayload(7, '  '), { version: 7 });
  assert.deepEqual(h.osmoseTokenSyncPayload(7, ' trusted '), { version: 7, expectedSubject: 'trusted' });
  for (const value of ['x'.repeat(256), 'subject\n', 'sub\x00ject']) assert.throws(() => h.osmoseTokenSyncPayload(7, value));
  for (const extra of [{ version: '7' }, { version: -1 }, { enabled: true }, { lastSyncedAt: '2026-12-01' }, { lastReceivedAt: 'garbage' }, { credentialExpiresAt: '12/01/2026' }, { keyId: 'not-uuid' }]) assert.throws(() => h.osmoseTokenSyncStatus(status('RW', extra), 'RW'));
  assert.throws(() => h.osmoseTokenSyncStatus(status('CD'), 'RW'));
  assert.equal(h.osmoseTokenSyncStatus(status('RW', { lastResult: 'FUTURE', lastError: 'NEW_CODE' }), 'RW').lastResult, 'FUTURE');
  assert.equal(h.osmoseTokenSyncStatus({ ...status(), syncKey: 'unexpected' }, 'RW').syncKey, undefined);
  for (const extra of [{ userId: 'other' }, { distributorId: 'other' }, { syncKey: 'wrong' }, { jwt: 'unexpected-token' }, { configuration: { ...issued().configuration, version: 9 } }, { configuration: { ...issued().configuration, enabled: false } }, { configuration: issued('CD').configuration }]) assert.throws(() => h.osmoseTokenSyncIssued({ ...issued(), ...extra }, 'RW', 7, profile().settings));
  assert.throws(() => h.osmoseTokenSyncRevoked(status('RW', { version: 8, lastResult: 'WAITING' }), 'RW', 7));
  const secret = issued().syncKey;
  assert.equal(h.osmoseError(new Error(`Unexpected ${secret} e30.c2VjcmV0.signature`)), 'Unexpected [redacted] [redacted]');
});

test('backend origin comes from approved API configuration, never the dashboard URL', async () => {
  const { osmoseSyncOrigin: origin } = await helpers;
  assert.equal(origin('https://api.example.test/admin-api/'), 'https://api.example.test');
  assert.equal(origin('/admin-api', 'https://canonical.example.test'), 'https://canonical.example.test');
  assert.equal(origin('http://localhost:8080/admin-api'), 'http://localhost:8080');
  for (const base of ['', '/admin-api', 'https://user:password@api.example.test/admin-api', 'https://api.example.test/admin-api?query=1', 'https://api.example.test/admin-api#fragment', 'http://api.example.test/admin-api']) assert.equal(origin(base), null);
  assert.equal(origin('/admin-api', 'https://api.example.test/admin-api'), null);
});

test('panel wrapper admits ADMIN/SUPER_ADMIN and scopes its state by authenticated account and market', async t => {
  const h = await helpers;
  for (const role of ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT', 'STAFF', 'CUSTOMER']) {
    const props = { market: 'CD', active: true };
    const view = await mountComponent(path.join(root, 'components/osmose/BrowserTokenSync.js'), { props, modules: {
      '@/lib/api': {}, '@/lib/osmose': h, '@/contexts/AuthContext': { useAuth: () => ({ session: { tokens: { accessToken: { payload: { sub: 'account-7', groups: [role] } } } } }) }, '@/contexts/LocaleContext': {}, './Common': {}, './Osmose.module.css': css
    } });
    t.after(() => view.unmount());
    assert.equal(view.nodes().length > 0, ['ADMIN', 'SUPER_ADMIN'].includes(role));
    if (view.nodes().length) assert.equal(view.nodes()[0].key, 'account-7::CD');
  }
});

test('account, authenticated session, logout and permission changes replace or remove the panel scope', async t => {
  const h = await helpers;
  let payload = { sub: 'account-1', auth_time: 100, groups: ['ADMIN'] };
  const view = await mountComponent(path.join(root, 'components/osmose/BrowserTokenSync.js'), { props: { market: 'RW', active: true }, modules: {
    '@/lib/api': {}, '@/lib/osmose': h, '@/contexts/AuthContext': { useAuth: () => ({ session: payload ? { tokens: { accessToken: { payload } } } : null }) }, '@/contexts/LocaleContext': {}, './Common': {}, './Osmose.module.css': css
  } });
  t.after(() => view.unmount()); assert.equal(view.nodes()[0].key, 'account-1:100:RW');
  payload = { ...payload, sub: 'account-2' }; await view.flush(); assert.equal(view.nodes()[0].key, 'account-2:100:RW');
  payload = { ...payload, auth_time: 200 }; await view.flush(); assert.equal(view.nodes()[0].key, 'account-2:200:RW');
  payload = { ...payload, groups: ['STAFF'] }; await view.flush(); assert.equal(view.nodes().length, 0);
  payload = null; await view.flush(); assert.equal(view.nodes().length, 0);
});

test('400 preserves advanced identity, malformed reads disable writes and Retry-After also delays lost-write recovery', async t => {
  await t.test('validation', async t => {
    const f = await fixture(t, { state: { issueError: failure(400) } }); await f.subject('trusted-operator'); await f.view.click('Generate browser setup');
    assert.match(f.view.text(), /normal JWT editor/); assert.equal(f.view.nodes().find(node => node.props['aria-label'] === 'Trusted subject').props.value, 'trusted-operator');
    assert.equal(f.view.button('Generate browser setup').disabled, true); await f.view.click('Refresh status'); assert.equal(f.view.button('Generate browser setup').disabled, false);
  });
  await t.test('malformed status', async t => {
    const f = await fixture(t, { state: { saved: status('CD') } });
    assert.match(f.view.text(), /could not be loaded or verified/); assert.equal(f.view.button('Generate browser setup').disabled, true); assert.equal(f.state.writes.length, 0);
  });
  await t.test('deferred recovery', async t => {
    const f = await fixture(t, { state: { issueError: Object.assign(failure(503), { retryAfterSeconds: 120 }) } }); await f.view.click('Generate browser setup');
    assert.equal(f.state.reads.length, 1); await f.advance(119000); assert.equal(f.state.reads.length, 1); await f.advance(1000); assert.equal(f.state.reads.length, 2); assert.equal(f.state.writes.length, 1);
  });
});

test('disabled null status shows safe facts and generates exactly once with the loaded sync version in both markets', async t => {
  for (const market of ['RW', 'CD']) await t.test(market, async t => {
    const f = await fixture(t, { market });
    assert.equal(f.state.writes.length, 0); assert.match(f.view.text(), /Not set up/); assert.match(f.facts(), /Not yet/);
    const click = f.view.button('Generate browser setup').onClick; click(); click(); await f.view.flush();
    assert.equal(f.state.writes.length, 1); assert.deepEqual(f.state.writes[0].body, { version: 7 }); assert.equal(f.state.writes[0].market, market);
    assert.equal(JSON.parse(f.secret().props.value).userId, profile(market).settings.userId);
    assert.equal(f.state.confirmations.length, 0); assert.equal(f.view.button('Replace browser setup').disabled, true);
  });
});

test('copy success is reported only after clipboard resolution; refresh preserves the full one-time payload', async t => {
  const clipboard = deferred(), f = await fixture(t, { state: { copy: () => clipboard.promise } });
  await f.view.click('Generate browser setup'); const secret = f.secret().props.value;
  await f.view.click('Copy extension setup'); assert.doesNotMatch(f.view.text(), /Extension setup copied/);
  clipboard.resolve(); await f.view.flush(); assert.match(f.view.text(), /Extension setup copied/);
  assert.deepEqual(JSON.parse(f.state.clipboard[0]), issued());
  await f.view.click('Refresh status'); assert.equal(f.secret().props.value, secret); assert.equal(f.state.writes.length, 1);
  await f.view.click('Done'); assert.equal(f.secret(), undefined); assert.equal(f.state.confirmations.length, 0);
});

test('clipboard failure keeps manual JSON available and uncopied close/navigation requires confirmation', async t => {
  const f = await fixture(t, { state: { copyError: new Error('Denied'), confirm: false } });
  await f.view.click('Generate browser setup'); await f.view.click('Copy extension setup');
  assert.match(f.view.text(), /Clipboard unavailable/); assert.ok(f.secret()); assert.equal(f.state.writes.length, 1);
  await f.view.click('Done'); assert.ok(f.secret()); assert.equal(f.props.navigationGuard.current(), false);
  f.state.confirm = true; assert.equal(f.props.navigationGuard.current(), true); await f.view.flush(); assert.equal(f.secret(), undefined);
});

test('replacement and revocation confirm their immediate effect and do not call any automation endpoint', async t => {
  for (const action of ['Replace browser setup', 'Revoke browser access']) await t.test(action, async t => {
    const f = await fixture(t, { market: 'CD', state: { saved: issued('CD').configuration, confirm: false } });
    await f.view.click(action); assert.equal(f.state.writes.length + f.state.revoked.length, 0);
    f.state.confirm = true; await f.view.click(action);
    assert.match(f.state.confirmations[1], /CD.*CD_saved_operator/); assert.match(f.state.confirmations[1], /in.flight/);
    if (action.startsWith('Replace')) { assert.equal(f.state.writes.length, 1); assert.equal(f.state.writes[0].body.version, 8); }
    else { assert.equal(f.state.revoked.length, 1); assert.equal(f.state.revoked[0].version, 8); assert.match(f.view.text(), /Browser access revoked/); assert.equal(f.secret(), undefined); }
  });
});

test('409 INVALID_REQUEST recovers the version, preserves nonsecret input and waits for an explicit new action', async t => {
  const f = await fixture(t, { state: { issueError: failure(409) } }); await f.subject(' trusted-sub ');
  f.state.saved = status('RW', { version: 20 }); await f.view.click('Generate browser setup');
  assert.equal(f.state.writes.length, 1); assert.equal(f.state.reads.length, 2); assert.equal(f.secret(), undefined); assert.match(f.view.text(), /configuration changed/);
  f.state.issueError = null; await f.view.click('Generate browser setup');
  assert.deepEqual(f.state.writes[1].body, { version: 20, expectedSubject: 'trusted-sub' });
});

test('lost issuance response recovers metadata without reconstructing the secret or automatically issuing again', async t => {
  const f = await fixture(t, { state: { issue: async () => { f.state.saved = issued().configuration; throw new Error('Lost reply'); } } });
  await f.view.click('Generate browser setup'); assert.equal(f.state.writes.length, 1); assert.equal(f.state.reads.length, 2); assert.equal(f.secret(), undefined);
  assert.match(f.view.text(), /may have been created, but its secret could not be retrieved/);
  await f.advance(30000); assert.equal(f.state.writes.length, 1);
  f.state.issue = null; await f.view.click('Replace browser setup'); assert.equal(f.state.writes[1].body.version, 8);
});

test('unverified success for a wrong market/operator or version never exposes a setup and reloads status', async t => {
  for (const result of [issued('CD'), { ...issued(), userId: 'another-operator' }, issued('RW', 100), { ...issued(), configuration: { ...issued().configuration, expectedSubject: null } }]) await t.test('invalid response', async t => {
    const f = await fixture(t, { state: { issue: async () => result } }); await f.view.click('Generate browser setup');
    assert.equal(f.secret(), undefined); assert.equal(f.state.reads.length, 2); assert.equal(f.state.writes.length, 1); assert.match(f.view.text(), /may have been created/);
  });
});

test('uncertain revocation recovers status and never automatically deletes another administrator’s configuration', async t => {
  const f = await fixture(t, { state: { saved: issued().configuration, revoke: async () => { f.state.saved = { ...issued().configuration, version: 30 }; throw failure(503); } } });
  await f.view.click('Revoke browser access'); assert.equal(f.state.revoked.length, 1); assert.equal(f.state.reads.length, 2); assert.match(f.view.text(), /Review any active configuration/);
  await f.advance(30000); assert.equal(f.state.revoked.length, 1);
});

test('timeout aborts a non-idempotent request, reloads status and does not replay the POST', async t => {
  const f = await fixture(t, { state: { issue: (market, body, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('Timed out')))) } });
  await f.view.click('Generate browser setup'); assert.equal(f.state.writes.length, 1);
  assert.equal(f.props.navigationGuard.current(), false); await f.advance(20000);
  assert.equal(f.state.writes[0].signal.aborted, true); assert.equal(f.state.reads.length, 2); assert.equal(f.state.writes.length, 1); assert.match(f.view.text(), /may have been created/);
});

test('inactive hidden containers clear setup and polls; late market responses are ignored', async t => {
  const delayed = deferred(), f = await fixture(t);
  await f.view.click('Generate browser setup'); assert.ok(f.secret());
  f.props.active = false; await f.view.flush(); assert.equal(f.secret(), undefined); assert.equal(f.view.text(), '');
  await f.advance(120000); assert.equal(f.state.reads.length, 1);
  f.state.read = () => delayed.promise; f.props.active = true; await f.view.flush(); const old = f.state.reads.at(-1);
  f.props.market = 'CD'; f.props.profile = profile('CD'); f.state.read = null; f.state.saved = status('CD'); await f.view.flush();
  delayed.resolve(issued('RW').configuration); await f.view.flush();
  assert.equal(old.signal.aborted, true); assert.match(f.view.text(), /CD_saved_operator/); assert.doesNotMatch(f.view.text(), /RW_saved_operator/); assert.equal(f.secret(), undefined);
});

test('late issuance after leaving the panel cannot reveal a secret or update the next market', async t => {
  const pending = deferred(), f = await fixture(t, { state: { issue: () => pending.promise } }); await f.view.click('Generate browser setup');
  f.props.active = false; await f.view.flush(); pending.resolve(issued()); await f.view.flush(); assert.equal(f.secret(), undefined);
  f.props.active = true; f.props.market = 'CD'; f.props.profile = profile('CD'); f.state.saved = status('CD'); await f.view.flush();
  assert.equal(f.secret(), undefined); assert.match(f.view.text(), /CD_saved_operator/);
});

test('401 and 403 clear one-time state and stop polling; expiry follows the existing logout handler', async t => {
  for (const status of [401, 403]) await t.test(String(status), async t => {
    const f = await fixture(t); await f.view.click('Generate browser setup'); f.state.readError = failure(status);
    await f.view.click('Refresh status'); assert.equal(f.secret(), undefined); assert.equal(f.view.button('Replace browser setup').disabled, true); assert.match(f.view.text(), /Access denied/);
    const reads = f.state.reads.length; await f.advance(300000); assert.equal(f.state.reads.length, reads); assert.equal(f.state.expired, status === 401 ? 1 : 0);
  });
});

test('backend unavailable, malformed status and unknown result codes leave other controls usable', async t => {
  for (const readError of [failure(404), null]) await t.test(readError ? '404' : 'unknown result', async t => {
    const f = await fixture(t, { state: { readError, saved: status('RW', { lastResult: 'FUTURE_RESULT' }) } });
    if (readError) { assert.match(f.view.text(), /20270160_osmose_browser_token_sync.sql/); assert.equal(f.view.button('Generate browser setup').disabled, true); }
    else { assert.match(f.view.text(), /Unknown sync status/); assert.match(f.facts(), /FUTURE_RESULT/); }
    assert.equal(f.view.button('Open manual JWT editor').disabled, undefined);
  });
});

test('foreground polling waits for responses, backs off, respects Retry-After and stops persistent failures', async t => {
  const f = await fixture(t); await f.hidden(true); await f.advance(90000); assert.equal(f.state.reads.length, 1);
  await f.hidden(false); await f.advance(30000); assert.equal(f.state.reads.length, 2);
  f.state.readError = Object.assign(failure(503), { retryAfterSeconds: 120 }); await f.advance(30000); assert.equal(f.state.reads.length, 3);
  await f.advance(119000); assert.equal(f.state.reads.length, 3); await f.advance(1000); assert.equal(f.state.reads.length, 4);
  await f.advance(120000); assert.equal(f.state.reads.length, 5); assert.match(f.view.text(), /Automatic checks paused/);
  await f.advance(600000); assert.equal(f.state.reads.length, 5); assert.equal(f.state.writes.length, 0);
});

test('first-sync watch stops after twelve foreground reads and never treats enabled/copy as installation proof', async t => {
  const f = await fixture(t); await f.view.click('Generate browser setup'); await f.advance(60000);
  assert.equal(f.state.reads.length, 13); assert.match(f.view.text(), /Automatic checks paused/); assert.match(f.view.text(), /does not confirm installation/); assert.ok(f.secret());
  await f.advance(300000); assert.equal(f.state.reads.length, 13); assert.equal(f.state.writes.length, 1);
});

test('accepted current-key sync refreshes the saved credential summary without replacing the open secret', async t => {
  const f = await fixture(t); await f.view.click('Generate browser setup'); const setup = f.secret().props.value;
  f.state.saved = { ...issued().configuration, lastResult: 'ROTATED', lastSyncedAt: '2026-12-01T12:00:04Z', credentialExpiresAt: '2026-12-01T20:00:00Z' };
  await f.advance(5000); assert.equal(f.state.refreshes, 1); assert.match(f.view.text(), /Token updated/); assert.equal(f.secret().props.value, setup);
  assert.equal([...f.timers.values()].some(timer => timer.delay === 5000), false);
});

test('another administrator replacing/revoking the key erases the old secret while keeping an explanatory dialog open', async t => {
  const f = await fixture(t); await f.view.click('Generate browser setup');
  f.state.saved = status('RW', { version: 9, lastResult: 'REVOKED' }); await f.view.click('Refresh status');
  assert.equal(f.secret(), undefined); assert.match(f.view.text(), /This setup was replaced or revoked/);
  assert.ok(f.view.button('Done')); assert.equal(f.view.button('Generate browser setup').disabled, true);
  await f.view.click('Done'); assert.equal(f.view.button('Generate browser setup').disabled, false); assert.equal(f.state.writes.length, 1);
});

test('French guidance, historical evidence and expired checking lease never invent an online state', async t => {
  const f = await fixture(t, { locale: 'fr', state: { saved: { ...issued().configuration, lastResult: 'RECEIVED', lastReceivedAt: '2026-12-01T11:59:00Z', lastSyncedAt: '2026-11-30T12:00:00Z', lastError: 'TOKEN_SYNC_REJECTED' } } });
  assert.match(f.view.text(), /Vérification du jeton/); assert.match(f.view.text(), /historique/); assert.match(f.view.text(), /30 secondes est écoulé/); assert.match(f.view.text(), /Vérifiez le marché/); assert.match(f.facts(), /UTC/);
  assert.doesNotMatch(f.view.text(), /hors ligne|en ligne|connecté actuellement/); assert.equal(f.view.button('Remplacer la configuration navigateur').disabled, false);
});
