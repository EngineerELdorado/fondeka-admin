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
  const common = await compileComponent(path.join(root, 'components/anchor-fees/Common.js'));
  const view = await mountComponent(path.join(root, file), { props: options.props || {}, exportName: options.exportName || 'default', modules: hooks => {
    const modules = { '@/lib/api': { api: options.api || {} }, '@/lib/anchor-fee-collection': h, '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: options.profile || profile, initialized: true }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale: options.locale || 'en', t: (key, vars) => { let value = dictionaries[options.locale || 'en'][key.replace('anchorFees.', '')] || key; return value.replace(/\{\{(\w+)\}\}/g, (_, key) => vars?.[key]); } }) }, '@/components/RegulatorPresentation': { PresentationLink: 'a' }, '@/components/ContentModal': { ContentModal: 'modal' }, './anchor-fees.module.css': css, './Settings': { __esModule: true, default: 'settings' }, './Rules': { __esModule: true, default: 'rules' }, './Charges': { __esModule: true, default: 'charges' } };
    return { ...modules, './Common': common(hooks, modules) };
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
    const f = await panel(t, 'components/anchor-fees/Charges.js', { exportName: 'ChargeDetails', props: { charge: { ...charge, status }, rules: [rule], settings, onClose: noop, onRefresh: noop } }); assert.ok(!f.view.nodes().some(node => node.type === 'form'));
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
