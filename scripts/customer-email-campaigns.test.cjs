const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = name => import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, name), 'utf8')).toString('base64')}`);
const id = '9265b38b-922e-4711-a084-d89b5ba67405';
const recipientId = '9265b38b-922e-4711-a084-d89b5ba67406';
const campaign = { id, version: 0, state: 'DRAFT', subject: 'Withdrawal notice', message: 'Please withdraw your funds before the pause.', kind: 'SAVINGS', recipientCount: 3, eligibleCustomerCount: 4, skippedEmailCount: 1,
  queuedCount: 0, dispatchingCount: 0, submittedCount: 0, deliveredCount: 0, bouncedCount: 0, blockedCount: 0, unknownCount: 0, failedCount: 0, skippedCount: 0, canceledCount: 0,
  capability: { provider: 'MAILJET', sendingAvailable: true, deliveryTrackingConfigured: true, reason: null } };
const page = (content, number = 0) => ({ content, page: { number, size: 20, totalElements: 41, totalPages: 3 } });
const memory = () => { const data = new Map();return { getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, String(value)), removeItem: key => data.delete(key) }; };
async function fixture(t, { exportName = 'CustomerEmailCampaignDetail', props = {}, handlers = {}, storage = memory(), locale = 'en' } = {}) {
  const previous = global.sessionStorage;global.sessionStorage = storage;
  const calls = [], writes = [], defaults = {
    list: query => page([campaign], query.page), get: () => campaign,
    recipients: (_id, query) => page([{ id: recipientId, accountId: 7, name: 'Alice Saver', email: 'alice@test.invalid', status: 'DRAFT' }], query.page),
    create: body => ({ ...campaign, subject: body.subject, message: body.message }),
    send: () => ({ ...campaign, version: 1, state: 'SENDING', queuedCount: 3 }), cancel: () => ({ ...campaign, version: 1, state: 'CANCELED', canceledCount: 3 })
  };
  const api = Object.fromEntries(Object.entries(defaults).map(([name, fallback]) => [name, async (...args) => { calls.push({ name, args });return (handlers[name] || fallback)(...args); }]));
  const common = await compileComponent(path.join(root, 'lib/use-admin-resource.js')), h = await load('lib/customer-holdings.js');
  const write = { ready: true, frozen: false, save: (...args) => writes.push(args) };
  const view = await mountComponent(path.join(root, 'components/holdings/CustomerEmailCampaigns.js'), { exportName, props: { id, write, audience: { kind: 'SAVINGS', search: null, accountIds: [] }, onBack() {}, onSelect() {}, onClose() {}, ...props }, modules: hooks => ({
    '@/lib/api': { api: { customerEmailCampaigns: api } }, '@/lib/use-admin-resource': common(hooks), '@/lib/customer-holdings': h,
    '@/contexts/LocaleContext': { useLocale: () => ({ locale }) }, '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: { id: 1, role: 'ADMIN' } }) },
    'next/link': { __esModule: true, default: 'a' }, '@/components/DataTable': { DataTable: 'data-table' }, '@/components/ContentModal': { ContentModal: 'modal' },
    './holdings.module.css': { __esModule: true, default: new Proxy({}, { get: (_v, key) => key }) }
  }) });
  t.after(() => { view.unmount();global.sessionStorage = previous; });await view.flush();
  return { view, calls, writes, storage, write };
}
const prop = (view, name) => view.nodes().find(row => row.type?.name === name)?.props;

test('message preview is a draft operation, keeps the selected audience and never invokes send', async t => {
  const f = await fixture(t, { exportName: 'CustomerEmailComposer', props: { audience: { kind: 'CRYPTO', search: 'alice', accountIds: [7] } } });
  f.view.nodes().find(row => row.props['aria-label'] === 'Email subject').props.onChange({ target: { value: 'Service pause notice' } });
  f.view.nodes().find(row => row.props['aria-label'] === 'Email message').props.onChange({ target: { value: 'Please withdraw.\nUse the app.' } });await f.view.flush();
  f.view.nodes().find(row => row.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.deepEqual(f.writes, [['create', null, { kind: 'CRYPTO', search: 'alice', accountIds: [7], subject: 'Service pause notice', message: 'Please withdraw.\nUse the app.' }]]);
  assert.deepEqual(f.calls, []);assert.match(f.view.text(), /does not send emails/);
});

test('sending requires review then explicit confirmation and uses the frozen campaign version', async t => {
  const f = await fixture(t);assert.equal(f.writes.length, 0);
  assert.match(f.view.text(), /Withdrawal notice/);assert.match(f.view.text(), /Please withdraw your funds/);
  assert.match(f.view.text(),/noreply@fondekamail\.com/);
  assert.match(f.view.text(),/Open Fondeka · Ouvrir Fondeka/);
  assert.ok(f.view.nodes().some(n => n.type === 'a' && n.props.href === 'https://www.fondeka.com/HomeScreen'));
  await f.view.click('Send reviewed campaign');assert.equal(f.writes.length, 0);
  assert.match(f.view.text(), /3/);await f.view.click('Confirm and send emails');
  assert.deepEqual(f.writes, [['send', id, { expectedVersion: 0 }]]);
});

test('delivery counts stay distinct from submission and recipient filters have their own pagination', async t => {
  const f = await fixture(t, { handlers: { get: () => ({ ...campaign, state: 'AWAITING_DELIVERY', version: 1, submittedCount: 3, deliveredCount: 1, bouncedCount: 1 }) } });
  assert.match(f.view.text(), /Submitted to Mailjet3/);assert.match(f.view.text(), /Delivered1/);assert.match(f.view.text(), /Bounced1/);
  f.view.nodes().find(row => row.props['aria-label'] === 'Recipient status').props.onChange({ target: { value: 'BOUNCED' } });await f.view.flush();
  assert.deepEqual(f.calls.filter(row => row.name === 'recipients').at(-1).args[1], { page: 0, size: 20, status: 'BOUNCED' });
  prop(f.view, 'Table').setPage(1);await f.view.flush();assert.equal(f.calls.at(-1).args[1].page, 1);
  assert.ok(f.calls.every(row => ['get', 'recipients'].includes(row.name)));
});

test('campaigns cannot start when Mailjet delivery tracking is unconfigured', async t => {
  const f = await fixture(t, { handlers: { get: () => ({ ...campaign, capability: { sendingAvailable: false, reason: 'Connect Mailjet delivery tracking before sending campaigns.' } }) } });
  assert.equal(f.view.button('Send reviewed campaign').disabled, true);assert.match(f.view.text(), /Connect Mailjet delivery tracking/);assert.deepEqual(f.writes, []);
});

test('an interrupted preview persists its exact message, audience and key and replays after reload', async t => {
  const storage = memory();let failed = true;
  const handlers = { create: body => { if (failed) throw new Error('Connection lost');return { ...campaign, subject: body.subject, message: body.message }; } };
  const f = await fixture(t, { exportName: 'default', storage, handlers });
  const body = { kind: 'CRYPTO', search: '+243', accountIds: [7], subject: 'Exact subject', message: 'Exact body\nwith a second line.' };
  await prop(f.view, 'CustomerEmailComposer').write.save('create', null, body);await f.view.flush();
  const stored = JSON.parse(storage.getItem('fondeka:customer-email-campaign:1'));assert.deepEqual(stored.body, body);
  assert.equal(prop(f.view, 'CustomerEmailComposer').write.frozen, true);f.view.unmount();
  failed = false;
  const restored = await fixture(t, { exportName: 'default', storage, handlers });
  const pending = prop(restored.view, 'CustomerEmailComposer').write;assert.equal(pending.intent.key, stored.key);assert.deepEqual(pending.intent.body, body);
  await pending.save();await restored.view.flush();
  assert.equal(restored.calls.find(row => row.name === 'create').args[1], stored.key);assert.equal(storage.getItem('fondeka:customer-email-campaign:1'), null);
  assert.ok(prop(restored.view, 'CustomerEmailCampaignDetail'));assert.ok(restored.calls.every(row => row.name !== 'send'));
});

test('an interrupted send reuses the saved campaign, version and key instead of creating another campaign', async t => {
  const storage = memory();const key = '9265b38b-922e-4711-a084-d89b5ba67407';
  storage.setItem('fondeka:customer-email-campaign:1', JSON.stringify({ actor: '1', operation: 'send', id, key, body: { expectedVersion: 0 } }));
  const f = await fixture(t, { exportName: 'default', storage });const write = prop(f.view, 'CustomerEmailCampaignDetail').write;
  assert.equal(write.frozen, true);await write.save();await f.view.flush();
  assert.deepEqual(f.calls.find(row => row.name === 'send').args, [id, { expectedVersion: 0 }, key]);assert.ok(f.calls.every(row => row.name !== 'create'));
});

test('campaign actions preserve authenticated idempotency headers and exact message newlines', async t => {
  const previous = global.fetch, calls = [];t.after(() => { global.fetch = previous; });
  global.fetch = async (url, init) => { calls.push({ url, init });return Response.json(campaign); };
  const { api } = await load('lib/api.js');api.setAuthToken('test-token');const body = { kind: 'SAVINGS', subject: 'Subject', message: 'Line one\nLine two', accountIds: [7] };
  await api.customerEmailCampaigns.create(body, recipientId);await api.customerEmailCampaigns.send(id, { expectedVersion: 0 }, recipientId);await api.customerEmailCampaigns.cancel(id, { expectedVersion: 1 }, recipientId);
  for (const row of calls) { assert.equal(row.init.headers.Authorization, 'Bearer test-token');assert.equal(row.init.headers['Idempotency-Key'], recipientId);assert.equal(row.init.method, 'POST');assert.equal(row.init.cache, 'no-store'); }
  assert.deepEqual(JSON.parse(calls[0].init.body), body);assert.ok(calls[1].url.endsWith(`/${id}/send`));
});
