const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const React = require('react');

const text = node => Array.isArray(node) ? node.map(text).join('') : node?.props ? text(node.props.children) : node == null || typeof node === 'boolean' ? '' : String(node);
const walk = node => Array.isArray(node) ? node.flatMap(walk) : node?.props ? [node, ...walk(node.props.children)] : [];

async function fixture(t, options = {}) {
  const writes = [], overrides = [], rows = [...(options.existing || [])], reads = [];
  const state = { accountId: 7 }; let nextId = 100;
  const persist = payload => { const row = { id: nextId++, ...payload }; rows.push(row); return row; };
  const documentHelpers = (await compileComponent(path.join(__dirname, '../lib/enhanced-kyc-documents.js')))(React);
  const announcement = (await compileComponent(path.join(__dirname, '../lib/announcement-popup.js')))(React);
  const endpoints = new Map();
  const endpoint = name => {
    if (!endpoints.has(name)) endpoints.set(name, new Proxy(async (...args) => {
      if (name === 'api.accounts.get') return { id: Number(args[0]), name: 'Test customer', email: 'customer@example.test', countryCode: 'CD' };
      if (name === 'api.enhancedKycDocumentRequirements.create') { writes.push(args[0]); return options.create ? options.create(args[0], { persist, writes, rows }) : persist(args[0]); }
      if (name === 'api.enhancedKycDocumentRequirements.list') { reads.push(args[0]); return options.list ? options.list(rows, reads) : [...rows]; }
      if (name === 'api.featureFlags.upsertOverride') { overrides.push(args); return options.override ? options.override(args, overrides) : {}; }
      return [];
    }, { get: (_, key) => key === 'then' ? undefined : endpoint(`${name}.${String(key)}`) }));
    return endpoints.get(name);
  };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/accounts/accounts/[id]/page.js'), { modules: {
    '@/lib/api': { api: endpoint('api') }, '@/lib/enhanced-kyc-documents': documentHelpers,
    '@/lib/announcement-popup': announcement, '@/lib/use-catalog-codes': { useCatalogCodes: () => ({ options: [] }) }, '@/lib/crypto-catalog': { CRYPTO_ASSETS: [] },
    '@/contexts/AuthContext': { useAuth: () => ({ enableRegulatorMode: true }) }, '@/contexts/ToastContext': { useToast: () => ({ pushToast() {} }) },
    'next/navigation': { useParams: () => ({ id: String(state.accountId) }), useRouter: () => ({ push() {}, back() {} }) },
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
  const document = key => view.nodes().find(node => node.props['data-document-key'] === key);
  const field = (key, label) => {
    const node = walk(document(key)).find(node => node.type === 'label' && text(node.props.children[0]) === label);
    assert.ok(node, `Missing ${key} ${label} field`);
    return walk(node.props.children).find(node => ['input', 'textarea', 'select'].includes(node.type)).props;
  };
  const change = async (key, label, value) => { field(key, label).onChange({ target: { value, checked: value } }); await view.flush(); };
  const select = async (code, checked = true) => { view.nodes().find(node => node.props['aria-label'] === `Request ${documentHelpers.enhancedKycDocumentText(code).titleEn}`).props.onChange({ target: { checked } }); await view.flush(); };
  const submitButton = () => view.nodes().find(node => node.type === 'button' && /^Request \d+ documents?$|^Retry remaining requests$|^Confirm requests$|^Requesting…$/.test(text(node))).props;
  const submit = async () => { submitButton().onClick(); await view.flush(); };
  const open = async () => { await view.click('Request document'); };
  return { view, field, change, select, submit, submitButton, open, document, writes, overrides, rows, reads, state, codes: documentHelpers.enhancedKycRequirementCodeOptions };
}

const failure = (status, message) => Object.assign(new Error(message), { status });

test('account request selects multiple documents, keeps independent text, and enables verification once', async t => {
  const f = await fixture(t); assert.doesNotMatch(f.view.text(), /Require enhanced verification|Request enhanced verification/);
  await f.open(); assert.equal(f.submitButton().disabled, true); assert.equal(f.writes.length, 0);
  const choices = f.view.nodes().filter(node => node.type === 'input' && node.props.type === 'checkbox' && node.props['aria-label']?.startsWith('Request ')).map(node => node.props['aria-label']);
  assert.deepEqual(choices.slice(0, 3), ['Request Identity document (front)', 'Request Identity document (back)', 'Request Selfie']);
  await f.select('BANK_STATEMENT'); await f.change('BANK_STATEMENT', 'Title EN', 'Statement for the business');
  await f.select('PROOF_OF_ADDRESS'); await f.select('POLICE_RECORD');
  for (const code of ['ID_DOCUMENT_BACK', 'SELFIE', 'ID_DOCUMENT_FRONT']) await f.select(code);
  assert.equal(f.field('BANK_STATEMENT', 'Title EN').value, 'Statement for the business');
  assert.equal(f.field('BANK_STATEMENT', 'Title FR').value, 'Relevé bancaire');
  assert.equal(f.field('PROOF_OF_ADDRESS', 'Title FR').value, 'Justificatif de domicile');
  assert.equal(f.field('POLICE_RECORD', 'Title FR').value, 'Casier judiciaire');
  assert.match(f.view.text(), /6 documents selected/); await f.submit(); await f.view.flush();
  assert.deepEqual(f.writes.map(row => row.code), ['ID_DOCUMENT_FRONT', 'ID_DOCUMENT_BACK', 'SELFIE', 'PROOF_OF_ADDRESS', 'BANK_STATEMENT', 'POLICE_RECORD']);
  assert.deepEqual(f.writes.map(row => row.rank), [10, 20, 30, 40, 60, 100]);
  assert.ok(f.writes.every(row => row.accountId === 7 && row.purpose === 'ACCOUNT_FORCE'));
  assert.equal(f.writes.find(row => row.code === 'BANK_STATEMENT').titleEn, 'Statement for the business');
  assert.deepEqual(f.overrides, [['account.enhanced_kyc_verification.required', 7, { enabled: true }]]);
  assert.equal(f.document('BANK_STATEMENT'), undefined);
});

test('all preset documents receive their own text and deselection keeps edits for reselection', async t => {
  const f = await fixture(t); await f.open();
  for (const code of f.codes) {
    await f.select(code);
    for (const label of ['Title EN', 'Title FR', 'Description EN', 'Description FR']) {
      assert.ok(f.field(code, label).value.trim(), `${code} ${label}`);
      if (code !== 'POLICE_RECORD') assert.doesNotMatch(f.field(code, label).value, /police|casier|bonne conduite/i);
    }
  }
  await f.change('BANK_STATEMENT', 'Title EN', 'Edited statement');
  await f.select('BANK_STATEMENT', false); assert.equal(f.document('BANK_STATEMENT'), undefined);
  await f.select('BANK_STATEMENT'); assert.equal(f.field('BANK_STATEMENT', 'Title EN').value, 'Edited statement');
});

test('custom documents start blank, retain their instructions, and duplicate codes block the whole submission', async t => {
  const f = await fixture(t); await f.open(); await f.select('BANK_STATEMENT'); await f.view.click('Add custom document');
  for (const label of ['Title EN', 'Title FR', 'Description EN', 'Description FR']) assert.equal(f.field('custom-1', label).value, '');
  await f.submit(); assert.equal(f.writes.length, 0); assert.match(f.view.text(), /Document code is required/);
  await f.change('custom-1', 'Document code', 'BANK_STATEMENT');
  await f.change('custom-1', 'Title EN', 'Additional evidence'); await f.change('custom-1', 'Title FR', 'Justificatif complémentaire');
  await f.change('custom-1', 'Description FR', 'Ajoutez le justificatif demandé.');
  await f.submit(); assert.equal(f.writes.length, 0); assert.match(f.view.text(), /only once/);
  await f.change('custom-1', 'Document code', 'CUSTOM_EVIDENCE');
  assert.equal(f.field('custom-1', 'Title EN').value, 'Additional evidence');
  await f.submit(); await f.view.flush();
  assert.deepEqual(f.writes.map(row => row.code), ['BANK_STATEMENT', 'CUSTOM_EVIDENCE']);
  assert.equal(f.writes[1].descriptionFr, 'Ajoutez le justificatif demandé.');
});

test('partial failures stay visible and a retry skips every document already saved', async t => {
  let reject = true;
  const f = await fixture(t, { create: (payload, { persist }) => {
    if (payload.code === 'PROOF_OF_ADDRESS' && reject) { reject = false; throw failure(400, 'Please correct this document.'); }
    return persist(payload);
  } });
  await f.open(); for (const code of ['BANK_STATEMENT', 'PROOF_OF_ADDRESS', 'SELFIE']) await f.select(code);
  await f.submit(); await f.view.flush();
  assert.match(f.view.text(), /2 of 3 documents confirmed/); assert.equal(f.field('BANK_STATEMENT', 'Title EN').disabled, true);
  assert.equal(f.field('PROOF_OF_ADDRESS', 'Title EN').disabled, false);
  await f.change('PROOF_OF_ADDRESS', 'Title EN', 'Corrected proof of address');
  await f.submit(); await f.view.flush();
  assert.deepEqual(f.writes.map(row => row.code), ['SELFIE', 'PROOF_OF_ADDRESS', 'BANK_STATEMENT', 'PROOF_OF_ADDRESS']);
  assert.equal(f.rows.length, 3); assert.equal(f.writes.at(-1).titleEn, 'Corrected proof of address');
  assert.equal(f.document('SELFIE'), undefined);
});

test('a lost successful response is reconciled by reading the saved requirement', async t => {
  const f = await fixture(t, { create: (payload, { persist }) => { const row = persist(payload); if (payload.code === 'BANK_STATEMENT') throw new Error('Connection lost'); return row; } });
  await f.open(); await f.select('BANK_STATEMENT'); await f.select('SELFIE'); await f.submit(); await f.view.flush();
  assert.deepEqual(f.writes.map(row => row.code), ['SELFIE', 'BANK_STATEMENT']); assert.equal(f.rows.length, 2);
  assert.equal(f.document('BANK_STATEMENT'), undefined); assert.equal(f.overrides.length, 1);
});

test('an uncertain save freezes its intent and is checked before remaining documents are sent', async t => {
  let lost = true;
  const f = await fixture(t, {
    create: (payload, { persist }) => { const row = persist(payload); if (lost) { lost = false; throw new Error('Lost response'); } return row; },
    list: (rows, reads) => { if (reads.length === 2) throw new Error('Read unavailable'); return [...rows]; }
  });
  await f.open(); await f.select('BANK_STATEMENT'); await f.select('SELFIE'); await f.submit(); await f.view.flush();
  assert.equal(f.writes.length, 1); assert.equal(f.field('SELFIE', 'Title EN').disabled, true); assert.match(f.view.text(), /Needs confirmation/);
  await f.submit(); await f.view.flush();
  assert.deepEqual(f.writes.map(row => row.code), ['SELFIE', 'BANK_STATEMENT']); assert.equal(f.rows.length, 2);
});

test('a conflicting existing requirement is never overwritten or silently counted as requested', async t => {
  const f = await fixture(t, { existing: [{ id: 90, accountId: 7, purpose: 'ACCOUNT_FORCE', code: 'BANK_STATEMENT', titleEn: 'Different policy', active: false }] });
  await f.open(); await f.select('BANK_STATEMENT'); await f.select('SELFIE'); await f.submit(); await f.view.flush();
  assert.deepEqual(f.writes.map(row => row.code), ['SELFIE']); assert.match(f.view.text(), /1 of 2 documents confirmed/);
  assert.match(f.view.text(), /existing requirement differs/); assert.equal(f.rows[0].active, false);
});

test('retry after a failed flag save confirms existing documents without creating them again', async t => {
  const f = await fixture(t, { override: (_, attempts) => { if (attempts.length === 1) throw failure(502, 'Verification update unavailable'); return {}; } });
  await f.open(); await f.select('SELFIE'); await f.submit(); await f.view.flush();
  assert.match(f.view.text(), /Verification update unavailable/); await f.submit(); await f.view.flush();
  assert.equal(f.writes.length, 1); assert.equal(f.overrides.length, 2); assert.equal(f.document('SELFIE'), undefined);
});

test('rapid duplicate submits share one operation and display live progress', async t => {
  let finish;
  const f = await fixture(t, { create: (payload, { persist }) => new Promise(resolve => { finish = () => resolve(persist(payload)); }) });
  await f.open(); await f.select('SELFIE'); const action = f.submitButton().onClick; action(); action(); await f.view.flush();
  assert.equal(f.writes.length, 1); assert.match(f.view.text(), /Requesting 1 of 1: Selfie/);
  finish(); await f.view.flush(); assert.equal(f.writes.length, 1); assert.equal(f.overrides.length, 1);
});

test('leaving an account stops the remaining batch and ignores its late completion', async t => {
  let finish;
  const f = await fixture(t, { create: (payload, { persist }) => new Promise(resolve => { finish = () => resolve(persist(payload)); }) });
  await f.open(); await f.select('SELFIE'); await f.select('BANK_STATEMENT'); await f.submit();
  f.state.accountId = 8; await f.view.flush(); finish(); await f.view.flush();
  assert.equal(f.writes.length, 1); assert.equal(f.overrides.length, 0); assert.equal(f.document('SELFIE'), undefined);
});

test('a failed preflight never starts a document write', async t => {
  const f = await fixture(t, { list: () => { throw failure(502, 'Requirements unavailable'); } });
  await f.open(); await f.select('SELFIE'); await f.select('BANK_STATEMENT'); await f.submit();
  assert.equal(f.writes.length, 0); assert.equal(f.overrides.length, 0); assert.match(f.view.text(), /Requirements unavailable/);
});

test('blank upload options use the backend defaults instead of leaving a saved request unconfirmed', async t => {
  const f = await fixture(t); await f.open(); await f.select('SELFIE');
  for (const label of ['Supported formats', 'Content types', 'Allowed sources']) await f.change('SELFIE', label, '');
  await f.submit(); await f.view.flush();
  assert.deepEqual(f.writes[0].supportedFormats, ['jpg', 'jpeg', 'png', 'pdf']);
  assert.deepEqual(f.writes[0].allowedSources, ['GALLERY', 'FILES', 'CAMERA']);
  assert.equal(f.document('SELFIE'), undefined);
});

test('leaving the page stops any remaining requests after the in-flight response', async t => {
  let finish;
  const f = await fixture(t, { create: (payload, { persist }) => new Promise(resolve => { finish = () => resolve(persist(payload)); }) });
  await f.open(); await f.select('SELFIE'); await f.select('BANK_STATEMENT'); await f.submit();
  f.view.unmount(); finish();
  for (let turn = 0; turn < 12; turn++) await Promise.resolve();
  assert.equal(f.writes.length, 1); assert.equal(f.overrides.length, 0);
});
