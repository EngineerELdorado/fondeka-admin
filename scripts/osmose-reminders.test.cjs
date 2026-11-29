const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = (file, tag = '') => import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64')}#${tag}`);
const helpers = load('lib/osmose.js');
const css = { __esModule: true, default: {} };
const copy = value => structuredClone(value);
const policy = (market = 'RW') => ({ market, version: 17, enabled: true, leadTimeMinutes: 23, emails: ['operations@example.test'], updatedAt: '2026-11-29T12:00:00Z', updatedBy: 'admin-1' });
const error = (status, message = 'Server rejected reminder settings') => Object.assign(new Error(message), { status });
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

async function fixture(t, options = {}) {
  const h = await helpers, common = await compileComponent(path.join(root, 'components/osmose/Common.js'));
  const props = { market: options.market || 'RW', active: options.active ?? true };
  const state = { saved: policy(props.market), reads: [], writes: [], ...options.state };
  const api = { osmose: {
    credentialReminders: async market => { state.reads.push(market); if (state.readError) throw state.readError; if (state.read) return state.read(market); return copy(state.saved); },
    updateCredentialReminders: async (market, body) => { state.writes.push({ market, body: copy(body) }); if (state.writeError) throw state.writeError; if (state.write) return state.write(market, body); state.saved = { ...state.saved, ...body, version: body.version + 1 }; return copy(state.saved); }
  } };
  const view = await mountComponent(path.join(root, 'components/osmose/CredentialReminders.js'), { props, modules: hooks => ({
    '@/lib/api': { api }, '@/lib/osmose': h, '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en' }) }, './Common': common(hooks, { './Osmose.module.css': css }), './Osmose.module.css': css
  }) });
  t.after(() => view.unmount()); await view.flush();
  const field = name => view.nodes().find(node => node.props['aria-label'] === name);
  const change = async (name, value) => { field(name).props.onChange({ target: { value, checked: value } }); await view.flush(); };
  const submit = async () => { await view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); await view.flush(); };
  return { props, state, view, field, change, submit };
}

test('reminder transport uses both scoped endpoints, configured prefix, bearer and no-store', async t => {
  const saved = { fetch: global.fetch, base: process.env.NEXT_PUBLIC_ADMIN_API_BASE, window: global.window };
  t.after(() => { global.fetch = saved.fetch; if (saved.base == null) delete process.env.NEXT_PUBLIC_ADMIN_API_BASE; else process.env.NEXT_PUBLIC_ADMIN_API_BASE = saved.base; if (saved.window == null) delete global.window; else global.window = saved.window; });
  process.env.NEXT_PUBLIC_ADMIN_API_BASE = 'https://api.example.test/admin-api/';
  const { api } = await load('lib/api.js', 'reminders'); api.setAuthToken('test-admin');
  const calls = [], events = []; global.window = { dispatchEvent: event => events.push(event) };
  global.fetch = async (url, init) => { calls.push({ url, ...init }); return Response.json(policy(url.includes('/CD/') ? 'CD' : 'RW')); };
  for (const market of ['RW', 'CD']) { await api.osmose.credentialReminders(market); await api.osmose.updateCredentialReminders(market, { version: 17, enabled: false, leadTimeMinutes: 10, emails: [] }); }
  assert.deepEqual(calls.map(call => call.url), ['RW', 'RW', 'CD', 'CD'].map(m => `https://api.example.test/admin-api/osmose/markets/${m}/credential-reminders`));
  for (const call of calls) { assert.equal(call.cache, 'no-store'); assert.equal(call.headers.Authorization, 'Bearer test-admin'); }
  assert.deepEqual(JSON.parse(calls[1].body), { version: 17, enabled: false, leadTimeMinutes: 10, emails: [] });
  assert.equal(calls[0].body, undefined); assert.equal(calls[1].method, 'PUT');
  for (const status of [400, 401, 403, 404, 409, 500]) { global.fetch = async () => new Response(null, { status }); await assert.rejects(api.osmose.credentialReminders('RW'), err => err.status === status); }
  assert.deepEqual(events, []);
});

test('validation enforces single recipients, normalization and signed-32-bit whole minutes', async () => {
  const h = await helpers;
  const body = h.osmoseReminderPayload(17, { enabled: false, leadTimeMinutes: '2147483647', emails: [' Operations@EXAMPLE.test ', 'operations@example.test', 'backup@example.test'] });
  assert.deepEqual(body, { version: 17, enabled: false, leadTimeMinutes: 2147483647, emails: ['operations@example.test', 'backup@example.test'] });
  for (const minutes of ['0', '-1', '1.5', '1e3', '', '2147483648']) assert.throws(() => h.osmoseReminderPayload(17, { enabled: true, leadTimeMinutes: minutes, emails: [] }));
  for (const emails of [null, [null], [''], ['Name <a@example.test>'], ['a@example.test,b@example.test'], ['a@example.test\r\nBcc: b@example.test'], Array(51).fill('a@example.test')]) assert.throws(() => h.osmoseReminderPayload(17, { enabled: true, leadTimeMinutes: '10', emails }));
  assert.throws(() => h.osmoseReminderPolicy(policy('CD'), 'RW'));
  assert.throws(() => h.osmoseReminderPolicy({ ...policy(), emails: ['UPPER@example.test'] }, 'RW'));
  assert.deepEqual(h.osmoseReminderPayload(0, { enabled: true, leadTimeMinutes: '10', emails: [] }).emails, []);
});

test('opening reads actual server settings without defaults, invented recipients or writes', async t => {
  const f = await fixture(t, { state: { saved: { ...policy(), enabled: false } } });
  assert.deepEqual(f.state.reads, ['RW']); assert.deepEqual(f.state.writes, []);
  assert.equal(f.field('Expiry reminders enabled').props.checked, false); assert.equal(f.field('Reminder lead time in minutes').props.value, '23');
  assert.equal(f.field('Reminder recipient 1').props.value, 'operations@example.test');
  assert.match(f.view.text(), /Reminder revision17|Reminder revision 17/); assert.equal(f.view.button('Save expiry reminders').disabled, true);
});

test('inactive market does not read and switching back retains its reminder draft', async t => {
  const f = await fixture(t, { market: 'CD', active: false }); assert.deepEqual(f.state.reads, []);
  f.props.active = true; await f.view.flush(); assert.deepEqual(f.state.reads, ['CD']);
  await f.change('Reminder lead time in minutes', '31'); f.props.active = false; await f.view.flush(); f.props.active = true; await f.view.flush();
  assert.equal(f.field('Reminder lead time in minutes').props.value, '31'); assert.deepEqual(f.state.reads, ['CD']); assert.equal(f.state.writes.length, 0);
});

test('saving uses the independent reminder version, normalizes addresses and applies returned policy', async t => {
  const f = await fixture(t); await f.change('Reminder lead time in minutes', '11');
  await f.change('Reminder recipient 1', ' Operations@EXAMPLE.test '); await f.view.click('Add recipient'); await f.change('Reminder recipient 2', 'operations@example.test');
  await f.view.click('Add recipient'); await f.change('Reminder recipient 3', 'backup@example.test'); await f.submit();
  assert.deepEqual(f.state.writes, [{ market: 'RW', body: { version: 17, enabled: true, leadTimeMinutes: 11, emails: ['operations@example.test', 'backup@example.test'] } }]);
  assert.equal(f.field('Reminder recipient 1').props.value, 'operations@example.test'); assert.equal(f.field('Reminder recipient 3'), undefined);
  assert.match(f.view.text(), /Expiry reminders saved/); assert.equal(f.view.button('Save expiry reminders').disabled, true);
});

test('removing the last recipient sends an empty list; disabling keeps recipients as configured', async t => {
  const f = await fixture(t); await f.view.click('Remove recipient'); await f.submit();
  assert.deepEqual(f.state.writes[0].body.emails, []); assert.equal(f.state.writes[0].body.enabled, true); assert.match(f.view.text(), /No recipients/);
  const g = await fixture(t); await g.change('Expiry reminders enabled', false); await g.submit();
  assert.equal(g.state.writes[0].body.enabled, false); assert.deepEqual(g.state.writes[0].body.emails, ['operations@example.test']);
});

test('server validation preserves the editable form and a corrected save uses its original version', async t => {
  const f = await fixture(t); await f.change('Reminder lead time in minutes', '12'); f.state.writeError = error(400, 'Recipient rejected'); await f.submit();
  assert.match(f.view.text(), /Recipient rejected/); assert.equal(f.field('Reminder lead time in minutes').props.value, '12'); assert.equal(f.view.button('Save expiry reminders').disabled, false);
  f.state.writeError = null; await f.submit(); assert.equal(f.state.writes[1].body.version, 17);
});

test('stale version preserves draft and requires read, comparison and deliberate review', async t => {
  const f = await fixture(t); await f.change('Reminder lead time in minutes', '35'); f.state.writeError = error(409); await f.submit(); await f.submit(); assert.equal(f.state.writes.length, 1);
  f.state.saved = { ...policy(), version: 21, leadTimeMinutes: 50, emails: ['other-admin@example.test'] };
  await f.view.click('Refresh reminders'); assert.equal(f.field('Reminder lead time in minutes').props.value, '35'); assert.match(f.view.text(), /other-admin@example.test/);
  assert.equal(f.view.button('Save expiry reminders').disabled, true); await f.submit(); assert.equal(f.state.writes.length, 1);
  await f.view.click('Reviewed · keep reminder draft'); f.state.writeError = null; await f.submit();
  assert.equal(f.state.writes[1].body.version, 21); assert.equal(f.state.writes[1].body.leadTimeMinutes, 35);
  assert.deepEqual(f.state.writes[1].body.emails, ['operations@example.test']);
});

test('an ambiguous save is recovered with a read without blindly writing again', async t => {
  const f = await fixture(t); await f.change('Reminder lead time in minutes', '15');
  f.state.write = (_market, body) => { f.state.saved = { ...policy(), ...body, version: body.version + 1 }; throw error(500, 'Response lost'); };
  await f.submit(); await f.submit(); assert.equal(f.state.writes.length, 1); assert.doesNotMatch(f.view.text(), /Expiry reminders saved/);
  await f.view.click('Refresh reminders'); await f.view.click('Use saved reminders'); assert.equal(f.field('Reminder lead time in minutes').props.value, '15');
  assert.equal(f.view.button('Save expiry reminders').disabled, true); assert.equal(f.state.writes.length, 1);
});

test('older-backend, authentication and malformed responses never become an empty default policy', async t => {
  for (const status of [401, 403, 404, 500]) {
    const f = await fixture(t, { state: { readError: error(status) } });
    assert.equal(f.field('Expiry reminders enabled'), undefined); assert.equal(f.state.writes.length, 0);
    assert.match(f.view.text(), status === 404 ? /unavailable on this backend/ : /Server rejected/);
  }
  const f = await fixture(t, { state: { saved: { version: 0 } } }); assert.equal(f.field('Reminder recipient 1'), undefined); assert.match(f.view.text(), /supported reminder policy/);
});

test('market isolation and save-response verification prevent a success for another market', async t => {
  const rw = await fixture(t), cd = await fixture(t, { market: 'CD', state: { saved: { ...policy('CD'), emails: ['cd-ops@example.test'], version: 4 } } });
  await cd.change('Reminder lead time in minutes', '40'); await cd.submit(); assert.equal(cd.state.writes[0].market, 'CD'); assert.equal(cd.state.writes[0].body.version, 4);
  assert.equal(rw.field('Reminder recipient 1').props.value, 'operations@example.test'); assert.equal(rw.state.writes.length, 0);
  await rw.change('Reminder lead time in minutes', '41'); rw.state.write = () => ({ ...policy('CD'), version: 18 }); await rw.submit();
  assert.doesNotMatch(rw.view.text(), /Expiry reminders saved/); assert.equal(rw.view.button('Save expiry reminders').disabled, true);
});

test('one save at a time and late reads after page exit do not replace another session', async t => {
  const f = await fixture(t); await f.change('Reminder lead time in minutes', '30'); const pending = deferred(); f.state.write = () => pending.promise;
  const first = f.submit(); await f.submit(); assert.equal(f.state.writes.length, 1);
  pending.resolve({ ...policy(), leadTimeMinutes: 30, version: 18 }); await first; assert.equal(f.view.button('Save expiry reminders').disabled, true);
  const read = deferred(), g = await fixture(t, { state: { read: () => read.promise } }); g.view.unmount(); read.resolve(policy()); await g.view.flush();
  assert.equal(g.field('Reminder recipient 1'), undefined);
});

test('empty saved recipient lists stay empty, and French labels explain that they stop delivery', async t => {
  const f = await fixture(t, { locale: 'fr', state: { saved: { ...policy(), emails: [] } } });
  assert.equal(f.field('Reminder recipient 1'), undefined); assert.match(f.view.text(), /Aucun destinataire/); assert.match(f.view.text(), /Rappels d’expiration/); assert.equal(f.state.writes.length, 0);
});
