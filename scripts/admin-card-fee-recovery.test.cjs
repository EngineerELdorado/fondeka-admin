const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const React = require('react');
const { compileComponent, mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = name => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, name), 'utf8')).toString('base64'));
const helpers = load('lib/admin-card-fee-recovery.js');
const copy = load('lib/admin-card-fee-recovery-copy.js');
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', itemId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const hash = 'a'.repeat(64), profile = { id: 1, role: 'ADMIN', reportAccess: { restricted: false } };
const make = (state = 'ELIGIBLE', status = 'PREVIEW', forced = false) => ({
  id, strategy: 'CHARGE_THEN_CUSTOMER_PAYMENT', status, force_unknown: forced, preview_hash: hash, reason: 'Reviewed existing unpaid fees', created_at: '2026-12-21T10:00:00Z', expires_at: new Date(Date.now() + 1800000).toISOString(), currency: 'USD',
  summary: [{ state, cards: 1, amount_minor: '200', provider_cost_minor: '100', expected_fondeka_revenue_minor: '100', unknown_outcome_minor: forced ? '200' : '0', collected_minor: '0', recovered_provider_cost_minor: '0', realized_fondeka_revenue_minor: '0', excess_collected_minor: '0', outstanding_minor: '200' }],
  cards: [{ id: itemId, card_id: 7, account_id: 9, card_reference: 'synthetic-card', card_status: 'ACTIVE', state, last_error: null, amount_minor: '200', provider_cost_minor: '100', expected_fondeka_revenue_minor: '100', unknown_outcome_minor: forced ? '200' : '0', collected_minor: '0', recovered_cost_minor: '0', realized_revenue_minor: '0', excess_collected_minor: '0', outstanding_minor: '200', freeze_confirmed: false, active_reference: null, fees: [{ key: 'charge:synthetic-fee', chargeReference: 'synthetic-fee', debtId: null, amount: '200', cost: '100', origin: 123, held: false, kind: 'CHARGE' }] }],
  reimbursementLiability: { items: 0, amount_minor: '0' }
});
const automatic = (state = 'QUEUED', status = 'SUBMITTED') => ({ ...make(state, status), automatic: true, strategy: 'CUSTOMER_PAYMENT', created_by: null, submitted_by: null, expires_at: '2026-01-01T00:00:00Z' });
const reimbursement = { recovery_item_id: itemId, item_key: 'charge:synthetic-fee', card_id: 7, account_id: 9, amount_minor: '200', provider_cost_minor: '100', reimbursed_minor: '0', outstanding_reimbursement_minor: '200', fondeka_revenue_adjustment_minor: '100', status: 'REVIEW_REQUIRED', evidence: [{ source: 'NATIVE', reference: 'synthetic-provider-charge', amount_minor: '400', transaction_id: 123 }] };
const failure = (status, message = 'Request unavailable') => Object.assign(new Error(message), { status });
const css = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
const access = row => row?.id && ['ADMIN', 'SUPER_ADMIN'].includes(row.role) && row.reportAccess?.restricted === false;
const money = (value) => `${BigInt(value) / 100n}.${String(BigInt(value) % 100n).padStart(2, '0')} USD`;
async function fixture(t, options = {}) {
  const previous = { window: global.window, document: global.document }, storage = options.storage || new Map(), listeners = new Map(), calls = { preview: [], submit: [], get: [], list: [], refunds: [], record: [], events: [], profile: 0 };
  global.window = { location: { pathname: '/dashboard/cards/fee-recoveries', search: options.search || '' }, history: { replaceState() {} }, sessionStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => { if (options.storageFail) throw new Error('Storage disabled');storage.set(key, value); } } };
  global.document = { hidden: false, addEventListener: (key, fn) => listeners.set(key, fn), removeEventListener: key => listeners.delete(key) };
  const data = options.data || make(), api = { cardFeeRecoveries: {
    preview: async body => { calls.preview.push(body); return options.preview ? options.preview(body) : data; },
    submit: async (id, body) => { calls.submit.push({ id, body, saved: JSON.parse(storage.get('admin-card-fee-recovery:1')) }); return options.submit ? options.submit(id, body) : make('QUEUED', 'SUBMITTED', data.force_unknown); },
    get: async (id, query) => { calls.get.push({ id, query }); return options.get ? options.get(id, query, calls.get.length) : calls.submit.length ? make('QUEUED', 'SUBMITTED', data.force_unknown) : data; },
    list: async query => { calls.list.push(query); return [data]; }, events: async (id, query) => { calls.events.push({ id, query }); return []; },
    reimbursements: async query => { calls.refunds.push(query); return options.refunds ? options.refunds() : [reimbursement]; }, recordReimbursement: async body => { calls.record.push(body); if (options.record) return options.record(body); }
  } };
  const dictionaries = (await copy).adminFeeRecoveryCopy, locale = options.locale || 'en', text = (key, vars) => { let value = dictionaries[locale][key.replace(/^feeRecovery\./, '')] || key;return value.replace(/\{\{(\w+)\}\}/g, (_, key) => vars?.[key]); };
  let current;
  const hook = await compileComponent(path.join(root, 'components/anchor-fees/useFeeRecovery.js'));
  const refreshAdminProfile = () => { calls.profile++; };
  const props = { adminId: 1 }, view = await mountComponent(path.join(root, 'components/anchor-fees/FeeRecoveriesPage.js'), { exportName: options.exportName || 'FeeRecoveryWorkspace', props, modules: hooks => ({
    '@/lib/admin-card-fee-recovery': options.helper || null,
    '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: options.profile || profile, initialized: true, enableRegulatorMode: options.reviewMode ?? false, refreshAdminProfile }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale, t: text }) },
    '@/lib/anchor-fee-collection': { anchorFeeAccess: access, formatFeeAmount: money }, '@/components/RegulatorPresentation': { PresentationLink: 'a' },
    './Common': { Field: 'field', Notice: 'notice', TransactionLink: 'transaction-link', feeDate: value => value }, './anchor-fees.module.css': css,
    './FeeRecoveryReimbursements': { __esModule: true, default: 'refunds' }, './RecoveryCharge': { __esModule: true, default: 'charge' },
    './useFeeRecovery': { useFeeRecovery: adminId => { current = hook(hooks, { '@/lib/api': { api }, '@/lib/admin-card-fee-recovery': options.helper, '@/contexts/AuthContext': { useAuth: () => ({ refreshAdminProfile }) } }).useFeeRecovery(adminId); return current; } }
  }) });
  let disposed = false; const dispose = () => { if (!disposed) { disposed = true; view.unmount(); global.window = previous.window; global.document = previous.document; } };t.after(dispose); await view.flush();
  const work = () => current;
  const draft = async patch => { work().setDraft(value => ({ ...value, reason: data.reason, cardIds: '7', ...patch })); await view.flush(); };
  const preview = async () => { await draft(); await work().preview({ preventDefault() {} }); await view.flush(); };
  return { view, work, draft, preview, calls, storage, listeners, text, api, data, dispose };
}
async function app(t, options = {}) { return fixture(t, { helper: await helpers, ...options }); }

test('preview requires an explicit card scope and reason, with no silent all-card or forced defaults', async () => {
  const h = await helpers, draft = { strategy: 'CUSTOMER_PAYMENT', cardIds: '7, 9 7', reason: ' Reviewed ', allCards: false };
  assert.deepEqual(h.recoveryPreviewBody(draft), { strategy: 'CUSTOMER_PAYMENT', cardIds: [7, 9], includeRejectedCharges: false, forceUnknownOutcomes: false, reason: 'Reviewed' });
  assert.equal(Object.hasOwn(h.recoveryPreviewBody({ ...draft, allCards: true }), 'cardIds'), false);
  assert.equal(h.recoveryStrategies[0], 'CHARGE_THEN_CUSTOMER_PAYMENT');
  for (const strategy of [undefined, null]) assert.equal(h.recoveryPreviewBody({ ...draft, strategy }).strategy, 'CHARGE_THEN_CUSTOMER_PAYMENT');
  for (const patch of [{ cardIds: '' }, { cardIds: '0' }, { cardIds: '7.5' }, { cardIds: '9007199254740993' }, { reason: '' }, { strategy: 'FREEZE' }]) assert.throws(() => h.recoveryPreviewBody({ ...draft, ...patch }));
  assert.throws(() => h.recoveryPreviewBody({ ...draft, cardIds: Array.from({ length: 1001 }, (_, index) => index + 1).join(',') }));
});
test('exact summaries cover the entire batch, independently of the visible cards page', async () => {
  const h = await helpers, view = make();view.summary[0].cards = 100;view.summary[0].amount_minor = '9223372036854775807';view.summary[0].provider_cost_minor = '100';view.summary[0].expected_fondeka_revenue_minor = '9223372036854775707';
  assert.equal(h.checkedFeeRecovery(view), view);assert.equal(h.recoveryTotals(view).cards, 100);assert.equal(h.recoveryTotals(view).amount_minor, '9223372036854775807');assert.equal(view.cards.length, 1);
  for (const mutate of [v => v.cards[0].fees[0].amount = [200], v => v.cards[0].provider_cost_minor = '201', v => v.cards[0].state = 'UNKNOWN', v => v.summary[0].amount_minor = 9007199254740992, v => v.preview_hash = 'building', v => v.cards[0].fees[0].cost = '1']) { const bad = make();mutate(bad);assert.throws(() => h.checkedFeeRecovery(bad)); }
});
test('submission uses only the saved hash and explicit risk acknowledgement, rejecting expiry and empty eligibility', async () => {
  const h = await helpers, view = make('ELIGIBLE', 'PREVIEW', true);
  assert.throws(() => h.recoverySubmitBody(view, true, false), /./);assert.throws(() => h.recoverySubmitBody(view, false, true));assert.deepEqual(h.recoverySubmitBody(view, true, true), { previewHash: hash, acknowledgeDoubleCollectionRisk: true });
  assert.throws(() => h.recoverySubmitBody({ ...view, expires_at: '2026-01-01T00:00:00Z' }, true, true));assert.throws(() => h.recoverySubmitBody(make('REVIEW_REQUIRED'), true, false));
});
test('opening recovery only reads saved state; preview does not submit, freeze or create a fee', async t => {
  const f = await app(t);assert.equal(f.calls.preview.length, 0);assert.equal(f.calls.submit.length, 0);assert.equal(f.calls.get.length, 0);assert.equal(f.work().draft.forceUnknown, false);assert.equal(f.work().draft.allCards, false);assert.equal(f.work().draft.strategy, 'CHARGE_THEN_CUSTOMER_PAYMENT');
  await f.preview();assert.equal(f.calls.preview.length, 1);assert.deepEqual(f.calls.preview[0].cardIds, [7]);assert.equal(f.calls.preview[0].strategy, 'CHARGE_THEN_CUSTOMER_PAYMENT');assert.equal(f.calls.submit.length, 0);assert.equal(f.calls.get.length, 1);assert.equal(f.work().view.id, id);assert.equal(f.work().reviewed, false);
});

test('explicit collection alternatives and saved preview strategies remain intact after the new default', async t => {
  for (const strategy of ['CHARGE_CARD', 'CUSTOMER_PAYMENT']) {
    const data = { ...make(), strategy }, f = await app(t, { data });await f.draft({ strategy });await f.preview();assert.equal(f.calls.preview[0].strategy, strategy);assert.equal(f.work().view.strategy, strategy);assert.equal(f.calls.submit.length, 0);const storage = f.storage;f.dispose();
    const restored = await app(t, { data, storage });assert.equal(restored.work().draft.strategy, 'CHARGE_THEN_CUSTOMER_PAYMENT');assert.equal(restored.work().view.strategy, strategy);assert.equal(restored.calls.preview.length, 0);assert.equal(restored.calls.submit.length, 0);restored.dispose();
  }
});
test('full stored admin profiles are required and review mode cannot mount the recovery workspace', async t => {
  for (const denied of [{ ...profile, role: 'ASSISTANT' }, { ...profile, role: 'STAFF' }, { ...profile, reportAccess: { restricted: true } }, { role: 'ADMIN' }]) { const f = await app(t, { exportName: 'default', profile: denied });assert.equal(f.calls.get.length, 0);assert.equal(f.calls.preview.length, 0);assert.ok(!f.view.nodes().some(node => node.type?.name === 'FeeRecoveryWorkspace'));f.dispose(); }
  const f = await app(t, { exportName: 'default', reviewMode: true });assert.ok(!f.view.nodes().some(node => node.type?.name === 'FeeRecoveryWorkspace'));
});
test('forced approval cannot submit until both deliberate checkboxes are checked and persists before POST', async t => {
  const f = await app(t, { data: make('ELIGIBLE', 'PREVIEW', true) });await f.draft({ forceUnknown: true });await f.preview();await f.work().submit();assert.equal(f.calls.submit.length, 0);
  f.work().setReviewed(true);await f.view.flush();await f.work().submit();assert.equal(f.calls.submit.length, 0);f.work().setAcknowledged(true);await f.view.flush();await f.work().submit();await f.view.flush();
  assert.equal(f.calls.submit.length, 1);assert.deepEqual(f.calls.submit[0].saved.intent.body, { previewHash: hash, acknowledgeDoubleCollectionRisk: true });assert.equal(f.work().view.status, 'SUBMITTED');assert.equal(f.work().intent, null);
});
test('a lost submission response retains the exact approval and fresh GET precedes an explicit retry', async t => {
  let submissions = 0;
  const f = await app(t, { submit: async () => { if (++submissions === 1) throw failure(503);return make('QUEUED', 'SUBMITTED'); }, get: () => submissions > 1 ? make('QUEUED', 'SUBMITTED') : make() });await f.preview();f.work().setReviewed(true);await f.view.flush();await f.work().submit();await f.view.flush();
  assert.equal(f.calls.submit.length, 1);assert.ok(f.work().intent);assert.equal(f.work().reviewed, false);assert.ok(f.calls.get.length >= 2);await f.work().submit();assert.equal(f.calls.submit.length, 1);
  f.work().setReviewed(true);await f.view.flush();await f.work().submit();await f.view.flush();assert.equal(f.calls.submit.length, 2);assert.deepEqual(f.calls.submit[0].body, f.calls.submit[1].body);assert.equal(f.calls.submit[1].id, id);
});
test('conflicts prevent reuse of a stale preview and never auto-create a replacement', async t => {
  const f = await app(t, { submit: () => { throw failure(409, 'Card changed'); }, get: () => make() });await f.preview();f.work().setReviewed(true);await f.view.flush();await f.work().submit();await f.view.flush();assert.equal(f.work().conflict, true);
  f.work().setReviewed(true);await f.view.flush();await f.work().submit();assert.equal(f.calls.submit.length, 1);assert.equal(f.calls.preview.length, 1);
});
test('lost preview creation requires history inspection rather than an automatic duplicate', async t => {
  const f = await app(t, { preview: () => { throw failure(503); } });await f.preview();await f.work().preview();await f.view.flush();assert.equal(f.calls.preview.length, 1);assert.equal(f.work().previewUnknown, true);
  f.work().setTab('history');await f.view.flush();assert.equal(f.calls.list.length, 1);f.work().inspectedHistory();await f.view.flush();assert.equal(f.work().previewUnknown, false);assert.equal(f.calls.preview.length, 1);
});

test('a definitive preview validation error can be corrected without an uncertain-creation hold', async t => {
  const f = await app(t, { preview: () => { throw failure(400, 'Split the card population'); } });await f.preview();assert.equal(f.work().previewUnknown, false);assert.equal(f.calls.list.length, 0);assert.equal(f.calls.preview.length, 1);
});

test('an expired uncertain approval can only recover its exact saved intent; rejected stale approvals stay blocked after reload', async t => {
  const h = await helpers, view = make();view.expires_at = '2026-01-01T00:00:00Z';const savedIntent = { id, body: { previewHash: hash, acknowledgeDoubleCollectionRisk: false } };
  assert.throws(() => h.recoverySubmitBody(view, true, false));assert.deepEqual(h.recoverySubmitBody(view, true, false, Date.now(), savedIntent), savedIntent.body);assert.throws(() => h.recoverySubmitBody(view, true, false, Date.now(), { ...savedIntent, body: { ...savedIntent.body, previewHash: 'b'.repeat(64) } }));
  const storage = new Map([['admin-card-fee-recovery:1', JSON.stringify({ intent: savedIntent })]]), f = await app(t, { storage, data: view, get: () => view, submit: () => { throw failure(409, 'Preview expired'); } });f.work().setReviewed(true);await f.view.flush();await f.work().submit();await f.view.flush();assert.equal(f.calls.submit.length, 1);assert.equal(f.work().intent, null);assert.equal(f.work().conflict, true);f.dispose();
  const restored = await app(t, { storage, get: () => view });assert.equal(restored.work().conflict, true);assert.equal(restored.calls.submit.length, 0);
});
test('saved approvals resume by GET and malformed session state cannot authorize a request', async t => {
  const storage = new Map([['admin-card-fee-recovery:1', JSON.stringify({ intent: { id, body: { previewHash: hash, acknowledgeDoubleCollectionRisk: false } } })]]);
  const f = await app(t, { storage });assert.equal(f.calls.get.length, 1);assert.equal(f.calls.submit.length, 0);assert.ok(f.work().intent);assert.equal(f.work().reviewed, false);f.dispose();
  const broken = await app(t, { storage: new Map([['admin-card-fee-recovery:1', '{broken']]) });assert.equal(broken.work().storageReady, false);assert.equal(broken.calls.get.length, 0);await broken.work().preview();assert.equal(broken.calls.preview.length, 0);
});
test('authorization failure stops further reads and approvals without retaining financial data', async t => {
  const f = await app(t, { search: `?recoveryId=${id}`, get: () => { throw failure(403); } });assert.equal(f.work().denied, true);assert.equal(f.work().view, null);const before = f.calls.get.length;await f.work().load();await f.work().submit();assert.equal(f.calls.get.length, before);assert.equal(f.calls.submit.length, 0);assert.equal(f.calls.profile, 1);
});
test('card and event pagination never changes approval scope or the whole-batch summary', async t => {
  const f = await app(t, { search: `?recoveryId=${id}` });f.work().setOffset(50);await f.view.flush();assert.deepEqual(f.calls.get.at(-1).query, { limit: 50, offset: 50 });assert.equal(f.work().view.summary[0].amount_minor, '200');assert.equal(f.calls.events.length, 0);
  f.work().setEventsOpen(true);await f.view.flush();assert.equal(f.calls.events.length, 1);assert.equal(f.calls.submit.length, 0);
});

test('unpaid-fee approval reports every relevant lock and only becomes available after review and fresh data', async () => {
  const h = await helpers, work = { view: make(), storageReady: true, fresh: true, now: Date.now(), reviewed: false };
  assert.deepEqual(h.recoveryApprovalBlockers(work), ['approvalConfirm']);assert.deepEqual(h.recoveryApprovalBlockers({ ...work, reviewed: true }), []);
  for (const [patch, code] of [[{ fresh: false }, 'approvalRefresh'], [{ loading: true }, 'approvalLoading'], [{ storageReady: false }, 'storage'], [{ conflict: true }, 'conflict'], [{ now: Date.parse(work.view.expires_at) + 1 }, 'expired']]) assert.ok(h.recoveryApprovalBlockers({ ...work, ...patch }).includes(code));
});

test('expired unpaid-fee previews can return to preparation without approving, while uncertain approvals cannot be discarded', async t => {
  const expired = make();expired.expires_at = '2026-01-01T00:00:00Z';const f = await app(t, { search: `?recoveryId=${id}`, data: expired });assert.equal(f.work().selectedId, id);f.work().startNew();await f.view.flush();assert.equal(f.work().selectedId, null);assert.equal(f.work().view, null);assert.equal(f.calls.preview.length, 0);assert.equal(f.calls.submit.length, 0);f.dispose();
  const intent = { id, body: { previewHash: hash, acknowledgeDoubleCollectionRisk: false } }, storage = new Map([['admin-card-fee-recovery:1', JSON.stringify({ intent })]]), held = await app(t, { data: expired, storage });held.work().startNew();await held.view.flush();assert.equal(held.work().selectedId, id);assert.deepEqual(held.work().intent, intent);assert.equal(held.calls.preview.length, 0);
});
test('API paths, accepted submission status and integer-cent precision follow the backend contract', async t => {
  const previous = global.fetch;t.after(() => { global.fetch = previous; });const { api } = await load('lib/api.js');api.setAuthToken('synthetic-admin-token');const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init });if (url.endsWith('/record')) return new Response(null, { status: 200 });return new Response('{"amount_minor":9223372036854775807,"cards":[{"fees":[{"amount":200,"cost":100}]}]}', { status: url.endsWith('/submit') ? 202 : 200, headers: { 'content-type': 'application/json' } }); };
  const response = await api.cardFeeRecoveries.preview({ strategy: 'CUSTOMER_PAYMENT' });assert.equal(response.amount_minor, '9223372036854775807');assert.equal(response.cards[0].fees[0].amount, '200');
  await api.cardFeeRecoveries.list({ limit: 50, offset: 0 });await api.cardFeeRecoveries.get(id, { limit: 50, offset: 50 });await api.cardFeeRecoveries.events(id, { limit: 50, offset: 0 });await api.cardFeeRecoveries.submit(id, { previewHash: hash, acknowledgeDoubleCollectionRisk: false });await api.cardFeeRecoveries.reimbursements({ limit: 50, offset: 0 });await api.cardFeeRecoveries.recordReimbursement({ recoveryItemId: itemId, itemKey: 'charge:synthetic-fee', reimbursementReference: 'verified-synthetic-refund' });
  assert.match(calls[0].url, /\/cards\/fee-recoveries\/preview$/);assert.match(calls[2].url, /offset=50/);assert.ok(calls.every(call => call.init.cache === 'no-store' && call.init.headers.Authorization === 'Bearer synthetic-admin-token'));assert.deepEqual(calls.map(call => call.init.method || 'GET'), ['POST', 'GET', 'GET', 'GET', 'POST', 'GET', 'POST']);
  global.fetch = async () => new Response('{}', { status: 200 });await assert.rejects(api.cardFeeRecoveries.submit(id, {}), error => error.code === 'unconfirmed');
});

async function refundPanel(t, options = {}) {
  const dictionaries = (await copy).adminFeeRecoveryCopy, locale = options.locale || 'en', text = key => dictionaries[locale][key] || key, calls = { reads: 0, posts: [], changed: 0 };
  const view = await mountComponent(path.join(root, 'components/anchor-fees/FeeRecoveryReimbursements.js'), { exportName: 'ReimbursementRecord', props: { row: reimbursement, offset: 0, text, locale, onClose() {}, onChanged: async () => { calls.changed++; }, onDenied() {} }, modules: {
    '@/lib/api': { api: { cardFeeRecoveries: { reimbursements: async () => { calls.reads++;return options.rows || [reimbursement]; }, recordReimbursement: async body => { calls.posts.push(body);if (options.post) return options.post(); } } } }, '@/lib/admin-card-fee-recovery': await helpers, '@/lib/anchor-fee-collection': { formatFeeAmount: money }, '@/components/ContentModal': { ContentModal: 'modal' }, '@/components/RegulatorPresentation': { PresentationLink: 'a' }, './Common': { Field: 'field', Notice: 'notice', TransactionLink: 'transaction-link' }, './anchor-fees.module.css': css
  } });t.after(() => view.unmount());await view.flush();
  const set = async (name, value) => { view.nodes().find(node => node.props.name === name).props.onChange({ target: { value, checked: value } });await view.flush(); };
  const submit = async () => { await view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });await view.flush(); };
  return { view, calls, set, submit };
}
test('reimbursement records require an executed-refund reference and fresh unchanged evidence; no money endpoint is called', async t => {
  const f = await refundPanel(t);assert.equal(f.calls.posts.length, 0);await f.submit();assert.equal(f.calls.reads, 0);await f.set('reimbursementReference', ' verified-refund ');await f.submit();assert.equal(f.calls.reads, 0);
  await f.set('reimbursementConfirmed', true);await f.submit();assert.equal(f.calls.reads, 1);assert.deepEqual(f.calls.posts, [{ recoveryItemId: itemId, itemKey: 'charge:synthetic-fee', reimbursementReference: 'verified-refund' }]);await f.submit();assert.equal(f.calls.posts.length, 1);
});
test('a changed excess stops reimbursement recording; a lost record response is never automatically repeated', async t => {
  const changed = await refundPanel(t, { rows: [{ ...reimbursement, amount_minor: '300', outstanding_reimbursement_minor: '300' }] });await changed.set('reimbursementReference', 'verified');await changed.set('reimbursementConfirmed', true);await changed.submit();assert.equal(changed.calls.posts.length, 0);
  const lost = await refundPanel(t, { post: () => { throw failure(503); } });await lost.set('reimbursementReference', 'verified');await lost.set('reimbursementConfirmed', true);await lost.submit();await lost.submit();assert.equal(lost.calls.posts.length, 1);assert.equal(lost.view.button('Record reimbursement').disabled, true);
});
test('English and French provide the same recovery controls and the explicit duplicate-collection warning', async () => {
  const dictionaries = (await copy).adminFeeRecoveryCopy;assert.deepEqual(Object.keys(dictionaries.en).sort(), Object.keys(dictionaries.fr).sort());assert.match(dictionaries.en.riskWarning, /collect them twice/);assert.match(dictionaries.fr.riskWarning, /deux fois/);assert.match(dictionaries.en.recordHelp, /does not send money/);
});

test('a submitted batch polls with GET only, pauses in hidden tabs and stops when provider work finishes', async t => {
  const before = { timeout: global.setTimeout, clear: global.clearTimeout }, timers = new Map();let sequence = 0;
  global.setTimeout = (fn, delay) => { const key = ++sequence;timers.set(key, { fn, delay });return key; };global.clearTimeout = key => timers.delete(key);
  t.after(() => { global.setTimeout = before.timeout;global.clearTimeout = before.clear; });
  const f = await app(t, { search: `?recoveryId=${id}`, data: make('QUEUED', 'SUBMITTED'), get: (_id, _query, count) => count === 1 ? make('FREEZING', 'SUBMITTED') : make('CUSTOMER_PAYMENT_REQUIRED', 'FINISHED') });
  assert.equal(f.calls.get.length, 1);assert.equal([...timers.values()][0].delay, 10000);
  global.document.hidden = true;f.listeners.get('visibilitychange')();await f.view.flush();assert.equal(timers.size, 0);
  global.document.hidden = false;f.listeners.get('visibilitychange')();await f.view.flush();const timer = [...timers.entries()][0];timers.delete(timer[0]);await timer[1].fn();await f.view.flush();
  assert.equal(f.calls.get.length, 2);assert.equal(timers.size, 0);assert.equal(f.work().view.status, 'FINISHED');assert.equal(f.work().view.summary[0].state, 'CUSTOMER_PAYMENT_REQUIRED');assert.equal(f.work().view.summary[0].collected_minor, '0');assert.equal(f.calls.submit.length, 0);
  f.dispose();await f.work().load();assert.equal(f.calls.get.length, 2);
});

test('duplicate approval clicks share one in-flight request, and disabled storage prevents approval', async t => {
  let release;
  const f = await app(t, { submit: () => new Promise(resolve => { release = resolve; }) });await f.preview();f.work().setReviewed(true);await f.view.flush();const pending = f.work().submit();await f.work().submit();assert.equal(f.calls.submit.length, 1);release(make('QUEUED', 'SUBMITTED'));await pending;await f.view.flush();f.dispose();
  const disabled = await app(t, { storageFail: true });await disabled.preview();assert.equal(disabled.calls.preview.length, 0);assert.equal(disabled.work().storageReady, false);
});

test('the review warning and eligible approval amounts use complete summary totals, not one visible card', async t => {
  const h = await helpers, dictionaries = (await copy).adminFeeRecoveryCopy.en, text = (key, vars) => (dictionaries[key] || key).replace(/\{\{(\w+)\}\}/g, (_, key) => vars?.[key]);
  const data = make('ELIGIBLE', 'PREVIEW', true);Object.assign(data.summary[0], { cards: 100, amount_minor: '20000', provider_cost_minor: '10000', expected_fondeka_revenue_minor: '10000', unknown_outcome_minor: '20000', outstanding_minor: '20000' });
  const work = { view: data, storageReady: true, fresh: true, reviewed: true, acknowledged: false, now: Date.now(), offset: 0, eventsOpen: false };
  const view = await mountComponent(path.join(root, 'components/anchor-fees/FeeRecoveriesPage.js'), { exportName: 'FeeRecoveryReview', props: { work, text, locale: 'en', onCharge() {} }, modules: {
    '@/contexts/AuthContext': {}, '@/contexts/LocaleContext': {}, '@/lib/anchor-fee-collection': { formatFeeAmount: money }, '@/lib/admin-card-fee-recovery': h, '@/components/RegulatorPresentation': { PresentationLink: 'a' }, './Common': { Field: 'field', Notice: 'notice', TransactionLink: 'transaction-link', feeDate: value => value }, './useFeeRecovery': {}, './FeeRecoveryReimbursements': {}, './RecoveryCharge': {}, './anchor-fees.module.css': css
  } });t.after(() => view.unmount());await view.flush();assert.match(view.text(), /unknown provider outcomes: 200.00 USD/);assert.match(view.text(), /100 eligible cards: 200.00 USD/);assert.equal(view.button('Submit reviewed recovery').disabled, true);
  work.acknowledged = true;await view.flush();assert.equal(view.button('Submit reviewed recovery').disabled, false);work.now = Date.parse(data.expires_at) + 1;await view.flush();assert.equal(view.button('Submit reviewed recovery').disabled, true);
});

test('automatic batches accept null actors but reject native collection, forced outcomes, admin impersonation and previews', async () => {
  const h = await helpers, view = automatic(); assert.equal(h.checkedFeeRecovery(view), view); assert.equal(h.automaticFeeRecovery(view), true);
  assert.equal(h.checkedFeeRecovery(make()).automatic, undefined); assert.equal(h.automaticFeeRecovery({ created_by: null }), false);
  for (const patch of [{ automatic: 'true' }, { automatic: null }, { strategy: 'CHARGE_CARD' }, { strategy: 'CHARGE_THEN_CUSTOMER_PAYMENT' }, { force_unknown: true }, { include_rejected: true }, { created_by: 7 }, { submitted_by: 7 }, { status: 'PREVIEW' }]) assert.throws(() => h.checkedFeeRecoveryList([{ ...view, ...patch }]));
  assert.throws(() => h.recoverySubmitBody(view, true, true), error => error.code === 'automaticReadOnly');
  assert.deepEqual(h.recoveryApprovalBlockers({ view, now: Date.now() }), ['automaticReadOnly']);
});

test('opening or refreshing an automatic recovery only GETs its existing batch and cannot submit an approval', async t => {
  const f = await app(t, { search: `?recoveryId=${id}`, data: automatic() }); assert.equal(f.calls.get.length, 1); assert.equal(f.work().view.automatic, true); assert.equal(f.work().view.created_by, null);
  f.work().setReviewed(true); await f.view.flush(); await f.work().submit(); await f.view.flush(); assert.equal(f.calls.submit.length, 0); assert.equal(f.calls.preview.length, 0);
  await f.work().load(); await f.view.flush(); assert.equal(f.calls.get.length, 2); assert.equal(f.calls.submit.length, 0); assert.equal(f.work().view.strategy, 'CUSTOMER_PAYMENT');
});

test('automatic recovery history displays its origin in English and French without inventing an admin', async t => {
  for (const locale of ['en', 'fr']) {
    const f = await app(t, { data: automatic(), locale }); f.work().setTab('history'); await f.view.flush();
    assert.match(f.view.text(), locale === 'en' ? /Automatic recovery/ : /Recouvrement automatique/); assert.match(f.view.text(), locale === 'en' ? /Automatic fee collector/ : /Collecteur automatique des frais/);
    assert.doesNotMatch(f.view.text(), /Admin #null|Admin #undefined|n°null|n°undefined/); assert.equal(f.calls.preview.length, 0); assert.equal(f.calls.submit.length, 0); assert.equal(f.calls.list[0].limit, 50); f.dispose();
  }
});

async function reviewPanel(t, work, locale = 'en') {
  const dictionary = (await copy).adminFeeRecoveryCopy[locale], text = (key, vars) => (dictionary[key] || key).replace(/\{\{(\w+)\}\}/g, (_, key) => vars?.[key]);
  const view = await mountComponent(path.join(root, 'components/anchor-fees/FeeRecoveriesPage.js'), { exportName: 'FeeRecoveryReview', props: { work, text, locale, onCharge() {} }, modules: {
    '@/contexts/AuthContext': {}, '@/contexts/LocaleContext': {}, '@/lib/anchor-fee-collection': { formatFeeAmount: money }, '@/lib/admin-card-fee-recovery': await helpers, '@/components/RegulatorPresentation': { PresentationLink: 'a' }, './Common': { Field: 'field', Notice: 'notice', TransactionLink: 'transaction-link', feeDate: value => value }, './useFeeRecovery': {}, './FeeRecoveryReimbursements': {}, './RecoveryCharge': {}, './anchor-fees.module.css': css
  } }); t.after(() => view.unmount()); await view.flush(); return view;
}
test('automatic details show system origin, pending freeze and audited events without preview expiry or approval controls', async t => {
  for (const locale of ['en', 'fr']) {
    const data = automatic('FREEZING'), work = { view: data, now: Date.now(), fresh: true, storageReady: true, offset: 0, eventsOpen: true, events: [{ id: 1, recovery_id: id, created_at: data.created_at, event: 'AUTOMATIC_CUSTOMER_RECOVERY_STARTED', details: { reason: 'INSUFFICIENT_CARD_FUNDS', amountMinor: '200', providerCostMinor: '100' } }] };
    const view = await reviewPanel(t, work, locale); assert.equal(view.nodes().filter(node => node.type === 'form').length, 0); assert.equal(view.nodes().filter(node => node.type === 'input' && node.props.type === 'checkbox').length, 0);
    assert.match(view.text(), locale === 'en' ? /Automatic recovery/ : /Recouvrement automatique/); assert.match(view.text(), /AUTOMATIC_CUSTOMER_RECOVERY_STARTED/); assert.match(view.text(), locale === 'en' ? /Provider freeze not confirmed/ : /Blocage fournisseur non confirmé/);
    assert.doesNotMatch(view.text(), /Preview expires|Expiration de l’aperçu/); assert.doesNotMatch(view.text(), /Admin #null|n°null/);
  }
});

test('automatic finished batches preserve outstanding fees until actual customer payment is confirmed', async t => {
  const data = automatic('CUSTOMER_PAYMENT_REQUIRED', 'FINISHED'); data.cards[0].freeze_confirmed = true;
  const view = await reviewPanel(t, { view: data, now: Date.now(), fresh: true, offset: 0, eventsOpen: false }); assert.match(view.text(), /Customers may still owe fees/); assert.match(view.text(), /Provider freeze confirmed/);
  const h = await helpers; assert.equal(h.recoveryTotals(data).amount_minor, '200'); assert.equal(h.recoveryTotals(data).outstanding_minor, '200'); assert.equal(h.recoveryTotals(data).realized_fondeka_revenue_minor, '0');
  data.cards[0].state = 'COLLECTED'; Object.assign(data.cards[0], { outstanding_minor: '0', collected_minor: '200', recovered_cost_minor: '100', realized_revenue_minor: '100' });
  Object.assign(data.summary[0], { state: 'COLLECTED', outstanding_minor: '0', collected_minor: '200', recovered_provider_cost_minor: '100', realized_fondeka_revenue_minor: '100' });
  assert.equal(h.checkedFeeRecovery(data), data); assert.equal(h.recoveryTotals(data).amount_minor, '200'); assert.equal(h.recoveryTotals(data).outstanding_minor, '0'); assert.equal(h.recoveryTotals(data).realized_fondeka_revenue_minor, '100');
});

test('unverified balances and customer-recovery review reasons are explained without assuming insufficient funds or payment', async t => {
  for (const code of ['CARD_BALANCE_UNVERIFIED', 'CUSTOMER_RECOVERY_REQUIRES_REVIEW']) {
    const data = automatic('REVIEW_REQUIRED', 'FINISHED'); data.cards[0].last_error = code;
    const view = await reviewPanel(t, { view: data, now: Date.now(), offset: 0, fresh: true, eventsOpen: false }); assert.match(view.text(), new RegExp(code)); assert.match(view.text(), code === 'CARD_BALANCE_UNVERIFIED' ? /not confirmed insufficient funds/ : /Reconcile held attempts/); assert.equal(data.summary[0].collected_minor, '0');
  }
});

test('automatic audit money remains exact cents and system actors remain null through the API', async t => {
  const original = global.fetch; t.after(() => { global.fetch = original; }); const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token'); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); return new Response('{"automatic":true,"created_by":null,"submitted_by":null,"details":{"amountMinor":9223372036854775807,"providerCostMinor":120,"fondekaFeeMinor":100}}'); };
  const response = await api.cardFeeRecoveries.events(id, { limit: 50, offset: 0 }); assert.equal(response.automatic, true); assert.equal(response.created_by, null); assert.equal(response.submitted_by, null); assert.equal(response.details.amountMinor, '9223372036854775807'); assert.equal(response.details.providerCostMinor, '120'); assert.equal(calls[0].init.method, undefined); assert.equal(calls[0].init.cache, 'no-store');
});

test('the extra-collection review link opens the existing reimbursement queue with GET-only reads', async t => {
  const f = await app(t, { search: '?tab=reimbursements' }); assert.equal(f.work().tab, 'reimbursements'); assert.equal(f.calls.refunds.length, 1); assert.equal(f.calls.preview.length, 0); assert.equal(f.calls.submit.length, 0); assert.equal(f.calls.record.length, 0);
});
