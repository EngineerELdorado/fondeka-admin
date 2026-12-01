const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = (file, tag = '') => import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64')}#${tag}`);
const helpers = load('lib/osmose.js');
const css = { __esModule: true, default: {} };
const clone = value => structuredClone(value);
const profile = (market = 'RW') => ({ market, version: 3, credentialsPresent: false, credentialExpiresAt: null, credentialValid: false, lastCheckedAt: null, updatedAt: '2026-11-29T00:00:00Z', updatedBy: 'admin', settings: {
  enabled: false, accountOverrides: { '42': false }, userId: `${market}_OPERATOR`, distributorId: `${market}_DISTRIBUTOR`, regionId: '1', countryId: '2', saleDeviceId: 'OSMOSE', applicationName: 'MYOSMOSE', contextFilterIds: ['MYOSMOSEAV'], defaultMedia: 'BOU', paymentMeanId: 'MN', countryCode: market, providerCurrency: market === 'RW' ? 'RWF' : 'CDF', personIdLengths: market === 'RW' ? [8] : [], equipmentIdLengths: [14], timeZone: market === 'RW' ? 'Africa/Kigali' : 'Africa/Lubumbashi', futureSetting: 'retain-me'
} });
const jwt = seconds => `e30.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds })).toString('base64url')}.signature`;
const failure = (status, message = 'Server rejected this request') => Object.assign(new Error(message), { status });

async function fixture(t, kind = 'market', options = {}) {
  const h = await helpers, common = await compileComponent(path.join(root, 'components/osmose/Common.js'));
  const state = { resource: profile(options.market), writes: [], reads: [], checks: 0, rotations: [], mappings: [{ kind: 'OFFER', localCode: '83NW2EV|RWEVDD', providerProductIds: ['RWEVDD'], active: false }], mappingWrites: [], operation: { transaction_id: 5, market: 'RW', mode: 'OSMOSE', state: 'REVIEW', order_id: 'order-1', last_status: 'CREATED', next_attempt_at: null }, transactions: [], refetches: 0, ...options.state };
  const api = { osmose: {
    markets: async () => { state.reads.push('markets'); if (state.readError) throw state.readError; return clone([profile('RW'), profile('CD')]); },
    get: async market => { state.reads.push(market); if (state.readError) throw state.readError; if (state.readProfile) return state.readProfile(market); return clone(state.resource); },
    update: async (market, body) => { state.writes.push({ market, body: clone(body) }); if (state.saveError) throw state.saveError; if (state.save) return state.save(market, body); state.resource = { ...state.resource, ...body, version: body.version + 1 }; return clone(state.resource); },
    credentials: async (market, body) => { state.rotations.push({ market, body }); if (state.credentialError) throw state.credentialError; state.resource = { ...state.resource, version: state.resource.version + 1, credentialsPresent: true, credentialValid: true, credentialExpiresAt: new Date(Date.now() + 3600000).toISOString() }; return clone(state.resource); },
    check: async market => { state.checks++; if (state.checkError) throw state.checkError; return { market, available: true, simulated: state.simulated ?? true, provider: { saleDeviceId: 'OSMOSE' } }; },
    mappings: async market => { state.reads.push(`mappings:${market}`); if (state.readError) throw state.readError; return clone(state.mappings); },
    saveMapping: async (market, body) => { state.mappingWrites.push({ market, body: clone(body) }); if (state.saveError) throw state.saveError; state.mappings = [body]; return clone(body); },
    operation: async id => { state.reads.push(`operation:${id}`); if (state.readError) throw state.readError; if (state.readOperation) return state.readOperation(); return clone(state.operation); },
    refetch: async id => { state.refetches++; if (state.refetchError) throw state.refetchError; state.operation = { ...state.operation, next_attempt_at: new Date().toISOString() }; return { queued: true, operation: clone(state.operation) }; }
  }, transactions: { get: async id => { state.transactions.push(id); if (state.transactionError) throw state.transactionError; return { id, status: state.transactionStatus || 'MANUAL_INTERVENTION_REQUIRED', action: 'PAY_TV_SUBSCRIPTION' }; } } };
  const props = kind === 'market' ? { initial: clone(state.resource), active: true, onSaved: value => { state.received = value; } } : kind === 'mappings' ? { market: options.market || 'RW', active: true } : kind === 'operation' ? { transaction: { id: 5, action: 'PAY_TV_SUBSCRIPTION', status: 'MANUAL_INTERVENTION_REQUIRED' }, onTransaction: value => { state.receivedTransaction = value; } } : {};
  const filename = kind === 'market' || kind === 'settings' ? 'components/osmose/Settings.js' : kind === 'mappings' ? 'components/osmose/Mappings.js' : 'components/osmose/TransactionPanel.js';
  const view = await mountComponent(path.join(root, filename), { props, exportName: kind === 'market' ? 'MarketSettings' : kind === 'operation' ? 'TransactionOperation' : 'default', modules: hooks => ({
    '@/lib/api': { api }, '@/lib/osmose': h, '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en' }) }, '@/contexts/AuthContext': { useAuth: () => ({ session: { tokens: { accessToken: { payload: { 'cognito:groups': [options.role || 'SUPER_ADMIN'], sub: 'admin-1' } } } } }) },
    '@/components/RegulatorPresentation': { PresentationLink: 'a' }, './Common': common(hooks, { './Osmose.module.css': css }), './Mappings': { __esModule: true, default: 'mapping-editor' }, './CredentialReminders': { __esModule: true, default: 'credential-reminders' }, './BrowserTokenSync': { __esModule: true, default: 'browser-token-sync' }, './Osmose.module.css': css
  }) });
  t.after(() => view.unmount()); await view.flush();
  const field = name => view.nodes().find(node => node.props['aria-label'] === name);
  const change = async (name, value) => { if (name === 'Replacement JWT' && !field(name)) await view.click('Replace credential'); field(name).props.onChange({ target: { value, checked: value } }); await view.flush(); };
  const submit = async (index = 0) => { const form = kind === 'market' ? view.nodes().find(node => node.type === 'form' && node.props['data-osmose-form'] === (index === 1 ? 'settings' : 'credentials')) : view.nodes().filter(node => node.type === 'form')[index]; await form.props.onSubmit({ preventDefault() {} }); await view.flush(); };
  return { state, view, props, field, change, submit };
}

test('OSMOSE API uses scoped URLs, configured base, bearer/no-store, and preserves inquiry conflicts and Retry-After', async t => {
  const old = global.fetch, base = process.env.NEXT_PUBLIC_ADMIN_API_BASE;
  t.after(() => { global.fetch = old; if (base == null) delete process.env.NEXT_PUBLIC_ADMIN_API_BASE; else process.env.NEXT_PUBLIC_ADMIN_API_BASE = base; });
  process.env.NEXT_PUBLIC_ADMIN_API_BASE = 'https://test.example/admin-api/';
  const { api } = await load('lib/api.js', 'osmose'); api.setAuthToken('test-admin');
  const calls = []; global.fetch = async (url, init) => { calls.push({ url, ...init }); return Response.json({}); };
  for (const market of ['RW', 'CD']) {
    await api.osmose.get(market); await api.osmose.update(market, { version: 3, settings: profile(market).settings }); await api.osmose.credentials(market, { jwt: 'synthetic' }); await api.osmose.check(market); await api.osmose.mappings(market); await api.osmose.saveMapping(market, { kind: 'OPTION', localCode: 'PVRDD', providerProductIds: [], active: false });
  }
  await api.osmose.markets(); await api.osmose.operation(5); await api.osmose.refetch(5);
  assert.equal(calls.every(call => call.url.startsWith('https://test.example/admin-api/osmose/') && call.cache === 'no-store' && call.headers.Authorization === 'Bearer test-admin'), true);
  assert.equal(calls.filter(call => call.url.includes('/markets/CD')).length, 6);
  assert.equal(calls[3].body, undefined); assert.equal(calls.at(-1).body, undefined);
  assert.equal(JSON.parse(calls[5].body).active, false); assert.deepEqual(JSON.parse(calls[5].body).providerProductIds, []);
  global.fetch = async () => Response.json({ queued: false, operation: { mode: 'MANUAL' } }, { status: 409 });
  await assert.rejects(api.osmose.refetch(5), err => err.status === 409 && err.data.queued === false);
  global.fetch = async () => Response.json({ message: 'Wait' }, { status: 429, headers: { 'Retry-After': '7' } });
  await assert.rejects(api.osmose.check('RW'), err => err.retryAfterSeconds === 7);
  global.fetch = async () => new Response(null, { status: 401 });
  await assert.rejects(api.osmose.get('CD'), err => err.status === 401);
});

test('OSMOSE allows admin and super-admin groups but excludes assistants and customers', async () => {
  const h = await helpers;
  for (const role of ['ASSISTANT', 'STAFF', 'CUSTOMER']) assert.equal(h.osmoseAccess({ tokens: { accessToken: { payload: { groups: role } } } }), false);
  assert.equal(h.osmoseAccess(null), false);
  assert.equal(h.osmoseAccess({ tokens: { accessToken: { payload: { groups: 'ADMIN' } } } }), true);
  assert.equal(h.osmoseAccess({ tokens: { idToken: { payload: { groups: 'ADMIN, super_admin' } } } }), true);
});

test('settings validate market, drafts and disjoint identifiers without borrowing Rwanda defaults', async () => {
  const h = await helpers, cd = profile('CD');
  assert.equal(h.osmoseSettingsPayload(cd, cd.settings).settings.personIdLengths.length, 0);
  const blank = { ...cd.settings, userId: '', personIdLengths: [], equipmentIdLengths: [] };
  assert.doesNotThrow(() => h.osmoseSettingsPayload(cd, blank));
  assert.throws(() => h.osmoseSettingsPayload(cd, { ...blank, accountOverrides: { '1': true } }), /Complete/);
  assert.throws(() => h.osmoseSettingsPayload(cd, { ...cd.settings, personIdLengths: [14] }), /overlap/);
  assert.throws(() => h.osmoseProfile(profile('RW'), 'CD'));
  assert.equal(h.osmoseAccountId('9223372036854775807'), '9223372036854775807');
  assert.throws(() => h.osmoseAccountId('9223372036854775808'));
});

test('JWT validation enforces raw format and lifetime without echoing secrets', async () => {
  const h = await helpers;
  const token = jwt(3600);
  for (const value of ['Bearer ' + token, `  Bearer ${token}  `, token.replace('.', '. '), token.replace('.', '.\n'), jwt(30), jwt(90000), 'bad-token', ' \t\r\n ', null]) assert.throws(() => h.osmoseJwt(value));
  for (const value of [` ${token} `, `\t\r\n${token}\r\n\t`, `\u00a0${token}\u00a0`]) assert.deepEqual(h.osmoseJwt(value), { jwt: token });
  assert.equal(h.osmoseJwt(jwt(3600)).jwt.split('.').length, 3);
  assert.equal(h.osmoseError(new Error('Failed e30.c2VjcmV0.signature')), 'Failed [redacted]');
});

test('opening market form performs no mutation; saving includes every setting and retains false and future fields', async t => {
  const f = await fixture(t, 'market', { market: 'CD' });
  assert.deepEqual(f.state.writes, []); assert.equal(f.field('personIdLengths').props.value, '');
  await f.change('Market default', 'true'); await f.submit(1);
  assert.equal(f.state.writes[0].market, 'CD'); assert.equal(f.state.writes[0].body.version, 3);
  assert.deepEqual(f.state.writes[0].body.settings, { ...profile('CD').settings, enabled: true });
  assert.match(f.view.text(), /Market settings saved/); assert.equal(f.view.button('Save market settings').disabled, true);
});

test('account choices preserve false, remove inheritance and warn that default-off retains true overrides', async t => {
  const f = await fixture(t);
  await f.change('Account ID', '9223372036854775807'); await f.change('New account decision', 'true'); await f.view.click('Apply to draft');
  assert.match(f.view.text(), /still enable OSMOSE/);
  await f.change('Account 42 decision', ''); await f.submit(1);
  assert.deepEqual(f.state.writes[0].body.settings.accountOverrides, { '9223372036854775807': true });
  await f.view.click('Remove'); await f.submit(1);
  assert.deepEqual(f.state.writes[1].body.settings.accountOverrides, {});
});

test('stale settings retain draft, load and compare latest before a deliberate new save', async t => {
  const f = await fixture(t); await f.change('Market default', 'true');
  f.state.saveError = failure(409); f.state.resource.version = 9; f.state.resource.settings.distributorId = 'OTHER_ADMIN_VALUE';
  await f.submit(1); await f.submit(1); assert.equal(f.state.writes.length, 1);
  assert.equal(f.field('Market default').props.value, 'true'); assert.match(f.view.text(), /Your draft is retained/);
  await f.view.click('Load latest settings for comparison');
  assert.match(f.view.text(), /OTHER_ADMIN_VALUE/); assert.equal(f.view.button('Save market settings').disabled, true);
  await f.view.click('I reviewed the changes · keep my draft'); f.state.saveError = null; await f.submit(1);
  assert.equal(f.state.writes[1].body.version, 9); assert.equal(f.state.writes[1].body.settings.enabled, true);
});

test('unknown save outcome and invalid success do not report success or allow blind resubmission', async t => {
  const f = await fixture(t); await f.change('Market default', 'true');
  f.state.save = () => profile(); await f.submit(1); await f.submit(1);
  assert.equal(f.state.writes.length, 1); assert.match(f.view.text(), /could not be verified/); assert.doesNotMatch(f.view.text(), /Market settings saved/);
});

test('JWT rotation is independent, clears input/check and updates shared version while keeping a settings draft', async t => {
  const f = await fixture(t); await f.view.click('Check provider access'); assert.match(f.view.text(), /Simulated access check/);
  const token = jwt(3600);
  await f.change('Market default', 'true'); await f.change('Replacement JWT', ` \t${token}\n `); await f.submit(0);
  assert.equal(f.state.rotations[0].market, 'RW'); assert.equal(f.state.writes.length, 0);
  assert.deepEqual(f.state.rotations[0].body, { jwt: token });
  assert.equal(f.field('Replacement JWT'), undefined); assert.doesNotMatch(f.view.text(), /Simulated access check/);
  assert.equal(f.field('Market default').props.value, 'true'); assert.equal(f.view.button('Save market settings').disabled, true);
  assert.match(f.view.text(), /Review before saving/);
});

test('leaving a market clears JWT while preserving settings draft and credential errors retain correction controls', async t => {
  const f = await fixture(t); await f.change('userId', 'DRAFT_ID'); await f.change('Replacement JWT', jwt(3600));
  f.props.active = false; await f.view.flush();
  assert.equal(f.field('Replacement JWT'), undefined); assert.equal(f.field('userId').props.value, 'DRAFT_ID');
  f.props.active = true; await f.view.flush(); await f.change('Replacement JWT', jwt(3600)); f.state.credentialError = failure(400, 'Token has expired'); await f.submit(0);
  assert.match(f.view.text(), /Token has expired/); assert.equal(f.field('Replacement JWT').props.disabled, false);
});

test('check throttling honors Retry-After; provider failure is not success and settings remain editable', async t => {
  const f = await fixture(t); f.state.checkError = Object.assign(failure(429, 'Wait'), { retryAfterSeconds: 10 });
  await f.view.click('Check provider access'); assert.equal(f.state.checks, 1); assert.match(f.view.text(), /Wait 1[01]s/);
  assert.equal(f.view.nodes().find(node => node.type === 'button' && /Wait/.test(node.props.children)).props.disabled, true);
  const g = await fixture(t); g.state.checkError = failure(502, 'Check failed'); await g.view.click('Check provider access');
  assert.match(g.view.text(), /Check failed/); assert.doesNotMatch(g.view.text(), /succeeded/); assert.equal(g.field('userId').props.disabled, undefined);
});

test('market selector keeps two separate editors mounted and hides inactive market; unavailable API is explicit', async t => {
  const f = await fixture(t, 'settings');
  assert.deepEqual(f.state.reads, ['markets']); assert.equal(f.view.nodes().filter(node => node.props.initial?.market).length, 2);
  await f.view.click('RWRwandaRWF');
  assert.equal(f.view.nodes().find(node => node.props.initial?.market === 'RW').props.active, true);
  assert.equal(f.view.nodes().find(node => node.props.initial?.market === 'CD').props.active, false);
  const g = await fixture(t, 'settings', { state: { readError: failure(404) } }); assert.match(g.view.text(), /unavailable on this backend/); assert.doesNotMatch(g.view.text(), /Saved market/);
});

test('mapping edits preserve full legacy code, inactive state, one-resource PUT and refetch list', async t => {
  const f = await fixture(t, 'mappings', { market: 'CD' }); await f.view.click('Edit');
  assert.equal(f.field('Local code').props.value, '83NW2EV|RWEVDD'); assert.equal(f.field('Mapping active').props.checked, false);
  await f.change('Provider product IDs', 'EVDD'); await f.submit();
  assert.deepEqual(f.state.mappingWrites, [{ market: 'CD', body: { kind: 'OFFER', localCode: '83NW2EV|RWEVDD', providerProductIds: ['EVDD'], active: false } }]);
  assert.deepEqual(f.state.reads, ['mappings:CD', 'mappings:CD']); assert.match(f.view.text(), /Translation saved/);
});

test('new mappings start inactive and no-option arrays require a verified free choice; absent mappings stay manual', async t => {
  const f = await fixture(t, 'mappings', { state: { mappings: [] } }); assert.match(f.view.text(), /Missing mappings retain manual/);
  await f.view.click('Add translation'); await f.change('Mapping kind', 'OPTION'); await f.change('Local code', 'PVRDD'); await f.submit(); assert.equal(f.state.mappingWrites.length, 0);
  await f.change('Confirmed zero-price no-option choice', true); await f.submit();
  assert.deepEqual(f.state.mappingWrites[0].body, { kind: 'OPTION', localCode: 'PVRDD', providerProductIds: [], active: false });
});

test('transaction manual mode is a normal state with no provider action or automatic checks', async t => {
  const f = await fixture(t, 'operation', { state: { operation: { mode: 'MANUAL' } } });
  assert.match(f.view.text(), /Manual handling/); assert.equal(f.state.refetches, 0); assert.deepEqual(f.state.transactions, []);
  assert.equal(f.view.nodes().some(node => node.type === 'button' && node.props.children === 'Check provider status'), false);
});

test('known order inquiry queues once, refreshes real transaction and does not claim completion', async t => {
  const f = await fixture(t, 'operation'); await f.view.click('Check provider status');
  assert.equal(f.state.refetches, 1); assert.match(f.view.text(), /inquiry queued/); assert.match(f.view.text(), /not a completed subscription/);
  assert.equal(f.state.receivedTransaction.status, 'MANUAL_INTERVENTION_REQUIRED'); assert.equal(f.state.transactions.length, 2);
  assert.equal(f.view.nodes().find(node => node.type === 'button' && /Wait/.test(String(node.props.children))).props.disabled, true);
});

test('unknown order and non-eligible worker states offer no renewal retry', async t => {
  const f = await fixture(t, 'operation', { state: { operation: { transaction_id: 5, market: 'CD', mode: 'OSMOSE', state: 'SUBMITTING', order_id: null } } });
  assert.match(f.view.text(), /Reconcile the provider outcome manually/);
  assert.equal(f.view.nodes().some(node => node.type === 'button' && node.props.children === 'Check provider status'), false);
});

test('409 inquiry is a non-queue result, refreshes instead of posting again; read errors pause polling', async t => {
  const f = await fixture(t, 'operation'); f.state.refetchError = Object.assign(failure(409), { data: { queued: false, operation: f.state.operation } });
  await f.view.click('Check provider status'); assert.equal(f.state.refetches, 1); assert.match(f.view.text(), /No inquiry was queued/); assert.doesNotMatch(f.view.text(), /inquiry queued/);
  const g = await fixture(t, 'operation', { state: { readError: failure(404) } }); assert.match(g.view.text(), /unavailable on this backend/);
});

test('operation panel ignores late responses after leaving and refuses mismatched transaction identity', async t => {
  const f = await fixture(t, 'operation'); let resolve;
  f.state.readOperation = () => new Promise(done => { resolve = done; });
  const pending = f.view.click('Refresh fulfillment'); await Promise.resolve(); f.view.unmount(); const count = f.state.transactions.length; resolve(f.state.operation); await pending;
  assert.equal(f.state.transactions.length, count);
  const g = await fixture(t, 'operation', { state: { operation: { transaction_id: 99, market: 'RW', mode: 'OSMOSE', state: 'INQUIRY' } } }); assert.match(g.view.text(), /could not be verified/);
});

function pollClock(t) {
  const saved = { setTimeout: global.setTimeout, clearTimeout: global.clearTimeout, document: global.document };
  const timers = new Map(); let number = 0, changed;
  global.setTimeout = (fn, delay) => { const key = ++number; timers.set(key, { fn, delay }); return key; };
  global.clearTimeout = key => timers.delete(key);
  global.document = { visibilityState: 'visible', addEventListener: (_name, fn) => { changed = fn; }, removeEventListener: () => {} };
  t.after(() => { global.setTimeout = saved.setTimeout; global.clearTimeout = saved.clearTimeout; if (saved.document === undefined) delete global.document; else global.document = saved.document; });
  return { timers, async next(view) { const [key, timer] = [...timers.entries()][0] || []; assert.ok(timer); timers.delete(key); timer.fn(); await view.flush(); }, async visibility(value, view) { global.document.visibilityState = value; changed(); await view.flush(); } };
}

test('polling waits for each response, pauses hidden tabs, stops after eight reads, and cancels on exit', async t => {
  const time = pollClock(t), f = await fixture(t, 'operation', { state: { operation: { transaction_id: 5, market: 'RW', mode: 'OSMOSE', state: 'INQUIRY', order_id: 'order-1' } } });
  assert.equal(f.state.reads.length, 1); assert.equal(time.timers.size, 1);
  await time.visibility('hidden', f.view); assert.equal(time.timers.size, 0);
  await time.visibility('visible', f.view); assert.equal(time.timers.size, 1);
  let resolve; f.state.readOperation = () => new Promise(done => { resolve = done; });
  await time.next(f.view); assert.equal(time.timers.size, 0); await f.view.click('Refreshing…'); assert.equal(f.state.reads.length, 2);
  resolve(f.state.operation); await f.view.flush(); f.state.readOperation = null;
  for (let i = 0; i < 6; i++) await time.next(f.view);
  assert.equal(f.state.reads.length, 8); assert.equal(time.timers.size, 0); assert.match(f.view.text(), /Automatic checks paused/);
  await f.view.click('Refresh fulfillment'); assert.equal(time.timers.size, 1);
  f.view.unmount(); assert.equal(time.timers.size, 0);
});

test('read errors and financial terminal status stop automatic checks without submitting any provider action', async t => {
  const time = pollClock(t), f = await fixture(t, 'operation', { state: { operation: { transaction_id: 5, market: 'CD', mode: 'OSMOSE', state: 'INQUIRY', order_id: 'order-1' } } });
  f.state.transactionStatus = 'COMPLETED'; await time.next(f.view); assert.equal(time.timers.size, 0); assert.equal(f.state.refetches, 0);
  const g = await fixture(t, 'operation', { state: { operation: { transaction_id: 5, market: 'CD', mode: 'OSMOSE', state: 'INQUIRY', order_id: 'order-1' } } });
  g.state.readError = failure(502); await time.next(g.view); assert.equal(time.timers.size, 0); assert.match(g.view.text(), /Automatic checks paused/);
});

test('direct settings route admits admins and super admins and denies other roles', async t => {
  const h = await helpers;
  for (const role of ['ADMIN', 'ASSISTANT', 'STAFF', 'CUSTOMER', 'SUPER_ADMIN']) {
    const view = await mountComponent(path.join(root, 'app/(dashboard)/dashboard/bills/osmose/page.js'), { modules: {
      '@/lib/osmose': h, '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'en' }) },
      '@/contexts/AuthContext': { useAuth: () => ({ session: { tokens: { accessToken: { payload: { sub: 'admin-1', groups: role } } } } }) },
      '@/components/osmose/Settings': { __esModule: true, default: 'osmose-settings' }
    } });
    t.after(() => view.unmount()); assert.equal(view.nodes().some(node => node.type === 'osmose-settings'), ['ADMIN', 'SUPER_ADMIN'].includes(role));
  }
});


test('overview keeps technical sections out of view and opens credential entry only on request', async t => {
  const f = await fixture(t);
  const panels = () => f.view.nodes().filter(node => node.props.role === 'tabpanel');
  assert.equal(panels().find(node => node.props.id === 'RW-panel-overview').props.hidden, false);
  assert.equal(panels().filter(node => node.props.hidden).length, 3);
  assert.equal(f.field('Replacement JWT'), undefined);
  assert.equal(f.view.nodes().find(node => node.type === 'mapping-editor').props.active, false);
  assert.equal(f.view.nodes().find(node => node.type === 'footer').props.hidden, true);
  await f.view.click('Replace credential'); assert.equal(f.field('Replacement JWT').props.type, 'password');
  await f.view.click('Cancel replacement'); assert.equal(f.field('Replacement JWT'), undefined);
  assert.equal(f.state.rotations.length, 0); assert.equal(f.state.checks, 0);
});

test('tabs retain settings and mapping drafts while leaving overview clears credential input', async t => {
  const f = await fixture(t); await f.change('Market default', 'true'); await f.change('Replacement JWT', jwt(3600));
  await f.view.click('Accounts1'); assert.equal(f.field('Replacement JWT'), undefined);
  await f.view.click('Remove'); await f.view.click('Provider settings'); await f.change('userId', 'REVIEWED_ID');
  await f.view.click('Catalogue'); assert.equal(f.view.nodes().find(node => node.type === 'mapping-editor').props.active, true);
  await f.view.click('Overview'); assert.equal(f.view.nodes().find(node => node.type === 'mapping-editor').props.active, false);
  assert.equal(f.field('Market default').props.value, 'true'); assert.equal(f.field('userId').props.value, 'REVIEWED_ID');
  assert.equal(f.view.nodes().find(node => node.type === 'footer').props.hidden, false);
  await f.submit(1);
  assert.deepEqual(f.state.writes[0].body.settings.accountOverrides, {}); assert.equal(f.state.writes[0].body.settings.userId, 'REVIEWED_ID');
});

test('browser sync refreshes the saved credential summary and requires review without overwriting provider or automation drafts', async t => {
  const f = await fixture(t); await f.change('Market default', 'true'); await f.change('userId', 'DRAFT_OPERATOR');
  const panel = () => f.view.nodes().find(node => node.type === 'browser-token-sync');
  f.state.resource = { ...f.state.resource, version: 12, credentialsPresent: true, credentialValid: true, credentialExpiresAt: new Date(Date.now() + 7200000).toISOString() };
  panel().props.onCredentialSync(); await f.view.flush();
  assert.deepEqual(f.state.reads, ['RW']); assert.equal(panel().props.profile.version, 12);
  assert.equal(panel().props.profile.settings.userId, 'RW_OPERATOR');
  assert.equal(f.field('userId').props.value, 'DRAFT_OPERATOR'); assert.equal(f.field('Market default').props.value, 'true');
  assert.equal(f.view.button('Save market settings').disabled, true); assert.match(f.view.text(), /Review before saving again/);
  await f.view.click('I reviewed the changes · keep my draft'); await f.submit(1);
  assert.equal(f.state.writes[0].body.version, 12); assert.equal(f.state.writes[0].body.settings.userId, 'DRAFT_OPERATOR');
});

test('a settings draft started during the background credential read is preserved using its latest state', async t => {
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  const f = await fixture(t, 'market', { state: { readProfile: () => pending } });
  f.view.nodes().find(node => node.type === 'browser-token-sync').props.onCredentialSync(); await f.view.flush();
  await f.change('userId', 'EDITED_DURING_READ');
  resolve({ ...f.state.resource, version: 22 }); await f.view.flush();
  assert.equal(f.field('userId').props.value, 'EDITED_DURING_READ'); assert.equal(f.view.button('Save market settings').disabled, true);
});

test('the sync secret navigation guard protects market and section changes, including keyboard navigation', async t => {
  const f = await fixture(t), sync = () => f.view.nodes().find(node => node.type === 'browser-token-sync');
  sync().props.navigationGuard.current = () => false;
  await f.view.click('Catalogue'); assert.equal(sync().props.active, true);
  const selected = f.view.nodes().find(node => node.props.role === 'tab' && node.props['aria-selected']);
  selected.props.onKeyDown({ key: 'End', preventDefault() {}, currentTarget: {} }); await f.view.flush(); assert.equal(sync().props.active, true);
  sync().props.navigationGuard.current = () => true; await f.view.click('Catalogue'); assert.equal(sync().props.active, false);
  const g = await fixture(t, 'settings');
  const rw = () => g.view.nodes().find(node => node.props.initial?.market === 'RW');
  rw().props.navigationGuards.current.CD = () => false; await g.view.click('RWRwandaRWF'); assert.equal(rw().props.active, false);
  rw().props.navigationGuards.current.CD = () => true; await g.view.click('RWRwandaRWF'); assert.equal(rw().props.active, true);
});

test('section tabs support arrow, home and end keys with matching panel and focus', async t => {
  const f = await fixture(t); let focused, prevented = 0;
  const key = async name => {
    const tab = f.view.nodes().find(node => node.props.role === 'tab' && node.props['aria-selected']);
    tab.props.onKeyDown({ key: name, preventDefault: () => prevented++, currentTarget: { parentElement: { querySelector: selector => ({ focus: () => { focused = selector; } }) } } });
    await f.view.flush();
  };
  await key('ArrowRight'); assert.equal(f.view.nodes().find(node => node.props.id === 'RW-panel-accounts').props.hidden, false); assert.match(focused, /RW-tab-accounts/);
  await key('End'); assert.equal(f.view.nodes().find(node => node.props.id === 'RW-panel-provider').props.hidden, false);
  await key('Home'); assert.equal(f.view.nodes().find(node => node.props.id === 'RW-panel-overview').props.hidden, false); assert.equal(prevented, 3);
});


test('credential expiry uses exact boundaries and never expires early or invents a timer', async () => {
  const h = await helpers, now = Date.UTC(2026, 10, 29, 12), base = { credentialsPresent: true, credentialValid: true };
  const expires = ms => h.osmoseCredentialExpiry({ ...base, credentialExpiresAt: new Date(now + ms).toISOString() }, now);
  assert.deepEqual(expires(7200001), { state: 'normal', tone: 'normal', seconds: 7201, clock: '02:00:01' });
  assert.equal(expires(7200000).state, 'warning'); assert.equal(expires(900001).state, 'warning');
  assert.equal(expires(900000).state, 'critical'); assert.equal(expires(1).clock, '00:00:01'); assert.equal(expires(1).state, 'critical');
  assert.equal(expires(0).state, 'expired'); assert.equal(expires(-10000).clock, '00:00:00');
  assert.equal(h.osmoseCredentialExpiry({ ...base, credentialsPresent: false, credentialExpiresAt: new Date(now + 1000).toISOString() }, now).clock, null);
  assert.equal(h.osmoseCredentialExpiry({ ...base, credentialExpiresAt: 'bad-date' }, now).state, 'unknown');
  assert.equal(h.osmoseCredentialExpiry({ ...base, credentialValid: false, credentialExpiresAt: new Date(now + 3600000).toISOString() }, now).state, 'rejected');
});

function expiryClock(t) {
  const saved = { now: Date.now, setInterval: global.setInterval, clearInterval: global.clearInterval, document: global.document };
  const time = { now: Date.UTC(2026, 10, 29, 12) }, intervals = new Map(), listeners = new Set();
  Date.now = () => time.now;
  global.setInterval = callback => { const id = {}; intervals.set(id, callback); return id; };
  global.clearInterval = id => intervals.delete(id);
  global.document = { addEventListener: (_event, fn) => listeners.add(fn), removeEventListener: (_event, fn) => listeners.delete(fn) };
  t.after(() => { Date.now = saved.now; global.setInterval = saved.setInterval; global.clearInterval = saved.clearInterval; if (saved.document === undefined) delete global.document; else global.document = saved.document; });
  return { time, intervals, async tick(view) { [...intervals.values()].forEach(fn => fn()); await view.flush(); }, async resume(view) { [...listeners].forEach(fn => fn()); await view.flush(); } };
}

test('visible countdown ticks through warning, critical and expired without any API request', async t => {
  const clock = expiryClock(t), deadline = clock.time.now + 7201000;
  const resource = { ...profile(), credentialsPresent: true, credentialValid: true, credentialExpiresAt: new Date(deadline).toISOString() };
  const f = await fixture(t, 'market', { state: { resource } });
  const signal = () => f.view.nodes().find(node => node.props['data-expiry-state']);
  const timer = () => f.view.nodes().find(node => node.props.role === 'timer');
  assert.equal(timer().props.children, '02:00:01'); assert.equal(timer().props['aria-live'], 'off');
  clock.time.now += 2000; await clock.tick(f.view); assert.equal(signal().props['data-expiry-state'], 'warning'); assert.equal(timer().props.children, '01:59:59');
  clock.time.now = deadline - 900000; await clock.tick(f.view); assert.equal(signal().props['data-expiry-state'], 'critical'); assert.match(f.view.text(), /Replace now/);
  clock.time.now = deadline; await clock.tick(f.view); assert.equal(signal().props['data-expiry-state'], 'expired'); assert.equal(timer().props.children, '00:00:00');
  await f.view.click('Accounts1'); assert.equal(signal().props['data-expiry-state'], 'expired');
  assert.equal(f.state.reads.length, 0); assert.equal(f.state.writes.length, 0); assert.equal(f.state.checks, 0);
  f.view.unmount(); assert.equal(clock.intervals.size, 0);
});

test('timer catches up after tab suspension and credential replacement uses returned expiry', async t => {
  const clock = expiryClock(t), deadline = clock.time.now + 180000;
  const f = await fixture(t, 'market', { state: { resource: { ...profile(), credentialsPresent: true, credentialValid: true, credentialExpiresAt: new Date(deadline).toISOString() } } });
  clock.time.now = deadline + 1000; await clock.resume(f.view);
  assert.equal(f.view.nodes().find(node => node.props['data-expiry-state']).props['data-expiry-state'], 'expired');
  await f.view.click('Provider settings'); await f.view.click('Replace credential');
  assert.equal(f.view.nodes().find(node => node.props.id === 'RW-panel-overview').props.hidden, false);
  await f.change('Replacement JWT', jwt(3600)); await f.submit(0);
  assert.equal(f.view.nodes().find(node => node.props.role === 'timer').props.children, '01:00:00');
  assert.equal(f.view.nodes().find(node => node.props['data-expiry-state']).props['data-expiry-state'], 'warning');
  assert.equal(f.state.rotations.length, 1); assert.equal(f.state.writes.length, 0);
  f.view.unmount(); assert.equal(clock.intervals.size, 0);
});

test('French expiry signal handles missing dates without a misleading zero countdown', async t => {
  const f = await fixture(t, 'market', { locale: 'fr', state: { resource: { ...profile(), credentialsPresent: true, credentialValid: true, credentialExpiresAt: null } } });
  assert.match(f.view.text(), /Expiration du JWT/); assert.match(f.view.text(), /Expiration inconnue/);
  assert.equal(f.view.nodes().some(node => node.props.role === 'timer'), false);
});

test('JWT expiry displays browser-local dates across offsets and daylight saving, preserving the original instant', async t => {
  const previousZone = process.env.TZ;
  t.after(() => { if (previousZone == null) delete process.env.TZ; else process.env.TZ = previousZone; });
  const compile = await compileComponent(path.join(root, 'components/osmose/Common.js'));
  const { osmoseDate } = compile(require('react'), { './Osmose.module.css': css });
  const cases = [
    ['Europe/Luxembourg', '2026-11-29T00:30:00Z', /01:30:00/, /29 nov/],
    ['Europe/Luxembourg', '2026-07-01T00:30:00Z', /02:30:00/, /1 juil/],
    ['America/New_York', '2026-11-29T00:30:00Z', /19:30:00/, /28 nov/],
    ['Africa/Kigali', '2026-11-29T00:30:00Z', /02:30:00/, /29 nov/]
  ];
  for (const [zone, instant, time, date] of cases) {
    process.env.TZ = zone;
    const text = osmoseDate(instant, 'fr', 'local');
    assert.match(text, time); assert.match(text, date); assert.ok(text.endsWith(` · ${zone}`));
    assert.match(osmoseDate(instant, 'fr'), /00:30:00 UTC$/, 'Existing operational timestamps retain UTC.');
  }
  process.env.TZ = 'America/New_York';
  const resource = { ...profile(), credentialsPresent: true, credentialValid: true, credentialExpiresAt: '2026-11-29T00:30:00Z' };
  const f = await fixture(t, 'market', { locale: 'fr', state: { resource } });
  const date = f.view.nodes().find(node => node.type === 'time');
  assert.equal(date.props.dateTime, resource.credentialExpiresAt);
  assert.match(date.props.children, /28 nov.*19:30:00.*America\/New_York/);
  assert.match(f.view.text(), /Heure locale/);
  assert.equal(osmoseDate(null, 'en', 'local'), '—');
});
