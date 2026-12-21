const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const React = require('react');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64'));
const fees = Promise.all([compileComponent(path.join(root, 'lib/anchor-fee-collection.js')), load('lib/profitability-reports.js')]).then(([factory, money]) => factory(React, { '@/lib/profitability-reports': money }));
const helpers = Promise.all([compileComponent(path.join(root, 'lib/anchor-purchase-recovery.js')), fees]).then(([factory, h]) => factory(React, { '@/lib/anchor-fee-collection': h }));
const copy = load('lib/anchor-fee-copy.js');
const batchId = 'b884c1c8-d762-491f-a332-120843b788fa', otherId = 'b884c1c8-d762-491f-a332-120843b788fb';
const profile = { id: 1, role: 'ADMIN', reportAccess: { restricted: false } }, noop = () => {};
const failure = (status, message = 'Request failed') => Object.assign(new Error(message), { status });
function fixture(status = 'READY', patch = {}) {
  return {
    batch: { id: batchId, from: '2026-12-18T00:00:00Z', to: '2026-12-19T22:17:00Z', feeCode: 'CARD_PURCHASE', status, version: 7, settingsVersion: 12, revenueAccountId: 'assigned-revenue', createdByAdminId: 1, submittedByAdminId: null, createdAt: new Date(Date.now() - 30000).toISOString(), expiresAt: status === 'BUILDING' ? null : new Date(Date.now() + 1800000).toISOString(), submittedAt: null, accessHttpStatus: 200, accessCheckedAt: new Date().toISOString(), accessConfirmedByAdminId: null, accessConfirmedAt: null, accessConfirmationReference: null, revenueVerified: true },
    totals: { considered: 3, evaluated: 3, eligible: 1, existing: 1, excluded: 1, review: 0, verifying: 0, plannedTotalMinor: '200', plannedProviderCostMinor: '100', plannedRevenueMinor: '100', fundedAtPreview: 1, fundedAtPreviewTotalMinor: '200', toQueue: status === 'QUEUED' ? 0 : 1, waitingForFunds: 0, waitingForProviderAccess: 0, accountingPending: 0, collectedTotalMinor: '0', collectedProviderCostMinor: '0', realizedRevenueMinor: '0', newChargesByStatus: {}, existingChargesByStatus: { FAILED: 1 } },
    currency: 'USD', reasons: {}, blockingReasons: status === 'BUILDING' ? ['PREVIEW_NOT_READY'] : [], canSubmit: status === 'READY', progressStatus: status === 'SUBMITTED' ? 'QUEUING' : status === 'QUEUED' ? 'PROCESSING' : status,
    ...patch
  };
}
function item(index = 0, id = batchId) {
  return { item: { batchId: id, paymentId: `payment-${index}-anc_card_pymt`, cardId: index + 1, state: index === 1 ? 'EXISTING' : index === 2 ? 'EXCLUDED' : 'ELIGIBLE', eligible: index !== 1 && index !== 2, reason: index === 1 ? 'EXISTING_OBLIGATION' : null, accountId: 9, cardReference: 'local-card', sourceId: 'native-card', productProviderId: 8, originTransactionId: 123, paymentAt: '2026-12-19T10:00:00Z', basisMinor: '5000', collectedMinor: '0', config: null, price: null, amountMinor: index === 2 ? '0' : '200', providerCostMinor: index === 2 ? '0' : '100', availableMinor: '1000', chargeReference: index === 1 ? 'existing-fee' : null, verifiedAt: new Date().toISOString() }, chargeStatus: index === 1 ? 'FAILED' : null, chargeErrorCode: null, providerChargeId: null, feeTransactionId: null, accounted: false, providerHttpStatus: null };
}
async function mount(t, file, options = {}) {
  const [h, fee, dictionary, common, workflow] = await Promise.all([helpers, fees, copy, compileComponent(path.join(root, 'components/anchor-fees/Common.js')), compileComponent(path.join(root, 'components/anchor-fees/usePurchaseRecovery.js'))]);
  const props = options.props || {};
  const view = await mountComponent(path.join(root, file), { exportName: options.exportName || 'default', props, modules: hooks => {
    const modules = {
      '@/lib/anchor-purchase-recovery': h, '@/lib/anchor-fee-collection': fee, '@/lib/api': { api: options.api || {} },
      '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: options.profile || profile }) },
      '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en', t: (key, vars) => { const value = dictionary.anchorFeeCopy[options.locale || 'en'][key.replace('anchorFees.', '')] || key; return value.replace(/\{\{(\w+)\}\}/g, (_, key) => String(vars?.[key])); } }) },
      '@/components/RegulatorPresentation': { PresentationLink: 'a' }, '@/components/ContentModal': { ContentModal: 'modal' }, './anchor-fees.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) },
      './Charges': { ChargeDetails: 'charge-details' }, './Payments': { __esModule: true, default: 'payment-activity' }, './PurchaseRecovery': { __esModule: true, default: 'purchase-recovery' },
      './PurchaseRecoveryPanels': { RecoveryAccess: 'access', RecoveryApproval: 'approval', RecoveryItemDetails: 'item-details', RecoveryMoney: 'money', RecoveryProgress: 'progress', recoveryReason: code => code },
      './ProviderFeeEvidence': { LegacyFeeReview: 'legacy-review', ProviderFeeImport: 'provider-import', ProviderFeeSources: 'provider-sources', ProviderFeeProof: 'provider-proof', ProviderFeeScopeSummary: 'provider-scope' }
    };
    return { ...modules, './Common': common(hooks, modules), './usePurchaseRecovery': workflow(hooks, modules) };
  } }); t.after(() => view.unmount()); await view.flush();
  const field = name => view.nodes().find(node => node.props.name === name).props;
  const change = async (name, value) => { const control = field(name); control.onChange({ target: { value, checked: value } }); await view.flush(); };
  const submitForm = async (index = 0) => { view.nodes().filter(node => node.type === 'form')[index].props.onSubmit({ preventDefault() {} }); await view.flush(); };
  return { view, props, field, change, submitForm };
}
async function workspace(t, options = {}) {
  const previous = { sessionStorage: global.sessionStorage, window: global.window, crypto: global.crypto };
  const h = await helpers, storage = options.storage || new Map(), calls = { preview: [], get: [], pages: [], sources: [], legacy: [], submit: [], probe: [], confirm: [], changed: 0, uuids: 0 };
  let state = options.initial || fixture('BUILDING');
  global.window = { location: { search: options.search || '' } };
  global.sessionStorage = { getItem: key => storage.get(key) || null, setItem: (key, value) => { if (options.storageFailure) throw new Error('Storage disabled'); storage.set(key, value); }, removeItem: key => storage.delete(key) };
  Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID: () => { calls.uuids++; return batchId; } } });
  t.after(() => { global.sessionStorage = previous.sessionStorage; global.window = previous.window; Object.defineProperty(global, 'crypto', { configurable: true, value: previous.crypto }); });
  if (options.saved) storage.set(h.recoveryStorageKey('1'), JSON.stringify(options.saved));
  const api = { anchorPurchaseRecovery: {
    preview: async body => { calls.preview.push(body); state = { ...state, batch: { ...state.batch, id: body.requestId, from: body.from, to: body.to, feeCode: body.feeCode, ...(Object.hasOwn(body, 'dateBasis') ? { dateBasis: body.dateBasis } : {}) } }; return options.preview ? options.preview(body, state) : state; },
    get: async id => { calls.get.push(id); return options.read ? options.read(id, calls.get.length, state) : state; },
    payments: async (id, query) => { calls.pages.push({ id, ...query }); return options.pages ? options.pages(id, query) : Array.from({ length: Math.min(query.limit, Math.max(0, state.totals.considered - query.offset)) }, (_, index) => item(index + query.offset, id)); },
    providerFees: async (id, query) => { calls.sources.push({ id, ...query }); return options.sources ? options.sources(id, query) : Array.from({ length: Math.min(query.limit, Math.max(0, state.providerFeeScope.debits - query.offset)) }, (_, index) => ({ proof: providerProof(index + query.offset), state: index + query.offset >= state.totals.considered ? 'UNMATCHED' : 'ELIGIBLE', reason: index + query.offset >= state.totals.considered ? 'PROVIDER_FEE_PAYMENT_NOT_IMPORTED' : null, cardId: null, originalTransactionId: null })); },
    confirmNoPriorFee: async (id, paymentId, body) => { calls.legacy.push({ id, paymentId, body }); if (options.legacy) return options.legacy(id, paymentId, body, state); state = { ...state, batch: { ...state.batch, status: 'BUILDING', version: body.version + 1, expiresAt: null }, canSubmit: false, progressStatus: 'BUILDING', blockingReasons: ['PREVIEW_NOT_READY'] }; return state; },
    submit: async (id, version) => { calls.submit.push({ id, version }); if (options.submit) return options.submit(id, version, state); state = { ...state, batch: { ...state.batch, status: 'SUBMITTED', version: version + 1 }, canSubmit: false, progressStatus: 'QUEUING' }; return state; },
    checkAccess: async id => { calls.probe.push(id); return options.probe ? options.probe(id, state) : state; },
    confirmAccess: async (id, body) => { calls.confirm.push({ id, body }); if (options.confirm) return options.confirm(id, body, state); state = { ...state, batch: { ...state.batch, version: body.version + 1, accessConfirmationReference: body.confirmationReference, accessConfirmedAt: new Date().toISOString(), accessConfirmedByAdminId: 1 } }; return state; }
  }, anchorCharges: { get: async reference => ({ reference, status: 'PENDING', amountMinor: '200', providerCostMinor: '100', fondekaRevenueMinor: '100', currency: 'USD', originTransactionId: 123 }) } };
  const props = { actor: '1', visible: options.visible ?? true, onChargesChanged: () => { calls.changed++; } };
  const f = await mount(t, 'components/anchor-fees/PurchaseRecovery.js', { exportName: 'PurchaseRecoveryWorkspace', api, props, locale: options.locale });
  const work = () => f.view.nodes().find(node => node.type === 'progress')?.props.work;
  const review = async () => { await f.view.click('Review recovery plan'); const approval = f.view.nodes().find(node => node.type === 'approval'); approval.props.onConfirm(true); await f.view.flush(); return f.view.nodes().find(node => node.type === 'approval'); };
  return { ...f, api, calls, storage, work, review, setState: next => { state = next; } };
}

function providerProof(index = 0, patch = {}) {
  return { providerId: `bill-${index}`, accountId: 'native-usd-fee-wallet', accountType: 'FEE_USD', transactionType: 'CardPayment', direction: 'Debit', currency: 'USD', amountMinor: '120', balanceBefore: '1000', balanceAfter: '880', createdAt: '2026-12-19T12:00:00Z', nativeCardId: 'native-card', paymentId: `payment-${index}-anc_card_pymt`, kind: 'PAYMENT_FEE', ...patch };
}
function providerFixture(status = 'READY') {
  const view = fixture(status);
  view.batch.dateBasis = 'PROVIDER_FEE_DATE';
  view.providerFeeScope = { debits: 4, billedAmountMinor: '480', unmatchedDebits: 1, unmatchedAmountMinor: '120', completedImportAt: new Date().toISOString(), importError: null };
  view.totals.plannedTotalMinor = '220'; view.totals.plannedProviderCostMinor = '120'; view.totals.fundedAtPreviewTotalMinor = '220';
  return view;
}

test('recovery scope uses exact UTC microseconds and rejects invalid, future or overly broad periods', async () => {
  const h = await helpers, now = Date.parse('2026-12-20T00:00:00Z');
  const request = h.recoveryPreviewRequest({ from: '2026-12-18T00:00:00.123456', to: '2026-12-19T22:17', feeCode: 'CARD_PURCHASE' }, batchId, now);
  assert.equal(request.from, '2026-12-18T00:00:00.123456Z'); assert.equal(request.to, '2026-12-19T22:17:00Z');
  assert.equal(h.recoveryMicros('2026-12-18T00:00:00.000001Z') - h.recoveryMicros('2026-12-18T00:00:00Z'), 1n);
  for (const patch of [{ from: '2026-12-17T23:59' }, { from: '2026-12-19T23:00', to: '2026-12-19T22:00' }, { to: '2026-12-20T00:00:00.000001' }, { from: '2026-02-30T00:00' }, { from: '2026-12-18T00:00:00.1234567' }]) assert.throws(() => h.recoveryPreviewRequest({ from: '2026-12-18T00:00:00', to: '2026-12-19T00:00', feeCode: 'CARD_PURCHASE', ...patch }, batchId, now));
  assert.throws(() => h.recoveryPreviewRequest({ from: '2026-12-18T00:00:00', to: '2027-01-19T00:00:00', feeCode: 'CARD_PURCHASE' }, batchId, Date.parse('2027-02-01Z')));
});

test('validators keep new and existing status groups separate and require accounted split identities', async () => {
  const h = await helpers, view = fixture(); assert.equal(h.checkedRecoveryView(view, batchId), view);
  for (const candidate of [{ ...view, currency: 'CDF' }, { ...view, totals: { ...view.totals, plannedRevenueMinor: '200' } }, { ...view, totals: { ...view.totals, collectedTotalMinor: 9007199254740992 } }, { ...view, blockingReasons: ['SETTINGS_CHANGED'] }]) assert.throws(() => h.checkedRecoveryView(candidate, batchId));
  assert.throws(() => h.checkedRecoveryView(view, otherId)); assert.throws(() => h.checkedRecoveryItems([item(), item()], batchId));
  assert.throws(() => h.checkedRecoveryItems([{ ...item(), item: { ...item().item, batchId: otherId } }], batchId));
  assert.equal(h.checkedRecoveryItems([{ ...item(), item: { ...item().item, availableMinor: '-100' } }], batchId).length, 1);
  assert.equal(h.checkedRecoveryList([view.batch], 20).length, 1);
});

test('approval requires current server permission, destination verification and recent access evidence', async () => {
  const h = await helpers, view = fixture(), now = Date.now(); assert.equal(h.recoveryMaySubmit(view, now), true);
  for (const patch of [{ revenueVerified: false }, { expiresAt: new Date(now - 1).toISOString() }, { accessCheckedAt: new Date(now - 901000).toISOString() }]) assert.equal(h.recoveryMaySubmit({ ...view, batch: { ...view.batch, ...patch } }, now), false);
  assert.equal(h.recoveryMaySubmit({ ...view, canSubmit: false }), false);
  const asserted = { ...view, batch: { ...view.batch, accessHttpStatus: 403, accessConfirmedAt: new Date().toISOString() } }; assert.equal(h.recoveryMaySubmit(asserted), true);
  asserted.batch.revenueVerified = false; assert.equal(h.recoveryMaySubmit(asserted), false);
});

test('saved intents retain the exact UUID/scope and frozen zero version without storing financial rows', async () => {
  const h = await helpers, request = h.recoveryPreviewRequest({ from: '2026-12-18T00:00:00.123456', to: '2026-12-19T00:00', feeCode: 'CARD_PURCHASE' }, batchId);
  const saved = { actor: '1', batchId, request, submissionVersion: 0 }; assert.deepEqual(h.readRecoveryIntent(JSON.stringify(saved), '1'), saved);
  assert.throws(() => h.readRecoveryIntent(JSON.stringify(saved), '2')); assert.throws(() => h.readRecoveryIntent(JSON.stringify({ ...saved, request: { ...request, amount: 200 } }), '1'));
  assert.throws(() => h.recoveryConfirmation(1, 'secret\nvalue')); assert.deepEqual(h.recoveryConfirmation(7, ' case-123 '), { version: 7, confirmationReference: 'case-123' });
});

test('recovery API uses exact cents, no-store admin calls, 202 previews/submission and version-only approval', async t => {
  const previous = global.fetch; t.after(() => { global.fetch = previous; }); const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token'); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); return new Response('{"plannedTotalMinor":9223372036854775807,"amountMinor":200,"availableMinor":-100}', { status: init?.method === 'POST' && (!url.includes('/check-access') && !url.includes('/confirm-provider-access')) ? 202 : 200, headers: { 'content-type': 'application/json' } }); };
  const response = await api.anchorPurchaseRecovery.preview({ requestId: batchId }); assert.equal(response.plannedTotalMinor, '9223372036854775807'); assert.equal(response.availableMinor, '-100');
  await api.anchorPurchaseRecovery.list({ limit: 20, offset: 20 }); await api.anchorPurchaseRecovery.get(batchId); await api.anchorPurchaseRecovery.payments(batchId, { limit: 50, offset: 100 }); await api.anchorPurchaseRecovery.checkAccess(batchId); await api.anchorPurchaseRecovery.confirmAccess(batchId, { version: 7, confirmationReference: 'case-123' }); await api.anchorPurchaseRecovery.submit(batchId, 8);
  assert.deepEqual(JSON.parse(calls.at(-1).init.body), { version: 8 }); assert.match(calls[3].url, /\/payments\?limit=50&offset=100$/); assert.equal(calls[4].init.body, undefined); assert.equal(calls[4].init.method, 'POST'); assert.ok(calls.every(call => call.init.cache === 'no-store' && call.init.headers.Authorization === 'Bearer synthetic-admin-token'));
  global.fetch = async () => new Response('{}', { status: 200 }); await assert.rejects(api.anchorPurchaseRecovery.submit(batchId, 8), error => error.code === 'recoveryUnconfirmed');
});

test('opening recovery creates no preview, diagnostic, assertion or approval; only full admins can mount it', async t => {
  const f = await workspace(t); assert.equal(f.calls.preview.length, 0); assert.equal(f.calls.probe.length, 0); assert.equal(f.calls.confirm.length, 0); assert.equal(f.calls.submit.length, 0);
  for (const denied of [{ ...profile, role: 'ASSISTANT' }, { ...profile, role: 'STAFF' }, { ...profile, reportAccess: { restricted: true } }]) { const blocked = await mount(t, 'components/anchor-fees/PurchaseRecovery.js', { profile: denied }); assert.equal(blocked.view.nodes().length, 0); }
});

test('preview persists its exact scope before POST and does not approve any fees', async t => {
  let stored; const f = await workspace(t, { initial: fixture(), preview: (body, state) => { stored = [...f.storage.values()][0]; return state; } });
  await f.submitForm(); assert.equal(f.calls.preview.length, 1); assert.equal(JSON.parse(stored).request.requestId, batchId); assert.equal(f.calls.submit.length, 0); assert.equal(f.calls.probe.length, 0); assert.equal(f.calls.pages[0].limit, 50); assert.ok(f.work().view);
});

test('lost preview replies recover by GET after reload or replay exactly the same saved request if still missing', async t => {
  const storage = new Map(), first = await workspace(t, { storage, preview: () => { throw new Error('Lost'); }, read: () => { throw failure(404); } });
  await first.submitForm(); const request = first.calls.preview[0]; first.view.unmount();
  const next = await workspace(t, { storage, read: () => { throw failure(404); } }); assert.equal(next.calls.preview.length, 0); assert.equal(next.field('recoveryfrom').disabled, undefined);
  await next.submitForm(); assert.deepEqual(next.calls.preview[0], request); assert.equal(next.calls.uuids, 0);
});

test('storage failure blocks preview writes, and duplicate clicks cannot create a second intent', async t => {
  const failed = await workspace(t, { storageFailure: true }); await failed.submitForm(); assert.equal(failed.calls.preview.length, 0);
  let release; const f = await workspace(t, { preview: (_request, state) => new Promise(resolve => { release = () => resolve(state); }) }); await f.submitForm(); await f.submitForm(); assert.equal(f.calls.preview.length, 1); release(); await f.view.flush();
});

test('saved batches reload via GET and visible-page pagination never changes full-batch totals', async t => {
  const view = fixture(); view.totals.considered = 60;
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: view }); assert.equal(f.calls.preview.length, 0); assert.equal(f.calls.submit.length, 0);
  await f.view.click('Next'); assert.equal(f.calls.pages.at(-1).offset, 50); assert.equal(f.work().view.totals.plannedTotalMinor, '200'); assert.equal(f.work().rows.length, 10);
});

test('approval is explicit, sends the reviewed returned version only, and covers fees waiting for funds', async t => {
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: fixture() }); await f.view.click('Review recovery plan'); let approval = f.view.nodes().find(node => node.type === 'approval'); approval.props.onSubmit(); await f.view.flush(); assert.equal(f.calls.submit.length, 0);
  approval = await f.review(); approval.props.onSubmit(); approval.props.onSubmit(); await f.view.flush(); assert.deepEqual(f.calls.submit, [{ id: batchId, version: 7 }]); assert.match(f.view.text(), /not confirmation of payment/);
  const h = await helpers, funds = fixture(); funds.totals.fundedAtPreview = 0; funds.totals.fundedAtPreviewTotalMinor = '0'; assert.equal(h.recoveryMaySubmit(funds), true);
});

test('expired plans remain reviewable without approval; unreadable plans cannot be reviewed and are not replaced automatically', async t => {
  const expired = fixture(); expired.batch.expiresAt = new Date(Date.now() - 1).toISOString();
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: expired }); assert.equal(f.view.button('Review recovery plan').disabled, false); assert.equal(f.calls.preview.length, 0);
  await f.view.click('Review recovery plan'); const expiredApproval = f.view.nodes().find(node => node.type === 'approval'); assert.equal(expiredApproval.props.allowed, false); assert.ok(expiredApproval.props.blockingReasons.includes('PREVIEW_EXPIRED')); expiredApproval.props.onSubmit(); await f.view.flush(); assert.equal(f.calls.submit.length, 0);
  const missing = await workspace(t, { saved: { actor: '1', batchId }, initial: fixture(), pages: () => { throw failure(503); } }); assert.equal(missing.view.button('Review recovery plan').disabled, true);
  const changed = await workspace(t, { saved: { actor: '1', batchId }, initial: fixture() }); const approval = await changed.review(); const newer = fixture(); newer.batch.version = 8; newer.totals.plannedTotalMinor = '300'; newer.totals.plannedRevenueMinor = '200'; changed.setState(newer); await changed.work().refresh(); await changed.view.flush(); approval.props.onSubmit(); await changed.view.flush(); assert.equal(changed.calls.submit.length, 0);
});

test('review opens and explains stale access evidence even when the saved server preview still reports ready', async t => {
  const stale = fixture(); stale.batch.accessCheckedAt = new Date(Date.now() - 901000).toISOString();
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: stale });
  assert.equal(f.work().view.canSubmit, true); assert.equal(f.view.button('Review recovery plan').disabled, false);
  await f.view.click('Review recovery plan'); const approval = f.view.nodes().find(node => node.type === 'approval');
  assert.equal(approval.props.allowed, false); assert.ok(approval.props.blockingReasons.includes('ACCESS_CHECK_REQUIRED')); assert.ok(approval.props.blockingReasons.includes('REVENUE_ACCOUNT_UNVERIFIED'));
  approval.props.onConfirm(true); await f.view.flush(); f.view.nodes().find(node => node.type === 'approval').props.onSubmit(); await f.view.flush();
  assert.equal(f.calls.submit.length, 0); assert.equal(f.calls.preview.length, 0); assert.equal(f.calls.probe.length, 0); assert.equal(f.calls.confirm.length, 0);
});

test('server-blocked saved plans can be read but never approved by opening review', async t => {
  const view = fixture('READY', { canSubmit: false, blockingReasons: ['COLLECTION_DISABLED'] });
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: view });
  await f.view.click('Review recovery plan'); const approval = f.view.nodes().find(node => node.type === 'approval'); assert.equal(approval.props.allowed, false); assert.deepEqual(approval.props.blockingReasons, ['COLLECTION_DISABLED']);
  approval.props.onSubmit(); await f.view.flush(); assert.equal(f.calls.submit.length, 0);
});

test('lost approval keeps one saved version across reload and an explicit retry never changes amounts or batch', async t => {
  const storage = new Map(), first = await workspace(t, { storage, saved: { actor: '1', batchId }, initial: fixture(), submit: () => { throw new Error('Lost response'); } });
  (await first.review()).props.onSubmit(); await first.view.flush(); assert.deepEqual(first.calls.submit, [{ id: batchId, version: 7 }]); first.view.unmount();
  const next = await workspace(t, { storage, initial: fixture() }); assert.equal(next.calls.submit.length, 0); assert.equal(next.calls.preview.length, 0); await next.view.click('Recover saved approval'); assert.deepEqual(next.calls.submit, [{ id: batchId, version: 7 }]);
});

test('a saved successful approval is resolved by GET without another POST', async t => {
  const f = await workspace(t, { saved: { actor: '1', batchId, submissionVersion: 7 }, initial: fixture('SUBMITTED') }); assert.equal(f.calls.submit.length, 0); assert.equal(f.work().locator.submissionVersion, undefined); assert.match(f.view.text(), /plan was approved/);
});

test('a stale approval refreshes the new version without auto-approval or a new preview', async t => {
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: fixture(), submit: () => { const state = fixture(); state.batch.version = 9; f.setState(state); throw failure(409, 'Preview changed'); } });
  (await f.review()).props.onSubmit(); await f.view.flush(); assert.equal(f.calls.submit.length, 1); assert.equal(f.calls.preview.length, 0); assert.equal(f.work().view.batch.version, 9); assert.equal(f.work().locator.submissionVersion, undefined); assert.match(f.view.text(), /Preview changed/);
});

test('access diagnostics and operator confirmation are explicit, preserve the original diagnostic and refetch after writing', async t => {
  const state = fixture(); state.batch.accessHttpStatus = 403; state.batch.revenueVerified = false; state.canSubmit = false; state.blockingReasons = ['PROVIDER_ACCESS_FORBIDDEN', 'REVENUE_ACCOUNT_UNVERIFIED'];
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: state }); assert.equal(f.calls.probe.length, 0); await f.work().checkAccess(); await f.view.flush(); assert.deepEqual(f.calls.probe, [batchId]);
  await f.work().confirmAccess(' case-123 '); await f.view.flush(); assert.deepEqual(f.calls.confirm, [{ id: batchId, body: { version: 7, confirmationReference: 'case-123' } }]); assert.equal(f.work().view.batch.accessHttpStatus, 403); assert.equal(f.view.button('Review recovery plan').disabled, false); assert.ok(f.calls.get.length >= 3);
  await f.view.click('Review recovery plan'); assert.equal(f.view.nodes().find(node => node.type === 'approval').props.allowed, false); assert.equal(f.calls.submit.length, 0);
});

test('queued funds and accounting-pending fees remain visible while old obligations have separate status counts', async t => {
  const state = fixture('QUEUED'); state.progressStatus = 'ACCOUNTING_PENDING'; state.totals.newChargesByStatus = { COMPLETED: 1 }; state.totals.accountingPending = 1;
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: state, pages: (id, query) => Array.from({ length: 3 }, (_, index) => ({ ...item(index, id), chargeStatus: index === 0 ? 'QUEUED' : 'COMPLETED', chargeErrorCode: index === 0 ? 'WAITING_FOR_CARD_FUNDS' : null, accounted: false })) });
  assert.match(f.view.text(), /WAITING_FOR_CARD_FUNDS/); assert.match(f.view.text(), /Accounting pending/); assert.match(f.view.text(), /Existing charges · tracked only/); assert.equal(f.work().view.totals.collectedTotalMinor, '0'); assert.equal(f.calls.submit.length, 0);
});

test('hidden recovery views read no selected batch and perform no automatic writes', async t => {
  const f = await workspace(t, { saved: { actor: '1', batchId }, visible: false }); assert.equal(f.calls.get.length, 0);
  f.props.visible = true; await f.view.flush(); assert.equal(f.calls.get.length, 1); assert.equal(f.calls.preview.length, 0); assert.equal(f.calls.probe.length, 0); assert.equal(f.calls.submit.length, 0);
});

test('progress polling is bounded, GET-only, slower for funds and stopped for review/paused/terminal outcomes', async () => {
  const h = await helpers;
  for (const status of ['BUILDING', 'QUEUING', 'PROCESSING', 'ACCOUNTING_PENDING', 'WAITING_FOR_FUNDS']) assert.equal(h.recoveryNeedsPolling({ progressStatus: status }), true);
  for (const status of ['READY', 'BLOCKED_BY_PROVIDER', 'PAUSED', 'NEEDS_REVIEW', 'COMPLETED_WITH_FAILURES', 'COMPLETED']) assert.equal(h.recoveryNeedsPolling({ progressStatus: status }), false);
  assert.equal(h.recoveryPollDelay({ progressStatus: 'WAITING_FOR_FUNDS' }), 30000); assert.equal(h.recoveryPollDelay({ progressStatus: 'BUILDING' }), 10000);
});

test('the live poller stops after twelve checks, pauses when hidden and resumes only from an explicit refresh', async t => {
  const savedSet = global.setTimeout, savedClear = global.clearTimeout, timers = new Map(); let serial = 0;
  global.setTimeout = (fn, delay) => { const id = ++serial; timers.set(id, { fn, delay }); return id; }; global.clearTimeout = id => timers.delete(id);
  t.after(() => { global.setTimeout = savedSet; global.clearTimeout = savedClear; });
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: fixture('BUILDING') });
  f.props.visible = false; await f.view.flush(); assert.ok(![...timers.values()].some(timer => timer.delay === 10000));
  f.props.visible = true; await f.view.flush();
  for (let index = 0; index < 12; index++) { const next = [...timers.entries()].find(([, timer]) => timer.delay === 10000); assert.ok(next, `poll ${index}`); timers.delete(next[0]); next[1].fn(); await f.view.flush(); }
  assert.ok(![...timers.values()].some(timer => timer.delay === 10000)); assert.equal(f.calls.preview.length, 0); assert.equal(f.calls.submit.length, 0); assert.equal(f.calls.probe.length, 0);
  await f.work().refresh(); await f.view.flush(); assert.ok([...timers.values()].some(timer => timer.delay === 10000));
});

test('saved batch history is a bounded plain-array page and opening it performs no mutation', async t => {
  const queries = [], opened = [], f = await mount(t, 'components/anchor-fees/PurchaseRecovery.js', { exportName: 'RecoveryBatches', props: { visible: true, disabled: false, onOpen: id => opened.push(id) }, api: { anchorPurchaseRecovery: { list: async query => { queries.push(query); return query.offset ? [] : Array.from({ length: 20 }, () => fixture().batch); } } } });
  assert.equal(queries.length, 0); f.view.nodes().find(node => node.type === 'details').props.onToggle({ currentTarget: { open: true } }); await f.view.flush(); assert.deepEqual(queries, [{ limit: 20, offset: 0 }]);
  await f.view.click('Next'); assert.deepEqual(queries.at(-1), { limit: 20, offset: 20 }); assert.equal(f.view.button('Next').disabled, true); assert.match(f.view.text(), /without an overall count/);
  await f.change('purchaseRecoveryBatchId', batchId); await f.submitForm(); assert.deepEqual(opened, [batchId]);
});

test('a provider-blocked batch stays paused until an explicit access action and never resubmits a held charge', async t => {
  const state = fixture('QUEUED'); state.progressStatus = 'BLOCKED_BY_PROVIDER'; state.canSubmit = false; state.batch.accessHttpStatus = 403; state.blockingReasons = ['PROVIDER_ACCESS_FORBIDDEN']; state.totals.newChargesByStatus = { REVIEW_REQUIRED: 1 };
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: state }); assert.equal(f.calls.probe.length, 0); assert.equal(f.calls.submit.length, 0);
  await f.work().checkAccess(); await f.view.flush(); assert.equal(f.calls.probe.length, 1); assert.equal(f.calls.submit.length, 0); assert.equal(f.calls.preview.length, 0); assert.equal(f.work().view.progressStatus, 'BLOCKED_BY_PROVIDER');
});

test('purchase recovery deep links select the existing payment tab and keep monitoring and fee recovery separate', async t => {
  const navigation = await load('lib/anchor-fee-navigation.js'); assert.equal(navigation.feeTaskFromLocation('', '#purchase-fee-recovery'), 'payments'); assert.equal(navigation.feeTaskFromLocation(`?purchaseRecoveryBatchId=${batchId}`), 'payments');
  const previous = global.window; global.window = { location: { pathname: '/dashboard/cards/anchor-fees', search: '', hash: '#purchase-fee-recovery' }, history: { replaceState() {} } }; t.after(() => { global.window = previous; });
  const f = await mount(t, 'components/anchor-fees/PaymentTools.js', { props: { visible: true } }); assert.ok(f.view.nodes().some(node => node.type === 'purchase-recovery' && node.props.visible)); assert.ok(f.view.nodes().some(node => node.type === 'payment-activity' && !node.props.visible));
  await f.view.click('Payment activity'); assert.ok(f.view.nodes().some(node => node.type === 'payment-activity' && node.props.visible));
});

test('approval UI explains waiting funds and requires a deliberate unchecked confirmation', async t => {
  let writes = 0; const f = await mount(t, 'components/anchor-fees/PurchaseRecoveryPanels.js', { exportName: 'RecoveryApproval', props: { view: fixture(), allowed: true, confirmed: false, onConfirm: noop, onSubmit: () => { writes++; }, onClose: noop, busy: false } });
  assert.equal(f.field('confirmPurchaseRecovery').checked, false); await f.submitForm(); assert.equal(writes, 0); assert.match(f.view.text(), /including those waiting for available card funds/);
});

test('blocked approval dialogs explain the cause in English/French and retain disabled consent and submission', async t => {
  for (const locale of ['en', 'fr']) {
    let writes = 0;
    const f = await mount(t, 'components/anchor-fees/PurchaseRecoveryPanels.js', { exportName: 'RecoveryApproval', locale, props: { view: fixture(), allowed: false, blockingReasons: ['ACCESS_CHECK_REQUIRED'], confirmed: false, onConfirm: noop, onSubmit: () => { writes++; }, onClose: noop, busy: false } });
    assert.equal(f.field('confirmPurchaseRecovery').disabled, true); assert.equal(f.view.nodes().find(node => node.type === 'button' && node.props.type === 'submit').props.disabled, true);
    assert.match(f.view.text(), /15 minutes/); await f.submitForm(); assert.equal(writes, 0);
  }
});

test('stale provider evidence can be checked from the approval dialog, then the updated plan must be reviewed and confirmed', async t => {
  const stale = fixture();stale.canSubmit = false;stale.blockingReasons = ['ACCESS_CHECK_REQUIRED'];stale.batch.accessCheckedAt = new Date(Date.now() - 901000).toISOString();
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: stale, probe: (_id, state) => { const updated = { ...state, batch: { ...state.batch, accessCheckedAt: new Date().toISOString() }, canSubmit: true, blockingReasons: [] };f.setState(updated);return updated; } });
  await f.view.click('Review recovery plan');let approval = f.view.nodes().find(node => node.type === 'approval');assert.equal(approval.props.allowed, false);assert.equal(approval.props.accessControls.type, 'access');assert.equal(f.calls.probe.length, 0);assert.equal(f.calls.submit.length, 0);
  await approval.props.accessControls.props.work.checkAccess();await f.view.flush();approval = f.view.nodes().find(node => node.type === 'approval');assert.equal(f.calls.probe.length, 1);assert.equal(approval.props.allowed, false);assert.ok(approval.props.onReviewLatest);assert.equal(f.calls.submit.length, 0);
  approval.props.onReviewLatest();await f.view.flush();approval = f.view.nodes().find(node => node.type === 'approval');assert.equal(approval.props.allowed, true);assert.equal(approval.props.confirmed, false);approval.props.onSubmit();await f.view.flush();assert.equal(f.calls.submit.length, 0);
  approval.props.onConfirm(true);await f.view.flush();approval = f.view.nodes().find(node => node.type === 'approval');approval.props.onSubmit();await f.view.flush();assert.deepEqual(f.calls.submit, [{ id: batchId, version: 7 }]);assert.equal(f.calls.preview.length, 0);
});

test('an expired purchase preview offers a fresh preparation action without creating or approving a replacement automatically', async t => {
  const expired = fixture();expired.batch.expiresAt = new Date(Date.now() - 1).toISOString();
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: expired });await f.view.click('Review recovery plan');const approval = f.view.nodes().find(node => node.type === 'approval');assert.equal(approval.props.allowed, false);assert.ok(approval.props.onNewPreview);approval.props.onNewPreview();await f.view.flush();assert.equal(f.calls.preview.length, 0);assert.equal(f.calls.submit.length, 0);assert.equal(f.view.nodes().some(node => node.type === 'approval'), false);assert.ok(f.field('recoveryfrom'));
});

test('a plan approved elsewhere leaves the old approval dialog and follows its existing progress without another POST', async t => {
  const f = await workspace(t, { saved: { actor: '1', batchId }, initial: fixture() });await f.review();assert.ok(f.view.nodes().some(node => node.type === 'approval'));f.setState(fixture('SUBMITTED'));await f.work().refresh();await f.view.flush();assert.ok(!f.view.nodes().some(node => node.type === 'approval'));assert.equal(f.calls.submit.length, 0);assert.equal(f.work().view.batch.status, 'SUBMITTED');
});

test('blocked dialogs expose refresh and re-review actions without enabling consent or approval prematurely', async t => {
  let refreshed = 0, reviewed = 0, writes = 0;
  const f = await mount(t, 'components/anchor-fees/PurchaseRecoveryPanels.js', { exportName: 'RecoveryApproval', props: { view: fixture(), allowed: false, confirmed: false, blockingReasons: ['REVIEW_CHANGED'], busy: false, onConfirm: noop, onSubmit: () => { writes++; }, onClose: noop, onRefresh: () => { refreshed++; }, onReviewLatest: () => { reviewed++; } } });
  assert.equal(f.field('confirmPurchaseRecovery').disabled, true);assert.match(f.view.text(), /older review/);await f.view.click('Refresh saved plan');await f.view.click('Review updated plan');assert.equal(refreshed, 1);assert.equal(reviewed, 1);await f.submitForm();assert.equal(writes, 0);
});

test('existing-only missed-fee plans point to unpaid fee recovery instead of allowing a second assessment', async t => {
  const f = await mount(t, 'components/anchor-fees/PurchaseRecoveryPanels.js', { exportName: 'RecoveryApproval', props: { view: fixture(), allowed: false, blockingReasons: ['NO_NEW_ELIGIBLE_FEES'], confirmed: false, onConfirm: noop, onSubmit: noop, onClose: noop, busy: false } });assert.ok(f.view.nodes().some(node => node.type === 'a' && node.props.href === '/dashboard/cards/fee-recoveries'));assert.equal(f.field('confirmPurchaseRecovery').disabled, true);
  const h = await helpers;assert.ok(h.recoveryReviewBlockers({ ...fixture(), canSubmit: false }).includes('SERVER_APPROVAL_REQUIRED'));
});

test('operator assertion UI does not claim provider verification and cannot submit with an unchecked consent', async t => {
  let writes = 0; const view = fixture(); view.batch.accessHttpStatus = 403;
  const f = await mount(t, 'components/anchor-fees/PurchaseRecoveryPanels.js', { exportName: 'RecoveryAccess', props: { work: { ready: true, fresh: true, rows: [], view, locator: {}, now: Date.now(), confirmAccess: () => writes++, checkAccess: noop }, reference: 'case-123', setReference: noop, confirmed: false, setConfirmed: noop } });
  await f.submitForm(); assert.equal(writes, 0); assert.match(f.view.text(), /HTTP 403/); assert.match(f.view.text(), /not provider verification/); assert.match(f.view.text(), /never an API key/);
});

test('recovery links and the English/French reason/state dictionaries cover the returned contract', async t => {
  const dictionary = (await copy).anchorFeeCopy, h = await helpers;
  assert.deepEqual(Object.keys(dictionary.en).sort(), Object.keys(dictionary.fr).sort());
  for (const state of h.recoveryProgressStates) assert.ok(dictionary.fr[`recoveryProgress_${state}`]);
  const f = await mount(t, 'components/anchor-fees/PurchaseRecoveryPanels.js', { exportName: 'RecoveryItemDetails', locale: 'fr', props: { row: { ...item(), feeTransactionId: 456, chargeStatus: 'COMPLETED', accounted: false }, onClose: noop, onCharge: noop } });
  assert.match(f.view.text(), /Base de l’autorisation/); const links = f.view.nodes().filter(node => node.type === 'a').map(node => node.props.href); assert.ok(links.includes('/dashboard/cards/cards?cardId=1')); assert.ok(links.includes('/dashboard/accounts/accounts/9'));
  const transactionIds = f.view.nodes().filter(node => node.type?.name === 'TransactionLink').map(node => node.props.id); assert.deepEqual(transactionIds, [123, 456]);
});

test('date basis is part of request identity, saved intents and approval consent; old requests retain omission', async () => {
  const h = await helpers, scope = { from: '2026-12-18T00:00:00Z', to: '2026-12-19T22:17:00Z', feeCode: 'CARD_PURCHASE' };
  const old = h.recoveryPreviewRequest(scope, batchId);
  assert.equal(Object.hasOwn(old, 'dateBasis'), false);
  assert.equal(h.defaultRecoveryDraft().dateBasis, 'PURCHASE_DATE');
  assert.equal(h.recoveryDateBasis(null), 'PURCHASE_DATE');
  const request = h.recoveryPreviewRequest({ ...scope, dateBasis: 'PROVIDER_FEE_DATE' }, batchId);
  const saved = { actor: '1', batchId, request, dateBasis: 'PROVIDER_FEE_DATE' };
  assert.deepEqual(h.readRecoveryIntent(JSON.stringify(saved), '1'), saved);
  assert.throws(() => h.readRecoveryIntent(JSON.stringify({ ...saved, dateBasis: 'PURCHASE_DATE' }), '1'));
  assert.throws(() => h.recoveryPreviewRequest({ ...scope, dateBasis: 'OTHER' }, batchId));
  assert.throws(() => h.checkedRecoveryView(fixture(), batchId, request));
  assert.throws(() => h.checkedRecoveryView(providerFixture(), batchId, old));
  assert.equal(h.checkedRecoveryView(providerFixture(), batchId, request).batch.dateBasis, 'PROVIDER_FEE_DATE');
  const view = providerFixture(); assert.notEqual(h.recoveryReviewKey(view), h.recoveryReviewKey({ ...view, providerFeeScope: { ...view.providerFeeScope, unmatchedAmountMinor: '240' } }));
});

test('provider evidence validates exact cents, signed balance deltas, identities and unmatched scope independently', async () => {
  const h = await helpers, proof = providerProof(0, { amountMinor: '9223372036854775807', balanceBefore: '0', balanceAfter: '-9223372036854775807' });
  assert.equal(h.checkedProviderFeeProof(proof), proof);
  for (const patch of [{ balanceAfter: '0' }, { transactionType: 'CardFee' }, { kind: 'CARD_FEE' }, { direction: 'Credit' }, { accountType: 'REVENUE_USD' }, { amountMinor: 9007199254740992 }]) assert.throws(() => h.checkedProviderFeeProof({ ...proof, ...patch }));
  assert.equal(h.checkedProviderFeeSources([{ proof: providerProof(1, { paymentId: null, nativeCardId: null }), state: 'UNMATCHED', reason: 'PROVIDER_FEE_IDENTITY_REQUIRED', cardId: null, originalTransactionId: null }]).length, 1);
  assert.throws(() => h.checkedProviderFeeSources([{ proof, state: 'UNKNOWN' }]));
  const view = providerFixture(); assert.equal(h.checkedRecoveryView(view).providerFeeScope.debits, 4); assert.equal(view.totals.considered, 3);
  assert.throws(() => h.checkedRecoveryView({ ...view, providerFeeScope: null }));
  assert.throws(() => h.checkedProviderFeeScope({ ...view.providerFeeScope, unmatchedDebits: 5 }));
  assert.throws(() => h.checkedProviderFeeScope({ ...view.providerFeeScope, unmatchedAmountMinor: '481' }));
  const row = item(); row.item.providerFeeId = 'bill-0'; row.item.providerFeeProof = providerProof(); assert.equal(h.checkedRecoveryItems([row], batchId)[0], row);
  assert.throws(() => h.checkedRecoveryItems([{ ...row, item: { ...row.item, providerFeeId: 'another-bill' } }], batchId));
});

test('provider endpoints preserve cents and use explicit GET/import/review paths without creating charges', async t => {
  const previous = global.fetch; t.after(() => { global.fetch = previous; }); const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token'); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); return new Response('{"billedAmountMinor":9223372036854775807,"unmatchedAmountMinor":120,"balanceBefore":0,"balanceAfter":-9223372036854775807}', { status: url.endsWith('/confirm-no-prior-fee') ? 202 : 200 }); };
  await api.anchorPurchaseRecovery.providerFeeSyncStatus(); await api.anchorPurchaseRecovery.syncProviderFees();
  const response = await api.anchorPurchaseRecovery.providerFees(batchId, { limit: 50, offset: 100 });
  assert.equal(response.billedAmountMinor, '9223372036854775807'); assert.equal(response.balanceAfter, '-9223372036854775807');
  const body = { version: 7, noPriorCustomerFeeCollected: true, evidenceReference: 'case-123' };
  await api.anchorPurchaseRecovery.confirmNoPriorFee(batchId, 'native/payment', body);
  assert.match(calls[0].url, /\/provider-fees\/sync$/); assert.equal(calls[0].init.method, undefined); assert.equal(calls[1].init.method, 'POST'); assert.equal(calls[1].init.body, undefined);
  assert.match(calls[2].url, /\/provider-fees\?limit=50&offset=100$/); assert.match(calls[3].url, /\/payments\/native%2Fpayment\/confirm-no-prior-fee$/); assert.deepEqual(JSON.parse(calls[3].init.body), body);
  assert.ok(calls.every(call => call.init.cache === 'no-store' && !call.url.includes('getanchor')));
  global.fetch = async () => new Response('{}', { status: 200 }); await assert.rejects(api.anchorPurchaseRecovery.confirmNoPriorFee(batchId, 'payment', body), error => error.code === 'recoveryUnconfirmed');
});

test('billing-date creation waits for a fresh import and saves the basis before POST and after reload', async t => {
  const f = await workspace(t, { initial: providerFixture() }); await f.change('recoveryDateBasis', 'PROVIDER_FEE_DATE');
  assert.equal(f.view.button('Preview missed fees').disabled, true); assert.match(f.view.text(), /Complete or refresh the billing evidence/);
  await f.submitForm(); assert.equal(f.calls.preview.length, 0);
  f.view.nodes().find(node => node.type === 'provider-import').props.onReady(true); await f.view.flush();
  assert.equal(f.view.button('Preview missed fees').disabled, false); await f.submitForm();
  assert.equal(f.calls.preview[0].dateBasis, 'PROVIDER_FEE_DATE'); assert.equal(f.work().locator.dateBasis, 'PROVIDER_FEE_DATE'); assert.equal(f.calls.submit.length, 0);
  assert.equal(f.work().view.totals.plannedTotalMinor, '220'); assert.match(f.view.text(), /Anchor billing date/); assert.equal(f.calls.sources.length, 1);
  const storage = f.storage; f.view.unmount();
  const restored = await workspace(t, { storage, initial: providerFixture() }); assert.equal(restored.work().view.batch.dateBasis, 'PROVIDER_FEE_DATE'); assert.equal(restored.calls.preview.length, 0); assert.equal(restored.calls.submit.length, 0);
});

test('lost billing preview replies retain the exact UUID and basis; old pending requests replay unchanged', async t => {
  const h = await helpers, request = { requestId: batchId, from: '2026-12-18T00:00:00Z', to: '2026-12-19T22:17:00Z', feeCode: 'CARD_PURCHASE', dateBasis: 'PROVIDER_FEE_DATE' };
  const f = await workspace(t, { saved: { actor: '1', batchId, request }, initial: providerFixture(), read: () => { throw failure(404); }, preview: () => { throw failure(503); } });
  assert.equal(f.field('recoveryDateBasis').value, 'PROVIDER_FEE_DATE'); await f.submitForm(); assert.deepEqual(f.calls.preview[0], request); assert.equal(f.calls.uuids, 0);
  assert.equal(h.readRecoveryIntent([...f.storage.values()][0], '1').request.dateBasis, 'PROVIDER_FEE_DATE'); f.view.unmount();
  const { dateBasis, ...old } = request;
  const prior = await workspace(t, { saved: { actor: '1', batchId, request: old }, read: () => { throw failure(404); }, preview: () => { throw failure(503); } });
  assert.equal(prior.field('recoveryDateBasis').value, 'PURCHASE_DATE'); await prior.submitForm(); assert.deepEqual(prior.calls.preview[0], old); assert.equal(Object.hasOwn(prior.calls.preview[0], 'dateBasis'), false);
});

test('frozen provider sources page independently from payments and failed source reads block approval', async t => {
  const view = providerFixture(); view.providerFeeScope = { ...view.providerFeeScope, debits: 60, billedAmountMinor: '7200', unmatchedDebits: 57, unmatchedAmountMinor: '6840' };
  const f = await workspace(t, { saved: { actor: '1', batchId, dateBasis: 'PROVIDER_FEE_DATE' }, initial: view });
  assert.equal(f.work().sources.length, 50); assert.equal(f.work().rows.length, 3);
  f.work().setSourceOffset(50); await f.view.flush(); assert.equal(f.calls.sources.at(-1).offset, 50); assert.equal(f.work().sources.length, 10); assert.equal(f.work().offset, 0); assert.equal(f.work().view.providerFeeScope.unmatchedDebits, 57);
  const failed = await workspace(t, { saved: { actor: '1', batchId, dateBasis: 'PROVIDER_FEE_DATE' }, initial: providerFixture(), sources: () => { throw failure(503); } });
  assert.equal(failed.view.button('Review recovery plan').disabled, true); assert.equal(failed.calls.submit.length, 0); assert.ok(failed.work().sourcesError);
});

test('a saved billing basis cannot silently switch on refresh or accept an older backend omission', async t => {
  const f = await workspace(t, { saved: { actor: '1', batchId, dateBasis: 'PROVIDER_FEE_DATE' }, initial: fixture() });
  assert.equal(f.work(), undefined); assert.match(f.view.text(), /could not be validated/); assert.equal(f.calls.submit.length, 0);
});

test('provider import requires a fresh error-free completion and never POSTs on entry or status refresh', async t => {
  const h = await helpers, now = Date.now(), status = { provider_account_id: 'fee-wallet', next_page: 0, last_run_at: new Date(now).toISOString(), completed_scan_at: new Date(now).toISOString(), last_error: null, lease_until: null };
  assert.equal(h.providerFeeImportFresh(status, now), true); assert.equal(h.providerFeeImportFresh({ ...status, last_error: 'ERROR' }, now), false); assert.equal(h.providerFeeImportFresh(status, now + 900001), false);
  let reads = 0, writes = 0; const readiness = [];
  const f = await mount(t, 'components/anchor-fees/ProviderFeeEvidence.js', { exportName: 'ProviderFeeImport', props: { visible: true, disabled: false, onReady: value => readiness.push(value) }, api: { anchorPurchaseRecovery: { providerFeeSyncStatus: async () => { reads++; return status; }, syncProviderFees: async () => { writes++; return { acquired: true, scanned: 2, imported: 150, failed: 0, nextPage: 2, complete: false, error: null }; } } } });
  assert.equal(reads, 1); assert.equal(writes, 0); assert.ok(readiness.includes(true)); await f.view.click('Refresh import status'); assert.equal(writes, 0);
  await f.view.click('Import next pages'); assert.equal(writes, 1); assert.equal(reads, 3); assert.match(f.view.text(), /150 verified rows processed/); assert.match(f.view.text(), /No customer fee, debit or approval/);
});

test('uncertain imports read saved status without repeating POST and denied access stops further reads or writes', async t => {
  const status = { next_page: 2, last_run_at: null, completed_scan_at: null, last_error: 'PROVIDER_FEE_IMPORT_UNAVAILABLE', lease_until: null }; let writes = 0, reads = 0;
  const f = await mount(t, 'components/anchor-fees/ProviderFeeEvidence.js', { exportName: 'ProviderFeeImport', props: { visible: true, disabled: false }, api: { anchorPurchaseRecovery: { providerFeeSyncStatus: async () => { reads++; return status; }, syncProviderFees: async () => { writes++; throw failure(503, 'Lost import reply'); } } } });
  await f.view.click('Import next pages'); assert.equal(writes, 1); assert.equal(reads, 2); assert.match(f.view.text(), /Lost import reply/);
  const denied = await mount(t, 'components/anchor-fees/ProviderFeeEvidence.js', { exportName: 'ProviderFeeImport', props: { visible: true, disabled: false }, api: { anchorPurchaseRecovery: { providerFeeSyncStatus: async () => { throw failure(403); }, syncProviderFees: async () => { writes++; } } } });
  assert.equal(denied.view.button('Import next pages').disabled, true); await denied.view.click('Import next pages'); assert.equal(writes, 1);
});

test('unmatched bills and signed provider balances remain visible separately from customer fee totals', async t => {
  const proof = providerProof(0, { balanceBefore: '100', balanceAfter: '-20' });
  const f = await mount(t, 'components/anchor-fees/ProviderFeeEvidence.js', { exportName: 'ProviderFeeProof', props: { proof } }); assert.match(f.view.text(), /1\.20 USD/); assert.match(f.view.text(), /−0\.20 USD/); assert.match(f.view.text(), /native-usd-fee-wallet/);
  const scope = providerFixture().providerFeeScope, summary = await mount(t, 'components/anchor-fees/ProviderFeeEvidence.js', { exportName: 'ProviderFeeScopeSummary', props: { scope } }); assert.match(summary.view.text(), /4\.80 USD/); assert.match(summary.view.text(), /Unmatched bills/); assert.match(summary.view.text(), /excluded from eligible recovery/);
  const sources = await mount(t, 'components/anchor-fees/ProviderFeeEvidence.js', { exportName: 'ProviderFeeSources', props: { work: { view: providerFixture(), sources: [{ proof: providerProof(0, { paymentId: null, nativeCardId: null }), state: 'UNMATCHED', reason: 'PROVIDER_FEE_IDENTITY_REQUIRED' }], sourceOffset: 0, sourceLimit: 50, setSourceOffset: noop, setSourceLimit: noop }, reasonText: code => code } }); assert.match(sources.view.text(), /Unmatched/); assert.match(sources.view.text(), /4 frozen bills/); await sources.view.click('Details'); assert.ok(sources.view.nodes().find(node => node.type === 'modal'));
});

test('legacy review requires deliberate consent and evidence; changed preview versions clear both', async t => {
  const row = item(); Object.assign(row.item, { state: 'REVIEW', eligible: false, reason: 'LEGACY_PRIOR_FEE_REVIEW_REQUIRED', providerFeeId: 'bill-0', providerFeeProof: providerProof(), config: {}, price: {} });
  const writes = [], work = { ready: true, fresh: true, rows: [row], view: providerFixture(), locator: {}, confirmNoPriorFee: body => writes.push(body), refresh: noop };
  const f = await mount(t, 'components/anchor-fees/ProviderFeeEvidence.js', { exportName: 'LegacyFeeReview', props: { work, item: row.item } });
  assert.equal(f.field('confirmNoPriorCustomerFee').checked, false); assert.equal(f.view.button('Record review and reverify preview').disabled, true);
  await f.change('legacyFeeEvidenceReference', 'legacy-ledger/CASE-123'); await f.change('confirmNoPriorCustomerFee', true); assert.equal(f.view.button('Record review and reverify preview').disabled, false);
  await f.submitForm(); assert.deepEqual(writes, [{ paymentId: row.item.paymentId, version: 7, evidenceReference: 'legacy-ledger/CASE-123', confirmed: true }]); assert.equal(f.field('confirmNoPriorCustomerFee').checked, false);
  await f.change('confirmNoPriorCustomerFee', true); work.view = { ...work.view, batch: { ...work.view.batch, version: 8 } }; await f.view.flush(); assert.equal(f.field('confirmNoPriorCustomerFee').checked, false); assert.equal(f.field('legacyFeeEvidenceReference').value, '');
  const h = await helpers; assert.throws(() => h.legacyPriorFeeReview(7, 'case', false)); assert.throws(() => h.legacyPriorFeeReview(7, 'case\nsecret', true)); assert.throws(() => h.legacyPriorFeeReview(7, 'a'.repeat(501), true));
});

test('audited legacy review sends current version and returns to building without approving any fee', async t => {
  const row = item(); Object.assign(row.item, { state: 'REVIEW', eligible: false, reason: 'LEGACY_PRIOR_FEE_REVIEW_REQUIRED', providerFeeId: 'bill-0', providerFeeProof: providerProof(), config: {}, price: {} });
  const view = providerFixture(); view.totals.considered = 1; view.totals.evaluated = 1; view.totals.existing = 0; view.totals.excluded = 0; view.totals.eligible = 0; view.totals.fundedAtPreview = 0; view.totals.review = 1; view.canSubmit = false; view.blockingReasons = ['NO_NEW_ELIGIBLE_FEES'];
  const f = await workspace(t, { saved: { actor: '1', batchId, dateBasis: 'PROVIDER_FEE_DATE' }, initial: view, pages: () => [row] });
  const body = { paymentId: row.item.paymentId, version: 7, evidenceReference: 'legacy-ledger/CASE-123', confirmed: true };
  await f.work().confirmNoPriorFee({ ...body, version: 6 }); await f.view.flush(); assert.equal(f.calls.legacy.length, 0);
  await f.work().confirmNoPriorFee(body); await f.view.flush(); assert.equal(f.calls.legacy.length, 1); assert.deepEqual(f.calls.legacy[0].body, { version: 7, noPriorCustomerFeeCollected: true, evidenceReference: body.evidenceReference });
  assert.equal(f.work().view.batch.status, 'BUILDING'); assert.equal(f.work().view.batch.version, 8); assert.equal(f.calls.submit.length, 0); assert.equal(f.calls.preview.length, 0); assert.match(f.view.text(), /being verified again/);
});

test('known prior fees cannot use legacy confirmation and lost review responses never auto-approve or replay', async t => {
  const row = item(); Object.assign(row.item, { state: 'REVIEW', reason: 'PRIOR_CUSTOMER_FEE_REQUIRES_RECONCILIATION', providerFeeId: 'bill-0', providerFeeProof: providerProof() });
  const view = providerFixture(); view.totals.considered = 1; view.totals.evaluated = 1; view.totals.existing = 0; view.totals.excluded = 0;
  const f = await workspace(t, { saved: { actor: '1', batchId, dateBasis: 'PROVIDER_FEE_DATE' }, initial: view, pages: () => [row], legacy: () => { throw failure(503); } });
  const body = { paymentId: row.item.paymentId, version: 7, evidenceReference: 'case-123', confirmed: true };
  await f.work().confirmNoPriorFee(body); await f.view.flush(); assert.equal(f.calls.legacy.length, 0);
  row.item.reason = 'LEGACY_PRIOR_FEE_REVIEW_REQUIRED'; await f.work().refresh(); await f.view.flush(); await f.work().confirmNoPriorFee(body); await f.view.flush();
  assert.equal(f.calls.legacy.length, 1); assert.equal(f.calls.submit.length, 0); assert.equal(f.calls.preview.length, 0); assert.match(f.view.text(), /Read the saved batch|Request failed/);
});

test('billing basis and source scope are shown in approval and every new reason has English/French guidance', async t => {
  const f = await mount(t, 'components/anchor-fees/PurchaseRecoveryPanels.js', { exportName: 'RecoveryApproval', props: { view: providerFixture(), allowed: false, confirmed: false, onConfirm: noop, onClose: noop, onSubmit: noop } });
  assert.match(f.view.text(), /Anchor billing date/); assert.equal(f.view.nodes().find(node => node.type === 'provider-scope').props.scope.unmatchedDebits, 1);
  const dictionary = (await copy).anchorFeeCopy;
  for (const code of ['LEGACY_PRIOR_FEE_REVIEW_REQUIRED', 'PURCHASE_ALREADY_HAS_FEES', 'PRIOR_CUSTOMER_FEE_REQUIRES_RECONCILIATION', 'EXISTING_FEE_PROVIDER_COST_REVIEW', 'MULTIPLE_PROVIDER_FEES_REQUIRE_REVIEW', 'PROVIDER_FEE_CREDIT_REQUIRES_RECONCILIATION', 'PROVIDER_FEE_PAYMENT_NOT_IMPORTED', 'PROVIDER_FEE_IDENTITY_REQUIRED', 'PROVIDER_FEE_CARD_IDENTITY_CHANGED', 'PURCHASE_ACTIVITY_UNVERIFIED', 'PRICE_CHANGED', 'PAYMENT_OR_CARD_CHANGED', 'APPROVAL_OR_SETTINGS_CHANGED']) for (const locale of ['en', 'fr']) assert.ok(dictionary[locale][`recoveryReason_${code}`], `${locale}: ${code}`);
});

test('billing deep links load the saved basis and changed frozen-source amounts invalidate old approval consent', async t => {
  const f = await workspace(t, { search: `?purchaseRecoveryBatchId=${batchId}`, initial: providerFixture() });
  assert.equal(f.work().locator.dateBasis, 'PROVIDER_FEE_DATE'); assert.equal(f.calls.preview.length, 0);
  const approval = await f.review(), updated = { ...f.work().view, providerFeeScope: { ...f.work().view.providerFeeScope, unmatchedAmountMinor: '240' } };
  f.setState(updated); await f.work().refresh(); await f.view.flush();
  assert.equal(f.view.nodes().find(node => node.type === 'approval').props.allowed, false);
  approval.props.onSubmit(); await f.view.flush(); assert.equal(f.calls.submit.length, 0);
});

test('import status polling is bounded, pauses while hidden and never starts another import', async t => {
  const previous = { setInterval: global.setInterval, clearInterval: global.clearInterval, document: global.document }, timers = new Map(); let serial = 0, reads = 0, writes = 0;
  global.setInterval = (fn, delay) => { const id = ++serial; timers.set(id, { fn, delay }); return id; }; global.clearInterval = id => timers.delete(id); global.document = { hidden: false };
  t.after(() => { global.setInterval = previous.setInterval; global.clearInterval = previous.clearInterval; global.document = previous.document; });
  const f = await mount(t, 'components/anchor-fees/ProviderFeeEvidence.js', { exportName: 'ProviderFeeImport', props: { visible: true, disabled: false }, api: { anchorPurchaseRecovery: { providerFeeSyncStatus: async () => { reads++; return { next_page: 2, completed_scan_at: null, last_run_at: null, last_error: null, lease_until: null }; }, syncProviderFees: async () => { writes++; } } } });
  const tick = async () => { [...timers.values()].find(timer => timer.delay === 10000).fn(); await f.view.flush(); };
  global.document.hidden = true; await tick(); assert.equal(reads, 1); global.document.hidden = false;
  for (let index = 0; index < 15; index++) await tick(); assert.equal(reads, 13); assert.equal(writes, 0);
  await f.view.click('Refresh import status'); await tick(); assert.equal(reads, 15); assert.equal(writes, 0); f.view.unmount();
});

test('legacy review audit stays visible after confirmation with no collection or approval button', async t => {
  const row = item(); Object.assign(row.item, { state: 'VERIFY', legacyReviewAdminId: 7, legacyReviewReference: 'legacy-ledger/CASE-123', legacyReviewedAt: new Date().toISOString() });
  const work = { ready: true, fresh: true, rows: [row], view: providerFixture('BUILDING'), locator: {} };
  const f = await mount(t, 'components/anchor-fees/ProviderFeeEvidence.js', { exportName: 'LegacyFeeReview', props: { work, item: row.item }, locale: 'fr' });
  assert.match(f.view.text(), /legacy-ledger\/CASE-123/); assert.match(f.view.text(), /Administrateur ayant vérifié7/); assert.equal(f.view.nodes().filter(node => node.type === 'form').length, 0); assert.equal(f.view.nodes().filter(node => node.type === 'button').length, 0);
});
