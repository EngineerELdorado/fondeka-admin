const path = require('node:path');
const React = require('react');
const harness = require('./component-harness.cjs');
let shared, dashboard;
async function dateFilterModules() {
  shared ||= harness.compileComponent(path.join(__dirname, '../../lib/date-filters.js')).then(load => load(React));
  dashboard ||= harness.compileComponent(path.join(__dirname, '../../lib/regulator-presentation.js')).then(load => load(React)).then(async policy => (await harness.compileComponent(path.join(__dirname, '../../lib/regulator-dashboard.js')))(React, { './regulator-presentation': policy }));
  return { '@/lib/regulator-dashboard': await dashboard, '@/lib/date-filters': await shared, '@/components/DateTimeFilter': { __esModule: true, default: 'date-time-filter' } };
}
// Parent-screen tests inspect the picker's public props; the actual date/time
// controls and serialization are exercised separately in date-filters.test.cjs.
async function mountComponent(file, options) {
  const common = await dateFilterModules();
  return harness.mountComponent(file, { ...options, modules: hooks => ({ ...common, ...(typeof options.modules === 'function' ? options.modules(hooks) : options.modules) }) });
}
module.exports = { ...harness, mountComponent, dateFilterModules };
