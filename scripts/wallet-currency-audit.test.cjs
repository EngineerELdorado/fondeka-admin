const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { compileComponent, mountComponent } = require('./helpers/component-harness.cjs');

const row = {
  transactionId: 42, internalReference: 'TX123', accountId: 7, accountReference: 'AC456',
  status: 'COMPLETED', action: 'PAY_TV_SUBSCRIPTION', service: 'BILL_PAYMENTS',
  amount: 10, currency: 'USD', fiatWalletCurrency: 'CDF', fiatWalletBalanceEffect: 'DEBIT',
  billingAmount: 0, billingCurrency: 'USD', expectedProviderCurrency: 'EUR',
  violationReasons: ['TRANSACTION_WALLET_CURRENCY_MISMATCH', 'INVALID_BILLING_AMOUNT']
};

async function audit(t, response) {
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/wallet-currency-audit/page.js'), {
    modules: {
      '@/lib/api': { api: { walletCurrencyAudit: { violations: async () => response } } },
      '@/components/DataTable': { DataTable: 'data-table' },
      '@/components/TableActions': { __esModule: true, default: 'div' },
      'next/link': { __esModule: true, default: 'a' },
      './page.module.css': { __esModule: true, default: {} }
    }
  });
  t.after(() => view.unmount());
  await view.flush();
  return { view, table: () => view.nodes().find(node => node.type === 'data-table').props };
}

test('fitting the audit table keeps both currency comparisons, reasons and review controls together', async t => {
  const { table } = await audit(t, [row]);
  const { fitTableColumns } = (await compileComponent(path.join(__dirname, '../lib/table-columns.js')))(React);
  for (const width of [20, 40, 55, 75]) {
    const columns = fitTableColumns(table().columns, width);
    const cells = Object.fromEntries(columns.map(col => [col.key, renderToStaticMarkup(col.render(row))]));
    assert.match(cells.internalReference, /transactionId=42.*TX123.*Completed/);
    assert.match(cells.amount, /10[.,]00 USD.*Wallet CDF.*Debit/);
    assert.match(cells.billingAmount, /0[.,]00 USD.*Expected EUR/);
    assert.match(cells.violationReasons, /Wallet currency mismatch.*Invalid billing amount/);
    assert.match(cells.reviewStatus, /Open.*View transaction.*View account.*Provider events.*Mark reviewed.*Ignore/);
  }
});

test('reason filters use the original codes and preserve server pagination for both response formats', async t => {
  const page = { totalElements: 41, totalPages: 3 };
  for (const meta of [page, { page }]) {
    const { view, table } = await audit(t, { content: [row, { transactionId: 43, violationReasons: [] }], ...meta });
    assert.equal(table().totalElements, 41);
    await view.click('Wallet currency mismatch');
    assert.deepEqual(table().rows, [row]);
    assert.equal(table().totalElements, null);
    assert.equal(table().totalPages, 3);
    assert.equal(table().canNext, true);
  }
});
