const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = file => import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, file), 'utf8')).toString('base64')}`);

test('settings categories and search preserve canonical flag keys and handle readable names', async () => {
  const h = await load('lib/feature-flags-workspace.js');
  for (const [key, category] of Object.entries({ 'business_api.bill_products.snel_goma.enabled': 'api', 'wallet.inter_transfer.enabled': 'payments', 'transactions.cross_border.enabled': 'payments', 'commerce.enabled': 'commerce', 'trusted_device_enforcement': 'security', 'savings.enabled': 'savings', 'crypto.enabled': 'crypto', 'service.crypto.enabled': 'crypto', 'outbox.dispatch.test': 'advanced', 'customer_service.enabled': 'general' })) assert.equal(h.featureFlagArea(key), category);
  assert.ok(h.matchesFeatureFlagSearch('SNEL Goma', 'business_api.bill_products.snel_goma.enabled'));
  assert.ok(h.matchesFeatureFlagSearch('épargne', 'Epargne'));
  assert.equal(h.matchesFeatureFlagView({ key: 'business_api.bill_products.snel_goma.enabled' }, { area: 'payments', query: '' }), false);
  assert.ok(h.featureFlagSectionVisible({ area: 'api', query: 'live payments' }, 'api', 'API settings', '', ['business_api.live_payments.enabled']));
  assert.equal(h.featureFlagSectionVisible({ area: 'security', query: '' }, 'api', 'API settings'), false);
});

async function fixture(t, { extraRows = [], locale = 'en', updateError = null } = {}) {
  const writes = [], rows = [{ key: 'business_api.bill_products.snel_goma.enabled', enabled: false }, { key: 'business_api.bill_products.canal_plus_rwanda.enabled', enabled: true }, { key: 'auto_refund', enabled: true }, { key: 'enableRegulatorMode', enabled: false }, ...extraRows];
  const view = await mountComponent(path.join(root, 'app/(dashboard)/dashboard/feature-flags/page.js'), { props: {}, modules: {
    '@/lib/api': { api: { featureFlags: { list: async () => rows, get: async key => rows.find(row => row.key === key), update: async (key, payload) => { writes.push([key, payload]); if (updateError) throw updateError; const row = rows.find(row => row.key === key); Object.assign(row, payload); return { ...row }; } }, cryptoProducts: { list: async () => [] } } },
    '@/contexts/LocaleContext': { useLocale: () => ({ locale, t: value => value }) }, '@/contexts/AuthContext': { useAuth: () => ({ session: { tokens: { accessToken: { payload: { 'cognito:groups': ['ADMIN'] } } } }, enableRegulatorMode: false }) },
    '@/components/CountrySelect': { CountrySelect: 'country-select' }, '@/components/RegulatorPresentation': { PresentationSelect: 'select', NonRegulatorContent: 'div', PresentationLink: 'a', RegulatorField: 'div' },
    '@/lib/regulator-presentation': { isRegulatorRestrictedService: () => false, isRegulatorRestrictedRecord: () => false },
    '@/components/BusinessApiLivePaymentsPanel': { __esModule: true, default: 'api-live-panel' }, '@/components/BusinessApiMobileMoneyCountriesPanel': { __esModule: true, default: 'api-countries-panel' },
    '@/components/resellers/CardVisibilityPanel': { __esModule: true, default: 'reseller-card-panel' }, '@/components/BillReceiptDocumentsPanel': { __esModule: true, default: 'receipt-panel', BILL_RECEIPT_DOCUMENT_FLAG_KEY: 'bill_payments.receipt_document.enabled' }, '@/components/SupportBrandingControl': { __esModule: true, default: 'support-branding-control' }, '@/components/CrossBorderActionsPanel': { InternationalTransactionsSettings: 'international-panel' },
    '@/lib/cross-border-policy': await load('lib/cross-border-policy.js'), '@/lib/feature-flags-workspace': await load('lib/feature-flags-workspace.js'), './feature-flags.module.css': { __esModule: true, default: new Proxy({}, { get: (_v, key) => key }) }
  } });
  t.after(() => view.unmount()); await view.flush();
  const search = async value => { view.nodes().find(node => node.type === 'input' && node.props.type === 'search').props.onChange({ target: { value } }); await view.flush(); };
  return { view, writes, search };
}

test('search filters generic rows without changing values or calling mutation endpoints', async t => {
  const f = await fixture(t); await f.search('snel goma');
  assert.match(f.view.text(), /Snel Goma|SNEL Goma/); assert.doesNotMatch(f.view.text(), /Canal\+ Rwanda · API opt-in/);
  assert.ok(f.view.nodes().some(node => node.props.role === 'switch' && node.props.checked === false));
  assert.deepEqual(f.writes, []);
  await f.view.click('Clear search'); assert.match(f.view.text(), /Canal\+ Rwanda · API opt-in/);
});

test('categories narrow the generic flag rows and no-result searches offer recovery', async t => {
  const f = await fixture(t);
  f.view.nodes().find(node => node.type === 'button' && node.props.children?.[0] === 'Business API').props.onClick(); await f.view.flush();
  const apiRows = f.view.nodes().filter(node => node.type === 'code').map(node => node.props.children);
  assert.ok(apiRows.includes('business_api.bill_products.snel_goma.enabled')); assert.ok(!apiRows.includes('auto_refund'));
  await f.search('no such setting 123'); assert.match(f.view.text(), /No saved flags match/); assert.deepEqual(f.writes, []);
});

test('dedicated panels stay reachable, disclosures start collapsed, and destructive controls remain available inside details', async t => {
  const f = await fixture(t);
  for (const type of ['receipt-panel', 'international-panel', 'api-live-panel', 'api-countries-panel', 'reseller-card-panel']) assert.ok(f.view.nodes().some(node => node.type === type));
  const sections = f.view.nodes().filter(node => node.type?.name === 'CollapsibleSection');
  assert.ok(sections.length > 10); assert.ok(sections.every(node => !node.props.defaultOpen));
  const metadata = f.view.nodes().find(node => node.type === 'details' && node.props.className === 'flagDetails');
  assert.ok(metadata); assert.ok(!metadata.props.open);
  assert.ok(f.view.nodes().some(node => node.type === 'button' && node.props.children === 'featureFlags.delete'));
});

test('savings creation and deposit controls preserve independent values and leave the master access setting unchanged', async t => {
  for (const [key, label] of [['personal_saving.create', 'Create savings'], ['personal_saving.deposit', 'Deposit into savings']]) {
    const f = await fixture(t, { extraRows: [
      { key: 'personal_saving.create', enabled: true }, { key: 'personal_saving.deposit', enabled: true }, { key: 'savings.enabled', enabled: false }
    ] });
    const field = name => f.view.nodes().find(node => node.type === 'input' && node.props['aria-label'] === name).props;
    assert.equal(field('Create savings').checked, true);assert.equal(field('Deposit into savings').checked, true);
    assert.match(f.view.text(), /Savings access and the service operation mode still apply/);
    field(label).onChange();await f.view.flush();assert.deepEqual(f.writes, [], 'disabling requires the existing confirmation');
    await f.view.click('featureFlags.disable');
    assert.equal(field(label).checked, false);
    assert.equal(field(label === 'Create savings' ? 'Deposit into savings' : 'Create savings').checked, true);
    assert.deepEqual(f.writes.map(([writtenKey, payload]) => [writtenKey, payload.enabled, payload.disabledBehavior]), [[key, false, 'BLOCK_REQUEST']]);
    field(label).onChange();await f.view.flush();
    assert.equal(field(label).checked, true);assert.equal(f.writes.length, 2);
    assert.ok(f.writes.every(([writtenKey]) => writtenKey === key));
  }
});

test('savings operation controls have French labels and are searchable by their displayed names', async t => {
  for (const [locale, create, deposit, query] of [['en', 'Create savings', 'Deposit into savings', 'Create savings'], ['fr', 'Créer une épargne', 'Déposer dans une épargne', 'créer épargne']]) {
    const f = await fixture(t, { locale, extraRows: [{ key: 'personal_saving.create', enabled: false }, { key: 'personal_saving.deposit', enabled: true }] });
    assert.ok(f.view.nodes().some(node => node.props['aria-label'] === create));
    assert.ok(f.view.nodes().some(node => node.props['aria-label'] === deposit));
    await f.search(query);
    assert.ok(f.view.nodes().some(node => node.props['aria-label'] === create));
    assert.ok(!f.view.nodes().some(node => node.props['aria-label'] === deposit));
    assert.deepEqual(f.writes, []);
  }
});


test('paused savings and crypto flags expose customer messages and save custom text without enabling the service', async t => {
  for (const key of ['savings.enabled', 'service.crypto.enabled', 'personal_saving.create', 'personal_saving.deposit', 'crypto.buy_crypto', 'crypto.sell_crypto', 'crypto.send_crypto', 'crypto.receive_crypto']) {
    const flag = { key, enabled: false, disabledMessageEn: 'Old English notice', disabledMessageFr: 'Ancien avis', disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', clientPresentation: 'HIDE' };
    const f = await fixture(t, { extraRows: [flag] });await f.search(key);
    const button = f.view.nodes().find(node => node.type === 'button' && String(node.props['aria-label'] || '').startsWith('Edit customer message for'));
    assert.ok(button, key);await button.props.onClick();await f.view.flush();
    const field = id => f.view.nodes().find(node => node.props.id === id).props;
    assert.equal(field('editDisabledMessageEn').value, 'Old English notice');assert.equal(field('editDisabledMessageFr').value, 'Ancien avis');
    assert.equal(field('editDisabledMessageEn').maxLength, 1000);assert.equal(field('editDisabledMessageFr').maxLength, 1000);
    field('editDisabledMessageEn').onChange({ target: { value: 'Service paused.\nContact support. <notice>' } });
    field('editDisabledMessageFr').onChange({ target: { value: 'Service suspendu.\nContactez le support.' } });await f.view.flush();
    await f.view.nodes().filter(node => node.type === 'button' && node.props.children === 'featureFlags.save').at(-1).props.onClick();await f.view.flush();
    assert.equal(f.writes.length, 1);const [writtenKey, payload] = f.writes[0];assert.equal(writtenKey, key);
    assert.equal(payload.enabled, false);assert.equal(payload.disabledBehavior, 'BLOCK_REQUEST');assert.equal(payload.clientPresentation, 'HIDE');
    assert.equal(payload.disabledMessageEn, 'Service paused.\nContact support. <notice>');assert.equal(payload.disabledMessageFr, 'Service suspendu.\nContactez le support.');
    const preview = f.view.nodes().find(node => node.props['data-testid'] === `customer-message-${key}`);assert.ok(preview);
    assert.match(JSON.stringify(preview.props.children), /Service paused/);assert.match(JSON.stringify(preview.props.children), /Service suspendu/);
  }
});

test('service message controls follow savings and crypto categories and show the language fallback', async t => {
  const f = await fixture(t, { extraRows: [{ key: 'savings.enabled', enabled: false, disabledMessageEn: '', disabledMessageFr: 'Avis commun' }, { key: 'service.crypto.enabled', enabled: false }] });
  const area = async name => { f.view.nodes().find(node => node.type === 'button' && node.props.children?.[0] === name).props.onClick();await f.view.flush(); };
  const messageButton = name => f.view.nodes().some(node => node.props['aria-label'] === `Edit customer message for ${name}`);
  await area('Savings & loans');assert.ok(messageButton('Savings'));assert.equal(messageButton('Crypto'), false);
  const preview = f.view.nodes().find(node => node.props['data-testid'] === 'customer-message-savings.enabled');assert.ok(preview);
  const text = JSON.stringify(preview.props.children);assert.equal((text.match(/Avis commun/g) || []).length, 2);
  await area('Crypto');assert.ok(messageButton('Crypto'));assert.equal(messageButton('Savings'), false);assert.deepEqual(f.writes, []);
  const french = await fixture(t, { locale: 'fr', extraRows: [{ key: 'personal_saving.deposit', enabled: false }] });
  await french.search('personal_saving.deposit');assert.match(french.view.text(), /Message client/);
});

test('failed customer message saves keep the draft and the service disabled', async t => {
  const f = await fixture(t, { extraRows: [{ key: 'service.crypto.enabled', enabled: false }], updateError: new Error('Unable to save notice') });
  await f.search('service.crypto.enabled');await f.view.nodes().find(node => node.props['aria-label'] === 'Edit customer message for Crypto').props.onClick();await f.view.flush();
  f.view.nodes().find(node => node.props.id === 'editDisabledMessageEn').props.onChange({ target: { value: 'Retained notice' } });await f.view.flush();
  await f.view.nodes().filter(node => node.type === 'button' && node.props.children === 'featureFlags.save').at(-1).props.onClick();await f.view.flush();
  assert.ok(f.view.nodes().some(node => node.props.role === 'dialog'));assert.equal(f.view.nodes().find(node => node.props.id === 'editDisabledMessageEn').props.value, 'Retained notice');
  assert.equal(f.writes[0][1].enabled, false);assert.ok(f.view.nodes().some(node => node.props.role === 'alert' && node.props.children === 'Unable to save notice'));
});

test('customer service flags provide the messenger labels control beside audience settings', async t => {
  const f = await fixture(t);
  const controls = f.view.nodes().filter(node => node.type === 'support-branding-control');assert.equal(controls.length, 1);
  assert.ok(f.view.nodes().some(node => node.type === 'a' && node.props.href === '/dashboard/customer-service-visibility-policy'));
  await f.search('customer service');assert.equal(f.view.nodes().filter(node => node.type === 'support-branding-control').length, 1);
  await f.search('snel goma');assert.equal(f.view.nodes().filter(node => node.type === 'support-branding-control').length, 0);
  assert.deepEqual(f.writes, []);
});
