const path = require('node:path');
const React = require('react');
const harness = require('./component-harness.cjs');
let shared, dashboard, anchorFees, cardReports;
async function dateFilterModules() {
  cardReports ||= harness.compileComponent(path.join(__dirname, '../../lib/card-fee-reporting.js')).then(load => load(React));
  shared ||= harness.compileComponent(path.join(__dirname, '../../lib/date-filters.js')).then(load => load(React));
  anchorFees ||= Promise.all([harness.compileComponent(path.join(__dirname, '../../lib/anchor-fee-collection.js')), harness.compileComponent(path.join(__dirname, '../../lib/profitability-reports.js'))]).then(([load, money]) => load(React, { '@/lib/profitability-reports': money(React) }));
  dashboard ||= harness.compileComponent(path.join(__dirname, '../../lib/regulator-presentation.js')).then(load => load(React)).then(async policy => (await harness.compileComponent(path.join(__dirname, '../../lib/regulator-dashboard.js')))(React, { './regulator-presentation': policy }));
  return { '@/components/cards/WithdrawalDispatchCheck': { __esModule: true, default: 'withdrawal-dispatch' }, '@/lib/card-fee-reporting': await cardReports, '@/components/anchor-fees/TransactionFees': { __esModule: true, default: 'transaction-fees', CardPaymentDetails: 'card-payment-details', CardFeeSummary: 'card-fee-summary', CardFeeAmount: 'card-fee-amount', OriginalCardTransaction: 'card-origin' }, '@/components/anchor-fees/Common': { useFeeText: () => ({ text: key => key, locale: 'en' }) }, '@/lib/anchor-fee-collection': await anchorFees, '@/components/anchor-fees/TimelineEvent': { __esModule: true, default: 'anchor-fee-event' }, '@/lib/regulator-dashboard': await dashboard, '@/lib/date-filters': await shared, '@/components/DateTimeFilter': { __esModule: true, default: 'date-time-filter' } };
}
// Parent-screen tests inspect the picker's public props; the actual date/time
// controls and serialization are exercised separately in date-filters.test.cjs.
async function mountComponent(file, options) {
  const common = await dateFilterModules();
  return harness.mountComponent(file, { ...options, modules: hooks => ({ ...common, ...(typeof options.modules === 'function' ? options.modules(hooks) : options.modules) }) });
}
module.exports = { ...harness, mountComponent, dateFilterModules };
