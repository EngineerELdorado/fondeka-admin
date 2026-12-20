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

async function transactionPage(t, options = {}) {
  const state = { params: new URLSearchParams(options.query || ''), reads: [], timelines: [], receipts: [], listQueries: [], toasts: [] }, noop = async () => [];
  const api = { payoutFailover: { capabilities: async () => ({}) }, transactions: {
    list: async query => { state.listQueries.push(new URLSearchParams(query)); return { content: [parent, fee], page: { totalElements: 80, totalPages: 4 } }; },
    get: async id => { state.reads.push(String(id)); return options.get ? options.get(String(id)) : { ...(String(id) === '99' ? parent : fee) }; },
    timeline: async id => { state.timelines.push(String(id)); return { transactionId: Number(id), reference: String(id) === '99' ? parent.reference : fee.reference, originTransactionId: String(id) === '41' ? 99 : null, timeline: [{ type: 'RELATED_CARD_TRANSACTION', payload: { originTransactionId: 99 } }] }; },
    getReceipt: async id => { state.receipts.push(String(id)); return null; }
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
