const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const helpers = import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(__dirname, '../lib/profitability-reports.js'), 'utf8')).toString('base64')}`);
const now = new Date('2026-11-30T12:00:00Z');
const base = { mode: 'month', month: '2026-01', language: 'en', timeZone: 'UTC', format: 'PDF', comparisonMode: 'PREVIOUS_PERIOD' };

test('all requested date/month/year/range choices become frozen calendar criteria', async () => {
  const h = await helpers;
  assert.equal(h.reportRequest(base, now).month, '2026-01');
  assert.equal(h.reportRequest({ ...base, month: '2026-03' }, now).month, '2026-03');
  for (const [mode, extra, expected] of [
    ['date', { date: '2026-03-29' }, { from: '2026-03-29', to: '2026-03-29' }],
    ['range', { from: '2026-01-15', to: '2026-03-20' }, { from: '2026-01-15', to: '2026-03-20' }],
    ['year', { year: '2024' }, { from: '2024-01-01', to: '2024-12-31' }],
    ['thisMonth', {}, { month: '2026-11' }], ['lastMonth', {}, { month: '2026-10' }],
    ['thisYear', {}, { from: '2026-01-01', to: '2026-11-30' }],
    ['lastYear', {}, { from: '2025-01-01', to: '2025-12-31' }]
  ]) {
    const request = h.reportRequest({ ...base, ...extra, mode }, now);
    assert.deepEqual(Object.fromEntries(Object.keys(expected).map(key => [key, request[key]])), expected); assert.equal(request.mode, undefined);
  }
  assert.equal(h.reportRequest({ ...base, mode: 'thisMonth', timeZone: 'Africa/Lubumbashi' }, new Date('2026-11-30T23:30:00Z')).month, '2026-12');
});

test('invalid dates, future periods, duplicate rates and outsize windows fail before sending', async () => {
  const h = await helpers;
  for (const extra of [{ month: '2026-13' }, { month: '2026-12' }, { mode: 'date', date: '2026-02-29' }, { mode: 'range', from: '2026-03-01', to: '2026-01-01' },
    { mode: 'range', from: '2024-01-01', to: '2026-01-01' }, { timeZone: 'Mars/Test' }, { format: 'HTML' },
    { expenseFxRates: [{ month: '2026-01', currency: 'CDF', usdPerUnit: '0' }] },
    { expenseFxRates: [{ month: '2026-01', currency: 'CDF', usdPerUnit: '0.001' }, { month: '2026-01', currency: 'cdf', usdPerUnit: '0.002' }] }])
    assert.throws(() => h.reportRequest({ ...base, ...extra }, now));
});

test('conversion evidence stays decimal and stable; recovery keeps the original period after rollover', async () => {
  const h = await helpers;
  const request = h.reportRequest({ ...base, mode: 'thisMonth', expenseFxRates: [{ month: '2026-11', currency: 'cdf', usdPerUnit: '0.000123456789', source: 'Closing monthly rate' }] }, now);
  assert.equal(request.expenseFxRates[0].usdPerUnit, '0.000123456789'); assert.equal(request.expenseFxRates[0].currency, 'CDF');
  const intent = { actor: '1', key: 'ba3b198c-e3aa-423d-83e7-4235d4bdad63', request };
  assert.equal(h.readReportIntent(JSON.stringify(intent), 1).request.month, '2026-11');
  assert.equal(h.readReportIntent(JSON.stringify(intent), 2), null);
});

test('money formatting preserves exact cents beyond JS safe integer and unknown never becomes zero', async () => {
  const h = await helpers;
  assert.equal(h.formatMoney('9007199254740993.17'), '9,007,199,254,740,993.17');
  assert.match(h.formatMoney('-1234.56', 'fr'), /^-1\s234,56$/);
  assert.equal(h.formatMoney(null), 'Not confirmed'); assert.equal(h.formatMoney('0.00'), '0.00');
  assert.equal(h.formatMoney('Infinity'), '-');
});

test('downloads require completed status, HTTPS and both report and signed-link lifetime', async () => {
  const h = await helpers; const at = now.getTime();
  const job = { status: 'COMPLETED', downloadUrl: 'https://files.example/report.csv?signature=test', expiresAt: new Date(at + 86400000).toISOString(), downloadUrlExpiresAt: new Date(at + 60000).toISOString() };
  assert.equal(h.reportDownload(job, at), job.downloadUrl);
  for (const extra of [{ status: 'PROCESSING' }, { downloadUrl: 'javascript:alert(1)' }, { downloadUrl: 'http://files.example/x' }, { downloadUrl: 'https://user:pass@files.example/x' }, { expiresAt: now.toISOString() }, { downloadUrlExpiresAt: now.toISOString() }]) assert.equal(h.reportDownload({ ...job, ...extra }, at), null);
});
