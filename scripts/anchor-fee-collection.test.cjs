const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const React = require('react');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64'));
const helpers = Promise.all([compileComponent(path.join(root, 'lib/anchor-fee-collection.js')), load('lib/profitability-reports.js')]).then(([compiled, money]) => compiled(React, { '@/lib/profitability-reports': money })), copy = load('lib/anchor-fee-copy.js');
const failure = (status, message = 'Request failed') => Object.assign(new Error(message), { status });
const rule = { id: '00000000-0000-4000-8000-000000000001', code: 'MAINTENANCE', trigger: 'MONTHLY', cardProductProviderId: null, enabled: false, fixedAmount: '0.00', percentage: '0.00000000', minimumAmount: '0.00', maximumAmount: null, alreadyCollectedField: null, collectWhenUnreported: false, description: 'Monthly maintenance', enabledAt: null };
const settings = { enabled: false, revenueAccountId: null, enabledAt: null, version: 4 };
const charge = { reference: 'FEE-001', ruleId: rule.id, amountMinor: '125', currency: 'USD', status: 'PENDING', createdAt: '2026-12-10T12:00:00Z', description: 'Original description', cardId: 7, sourceId: 'anchor-card', revenueAccountId: 'saved-account', originReference: '2026-12', transactionId: 41, originTransactionId: null, chargeId: 'anchor-charge', errorCode: null };
const mapping = { id: 8, currency: 'USD', cardProviderName: 'ANCHOR', label: 'Anchor Visa' };
const profile = { id: 1, role: 'ADMIN', reportAccess: { restricted: false } };
const noop = () => {};
const css = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
const walk = node => Array.isArray(node) ? node.flatMap(walk) : React.isValidElement(node) ? [node, ...walk(node.props.children)] : [];

test('Anchor fee settings are restricted to full admins and reconciliation only checks unresolved submissions', async () => {
  const h = await helpers;
  for (const role of ['ADMIN', 'SUPER_ADMIN']) assert.equal(h.anchorFeeAccess({ ...profile, role }), true);
  for (const patch of [null, { role: 'ADMIN' }, { ...profile, role: 'ASSISTANT' }, { ...profile, role: 'STAFF' }, { ...profile, reportAccess: { restricted: true } }]) assert.equal(h.anchorFeeAccess(patch), false);
  for (const status of h.feeStatuses) assert.equal(h.canReconcileFee({ status }), ['SUBMITTING', 'PENDING', 'REVIEW_REQUIRED'].includes(status));
});

test('exact money, percent and cap validation preserve cents without floating point arithmetic', async () => {
  const h = await helpers;
  assert.equal(h.feePercentToFraction('1'), '0.01000000'); assert.equal(h.feePercentToFraction('0.000001'), '0.00000001'); assert.equal(h.feeFractionToPercent('1E-8'), '0.000001'); assert.equal(h.feeFractionToPercent('1.00000000'), '100');
  assert.equal(h.feeMoney('99999999999999.99'), '99999999999999.99'); assert.equal(h.formatFeeAmount('9999999999999999', 'en', true), '99,999,999,999,999.99 USD'); assert.equal(h.formatFeeAmount('125', 'fr', true), '1,25 USD');
  assert.equal(h.formatFeeAmount(Number.MAX_SAFE_INTEGER + 2, 'en', true), '—');
  for (const value of ['100.000001', '-1', '1.0000001', 'NaN']) assert.throws(() => h.feePercentToFraction(value));
  for (const value of ['-1', '1.001', '100000000000000.00']) assert.throws(() => h.feeMoney(value));
  const draft = { ...h.emptyFeeRule(), code: 'PURCHASE', description: 'Purchase fee', trigger: 'PAYMENT_SETTLED', percentage: '1.25', alreadyCollectedField: 'purchase_fee', cardProductProviderId: '8', maximumAmount: '' };
  const body = h.feeRuleRequest(draft, null, [mapping]); assert.equal(body.percentage, '0.01250000'); assert.equal(body.maximumAmount, null); assert.equal(body.cardProductProviderId, 8); assert.equal(body.collectWhenUnreported, false); assert.ok(!('id' in body) && !('enabledAt' in body));
  for (const patch of [{ minimumAmount: '2', maximumAmount: '1' }, { alreadyCollectedField: '' }, { alreadyCollectedField: 'Bad field' }, { cardProductProviderId: '9' }, { trigger: 'MONTHLY' }]) assert.throws(() => h.feeRuleRequest({ ...draft, ...patch }, null, [mapping]));
  assert.throws(() => h.feeRuleRequest({ ...h.feeRuleDraft(rule), code: 'CHANGED' }, rule, []));
});

test('charges link to their original transaction; monthly fees link to their own entry and zero principal never becomes the fee display', async () => {
  const h = await helpers;
  assert.deepEqual(h.feePrimaryTransaction(charge, [rule]), { id: 41, kind: 'feeEntry' });
  assert.deepEqual(h.feePrimaryTransaction({ ...charge, originTransactionId: 99 }, [rule]), { id: 99, kind: 'originalTransaction' });
  assert.equal(h.feePrimaryTransaction(charge, [{ ...rule, trigger: 'PAYMENT_DECLINED' }]), null);
  assert.equal(h.feeTransactionHref('TX123'), null);
  const original = { action: 'BUY_CARD', amount: '20', internalFeeAmount: '2' }; assert.equal(h.feeAmountFields(original), original);
  assert.equal(h.feeAmountFields({ action: 'CARD_SERVICE_FEE', amount: 0, grossAmount: '1.25', internalFeeAmount: '1.25', usdInternalFeeAmount: '1.25' }).amount, '1.25');
  assert.throws(() => h.checkedFeeCharges({ content: [charge] })); assert.throws(() => h.checkedFeeSettings({ ...settings, version: undefined }));
});

test('only canceled customer-recovery originals are labeled paid through recovery; reservations and failed attempts remain unpaid', async () => {
  const h = await helpers, recovered = { ...charge, status: 'CANCELED', errorCode: 'CUSTOMER_FEE_RECOVERY' };
  assert.equal(h.feePaidThroughRecovery(recovered), true); assert.equal(h.canReconcileFee(recovered), false);
  for (const patch of [{ status: 'QUEUED' }, { status: 'FAILED' }, { errorCode: 'CUSTOMER_PAYMENT_RECOVERY' }, { errorCode: null }]) assert.equal(h.feePaidThroughRecovery({ ...recovered, ...patch }), false);
  for (const key of ['recoveryPaymentId', 'recovery_payment_id']) assert.equal(h.feeRecoveryPaymentId({ [key]: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert.equal(h.feeRecoveryPaymentId({ recovery_payment_id: 123 }), null); assert.equal(h.feeRecoveryPaymentId(recovered), null);
  assert.equal(h.feeErrorKey('CARD_BALANCE_UNVERIFIED'), 'errorBalanceUnverified'); assert.equal(h.feeErrorKey('CUSTOMER_RECOVERY_REQUIRES_REVIEW'), 'errorCustomerRecoveryReview'); assert.equal(h.feeErrorKey('CUSTOMER_PAYMENT_RECOVERY'), 'errorCustomerRecoveryReserved');
});

test('recovery-paid charge details retain canceled native status and explain payment rather than waiver without a debit action', async t => {
  for (const locale of ['en', 'fr']) {
    const f = await panel(t, 'components/anchor-fees/Charges.js', { locale, exportName: 'ChargeDetails', props: { charge: { ...charge, status: 'CANCELED', errorCode: 'CUSTOMER_FEE_RECOVERY', recovery_payment_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }, rules: [rule], settings, onClose: noop, onRefresh: noop } });
    assert.match(f.view.text(), locale === 'en' ? /Paid through recovery/ : /Payé par recouvrement/); assert.match(f.view.text(), locale === 'en' ? /not waived/ : /pas abandonnés/); assert.match(f.view.text(), /aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/); assert.equal(f.view.nodes().filter(node => node.type === 'form').length, 0);
    assert.equal(f.view.nodes().find(node => node.type?.name === 'FeeStatus').props.status, 'CANCELED'); assert.ok(f.view.nodes().some(node => node.type === 'a' && node.props.href === '/dashboard/cards/fee-recoveries'));
  }
});

test('pending recovery reservations remain distinct from paid cancellation in charge details and history', async t => {
  const queued = { ...charge, status: 'QUEUED', errorCode: 'CUSTOMER_PAYMENT_RECOVERY' };
  const details = await panel(t, 'components/anchor-fees/Charges.js', { exportName: 'ChargeDetails', props: { charge: queued, rules: [rule], settings, onClose: noop, onRefresh: noop } }); assert.match(details.view.text(), /reserved for customer payment recovery/); assert.match(details.view.text(), /Payment is not yet confirmed/); assert.doesNotMatch(details.view.text(), /Paid through recovery/);
  const rows = [queued, { ...charge, reference: 'RECOVERED', status: 'CANCELED', errorCode: 'CUSTOMER_FEE_RECOVERY' }, { ...charge, reference: 'CANCELED', status: 'CANCELED', errorCode: null }];
  const history = await panel(t, 'components/anchor-fees/Charges.js', { props: { rules: [rule], settings }, api: { anchorCharges: { list: async () => rows } } }); assert.equal((history.view.text().match(/Paid through recovery/g) || []).length, 1); assert.equal(rows[1].amountMinor, '125'); assert.equal(rows[1].status, 'CANCELED');
});

test('Anchor API preserves decimal JSON lexemes and uses no-store authenticated settings/rule/inquiry contracts', async t => {
  const savedFetch = global.fetch; t.after(() => { global.fetch = savedFetch; });
  const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token'); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, ...init }); if (url.endsWith('/reconcile')) return new Response(null, { status: 202 }); return new Response('[{"fixedAmount":99999999999999.99,"minimumAmount":0.00,"maximumAmount":null,"percentage":1E-8,"amountMinor":9999999999999999,"description":"\\\"amountMinor\\\": 125"}]', { headers: { 'content-type': 'application/json' } }); };
  const result = await api.anchorCharges.rules(); assert.equal(result[0].fixedAmount, '99999999999999.99'); assert.equal(result[0].amountMinor, '9999999999999999'); assert.equal(result[0].percentage, '1E-8'); assert.equal(result[0].description, '"amountMinor": 125');
  await api.anchorCharges.saveSettings({ ...settings, revenueAccountId: null }); await api.anchorCharges.createRule({ code: 'NEW' }); await api.anchorCharges.updateRule(rule.id, rule); await api.anchorCharges.list({ limit: 50, offset: 0 }); await api.anchorCharges.reconcile('fee/ref', 'existing-charge');
  assert.equal(calls[1].method, 'PUT'); assert.equal(JSON.parse(calls[1].body).version, 4); assert.equal(calls[2].method, 'POST'); assert.equal(calls[3].method, 'PUT'); assert.match(calls[4].url, /\/anchor\/charges\?limit=50&offset=0$/); assert.equal(new URL(calls[4].url, 'https://test').searchParams.has('status'), false);
  assert.match(calls[5].url, /fee%2Fref\/reconcile$/); assert.deepEqual(JSON.parse(calls[5].body), { chargeId: 'existing-charge' });
  assert.ok(calls.every(call => call.cache === 'no-store' && call.headers.Authorization === 'Bearer synthetic-admin-token'));
  global.fetch = async () => new Response(null, { status: 202, headers: { 'content-type': 'application/json' } }); assert.equal(await api.anchorCharges.reconcile('fee', 'id'), null);
  global.fetch = async () => new Response(null, { status: 200 }); await assert.rejects(api.anchorCharges.reconcile('fee', 'id'), error => error.code === 'checkUnknown');
  global.fetch = async () => Response.json({ message: 'Not eligible' }, { status: 409 }); await assert.rejects(api.anchorCharges.reconcile('fee', 'id'), error => error.status === 409);
});

async function panel(t, file, options = {}) {
  const h = await helpers, dictionaries = (await copy).anchorFeeCopy;
  const navigation = await load('lib/anchor-fee-navigation.js');
  const report = await load('lib/card-fee-reporting.js');
  const common = await compileComponent(path.join(root, 'components/anchor-fees/Common.js'));
  const view = await mountComponent(path.join(root, file), { props: options.props || {}, exportName: options.exportName || 'default', modules: hooks => {
    const modules = { '@/lib/card-fee-reporting': report, '@/lib/api': { api: options.api || {} }, '@/lib/anchor-fee-collection': h, '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: options.profile || profile, initialized: true }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en', t: (key, vars) => { let value = dictionaries[options.locale || 'en'][key.replace('anchorFees.', '')] || key; return value.replace(/\{\{(\w+)\}\}/g, (_, key) => vars?.[key]); } }) }, '@/components/RegulatorPresentation': { PresentationLink: 'a' }, '@/components/ContentModal': { ContentModal: 'modal' }, './anchor-fees.module.css': css, './Settings': { __esModule: true, default: 'settings' }, './Rules': { __esModule: true, default: 'rules' }, './Charges': { __esModule: true, default: 'charges' }, './PaymentTools': { __esModule: true, default: 'payments' }, './ManualCharge': { __esModule: true, default: 'manual-charge' } };
    return { ...modules, '@/lib/anchor-fee-navigation': navigation, './MaintenanceBatches': { __esModule: true, default: 'maintenance-batches' }, './ProductPurchasePrices': { FeePricePreview: 'fee-price-preview' }, './Common': common(hooks, modules) };
  } }); t.after(() => view.unmount()); await view.flush();
  const field = name => view.nodes().find(node => node.props.name === name).props;
  const change = async (name, value) => { const input = field(name); input.onChange({ target: { value, checked: value, type: input.type } }); await view.flush(); };
  const submit = async index => { view.nodes().filter(node => node.type === 'form')[index || 0].props.onSubmit({ preventDefault() {} }); await view.flush(); };
  return { view, field, change, submit };
}

async function configuration(t, options = {}) {
  const state = { gets: 0, puts: [], received: [] };
  const f = await panel(t, 'components/anchor-fees/Settings.js', { props: { rules: [rule], onSettings: value => state.received.push(value) }, api: { anchorCharges: { settings: async () => { state.gets++; return options.read ? options.read(state.gets) : settings; }, saveSettings: async body => { state.puts.push(body); return options.write ? options.write(body) : { ...body, version: body.version + 1, enabledAt: null }; } } } });
  return { ...f, state };
}

test('fresh settings cannot activate without an account; saving an account stays off and sends the current version', async t => {
  const f = await configuration(t); assert.equal(f.state.puts.length, 0); assert.match(f.view.text(), /Waiting for Anchor/);
  const checkbox = f.view.nodes().find(node => node.type === 'input' && node.props.type === 'checkbox').props; assert.equal(checkbox.disabled, true);
  await f.change('revenueAccountId', '  assigned-account  '); await f.submit(); assert.deepEqual(f.state.puts, [{ enabled: false, revenueAccountId: 'assigned-account', version: 4 }]);
  await f.change('revenueAccountId', ' '); await f.submit(); assert.equal(f.state.puts[1].revenueAccountId, null); assert.equal(f.state.puts[1].version, 5); assert.ok(!('enabledAt' in f.state.puts[0]));
});

test('stale settings reload the server version without replaying or silently overwriting the edit', async t => {
  const f = await configuration(t, { read: n => n === 1 ? settings : { ...settings, version: 9, revenueAccountId: 'another-admin' }, write: () => { throw failure(409); } });
  await f.change('revenueAccountId', 'draft'); await f.submit(); assert.equal(f.state.puts.length, 1); assert.equal(f.state.gets, 2); assert.equal(f.field('revenueAccountId').value, 'another-admin'); assert.match(f.view.text(), /Another edit/);
  await f.change('revenueAccountId', 'reviewed'); await f.submit(); assert.equal(f.state.puts[1].version, 9);
});

test('lost settings response recovers by GET, and failed recovery blocks another write', async t => {
  const f = await configuration(t, { read: n => { if (n > 1) throw failure(503); return settings; }, write: () => { throw new Error('Lost response'); } });
  await f.change('revenueAccountId', 'draft'); await f.submit(); await f.submit(); assert.equal(f.state.puts.length, 1); assert.match(f.view.text(), /outcome is unknown/);
});

test('settings writes are locked and definite validation failures keep the saved state and draft', async t => {
  let release; const f = await configuration(t, { write: () => new Promise((_resolve, reject) => { release = reject; }) });
  await f.change('revenueAccountId', 'draft'); await f.submit(); await f.submit(); assert.equal(f.state.puts.length, 1); release(failure(400, 'Invalid account')); await f.view.flush(); assert.match(f.view.text(), /Invalid account/); assert.equal(f.field('revenueAccountId').value, 'draft'); assert.equal(f.state.gets, 1);
});

test('rule updates retain immutable identity and convert ordinary percentages to API fractions', async t => {
  const writes = [], saved = [], purchase = { ...rule, code: 'PURCHASE', trigger: 'PAYMENT_SETTLED', alreadyCollectedField: 'purchase_fee', cardProductProviderId: 8 };
  const f = await panel(t, 'components/anchor-fees/Rules.js', { exportName: 'FeeRuleEditor', props: { rule: purchase, mappings: [mapping], onSaved: value => saved.push(value), onRecover: noop, onClose: noop }, api: { anchorCharges: { updateRule: async (id, body) => { writes.push({ id, body }); return body; } } } });
  for (const field of ['code', 'trigger', 'cardProductProviderId']) assert.equal(f.field(field).disabled, true);
  await f.change('percentage', '1'); await f.change('maximumAmount', '2.50'); await f.submit(); assert.equal(writes[0].id, rule.id); assert.equal(writes[0].body.id, rule.id); assert.equal(writes[0].body.percentage, '0.01000000'); assert.equal(writes[0].body.maximumAmount, '2.50'); assert.equal(writes[0].body.enabled, false); assert.ok(!('enabledAt' in writes[0].body)); assert.equal(saved.length, 1);
});

test('a lost create response refetches rules and freezes the intent when recovery fails; it cannot create twice', async t => {
  let posts = 0, reads = 0;
  const f = await panel(t, 'components/anchor-fees/Rules.js', { exportName: 'FeeRuleEditor', props: { rule: null, mappings: [mapping], onSaved: noop, onClose: noop, onRecover: async () => { reads++; throw failure(503); } }, api: { anchorCharges: { createRule: async () => { posts++; throw new Error('Lost response'); } } } });
  await f.change('code', 'NEW_FEE'); await f.change('description', 'Reviewed fee'); await f.submit(); await f.submit(); assert.equal(posts, 1); assert.equal(reads, 1); assert.match(f.view.text(), /outcome is unknown/);
});

test('rule list shows paused enabled rules and disabled product overrides without enabling anything on load', async t => {
  let writes = 0;
  const f = await panel(t, 'components/anchor-fees/Rules.js', { props: { settings, onRules: noop, onChargesChanged: noop }, api: { anchorCharges: { rules: async () => [ { ...rule, enabled: true }, { ...rule, id: 'product-rule', cardProductProviderId: 8 } ], createRule: async () => { writes++; } }, cardProductCardProviders: { options: async () => [mapping, { ...mapping, id: 10, cardProviderName: 'BRIDGECARD' }] } } });
  assert.equal(writes, 0); assert.ok(f.view.nodes().filter(node => node.type?.name === 'Field').length === 0);
  const badges = f.view.nodes().filter(node => node.props.className === 'badge').map(node => node.props.children); assert.ok(badges.includes('Enabled · collection off') && badges.includes('Disabled')); assert.match(f.view.text(), /Product override/);
});

test('charge pages use offset pagination without totals, preserve saved descriptions and format minor units', async t => {
  const queries = [], rows = Array.from({ length: 50 }, (_, index) => ({ ...charge, reference: `FEE-${index}` }));
  const f = await panel(t, 'components/anchor-fees/Charges.js', { props: { rules: [rule], settings }, api: { anchorCharges: { list: async query => { queries.push(query); return query.offset ? [] : rows; } } } });
  assert.deepEqual(queries[0], { limit: 50, offset: 0 }); assert.match(f.view.text(), /1.25 USD/); assert.match(f.view.text(), /Original description/); assert.match(f.view.text(), /no overall count or total/);
  await f.view.click('Next'); assert.equal(queries[1].offset, 50); assert.equal(f.view.button('Next').disabled, true);
  await f.change('status', 'PENDING'); assert.deepEqual(queries[2], { status: 'PENDING', limit: 50, offset: 0 });
  const details = f.view.nodes().find(node => node.type === 'details'); assert.equal(details.props.open, undefined);
});

test('reconciliation queues a GET-only check, shows the saved destination and refreshes once without automatic resubmission', async t => {
  const calls = [], refreshes = [];
  const f = await panel(t, 'components/anchor-fees/Charges.js', { exportName: 'ChargeDetails', props: { charge, rules: [rule], settings: { ...settings, revenueAccountId: 'new-account' }, onClose: noop, onRefresh: async () => refreshes.push(true) }, api: { anchorCharges: { reconcile: async (...args) => { calls.push(args); return ''; } } } });
  assert.equal(f.field('chargeId').value, 'anchor-charge'); assert.match(f.view.text(), /saved-account/); const notices = f.view.nodes().filter(node => node.type?.name === 'Notice'); assert.ok(notices.some(node => String(node.props.children).includes('different revenue destination')));
  await f.submit(); await f.submit(); assert.deepEqual(calls, [['FEE-001', 'anchor-charge']]); assert.equal(refreshes.length, 1); assert.equal(f.view.button('Check existing charge').disabled, true);
  assert.ok(f.view.nodes().filter(node => node.type?.name === 'Notice').some(node => walk(node.props.children).some(child => child.props.children === 'Status check queued') || String(node.props.children).includes('Status check queued')) || f.view.text().includes('Status check queued'));
});

test('terminal, queued and canceled fees have no inquiry form; ineligible checks show the backend 409 and refresh', async t => {
  for (const status of ['QUEUED', 'COMPLETED', 'FAILED', 'CANCELED']) {
    const f = await panel(t, 'components/anchor-fees/Charges.js', { exportName: 'ChargeDetails', props: { charge: { ...charge, status, errorCode: status === 'FAILED' ? 'PROVIDER_ERROR' : null }, rules: [rule], settings, onClose: noop, onRefresh: noop } }); assert.ok(!f.view.nodes().some(node => node.type === 'form'));if (status === 'FAILED') assert.match(f.view.text(), /Diagnostic: PROVIDER_ERROR/);
  }
  let refreshes = 0; const f = await panel(t, 'components/anchor-fees/Charges.js', { exportName: 'ChargeDetails', props: { charge, rules: [rule], settings, onClose: noop, onRefresh: async () => refreshes++ }, api: { anchorCharges: { reconcile: async () => { throw failure(409, 'This charge ID is not eligible'); } } } });
  await f.submit(); assert.equal(refreshes, 1); assert.match(f.view.text(), /This charge ID is not eligible/);
});

test('a restricted partner or assistant never mounts the Anchor workspace', async t => {
  for (const restricted of [{ ...profile, role: 'ASSISTANT' }, { ...profile, reportAccess: { restricted: true } }]) {
    const f = await panel(t, 'components/anchor-fees/CollectionPage.js', { profile: restricted }); assert.match(f.view.text(), /available to ADMIN/); assert.ok(!f.view.nodes().some(node => node.type?.name === 'CollectionWorkspace'));
  }
});

test('French settings and charge controls use translated copy without inventing activation or financial results', async t => {
  const f = await panel(t, 'components/anchor-fees/Settings.js', { locale: 'fr', props: { rules: [rule], onSettings: noop }, api: { anchorCharges: { settings: async () => settings } } });
  assert.match(f.view.text(), /En attente du compte de revenus USD/); assert.match(f.view.text(), /Prélever les frais des cartes Anchor/);
  const g = await panel(t, 'components/anchor-fees/Charges.js', { locale: 'fr', exportName: 'ChargeDetails', props: { charge, rules: [rule], settings, onClose: noop, onRefresh: noop } });
  assert.equal(g.view.button('Vérifier un prélèvement existant').disabled, false); assert.match(g.view.text(), /1,25 USD/);
});

test('Anchor timeline enriches supplied fee links and keeps reconstructed capture labels and webhook IDs', async t => {
  const f = await panel(t, 'components/anchor-fees/TimelineEvent.js', { props: { event: { providerName: 'ANCHOR', operation: 'CARD_FEE_LINKED', payload: { amountMinor: 125, currency: 'USD', feeReference: 'FEE-001', feeTransactionId: 41 } } } });
  assert.match(f.view.text(), /1.25 USD/); assert.equal(f.view.nodes().find(node => node.type?.name === 'TransactionLink').props.id, 41);
  const g = await panel(t, 'components/anchor-fees/TimelineEvent.js', { props: { event: { providerName: 'ANCHOR', operation: 'GET_CHARGE_DISCOVERY', payload: { captureSource: 'APPLICATION_OBJECT' } } } }); assert.match(g.view.text(), /APPLICATION_OBJECT/);
  const j = await panel(t, 'components/anchor-fees/TimelineEvent.js', { props: { event: { providerName: 'ANCHOR', operation: 'CHARGE_WEBHOOK', payload: { webhookEventId: 'evt-123' } } } }); assert.match(j.view.text(), /evt-123/);
});

test('product pricing preserves the selected source and dormant prices, rejects unsupported triggers and never writes a provider snapshot', async () => {
  const h = await helpers;
  const product = { ...rule, trigger: 'PAYMENT_SETTLED', code: 'CARD_PURCHASE', pricingSource: 'CARD_PRODUCT_ONLINE', alreadyCollectedField: 'interchange_revenue', fixedAmount: '4.00', providerPrice: { percentage: '0.01', minimumAmount: '1.00' } };
  const body = h.feeRuleRequest({ ...h.feeRuleDraft(product), fixedAmount: 'invalid' }, product, []);
  assert.equal(body.pricingSource, 'CARD_PRODUCT_ONLINE');assert.equal(body.fixedAmount, '4.00');assert.equal(body.enabled, false);assert.equal(Object.hasOwn(body, 'providerPrice'), false);
  assert.equal(h.feeRuleDraft(rule).pricingSource, 'RULE');
  for (const trigger of ['MONTHLY', 'PAYMENT_DECLINED']) assert.throws(() => h.feeRuleRequest({ ...h.emptyFeeRule(), code: 'NEW', trigger, pricingSource: 'CARD_PRODUCT_ONLINE', description: 'Fee' }, null, []));
  assert.throws(() => h.checkedFeeRules([{ ...product, pricingSource: 'UNKNOWN' }]));
});

test('switching a new purchase rule to product pricing disables the rule formula and changing its trigger restores rule pricing', async t => {
  const f = await panel(t, 'components/anchor-fees/Rules.js', { exportName: 'FeeRuleEditor', props: { rule: null, mappings: [], onSaved: noop, onRecover: noop, onClose: noop } });
  await f.change('trigger', 'PAYMENT_SETTLED');await f.change('pricingSource', 'CARD_PRODUCT_ONLINE');
  assert.ok(f.view.nodes().some(node => node.type === 'fieldset' && node.props.disabled === true && node.props.hidden === true));assert.match(f.view.text(), /customer pays the provider cost plus Fondeka/);
  await f.change('trigger', 'PAYMENT_DECLINED');assert.equal(f.field('pricingSource').value, 'RULE');
});

test('fee totals, provider recovery and Fondeka revenue reconcile exactly without confusing gross card debit with revenue', async () => {
  const h = await helpers, split = { ...charge, amountMinor: '400', providerCostMinor: '200', fondekaRevenueMinor: '200' };
  assert.deepEqual(h.feeChargeSplit(split), { provider: '200', revenue: '200' });
  assert.deepEqual(h.feeChargeSplit(charge), { provider: null, revenue: null });
  assert.deepEqual(h.feeChargeSplit({ ...split, fondekaRevenueMinor: undefined }), { provider: '200', revenue: '200' });
  assert.throws(() => h.checkedFeeCharges([{ ...split, fondekaRevenueMinor: '199' }]));assert.throws(() => h.checkedFeeCharges([{ ...split, providerCostMinor: '401' }]));
  assert.equal(h.feeAmountFields({ action: 'CARD_SERVICE_FEE', grossAmount: '4.00', internalFeeAmount: '2.00', usdGrossAmount: '4.00', usdInternalFeeAmount: '2.00' }).amount, '4.00');
  assert.deepEqual(h.feePrimaryTransaction({ ...charge, ruleId: null, manualRequest: { requestId: 'intent' } }, []), { id: 41, kind: 'feeEntry' });
});

test('manual fee validation requires an explicit cost, preserves cents and rejects an invalid cost or customer-visible reason', async () => {
  const h = await helpers, draft = { cardId: '7', amount: '2.00', providerCostAmount: '1.00', reason: ' Missed purchase fee ', originTransactionId: '99' };
  assert.deepEqual(h.manualFeeBody(draft), { cardId: 7, request: { amount: '2.00', providerCostAmount: '1.00', reason: 'Missed purchase fee', originTransactionId: 99 } });
  assert.equal(h.manualFeeRevenue(draft), '1.00');
  for (const patch of [{ amount: '0' }, { amount: '1000000000000' }, { amount: '1.001' }, { providerCostAmount: '' }, { providerCostAmount: '3' }, { providerCostAmount: '-1' }, { reason: 'a\nb' }, { reason: 'x'.repeat(201) }, { cardId: true }, { originTransactionId: 'TX123' }]) assert.throws(() => h.manualFeeBody({ ...draft, ...patch }));
});

async function manualPanel(t, options = {}) {
  const previous = { sessionStorage: global.sessionStorage, window: global.window }, storage = new Map(), writes = [], reads = [], changes = [];
  global.sessionStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => { if (options.storageFailure) throw new Error('Storage unavailable');storage.set(key, value); }, removeItem: key => storage.delete(key) };
  global.window = { location: { search: '?cardId=7' } };
  const h = await helpers;
  const saved = (cardId, body) => ({ ...charge, status: 'QUEUED', cardId, ruleId: null, description: body.reason, originTransactionId: body.originTransactionId, amountMinor: String(BigInt(body.amount.replace('.', ''))), providerCostMinor: String(BigInt(body.providerCostAmount.replace('.', ''))), fondekaRevenueMinor: String(BigInt(body.amount.replace('.', '')) - BigInt(body.providerCostAmount.replace('.', ''))), manualRequest: { requestId: body.requestId, adminId: 1, accountId: 42, cardReference: 'local-card' } });
  let f;
  const mount = async (enabled = true) => {
    f?.view.unmount();
    f = await panel(t, 'components/anchor-fees/ManualCharge.js', { exportName: 'ManualChargeEditor', locale: options.locale, props: { actor: '1', settings: { ...settings, enabled, revenueAccountId: 'assigned-revenue' }, onChargesChanged: () => changes.push(true) }, api: { anchorCharges: {
      createManual: async (id, body) => { assert.ok(storage.has(h.manualFeeRecoveryKey('1')));writes.push({ id, body: structuredClone(body) });return options.write ? options.write(id, body, saved) : saved(id, body); },
      get: async reference => { reads.push(reference);return { ...saved(writes[0].id, writes[0].body), status: 'COMPLETED' }; }
    } } });
    return f;
  };
  t.after(() => { f?.view.unmount();global.sessionStorage = previous.sessionStorage;global.window = previous.window; });
  await mount();
  const review = async () => { await f.change('manualAmount', '2.00');await f.change('manualProviderCostAmount', '1.00');await f.change('manualReason', 'Missed purchase fee');await f.submit();await f.change('manualConfirmed', true); };
  return { current: () => f, mount, review, writes, reads, changes, storage, saved };
}

test('a one-off fee needs review, queues once, displays the split and refreshes by GET without another charge request', async t => {
  const f = await manualPanel(t);assert.equal(f.current().field('manualCardId').value, '7');assert.deepEqual(f.writes, []);
  await f.review();assert.equal(f.current().view.button('Queue card fee').disabled, false);await f.current().view.click('Queue card fee');
  assert.equal(f.writes.length, 1);assert.equal(f.writes[0].body.amount, '2.00');assert.equal(f.writes[0].body.providerCostAmount, '1.00');
  assert.deepEqual(Object.keys(f.writes[0].body).sort(), ['amount', 'originTransactionId', 'providerCostAmount', 'reason', 'requestId']);
  assert.equal(f.storage.size, 0);assert.match(f.current().view.text(), /Collection completes only after provider confirmation/);assert.match(f.current().view.text(), /1.00 USD/);
  await f.current().view.click('Refresh');assert.equal(f.writes.length, 1);assert.deepEqual(f.reads, ['FEE-001']);
});

test('a lost manual fee response survives reload and replays the same card and request even while collection is paused', async t => {
  let lost = true;
  const f = await manualPanel(t, { write: (id, body, saved) => { if (lost) throw failure(503, 'Lost response');return saved(id, body); } });
  await f.review();await f.current().view.click('Queue card fee');assert.equal(f.storage.size, 1);
  const original = structuredClone(f.writes[0]);await f.mount(false);await f.current().change('manualAmount', '999');
  lost = false;await f.current().view.click('Retry saved request');assert.deepEqual(f.writes[1], original);assert.equal(f.storage.size, 0);assert.equal(f.writes.length, 2);
});

test('missing browser recovery storage or a cost conflict cannot produce a replacement charging intent', async t => {
  const unavailable = await manualPanel(t, { storageFailure: true });await unavailable.review();await unavailable.current().view.click('Queue card fee');assert.equal(unavailable.writes.length, 0);
  const f = await manualPanel(t, { write: () => { throw failure(409, 'Provider costs need reconciliation'); } });await f.review();await f.current().view.click('Queue card fee');
  assert.match(f.current().view.text(), /Provider costs need reconciliation/);assert.equal(f.storage.size, 1);assert.ok(!f.current().view.nodes().some(node => node.type === 'button' && node.props.children === 'Prepare another fee'));
});

test('manual charge API requires 202, preserves cost precision and reads the saved charge through its reference', async t => {
  const previous = global.fetch;t.after(() => { global.fetch = previous; });const calls = [], { api } = await load('lib/api.js');
  global.fetch = async (url, init) => { calls.push({ url, init });return new Response('{"amountMinor":99999999999999,"providerCostMinor":99999999999998,"fondekaRevenueMinor":1}', { status: init.method === 'POST' ? 202 : 200 }); };
  const body = { requestId: '7739101b-7dcd-4ac4-86df-0d67a7366b42', amount: '2.00', providerCostAmount: '1.00', reason: 'Approved fee', originTransactionId: null };
  const result = await api.anchorCharges.createManual(7, body);assert.equal(result.providerCostMinor, '99999999999998');assert.equal(result.fondekaRevenueMinor, '1');assert.deepEqual(JSON.parse(calls[0].init.body), body);assert.match(calls[0].url, /\/cards\/7\/charges$/);
  await api.anchorCharges.get('fee/ref');assert.match(calls[1].url, /\/anchor\/charges\/fee%2Fref$/);assert.ok(calls.every(call => call.init.cache === 'no-store'));
  global.fetch = async () => Response.json({}, { status: 200 });await assert.rejects(api.anchorCharges.createManual(7, body), error => error.code === 'manualUnconfirmed');
});

test('one-off charge submission locks rapid clicks and a late accepted response leaves the original request recoverable', async t => {
  let release;
  const f = await manualPanel(t, { write: (id, body, saved) => new Promise(resolve => { release = () => resolve(saved(id, body)); }) });await f.review();
  const submit = f.current().view.button('Queue card fee').onClick;submit();submit();await f.current().view.flush();assert.equal(f.writes.length, 1);
  f.current().view.unmount();release();await f.current().view.flush();assert.equal(f.storage.size, 1);
});

test('a mismatched accepted response keeps the exact intent instead of showing the wrong card fee as accepted', async t => {
  const f = await manualPanel(t, { write: (id, body, saved) => ({ ...saved(id, body), cardId: id + 1 }) });await f.review();await f.current().view.click('Queue card fee');
  assert.equal(f.storage.size, 1);assert.equal(f.writes.length, 1);assert.ok(f.current().view.nodes().some(node => node.type === 'button' && node.props.children === 'Retry saved request'));
});

test('recovery rejects another admin or changed payload and one-off controls remain restricted to full admins', async t => {
  const h = await helpers, intent = { actor: '1', cardId: 7, request: { requestId: '7739101b-7dcd-4ac4-86df-0d67a7366b42', amount: '2.00', providerCostAmount: '0.00', reason: 'Reviewed fee', originTransactionId: null } };
  assert.deepEqual(h.readManualFeeIntent(JSON.stringify(intent), '1'), intent);
  assert.throws(() => h.readManualFeeIntent(JSON.stringify(intent), '2'));assert.throws(() => h.readManualFeeIntent(JSON.stringify({ ...intent, request: { ...intent.request, sourceId: 'injected-source' } }), '1'));
  for (const profile of [{ id: 2, role: 'ASSISTANT', reportAccess: { restricted: false } }, { id: 2, role: 'ADMIN', reportAccess: { restricted: true } }]) {
    const f = await panel(t, 'components/anchor-fees/ManualCharge.js', { profile });assert.equal(f.view.nodes().length, 0);
    const link = await panel(t, 'components/anchor-fees/ManualCharge.js', { exportName: 'ManualFeeLink', profile, props: { cardId: 7 } });assert.equal(link.view.nodes().length, 0);
  }
});

test('the card product API retains exact component prices and does not convert human percentages to fractions again', async t => {
  const previous = global.fetch;t.after(() => { global.fetch = previous; });const { api } = await load('lib/api.js');
  global.fetch = async () => new Response('{"id":8,"interchangeFeePercentage":1.000001,"minInterchangeFeeAmount":99999999999999.99,"providerTransactionFeePercentage":1,"minProviderTransactionFeeAmount":1.00,"maxProviderTransactionFeeAmount":null}', { headers: { 'content-type': 'application/json' } });
  const result = await api.cardProductCardProviders.get(8);assert.equal(result.interchangeFeePercentage, '1.000001');assert.equal(result.minInterchangeFeeAmount, '99999999999999.99');assert.equal(result.providerTransactionFeePercentage, '1');assert.equal(result.minProviderTransactionFeeAmount, '1.00');
});

test('French one-off fees and charge timelines label the provider cost separately from Fondeka revenue', async t => {
  const f = await manualPanel(t, { locale: 'fr' });assert.equal(f.current().field('manualProviderCostAmount').value, '');
  await f.current().change('manualAmount', '2.00');await f.current().change('manualProviderCostAmount', '1.00');await f.current().change('manualReason', 'Frais approuvés');await f.current().submit();
  assert.equal(f.current().view.button('Mettre les frais en file').disabled, true);assert.match(f.current().view.text(), /Coût fournisseur/);assert.match(f.current().view.text(), /Revenu Fondeka/);
  const event = await panel(t, 'components/anchor-fees/TimelineEvent.js', { props: { event: { providerName: 'ANCHOR', operation: 'CARD_FEE_LINKED', payload: { amountMinor: '200', providerCostMinor: '100', fondekaRevenueMinor: '100', currency: 'USD', feeTransactionId: 41 } } } });
  assert.match(event.view.text(), /Provider-cost allocation: 1.00 USD/);assert.match(event.view.text(), /Fondeka-fee allocation: 1.00 USD/);
});

test('monthly product pricing preserves inactive prices and requires its matching trigger', async () => {
  const h = await helpers, monthly = { ...rule, pricingSource: 'CARD_PRODUCT_MONTHLY', fixedAmount: '3.50' };
  assert.equal(h.checkedFeeRules([monthly])[0], monthly);
  const request = h.feeRuleRequest({ ...h.feeRuleDraft(monthly), fixedAmount: 'bad' }, monthly, []);
  assert.equal(request.pricingSource, 'CARD_PRODUCT_MONTHLY');assert.equal(request.fixedAmount, '3.50');assert.equal(request.enabled, false);
  assert.ok(!Object.hasOwn(request, 'providerPrice'));
  for (const trigger of ['PAYMENT_SETTLED', 'PAYMENT_DECLINED']) {
    assert.throws(() => h.checkedFeeRules([{ ...monthly, trigger }]), error => error.code === 'invalidResponse');
    assert.throws(() => h.feeRuleRequest({ ...h.feeRuleDraft(monthly), trigger }, null, []), error => error.code === 'invalidPricingSource');
  }
});

test('monthly prices distinguish unconfigured values from confirmed zero and sum cents exactly', async () => {
  const h = await helpers;
  for (const product of [{}, { monthlyMaintenanceCost: '1.00' }, { monthlyMaintenanceCost: null, monthlyMaintenanceFeeAmount: '0' }, { monthlyMaintenanceCost: '1.00', monthlyMaintenanceFeeAmount: '' }]) assert.throws(() => h.feeMonthlyPrice(product), error => error.code === 'monthlyUnconfigured');
  assert.deepEqual(h.feeMonthlyPrice({ monthlyMaintenanceCost: '1.00', monthlyMaintenanceFeeAmount: '1.00' }), { provider: '1.00', revenue: '1.00', total: '2.00' });
  assert.deepEqual(h.feeMonthlyPrice({ monthlyMaintenanceCost: '0', monthlyMaintenanceFeeAmount: '0.00' }), { provider: '0.00', revenue: '0.00', total: '0.00' });
  assert.equal(h.feeMonthlyPrice({ monthlyMaintenanceCost: '999999999999.99', monthlyMaintenanceFeeAmount: '0.01' }).total, '1000000000000.00');
  const large = h.feeMonthlyPrice({ monthlyMaintenanceCost: '99999999999999.99', monthlyMaintenanceFeeAmount: '0.01' });assert.equal(h.formatFeeAmount(large.total), '100,000,000,000,000.00 USD');
  for (const amount of ['-1.00', '1.001', 'NaN']) assert.throws(() => h.feeMonthlyPrice({ monthlyMaintenanceCost: '1.00', monthlyMaintenanceFeeAmount: amount }));
});

test('monthly rule activation checks every applicable product and respects same-code product overrides', async () => {
  const h = await helpers, monthly = { ...h.feeRuleDraft(rule), pricingSource: 'CARD_PRODUCT_MONTHLY', enabled: true };
  const configured = { ...mapping, monthlyMaintenanceCost: '1.00', monthlyMaintenanceFeeAmount: '1.00' };
  assert.throws(() => h.feeRuleRequest(monthly, rule, [mapping]), error => error.code === 'monthlyUnconfigured');
  assert.throws(() => h.feeRuleRequest(monthly, rule, [configured, { ...mapping, id: 9 }]), error => error.code === 'monthlyUnconfigured');
  assert.equal(h.feeRuleRequest(monthly, rule, [configured]).enabled, true);
  const excluded = { ...rule, id: 'override', cardProductProviderId: 9, enabled: false };
  assert.equal(h.feeRuleRequest(monthly, rule, [configured, { ...mapping, id: 9 }], [rule, excluded]).enabled, true);
  assert.equal(h.feeRuleRequest({ ...monthly, enabled: false }, rule, [mapping]).enabled, false);
});

test('purchase previews apply each product component minimum, cap and half-up rounding independently', async () => {
  const h = await helpers, prices = { interchangeFeePercentage: '1', minInterchangeFeeAmount: '1.00', maxInterchangeFeeAmount: null, providerTransactionFeePercentage: '1', minProviderTransactionFeeAmount: '1.00', maxProviderTransactionFeeAmount: null };
  assert.deepEqual(h.feePurchasePrice(prices, '50.00'), { total: '2.00', provider: '1.00', revenue: '1.00' });
  assert.deepEqual(h.feePurchasePrice(prices, '200.00'), { total: '4.00', provider: '2.00', revenue: '2.00' });
  assert.deepEqual(h.feePurchasePrice({ ...prices, interchangeFeePercentage: '0.5', providerTransactionFeePercentage: '0.5', minInterchangeFeeAmount: '0', minProviderTransactionFeeAmount: '0' }, '1.00'), { total: '0.02', provider: '0.01', revenue: '0.01' });
  assert.deepEqual(h.feePurchasePrice({ ...prices, minInterchangeFeeAmount: '0', minProviderTransactionFeeAmount: '0', maxInterchangeFeeAmount: '0.07', maxProviderTransactionFeeAmount: '0.03' }, '200'), { total: '0.10', provider: '0.03', revenue: '0.07' });
  assert.throws(() => h.feePurchasePrice({ ...prices, interchangeFeePercentage: null }, '50'), error => error.code === 'purchaseUnconfigured');
  assert.throws(() => h.feePurchasePrice(prices, '0'), error => error.code === 'invalidPreviewAmount');
  assert.throws(() => h.feePurchasePrice({ ...prices, maxInterchangeFeeAmount: '0.01' }, '50'), error => error.code === 'invalidCap');
});

test('monthly rule editor identifies the product price and blocks activation until pricing is configured', async t => {
  const writes = [], f = await panel(t, 'components/anchor-fees/Rules.js', { exportName: 'FeeRuleEditor', props: { rule, mappings: [mapping], onSaved: noop, onRecover: noop, onClose: noop }, api: { anchorCharges: { updateRule: async (id, body) => { writes.push(body);return body; } } } });
  await f.change('pricingSource', 'CARD_PRODUCT_MONTHLY');assert.match(f.view.text(), /configured monthly provider cost plus Fondeka fee/);
  assert.ok(f.view.nodes().some(node => node.type === 'fieldset' && node.props.disabled));
  await f.change('enabled', true);await f.submit();assert.equal(writes.length, 0);assert.match(f.view.text(), /Configure both the monthly/);
  await f.change('enabled', false);await f.submit();assert.equal(writes[0].pricingSource, 'CARD_PRODUCT_MONTHLY');assert.equal(writes[0].enabled, false);
});

test('global product price examples require an explicit product selection and never change rule scope', async t => {
  const products = [{ ...mapping, monthlyMaintenanceCost: '1', monthlyMaintenanceFeeAmount: '1' }, { ...mapping, id: 9, monthlyMaintenanceCost: '2', monthlyMaintenanceFeeAmount: '3' }];
  const f = await panel(t, 'components/anchor-fees/Rules.js', { exportName: 'FeeRuleEditor', props: { rule: { ...rule, pricingSource: 'CARD_PRODUCT_MONTHLY' }, mappings: products, onSaved: noop, onRecover: noop, onClose: noop } });
  assert.equal(f.view.nodes().filter(node => node.type === 'fee-price-preview').length, 0);
  await f.change('previewProduct', '9');const preview = f.view.nodes().find(node => node.type === 'fee-price-preview');
  assert.equal(preview.props.product.id, 9);assert.equal(preview.props.source, 'CARD_PRODUCT_MONTHLY');assert.equal(f.field('cardProductProviderId').value, '');
});

test('monthly and purchase previews display total, cost and revenue in both languages without submitting charges', async t => {
  const product = { monthlyMaintenanceCost: '1.00', monthlyMaintenanceFeeAmount: '1.00', interchangeFeePercentage: '1', minInterchangeFeeAmount: '1', providerTransactionFeePercentage: '1', minProviderTransactionFeeAmount: '1' };
  const f = await panel(t, 'components/anchor-fees/ProductPurchasePrices.js', { exportName: 'FeePricePreview', props: { product, source: 'CARD_PRODUCT_MONTHLY' } });
  assert.match(f.view.text(), /Customer monthly fee/);assert.match(f.view.text(), /2.00 USD/);assert.match(f.view.text(), /last UTC calendar day/);assert.ok(!f.view.nodes().some(node => node.type === 'button'));
  const missing = await panel(t, 'components/anchor-fees/ProductPurchasePrices.js', { exportName: 'FeePricePreview', props: { product: { ...product, monthlyMaintenanceFeeAmount: null }, source: 'CARD_PRODUCT_MONTHLY' } });
  assert.match(missing.view.text(), /Configure both the monthly/);assert.doesNotMatch(missing.view.text(), /0.00 USD/);
  const g = await panel(t, 'components/anchor-fees/ProductPurchasePrices.js', { exportName: 'FeePricePreview', locale: 'fr', props: { product, source: 'CARD_PRODUCT_ONLINE' } });
  assert.match(g.view.text(), /2,00 USD/);await g.change('previewPurchaseAmount', '200');assert.match(g.view.text(), /4,00 USD/);
});

test('monthly template rows identify unconfigured product prices instead of showing dormant zero amounts', async t => {
  const f = await panel(t, 'components/anchor-fees/Rules.js', { props: { settings, onRules: noop, onChargesChanged: noop }, api: { anchorCharges: { rules: async () => [{ ...rule, pricingSource: 'CARD_PRODUCT_MONTHLY' }] }, cardProductCardProviders: { options: async () => [mapping] } } });
  assert.match(f.view.text(), /Card product monthly pricing/);assert.match(f.view.text(), /Configure both the monthly/);assert.doesNotMatch(f.view.text(), /0.00 USD/);
});

test('admin product reads and selectors preserve separate monthly costs and fees as exact decimal strings', async t => {
  const previous = global.fetch;t.after(() => { global.fetch = previous; });const { api } = await load('lib/api.js');const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init });return new Response(url.includes('?') ? '{"content":[{"id":8,"monthlyMaintenanceCost":99999999999999.99,"monthlyMaintenanceFeeAmount":1.00}],"page":{"totalPages":1}}' : '{"id":8,"monthlyMaintenanceCost":1.00,"monthlyMaintenanceFeeAmount":null}', { headers: { 'content-type': 'application/json' } }); };
  const product = await api.cardProductCardProviders.get(8);assert.equal(product.monthlyMaintenanceCost, '1.00');assert.equal(product.monthlyMaintenanceFeeAmount, null);
  const options = await api.cardProductCardProviders.options();assert.equal(options[0].monthlyMaintenanceCost, '99999999999999.99');assert.equal(options[0].monthlyMaintenanceFeeAmount, '1.00');assert.ok(calls.every(call => call.url.includes('/admin-api/card-product-card-providers') && call.init.cache === 'no-store'));
});

test('the fee workspace separates fee tasks from payment monitoring without unmounting drafts or recovery forms', async t => {
  const previous = global.window;global.window = { location: { search: '', hash: '' } };t.after(() => { global.window = previous; });
  const f = await panel(t, 'components/anchor-fees/CollectionPage.js', { exportName: 'CollectionWorkspace' });
  const tabs = () => f.view.nodes().filter(node => node.props.role === 'tab');assert.equal(tabs().length, 5);assert.equal(tabs()[0].props['aria-selected'], true);
  assert.equal(f.view.nodes().filter(node => node.props.role === 'tabpanel' && !node.props.hidden).length, 1);
  await f.view.click('Charge one card');assert.equal(tabs()[1].props['aria-selected'], true);assert.ok(f.view.nodes().some(node => node.type === 'maintenance-batches' && node.props.visible === false));
  await f.view.click('Card payments');assert.equal(tabs()[2].props['aria-selected'], true);assert.ok(f.view.nodes().some(node => node.type === 'payments' && node.props.visible === true));
  await f.view.click('Setup');assert.equal(tabs()[4].props['aria-selected'], true);assert.ok(f.view.nodes().some(node => node.type === 'manual-charge'));
  tabs()[4].props.onKeyDown({ key: 'Home', preventDefault() {} });await f.view.flush();assert.equal(tabs()[0].props['aria-selected'], true);
});

test('legacy deep links open the intended task and an explicit hash wins over old query prefill', async () => {
  const h = await load('lib/anchor-fee-navigation.js');
  assert.equal(h.feeTaskFromLocation('?cardId=7'), 'single');assert.equal(h.feeTaskFromLocation('?maintenanceBatchId=example'), 'monthly');
  for (const hash of ['#collection-settings', '#fee-rules']) assert.equal(h.feeTaskFromLocation('', hash), 'setup');
  assert.equal(h.feeTaskFromLocation('?cardId=7', '#fee-charges'), 'history');assert.equal(h.feeTaskFromLocation('', '#card-payments'), 'payments');assert.equal(h.feeTaskFromLocation('', '#manual-card-fee'), 'single');
});

test('saved request attention remains visible outside its task and settings errors never claim a saved off value', async t => {
  const previous = global.window;global.window = { location: { search: '', hash: '' } };t.after(() => { global.window = previous; });
  const f = await panel(t, 'components/anchor-fees/CollectionPage.js', { exportName: 'CollectionWorkspace' });
  f.view.nodes().find(node => node.type === 'manual-charge').props.onAttention(true);await f.view.flush();assert.match(f.view.text(), /saved card fee needs confirmation/);
  const settings = f.view.nodes().find(node => node.type === 'settings');settings.props.onStatus('error');await f.view.flush();assert.match(f.view.text(), /Unavailable/);assert.doesNotMatch(f.view.text(), /Collection off/);
});

test('Anchor compatibility products participate in selectors and monthly price validation', async () => {
  const h = await helpers, bridge = { ...mapping, cardProviderName: 'BRIDGECARD', monthlyMaintenanceCost: '1.00', monthlyMaintenanceFeeAmount: '1.00' };
  assert.equal(h.anchorUsdProduct(bridge), true);assert.equal(h.anchorUsdProduct({ ...bridge, providerCurrency: 'EUR' }), false);
  const request = h.feeRuleRequest({ ...h.feeRuleDraft(rule), pricingSource: 'CARD_PRODUCT_MONTHLY', enabled: true, cardProductProviderId: '8' }, null, [bridge]);assert.equal(request.cardProductProviderId, 8);
});


test('purchase fee timing is explicitly saved with the current version and zero-purchase reporting is explained', async t => {
  const f = await configuration(t, { read: () => ({ ...settings, purchaseFeeTiming: 'SETTLEMENT' }) });
  assert.equal(f.field('purchaseFeeTiming').value, 'SETTLEMENT');
  assert.ok(f.view.nodes().some(node => /Zero-value checks have no purchase fee/.test(node.props?.hint || '')));
  assert.ok(f.view.nodes().some(node => /separately from payment completion/.test(node.props?.hint || '')));
  await f.change('purchaseFeeTiming', 'AUTHORIZATION'); assert.equal(f.state.puts.length, 0); await f.submit();
  assert.deepEqual(f.state.puts, [{ enabled: false, revenueAccountId: null, version: 4, purchaseFeeTiming: 'AUTHORIZATION' }]);
  assert.equal(f.field('purchaseFeeTiming').value, 'AUTHORIZATION');
  assert.throws(() => h.checkedFeeSettings({ ...settings, purchaseFeeTiming: 'IMMEDIATE' }));
});

test('an older backend cannot silently accept an unsupported purchase fee timing', async t => {
  const f = await configuration(t, { read: () => ({ ...settings, purchaseFeeTiming: 'SETTLEMENT' }), write: () => ({ ...settings, version: 5 }) });
  await f.change('purchaseFeeTiming', 'AUTHORIZATION'); await f.submit();
  assert.equal(f.state.puts.length, 1); assert.equal(f.state.gets, 2);
  assert.equal(f.field('purchaseFeeTiming').value, 'SETTLEMENT');
});

test('purchase fee timing controls are localized in French', async t => {
  const f = await panel(t, 'components/anchor-fees/Settings.js', { locale: 'fr', props: { rules: [rule], onSettings: noop }, api: { anchorCharges: { settings: async () => ({ ...settings, purchaseFeeTiming: 'SETTLEMENT' }) } } });
  assert.match(f.view.text(), /Après autorisation/); assert.match(f.view.text(), /Après règlement/); assert.ok(f.view.nodes().some(node => /montant nul/.test(node.props?.hint || '')));
});


test('the default authorization timing reported by the backend can be changed to settlement without an automatic save', async t => {
  const f = await configuration(t, { read: () => ({ ...settings, purchaseFeeTiming: 'AUTHORIZATION' }) });
  assert.equal(f.field('purchaseFeeTiming').value, 'AUTHORIZATION');
  await f.change('purchaseFeeTiming', 'SETTLEMENT');assert.equal(f.state.puts.length, 0);await f.submit();
  assert.equal(f.state.puts[0].purchaseFeeTiming, 'SETTLEMENT');assert.equal(f.field('purchaseFeeTiming').value, 'SETTLEMENT');
});

test('changing purchase timing preserves the saved account, collection switch and maintenance mode without server timestamps', async t => {
  const saved = { ...settings, enabled: true, revenueAccountId: 'assigned-account', maintenanceMode: 'AUTOMATIC', purchaseFeeTiming: 'AUTHORIZATION', purchaseFeeTimingChangedAt: '2026-12-19T10:00:00Z' };
  const f = await configuration(t, { read: () => saved });
  await f.change('purchaseFeeTiming', 'SETTLEMENT'); await f.submit();
  assert.deepEqual(f.state.puts, [{ enabled: true, revenueAccountId: 'assigned-account', version: 4, maintenanceMode: 'AUTOMATIC', purchaseFeeTiming: 'SETTLEMENT' }]);
});

test('a backend without purchase timing keeps the selector hidden and does not invent a default in unrelated writes', async t => {
  const f = await configuration(t); assert.ok(!f.view.nodes().some(node => node.props.name === 'purchaseFeeTiming'));
  assert.match(f.view.text(), /saved timing has not been reported/); await f.change('revenueAccountId', 'assigned-account'); await f.submit();
  assert.ok(!('purchaseFeeTiming' in f.state.puts[0]));
});

test('a charge leaving the selected status reloads its exact reference, including its original timeline', async t => {
  const reads = [], pending = { ...charge, originTransactionId: 123 };
  let rows = [pending];
  const f = await panel(t, 'components/anchor-fees/Charges.js', { props: { rules: [rule], settings }, api: { anchorCharges: {
    list: async () => rows, get: async reference => { reads.push(reference);return { ...pending, status: 'COMPLETED' }; }
  } } });
  await f.change('status', 'PENDING');
  await f.view.click(pending.reference);
  const details = () => f.view.nodes().find(node => node.type.name === 'ChargeDetails').props;
  rows = [];
  await details().onRefresh();
  await f.view.flush();
  assert.deepEqual(reads, [pending.reference]);
  assert.equal(details().charge.status, 'COMPLETED');
  for (const [entry, id] of [[pending, 123], [charge, 41]]) {
    const modal = await panel(t, 'components/anchor-fees/Charges.js', { exportName: 'ChargeDetails', props: { ...details(), charge: entry } });
    assert.equal(modal.view.nodes().find(node => node.type.name === 'TransactionLink' && node.props.timeline).props.id, id);
  }
});
