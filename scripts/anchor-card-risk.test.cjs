const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const React = require('react');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64'));
const fees = Promise.all([compileComponent(path.join(root, 'lib/anchor-fee-collection.js')), load('lib/profitability-reports.js')]).then(([compiled, money]) => compiled(React, { '@/lib/profitability-reports': money }));
const helpers = Promise.all([compileComponent(path.join(root, 'lib/anchor-card-risk.js')), fees]).then(([compiled, fee]) => compiled(React, { '@/lib/anchor-fee-collection': fee }));
const dictionaries = Promise.all([load('lib/anchor-fee-copy.js'), load('lib/anchor-card-risk-copy.js')]).then(([fee, risk]) => ({ en: { ...fee.anchorFeeCopy.en, ...risk.anchorCardRiskCopy.en }, fr: { ...fee.anchorFeeCopy.fr, ...risk.anchorCardRiskCopy.fr } }));
const profile = { id: 1, role: 'ADMIN', reportAccess: { restricted: false } };
const commercial = { code: 'ANCHOR_USD_5000_2026', currency: 'USD', version: 1, costs: { insufficientFundsDecline: '0.50', programMonthly: '500.00' } };
const mapping = { id: 17, cardProviderName: 'BRIDGECARD', currency: 'USD', cardProductName: 'Verified product' };
const policy = { product_id: 17, profile_code: commercial.code, enabled: true, own_decline_fee_minor: '50', insufficient_reasons: ['INSUFFICIENT_FUNDS'], version: 4, allow_frozen_card_repayment: false };
const settings = { enabled: true, revenueAccountId: 'revenue', version: 2 };
const debt = { id: 'debt-a', account_id: 9, card_id: 7, origin_transaction_id: 123, amount_minor: '100', provider_cost_minor: '50', status: 'OUTSTANDING', attempts: [], policy_snapshot: { policyVersion: 4 } };
const exposure = { outstanding_fees: 1, outstanding_minor: '100', unrecovered_cost_minor: '50', waived_provider_cost_minor: '0', collected_fondeka_fee_minor: '50', unconfirmed_freezes: 1 };
const fail = status => Object.assign(new Error('Synthetic failure'), { status });
const uuid = '7739101b-7dcd-4ac4-86df-0d67a7366b42';

async function panel(t, file, options = {}) {
  const [fee, risk, copy, common] = await Promise.all([fees, helpers, dictionaries, compileComponent(path.join(root, 'components/anchor-fees/Common.js'))]);
  const locale = options.locale || 'en';
  const report = await load('lib/card-fee-reporting.js');
  const view = await mountComponent(path.join(root, `components/anchor-fees/${file}.js`), { exportName: options.exportName || 'default', props: options.props, modules: hooks => {
    const modules = {
      '@/lib/card-fee-reporting': report, '@/lib/api': { api: options.api || {} }, '@/lib/anchor-fee-collection': fee, '@/lib/anchor-card-risk': risk,
      '@/contexts/AuthContext': { useAuth: () => ({ adminProfile: options.profile || profile, initialized: true }) },
      '@/contexts/LocaleContext': { useLocale: () => ({ locale, t: (key, vars) => (copy[locale][key.replace('anchorFees.', '')] || key).replace(/\{\{(\w+)\}\}/g, (_, key) => vars?.[key]) }) },
      '@/components/RegulatorPresentation': { PresentationLink: 'a' }, '@/components/ContentModal': { ContentModal: 'modal' },
      './Charges': { ChargeDetails: 'charge-details' }, './RiskPolicies': { __esModule: true, default: 'risk-policies' },
      './RiskDebtReview': { __esModule: true, default: 'debt-review', RiskState: 'risk-state', RiskProtection: 'risk-protection' },
      './DeclineFeeEvidence': { HistoricalDeclineAssessment: 'decline-assessment', ProviderDeclineEvidence: 'fee-evidence' }, './RiskWalletRepayment': { __esModule: true, default: 'wallet-repayment' },
      './anchor-fees.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) }
    }; return { ...modules, './Common': common(hooks, modules) };
  } });
  t.after(() => view.unmount()); await view.flush();
  const field = name => view.nodes().find(node => node.props.name === name).props;
  const change = async (name, value) => { const input = field(name); input.onChange({ target: { type: input.type, value, checked: value } }); await view.flush(); };
  const submit = async () => { view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); await view.flush(); };
  return { view, field, change, submit };
}
function browser(t) {
  const prior = { window: global.window, storage: global.sessionStorage }, data = new Map();
  global.window = { location: { search: '', hash: '' }, history: { replaceState() {} } };
  global.sessionStorage = { getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  t.after(() => { global.window = prior.window; global.sessionStorage = prior.storage; }); return data;
}

test('risk pricing uses exact cents, required own prices and the verified mapping rather than its daily limit', async () => {
  const h = await helpers;
  assert.equal(h.riskMoneyToMinor('0.50'), 50); assert.equal(h.riskMoneyToMinor('0.00'), 0); assert.equal(h.riskMajor('9223372036854775807'), '92233720368547758.07');
  for (const value of ['', undefined, '-1', '0.501', '100.01']) assert.throws(() => h.riskMoneyToMinor(value));
  assert.equal(h.riskMapping({ ...mapping, dailyLimit: 10000 }), true); assert.equal(h.riskMapping({ ...mapping, cardProviderName: 'UNKNOWN' }), false);
  const body = h.riskPolicyBody({ own: '0.50', reasons: ' insufficient-funds\nINSUFFICIENT FUNDS ', tierConfirmed: true, enabled: true }, policy, mapping, settings);
  assert.deepEqual(body, { enabled: true, ownDeclineFeeMinor: 50, insufficientReasons: ['INSUFFICIENT_FUNDS'], version: 4, applyProviderPricing: false, allowFrozenCardRepayment: false });
  assert.throws(() => h.riskPolicyBody({ own: '0.50', reasons: 'INSUFFICIENT_FUNDS', enabled: true, tierConfirmed: false }, null, mapping, settings));
  assert.throws(() => h.riskPolicyBody({ own: '0.50', reasons: 'INSUFFICIENT_FUNDS', enabled: true, tierConfirmed: true }, null, mapping, { enabled: false }));
});

test('frozen-card repayment and provider price edits remain explicit choices', async () => {
  const h = await helpers, draft = { own: '0.50', reasons: 'INSUFFICIENT_FUNDS', tierConfirmed: true, allowFrozenCardRepayment: true };
  assert.throws(() => h.riskPolicyBody(draft, null, mapping, settings), error => error.code === 'riskFrozenConfirm');
  const body = h.riskPolicyBody({ ...draft, frozenConfirmed: true, applyProviderPricing: true }, null, mapping, settings);
  assert.equal(body.applyProviderPricing, true); assert.equal(body.version, 0); assert.equal(body.allowFrozenCardRepayment, true);
});

test('attempt eligibility blocks uncertain replacement and allows waiver of an unsubmitted queue', async () => {
  const h = await helpers;
  for (const status of ['SUBMITTING', 'PENDING', 'REVIEW_REQUIRED', 'COMPLETED']) { const row = { ...debt, attempts: [{ status }] }; assert.equal(h.riskCanRetry(row), false); assert.equal(h.riskCanWaive(row), false); }
  assert.equal(h.riskCanRetry({ ...debt, attempts: [{ status: 'QUEUED' }] }), false); assert.equal(h.riskCanWaive({ ...debt, attempts: [{ status: 'QUEUED' }] }), true);
  assert.equal(h.riskCanRetry({ ...debt, attempts: [{ status: 'FAILED' }, { status: 'CANCELED' }] }), true);
  assert.equal(h.riskCanWaive({ ...debt, status: 'COLLECTED' }), false);
});

test('wallet quote reads every page and does not mistake a page subtotal or another account for the full balance', async () => {
  const h = await helpers, calls = [];
  const first = Array.from({ length: 200 }, (_, id) => ({ ...debt, id: `debt-${id}` }));
  const quote = await h.riskAccountQuote('9', async query => { calls.push(query); return query.offset ? [{ ...debt, id: 'last', amount_minor: '300' }, { ...debt, id: 'paid', status: 'COLLECTED' }] : first; });
  assert.equal(quote.amountMinor, '20300'); assert.equal(quote.count, 201); assert.equal(calls.length, 2); assert.equal(calls[1].offset, 200);
  assert.equal((await h.riskAccountQuote('9', async () => [{ ...debt, attempts: [{ status: 'PENDING' }] }])).blocked, true);
  await assert.rejects(h.riskAccountQuote('9', async () => [{ ...debt, account_id: 8 }]), error => error.code === 'riskQuoteChanged');
  await assert.rejects(h.riskAccountQuote('9', async () => [{ ...debt, status: 'WAIVED' }]), error => error.code === 'riskNoQuote');
});

test('risk API preserves large cents, authenticates no-store reads and accepts empty retry/waive responses', async t => {
  const prior = global.fetch; t.after(() => { global.fetch = prior; }); const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin'); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); return url.endsWith('/waive') ? new Response(null, { status: 204 }) : url.endsWith('/retry') ? new Response(null, { status: 202 }) : new Response('{"outstanding_minor":9223372036854775807}', { headers: { 'content-type': 'application/json' } }); };
  assert.equal((await api.anchorCardRisk.exposure()).outstanding_minor, '9223372036854775807'); await api.anchorCardRisk.retry('debt-a', 'Reviewed failure'); await api.anchorCardRisk.waive('debt-a', 'Company decision');
  assert.equal(calls[0].init.cache, 'no-store'); assert.equal(calls[0].init.headers.Authorization, 'Bearer synthetic-admin'); assert.equal(JSON.parse(calls[1].init.body).reason, 'Reviewed failure');
  global.fetch = async () => new Response(null, { status: 200 }); await assert.rejects(api.anchorCardRisk.retry('debt-a', 'reason'), error => error.code === 'riskActionUnknown');
});

test('risk workspace opens read-only, keeps global exposure separate from filtered debt pages and fails closed for restricted admins', async t => {
  browser(t); const calls = [], h = await panel(t, 'CardRiskPage', { exportName: 'CardRiskWorkspace', props: { adminId: 1 }, api: { anchorCardRisk: { debts: async query => { calls.push(query); return [debt]; }, exposure: async () => exposure }, anchorCharges: { settings: async () => settings } } });
  assert.equal(calls.length, 1); assert.equal(calls[0].limit, 50); assert.match(h.view.text(), /not net program profit/); assert.ok(h.view.nodes().some(node => node.props.href === '/dashboard/accounts/accounts/9'));
  await h.change('riskAccountFilter', '9'); await h.submit(); assert.equal(calls[1].accountId, '9');
  const denied = await panel(t, 'CardRiskPage', { profile: { ...profile, reportAccess: { restricted: true } } }); assert.match(denied.view.text(), /ADMIN and SUPER_ADMIN/);
});

test('enrollment preserves version and defaults, requires product confirmation and never activates just by opening', async t => {
  const calls = [], h = await panel(t, 'RiskPolicies', { exportName: 'RiskPolicyEditor', props: { policy, mappings: [mapping], profile: commercial, settings, onSaved: () => {}, onClose() {}, onReload() {} }, api: { anchorCardRisk: { savePolicy: async (id, body) => { calls.push({ id, body }); return { ...policy, version: 5 }; } } } });
  assert.equal(calls.length, 0); assert.equal(h.field('riskApplyProviderPrices').checked, false); await h.submit(); assert.equal(calls.length, 0);
  await h.change('riskTierConfirmed', true); await h.submit(); assert.equal(calls.length, 1); assert.equal(calls[0].body.version, 4); assert.equal(calls[0].body.ownDeclineFeeMinor, 50); assert.equal(calls[0].body.applyProviderPricing, false);
});

test('a stale or uncertain enrollment save requires a reload before further writes', async t => {
  let calls = 0; const h = await panel(t, 'RiskPolicies', { exportName: 'RiskPolicyEditor', props: { policy, mappings: [mapping], profile: commercial, settings, onSaved() {}, onClose() {}, onReload() {} }, api: { anchorCardRisk: { savePolicy: async () => { calls++; throw fail(409); } } } });
  await h.change('riskTierConfirmed', true); await h.submit(); await h.submit(); assert.equal(calls, 1); assert.match(h.view.text(), /Reload saved enrollment/);
});

test('an enabled enrollment can be turned off while global collection is paused', async t => {
  const h = await panel(t, 'RiskPolicies', { exportName: 'RiskPolicyEditor', props: { policy, mappings: [mapping], profile: commercial, settings: { ...settings, enabled: false }, onSaved() {}, onClose() {}, onReload() {} } });
  assert.equal(h.field('riskPolicyEnabled').disabled, false); await h.change('riskPolicyEnabled', false); assert.equal(h.field('riskPolicyEnabled').checked, false);
});

test('debt action needs a reason and deliberate confirmation; a lost response never auto-retries', async t => {
  const calls = []; const h = await panel(t, 'RiskDebtReview', { props: { debt, settings, onChanged: async () => {}, onClose() {} }, api: { anchorCardRisk: { retry: async (...args) => { calls.push(args); throw fail(500); } } } });
  await h.view.click('Request another collection attempt'); await h.change('riskActionReason', 'Reviewed definitive failure'); await h.change('riskActionConfirmed', true); await h.submit(); assert.equal(h.view.nodes().some(node => node.type === 'form'), false); assert.equal(calls.length, 1); assert.match(h.view.text(), /result is unconfirmed/);
});

test('debt details show pending freeze separately and disable replacement for uncertain collection', async t => {
  const h = await panel(t, 'RiskDebtReview', { props: { debt: { ...debt, provider_freeze_state: 'PENDING', attempts: [{ reference: 'fee-1', status: 'PENDING', errorCode: 'TECHNICAL_REVIEW' }] }, settings, onChanged: async () => {}, onClose() {} } });
  assert.equal(h.view.button('Request another collection attempt').disabled, true); assert.equal(h.view.button('Waive unpaid fee').disabled, true); assert.match(h.view.text(), /not confirmation of reactivation/); assert.ok(h.view.nodes().some(node => node.props.state === 'PENDING'));
});

test('wallet repayment persists exact approved account/amount/UUID before POST and recovers after reload without another intent', async t => {
  const data = browser(t), calls = []; let lost = true;
  const api = { anchorCardRisk: { debts: async () => [debt], repay: async (accountId, body) => { assert.ok(data.get('anchor-card-fee-repayment:1')); calls.push({ accountId, body }); if (lost) throw fail(500); return { requestId: body.requestId, currency: 'USD', collectedMinor: 100, outstandingMinor: 0, transactionIds: [321] }; } } };
  const props = { adminId: 1, accountId: '9', onChanged: async () => {} }, first = await panel(t, 'RiskWalletRepayment', { props, api });
  assert.equal(calls.length, 0); await first.submit(); await first.change('riskWalletConsent', true); await first.view.click('Confirm USD wallet repayment'); assert.equal(calls.length, 1); first.view.unmount();
  lost = false; const second = await panel(t, 'RiskWalletRepayment', { props, api }); assert.equal(calls.length, 1); assert.match(second.view.text(), /saved repayment needs confirmation/); await second.view.click('Recover saved repayment'); assert.deepEqual(calls[0], calls[1]); assert.equal(data.size, 0); assert.match(second.view.text(), /USD wallet repayment confirmed/);
});

test('wallet storage failure prevents a financial write and uncertain provider charges prevent approval', async t => {
  browser(t); let calls = 0; const h = await panel(t, 'RiskWalletRepayment', { props: { adminId: 1, accountId: '9', onChanged: async () => {} }, api: { anchorCardRisk: { debts: async () => [debt], repay: async () => { calls++; } } } });
  await h.submit(); await h.change('riskWalletConsent', true); global.sessionStorage.setItem = () => { throw new Error('Storage disabled'); }; await h.view.click('Confirm USD wallet repayment'); assert.equal(calls, 0); assert.match(h.view.text(), /could not be saved/);
  const blocked = await panel(t, 'RiskWalletRepayment', { props: { adminId: 2, accountId: '9', onChanged: async () => {} }, api: { anchorCardRisk: { debts: async () => [{ ...debt, attempts: [{ status: 'REVIEW_REQUIRED' }] }] } } }); await blocked.submit(); assert.match(blocked.view.text(), /Reconcile submitted/); assert.equal(blocked.view.nodes().some(node => node.props.name === 'riskWalletConsent'), false);
});

test('French copy covers every risk label and transaction recovery uses major-unit amounts without changing merchant status', async t => {
  const copy = await dictionaries; for (const key of Object.keys(copy.en).filter(key => key.startsWith('risk'))) assert.ok(copy.fr[key], key);
  const h = await panel(t, 'CardFeeRecovery', { props: { transaction: { accountId: 9, status: 'FAILED', cardFeeRecovery: [{ id: 'debt-a', amount: '1.00', outstandingAmount: '0.50', currency: 'USD', status: 'VERIFYING_COLLECTION' }] } } });
  assert.match(h.view.text(), /1.00 USD/); assert.match(h.view.text(), /0.50 USD/); assert.match(h.view.text(), /does not change the original purchase status/);
});

test('all literal labels in the new risk screens resolve in both languages', async () => {
  const copy = await dictionaries;
  for (const file of ['CardRiskPage', 'RiskPolicies', 'RiskDebtReview', 'RiskWalletRepayment', 'CardFeeRecovery']) {
    const source = readFileSync(path.join(root, `components/anchor-fees/${file}.js`), 'utf8');
    for (const [, key] of source.matchAll(/text\('([^']+)'/g)) { assert.ok(copy.en[key], `${file}: ${key}`); assert.ok(copy.fr[key], `${file}: ${key}`); }
  }
});

test('wallet repayment timeline remains a Fondeka event with the collected split and accounting link', async t => {
  const h = await panel(t, 'TimelineEvent', { props: { event: { providerName: 'FONDEKA', operation: 'CARD_FEE_WALLET_REPAID', payload: { currency: 'USD', amountMinor: 100, providerCostMinor: 50, fondekaFeeMinor: 50, feeTransactionId: 321 } } } });
  assert.match(h.view.text(), /USD wallet repayment confirmed/); assert.match(h.view.text(), /Provider cost \(USD\): 0.50 USD/); assert.match(h.view.text(), /Fondeka revenue \(USD\): 0.50 USD/); assert.ok(h.view.nodes().some(node => node.props.id === 321));
});


const inactivityProfile = { ...commercial, costs: { ...commercial.costs, inactivity: '1.00', ownInactivity: '1.00', autoDeleteAfterMonths: 4 } };
test('closure fees are wallet only and prices require cents and a version', async () => {
  const h = await helpers;
  assert.deepEqual({ ...h.inactivityBody(inactivityProfile, '1.00', '0') }, { providerCostMinor: 100, ownFeeMinor: 0, version: 1 });
  for (const pair of [['0', '1'], ['1', ''], ['1.001', '2'], ['1', '-1'], ['1', '101']]) assert.throws(() => h.inactivityBody(inactivityProfile, ...pair));
  assert.throws(() => h.inactivityBody({ ...inactivityProfile, version: null }, '1', '1'));
  const closure = { ...debt, policy_snapshot: { feeKind: 'INACTIVITY_DELETION' } };
  assert.equal(h.riskCanRetry(closure), false);
  assert.equal(h.riskCanRetry({ ...debt, customer_recovery_only: true }), false);
  assert.equal(h.riskCanWaive(closure), true);
  assert.equal((await h.riskAccountQuote('9', async () => [closure])).blocked, false);
});
test('inactivity editor previews both amounts and sends the profile version', async t => {
  const calls = []; let saved = false;
  const h = await panel(t, 'RiskPolicies', { exportName: 'InactivityPricing', props: { profile: inactivityProfile, onSaved() { saved = true; }, onReload() {} },
    api: { anchorCardRisk: { saveInactivity: async (code, body) => {
      calls.push({ code, ...body });
      return { ...inactivityProfile, version: 2, costs: { ...inactivityProfile.costs, ownInactivity: '1.75' } };
    } } } });
  assert.match(h.view.text(), /2.00 USD/);
  await h.change('inactivityOwn', '1.75');
  assert.match(h.view.text(), /2.75 USD/);
  await h.submit();
  assert.deepEqual(calls, [{ code: commercial.code, providerCostMinor: 100, ownFeeMinor: 175, version: 1 }]);
  assert.equal(saved, true);
});

test('closure review identifies the webhook and hides provider retry and reactivation', async t => {
  const closure = { ...debt, origin_transaction_id: null, payment_id: 'inactivity-deletion:7', customer_recovery_only: true,
    policy_snapshot: { feeKind: 'INACTIVITY_DELETION', webhookId: 789 } };
  const h = await panel(t, 'RiskDebtReview', { props: { debt: closure, settings, onChanged: async () => {}, onClose() {} } });
  assert.match(h.view.text(), /Deletion webhook/);
  assert.match(h.view.text(), /USD wallet repayment/);
  assert.doesNotMatch(h.view.text(), /Request another collection attempt|reactivation|Original transaction/);
  assert.equal(h.view.button('Waive unpaid fee').disabled, false);
});
test('stale pricing changes require a reload before retry', async t => {
  let calls = 0;
  const h = await panel(t, 'RiskPolicies', { exportName: 'InactivityPricing', locale: 'fr', props: { profile: inactivityProfile, onSaved() {}, onReload() {} },
    api: { anchorCardRisk: { saveInactivity: async () => { calls++; throw fail(409); } } } });
  await h.change('inactivityProvider', '1.50');
  await h.submit(); await h.submit();
  assert.equal(calls, 1);
  assert.match(h.view.text(), /Pénalité du client/);
});
