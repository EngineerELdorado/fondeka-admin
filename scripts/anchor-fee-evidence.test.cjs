const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64'));
const helpers = load('lib/anchor-fee-evidence.js');
const dictionaries = Promise.all(['lib/anchor-fee-copy.js', 'lib/anchor-card-risk-copy.js', 'lib/anchor-fee-evidence-copy.js'].map(load)).then(([fee, risk, evidence]) => Object.fromEntries(['en', 'fr'].map(locale => [locale, { ...fee.anchorFeeCopy[locale], ...risk.anchorCardRiskCopy[locale], ...evidence.anchorFeeEvidenceCopy[locale] }])));
const uuid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', hash = 'a'.repeat(64), failure = status => Object.assign(new Error(`HTTP ${status}`), { status });
const item = (eligibility = 'ELIGIBLE') => ({ feeId: 'native_fee', feeVersion: 1, paymentId: 'native_payment', cardId: 7, accountId: 9, nativeCard: 'native_card', origin: 33, providerCostMinor: '50', fondekaFeeMinor: '50', eligibility });
const saved = (status = 'PREVIEW', items = [item()]) => ({ id: uuid, status, snapshot_hash: hash, snapshot: { items, ownFeeMinor: 50 }, expires_at: new Date(Date.now() + 1800000).toISOString(), debts: status === 'SUBMITTED' ? [{ id: uuid, card_id: 7, status: 'OUTSTANDING' }] : [] });
const preview = (items = [item()]) => ({ id: uuid, status: 'PREVIEW', previewHash: hash, items, summary: { eligibleFees: 1, heldFees: items.length - 1, customerAmountMinor: '100', providerCostMinor: '50', expectedFondekaRevenueMinor: '50', currency: 'USD' } });
const evidence = { fee_id: 'native_fee', source_kind: 'NATIVE_FEE', provider_transaction_id: null, payment_id: 'native_payment', native_card_id: 'native_card', card_id: 7, account_id: 9, amount_minor: '50', currency: 'USD', provider_status: 'COMPLETED', status: 'CONFIRMED', review_reason: 'CONFIRMED', debt_id: null, debt_status: null };
const sync = { walletScans: [{ account_id: 'fee_wallet', next_page: 2, last_run_at: new Date().toISOString(), completed_scan_at: null, lease_until: null }], issues: [], recentIssues: [], assessmentIssues: [] };
const dispatch = () => ({ id: 66, internal_reference: 'WITHDRAWAL-66', version: 0, status: 'PROCESSING', refunded_at: null, hasSubmissionEvidence: false, requiresProviderReview: true, events: [{ id: 77, version: 3, status: 'FAILED', locked_at: null, processed_at: null, dispatch_state: 'STARTED', stage_tracked: false, handler_started_at: null, failure_code: null, last_error: 'Provider dispatch requires reconciliation; automatic replay is blocked.' }] });
const money = value => value == null ? '—' : `${BigInt(value) / 100n}.${String(BigInt(value) % 100n).padStart(2, '0')} USD`;
const environments = new WeakMap();
function environment(t, entries = []) {
  if (environments.has(t)) return environments.get(t);
  const previous = { sessionStorage: global.sessionStorage, window: global.window, document: global.document, navigator: global.navigator }, data = new Map(entries), views = [], copied = [];
  global.sessionStorage = { getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  global.window = { location: { search: '' } }; global.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(global, 'navigator', { configurable: true, value: { clipboard: { writeText: async value => copied.push(value) } } });
  t.after(() => { views.forEach(view => view.unmount()); global.sessionStorage = previous.sessionStorage; global.window = previous.window; global.document = previous.document; Object.defineProperty(global, 'navigator', { configurable: true, value: previous.navigator }); });
  const env = { data, views, copied }; environments.set(t, env); return env;
}
async function mount(t, file, name, options = {}) {
  const env = options.env || environment(t), copy = (await dictionaries)[options.locale || 'en'];
  const text = (key, vars) => (copy[key] || key).replace(/\{\{(\w+)\}\}/g, (_, key) => vars?.[key]);
  const view = await mountComponent(path.join(root, file), { exportName: name, props: options.props || {}, modules: {
    '@/lib/api': { api: options.api || {} }, '@/lib/anchor-fee-evidence': await helpers,
    '@/lib/anchor-fee-collection': { anchorFeeAccess: profile => profile?.id && ['ADMIN', 'SUPER_ADMIN'].includes(profile.role) && profile.reportAccess?.restricted === false, formatFeeAmount: money },
    '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: options.profile || { id: 1, role: 'ADMIN', reportAccess: { restricted: false } }, enableRegulatorMode: options.reviewMode ?? false }) },
    '@/components/RegulatorPresentation': { PresentationLink: 'a' },
    './Common': { useFeeText: () => ({ text, locale: options.locale || 'en' }), Field: 'field', Notice: 'notice', TransactionLink: 'tx-link', feeDate: value => value || '—', feeFailure: error => error.code ? text(error.code) : error.message },
    '../anchor-fees/Common': { useFeeText: () => ({ text, locale: options.locale || 'en' }), Field: 'field', Notice: 'notice', feeDate: value => value || '—', feeFailure: error => error.code ? text(error.code) : error.message },
    './anchor-fees.module.css': {}, '../anchor-fees/anchor-fees.module.css': {}
  } }); env.views.push(view); await view.flush();
  const field = name => view.nodes().find(node => node.props.name === name).props;
  const change = async (name, value) => { field(name).onChange({ target: { value, checked: value } }); await view.flush(); };
  const form = async (index = 0) => { await view.nodes().filter(node => node.type === 'form')[index].props.onSubmit({ preventDefault() {} }); await view.flush(); };
  return { view, field, change, form, env };
}

test('evidence IDs, money and partial import results validate exact units and distinct confirmation channels', async () => {
  const h = await helpers; assert.equal(h.checkedProviderEvidence([evidence])[0], evidence);
  const wallet = { ...evidence, fee_id: 'wallet_movement', source_kind: 'WALLET_DEBIT', provider_transaction_id: 'real_movement' }; assert.equal(h.checkedProviderEvidence([wallet]).length, 1);
  assert.throws(() => h.checkedProviderEvidence([{ ...wallet, provider_transaction_id: null }])); assert.throws(() => h.checkedProviderEvidence([{ ...evidence, amount_minor: 9007199254740992 }]));
  assert.equal(h.evidenceMinor('9223372036854775807'), 9223372036854775807n); assert.throws(() => h.selectedEvidenceIds('1,1', 50, true)); assert.throws(() => h.selectedEvidenceIds(Array.from({ length: 201 }, (_, i) => `f_${i}`)));
  assert.equal(h.checkedEvidenceImport([{ webhookId: 1, imported: true }, { webhookId: 2, imported: false }], [1, 2]).length, 2); assert.throws(() => h.checkedEvidenceImport([{ webhookId: 1, imported: true }], [1, 2]));
});

test('historical assessment normalizes both POST and frozen GET shapes without treating held or duplicate evidence as revenue', async () => {
  const h = await helpers, items = [item(), { ...item('DUPLICATE_CONFIRMATION_EVIDENCE'), feeId: 'wallet_native_fee' }];
  const first = h.checkedDeclineAssessment(preview(items)), current = h.checkedDeclineAssessment(saved('PREVIEW', items));
  assert.deepEqual(first.summary, current.summary); assert.equal(current.summary.eligibleFees, 1); assert.equal(current.summary.heldFees, 1); assert.equal(current.summary.customerAmountMinor, '100'); assert.equal(current.summary.expectedFondekaRevenueMinor, '50');
  assert.equal(h.assessmentCanSubmit(first), false); assert.equal(h.assessmentCanSubmit(current), true);
  assert.throws(() => h.checkedDeclineAssessment({ ...preview(), summary: { ...preview().summary, customerAmountMinor: 10000 } }));
  assert.throws(() => h.checkedDeclineAssessment(saved(), uuid, 'b'.repeat(64))); assert.throws(() => h.checkedDeclineAssessment(saved('PREVIEW', [{ ...item(), providerCostMinor: '0' }])));
  assert.deepEqual(h.declinePreviewBody('native_fee', '0.50', 'review'), { feeIds: ['native_fee'], ownDeclineFeeMinor: 50, reason: 'review' });
  for (const own of ['', '-1', '0.001', '100.01']) assert.throws(() => h.declinePreviewBody('native_fee', own, 'review'));
});

test('withdrawal eligibility never infers safety from a missing stage timestamp and requires exact external review', async () => {
  const h = await helpers, view = h.checkedWithdrawalDispatch(dispatch(), 66), event = view.events[0]; assert.equal(h.withdrawalEventEligible(view, event), true);
  assert.throws(() => h.withdrawalResumeBody(view, 77, false, 'case', 'review')); assert.throws(() => h.withdrawalResumeBody(view, 77, true, '', 'review'));
  assert.deepEqual(h.withdrawalResumeBody(view, 77, true, 'case-123', 'review'), { eventId: 77, transactionVersion: 0, confirmedNoProviderSubmission: true, providerReviewReference: 'case-123', reason: 'review' });
  for (const patch of [{ hasSubmissionEvidence: true }, { refunded_at: new Date().toISOString() }, { status: 'COMPLETED' }]) assert.equal(h.withdrawalEventEligible({ ...view, ...patch }, event), false);
  for (const patch of [{ status: 'PENDING' }, { dispatch_state: 'COMPLETED' }, { processed_at: new Date().toISOString() }, { locked_at: new Date().toISOString() }, { last_error: 'Unrelated failure' }]) assert.equal(h.withdrawalEventEligible(view, { ...event, ...patch }), false);
});

test('provider monitor opens with GET only; bounded sync requires explicit assessment-aware consent', async t => {
  const calls = { reads: 0, sync: 0 }, api = { anchorCardRisk: { providerFees: async () => { calls.reads++; return [evidence]; }, providerFeeSync: async () => sync, syncProviderFees: async () => { calls.sync++; return { scanned: 200, recorded: 2, review: 1, assessmentAttempts: 1 }; } } };
  const f = await mount(t, 'components/anchor-fees/DeclineFeeEvidence.js', 'ProviderDeclineEvidence', { api, props: { onAssess() {} } }); assert.equal(calls.sync, 0); assert.match(f.view.text(), /decline alone creates no customer debt/);
  await f.view.click('Run reconciliation pass'); assert.equal(calls.sync, 0); await f.change('evidenceSyncConsent', true); await f.view.click('Run reconciliation pass'); assert.equal(calls.sync, 1); assert.equal(calls.reads, 2); assert.match(f.view.text(), /not collected fees/);
});

test('wallet evidence copies its real provider movement ID and import exposes partial failures without submitting an assessment', async t => {
  const calls = [], wallet = { ...evidence, fee_id: 'wallet_internal', source_kind: 'WALLET_DEBIT', provider_transaction_id: 'real_provider_txn' };
  const api = { anchorCardRisk: { providerFees: async () => [wallet], providerFeeSync: async () => sync, importProviderFees: async ids => { calls.push(ids); return [{ webhookId: 1, imported: true }, { webhookId: 2, imported: false, errorCode: 'PROVIDER_FEE_IMPORT_REQUIRES_REVIEW' }]; } } };
  const f = await mount(t, 'components/anchor-fees/DeclineFeeEvidence.js', 'ProviderDeclineEvidence', { api, props: { onAssess() {} } }); await f.view.click((await dictionaries).en.copy); assert.deepEqual(f.env.copied, ['real_provider_txn']);
  await f.change('evidenceWebhookIds', '1,2'); await f.form(); assert.deepEqual(calls, [[1, 2]]); assert.match(f.view.text(), /Import requires review/);
});

test('unallocated growth and stale scans remain warnings without invented financial totals', async t => {
  let count = 1; const api = { anchorCardRisk: { providerFees: async () => [], providerFeeSync: async () => ({ ...sync, issues: [{ reason: 'DECLINE_FEE_PAYMENT_ID_MISSING', count }], walletScans: [{ ...sync.walletScans[0], last_run_at: null }] }) } };
  const f = await mount(t, 'components/anchor-fees/DeclineFeeEvidence.js', 'ProviderDeclineEvidence', { api, props: { onAssess() {} } }); count = 3; await f.view.click('Refresh'); assert.match(f.view.text(), /grew from 1 to 3/); assert.match(f.view.text(), /older than five minutes/); assert.doesNotMatch(f.view.text(), /3.00 USD/);
});

async function assessment(t, options = {}) {
  const calls = { preview: [], get: 0, submit: [] }; let state = options.state || saved();
  const api = { anchorCardRisk: {
    previewDeclines: async body => { calls.preview.push(body); return options.preview ? options.preview(body) : preview(); },
    declineAssessment: async () => { calls.get++; return options.get ? options.get(state) : state; },
    submitDeclines: async (id, hash) => { calls.submit.push({ id, hash }); if (options.submit) return options.submit(); state = saved('SUBMITTED'); return { ...preview(), status: 'SUBMITTED' }; }
  } };
  const f = await mount(t, 'components/anchor-fees/DeclineFeeEvidence.js', 'HistoricalDeclineAssessment', { api, env: options.env, props: { adminId: 1, initialIds: ['native_fee'] } });
  const prepare = async () => { await f.change('assessmentOwnFee', '0.50'); await f.change('assessmentReason', 'verified historic fee'); await f.form(); };
  const approve = async () => { await f.change('assessmentReviewed', true); await f.form(1); };
  return { ...f, calls, prepare, approve, setState: next => { state = next; } };
}

test('historical preview creates no debt approval and submission uses only the fresh saved hash after deliberate review', async t => {
  const f = await assessment(t); assert.equal(f.calls.preview.length, 0); await f.prepare(); assert.equal(f.calls.preview[0].ownDeclineFeeMinor, 50); assert.equal(f.calls.submit.length, 0); assert.equal(f.field('assessmentReviewed').checked, false);
  await f.form(1); assert.equal(f.calls.submit.length, 0); await f.approve(); assert.deepEqual(f.calls.submit, [{ id: uuid, hash }]); assert.match(f.view.text(), /not confirmation of payment/); assert.equal(f.env.data.get('anchor-decline-assessment:1').includes('"pending":false'), true);
});

test('expired or changed historical snapshots cannot be approved and are not replaced automatically', async t => {
  const expired = await assessment(t, { state: { ...saved(), expires_at: '2020-01-01T00:00:00Z' } }); await expired.prepare(); assert.equal(expired.view.button('Approve historical fee assessment').disabled, true); assert.equal(expired.calls.submit.length, 0); expired.view.unmount(); expired.env.data.clear();
  const f = await assessment(t); await f.prepare(); await f.change('assessmentReviewed', true); f.setState({ ...saved(), snapshot_hash: 'b'.repeat(64) }); await f.form(1); assert.equal(f.calls.submit.length, 0); assert.equal(f.calls.preview.length, 1);
});

test('lost historical approval is recovered by GET after reload without another assessment POST', async t => {
  const env = environment(t), intent = { id: uuid, hash, pending: true }; env.data.set('anchor-decline-assessment:1', JSON.stringify(intent));
  const f = await assessment(t, { env, state: saved('SUBMITTED') }); assert.equal(f.calls.get, 1); assert.equal(f.calls.submit.length, 0); assert.equal(f.calls.preview.length, 0); assert.match(f.view.text(), /Assessment approved/);
});

test('a stale historical approval is read again and requires deliberate reapproval rather than an automatic replacement', async t => {
  const f = await assessment(t, { submit: () => { throw failure(409); } }); await f.prepare(); await f.approve();
  assert.equal(f.calls.submit.length, 1); assert.equal(f.calls.preview.length, 1); assert.equal(f.field('assessmentReviewed').checked, false);
  assert.equal(f.view.button('Approve historical fee assessment').disabled, true); assert.equal(JSON.parse(f.env.data.get('anchor-decline-assessment:1')).pending, false);
  await f.form(1); assert.equal(f.calls.submit.length, 1);
});

test('fee evidence and historical reads stop financial controls after denied access', async t => {
  let reads = 0, mutations = 0;
  const api = { anchorCardRisk: { providerFees: async () => { reads++; throw failure(403); }, providerFeeSync: async () => sync, syncProviderFees: async () => { mutations++; } } };
  const monitor = await mount(t, 'components/anchor-fees/DeclineFeeEvidence.js', 'ProviderDeclineEvidence', { api, props: { onAssess() {} } });
  assert.equal(monitor.view.button('Refresh').disabled, true); await monitor.view.click('Refresh'); await monitor.view.click('Run reconciliation pass'); assert.equal(reads, 1); assert.equal(mutations, 0); monitor.view.unmount();
  const f = await assessment(t, { get: () => { throw failure(403); } }); await f.prepare(); assert.equal(f.view.button('Approve historical fee assessment').disabled, true); assert.equal(f.calls.submit.length, 0);
});

async function withdrawal(t, options = {}) {
  const calls = { read: 0, resume: [], changed: 0 }, props = { adminId: 1, transaction: { transactionId: 66, action: 'WITHDRAW_FROM_CARD' }, onChanged: async () => { calls.changed++; } };
  const api = { anchorWithdrawalDispatch: { get: async () => { calls.read++; return options.get ? options.get() : dispatch(); }, resume: async (id, body) => { calls.resume.push({ id, body }); return options.resume ? options.resume(id, body) : { transactionId: id, eventId: body.eventId, status: 'QUEUED' }; } } };
  const f = await mount(t, 'components/cards/WithdrawalDispatchCheck.js', options.wrapper ? 'default' : 'WithdrawalDispatchInquiry', { api, props, env: options.env, profile: options.profile, reviewMode: options.reviewMode });
  const review = async () => { await f.view.click('Inspect dispatch'); f.view.nodes().find(node => node.props.name === 'withdrawalEvent').props.onChange(); await f.view.flush(); await f.change('withdrawalReviewReference', 'Anchor-and-payout/CASE-123'); await f.change('withdrawalReason', 'Both providers verified no submission'); await f.change('withdrawalConfirm', true); };
  return { ...f, calls, review };
}

test('withdrawal inspection is explicit and requires provider review despite a missing historical handler timestamp', async t => {
  const f = await withdrawal(t); assert.equal(f.calls.read, 0); await f.review(); assert.match(f.view.text(), /missing timestamp does not authorize replay/); assert.equal(f.calls.resume.length, 0); await f.form();
  assert.equal(f.calls.resume.length, 1); assert.deepEqual(f.calls.resume[0].body, { eventId: 77, transactionVersion: 0, confirmedNoProviderSubmission: true, providerReviewReference: 'Anchor-and-payout/CASE-123', reason: 'Both providers verified no submission' }); assert.equal(f.calls.changed, 1); assert.match(f.view.text(), /does not mean the withdrawal completed/);
});

test('withdrawals with submission evidence expose reconciliation instead of a fresh resume', async t => {
  const f = await withdrawal(t, { get: () => ({ ...dispatch(), hasSubmissionEvidence: true }) }); await f.view.click('Inspect dispatch'); assert.equal(f.field('withdrawalEvent').disabled, true); assert.equal(f.view.button('Resume this original dispatch').disabled, true); assert.match(f.view.text(), /reconciliation/); assert.equal(f.calls.resume.length, 0);
});

test('lost withdrawal resume keeps the exact event/version and replay resolves ALREADY_RESUMED after reload', async t => {
  const env = environment(t), f = await withdrawal(t, { env, resume: () => { throw failure(503); } }); await f.review(); await f.form(); const body = f.calls.resume[0].body; assert.ok(env.data.get('anchor-withdrawal-resume:1:66')); f.view.unmount();
  const restored = await withdrawal(t, { env, resume: (id, body) => ({ transactionId: id, eventId: body.eventId, status: 'ALREADY_RESUMED' }) }); assert.equal(restored.calls.resume.length, 0); await restored.view.click('Inspect dispatch'); await restored.form(); assert.deepEqual(restored.calls.resume[0].body, body); assert.equal(env.data.has('anchor-withdrawal-resume:1:66'), false);
});

test('withdrawal resume cannot submit without durable intent storage or after denied inspection', async t => {
  const f = await withdrawal(t); await f.review(); const set = global.sessionStorage.setItem; global.sessionStorage.setItem = () => { throw new Error('storage unavailable'); };
  await f.form(); assert.equal(f.calls.resume.length, 0); assert.match(f.view.text(), /session storage is required/); global.sessionStorage.setItem = set; f.view.unmount();
  const denied = await withdrawal(t, { get: () => { throw failure(403); } }); await denied.view.click('Inspect dispatch'); assert.equal(denied.view.button('Inspect dispatch').disabled, true); await denied.view.click('Inspect dispatch'); assert.equal(denied.calls.read, 1); assert.equal(denied.calls.resume.length, 0);
});

test('withdrawal controls reject restricted roles, review mode and unrelated transactions', async t => {
  for (const options of [{ profile: { id: 1, role: 'ASSISTANT', reportAccess: { restricted: false } } }, { reviewMode: true }, { profile: { id: 1, role: 'ADMIN', reportAccess: { restricted: true } } }]) { const f = await withdrawal(t, { ...options, wrapper: true }); assert.equal(f.view.nodes().length, 0); assert.equal(f.calls.read, 0); }
});

test('new API paths are authenticated no-store, preserve cents, and require 202 only for withdrawal resume', async t => {
  const original = global.fetch; t.after(() => { global.fetch = original; }); const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token'); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); return new Response('{"providerCostMinor":9223372036854775807,"amount_minor":50}', { status: url.endsWith('/resume') ? 202 : 200 }); };
  const read = await api.anchorCardRisk.providerFees({ limit: 50, offset: 100 }); assert.equal(read.providerCostMinor, '9223372036854775807'); await api.anchorCardRisk.providerFeeSync(); await api.anchorCardRisk.syncProviderFees(); await api.anchorCardRisk.importProviderFees([1, 2]); await api.anchorCardRisk.previewDeclines({ feeIds: ['wallet_internal'], ownDeclineFeeMinor: 50, reason: 'review' }); await api.anchorCardRisk.declineAssessment(uuid); await api.anchorCardRisk.submitDeclines(uuid, hash); await api.anchorWithdrawalDispatch.get(66); await api.anchorWithdrawalDispatch.resume(66, { eventId: 77 });
  assert.match(calls[0].url, /\/anchor\/card-risk\/provider-fees\?limit=50&offset=100$/); assert.deepEqual(JSON.parse(calls[6].init.body), { previewHash: hash }); assert.deepEqual(calls.map(call => call.init.method || 'GET'), ['GET', 'GET', 'POST', 'POST', 'POST', 'GET', 'POST', 'GET', 'POST']); assert.ok(calls.every(call => call.init.cache === 'no-store' && call.init.headers.Authorization === 'Bearer synthetic-admin-token'));
});

test('new evidence, assessment and withdrawal copy has matching English and French keys', async () => {
  const { anchorFeeEvidenceCopy } = await load('lib/anchor-fee-evidence-copy.js'); assert.deepEqual(Object.keys(anchorFeeEvidenceCopy.en).sort(), Object.keys(anchorFeeEvidenceCopy.fr).sort()); assert.match(anchorFeeEvidenceCopy.en.evidenceBillingRule, /no local attempt counter/); assert.match(anchorFeeEvidenceCopy.fr.withdrawalExternalReview, /Anchor et du fournisseur/);
});
