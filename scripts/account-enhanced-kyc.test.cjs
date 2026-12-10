const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');
const React = require('react');

const text = node => Array.isArray(node) ? node.map(text).join('') : node?.props ? text(node.props.children) : node == null || typeof node === 'boolean' ? '' : String(node);
const walk = node => Array.isArray(node) ? node.flatMap(walk) : node?.props ? [node, ...walk(node.props.children)] : [];

async function fixture(t, options = {}) {
  const writes = [], overrides = [], rows = [...(options.existing || [])], reads = [], batches = [], savedRequests = new Map();
  const state = { accountId: 7 }; let nextId = 100;
  const persist = payload => { const row = { id: nextId++, ...payload }; rows.push(row); return row; };
  const persistSet = input => {
    if (savedRequests.has(input.requestId)) return savedRequests.get(input.requestId);
    rows.filter(row => row.accountId === 7 && row.purpose === 'ACCOUNT_FORCE').forEach(row => { row.active = false; });
    const requirements = input.requirements.map(payload => {
      const existing = rows.find(row => row.accountId === 7 && row.purpose === 'ACCOUNT_FORCE' && row.code === payload.code);
      if (existing) { Object.assign(existing, payload); return existing; }
      return persist(payload);
    });
    const result = { requestId: input.requestId, requirements }; savedRequests.set(input.requestId, result); return result;
  };
  const documentHelpers = (await compileComponent(path.join(__dirname, '../lib/enhanced-kyc-documents.js')))(React);
  const announcement = (await compileComponent(path.join(__dirname, '../lib/announcement-popup.js')))(React);
  const endpoints = new Map();
  const endpoint = name => {
    if (!endpoints.has(name)) endpoints.set(name, new Proxy(async (...args) => {
      if (name === 'api.accounts.get') return { id: Number(args[0]), name: 'Test customer', email: 'customer@example.test', countryCode: 'CD' };
      if (name === 'api.enhancedKycDocumentRequirements.create') throw new Error('Single-document create must not be used by the account form');
      if (name === 'api.enhancedKycDocumentRequirements.replaceForAccount') { batches.push(structuredClone(args[1])); writes.push(...structuredClone(args[1].requirements)); return options.replace ? options.replace(args[1], { persistSet, rows, batches }) : persistSet(args[1]); }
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
  const submitButton = () => view.nodes().find(node => node.type === 'button' && /^Request \d+ documents?$|^Retry document request$|^Confirm requests$|^Requesting…$/.test(text(node))).props;
  const submit = async () => { submitButton().onClick(); await view.flush(); };
  const open = async () => { await view.click('Request document'); };
  return { view, field, change, select, submit, submitButton, open, document, writes, overrides, rows, reads, batches, state, codes: documentHelpers.enhancedKycRequirementCodeOptions };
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
  assert.equal(f.batches.length, 1); assert.deepEqual(f.overrides, []); assert.match(f.view.text(), /Previous requests have been replaced/);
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

test('a new set replaces old requests instead of keeping previous documents active', async t => {
  const f = await fixture(t, { existing: [{ id: 90, accountId: 7, purpose: 'ACCOUNT_FORCE', code: 'POLICE_RECORD', active: true }] });
  await f.open(); await f.select('SELFIE'); await f.select('BANK_STATEMENT'); await f.submit();
  assert.equal(f.rows.find(row => row.code === 'POLICE_RECORD').active, false);
  assert.deepEqual(f.batches[0].requirements.map(row => row.code), ['SELFIE', 'BANK_STATEMENT']);
  assert.equal(f.batches.length, 1); assert.equal(f.overrides.length, 0);
});

test('lost successful response retries the exact same complete request without duplicate rows', async t => {
  const f = await fixture(t, { replace: (input, { persistSet, batches }) => { const saved = persistSet(input); if (batches.length === 1) throw new Error('Connection lost'); return saved; } });
  await f.open(); await f.select('SELFIE'); await f.select('BANK_STATEMENT'); await f.submit();
  assert.match(f.view.text(), /Save not confirmed/); assert.equal(f.field('SELFIE', 'Title EN').disabled, true);
  await f.submit();
  assert.deepEqual(f.batches[0], f.batches[1]); assert.equal(f.rows.length, 2);
  assert.equal(f.document('SELFIE'), undefined); assert.equal(f.overrides.length, 0);
});

test('a rejected whole request keeps all previous rows and permits corrections', async t => {
  const f = await fixture(t, { existing: [{ id: 90, accountId: 7, purpose: 'ACCOUNT_FORCE', code: 'POLICE_RECORD', active: true }],
    replace: (input, { persistSet, batches }) => { if (batches.length === 1) throw failure(400, 'Please correct this document.'); return persistSet(input); } });
  await f.open(); await f.select('SELFIE'); await f.submit();
  assert.equal(f.rows[0].active, true); assert.equal(f.field('SELFIE', 'Title EN').disabled, false);
  await f.change('SELFIE', 'Title EN', 'New selfie instructions'); await f.submit();
  assert.notEqual(f.batches[0].requestId, f.batches[1].requestId);
  assert.equal(f.rows[0].active, false); assert.equal(f.rows[1].titleEn, 'New selfie instructions');
});

test('re-requesting an existing code sends the new instructions as part of the full replacement', async t => {
  const f = await fixture(t, { existing: [{ id: 90, accountId: 7, purpose: 'ACCOUNT_FORCE', code: 'SELFIE', titleEn: 'Old selfie', active: false }] });
  await f.open(); await f.select('SELFIE'); await f.change('SELFIE', 'Title EN', 'Fresh selfie'); await f.submit();
  assert.equal(f.rows.length, 1); assert.equal(f.rows[0].active, true); assert.equal(f.rows[0].titleEn, 'Fresh selfie');
});

test('rapid duplicate submits share one operation and display progress', async t => {
  let finish;
  const f = await fixture(t, { replace: (input, { persistSet }) => new Promise(resolve => { finish = () => resolve(persistSet(input)); }) });
  await f.open(); await f.select('SELFIE'); const action = f.submitButton().onClick; action(); action(); await f.view.flush();
  assert.equal(f.batches.length, 1); assert.match(f.view.text(), /Requesting 1 documents/);
  finish(); await f.view.flush(); assert.equal(f.batches.length, 1); assert.equal(f.overrides.length, 0);
});

test('leaving an account ignores its late replacement response', async t => {
  let finish;
  const f = await fixture(t, { replace: (input, { persistSet }) => new Promise(resolve => { finish = () => resolve(persistSet(input)); }) });
  await f.open(); await f.select('SELFIE'); await f.submit();
  f.state.accountId = 8; await f.view.flush(); finish(); await f.view.flush();
  assert.equal(f.batches.length, 1); assert.equal(f.overrides.length, 0); assert.equal(f.document('SELFIE'), undefined);
});

test('blank upload options use the backend defaults', async t => {
  const f = await fixture(t); await f.open(); await f.select('SELFIE');
  for (const label of ['Supported formats', 'Content types', 'Allowed sources']) await f.change('SELFIE', label, '');
  await f.submit(); assert.deepEqual(f.writes[0].supportedFormats, ['jpg', 'jpeg', 'png', 'pdf']);
  assert.deepEqual(f.writes[0].allowedSources, ['GALLERY', 'FILES', 'CAMERA']); assert.equal(f.document('SELFIE'), undefined);
});

test('an unconfirmed response retains the original request for a safe retry', async t => {
  const f = await fixture(t, { replace: (input, { persistSet, batches }) => { const saved = persistSet(input); return batches.length === 1 ? { ...saved, requirements: [] } : saved; } });
  await f.open(); await f.select('SELFIE'); await f.submit(); assert.match(f.view.text(), /Save not confirmed/);
  await f.submit(); assert.deepEqual(f.batches[0], f.batches[1]); assert.equal(f.rows.length, 1);
});
