const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const React = require('react');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64'));
const fees = Promise.all([compileComponent(path.join(root, 'lib/anchor-fee-collection.js')), load('lib/profitability-reports.js')]).then(([factory, money]) => factory(React, { '@/lib/profitability-reports': money }));
const helpers = Promise.all([compileComponent(path.join(root, 'lib/card-funding.js')), fees, load('lib/profitability-reports.js')]).then(([factory, helpers, money]) => factory(React, { '@/lib/anchor-fee-collection': helpers, '@/lib/profitability-reports': money }));
const copy = load('lib/anchor-fee-copy.js');
const transaction = { transactionId: 135095, internalReference: 'TX-SYNTHETIC', action: 'FUND_CARD', service: 'CARD', status: 'PROCESSING', cardProviderName: 'BRIDGECARD', cardId: 1505, currency: 'CDF', amount: '22000', refunded: false };
const profile = { id: 1, role: 'ADMIN', reportAccess: { restricted: false } };
const providerId = 'synthetic-funding-anc_txn';
const proof = { providerId, nativeCardId: 'synthetic-anc_card', amountMinor: '800', balanceBefore: '0', balanceAfter: '800', createdAt: '2026-12-19T14:34:04Z', referenceMatches: false };
const lookup = { transactionId: 135095, internalReference: transaction.internalReference, version: 4, localStatus: 'PROCESSING', cardId: 1505, expectedAmount: '8.00', currency: 'USD', submittedAt: '2026-12-19T14:34:00Z', outcome: 'REVIEW_REQUIRED', message: 'Provider credit has no local reference.', providerCredit: proof, requiresAdminConfirmation: true, canReconcile: true, webhookCandidates: [{ webhookId: 126227, providerTransactionId: providerId, receivedAt: '2026-12-19T14:34:05Z', status: 'FAILED' }] };
const completed = { ...lookup, version: 5, localStatus: 'COMPLETED', outcome: 'COMPLETED', canReconcile: false, requiresAdminConfirmation: false };
const failure = (status, message = 'Request failed') => Object.assign(new Error(message), { status });
const css = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };

async function fixture(t, options = {}) {
  const [h, money, dictionary, common] = await Promise.all([helpers, fees, copy, compileComponent(path.join(root, 'components/anchor-fees/Common.js'))]);
  const gets = [], posts = [], reads = [], received = [], investigations = [], profileReads = [];
  const props = { transaction: options.transaction || transaction, receipt: options.receipt, onTransaction: value => received.push(value), onInvestigated: () => investigations.push(true) };
  const view = await mountComponent(path.join(root, 'components/cards/CardFundingCheck.js'), { exportName: options.wrapper ? 'default' : 'FundingInquiry', props, modules: hooks => {
    const modules = {
      '@/lib/anchor-fee-collection': money, '@/lib/card-funding': h,
      '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: options.profile || profile, enableRegulatorMode: options.reviewMode ?? false, refreshAdminProfile: async () => profileReads.push(true) }) },
      '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en', t: (key, vars) => { const value = dictionary.anchorFeeCopy[options.locale || 'en'][key.replace('anchorFees.', '')] || key;return value.replace(/\{\{(\w+)\}\}/g, (_, key) => String(vars?.[key])); } }) },
      '@/components/RegulatorPresentation': { PresentationLink: 'a' }, '../anchor-fees/anchor-fees.module.css': css, './anchor-fees.module.css': css,
      '@/lib/api': { api: { cardFunding: {
        lookup: async (...args) => { gets.push(args);return options.get ? options.get(...args) : lookup; },
        reconcile: async (...args) => { posts.push(args);return options.post ? options.post(...args) : completed; }
      }, transactions: { get: async id => { reads.push(id);return options.read ? options.read(id) : { ...transaction, status: 'COMPLETED' }; } } } }
    };
    return { ...modules, '../anchor-fees/Common': common(hooks, modules) };
  } });if (options.clock) options.clock.cleanup(() => view.unmount());else t.after(() => view.unmount());await view.flush();
  const field = name => view.nodes().find(node => node.props.name === name).props;
  const change = async (name, value) => { const item = field(name);item.onChange({ target: { value, checked: value, type: item.type } });await view.flush(); };
  const submit = async index => { view.nodes().filter(node => node.type === 'form')[index || 0].props.onSubmit({ preventDefault() {} });await view.flush(); };
  const prepare = async () => { await submit();await change('fundingReason', 'Reviewed the synthetic card credit and its submission.');await change('fundingConfirm', true); };
  return { view, props, field, change, submit, prepare, gets, posts, reads, received, investigations, profileReads };
}

test('top-up tools apply only to eligible FUND_CARD transactions and full non-review admin profiles', async t => {
  const h = await helpers;assert.equal(h.canInspectCardFunding(transaction), true);
  for (const patch of [{ action: 'BUY_CARD' }, { cardProviderName: 'OTHER' }, { refunded: true }, { refundedAt: '2026-12-19Z' }, { status: 'FAILED' }, { status: 'CANCELED' }]) assert.equal(h.canInspectCardFunding({ ...transaction, ...patch }), false);
  for (const options of [{ profile: { ...profile, role: 'ASSISTANT' } }, { profile: { ...profile, reportAccess: { restricted: true } } }, { reviewMode: true }, { transaction: { ...transaction, action: 'CARD_SERVICE_FEE' } }]) {
    const f = await fixture(t, { ...options, wrapper: true });assert.equal(f.view.nodes().length, 0);assert.equal(f.gets.length, 0);assert.equal(f.posts.length, 0);
  }
  for (const role of ['ADMIN', 'SUPER_ADMIN']) { const f = await fixture(t, { wrapper: true, profile: { ...profile, role } });assert.ok(f.view.nodes().some(node => node.type?.name === 'FundingInquiry')); }
});

test('lookup validates exact cents, signed balances, original identity and reference-less confirmation requirements', async () => {
  const h = await helpers;assert.equal(h.checkedFundingLookup(lookup, transaction), lookup);assert.equal(h.fundingMinorAmount('800'), '8.00 USD');assert.equal(h.fundingMinorAmount('-5'), '-0.05 USD');assert.equal(h.fundingMinorAmount('800', 'fr'), '8,00 USD');
  assert.equal(h.fundingMinorAmount('9007199254740993'), '90,071,992,547,409.93 USD');
  assert.equal(h.checkedFundingLookup({ ...lookup, providerCredit: { ...proof, balanceBefore: '-5', balanceAfter: '795' } }, transaction).providerCredit.balanceAfter, '795');
  for (const patch of [{ transactionId: 42 }, { cardId: 42 }, { internalReference: 'OTHER' }, { currency: 'CDF' }, { version: null }, { expectedAmount: '8.01' }, { providerCredit: { ...proof, balanceAfter: '900' } }, { providerCredit: { ...proof, amountMinor: 9007199254740992 } }, { requiresAdminConfirmation: false }]) assert.throws(() => h.checkedFundingLookup({ ...lookup, ...patch }, transaction));
  assert.throws(() => h.checkedFundingLookup(lookup, transaction, 'another-credit'));
  assert.equal(h.checkedFundingLookup({ ...lookup, outcome: 'CONFIRMED', requiresAdminConfirmation: false }, transaction).providerCredit.referenceMatches, false);
});

test('reconciliation always requires a reason, uses the current lookup version and cannot override terminal/refunded state', async () => {
  const h = await helpers;
  assert.deepEqual(h.fundingReconcileRequest(lookup, transaction, true, ' Reviewed proof ', providerId), { providerTransactionId: providerId, version: 4, confirmWithoutReference: true, reason: 'Reviewed proof' });
  for (const [confirmed, reason] of [[false, 'Reviewed'], [true, ''], [true, 'x'.repeat(501)]]) assert.throws(() => h.fundingReconcileRequest(lookup, transaction, confirmed, reason, providerId));
  for (const patch of [{ status: 'FAILED' }, { status: 'COMPLETED' }, { refunded: true }]) assert.throws(() => h.fundingReconcileRequest(lookup, { ...transaction, ...patch }, true, 'Reviewed', providerId));
  const matched = { ...lookup, outcome: 'CONFIRMED', requiresAdminConfirmation: false, providerCredit: { ...proof, referenceMatches: true }, version: 19 };
  assert.equal(h.fundingReconcileRequest(matched, transaction, false, 'Reviewed', providerId).confirmWithoutReference, false);assert.equal(h.fundingReconcileRequest(matched, transaction, false, 'Reviewed', providerId).version, 19);
});

test('opening transaction recovery performs no automatic lookup or completion, and USD evidence is separate from wallet currency', async t => {
  const f = await fixture(t);assert.equal(f.gets.length, 0);assert.equal(f.posts.length, 0);
  await f.submit();assert.deepEqual(f.gets, [[135095, undefined]]);assert.match(f.view.text(), /8.00 USD/);assert.match(f.view.text(), /0.00 USD/);assert.equal(f.field('fundingConfirm').checked, false);assert.equal(f.view.button('Reconcile original top-up').disabled, true);assert.equal(f.posts.length, 0);
  await f.change('fundingReason', 'Reviewed evidence');assert.equal(f.view.button('Reconcile original top-up').disabled, true);await f.change('fundingConfirm', true);assert.equal(f.view.button('Reconcile original top-up').disabled, false);
});

test('multiple saved candidates require a selection and a proof lookup; candidate webhook IDs are never submitted as funding IDs', async t => {
  let count = 0;
  const candidates = [lookup.webhookCandidates[0], { ...lookup.webhookCandidates[0], webhookId: 126228, providerTransactionId: 'second-anc_txn' }];
  const f = await fixture(t, { get: async () => count++ ? lookup : { ...lookup, outcome: 'PROVIDER_ID_REQUIRED', providerCredit: null, requiresAdminConfirmation: false, canReconcile: false, webhookCandidates: candidates } });
  await f.submit();assert.ok(!f.view.nodes().some(node => node.props.name === 'fundingConfirm'));assert.ok(f.view.nodes().filter(node => node.props.name === 'fundingCandidate').every(node => node.props.checked === false));
  const radio = f.view.nodes().find(node => node.props.name === 'fundingCandidate');radio.props.onChange();await f.view.flush();assert.equal(f.gets.length, 1);assert.equal(f.field('fundingProviderId').value, providerId);
  await f.submit();assert.deepEqual(f.gets[1], [135095, providerId]);assert.equal(f.posts.length, 0);assert.notEqual(f.gets[1][1], String(candidates[0].webhookId));
});

test('successful reconciliation updates the original record and exposes no second completion action', async t => {
  const f = await fixture(t);await f.prepare();await f.submit(1);
  assert.deepEqual(f.posts, [[135095, { providerTransactionId: providerId, version: 4, confirmWithoutReference: true, reason: 'Reviewed the synthetic card credit and its submission.' }]]);
  assert.deepEqual(f.reads, [135095]);assert.equal(f.received[0].status, 'COMPLETED');assert.match(f.view.text(), /No additional funding or wallet debit/);assert.ok(!f.view.nodes().some(node => node.type === 'button' && node.props.children === 'Reconcile original top-up'));
  assert.ok(f.view.nodes().some(node => node.type === 'a' && node.props.href === '/dashboard/cards/card-activities'));assert.equal(f.investigations.length, 2);
});

test('an exact-reference proof requires a reason but no reference-less confirmation checkbox', async t => {
  const matched = { ...lookup, outcome: 'CONFIRMED', requiresAdminConfirmation: false, version: 9, providerCredit: { ...proof, referenceMatches: true } };
  const f = await fixture(t, { get: async () => matched, post: async () => ({ ...completed, providerCredit: matched.providerCredit }) });await f.submit();assert.ok(!f.view.nodes().some(node => node.props.name === 'fundingConfirm'));
  await f.change('fundingReason', 'Matched exact provider reference');await f.submit(1);assert.equal(f.posts[0][1].version, 9);assert.equal(f.posts[0][1].confirmWithoutReference, false);
});

test('changing the provider ID invalidates proof, reason and confirmation before another completion', async t => {
  const f = await fixture(t);await f.prepare();await f.change('fundingProviderId', 'different-anc_txn');assert.ok(!f.view.nodes().some(node => node.props.name === 'fundingReason'));assert.equal(f.posts.length, 0);
  await f.change('fundingProviderId', providerId);await f.submit();assert.equal(f.field('fundingConfirm').checked, false);assert.equal(f.field('fundingReason').value, '');
});

test('404, 502 and conflicting provider lookup results never mark funding failed or enable reconciliation', async t => {
  for (const status of [404, 502, 409]) {
    const f = await fixture(t, { get: async () => { throw failure(status, 'Provider proof requires review'); } });await f.submit();assert.equal(f.posts.length, 0);assert.equal(f.received.length, 0);assert.ok(!f.view.nodes().some(node => node.props.name === 'fundingConfirm'));assert.ok(f.view.nodes().some(node => node.type?.name === 'Notice' && node.props.error && node.props.children));
    if (status === 404) assert.match(f.view.text(), /does not establish failed funding/);if (status === 502) assert.match(f.view.text(), /local top-up status is unchanged/);
  }
});

test('lost and stale reconciliation responses require a fresh lookup and renewed admin confirmation, with no automatic POST', async t => {
  for (const problem of [failure(409, 'Version changed'), failure(502), new Error('Lost response')]) {
    let reads = 0;const f = await fixture(t, { get: async () => ({ ...lookup, version: 4 + reads++ }), post: async () => { throw problem; } });await f.prepare();await f.submit(1);assert.equal(f.posts.length, 1);assert.ok(!f.view.nodes().some(node => node.props.name === 'fundingConfirm'));
    await f.submit();assert.equal(f.field('fundingConfirm').checked, false);assert.equal(f.field('fundingReason').value, '');assert.equal(f.view.button('Reconcile original top-up').disabled, true);assert.equal(f.posts.length, 1);
    await f.change('fundingReason', 'Reviewed fresh proof');await f.change('fundingConfirm', true);await f.submit(1);assert.equal(f.posts[1][1].version, 5);
  }
});

test('lookup can recover an already-completed reconciliation without another POST', async t => {
  const f = await fixture(t, { get: async () => ({ ...completed, outcome: 'ALREADY_COMPLETED' }) });await f.submit();assert.equal(f.posts.length, 0);assert.equal(f.received[0].status, 'COMPLETED');assert.match(f.view.text(), /No further funding or completion action/);
});

test('duplicate clicks are locked and late responses cannot update another transaction after unmount', async t => {
  let release;const f = await fixture(t, { post: () => new Promise(resolve => { release = resolve; }) });await f.prepare();const form = f.view.nodes().filter(node => node.type === 'form')[1];const pending = form.props.onSubmit({ preventDefault() {} });await f.view.flush();await form.props.onSubmit({ preventDefault() {} });assert.equal(f.posts.length, 1);
  f.view.unmount();release(completed);await pending;await f.view.flush();assert.equal(f.reads.length, 0);assert.equal(f.received.length, 0);
  let finish;const g = await fixture(t, { get: () => new Promise(resolve => { finish = resolve; }) });const read = g.view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });g.view.unmount();finish(lookup);await read;assert.equal(g.received.length, 0);assert.equal(g.investigations.length, 0);
});

test('record refresh failures retain confirmed completion instead of enabling another reconciliation', async t => {
  const f = await fixture(t, { read: async () => { throw failure(503, 'Record refresh unavailable'); } });await f.prepare();await f.submit(1);assert.match(f.view.text(), /Original top-up completed/);assert.match(f.view.text(), /could not be refreshed/);assert.ok(!f.view.nodes().some(node => node.props.name === 'fundingConfirm'));
  await f.view.click('Refresh original transaction');assert.equal(f.posts.length, 1);assert.equal(f.reads.length, 2);
});

test('authorization failures block another action and request a normal admin profile refresh', async t => {
  const f = await fixture(t, { get: async () => { throw failure(403); } });await f.submit();assert.equal(f.view.button('Look up provider credit').disabled, true);assert.equal(f.profileReads.length, 1);assert.equal(f.posts.length, 0);
});

test('French recovery controls format USD cents and require the same explicit confirmation', async t => {
  const f = await fixture(t, { locale: 'fr' });await f.submit();assert.match(f.view.text(), /8,00 USD/);assert.match(f.view.text(), /Solde de carte après/);assert.equal(f.field('fundingConfirm').checked, false);assert.equal(f.view.button('Rapprocher la recharge d’origine').disabled, true);
});

test('card funding API uses no-store authenticated lookup/POST routes and preserves every provider cent lexeme', async t => {
  const saved = global.fetch;t.after(() => { global.fetch = saved; });const { api } = await load('lib/api.js');api.setAuthToken('synthetic-card-funding-admin');const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init });return new Response('{"expectedAmount":8.00,"providerCredit":{"amountMinor":9007199254740993,"balanceBefore":-5,"balanceAfter":9007199254740988}}', { headers: { 'content-type': 'application/json' } }); };
  const result = await api.cardFunding.lookup(135095);assert.equal(result.expectedAmount, '8.00');assert.equal(result.providerCredit.amountMinor, '9007199254740993');assert.equal(result.providerCredit.balanceBefore, '-5');assert.equal(result.providerCredit.balanceAfter, '9007199254740988');
  await api.cardFunding.lookup(135095, providerId);await api.cardFunding.reconcile(135095, { providerTransactionId: providerId, version: 4, confirmWithoutReference: true, reason: 'Reviewed proof' });
  assert.ok(!calls[0].url.includes('?'));assert.equal(new URL(calls[1].url, 'https://test').searchParams.get('providerTransactionId'), providerId);assert.match(calls[2].url, /\/transactions\/135095\/card-funding\/reconcile$/);assert.equal(calls[2].init.method, 'POST');assert.equal(JSON.parse(calls[2].init.body).version, 4);assert.ok(calls.every(call => call.init.cache === 'no-store' && call.init.headers.Authorization === 'Bearer synthetic-card-funding-admin'));
});

const transferCredit = { ...proof, balanceBefore: null, balanceAfter: null, providerTransferId: 'synthetic-anc_transfer', providerTransferStatus: 'COMPLETED', confirmationSource: 'COMPLETED_CARD_TRANSFER' };
const waiting = { ...lookup, outcome: 'PROVIDER_PENDING', providerCredit: null, requiresAdminConfirmation: false, canReconcile: false, message: 'Anchor funding transfer is not completed yet; waiting for provider confirmation' };
function fundingClock(t) {
  const before = { now: Date.now, timeout: global.setTimeout, interval: global.setInterval, clearTimeout: global.clearTimeout, clearInterval: global.clearInterval, document: global.document };
  let now = Date.now(), counter = 0; const timeouts = new Map(), intervals = new Map(), cleanups = [], listeners = new Map();
  Date.now = () => now;
  global.setTimeout = (fn, delay) => { const id = ++counter;timeouts.set(id, { fn, at: now + delay, delay });return id; };global.clearTimeout = id => timeouts.delete(id);
  global.setInterval = fn => { const id = ++counter;intervals.set(id, fn);return id; };global.clearInterval = id => intervals.delete(id);
  global.document = { hidden: false, addEventListener: (key, fn) => listeners.set(key, fn), removeEventListener: key => listeners.delete(key) };
  t.after(() => { cleanups.forEach(fn => fn());Date.now = before.now;global.setTimeout = before.timeout;global.setInterval = before.interval;global.clearTimeout = before.clearTimeout;global.clearInterval = before.clearInterval;global.document = before.document; });
  return { cleanup: fn => cleanups.push(fn), timeouts, intervals, listeners, advance: async (ms, view) => { now += ms;[...intervals.values()].forEach(fn => fn());for (const [id, task] of [...timeouts]) if (task.at <= now) { timeouts.delete(id);await task.fn(); }await view.flush();await view.flush(); } };
}
test('completed transfer evidence allows absent or partial balances, while supplied amounts and balances remain checked', async () => {
  const h = await helpers;
  for (const patch of [{}, { balanceBefore: '0' }, { balanceAfter: '800' }]) assert.equal(h.checkedFundingLookup({ ...lookup, providerCredit: { ...transferCredit, ...patch } }, transaction).providerCredit.confirmationSource, 'COMPLETED_CARD_TRANSFER');
  assert.equal(h.fundingMinorAmount(null), '—');assert.equal(h.fundingMinorAmount(undefined), '—');
  for (const patch of [{ providerTransferStatus: 'PENDING' }, { providerTransferStatus: 'FAILED' }, { providerTransferStatus: 'UNKNOWN' }, { providerTransferStatus: null }, { providerTransferId: null }, { confirmationSource: 'LEDGER_BALANCES' }, { confirmationSource: null }, { confirmationSource: 'UNKNOWN' }, { amountMinor: '801' }, { balanceBefore: '0', balanceAfter: '900' }, { balanceBefore: 'bad' }, { balanceBefore: [0] }, { amountMinor: [800] }]) assert.throws(() => h.checkedFundingLookup({ ...lookup, providerCredit: { ...transferCredit, ...patch } }, transaction));
  assert.throws(() => h.checkedFundingLookup({ ...lookup, providerCredit: { ...proof, balanceBefore: null } }, transaction));
});
test('pending and failed transfer outcomes contain no reconcilable proof, including when the local payment is already completed', async t => {
  const h = await helpers;
  for (const outcome of ['PROVIDER_PENDING', 'PROVIDER_FAILED']) {
    const result = { ...waiting, outcome, localStatus: 'COMPLETED' };
    assert.equal(h.checkedFundingLookup(result, { ...transaction, status: 'COMPLETED' }), result);
    for (const patch of [{ canReconcile: true }, { requiresAdminConfirmation: true }, { providerCredit: transferCredit }]) assert.throws(() => h.checkedFundingLookup({ ...result, ...patch }, transaction));
    const f = await fixture(t, { transaction: { ...transaction, status: 'COMPLETED' }, get: async () => result });await f.submit();assert.match(f.view.text(), /COMPLETED/);assert.match(f.view.text(), /waiting for provider confirmation/);assert.equal(f.received.length, 0);assert.equal(f.posts.length, 0);assert.ok(!f.view.nodes().some(node => node.props.name === 'fundingConfirm' || node.props.name === 'fundingReason'));f.view.unmount();
  }
});
test('transfer proof displays missing balances as unavailable and retains reviewed assignment and reason requirements', async t => {
  const f = await fixture(t, { get: async () => ({ ...lookup, providerCredit: transferCredit }), locale: 'fr' });await f.submit();
  assert.match(f.view.text(), /synthetic-anc_transfer/);assert.match(f.view.text(), /COMPLETED/);assert.match(f.view.text(), /Indisponible/);assert.doesNotMatch(f.view.text(), /0,00 USD/);assert.equal(f.field('fundingConfirm').checked, false);assert.equal(f.posts.length, 0);
});
test('pending confirmation refreshes after 30 seconds with GET only and stops when proof becomes ready', async t => {
  const clock = fundingClock(t);let calls = 0;
  const f = await fixture(t, { clock, get: async () => ++calls === 1 ? waiting : { ...lookup, outcome: 'CONFIRMED', requiresAdminConfirmation: false, providerCredit: transferCredit } });
  assert.equal(f.gets.length, 0);await f.submit();assert.equal(f.gets.length, 1);assert.equal(f.view.button('Look up provider credit').disabled, true);assert.ok([...clock.timeouts.values()].some(timer => timer.delay === 30000));
  await clock.advance(29000, f.view);assert.equal(f.gets.length, 1);await clock.advance(1000, f.view);assert.equal(f.gets.length, 2);assert.equal(f.posts.length, 0);assert.equal(clock.timeouts.size, 0);assert.equal(f.view.button('Reconcile original top-up').disabled, true);
});
test('rate-limit Retry-After takes precedence over pending refresh timing and never retries reconciliation', async t => {
  const clock = fundingClock(t);let count = 0;
  const f = await fixture(t, { clock, get: async () => { count++;if (count === 2) throw Object.assign(failure(429), { retryAfterSeconds: 90 });return count === 1 ? waiting : lookup; } });
  await f.submit();await clock.advance(30000, f.view);assert.equal(f.gets.length, 2);assert.ok([...clock.timeouts.values()].some(timer => timer.delay === 90000));
  await f.submit();assert.equal(f.gets.length, 2);await clock.advance(89000, f.view);assert.equal(f.gets.length, 2);await clock.advance(1000, f.view);assert.equal(f.gets.length, 3);assert.equal(f.posts.length, 0);
});
test('pending checks pause while hidden, are bounded, and disappear when the inquiry unmounts', async t => {
  const clock = fundingClock(t), f = await fixture(t, { clock, get: async () => waiting });await f.submit();
  global.document.hidden = true;clock.listeners.get('visibilitychange')();await f.view.flush();assert.equal(clock.timeouts.size, 0);await clock.advance(30000, f.view);assert.equal(f.gets.length, 1);
  global.document.hidden = false;clock.listeners.get('visibilitychange')();await f.view.flush();for (let index = 0;index < 30;index++) await clock.advance(30000, f.view);
  assert.equal(f.gets.length, 31);assert.equal(clock.timeouts.size, 0);assert.match(f.view.text(), /Automatic checks are paused/);assert.equal(f.posts.length, 0);f.view.unmount();await clock.advance(30000, f.view);assert.equal(f.gets.length, 31);
});
test('failed pending checks stop polling without a local refund, completion or funding call', async t => {
  const clock = fundingClock(t);let calls = 0;
  const f = await fixture(t, { clock, get: async () => ++calls === 1 ? waiting : { ...waiting, outcome: 'PROVIDER_FAILED', message: 'Anchor reports that the funding transfer failed' } });await f.submit();await clock.advance(30000, f.view);assert.equal(clock.timeouts.size, 0);assert.equal(f.received.length, 0);assert.equal(f.posts.length, 0);assert.match(f.view.text(), /failed funding transfer/);
});
test('authorization failure during pending confirmation stops checks and timeline reads', async t => {
  const clock = fundingClock(t);let calls = 0;
  const f = await fixture(t, { clock, get: async () => { if (++calls === 1) return waiting;throw failure(403); } });await f.submit();assert.equal(f.investigations.length, 1);
  await clock.advance(30000, f.view);assert.equal(clock.timeouts.size, 0);assert.equal(f.investigations.length, 1);assert.equal(f.profileReads.length, 1);assert.equal(f.posts.length, 0);assert.equal(f.view.button('Look up provider credit').disabled, true);
});
test('503 during reconciliation clears old proof and requires a later fresh lookup without retrying POST', async t => {
  const clock = fundingClock(t);let gets = 0;
  const f = await fixture(t, { clock, get: async () => ({ ...lookup, version: 4 + gets++ }), post: async () => { throw failure(503, 'Provider proof is still propagating'); } });await f.prepare();await f.submit(1);
  assert.equal(f.posts.length, 1);assert.ok(!f.view.nodes().some(node => node.props.name === 'fundingConfirm'));assert.equal(f.view.button('Look up provider credit').disabled, true);await f.submit();assert.equal(f.gets.length, 1);
  await clock.advance(30000, f.view);assert.equal(f.posts.length, 1);assert.equal(f.gets.length, 1);await f.submit();assert.equal(f.gets.length, 2);assert.equal(f.field('fundingConfirm').checked, false);assert.equal(f.posts.length, 1);
});
test('provider transfer fields and genuinely null balances survive API parsing unchanged', async t => {
  const before = global.fetch;t.after(() => { global.fetch = before; });const { api } = await load('lib/api.js');
  global.fetch = async () => Response.json({ providerCredit: transferCredit });const result = await api.cardFunding.lookup(135095);
  assert.equal(result.providerCredit.balanceBefore, null);assert.equal(result.providerCredit.balanceAfter, null);assert.equal(result.providerCredit.providerTransferStatus, 'COMPLETED');assert.equal(result.providerCredit.confirmationSource, 'COMPLETED_CARD_TRANSFER');
});

test('Fondeka acknowledgements, native transfers and merchant IDs cannot be used as funding ledger proof', async t => {
  const h = await helpers;
  for (const value of [transaction.internalReference, 'TX123456789012', 'synthetic-anc_ctf', 'synthetic-anc_card_pymt', 'synthetic-anc_card']) {
    assert.equal(h.fundingLedgerId(value, transaction.internalReference), false);
    assert.throws(() => h.checkedFundingLookup({ ...lookup, providerCredit: { ...proof, providerId: value } }, transaction));
  }
  assert.throws(() => h.checkedFundingLookup({ ...lookup, providerCredit: { ...transferCredit, providerTransferId: transaction.internalReference } }, transaction));
  const f = await fixture(t);
  for (const value of [transaction.internalReference, 'TX123456789012', 'synthetic-anc_ctf']) { await f.change('fundingProviderId', value); await f.submit(); }
  assert.equal(f.gets.length, 0); assert.equal(f.posts.length, 0); await f.change('fundingProviderId', ''); await f.submit(); assert.deepEqual(f.gets, [[135095, undefined]]);
});

test('pending and review receipt guidance uses current transaction status in English and French without exposing stale success', async t => {
  for (const locale of ['en', 'fr']) {
    const tx = { ...transaction }, stale = { status: 'COMPLETED', humanMessage: 'STALE successful top-up', payload: {} }, before = JSON.stringify(stale);
    const f = await fixture(t, { locale, transaction: tx, receipt: stale });
    assert.match(f.view.text(), locale === 'en' ? /top-up is processing/ : /recharge de carte est en cours/);
    assert.match(f.view.text(), locale === 'en' ? /Wait for confirmation before trying again/ : /Attendez la confirmation avant de réessayer/); assert.doesNotMatch(f.view.text(), /STALE successful/);
    f.props.transaction = { ...tx, status: 'MANUAL_INTERVENTION_REQUIRED' }; await f.view.flush();
    assert.match(f.view.text(), locale === 'en' ? /top-up is being checked/ : /en cours de vérification/); assert.equal(f.gets.length, 0); assert.equal(f.posts.length, 0); assert.equal(JSON.stringify(stale), before);
  }
});

test('current server receipt keeps confirmed card credit and total paid including fees without recalculation or automatic funding', async t => {
  const message = 'Card credited USD 8.00; total paid CDF 24,500.00 including fees.', receipt = { status: 'COMPLETED', humanMessage: message, payload: {} };
  const f = await fixture(t, { transaction: { ...transaction, status: 'COMPLETED' }, receipt }); assert.ok(f.view.text().includes(message)); assert.match(f.view.text(), /original top-up is completed/); assert.equal(f.gets.length, 0); assert.equal(f.posts.length, 0);
  f.props.transaction = { ...transaction, status: 'PROCESSING' }; await f.view.flush(); assert.ok(!f.view.text().includes(message)); assert.match(f.view.text(), /top-up is processing/);
});

test('receipt transfer evidence stays separate from the ledger input and cannot complete a pending top-up', async t => {
  const clock = fundingClock(t), receipt = { status: 'PROCESSING', humanMessage: 'Current server waiting message', payload: { anchorFundingTransferId: 'native-saved-anc_ctf', anchorFundingTransferStatus: 'PENDING' } };
  const f = await fixture(t, { clock, receipt, get: async () => waiting }); assert.match(f.view.text(), /native-saved-anc_ctf/); assert.match(f.view.text(), /Current server waiting message/); assert.equal(f.field('fundingProviderId').value, '');
  await f.submit(); await clock.advance(30000, f.view); assert.deepEqual(f.gets, [[135095, undefined], [135095, undefined]]); assert.equal(f.posts.length, 0); assert.equal(f.received.length, 0); assert.equal(f.props.transaction.status, 'PROCESSING');
  f.props.receipt = { ...receipt, payload: { anchorFundingTransferId: transaction.internalReference, anchorFundingTransferStatus: 'PENDING' } }; await f.view.flush(); assert.doesNotMatch(f.view.text(), /Saved receipt transfer evidence/);
});
