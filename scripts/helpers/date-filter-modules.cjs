const path = require('node:path');
const React = require('react');
const harness = require('./component-harness.cjs');
let shared;
async function dateFilterModules() {
  shared ||= harness.compileComponent(path.join(__dirname, '../../lib/date-filters.js')).then(load => load(React));
  return { '@/lib/date-filters': await shared, '@/components/DateTimeFilter': { __esModule: true, default: 'date-time-filter' } };
}
// Parent-screen tests inspect the picker's public props; the actual date/time
// controls and serialization are exercised separately in date-filters.test.cjs.
async function mountComponent(file, options) {
  const common = await dateFilterModules();
  return harness.mountComponent(file, { ...options, modules: hooks => ({ ...common, ...(typeof options.modules === 'function' ? options.modules(hooks) : options.modules) }) });
}
module.exports = { ...harness, mountComponent, dateFilterModules };
