const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const React = require('react');
const { compileComponent, mountComponent } = require('./helpers/date-filter-modules.cjs');
const root = path.join(__dirname, '..');
const load = file => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64'));
const report = load('lib/card-fee-reporting.js'), copy = load('lib/anchor-fee-copy.js');
const fees = Promise.all([compileComponent(path.join(root, 'lib/anchor-fee-collection.js')), load('lib/profitability-reports.js')]).then(([factory, money]) => factory(React, { '@/lib/profitability-reports': money }));
const summary = { currency: 'USD', collectedAmount: '2.00', providerCostAmount: '1.00', fondekaRevenueAmount: '1.00', pendingAmount: '0.00', reviewAmount: '0.00' };
const parent = { transactionId: 99, reference: 'PURCHASE-99', service: 'CARD', action: 'WITHDRAW_FROM_CARD', status: 'PROCESSING', amount: '50.00', currency: 'USD', cardFeeSummary: summary, cardFees: [{ transactionId: 41, reference: 'FEE-41', reason: 'Purchase fee', amount: '2.00', providerCostAmount: '1.00', fondekaFeeAmount: '1.00', recognizedRevenueAmount: '1.00', currency: 'USD', status: 'COMPLETED' }] };
const fee = { transactionId: 41, reference: 'FEE-41', originTransactionId: 99, service: 'CARD', action: 'CARD_SERVICE_FEE', status: 'MANUAL_INTERVENTION_REQUIRED', amount: '2.00', grossAmount: '2.00', internalFeeAmount: '1.00', externalFeeAmount: '1.00', currency: 'USD' };
const paymentPayload = { provider: 'ANCHOR', providerPaymentId: 'synthetic-payment', providerPaymentStatus: 'AUTHORIZED', authorizedAmount: '50.00', settledAmount: '0.00', reportingOnly: true, paymentReviewReason: null, paymentAmountBasis: 'AUTHORIZED', providerReportedFees: { interchange_fee: '1.00' } };
const completedPurchase = { ...parent, action: 'CARD_ONLINE_PAYMENT', status: 'COMPLETED', amount: '50.00', grossAmount: '50.00', settlementAmount: '50.00', settlementNet: '50.00', receipt: { payload: paymentPayload } };
const recoveryPayload = { collectionMethod: 'CUSTOMER_RECOVERY', recoveryPaymentId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', recoveryTransactionId: 700, recoveryTransactionReference: 'RECOVERY-700', accountingTransactionId: 700, providerOutcomePending: true, providerChargeStatus: 'REVIEW_REQUIRED' };
const recoveredFee = { ...fee, status: 'COMPLETED', receipt: { status: 'COMPLETED', payload: recoveryPayload } };
const css = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
const walk = node => Array.isArray(node) ? node.flatMap(walk) : React.isValidElement(node) ? [node, ...walk(node.props.children)] : [];

async function panel(t, file, props, exportName = 'default', locale = 'en') {
  const [h, money, dict, common] = await Promise.all([fees, report, copy, compileComponent(path.join(root, 'components/anchor-fees/Common.js'))]);
  const view = await mountComponent(path.join(root, `components/anchor-fees/${file}.js`), { props, exportName, modules: hooks => {
    const modules = { '@/lib/anchor-fee-collection': h, '@/lib/card-fee-reporting': money, '@/contexts/LocaleContext': { useLocale: () => ({ locale, t: key => dict.anchorFeeCopy[locale][key.replace('anchorFees.', '')] || key }) }, '@/components/RegulatorPresentation': { PresentationLink: 'a' }, './anchor-fees.module.css': css };
    return { ...modules, './Common': common(hooks, modules) };
  } }); t.after(() => view.unmount()); await view.flush(); return view;
}
test('major-unit reporting preserves decimal precision, trailing zeroes, zero and unknown currency without inventing conversion', async () => {
  const h = await report;
  assert.equal(h.cardMoney('2.000000', 'USD'), '2.00 USD'); assert.equal(h.cardMoney('0', 'USD'), '0.00 USD');
  assert.equal(h.cardMoney('999999999999999.99', 'USD'), '999,999,999,999,999.99 USD'); assert.equal(h.cardMoney('1.1250', 'USD'), '1.125 USD');
  assert.equal(h.cardMoney('2E-2', 'USD', 'fr'), '0,02 USD'); assert.equal(h.cardMoney(null, 'USD'), '—'); assert.equal(h.cardMoney('2', undefined), '—');
});
test('payment reporting keeps local completion separate from provider authorization, settlement and fee data', async () => {
  const h = await report, original = JSON.stringify(completedPurchase), result = h.cardPaymentReporting(completedPurchase);
  assert.equal(result.completed, true); assert.equal(result.authorizedAmount, '50.00'); assert.equal(result.settledAmount, '0.00'); assert.equal(result.providerStatus, 'AUTHORIZED'); assert.equal(result.reportingOnly, true); assert.equal(result.providerReportedFees, paymentPayload.providerReportedFees);
  for (const status of ['PROCESSING', 'MANUAL_INTERVENTION_REQUIRED', 'FAILED', 'CANCELED']) assert.equal(h.cardPaymentReporting({ ...completedPurchase, status }).completed, false);
  for (const patch of [{ action: 'CARD_SERVICE_FEE' }, { currency: 'CDF' }]) assert.equal(h.cardPaymentReporting({ ...completedPurchase, ...patch }), null);
  assert.equal(h.cardPaymentReporting(completedPurchase, { ...paymentPayload, provider: 'OTHER' }), null);
  for (const patch of [{ authorizedAmount: null }, { settledAmount: null }, { authorizedAmount: 'bad' }, { settledAmount: '-1' }]) { const changed = h.cardPaymentReporting(completedPurchase, { ...paymentPayload, ...patch }); assert.equal(changed.completed, true); assert.ok(changed.authorizedAmount === null || changed.settledAmount === null); }
  assert.equal(JSON.stringify(completedPurchase), original);
});
test('English and French completed purchase details stay successful through zero, partial and repeated settlements', async t => {
  for (const locale of ['en', 'fr']) {
    const props = { transaction: completedPurchase, payload: paymentPayload }, view = await panel(t, 'TransactionFees', props, 'CardPaymentDetails', locale);
    for (const settledAmount of ['0.00', '25.00', '25.00', '50.00', '75.00']) {
      props.payload = { ...paymentPayload, providerPaymentStatus: 'SETTLED', settledAmount, reportingOnly: settledAmount === '0.00' }; await view.flush();
      assert.match(view.text(), locale === 'en' ? /Payment successful/ : /Paiement réussi/); assert.match(view.text(), locale === 'en' ? /50.00 USD/ : /50,00 USD/);
      assert.equal(view.nodes().find(node => node.type?.name === 'CardFeeAccountingStatus').props.status, 'COMPLETED');
      assert.match(view.text(), locale === 'en' ? /do not confirm customer fee collection or Fondeka revenue/ : /ne confirment ni le prélèvement des frais client ni les revenus Fondeka/);
      assert.doesNotMatch(view.text(), /Final payment amount unconfirmed|Montant final du paiement non confirmé|waiting for confirmation of the final|insufficient_funds/);
    }
    assert.equal(props.transaction.amount, '50.00');
  }
});
test('settlement fallback, zero checks and missing amounts remain provider metadata without repricing a saved purchase', async t => {
  const h = await report, fallback = { ...completedPurchase, amount: '37.25', receipt: { payload: { ...paymentPayload, providerPaymentStatus: 'SETTLED', authorizedAmount: '0.00', settledAmount: '37.25', paymentAmountBasis: 'PROVIDER_REPORTED', reportingOnly: false } } };
  const view = await panel(t, 'TransactionFees', { transaction: fallback }, 'CardPaymentDetails'); assert.match(view.text(), /Payment successful/); assert.match(view.text(), /37.25 USD/); assert.match(view.text(), /Provider-reported amount/); assert.equal(fallback.amount, '37.25');
  const zero = h.cardPaymentReporting(completedPurchase, { ...paymentPayload, authorizedAmount: '0', settledAmount: '0' }); assert.equal(zero.completed, true); assert.equal(zero.authorizedAmount, '0');
  const unknown = await panel(t, 'TransactionFees', { transaction: completedPurchase, payload: { ...paymentPayload, authorizedAmount: null, settledAmount: null, providerReportedFees: null, reportingOnly: null, paymentAmountBasis: null } }, 'CardPaymentDetails');
  const values = unknown.nodes().filter(node => node.type === 'dd').map(node => node.props.children); assert.deepEqual(values, ['—', '—', 'AUTHORIZED', '—', '—']); assert.match(unknown.text(), /Payment successful/);
});
test('stale processing reports and genuine declines preserve the local status until refreshed by the backend', async t => {
  for (const status of ['PROCESSING', 'MANUAL_INTERVENTION_REQUIRED', 'FAILED', 'CANCELED']) {
    const tx = { ...completedPurchase, status }, view = await panel(t, 'TransactionFees', { transaction: tx }, 'CardPaymentDetails');
    assert.doesNotMatch(view.text(), /Payment successful/); assert.equal(view.nodes().find(node => node.type?.name === 'CardFeeAccountingStatus').props.status, status); assert.equal(tx.status, status);
  }
});
test('successful purchases keep their own status while service fees remain unpaid or failed and contribute zero revenue', async t => {
  for (const feeStatus of ['PROCESSING', 'MANUAL_INTERVENTION_REQUIRED', 'FAILED']) {
    const tx = { ...completedPurchase, cardFeeSummary: { ...summary, collectedAmount: '0.00', providerCostAmount: '0.00', fondekaRevenueAmount: '0.00', pendingAmount: feeStatus === 'PROCESSING' ? '2.00' : '0.00', reviewAmount: feeStatus === 'MANUAL_INTERVENTION_REQUIRED' ? '2.00' : '0.00' }, cardFees: [{ ...parent.cardFees[0], status: feeStatus, recognizedRevenueAmount: '0.00' }] };
    const paymentView = await panel(t, 'TransactionFees', { transaction: tx }, 'CardPaymentDetails'), feeView = await panel(t, 'TransactionFees', { transaction: tx }, 'CardFeeSummary');
    assert.match(paymentView.text(), /Payment successful/); assert.match(feeView.text(), /Collected Fondeka revenue0.00 USD/); assert.equal(tx.cardFees[0].status, feeStatus);
  }
});
test('fee totals prefer the full debit and retain the API amount when gross is omitted', async () => {
  const h = await fees;
  assert.equal(h.feeAmountFields({ ...fee, amount: 0 }).amount, '2.00'); assert.equal(h.feeAmountFields({ ...fee, grossAmount: undefined }).amount, '2.00');
  assert.equal(h.feeAmountFields({ ...fee, amount: '0', grossAmount: '0' }).amount, '0'); assert.equal(h.feeAmountFields(parent), parent);
  assert.equal(h.feeTransactionHref(41), '/dashboard/transactions?transactionId=41&view=details'); assert.equal(h.feeTransactionHref(99, 'timeline'), '/dashboard/transactions?transactionId=99&view=timeline');
  assert.deepEqual(h.feeTransactionTarget('transactionId=41&view=details'), { id: '41', view: 'details' }); assert.equal(h.feeTransactionTarget('transactionId=41'), null); assert.equal(h.feeTransactionTarget('transactionId=TX41&view=timeline'), null);
});
test('a purchase uses its server rollup while the merchant is processing, without adding child fees again', async t => {
  const original = JSON.stringify(parent), view = await panel(t, 'TransactionFees', { transaction: { ...parent, cardFees: [...parent.cardFees, { ...parent.cardFees[0], transactionId: 42, reference: 'FEE-42' }] } });
  const rollup = view.nodes().find(node => node.type?.name === 'CardFeeSummary'); assert.equal(rollup.props.transaction.cardFeeSummary, summary);
  const related = view.nodes().filter(node => node.type?.name === 'TransactionLink'); assert.deepEqual(related.map(node => node.props.id), [41, 41, 42, 42]);
  assert.equal(JSON.stringify(parent), original); assert.equal(parent.status, 'PROCESSING'); assert.match(view.text(), /same fee entries/);
  const detail = await panel(t, 'TransactionFees', { transaction: parent }, 'CardFeeSummary'); assert.match(detail.text(), /Collected card fees2.00 USD/); assert.match(detail.text(), /Collected Fondeka revenue1.00 USD/);
});
test('reviewed fees remain uncollected and recognized revenue stays the supplied zero', async t => {
  const held = { ...parent, cardFeeSummary: { ...summary, collectedAmount: '0.00', providerCostAmount: '0.00', fondekaRevenueAmount: '0.00', reviewAmount: '2.00' }, cardFees: [{ ...parent.cardFees[0], status: 'MANUAL_INTERVENTION_REQUIRED', recognizedRevenueAmount: '0.00' }] };
  const view = await panel(t, 'TransactionFees', { transaction: held }, 'CardFeeSummary'); assert.match(view.text(), /Collected card fees0.00 USD/); assert.match(view.text(), /Collection needs review2.00 USD/);
  const compact = await panel(t, 'TransactionFees', { transaction: held, compact: true }, 'CardFeeSummary'); assert.match(compact.text(), /review: 2.00 USD/);
  const rows = await panel(t, 'TransactionFees', { transaction: held }); const cells = rows.nodes().filter(node => node.type === 'td'); assert.equal(cells[4].props.children, '0.00 USD');
});
test('standalone fee details retain their own status and amount with explicit links to the original', async t => {
  const view = await panel(t, 'TransactionFees', { transaction: fee }); const amount = view.nodes().find(node => node.type?.name === 'CardFeeAmount'); assert.equal(amount.props.transaction.transactionId, 41);
  assert.equal(view.nodes().find(node => node.type?.name === 'CardFeeAccountingStatus').props.status, 'MANUAL_INTERVENTION_REQUIRED');
  const amountView = await panel(t, 'TransactionFees', { transaction: { ...fee, amount: 0 } }, 'CardFeeAmount'); assert.equal(amountView.text(), '2.00 USD');
  const origin = await panel(t, 'TransactionFees', { transaction: fee }, 'OriginalCardTransaction'); const links = origin.nodes().filter(node => node.type?.name === 'TransactionLink'); assert.deepEqual(links.map(node => [node.props.id, Boolean(node.props.timeline)]), [[99, false], [99, true]]);
});
test('linked/status timeline allocations use cents and never label a queued allocation as collected revenue', async t => {
  const payload = { amountMinor: '200', providerCostMinor: '100', fondekaRevenueMinor: '100', feeReference: 'fee-charge', feeTransactionId: 41, currency: 'USD', errorCode: 'CHARGE_API_FORBIDDEN' };
  const linked = await panel(t, 'TimelineEvent', { event: { providerName: 'ANCHOR', operation: 'CARD_FEE_LINKED', status: 'QUEUED', payload } }); assert.match(linked.text(), /2.00 USD/); assert.match(linked.text(), /collection not confirmed/); assert.match(linked.text(), /Fondeka-fee allocation: 1.00 USD/); assert.doesNotMatch(linked.text(), /Fondeka revenue/);
  const status = await panel(t, 'TimelineEvent', { event: { providerName: 'ANCHOR', operation: 'CARD_FEE_STATUS', status: 'REVIEW_REQUIRED', payload } }); assert.match(status.text(), /CHARGE_API_FORBIDDEN/); assert.equal(status.nodes().find(node => node.type?.name === 'FeeStatus').props.status, 'REVIEW_REQUIRED');
});
test('a related timeline points explicitly to the original timeline without replacing the fee context', async t => {
  const view = await panel(t, 'TimelineEvent', { event: { type: 'RELATED_CARD_TRANSACTION', providerName: 'FONDEKA', sourceId: 99, payload: { originTransactionId: 99 } } });
  assert.match(view.text(), /recorded on the original card transaction/); const link = view.nodes().find(node => node.type?.name === 'TransactionLink'); assert.equal(link.props.id, 99); assert.equal(link.props.timeline, true);
});
test('admin API preserves exact fee money, standalone rows, IDs and pagination metadata', async t => {
  const original = global.fetch; t.after(() => { global.fetch = original; }); const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin'); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); return new Response('{"content":[{"transactionId":41,"originTransactionId":99,"action":"CARD_SERVICE_FEE","amount":2.00,"grossAmount":2.00,"internalFeeAmount":1.00,"externalFeeAmount":1.00,"cardFeeSummary":{"currency":"USD","collectedAmount":999999999999999.99}}],"page":{"totalElements":80,"totalPages":4}}', { headers: { 'content-type': 'application/json' } }); };
  const value = await api.transactions.list({ reference: 'FEE-41', status: 'MANUAL_INTERVENTION_REQUIRED' }); assert.equal(value.content[0].transactionId, 41); assert.equal(value.content[0].originTransactionId, 99); assert.equal(value.content[0].amount, '2.00'); assert.equal(value.content[0].cardFeeSummary.collectedAmount, '999999999999999.99'); assert.equal(value.page.totalElements, 80);
  await api.transactions.get(41); await api.transactions.timeline(41); await api.cardActivities.list({ page: 0, size: 20 }); assert.ok(calls.every(call => call.init.cache === 'no-store' && call.init.headers.Authorization === 'Bearer synthetic-admin')); assert.ok(calls[2].url.endsWith('/transactions/41/timeline'));
});
test('transaction and receipt reads preserve exact authorization/settlement major units and the review metadata', async t => {
  const previous = global.fetch;t.after(() => { global.fetch = previous; });const { api } = await load('lib/api.js');const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init });return new Response('{"payload":{"authorizedAmount":999999999999999.99,"settledAmount":0.00,"reportingOnly":true,"paymentAmountBasis":"AUTHORIZED","paymentReviewReason":null}}', { headers: { 'content-type': 'application/json' } }); };
  for (const read of [() => api.transactions.getReceipt(99), () => api.transactions.get(99)]) { const result = await read();assert.equal(result.payload.authorizedAmount, '999999999999999.99');assert.equal(result.payload.settledAmount, '0.00');assert.equal(result.payload.reportingOnly, true); }
  assert.ok(calls.every(call => !call.init.method && call.init.cache === 'no-store'));
});

async function transactionPage(t, options = {}) {
  const state = { params: new URLSearchParams(options.query || ''), reads: [], timelines: [], receipts: [], listQueries: [], toasts: [] }, noop = async () => [];
  const api = { payoutFailover: { capabilities: async () => ({}) }, transactions: {
    list: async query => { state.listQueries.push(new URLSearchParams(query)); return { content: [parent, fee], page: { totalElements: 80, totalPages: 4 } }; },
    get: async id => { state.reads.push(String(id)); return options.get ? options.get(String(id)) : { ...(String(id) === '99' ? parent : fee) }; },
    timeline: async id => { state.timelines.push(String(id)); return { transactionId: Number(id), reference: String(id) === '99' ? parent.reference : fee.reference, originTransactionId: String(id) === '41' ? 99 : null, timeline: [{ type: 'RELATED_CARD_TRANSACTION', payload: { originTransactionId: 99 } }] }; },
    getReceipt: async id => { state.receipts.push(String(id)); return options.receipt ? options.receipt(String(id)) : null; }
  }, accounts: { list: noop }, auditLogs: { list: noop }, paymentMethods: { options: noop }, paymentProviders: { list: noop }, paymentMethodPaymentProviders: { options: noop }, billProducts: { options: noop }, billProviders: { list: noop } };
  const components = Object.fromEntries(['ResponsiveTable', 'TransactionStatusBadge', 'transactions/ProviderEndpoint', 'TableCell', 'resellers/TransactionInspector', 'osmose/TransactionPanel'].map(name => ['@/components/' + name, { __esModule: true, default: name, TableCellLines: 'lines' }]));
  const dict = (await copy).anchorFeeCopy.en;
  const view = await mountComponent(path.join(root, 'app/(dashboard)/dashboard/transactions/page.js'), { modules: { ...components,
    '@/components/anchor-fees/Common': { useFeeText: () => ({ text: key => dict[key] || key, locale: 'en' }) }, '@/lib/api': { api },
    '@/contexts/AuthContext': { useAuth: () => ({ session: null, enableRegulatorMode: false }) }, '@/contexts/ToastContext': { useToast: () => ({ pushToast: value => state.toasts.push(value) }) },
    'next/navigation': { useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => state.params },
    '@/components/DataTable': { DataTable: 'data-table' }, '@/components/CatalogSelect': { CatalogSelect: 'select' }, '@/components/anchor-fees/CardFeeRecovery': { __esModule: true, default: 'risk' },
    '@/components/cards/CardFundingCheck': { __esModule: true, default: 'funding' }, '@/components/regideso/PaymentCheck': { __esModule: true, default: 'regideso' }, '@/lib/regideso': { isRegidesoPayment: () => false },
    '@/components/RegulatorPresentation': { PresentationLink: 'a', PresentationSelect: 'select', NonRegulatorContent: 'normal', RegulatorRecord: 'record', RegulatorField: 'field' },
    '@/lib/regulator-presentation': { regulatorVisibleFields: rows => rows, isRegulatorRestrictedRecord: () => false }, '@/lib/payout-failover': { payoutCapabilities: () => ({}) }, '@/lib/payout-manual-retry': { manualRetryCandidate: () => false, manualRetryHref: () => '' }, '@/lib/manual-tv': { tvCompletionExpiration: () => null }, '@/lib/payment-method-labels': { paymentMethodAdminLabel: () => '', paymentMethodRouteAdminLabel: () => '' }
  } }); t.after(() => view.unmount()); await view.flush();
  return { view, state, selected: () => view.nodes().find(node => node.type === 'transaction-fees')?.props.transaction };
}
test('transaction lists preserve fee rows and counts while detail links open the fee itself', async t => {
  const f = await transactionPage(t, { query: 'transactionId=41&view=details' }); assert.equal(f.selected().transactionId, 41); assert.equal(f.selected().originTransactionId, 99); assert.ok(f.state.reads.every(id => id === '41')); assert.ok(f.state.receipts.every(id => id === '41'));
  const table = f.view.nodes().find(node => node.type === 'data-table').props; assert.deepEqual(table.rows.map(row => row.transactionId), [99, 41]); assert.equal(table.totalElements, 80); assert.equal(table.totalPages, 4);
  assert.equal(table.columns.find(column => column.key === 'amount').render(fee).props.children[0].props.transaction.transactionId, 41);
});
test('completed authorization details retain local status and saved principal with separate provider reporting', async t => {
  const legacy = { ...completedPurchase, amount: '49.99' };
  const f = await transactionPage(t, { query: 'transactionId=99&view=details', get: () => legacy });
  const notice = f.view.nodes().find(node => node.type === 'card-payment-details'); assert.equal(notice.props.transaction.transactionId, 99); assert.equal(notice.props.payload, paymentPayload);
  const grid = f.view.nodes().find(node => node.type?.name === 'DetailGrid' && node.props.rows.some(row => row.label === 'Transaction ID')); const values = Object.fromEntries(grid.props.rows.map(row => [row.label, row.value]));
  assert.equal(values.Amount, '49.99 USD'); assert.equal(values.Status, 'COMPLETED'); assert.equal(values['Gross amount'], '50.00 USD'); assert.equal(values['Settlement amount'], '50.00 USD'); assert.equal(values['Merchant requested amount'], undefined);
  assert.equal(f.selected().receipt.payload.authorizedAmount, '50.00'); assert.equal(f.selected().cardFeeSummary.collectedAmount, '2.00');
});
test('switching a detail link to its timeline opens the same fee timeline, then an explicit origin link opens the original', async t => {
  const f = await transactionPage(t, { query: 'transactionId=41&view=details' }); assert.equal(f.state.timelines.length, 0);
  f.state.params = new URLSearchParams('transactionId=41&view=timeline'); await f.view.flush(); assert.deepEqual(f.state.timelines, ['41']); assert.equal(f.selected().transactionId, 41);
  f.state.params = new URLSearchParams('transactionId=99&view=timeline'); await f.view.flush(); assert.deepEqual(f.state.timelines, ['41', '99']); assert.equal(f.selected().transactionId, 99);
});
test('a backend redirect to the parent is rejected and a late older detail cannot replace a newer selected fee', async t => {
  const wrong = await transactionPage(t, { query: 'transactionId=41&view=details', get: async () => parent }); assert.equal(wrong.selected(), undefined); assert.match(wrong.view.text(), /different transaction/);
  let release; const race = await transactionPage(t, { query: 'transactionId=41&view=details', get: id => id === '41' ? new Promise(resolve => { release = resolve; }) : Promise.resolve({ ...fee, transactionId: 42, reference: 'FEE-42' }) });
  race.state.params = new URLSearchParams('transactionId=42&view=details'); await race.view.flush(); assert.equal(race.selected().transactionId, 42); release(fee); await race.view.flush(); assert.equal(race.selected().transactionId, 42);
});
test('card activities expose their own fee amount/status and separate links while retaining server counts', async t => {
  const h = await report, dict = (await copy).anchorFeeCopy.en, activity = { id: 8, cardId: 7, transactionId: 41, originTransactionId: 99, action: 'CARD_SERVICE_FEE', status: 'MANUAL_INTERVENTION_REQUIRED', amount: '2.00', currency: 'USD', note: 'Purchase fee' };
  const view = await mountComponent(path.join(root, 'app/(dashboard)/dashboard/cards/card-activities/page.js'), { modules: { '@/lib/api': { api: { cardActivities: { list: async () => ({ content: [activity], page: { totalElements: 81, totalPages: 5 } }) } } }, '@/lib/card-fee-reporting': h, '@/components/anchor-fees/Common': { useFeeText: () => ({ text: key => dict[key] || key, locale: 'en' }), TransactionLink: 'tx-link' }, '@/components/anchor-fees/TransactionFees': { CardFeeAccountingStatus: 'fee-status' }, '@/contexts/AuthContext': { useAuth: () => ({ enableRegulatorMode: false }) }, '@/lib/regulator-presentation': { regulatorVisibleFields: rows => rows }, '@/components/RegulatorPresentation': { PresentationLink: 'a' }, '@/components/DataTable': { DataTable: 'data-table' } } }); t.after(() => view.unmount()); await view.flush();
  const table = view.nodes().find(node => node.type === 'data-table').props, column = key => table.columns.find(row => row.key === key); assert.equal(table.totalElements, 81); assert.equal(column('amount').render(activity), '2.00 USD'); assert.equal(column('status').render(activity).props.status, 'MANUAL_INTERVENTION_REQUIRED'); assert.equal(column('transactionId').render(activity).props.id, 41); assert.equal(column('originTransactionId').render(activity).props.id, 99); assert.equal(table.rows.length, 1);
});
test('French fee reporting labels all new fields and keeps status and money meanings', async t => {
  const view = await panel(t, 'TransactionFees', { transaction: parent }, 'CardFeeSummary', 'fr'); assert.match(view.text(), /Frais de carte encaissés2,00 USD/);
  const dictionaries = (await copy).anchorFeeCopy; for (const key of Object.keys(dictionaries.en).filter(key => key.startsWith('report'))) assert.ok(dictionaries.fr[key], key);
});

test('completed fee recovery evidence links the collecting payment without overriding local status or its original allocation', async () => {
  const h = await report, original = JSON.stringify(recoveredFee), result = h.cardFeeRecoveryPayment(recoveredFee);
  assert.equal(result.transactionId, 700); assert.equal(result.accountingTransactionId, 700); assert.equal(result.providerOutcomePending, true); assert.equal(result.providerStatus, 'REVIEW_REQUIRED');
  const row = { ...parent.cardFees[0], recoveryTransactionId: 700, recognizedRevenueAmount: '0.00' }; assert.equal(h.cardFeeRecoveryPayment(row).transactionId, 700);
  for (const status of ['MANUAL_INTERVENTION_REQUIRED', 'PROCESSING', 'FAILED', 'CANCELED']) assert.equal(h.cardFeeRecoveryPayment({ ...recoveredFee, status }), null);
  assert.equal(h.cardFeeRecoveryPayment({ ...recoveredFee, action: 'CARD_FEE_RECOVERY' }), null); assert.equal(h.cardFeeRecoveryPayment({ ...recoveredFee, currency: 'CDF' }), null);
  assert.equal(h.cardFeeRecoveryPayment({ ...recoveredFee, recoveryTransactionId: 701 }), null); assert.equal(h.cardFeeRecoveryPayment({ ...row, recoveryTransactionId: 9007199254740992 }), null);
  for (const value of [0, -1, null, 'TX700', '700?amount=2', '9223372036854775807']) assert.equal(h.cardRecoveryTransactionId(value), null);
  assert.equal(JSON.stringify(recoveredFee), original);
});

test('English and French recovery details distinguish a completed fee from its pending native attempt', async t => {
  for (const locale of ['en', 'fr']) {
    const view = await panel(t, 'TransactionFees', { fee: recoveredFee }, 'CardFeeRecoveryPayment', locale);
    assert.match(view.text(), locale === 'en' ? /Paid through recovery/ : /Payé par recouvrement/); assert.match(view.text(), locale === 'en' ? /already paid; do not collect it again/ : /déjà payés ; ne les prélevez pas à nouveau/);
    const links = view.nodes().filter(node => node.type?.name === 'TransactionLink'); assert.deepEqual(links.map(node => node.props.id), [700, 700]); assert.equal(links[0].props.label, 'RECOVERY-700');
    assert.match(view.text(), locale === 'en' ? /not additional revenue/ : /pas un revenu supplémentaire/); assert.equal(view.nodes().filter(node => node.type === 'form').length, 0);
  }
});

test('late native success or failure never changes the paid fee status and only extra collection exposes reimbursement review', async t => {
  const props = { fee: recoveredFee, payload: { ...recoveryPayload, providerOutcomePending: false, providerChargeStatus: 'COMPLETED', additionalProviderCollectionRequiresReview: true } };
  const view = await panel(t, 'TransactionFees', props, 'CardFeeRecoveryPayment'); assert.match(view.text(), /This fee remains paid/);
  assert.ok(view.nodes().some(node => node.type === 'a' && node.props.href === '/dashboard/cards/fee-recoveries?tab=reimbursements')); assert.equal(view.nodes().filter(node => node.type === 'button' || node.type === 'form').length, 0);
  props.payload = { ...recoveryPayload, providerOutcomePending: false, providerChargeStatus: 'FAILED' }; await view.flush(); assert.match(view.text(), /Paid through recovery/); assert.doesNotMatch(view.text(), /Additional provider collection needs review/); assert.equal(props.fee.status, 'COMPLETED');
  const feeView = await panel(t, 'TransactionFees', { transaction: recoveredFee, payload: props.payload }); assert.equal(feeView.nodes().find(node => node.type?.name === 'CardFeeAccountingStatus').props.status, 'COMPLETED');
});

test('parent fee tables retain zero recognized revenue for recovery-paid entries and use the server rollup once', async t => {
  const row = { ...parent.cardFees[0], recoveryTransactionId: 700, recognizedRevenueAmount: '0.00' }, tx = { ...parent, cardFees: [row] };
  const view = await panel(t, 'TransactionFees', { transaction: tx }); assert.equal(view.nodes().find(node => node.type?.name === 'CardFeeRecoveryPayment').props.fee, row);
  const cells = view.nodes().filter(node => node.type === 'td'); assert.equal(cells[4].props.children, '0.00 USD'); assert.equal(view.nodes().find(node => node.type?.name === 'CardFeeSummary').props.transaction.cardFeeSummary, summary);
  const compact = await panel(t, 'TransactionFees', { fee: row, compact: true }, 'CardFeeRecoveryPayment'); assert.match(compact.text(), /Paid through recovery/); assert.equal(compact.nodes().find(node => node.type?.name === 'TransactionLink').props.id, 700);
  assert.equal(tx.cardFeeSummary.collectedAmount, '2.00'); assert.equal(tx.cardFeeSummary.fondekaRevenueAmount, '1.00'); assert.equal(row.amount, '2.00'); assert.equal(row.providerCostAmount, '1.00');
});

test('fee details consume the separately loaded recovery receipt and retain their own completed transaction and gross amount', async t => {
  const f = await transactionPage(t, { query: 'transactionId=41&view=details', get: () => ({ ...fee, status: 'COMPLETED' }), receipt: () => recoveredFee.receipt });
  const feePanel = f.view.nodes().find(node => node.type === 'transaction-fees'); assert.equal(feePanel.props.transaction.transactionId, 41); assert.equal(feePanel.props.transaction.status, 'COMPLETED'); assert.equal(feePanel.props.payload, recoveryPayload);
  const grid = f.view.nodes().find(node => node.type?.name === 'DetailGrid' && node.props.rows.some(row => row.label === 'Transaction ID')); const values = Object.fromEntries(grid.props.rows.map(row => [row.label, row.value])); assert.equal(values.Status, 'COMPLETED'); assert.equal(values['Fee amount'], '2.00 USD'); assert.equal(f.selected().internalFeeAmount, '1.00');
});

test('the recovery-completion timeline links the actual collecting transaction and creates no provider exchange or collection action', async t => {
  const event = { providerName: 'FONDEKA', operation: 'CARD_FEE_COMPLETED_BY_RECOVERY', status: 'COMPLETED', payload: recoveryPayload };
  for (const locale of ['en', 'fr']) {
    const view = await panel(t, 'TimelineEvent', { event }, 'default', locale); assert.match(view.text(), locale === 'en' ? /Paid through recovery/ : /Payé par recouvrement/); assert.equal(view.nodes().find(node => node.type?.name === 'TransactionLink').props.id, 700); assert.equal(view.nodes().filter(node => node.type === 'button' || node.type === 'form').length, 0);
  }
  const unrelated = await panel(t, 'TimelineEvent', { event: { ...event, providerName: 'ANCHOR' } }); assert.equal(unrelated.nodes().length, 0);
});

test('admin transaction, timeline and receipt reads preserve recovery IDs without rounding or inferring another ledger entry', async t => {
  const original = global.fetch; t.after(() => { global.fetch = original; }); const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token'); const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); return new Response('{"status":"COMPLETED","recoveryTransactionId":9223372036854775807,"payload":{"collectionMethod":"CUSTOMER_RECOVERY","recoveryTransactionId":700,"accountingTransactionId":700,"providerOutcomePending":true,"additionalProviderCollectionRequiresReview":true}}', { headers: { 'content-type': 'application/json' } }); };
  for (const read of [() => api.transactions.get(41), () => api.transactions.timeline(41), () => api.transactions.getReceipt(41)]) {
    const row = await read(); assert.equal(row.recoveryTransactionId, '9223372036854775807'); assert.equal(row.payload.recoveryTransactionId, '700'); assert.equal(row.payload.accountingTransactionId, '700'); assert.equal(row.status, 'COMPLETED'); assert.equal(row.payload.providerOutcomePending, true);
  }
  assert.ok(calls.every(call => !call.init.method && call.init.cache === 'no-store'));
});

test('card-fee revenue uses backend recognition and keeps nullable persisted results separate from the quote', async () => {
  const h = await report, tx = { ...recoveredFee, internalFeeAmount: '3.04', usdInternalFeeAmount: '3.04', recognizedCardFeeRevenueUsd: '0.00', cardFeeRecognizedAmountUsd: '0.00', cardFeeRecognizedRevenueUsd: '0.00' }, original = JSON.stringify(tx);
  assert.deepEqual(h.cardFeeRevenueReporting(tx), { revenueUsd: '0.00', persistedAmountUsd: '0.00', persistedRevenueUsd: '0.00' }); assert.equal(h.cardFeeTransactionRevenue(tx).internalFeeRevenueUsd, '0.00'); assert.equal(h.cardFeeTransactionRevenue(tx).totalRevenueUsd, '0.00');
  assert.deepEqual(h.cardFeeRevenueReporting({ ...tx, recognizedCardFeeRevenueUsd: '3.04', cardFeeRecognizedAmountUsd: null, cardFeeRecognizedRevenueUsd: undefined }), { revenueUsd: '3.04', persistedAmountUsd: null, persistedRevenueUsd: null });
  assert.equal(h.cardFeeRevenueReporting({ ...tx, action: 'FUND_CARD' }), null); assert.equal(h.cardFeeTransactionRevenue({ ...tx, action: 'FUND_CARD' }), null); assert.equal(JSON.stringify(tx), original);
});

test('one recovery owns revenue while the completed original, later duplicate and pending attempts contribute no additional card-fee income', async () => {
  const h = await report, owned = { action: 'CARD_FEE_RECOVERY', status: 'COMPLETED', recognizedCardFeeRevenueUsd: '3.04', cardFeeRecognizedAmountUsd: '6.69', cardFeeRecognizedRevenueUsd: '3.04', commissionAmount: '3.04', usdCommissionAmount: '3.04' };
  const duplicate = { action: 'CARD_SERVICE_FEE', status: 'COMPLETED', recognizedCardFeeRevenueUsd: '0', cardFeeRecognizedAmountUsd: '0', cardFeeRecognizedRevenueUsd: '0', usdInternalFeeAmount: '3.04', grossAmount: '6.69', cardFees: [{ recognizedRevenueAmount: '500' }], cardFeeSummary: { fondekaRevenueAmount: '500' } };
  assert.equal(h.cardFeeTransactionRevenue(owned).commissionRevenueUsd, '3.04'); assert.equal(h.cardFeeTransactionRevenue(owned).totalRevenueUsd, '3.04'); assert.equal(h.cardFeeTransactionRevenue(duplicate).totalRevenueUsd, '0.00');
  for (const status of ['PROCESSING', 'FAILED', 'MANUAL_INTERVENTION_REQUIRED']) assert.equal(h.cardFeeTransactionRevenue({ ...duplicate, status }).internalFeeRevenueUsd, '0');
  assert.equal(duplicate.usdInternalFeeAmount, '3.04'); assert.equal(owned.usdCommissionAmount, '3.04');
});

test('customer recovery preserves processing fees and consolidated FX as separate income using exact USD sums', async () => {
  const h = await report, row = { action: 'CARD_FEE_RECOVERY', recognizedCardFeeRevenueUsd: '3.04', usdInternalFeeAmount: '0.10', usdCommissionAmount: '9.99', usdFxMarginAmount: '99', fxMarginBreakdown: { consolidatedUsdMarginAmount: '0.20' }, usdLoanInterestRevenueAmount: '0.01' };
  const result = h.cardFeeTransactionRevenue(row); assert.equal(result.internalFeeRevenueUsd, '0.10'); assert.equal(result.commissionRevenueUsd, '3.04'); assert.equal(result.fxRevenueUsd, '0.20'); assert.equal(result.totalRevenueUsd, '3.35');
  assert.equal(h.cardFeeTransactionRevenue({ ...row, recognizedCardFeeRevenueUsd: '999999999999999.99', usdInternalFeeAmount: '0.01', fxMarginBreakdown: null, usdFxMarginAmount: '0', usdLoanInterestRevenueAmount: '0' }).totalRevenueUsd, '1000000000000000.00');
});

test('missing or malformed recognition never falls back to original fees or commissions and leaves totals unavailable', async () => {
  const h = await report;
  for (const action of ['CARD_SERVICE_FEE', 'CARD_FEE_RECOVERY']) for (const value of [undefined, null, '', 'bad', '-1.00', [3.04], true, Number.MAX_SAFE_INTEGER + 2]) {
    const tx = { action, recognizedCardFeeRevenueUsd: value, usdInternalFeeAmount: '999', usdCommissionAmount: '999', usdFxMarginAmount: '1' };
    assert.equal(h.cardFeeRevenueReporting(tx).revenueUsd, null); assert.equal(h.cardFeeTransactionRevenue(tx).totalRevenueUsd, null);
  }
});

test('recognized revenue and persisted snapshots display USD major units with English/French explanations', async t => {
  for (const locale of ['en', 'fr']) {
    const tx = { ...fee, status: 'COMPLETED', recognizedCardFeeRevenueUsd: '3.04', cardFeeRecognizedAmountUsd: '6.69', cardFeeRecognizedRevenueUsd: '3.04' }, props = { transaction: tx };
    const view = await panel(t, 'TransactionFees', props, 'CardFeeRevenue', locale); assert.match(view.text(), locale === 'en' ? /3.04 USD/ : /3,04 USD/); assert.match(view.text(), locale === 'en' ? /6.69 USD/ : /6,69 USD/);
    props.transaction = { ...tx, recognizedCardFeeRevenueUsd: '0.00', cardFeeRecognizedAmountUsd: null, cardFeeRecognizedRevenueUsd: null }; await view.flush(); assert.match(view.text(), locale === 'en' ? /0.00 USD/ : /0,00 USD/); assert.match(view.text(), locale === 'en' ? /Persisted recognition is not available/ : /comptabilisation enregistrée est indisponible/);
    assert.equal(view.nodes().filter(node => node.type === 'button' || node.type === 'form').length, 0);
  }
});

test('transaction revenue details replace fee quotes with recognized income and retain original pricing labels', async t => {
  const tx = { ...fee, status: 'COMPLETED', amount: '6.69', grossAmount: '6.69', internalFeeAmount: '3.04', usdInternalFeeAmount: '3.04', recognizedCardFeeRevenueUsd: '0.00', cardFeeRecognizedAmountUsd: '0.00', cardFeeRecognizedRevenueUsd: '0.00' };
  const f = await transactionPage(t, { query: 'transactionId=41&view=details', get: () => tx });
  const grids = f.view.nodes().filter(node => node.type?.name === 'DetailGrid'); const revenue = grids.find(node => node.props.rows.some(row => row.label === 'Recognized card-fee revenue (USD)')); const values = Object.fromEntries(revenue.props.rows.map(row => [row.label, row.value]));
  assert.equal(values['Recognized card-fee revenue (USD)'], '0.00 USD'); assert.equal(values['Total revenue'], '0.00 USD');
  const quote = grids.find(node => node.props.rows.some(row => row.label === 'Transaction ID')); assert.equal(quote.props.rows.find(row => row.label === 'Quoted internal fee').value, '3.04 USD'); assert.equal(f.selected().internalFeeAmount, '3.04');
});

test('customer recovery detail revenue retains collection processing fees without adding the quoted card-fee commission twice', async t => {
  const tx = { ...fee, action: 'CARD_FEE_RECOVERY', status: 'COMPLETED', usdInternalFeeAmount: '0.25', usdCommissionAmount: '30.40', usdFxMarginAmount: '0.10', recognizedCardFeeRevenueUsd: '3.04' };
  const f = await transactionPage(t, { query: 'transactionId=41&view=details', get: () => tx }); const grid = f.view.nodes().find(node => node.type?.name === 'DetailGrid' && node.props.rows.some(row => row.label === 'Collection processing fee revenue'));
  const values = Object.fromEntries(grid.props.rows.map(row => [row.label, row.value])); assert.equal(values['Recognized card-fee revenue (USD)'], '3.04 USD'); assert.equal(values['Collection processing fee revenue'], '0.25 USD'); assert.equal(values['Total revenue'], '3.39 USD');
});

test('recognition API fields preserve large exact decimals, nullable snapshots and explicit zeros', async t => {
  const original = global.fetch; t.after(() => { global.fetch = original; }); const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token');
  global.fetch = async () => new Response('{"recognizedCardFeeRevenueUsd":999999999999999.99,"cardFeeRecognizedAmountUsd":null,"cardFeeRecognizedRevenueUsd":0.00,"usdCommissionAmount":3.04,"usdFxMarginAmount":0.10}', { headers: { 'content-type': 'application/json' } });
  const row = await api.transactions.get(41); assert.equal(row.recognizedCardFeeRevenueUsd, '999999999999999.99'); assert.equal(row.cardFeeRecognizedAmountUsd, null); assert.equal(row.cardFeeRecognizedRevenueUsd, '0.00'); assert.equal(row.usdCommissionAmount, '3.04'); assert.equal(row.usdFxMarginAmount, '0.10');
});

test('completed purchase uses its fee summary exactly once, including recovered fee revenue', async () => {
  const h = await report;
  const purchase = { action: 'CARD_ONLINE_PAYMENT', status: 'COMPLETED', currency: 'USD',
    usdInternalFeeAmount: '0.30', usdCommissionAmount: '0.10', usdFxMarginAmount: '0.05',
    cardFeeSummary: { currency: 'USD', fondekaRevenueAmount: '2.30', pendingAmount: '2.20' },
    cardFees: [{ recognizedCardFeeRevenueUsd: '1.00' }, { recognizedCardFeeRevenueUsd: '1.00' }] };
  const result = h.cardFeeTransactionRevenue(purchase);
  assert.equal(result.cardPurchase, true);
  assert.equal(result.internalFeeRevenueUsd, '2.30');
  assert.equal(result.totalRevenueUsd, '2.45');
  assert.equal(h.cardFeeTransactionRevenue({ ...purchase, cardFeeSummary: undefined }), null);
  assert.equal(h.cardFeeTransactionRevenue({ ...purchase, status: 'FAILED' }), null);
  assert.equal(h.cardFeeTransactionRevenue({ ...purchase, currency: 'CDF' }), null);
});
