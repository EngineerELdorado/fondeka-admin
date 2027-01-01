const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const React = require('react');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64'));
const helpers = load('lib/anchor-maintenance.js'), copy = load('lib/anchor-fee-copy.js');
const feeHelpers = Promise.all([compileComponent(path.join(root, 'lib/anchor-fee-collection.js')), load('lib/profitability-reports.js')]).then(([factory, money]) => factory(React, { '@/lib/profitability-reports': money }));
const batchId = '1698766e-7908-4ed1-8f02-d335365793ee', otherId = '1698766e-7908-4ed1-8f02-d335365793ff';
const settings = { enabled: true, revenueAccountId: 'assigned-usd-account', version: 12, maintenanceMode: 'MANUAL', enabledAt: null };
const profile = { id: 1, role: 'ADMIN', reportAccess: { restricted: false } };
const error = (status, message = 'Request failed') => Object.assign(new Error(message), { status });
const noop = () => {};
const css = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
const month = () => new Date().toISOString().slice(0, 7);
function fixture(status = 'READY', patch = {}) {
  return {
    batch: { id: batchId, month: month(), feeCode: 'MONTHLY_MAINTENANCE', status, version: 7, settingsVersion: settings.version, revenueAccountId: settings.revenueAccountId, createdByAdminId: 1, createdAt: new Date(Date.now() - 30000).toISOString(), expiresAt: status === 'BUILDING' ? null : new Date(Date.now() + 1800000).toISOString() },
    currency: 'USD', exclusions: {}, blockingReasons: status === 'BUILDING' ? ['PREVIEW_NOT_READY'] : [], canSubmit: status === 'READY',
    totals: { cardsConsidered: 100, cardsEvaluated: 100, eligibleCards: 100, excludedCards: 0, pendingVerification: 0, plannedTotalMinor: '20000', plannedProviderCostMinor: '10000', plannedRevenueMinor: '10000', queuedCards: 0, pendingCards: 0, reviewCards: 0, completedCards: 0, failedCards: 0, collectedTotalMinor: '0', collectedProviderCostMinor: '0', realizedRevenueMinor: '0' },
    ...patch
  };
}
const row = (cardId = 1, id = batchId) => ({ batchId: id, cardId, accountId: 42, cardReference: 'local-card', sourceId: 'source-anc_card', productProviderId: 8, state: 'ELIGIBLE', eligible: true, exclusionCode: null, amountMinor: '200', providerCostMinor: '100', revenueMinor: '100', config: null, price: null, existingChargeReference: null, chargeReference: null, verifiedAt: new Date().toISOString() });

async function mount(t, file, options = {}) {
  const [h, fees, dictionary, common, workflow] = await Promise.all([helpers, feeHelpers, copy, compileComponent(path.join(root, 'components/anchor-fees/Common.js')), compileComponent(path.join(root, 'components/anchor-fees/useMaintenanceBatch.js'))]);
  const props = options.props || {};
  const view = await mountComponent(path.join(root, file), { exportName: options.exportName || 'default', props, modules: hooks => {
    const modules = {
      '@/lib/anchor-maintenance': h, '@/lib/anchor-fee-collection': fees, '@/lib/api': { api: options.api || {} },
      '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: options.profile || profile }) },
      '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en', t: (key, vars) => { const value = dictionary.anchorFeeCopy[options.locale || 'en'][key.replace('anchorFees.', '')] || key;return value.replace(/\{\{(\w+)\}\}/g, (_, key) => String(vars?.[key])); } }) },
      '@/components/RegulatorPresentation': { PresentationLink: 'a' }, '@/components/ContentModal': { ContentModal: 'modal' }, './anchor-fees.module.css': css,
      './Charges': { ChargeDetails: 'charge-details' },
      './MaintenanceCoverage': { __esModule: true, default: 'coverage' },
      './MaintenanceBatchReview': { BatchApproval: 'batch-approval', BatchCardDetails: 'batch-card-details', BatchMoney: 'batch-money', BatchProgress: 'batch-progress', maintenanceReason: code => code }
    };
    return { ...modules, './Common': common(hooks, modules), './useMaintenanceBatch': workflow(hooks, modules) };
  } });t.after(() => view.unmount());await view.flush();
  const field = name => view.nodes().find(node => node.props.name === name).props;
  const change = async (name, value) => { const item = field(name);item.onChange({ target: { value, type: item.type, checked: value } });await view.flush(); };
  const submitForm = async index => { view.nodes().filter(node => node.type === 'form')[index || 0].props.onSubmit({ preventDefault() {} });await view.flush(); };
  return { view, props, field, change, submitForm };
}
async function workspace(t, options = {}) {
  const globals = { sessionStorage: global.sessionStorage, window: global.window, crypto: global.crypto };
  const storage = options.storage || new Map(), posts = [], approvals = [], gets = [], pages = [], charges = [];
  let state = options.initial || fixture('BUILDING'), uuids = 0;
  Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID: () => { uuids++;return batchId; } } });
  global.window = { location: { search: options.search || '' } };
  global.sessionStorage = { getItem: key => storage.get(key) || null, setItem: (key, value) => { if (options.storageFailure) throw new Error('Storage disabled');storage.set(key, value); }, removeItem: key => storage.delete(key) };
  t.after(() => { global.sessionStorage = globals.sessionStorage;global.window = globals.window;Object.defineProperty(global, 'crypto', { configurable: true, value: globals.crypto }); });
  const api = { anchorMaintenanceBatches: {
    preview: async body => { posts.push(body);return options.preview ? options.preview(body, posts.length) : state; },
    get: async id => { gets.push(id);return options.read ? options.read(id, gets.length, state) : state; },
    cards: async (id, query) => { pages.push({ id, ...query });if (options.cards) return options.cards(id, query);return Array.from({ length: Math.min(query.limit, Math.max(0, state.totals.cardsConsidered - query.offset)) }, (_, index) => row(query.offset + index + 1, id)); },
    submit: async (id, version) => { approvals.push({ id, version });if (options.approve) return options.approve(id, version, approvals.length);state = { ...fixture('SUBMITTED'), batch: { ...fixture('SUBMITTED').batch, version: version + 1 } };return state; }
  }, anchorCharges: { get: async reference => { charges.push(reference);return { reference, amountMinor: '200', providerCostMinor: '100', fondekaRevenueMinor: '100', currency: 'USD', status: 'PENDING' }; } } };
  const props = { actor: '1', settings: options.settings || settings, rules: [], onChargesChanged: noop };
  const f = await mount(t, 'components/anchor-fees/MaintenanceBatches.js', { exportName: 'MaintenanceWorkspace', props, api, locale: options.locale });
  const review = async () => { await f.view.click('Review batch');let panel = f.view.nodes().find(node => node.type === 'batch-approval');panel.props.onConfirm(true);await f.view.flush();return f.view.nodes().find(node => node.type === 'batch-approval'); };
  return { ...f, api, storage, posts, approvals, gets, pages, charges, setState: next => { state = next; }, uuidCount: () => uuids, review };
}

test('maintenance request dates use UTC months, reject future months and preserve exact preview identities', async () => {
  const h = await helpers;
  assert.deepEqual(h.maintenancePreviewRequest({ month: '2026-12', feeCode: 'MONTHLY_MAINTENANCE' }, batchId, new Date('2026-12-01T00:00:00Z')), { requestId: batchId, month: '2026-12', feeCode: 'MONTHLY_MAINTENANCE' });
  for (const month of ['', '2026-13', '2027-01', '0000-01']) assert.throws(() => h.maintenancePreviewRequest({ month, feeCode: 'MONTHLY_MAINTENANCE' }, batchId, new Date('2026-12-19Z')));
  assert.throws(() => h.maintenancePreviewRequest({ month: '2026-12', feeCode: 'monthly fee' }, batchId, new Date('2026-12-19Z')));
});

test('batch validators preserve integer cents, check split identities and reject cross-batch or unsafe data', async () => {
  const h = await helpers, view = fixture();assert.equal(h.checkedMaintenanceBatch(view, batchId), view);
  assert.throws(() => h.checkedMaintenanceBatch(view, otherId));
  assert.throws(() => h.checkedMaintenanceBatch({ ...view, currency: 'CDF' }));
  assert.throws(() => h.checkedMaintenanceBatch({ ...view, totals: { ...view.totals, plannedRevenueMinor: '20000' } }));
  assert.throws(() => h.checkedMaintenanceBatch({ ...view, totals: { ...view.totals, plannedTotalMinor: Number.MAX_SAFE_INTEGER + 2 } }));
  assert.throws(() => h.checkedMaintenanceBatch({ ...view, blockingReasons: ['SETTINGS_CHANGED'] }));
  assert.equal(h.checkedMaintenanceCards([row()], batchId).length, 1);
  for (const rows of [[row(1, otherId)], [row(), row()], [{ ...row(), revenueMinor: '200' }], { content: [row()] }]) assert.throws(() => h.checkedMaintenanceCards(rows, batchId));
  assert.throws(() => h.checkedMaintenanceBatch(view, batchId, { month: '2001-01', feeCode: view.batch.feeCode }));
});

test('saved batch recovery is actor-scoped and retains zero as a valid frozen submission version', async () => {
  const h = await helpers, saved = { actor: '1', batchId, submissionVersion: 0 };
  assert.deepEqual(h.readMaintenanceRecovery(JSON.stringify(saved), '1'), saved);
  assert.throws(() => h.readMaintenanceRecovery(JSON.stringify(saved), '2'));
  assert.throws(() => h.readMaintenanceRecovery(JSON.stringify({ actor: '1', request: { requestId: batchId, month: month(), feeCode: 'MONTHLY_MAINTENANCE', amount: 100 } }), '1'));
  assert.notEqual(h.maintenanceRecoveryKey('1'), h.maintenanceRecoveryKey('2'));
});

test('new mode settings save the returned version while retaining the account and global switch', async t => {
  const writes = [], f = await mount(t, 'components/anchor-fees/Settings.js', { props: { rules: [], onSettings: noop }, api: { anchorCharges: { settings: async () => ({ ...settings, enabled: false }), saveSettings: async body => { writes.push(body);return { ...body, version: body.version + 1 }; } } } });
  await f.change('maintenanceMode', 'AUTOMATIC');await f.submitForm();
  assert.deepEqual(writes, [{ enabled: false, revenueAccountId: settings.revenueAccountId, version: 12, maintenanceMode: 'AUTOMATIC' }]);
  assert.equal(f.field('maintenanceMode').value, 'AUTOMATIC');assert.match(f.view.text(), /does not undo a submitted charge/);
});

test('missing or invalid maintenance modes are never represented as a saved Manual default', async t => {
  const h = await feeHelpers;assert.throws(() => h.checkedFeeSettings({ ...settings, maintenanceMode: 'UNKNOWN' }));
  const legacy = { ...settings };delete legacy.maintenanceMode;
  const f = await mount(t, 'components/anchor-fees/Settings.js', { props: { rules: [], onSettings: noop }, api: { anchorCharges: { settings: async () => legacy } } });
  assert.ok(!f.view.nodes().some(node => node.props.name === 'maintenanceMode'));assert.match(f.view.text(), /current mode has not been reported/);
});

test('opening a batch editor never creates or approves a batch; preview can be prepared with collection off', async t => {
  const f = await workspace(t, { settings: { ...settings, enabled: false, revenueAccountId: null } });
  assert.equal(f.posts.length, 0);assert.equal(f.approvals.length, 0);assert.equal(f.gets.length, 0);
  await f.submitForm();assert.equal(f.posts.length, 1);assert.equal(f.posts[0].requestId, batchId);assert.equal(f.approvals.length, 0);
  assert.equal(f.pages[0].limit, 50);assert.equal(f.pages[0].offset, 0);assert.match(f.view.text(), /100 inventoried cards/);
});

test('lost preview responses freeze the exact UUID, month and code across reload, with no automatic repost', async t => {
  const storage = new Map(), first = await workspace(t, { storage, preview: async () => { throw new Error('Lost response'); } });
  await first.submitForm();assert.equal(first.posts.length, 1);assert.equal(first.field('maintenanceMonth').value, month());
  first.view.unmount();
  const second = await workspace(t, { storage });assert.equal(second.posts.length, 0);assert.match(second.view.text(), /preview response is unconfirmed/);
  await second.submitForm();assert.deepEqual(second.posts[0], first.posts[0]);assert.equal(second.uuidCount(), 0);
});

test('preview intent storage must succeed before any POST, and double clicks send only one request', async t => {
  const failed = await workspace(t, { storageFailure: true });await failed.submitForm();assert.equal(failed.posts.length, 0);assert.match(failed.view.text(), /session storage is required/);
  let release;const f = await workspace(t, { preview: () => new Promise(resolve => { release = resolve; }) });
  await f.submitForm();await f.submitForm();assert.equal(f.posts.length, 1);release(fixture('BUILDING'));await f.view.flush();
});

test('a saved batch reload reads summary and paged rows only, and page changes retain full-plan totals', async t => {
  const h = await helpers, storage = new Map([[h.maintenanceRecoveryKey('1'), JSON.stringify({ actor: '1', batchId })]]);
  const f = await workspace(t, { storage, initial: fixture() });assert.equal(f.posts.length, 0);assert.equal(f.approvals.length, 0);
  assert.equal(f.view.nodes().find(node => node.type === 'batch-money').props.totals.plannedTotalMinor, '20000');
  await f.view.click('Next');assert.equal(f.pages.at(-1).offset, 50);assert.equal(f.view.nodes().find(node => node.type === 'batch-money').props.totals.plannedTotalMinor, '20000');
  await f.change('maintenanceBatchId', otherId);await f.submitForm();assert.equal(f.pages.at(-1).id, otherId);assert.equal(f.pages.at(-1).offset, 0);
});

test('batch approval requires confirmation and submits only the reviewed returned version', async t => {
  const f = await workspace(t, { initial: fixture() });await f.submitForm();await f.view.click('Review batch');
  let approval = f.view.nodes().find(node => node.type === 'batch-approval');approval.props.onSubmit();await f.view.flush();assert.equal(f.approvals.length, 0);
  approval.props.onConfirm(true);await f.view.flush();approval = f.view.nodes().find(node => node.type === 'batch-approval');approval.props.onSubmit();approval.props.onSubmit();await f.view.flush();
  assert.deepEqual(f.approvals, [{ id: batchId, version: 7 }]);assert.match(f.view.text(), /not confirmation of payment/);assert.equal(f.posts.length, 1);
});

test('expired, changed, non-manual and unreadable previews cannot be approved', async t => {
  const expired = fixture();expired.batch.expiresAt = new Date(Date.now() - 1000).toISOString();
  const f = await workspace(t, { initial: expired });await f.submitForm();assert.equal(f.view.button('Review batch').disabled, true);assert.match(f.view.text(), /PREVIEW_EXPIRED/);
  f.setState(fixture());await f.view.click('Check progress');assert.equal(f.view.button('Review batch').disabled, false);
  f.props.settings = { ...settings, version: 13 };await f.view.flush();assert.equal(f.view.button('Review batch').disabled, true);
  const h = await helpers;assert.equal(h.batchMaySubmit(fixture(), { ...settings, maintenanceMode: 'AUTOMATIC' }), false);
});

test('an uncertain submission retains its original batch and version across reload and explicit retry', async t => {
  const storage = new Map(), f = await workspace(t, { storage, initial: fixture(), approve: async () => { throw new Error('Lost approval response'); } });
  await f.submitForm();const approval = await f.review();approval.props.onSubmit();await f.view.flush();assert.equal(f.approvals.length, 1);
  const saved = JSON.parse([...storage.values()][0]);assert.equal(saved.submissionVersion, 7);assert.equal(saved.batchId, batchId);f.view.unmount();
  const recovered = await workspace(t, { storage, initial: fixture(), approve: async () => fixture('SUBMITTED') });assert.equal(recovered.posts.length, 0);assert.equal(recovered.approvals.length, 0);
  await recovered.view.click('Retry saved submission');assert.deepEqual(recovered.approvals, [{ id: batchId, version: 7 }]);assert.ok(!Object.hasOwn(JSON.parse([...storage.values()][0]), 'submissionVersion'));
});

test('read recovery of a previously accepted batch does not repeat submission, and stale rejections require review', async t => {
  const h = await helpers, storage = new Map([[h.maintenanceRecoveryKey('1'), JSON.stringify({ actor: '1', batchId, submissionVersion: 7 })]]);
  const f = await workspace(t, { storage, initial: fixture('SUBMITTED') });assert.equal(f.approvals.length, 0);assert.ok(!Object.hasOwn(JSON.parse([...storage.values()][0]), 'submissionVersion'));
  const stale = await workspace(t, { initial: fixture(), approve: async () => { throw error(409, 'Preview settings changed'); } });await stale.submitForm();const approval = await stale.review();approval.props.onSubmit();await stale.view.flush();
  assert.match(stale.view.text(), /Preview settings changed/);assert.equal(stale.approvals.length, 1);assert.ok(!Object.hasOwn(JSON.parse([...stale.storage.values()][0]), 'submissionVersion'));assert.equal(stale.view.button('Review batch').disabled, true);
});

test('automatic polling is bounded, uses GET only and resumes through an explicit progress check', async t => {
  const originalSetTimeout = global.setTimeout, originalClearTimeout = global.clearTimeout, timers = new Map();let sequence = 0;
  global.setTimeout = (fn, delay) => { const id = ++sequence;timers.set(id, { fn, delay });return id; };global.clearTimeout = id => timers.delete(id);
  t.after(() => { global.setTimeout = originalSetTimeout;global.clearTimeout = originalClearTimeout; });
  const f = await workspace(t);await f.submitForm();
  for (let index = 0; index < 12; index++) { const next = [...timers.entries()].find(([, timer]) => timer.delay === 5000);assert.ok(next, `poll ${index + 1}`);timers.delete(next[0]);next[1].fn();await f.view.flush(); }
  assert.ok(![...timers.values()].some(timer => timer.delay === 5000));assert.equal(f.posts.length, 1);assert.equal(f.approvals.length, 0);
  assert.equal(f.view.nodes().find(node => node.type === 'batch-progress').props.paused, true);
  await f.view.click('Check progress');assert.ok([...timers.values()].some(timer => timer.delay === 5000));
});

test('batch plans and outcomes use full backend totals with cents formatted as dollars in English and French', async t => {
  const planned = await mount(t, 'components/anchor-fees/MaintenanceBatchReview.js', { exportName: 'BatchMoney', props: { totals: fixture().totals } });
  assert.match(planned.view.text(), /Planned customer fees200.00 USD/);assert.match(planned.view.text(), /Planned Fondeka fee100.00 USD/);assert.doesNotMatch(planned.view.text(), /Realised/);
  const outcomes = await mount(t, 'components/anchor-fees/MaintenanceBatchReview.js', { exportName: 'BatchMoney', locale: 'fr', props: { outcomes: true, totals: { ...fixture().totals, collectedTotalMinor: '200', collectedProviderCostMinor: '100', realizedRevenueMinor: '100' } } });
  assert.match(outcomes.view.text(), /Encaissements confirmés2,00 USD/);assert.match(outcomes.view.text(), /Revenus Fondeka réalisés1,00 USD/);
});

test('batch HTTP contracts use authenticated no-store endpoints, exact cents and only a version on submit', async t => {
  const previous = global.fetch;t.after(() => { global.fetch = previous; });const { api } = await load('lib/api.js');api.setAuthToken('batch-test-token');const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init });return new Response('{"plannedTotalMinor":9999999999999999,"amountMinor":200,"providerCostMinor":100,"revenueMinor":100,"plannedRevenueMinor":1}', { status: init?.method === 'POST' ? 202 : 200, headers: { 'content-type': 'application/json' } }); };
  const request = { requestId: batchId, month: month(), feeCode: 'MONTHLY_MAINTENANCE' };
  const response = await api.anchorMaintenanceBatches.preview(request);assert.equal(response.plannedTotalMinor, '9999999999999999');
  await api.anchorMaintenanceBatches.get(batchId);await api.anchorMaintenanceBatches.cards(batchId, { limit: 50, offset: 100 });await api.anchorMaintenanceBatches.submit(batchId, 7);
  assert.deepEqual(JSON.parse(calls[0].init.body), request);assert.match(calls[2].url, /\/cards\?limit=50&offset=100$/);assert.deepEqual(JSON.parse(calls[3].init.body), { version: 7 });
  assert.ok(calls.every(call => call.init.cache === 'no-store' && call.init.headers.Authorization === 'Bearer batch-test-token'));
  global.fetch = async () => new Response('{}', { status: 200 });await assert.rejects(api.anchorMaintenanceBatches.preview(request), problem => problem.code === 'batchUnconfirmed');
});

test('restricted partners and non-admin roles do not mount maintenance workflows', async t => {
  for (const entry of [{ ...profile, role: 'ASSISTANT' }, { ...profile, role: 'STAFF' }, { ...profile, reportAccess: { restricted: true } }]) {
    const f = await mount(t, 'components/anchor-fees/MaintenanceBatches.js', { profile: entry });assert.equal(f.view.nodes().length, 0);
  }
});

test('a stale settings edit reloads the actual maintenance mode and never replays the change', async t => {
  let reads = 0;const writes = [];
  const f = await mount(t, 'components/anchor-fees/Settings.js', { props: { rules: [], onSettings: noop }, api: { anchorCharges: { settings: async () => ({ ...settings, version: reads++ ? 14 : 12, maintenanceMode: 'MANUAL' }), saveSettings: async body => { writes.push(body);throw error(409, 'Changed by another admin'); } } } });
  await f.change('maintenanceMode', 'AUTOMATIC');await f.submitForm();assert.equal(writes.length, 1);assert.equal(reads, 2);assert.equal(f.field('maintenanceMode').value, 'MANUAL');assert.match(f.view.text(), /Another edit/);
});

test('a failed batch read remains recoverable and never presents a new-preview form that cannot submit', async t => {
  const h = await helpers, storage = new Map([[h.maintenanceRecoveryKey('1'), JSON.stringify({ actor: '1', batchId })]]);
  const f = await workspace(t, { storage, read: async () => { throw error(404, 'Missing batch'); } });
  assert.ok(!f.view.nodes().some(node => node.props.name === 'maintenanceMonth'));assert.equal(f.posts.length, 0);
  assert.equal(f.view.button('Prepare a new preview').disabled, false);await f.view.click('Prepare a new preview');assert.equal(f.field('maintenanceMonth').value, month());
});

test('summary and card-list read failures block approval, including an unexpectedly empty inventory page', async t => {
  const f = await workspace(t, { initial: fixture(), cards: async () => [] });await f.submitForm();assert.equal(f.view.button('Review batch').disabled, true);assert.match(f.view.text(), /could not be validated/);assert.equal(f.approvals.length, 0);
});

test('a changed saved plan invalidates the open confirmation instead of submitting a newer version', async t => {
  const f = await workspace(t, { initial: fixture() });await f.submitForm();await f.review();
  const changed = fixture();changed.batch.version = 9;changed.totals.plannedTotalMinor = '30000';changed.totals.plannedRevenueMinor = '20000';f.setState(changed);await f.view.click('Check progress');
  const approval = f.view.nodes().find(node => node.type === 'batch-approval');assert.equal(approval.props.confirmed, false);approval.props.onSubmit();await f.view.flush();assert.equal(f.approvals.length, 0);
});

test('a charge reference opens the existing charge with GET and preserves the batch approval link', async t => {
  const f = await workspace(t, { initial: fixture(), cards: async (id, query) => Array.from({ length: 50 }, (_, index) => ({ ...row(query.offset + index + 1, id), existingChargeReference: 'EXISTING-FEE' })) });await f.submitForm();
  const button = f.view.nodes().find(node => node.type === 'button' && [node.props.children].flat().join('') === 'EXISTING-FEE ↗');button.props.onClick();await f.view.flush();assert.deepEqual(f.charges, ['EXISTING-FEE']);assert.equal(f.view.nodes().find(node => node.type === 'charge-details').props.charge.reference, 'EXISTING-FEE');assert.equal(f.approvals.length, 0);
  const detail = await mount(t, 'components/anchor-fees/Charges.js', { exportName: 'ChargeDetails', props: { charge: { reference: 'EXISTING-FEE', amountMinor: '200', providerCostMinor: '100', currency: 'USD', status: 'QUEUED', maintenanceBatchId: batchId }, rules: [], settings, onRefresh: noop, onClose: noop } });
  assert.ok(detail.view.nodes().some(node => node.type === 'a' && node.props.href.includes(`maintenanceBatchId=${batchId}`)));
});

test('pending collections poll at ten seconds, while a finished queuing pass never implies payment', async () => {
  const h = await helpers, view = fixture('QUEUED');view.totals.queuedCards = 100;view.totals.pendingCards = 100;
  assert.equal(h.batchNeedsPolling(view), true);assert.equal(h.maintenancePollDelay(view), 10000);
  view.totals.pendingCards = 0;assert.equal(h.batchNeedsPolling(view), false);assert.equal(view.totals.realizedRevenueMinor, '0');
  assert.equal(h.batchNeedsPolling(fixture('READY')), false);
});

test('deep links cannot replace an unresolved saved approval, including version zero', async t => {
  const h = await helpers, storage = new Map([[h.maintenanceRecoveryKey('1'), JSON.stringify({ actor: '1', batchId, submissionVersion: 0 })]]);
  const f = await workspace(t, { storage, initial: fixture(), search: `?maintenanceBatchId=${otherId}` });
  assert.equal(f.gets[0], batchId);assert.equal(f.posts.length, 0);assert.equal(f.approvals.length, 0);assert.match(f.view.text(), /Saved version 0/);
});

test('switching away from monthly fees pauses polling without losing the saved batch or creating another preview', async t => {
  const originalSetTimeout = global.setTimeout, originalClearTimeout = global.clearTimeout, timers = new Map();let sequence = 0;
  global.setTimeout = (fn, delay) => { const id = ++sequence;timers.set(id, { fn, delay });return id; };global.clearTimeout = id => timers.delete(id);
  t.after(() => { global.setTimeout = originalSetTimeout;global.clearTimeout = originalClearTimeout; });
  const f = await workspace(t);await f.submitForm();assert.ok([...timers.values()].some(timer => timer.delay === 5000));
  f.props.visible = false;await f.view.flush();assert.ok(![...timers.values()].some(timer => timer.delay === 5000));assert.equal(f.posts.length, 1);
  f.props.visible = true;await f.view.flush();assert.ok([...timers.values()].some(timer => timer.delay === 5000));assert.equal(f.posts.length, 1);
  assert.equal(JSON.parse([...f.storage.values()][0]).batchId, batchId);
});

test('billing months are readable calendar months in English and French without local-date shifts', async () => {
  const h = await helpers;assert.equal(h.maintenanceMonthLabel('2026-12', 'en'), 'December 2026');assert.equal(h.maintenanceMonthLabel('2026-12', 'fr'), 'décembre 2026');
});

test('monthly fee review identifies restricted cards payable separately and shows the saved split', async t => {
  for (const [group, label] of [['USER_FROZEN', 'Frozen by customer'], ['FEE_ARREARS', 'Unpaid fees'], ['OVERDUE_LOAN', 'Overdue loan'], ['ACTIVE', 'Card debit']]) {
    const { view } = await mount(t, 'components/anchor-fees/MaintenanceBatchReview.js', {
      exportName: 'BatchCardDetails', props: { row: { ...row(), coverageGroup: group } }
    });
    assert.ok(view.text().includes(label));
    assert.equal(view.text().includes('The card stays blocked'), group !== 'ACTIVE');
    assert.match(view.text(), /Planned customer fees2.00 USD/);
  }
});

test('coverage refresh keeps an unchanged settings draft but sends the new backend version', async t => {
  const writes = [];
  let version = 12;
  const f = await mount(t, 'components/anchor-fees/Settings.js', { props: { rules: [], coverageVersion: 0, onSettings: noop }, api: { anchorCharges: {
    settings: async () => ({ ...settings, version, purchaseFeeTiming: 'SETTLEMENT' }),
    saveSettings: async body => { writes.push(body);return { ...body, version: version + 1 }; }
  } } });
  await f.change('maintenanceMode', 'AUTOMATIC');
  version++;
  f.props.coverageVersion++;
  await f.view.flush();
  assert.equal(writes.length, 0);
  assert.equal(f.field('maintenanceMode').value, 'AUTOMATIC');
  await f.submitForm();
  assert.equal(writes[0].version, 13);
  assert.equal(writes[0].purchaseFeeTiming, 'SETTLEMENT');
});
