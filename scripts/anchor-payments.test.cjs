const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const React = require('react');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64'));
const feeHelpers = Promise.all([compileComponent(path.join(root, 'lib/anchor-fee-collection.js')), load('lib/profitability-reports.js')]).then(([compiled, money]) => compiled(React, { '@/lib/profitability-reports': money }));
const helpers = Promise.all([compileComponent(path.join(root, 'lib/anchor-payments.js')), feeHelpers]).then(([compiled, fees]) => compiled(React, { '@/lib/anchor-fee-collection': fees }));
const copy = load('lib/anchor-fee-copy.js');
const profile = { id: 1, role: 'ADMIN', reportAccess: { restricted: false } };
const payment = { payment_id: 'payment-anc_pay', native_card_id: 'card-anc_card', card_id: '7', account_id: '9', provider_status: 'AUTHORIZED', authorized_minor: '800', settled_minor: '0', refunded_minor: '0', reversed_minor: '0', provider_created_at: '2026-12-19T10:00:00Z', provider_updated_at: '2026-12-19T11:00:00Z', purchase_fee_timing: 'AUTHORIZATION', activity_transaction_id: '123', financially_posted: false, fee_review_reason: 'FEE_ASSESSMENT_PENDING' };
const sync = { next_page: 2, last_run_at: '2026-12-19T11:00:00Z', last_error: null, lease_until: null, failures: [] };
const scan = { acquired: true, scanned: 20, refreshed: 5, failed: 2, nextPage: 3 };
const failure = (status, message = 'Request failed') => Object.assign(new Error(message), { status });
const noop = () => {};

async function panel(t, options = {}) {
  const fees = await feeHelpers, payments = await helpers, dictionaries = (await copy).anchorFeeCopy;
  const calls = { list: [], status: 0, scan: 0, reconcile: [], changed: 0 };
  const api = { anchorPayments: {
    list: async query => { calls.list.push(query); return options.list ? options.list(query, calls.list.length) : [payment]; },
    syncStatus: async () => { calls.status++; return options.status ? options.status(calls.status) : sync; },
    scan: async () => { calls.scan++; return options.scan ? options.scan() : scan; },
    reconcile: async id => { calls.reconcile.push(id); return options.reconcile ? options.reconcile(id) : null; }
  } };
  const props = { visible: options.visible ?? true, onChargesChanged: () => { calls.changed++; }, onViewCharges: noop };
  const common = await compileComponent(path.join(root, 'components/anchor-fees/Common.js'));
  const view = await mountComponent(path.join(root, 'components/anchor-fees/Payments.js'), { props, exportName: options.exportName || 'PaymentMonitor', modules: hooks => {
    const modules = {
      '@/lib/api': { api }, '@/lib/anchor-fee-collection': fees, '@/lib/anchor-payments': payments,
      '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: options.profile || profile }) },
      '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en', t: (key, vars) => { const value = dictionaries[options.locale || 'en'][key.replace('anchorFees.', '')] || key; return value.replace(/\{\{(\w+)\}\}/g, (_, key) => vars?.[key]); } }) },
      '@/components/RegulatorPresentation': { PresentationLink: 'a' }, '@/components/ContentModal': { ContentModal: 'modal' },
      './anchor-fees.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) }
    };
    return { ...modules, './Common': common(hooks, modules) };
  } });
  t.after(() => view.unmount()); await view.flush();
  const field = name => view.nodes().find(node => node.props.name === name).props;
  const change = async (name, value) => { field(name).onChange({ target: { value, checked: value } }); await view.flush(); };
  const submit = async () => { view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); await view.flush(); };
  const close = async () => { view.nodes().find(node => node.type === 'modal').props.onClose(); await view.flush(); };
  return { view, field, change, submit, close, calls, props };
}

test('payment monitoring validates snake_case evidence, exact minor units and optional timestamps', async () => {
  const h = await helpers;
  const large = { ...payment, authorized_minor: '9223372036854775807', settled_minor: '0', provider_created_at: null };
  assert.deepEqual(h.checkedAnchorPayments([large]), [large]);
  for (const patch of [{ authorized_minor: 9007199254740992 }, { settled_minor: '1.5' }, { refunded_minor: '-1' }, { financially_posted: 'false' }, { purchase_fee_timing: 'NOW' }, { provider_created_at: 'bad' }, { account_id: 0 }]) assert.throws(() => h.checkedAnchorPayments([{ ...payment, ...patch }]));
  assert.throws(() => h.checkedAnchorPayments({ content: [payment] })); assert.throws(() => h.checkedAnchorPayments([payment, payment]));
  assert.equal(h.anchorPaymentId(' native-anc_pay '), 'native-anc_pay');
  for (const id of ['', 'with space', '../payment', 'a'.repeat(129)]) assert.throws(() => h.anchorPaymentId(id));
  assert.equal(h.paymentReviewText(null, key => key), 'paymentsNoMarker'); assert.equal(h.paymentReviewText('new-marker', key => key), 'paymentsFeeOther');
});

test('scan validation keeps leased scans and failed rows distinct from successful refreshes', async () => {
  const h = await helpers;
  assert.equal(h.checkedAnchorPaymentSync(sync), sync); assert.equal(h.checkedAnchorPaymentScan(scan), scan);
  assert.equal(h.checkedAnchorPaymentScan({ acquired: false, scanned: 0, refreshed: 0, failed: 0, nextPage: 0 }).acquired, false);
  for (const value of [{ ...scan, refreshed: 21 }, { ...scan, failed: -1 }, { ...scan, acquired: 1 }, { ...scan, nextPage: 0.1 }]) assert.throws(() => h.checkedAnchorPaymentScan(value));
  assert.throws(() => h.checkedAnchorPaymentSync({ ...sync, failures: null }));
});

test('payment API preserves cents/IDs, authenticates no-store reads and accepts the empty 200 reconciliation response', async t => {
  const previous = global.fetch; t.after(() => { global.fetch = previous; });
  const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token'); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); if (url.endsWith('/reconcile')) return new Response(null, { status: 200 }); return new Response('[{"authorized_minor":9223372036854775807,"settled_minor":0,"refunded_minor":0,"reversed_minor":0,"card_id":7,"account_id":9,"activity_transaction_id":123}]', { headers: { 'content-type': 'application/json' } }); };
  const result = await api.anchorPayments.list({ limit: 50, offset: 100 }); assert.equal(result[0].authorized_minor, '9223372036854775807'); assert.equal(result[0].settled_minor, '0'); assert.equal(result[0].card_id, '7');
  await api.anchorPayments.syncStatus(); await api.anchorPayments.scan(); assert.equal(await api.anchorPayments.reconcile('native/payment'), null);
  assert.match(calls[0].url, /\/anchor\/payments\?limit=50&offset=100$/); assert.equal(calls[1].init.method, undefined); assert.equal(calls[2].init.method, 'POST'); assert.equal(calls[3].init.method, 'POST'); assert.match(calls[3].url, /native%2Fpayment\/reconcile$/); assert.equal(calls[3].init.body, undefined);
  assert.ok(calls.every(call => call.init.cache === 'no-store' && call.init.headers.Authorization === 'Bearer synthetic-admin-token'));
  global.fetch = async () => new Response(null, { status: 202 }); await assert.rejects(api.anchorPayments.reconcile('id'), error => error.code === 'paymentsCheckUnknown');
  global.fetch = async () => Response.json({ message: 'Proof needs review' }, { status: 409 }); await assert.rejects(api.anchorPayments.reconcile('id'), error => error.status === 409);
});

test('only full admins can mount payment monitoring', async t => {
  for (const role of ['ADMIN', 'SUPER_ADMIN']) {
    const f = await panel(t, { exportName: 'default', profile: { ...profile, role } }); assert.ok(f.view.nodes().some(node => node.type?.name === 'PaymentMonitor'));
  }
  for (const denied of [{ ...profile, role: 'ASSISTANT' }, { ...profile, role: 'STAFF' }, { ...profile, reportAccess: { restricted: true } }, { role: 'ADMIN' }]) {
    const f = await panel(t, { exportName: 'default', profile: denied }); assert.equal(f.view.nodes().length, 0); assert.equal(f.calls.list.length, 0);
  }
});

test('opening the payment tab only reads observations and scan status, preserving zero-value rows', async t => {
  const f = await panel(t, { list: () => [payment, { ...payment, payment_id: 'zero-anc_pay', authorized_minor: '0', fee_review_reason: null }] });
  assert.equal(f.calls.scan, 0); assert.deepEqual(f.calls.reconcile, []); assert.deepEqual(f.calls.list, [{ limit: 50, offset: 0 }]);
  assert.match(f.view.text(), /zero-anc_pay/); assert.match(f.view.text(), /0.00 USD/); assert.match(f.view.text(), /8.00 USD/); assert.match(f.view.text(), /No outstanding fee-check marker/); assert.match(f.view.text(), /does not prove fee collection/);
  const hrefs = f.view.nodes().filter(node => node.type === 'a').map(node => node.props.href); assert.ok(hrefs.includes('/dashboard/cards/cards?cardId=7')); assert.ok(hrefs.includes('/dashboard/accounts/accounts/9'));
});

test('zero-value declines remain visible with their provider state and decline reason without assessing a fee', async t => {
  const declined = { ...payment, payment_id: 'declined-anc_pay', provider_status: 'DECLINED', authorized_minor: '0', settled_minor: '0', fee_review_reason: null, decline_reason: 'insufficient_funds' };
  const f = await panel(t, { list: () => [declined] });assert.match(f.view.text(), /declined-anc_pay/);assert.match(f.view.text(), /DECLINED/);assert.match(f.view.text(), /Decline reason: insufficient_funds/);assert.match(f.view.text(), /0.00 USD/);assert.equal(f.calls.scan, 0);assert.deepEqual(f.calls.reconcile, []);
  const h = await helpers;assert.throws(() => h.checkedAnchorPayments([{ ...declined, decline_reason: { code: 'insufficient_funds' } }]));
});
test('authorized and settled observations do not imply a pending purchase or invent a local status or fee result', async t => {
  for (const provider_status of ['AUTHORIZED', 'SETTLED']) {
  const observed = { ...payment, provider_status, authorized_minor: '5000', settled_minor: '0', financially_posted: false, decline_reason: 'insufficient_funds' };
  const f = await panel(t, { list: () => [observed] });assert.match(f.view.text(), /Verified authorizations complete the purchase/);assert.doesNotMatch(f.view.text(), /insufficient_funds|Final payment amount unconfirmed|pending authorizations/);assert.equal(f.calls.scan, 0);assert.equal(f.calls.reconcile.length, 0);
  const providerBadge = f.view.nodes().find(node => node.type === 'span' && node.props.children === provider_status); assert.equal(providerBadge.props['data-tone'], 'neutral');
  await f.view.click('Details');assert.match(f.view.text(), /50.00 USD/);assert.match(f.view.text(), /completed purchase can have an unpaid, pending or failed service fee/);assert.equal(f.field('confirmPaymentRecovery').checked, false);assert.equal(f.calls.reconcile.length, 0);
  const feeLink = f.view.nodes().find(node => node.type === 'a' && node.props.href.includes('action=CARD_SERVICE_FEE'));assert.ok(feeLink);assert.ok(!feeLink.props.href.includes('status='));assert.match(f.view.text(), /positive minimum-principal filter excludes them/);
  }
});
test('genuine zero-value checks remain visible without an amount-review or decline warning', async t => {
  const base = { ...payment, provider_status: 'SETTLED' };
  const f = await panel(t, { locale: 'fr', list: () => [{ ...base, authorized_minor: '0', settled_minor: '0', fee_review_reason: null }] });assert.doesNotMatch(f.view.text(), /Montant final du paiement non confirmé/);assert.match(f.view.text(), /0,00 USD/);assert.equal(f.calls.scan, 0);
});

test('hidden payment tabs do no background reads; entering the tab loads current evidence', async t => {
  const f = await panel(t, { visible: false }); assert.equal(f.calls.list.length, 0); assert.equal(f.calls.status, 0);
  f.props.visible = true; await f.view.flush(); assert.equal(f.calls.list.length, 1);
  f.props.visible = false; await f.view.flush(); assert.equal(f.calls.list.length, 1); assert.equal(f.calls.scan, 0);
});

test('payment pagination is bounded offset pagination with no invented total or global financial sum', async t => {
  const f = await panel(t, { list: query => query.offset ? [] : Array.from({ length: 50 }, (_, index) => ({ ...payment, payment_id: `p-${index}` })) });
  await f.view.click('Next'); assert.deepEqual(f.calls.list[1], { limit: 50, offset: 50 }); assert.equal(f.view.button('Next').disabled, true); assert.match(f.view.text(), /No total count is supplied/);
  await f.change('paymentLimit', '200'); assert.deepEqual(f.calls.list[2], { limit: 200, offset: 0 });
});

test('row inspection preserves saved timing, posting, all four money values and explicit recovery', async t => {
  const f = await panel(t); await f.view.click('Details');
  assert.equal(f.calls.reconcile.length, 0); assert.equal(f.field('nativePaymentId').value, payment.payment_id); assert.equal(f.field('nativePaymentId').readOnly, true);
  const fields = f.view.nodes().filter(node => node.type === 'dt').map(node => node.props.children); for (const label of ['Authorized (USD)', 'Settled (USD)', 'Refunded (USD)', 'Reversed (USD)', 'Provider creation time', 'Provider update time']) assert.ok(fields.includes(label));
  await f.submit(); assert.equal(f.calls.reconcile.length, 0);
  await f.change('confirmPaymentRecovery', true); await f.submit(); await f.submit();
  assert.deepEqual(f.calls.reconcile, [payment.payment_id]); assert.equal(f.calls.changed, 1); assert.equal(f.calls.list.length, 2); assert.equal(f.calls.status, 2); assert.match(f.view.text(), /does not confirm that a fee was collected/);
  const transactionLink = f.view.nodes().find(node => node.type?.name === 'TransactionLink'); assert.equal(transactionLink.props.id, '123');
});

test('a missing payment can be checked using its native payment ID without an observed local row', async t => {
  const f = await panel(t, { list: () => [] }); await f.view.click('Find a missing payment');
  await f.change('nativePaymentId', 'bad/reference'); await f.change('confirmPaymentRecovery', true); await f.submit(); assert.equal(f.calls.reconcile.length, 0);
  await f.change('nativePaymentId', '  missing-anc_pay  '); await f.submit(); assert.deepEqual(f.calls.reconcile, ['missing-anc_pay']);
});

test('double clicks cannot repeat an in-flight recovery request or start a competing scan', async t => {
  let release; const f = await panel(t, { reconcile: () => new Promise(resolve => { release = resolve; }) });
  await f.view.click('Find a missing payment'); await f.change('nativePaymentId', 'native-anc_pay'); await f.change('confirmPaymentRecovery', true);
  await f.submit(); await f.submit(); assert.equal(f.calls.reconcile.length, 1); assert.equal(f.view.button('Recovery scan').disabled, true); await f.close(); assert.ok(f.view.nodes().some(node => node.type === 'modal'));
  release(null); await f.view.flush(); assert.equal(f.calls.changed, 1);
});

test('a recovery scan requires an explicit action and reports partial results without inferring collection', async t => {
  const f = await panel(t); await f.view.click('Recovery scan'); await f.submit(); assert.equal(f.calls.scan, 0);
  await f.change('confirmPaymentRecovery', true); await f.submit(); await f.submit(); assert.equal(f.calls.scan, 1); assert.equal(f.calls.changed, 1); assert.equal(f.calls.list.length, 2);
  assert.match(f.view.text(), /Scan response/); assert.match(f.view.text(), /Failed refreshes/); assert.match(f.view.text(), /unchanged or skipped/); assert.match(f.view.text(), /not that fees were collected/);
});

test('an unacquired lease never presents zero returned counts or nextPage as this scan results', async t => {
  const f = await panel(t, { scan: () => ({ acquired: false, scanned: 0, refreshed: 0, failed: 0, nextPage: 0 }) });
  await f.view.click('Recovery scan'); await f.change('confirmPaymentRecovery', true); await f.submit(); assert.match(f.view.text(), /This request did not start a scan/);
  assert.ok(!f.view.nodes().some(node => node.type === 'dt' && node.props.children === 'Scanned'));
});

test('scan errors and bounded recent failures stay visible even when the response counted no individual failures', async t => {
  const f = await panel(t, { status: () => ({ ...sync, last_error: 'ProviderUnavailable', lease_until: '2026-12-19T12:05:00Z', failures: [{ payment_id: 'failed-anc_pay', error_code: 'BadProof', attempts: 2, last_attempt_at: '2026-12-19T11:30:00Z' }] }) });
  assert.match(f.view.text(), /ProviderUnavailable/); assert.match(f.view.text(), /failed-anc_pay/); assert.match(f.view.text(), /at most 100/i); assert.equal(f.calls.scan, 0);
  await f.view.click('Refresh payment evidence'); assert.equal(f.field('nativePaymentId').value, 'failed-anc_pay'); assert.equal(f.calls.reconcile.length, 0);
});

test('lost or failed recovery responses refetch evidence once without automatic retry, and failed reads block more actions', async t => {
  const f = await panel(t, { reconcile: () => { throw failure(502, 'Provider lookup unavailable'); }, list: (_query, read) => { if (read > 1) throw failure(503); return [payment]; } });
  await f.view.click('Details'); await f.change('confirmPaymentRecovery', true); await f.submit(); await f.submit();
  assert.equal(f.calls.reconcile.length, 1); assert.equal(f.calls.list.length, 2); assert.equal(f.calls.changed, 1); assert.match(f.view.text(), /Provider lookup unavailable/); assert.match(f.view.text(), /outcome could not be confirmed/); assert.match(f.view.text(), /refresh before another recovery action/);
  await f.close(); assert.equal(f.view.button('Recovery scan').disabled, true); assert.equal(f.view.button('Find a missing payment').disabled, true);
});

test('malformed or unsupported monitoring responses fail closed while GET refresh remains available', async t => {
  const f = await panel(t, { list: () => ({ content: [payment] }) }); assert.match(f.view.text(), /could not be validated/); assert.equal(f.view.button('Recovery scan').disabled, true);
  const older = await panel(t, { status: () => { throw failure(404); } }); assert.match(older.view.text(), /migration 20270196/); assert.equal(older.view.button('Find a missing payment').disabled, true); assert.equal(older.view.button('Refresh').disabled, false);
});

test('a provider review conflict shows its explanation and refreshes without repeating the request', async t => {
  const f = await panel(t, { reconcile: () => { throw failure(409, 'Native payment requires identity review'); } });
  await f.view.click('Details'); await f.change('confirmPaymentRecovery', true); await f.submit(); await f.submit();
  assert.deepEqual(f.calls.reconcile, [payment.payment_id]); assert.equal(f.calls.status, 2); assert.match(f.view.text(), /Native payment requires identity review/); assert.doesNotMatch(f.view.text(), /The payment refresh returned/);
});

test('successful recovery reloads the same original activity with current evidence and keeps fee collection separate', async t => {
  const f = await panel(t, { list: (_query, read) => [{ ...payment, ...(read > 1 ? { provider_status: 'COMPLETED', financially_posted: true, settled_minor: '800', fee_review_reason: null } : {}) }] });
  await f.view.click('Details'); await f.change('confirmPaymentRecovery', true); await f.submit();
  assert.equal(f.calls.changed, 1); assert.match(f.view.text(), /Merchant settlement posted/); assert.match(f.view.text(), /No outstanding fee-check marker/);
  const links = f.view.nodes().filter(node => node.type?.name === 'TransactionLink'); assert.ok(links.every(link => link.props.id === '123'));
  const timing = f.view.nodes().find(node => node.type === 'dd' && node.props.children === 'After authorization'); assert.ok(timing);
  assert.match(f.view.text(), /does not confirm that a fee was collected/);
});

test('French payment recovery and the shared copy dictionary stay complete', async t => {
  const dictionary = (await copy).anchorFeeCopy; assert.deepEqual(Object.keys(dictionary.en).sort(), Object.keys(dictionary.fr).sort());
  const f = await panel(t, { locale: 'fr' }); assert.match(f.view.text(), /Paiements par carte/); await f.view.click('Rechercher un paiement manquant'); assert.ok(f.view.nodes().some(node => node.props.label === 'Identifiant natif du paiement Anchor')); assert.equal(f.calls.reconcile.length, 0);
});
