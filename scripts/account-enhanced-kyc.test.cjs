const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const React = require('react');

const text = node => Array.isArray(node) ? node.map(text).join('') : node?.props ? text(node.props.children) : node == null || typeof node === 'boolean' ? '' : String(node);
const walk = node => Array.isArray(node) ? node.flatMap(walk) : node?.props ? [node, ...walk(node.props.children)] : [];

async function fixture(t) {
  const writes = [], overrides = [];
  const documentHelpers = (await compileComponent(path.join(__dirname, '../lib/enhanced-kyc-documents.js')))(React);
  const announcement = (await compileComponent(path.join(__dirname, '../lib/announcement-popup.js')))(React);
  const endpoints = new Map();
  const endpoint = name => {
    if (!endpoints.has(name)) endpoints.set(name, new Proxy(async (...args) => {
      if (name === 'api.accounts.get') return { id: 7, name: 'Test customer', email: 'customer@example.test', countryCode: 'CD' };
      if (name === 'api.enhancedKycDocumentRequirements.create') { writes.push(args[0]); return { id: 17, ...args[0] }; }
      if (name === 'api.featureFlags.upsertOverride') { overrides.push(args); return {}; }
      return [];
    }, { get: (_, key) => key === 'then' ? undefined : endpoint(`${name}.${String(key)}`) }));
    return endpoints.get(name);
  };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/accounts/accounts/[id]/page.js'), { modules: {
    '@/lib/api': { api: endpoint('api') }, '@/lib/enhanced-kyc-documents': documentHelpers,
    '@/lib/announcement-popup': announcement, '@/lib/use-catalog-codes': { useCatalogCodes: () => ({ options: [] }) }, '@/lib/crypto-catalog': { CRYPTO_ASSETS: [] },
    '@/contexts/AuthContext': { useAuth: () => ({ enableRegulatorMode: true }) }, '@/contexts/ToastContext': { useToast: () => ({ pushToast() {} }) },
    'next/navigation': { useParams: () => ({ id: '7' }), useRouter: () => ({ push() {}, back() {} }) },
    '@/components/CountrySelect': { CountrySelect: 'select' }, '@/components/CatalogSelect': { CatalogSelect: 'select' },
    '@/components/RegulatorPresentation': Object.fromEntries(['RegulatorRecord', 'PresentationSelect', 'NonRegulatorContent', 'PresentationLink', 'RegulatorField', 'RegulatorList'].map(name => [name, name === 'PresentationSelect' ? 'select' : name])),
    '@/lib/regulator-presentation': { regulatorVisibleFields: rows => rows, isRegulatorRestrictedRecord: () => false },
    '@/components/TableActions': { __esModule: true, default: 'actions' }, '@/components/ResponsiveTable': { __esModule: true, default: 'table' },
    '@/components/AnnouncementPopupFields': { AnnouncementPopupFields: 'announcement-fields' }, '@/components/BusinessToolsAccountPanel': { BusinessToolsAccountPanel: 'business-tools' },
    '@/components/BusinessApiMobileMoneyCountriesPanel': { __esModule: true, default: 'api-countries' }, '@/components/CrossBorderDestinationsPanel': { __esModule: true, default: 'destinations' },
    '@/components/resellers/AccountWorkspace': { __esModule: true, default: 'reseller' }, '@/components/business-api-sandbox/Common': { SandboxHistoryLink: 'sandbox-history' },
    '@/components/AccountRegulatorModePanel': { AccountRegulatorModePanel: 'regulator' }, '@/data/countries': { __esModule: true, default: [] },
    '@/lib/payment-method-labels': { paymentMethodAdminLabel: row => row.name, paymentMethodRouteAdminLabel: row => row.name }
  } });
  t.after(() => view.unmount()); await view.flush(); await view.flush();
  const field = (label, type) => {
    const node = view.nodes().find(node => node.type === 'label' && text(node.props.children[0]) === label);
    assert.ok(node, `Missing ${label} field`);
    return walk(node.props.children).find(node => type ? node.type === type : ['input', 'textarea', 'select'].includes(node.type)).props;
  };
  const change = async (label, value, type) => { field(label, type).onChange({ target: { value } }); await view.flush(); };
  const submit = async () => { view.nodes().filter(node => node.type === 'button' && text(node) === 'Request document').at(-1).props.onClick(); await view.flush(); };
  return { view, field, change, submit, writes, overrides, codes: documentHelpers.enhancedKycRequirementCodeOptions };
}

test('account document selection replaces both languages and keeps only the document request action', async t => {
  const f = await fixture(t);
  assert.doesNotMatch(f.view.text(), /Require enhanced verification|Request enhanced verification/);
  await f.view.click('Request document');
  assert.equal(f.field('Title EN').value, 'Police record');
  for (const code of f.codes) {
    await f.change('Document code', code);
    for (const label of ['Title EN', 'Title FR', 'Description EN', 'Description FR']) {
      assert.ok(f.field(label).value.trim(), `${code} ${label}`);
      if (code !== 'POLICE_RECORD') assert.doesNotMatch(f.field(label).value, /police|casier|bonne conduite/i);
    }
  }
  await f.change('Document code', 'BANK_STATEMENT');
  assert.equal(f.field('Title EN').value, 'Bank statement'); assert.equal(f.field('Title FR').value, 'Relevé bancaire');
  await f.change('Title EN', 'Bank statement for the business');
  await f.submit();
  assert.equal(f.writes.length, 1); assert.equal(f.writes[0].code, 'BANK_STATEMENT'); assert.equal(f.writes[0].accountId, 7);
  assert.equal(f.writes[0].titleEn, 'Bank statement for the business'); assert.equal(f.writes[0].titleFr, 'Relevé bancaire');
  assert.deepEqual(f.overrides, [['account.enhanced_kyc_verification.required', 7, { enabled: true }]]);
});

test('custom document selection clears prior text and typing a custom code preserves the new instructions', async t => {
  const f = await fixture(t); await f.view.click('Request document'); await f.change('Rank', '25');
  await f.change('Document code', '__CUSTOM__');
  for (const label of ['Title EN', 'Title FR', 'Description EN', 'Description FR']) assert.equal(f.field(label).value, '');
  assert.equal(f.field('Rank').value, '25');
  await f.change('Title EN', 'Additional evidence'); await f.change('Title FR', 'Justificatif complémentaire');
  await f.change('Description EN', 'Upload the requested evidence.'); await f.change('Description FR', 'Ajoutez le justificatif demandé.');
  await f.change('Document code', 'CUSTOM_EVIDENCE', 'input');
  assert.equal(f.field('Title EN').value, 'Additional evidence');
  await f.submit();
  assert.equal(f.writes[0].code, 'CUSTOM_EVIDENCE'); assert.equal(f.writes[0].descriptionFr, 'Ajoutez le justificatif demandé.');
});
