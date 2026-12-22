const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { compileComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import('data:text/javascript;base64,' + Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64'));
const money = load('lib/card-fee-reporting.js'), copy = load('lib/anchor-fee-copy.js');
const fees = Promise.all([compileComponent(path.join(root, 'lib/anchor-fee-collection.js')), load('lib/profitability-reports.js')]).then(([factory, reports]) => factory(React, { '@/lib/profitability-reports': reports }));
const components = compileComponent(path.join(root, 'components/anchor-fees/TransactionFees.js'));
const common = compileComponent(path.join(root, 'components/anchor-fees/Common.js'));
const preview = {
  locale: 'fr', hypothetical: true, notificationSubject: 'Votre carte est en pause',
  notificationMessage: 'Ouvrez votre carte dans l’application pour payer le montant restant.',
  feeItem: { reason: 'INSUFFICIENT_FUNDS_DECLINE', explanation: 'Le 22 décembre 2026, votre paiement chez EXEMPLE a été refusé. Il reste une pénalité de 1 USD à payer pour ce refus. Une fois cette pénalité payée, votre carte sera automatiquement réactivée.', amount: '1.00', currency: 'USD' }
};
const fee = { action: 'CARD_SERVICE_FEE', service: 'CARD', transactionId: 41, reference: 'FEE-41', status: 'INITIATED', currency: 'USD', amount: '0.00', grossAmount: '1.00', internalFeeAmount: '0.50', externalFeeAmount: '0.50', recognizedCardFeeRevenueUsd: '0.00', customerPaymentRecoveryPreview: preview };
async function render(transaction, locale = 'en') {
  const [factory, commonFactory, reports, allocations, dictionaries] = await Promise.all([components, common, money, fees, copy]);
  const modules = {
    '@/lib/anchor-fee-collection': allocations, '@/lib/card-fee-reporting': reports,
    '@/contexts/LocaleContext': { useLocale: () => ({ locale, t: key => dictionaries.anchorFeeCopy[locale][key.replace('anchorFees.', '')] || key }) },
    '@/components/RegulatorPresentation': { PresentationLink: 'a' },
    './anchor-fees.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) }
  };
  const Component = factory(React, { ...modules, './Common': commonFactory(React, modules) }).default;
  return renderToStaticMarkup(React.createElement(Component, { transaction }));
}
test('fee details show the exact customer explanation and notification in the customer language', async () => {
  const before = JSON.stringify(fee), html = await render(fee);
  for (const text of ['Customer-payment preview', 'Awaiting collection', preview.feeItem.explanation, preview.notificationSubject, preview.notificationMessage, 'Original assessed amount', '1.00 USD']) assert.ok(html.includes(text), text);
  assert.match(html, /lang="fr"/);
  assert.match(html, /does not confirm that the card was paused or a notification was sent/);
  assert.equal(JSON.stringify(fee), before);
});
test('French dashboard labels preserve the original English customer wording', async () => {
  const english = { ...preview, locale: 'en', notificationSubject: 'Your card is paused', notificationMessage: 'Open your card to pay.', feeItem: { ...preview.feeItem, explanation: 'Your payment at EXAMPLE was declined. Pay the penalty to reactivate your card.' } };
  const html = await render({ ...fee, customerPaymentRecoveryPreview: english }, 'fr');
  for (const text of ['Aperçu du paiement demandé au client', 'À encaisser', english.feeItem.explanation, english.notificationSubject, english.notificationMessage, '1,00 USD']) assert.ok(html.includes(text), text);
  assert.match(html, /lang="en"/);
  assert.ok(!html.includes(preview.feeItem.explanation));
});
test('linked purchase fees each expose an expandable preview without changing amounts or revenue', async () => {
  const first = { transactionId: 41, reference: 'FEE-41', status: 'INITIATED', amount: '1.00', currency: 'USD', providerCostAmount: '0.50', fondekaFeeAmount: '0.50', recognizedRevenueAmount: '0.00', customerPaymentRecoveryPreview: preview };
  const second = { ...first, transactionId: 42, reference: 'FEE-42', customerPaymentRecoveryPreview: { ...preview, feeItem: { ...preview.feeItem, reason: 'MONTHLY_MAINTENANCE', explanation: 'Il reste 2 USD pour les frais mensuels de décembre.', amount: '2.00' } } };
  const transaction = { action: 'CARD_ONLINE_PAYMENT', transactionId: 99, currency: 'USD', status: 'COMPLETED', cardFees: [first, second], cardFeeSummary: { currency: 'USD', collectedAmount: '0.00', providerCostAmount: '0.00', fondekaRevenueAmount: '0.00', pendingAmount: '3.00', reviewAmount: '0.00' } };
  const before = JSON.stringify(transaction), html = await render(transaction);
  assert.equal((html.match(/<details class="customerPaymentPreview">/g) || []).length, 2);
  for (const text of [preview.feeItem.explanation, second.customerPaymentRecoveryPreview.feeItem.explanation, 'Customer-payment preview · FEE-41', 'Customer-payment preview · FEE-42', '3.00 USD']) assert.ok(html.includes(text), text);
  assert.equal(JSON.stringify(transaction), before);
});
test('a missing notification body is marked unavailable without inventing instructions', async () => {
  const html = await render({ ...fee, customerPaymentRecoveryPreview: { ...preview, notificationMessage: null } });
  assert.ok(html.includes(preview.feeItem.explanation)); assert.ok(html.includes(preview.notificationSubject));
  assert.match(html, /Notification text is not available for this fee/);
  assert.ok(!html.includes(preview.notificationMessage));
});
test('missing and unsupported previews never produce guessed customer messages', async () => {
  for (const value of [undefined, null, {}, [], { ...preview, hypothetical: false }, { ...preview, hypothetical: 'true' }, { ...preview, feeItem: null }, { ...preview, feeItem: { explanation: '  ' } }, { ...preview, feeItem: { explanation: 123 } }]) {
    const html = await render({ ...fee, customerPaymentRecoveryPreview: value });
    assert.ok(!html.includes('Customer-payment preview')); assert.ok(!html.includes(preview.notificationSubject));
  }
  const html = await render({ ...fee, action: 'CARD_FEE_RECOVERY' });
  assert.ok(!html.includes('Customer-payment preview'));
});
test('completed paid fees keep their status and zero recognized revenue beside a hypothetical preview', async () => {
  const paid = { ...fee, status: 'COMPLETED', recoveryTransactionId: 700 }, html = await render(paid);
  assert.match(html, /Paid through recovery/); assert.match(html, /Completed/);
  assert.match(html, /Customer-payment preview/); assert.match(html, /does not confirm/);
  assert.match(html, /Recognized card-fee revenue[^<]*<\/dt><dd>0.00 USD/);
  assert.equal(paid.status, 'COMPLETED'); assert.equal(paid.recognizedCardFeeRevenueUsd, '0.00');
});
test('customer text is escaped and multiline explanations retain their exact wording', async () => {
  const html = await render({ ...fee, customerPaymentRecoveryPreview: { ...preview, feeItem: { ...preview.feeItem, explanation: 'Payment at <script>alert(1)</script>\nKeep enough funds.' } } });
  assert.match(html, /Payment at &lt;script&gt;alert\(1\)&lt;\/script&gt;\nKeep enough funds\./);
  assert.ok(!html.includes('<script>'));
});
test('transaction list, detail and timeline reads preserve preview text and exact assessed decimals', async t => {
  const previous = global.fetch; t.after(() => { global.fetch = previous; });
  const { api } = await load('lib/api.js'); api.setAuthToken('synthetic-admin-token'); const calls = [];
  const source = JSON.stringify({ ...fee, customerPaymentRecoveryPreview: { ...preview, feeItem: { ...preview.feeItem, amount: '__EXACT_AMOUNT__' } } }).replace('"__EXACT_AMOUNT__"', '999999999999999.99');
  global.fetch = async (url, init) => { calls.push({ url, init }); return new Response(url.endsWith('/timeline') ? `{"transaction":${source}}` : url.includes('/transactions?') ? `{"content":[${source}]}` : source, { headers: { 'content-type': 'application/json' } }); };
  const list = await api.transactions.list({ page: 0 }), detail = await api.transactions.get(41), timeline = await api.transactions.timeline(41);
  for (const row of [list.content[0], detail, timeline.transaction]) {
    assert.equal(row.customerPaymentRecoveryPreview.feeItem.amount, '999999999999999.99');
    assert.equal(row.customerPaymentRecoveryPreview.feeItem.explanation, preview.feeItem.explanation);
    assert.equal(row.customerPaymentRecoveryPreview.notificationMessage, preview.notificationMessage);
    assert.equal(row.customerPaymentRecoveryPreview.hypothetical, true);
  }
  assert.equal(calls.length, 3); assert.ok(calls.every(({ init }) => (init.method || 'GET') === 'GET' && init.cache === 'no-store'));
});
