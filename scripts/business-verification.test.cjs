const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { compileComponent, mountComponent } = require('./helpers/component-harness.cjs');

const load = (file) =>
  import('data:text/javascript;base64,' + readFileSync(path.join(__dirname, '..', file)).toString('base64'));
const helpers = load('lib/business-verification.js');
const directory = path.join(__dirname, '../app/(dashboard)/dashboard/businesses/verification');
const doc = { code: 'TAX_ID', scope: 'BUSINESS', titleEn: 'Tax certificate', titleFr: 'Certificat fiscal' };
const rules = {
  requireIdentity: true,
  requireKyb: false,
  graceTransactions: 10,
  count: 'ALL_PAYMENTS',
  period: 'SINCE_ACTIVATION',
  documents: [doc]
};
const policy = { ownerId: 0, mode: 'OFF', revision: 0, rules };
const draft = { mode: 'ALL', rules, reason: '  Pilot  ' };
const session = (groups) => ({ tokens: { accessToken: { payload: { 'cognito:groups': groups } } } });
const admin = (role) => ({ id: 5, role, reportAccess: { restricted: false } });

test('an unrestricted admin can review and only a matching super admin can edit policy', async () => {
  const { verificationPermissions } = await helpers;
  for (const role of ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT', 'STAFF']) {
    assert.deepEqual(verificationPermissions(session([role]), admin(role)), {
      review: ['ADMIN', 'SUPER_ADMIN'].includes(role),
      edit: role === 'SUPER_ADMIN'
    });
  }
  assert.equal(verificationPermissions(session('ADMIN'), admin('SUPER_ADMIN')).edit, false);
  assert.equal(verificationPermissions(session('SUPER_ADMIN'), admin('ADMIN')).edit, false);
  assert.equal(
    verificationPermissions(session('SUPER_ADMIN'), { ...admin('SUPER_ADMIN'), reportAccess: { restricted: true } }).review,
    false
  );
  assert.equal(verificationPermissions(null, admin('SUPER_ADMIN')).review, false);
});

test('preview and update retain revision zero, complete rules and the correct audience for each scope', async () => {
  const { policyChange, validId } = await helpers;
  const owner = { ...policy, ownerId: 7, revision: 8 };
  assert.deepEqual(policyChange(policy, draft), { expectedRevision: 0, mode: 'ALL', rules, reason: 'Pilot' });
  assert.deepEqual(policyChange(owner, { ...draft, mode: 'INHERIT' }), {
    expectedRevision: 8,
    mode: 'INHERIT',
    rules,
    reason: 'Pilot'
  });
  assert.deepEqual(policyChange(owner, { ...draft, mode: 'OFF' }).rules, rules);
  assert.throws(() => policyChange(policy, { ...draft, mode: 'INHERIT' }));
  assert.throws(() => policyChange(owner, { ...draft, mode: 'NEW_OWNERS' }));
  assert.throws(() => policyChange({ ...policy, revision: null }, draft));
  assert.throws(() => policyChange(policy, { ...draft, reason: '   ' }));
  assert.throws(() => policyChange(policy, { ...draft, reason: 'a'.repeat(501) }));
  for (const id of [null, 0, '01', '-1', '1.2', '1e5', '12/34', '9007199254740993']) assert.equal(validId(id), false);
  assert.ok(validId('12345'));
});

test('grace and evidence validation matches business verification limits', async () => {
  const { policyChange } = await helpers;
  const change = (patch) => policyChange(policy, { ...draft, rules: { ...rules, ...patch } });
  for (const graceTransactions of ['0', '1000000']) {
    assert.equal(change({ graceTransactions }).rules.graceTransactions, Number(graceTransactions));
  }
  for (const graceTransactions of ['', -1, 0.1, '1e2', '1000001']) assert.throws(() => change({ graceTransactions }));
  assert.throws(() => change({ documents: [], requireIdentity: false }));
  assert.throws(() => change({ documents: [doc, { ...doc, scope: 'OWNER' }] }));
  for (const patch of [
    { code: 'A' },
    { code: '1_ID' },
    { code: 'TAX-CODE' },
    { code: 'SELFIE' },
    { code: 'BUSINESS_REGISTRATION', scope: 'OWNER' },
    { titleFr: ' ' },
    { titleEn: 'x'.repeat(121) }
  ]) {
    assert.throws(() => change({ documents: [{ ...doc, ...patch }] }));
  }
  const documents = Array.from({ length: 16 }, (_, index) => ({ ...doc, code: 'DOC_' + index }));
  assert.deepEqual(change({ documents }).rules.documents, documents);
  assert.throws(() => change({ documents: [...documents, doc] }));
});

async function checklist(t, documents = [], locale = 'en') {
  const file = path.join(directory, 'DocumentChecklist.js');
  const kyc = await load('lib/enhanced-kyc-documents.js');
  const modules = {
    '@/lib/business-verification': await helpers,
    '@/lib/enhanced-kyc-documents': kyc,
    './verification.module.css': { __esModule: true, default: {} },
    './shared': {
      useCopy: () => ({
        t: (en, fr) => (locale === 'fr' ? fr : en),
        title: (doc) => (locale === 'fr' ? doc.titleFr : doc.titleEn),
        label: (code) => code
      })
    }
  };
  const { initialChoices, selectedDocuments } = (await compileComponent(file))(require('react'), modules);
  const props = {
    rules: { ...rules, documents },
    choices: initialChoices(documents),
    change: (patch) => Object.assign(props.rules, patch),
    onChange: (next) => { props.choices = next; }
  };
  const view = await mountComponent(file, { exportName: 'DocumentChecklist', props, modules });
  t.after(() => view.unmount());
  const box = (code) => view.nodes().find((node) => node.props.type === 'checkbox' && node.props.value === code).props;
  const toggle = async (code) => {
    const input = box(code);
    assert.ok(!input.disabled);
    input.onChange({ target: { checked: !input.checked } });
    await view.flush();
  };
  return { view, kyc, box, toggle, selected: () => selectedDocuments(props.choices, props.rules) };
}

test('verification offers every enhanced KYC preset in French and sends only the bilingual policy fields', async (t) => {
  const { view, kyc, box, toggle, selected } = await checklist(t, [], 'fr');
  for (const code of ['ID_DOCUMENT_FRONT', 'SELFIE']) {
    assert.equal(box(code).disabled, true);
    assert.equal(box(code).checked, true);
  }
  assert.deepEqual(selected(), []);
  view.check(false);
  const expected = [];
  for (const code of kyc.enhancedKycRequirementCodeOptions) {
    const { titleEn, titleFr } = kyc.enhancedKycDocumentText(code);
    assert.ok(view.text().includes(titleFr));
    await toggle(code);
    const scope = ['BUSINESS_PERMIT', 'TAX_CERTIFICATE'].includes(code) ? 'BUSINESS' : 'OWNER';
    expected.push({ code, scope, titleEn, titleFr });
  }
  assert.deepEqual(selected(), expected);
  const { policyChange } = await helpers;
  const edited = { ...rules, requireIdentity: false, documents: selected() };
  assert.deepEqual(policyChange(policy, { ...draft, rules: edited }).rules, edited);
  view.check(true);
  assert.deepEqual(selected(), expected.filter((item) => !['ID_DOCUMENT_FRONT', 'SELFIE'].includes(item.code)));
});

test('existing overrides and custom checks retain their order, scope and titles across checkbox edits', async (t) => {
  const identity = { ...doc, code: 'SELFIE', scope: 'OWNER', titleEn: 'Photo' };
  const proof = { ...doc, code: 'PROOF_OF_ADDRESS', titleEn: 'Office address', titleFr: 'Adresse du siège' };
  const { view, box, toggle, selected } = await checklist(t, [doc, identity, proof]);
  assert.deepEqual(selected(), [doc, identity, proof]);
  assert.equal(box(proof.code).checked, true);
  const english = view.nodes().find((node) => node.type === 'input' && node.props.value === proof.titleEn);
  english.props.onChange({ target: { value: 'Head office address' } });
  await view.flush();
  await toggle(proof.code);
  assert.deepEqual(selected(), [doc, identity]);
  await toggle(proof.code);
  assert.deepEqual(selected(), [doc, identity, { ...proof, titleEn: 'Head office address' }]);
  assert.equal(proof.titleEn, 'Office address');
});

test('custom and preset documents share the same 16-document limit', async (t) => {
  const saved = Array.from({ length: 15 }, (_, i) => ({ ...doc, code: 'CUSTOM_' + i }));
  const { view, box, toggle, selected } = await checklist(t, saved);
  await toggle('BANK_STATEMENT');
  assert.equal(view.button('+ Add custom document').disabled, true);
  assert.equal(box('SOURCE_OF_FUNDS').disabled, true);
  await toggle('BANK_STATEMENT');
  assert.equal(view.button('+ Add custom document').disabled, false);
  await view.click('+ Add custom document');
  assert.deepEqual(selected().at(-1), { code: '', scope: 'OWNER', titleEn: '', titleFr: '' });
  assert.equal(box('BANK_STATEMENT').disabled, true);
});

test('superseded cases and incomplete, unconfirmed or ambiguous review decisions cannot proceed', async () => {
  const { currentCase, reviewDecision } = await helpers;
  const item = { id: 'one', businessId: 42, ownerId: 7, status: 'PENDING', policyVersion: '7:3' };
  const effective = { ...item, submissionId: 'one' };
  assert.ok(currentCase(item, effective));
  for (const patch of [{ submissionId: 'two' }, { status: 'VERIFIED' }, { policyVersion: '7:4' }, { ownerId: 8 }]) {
    assert.equal(currentCase(item, { ...effective, ...patch }), false);
  }
  assert.equal(currentCase({ ...item, status: 'SUPERSEDED' }, effective), false);
  const documents = [doc, { code: 'SELFIE' }];
  const mixed = { TAX_ID: 'reject', SELFIE: 'accept' };
  assert.equal(reviewDecision([], {}, '', false), null);
  assert.equal(reviewDecision(documents, { SELFIE: 'accept' }, '', false), null);
  assert.equal(reviewDecision(documents, mixed, 'Try again', false), null);
  assert.equal(reviewDecision(documents, mixed, ' ', true), null);
  assert.equal(reviewDecision(documents, mixed, 'x'.repeat(501), true), null);
  assert.deepEqual(reviewDecision(documents, mixed, ' Try again ', true), {
    decision: 'REJECTED',
    rejectedCodes: ['TAX_ID'],
    rejectionReason: 'Try again'
  });
  assert.deepEqual(reviewDecision(documents, { ...mixed, SELFIE: 'reject' }, 'Try again', false), {
    decision: 'REJECTED',
    rejectionReason: 'Try again'
  });
  assert.deepEqual(reviewDecision(documents, { ...mixed, TAX_ID: 'accept' }, 'Old reason', false), { decision: 'APPROVED' });
});

test('the admin client scopes policy, status, documents and reviews, with JWT, no store and recoverable conflicts', async (t) => {
  const { api } = await load('lib/api.js');
  const original = global.fetch;
  t.after(() => {
    global.fetch = original;
  });
  const calls = [];
  global.fetch = async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer test-admin');
    assert.equal(init.cache, 'no-store');
    const prefix = '/admin-api/business-tools/verification';
    const target = new URL(url, 'https://test.invalid');
    assert.ok(target.pathname.startsWith(prefix));
    calls.push([
      init.method || 'GET',
      target.pathname.slice(prefix.length) + target.search,
      init.body && JSON.parse(init.body)
    ]);
    return Response.json({});
  };
  api.setAuthToken('test-admin');
  const client = api.businessTools.verification;
  const payload = (await helpers).policyChange(policy, draft);
  const decision = { decision: 'APPROVED' };
  await client.policy();
  await client.policy(7);
  await client.history(7);
  await client.status(42);
  await client.events(42);
  await client.preview(42, payload, false);
  await client.preview(42, payload, true);
  await client.update(payload, 7);
  await client.update(payload);
  await client.queue('PENDING', 0, 25);
  await client.submission('one');
  await client.document('one', 'TAX_ID');
  await client.review('one', decision);
  assert.deepEqual(calls, [
    ['GET', '/policy', undefined],
    ['GET', '/policy?accountId=7', undefined],
    ['GET', '/policy/history?accountId=7', undefined],
    ['GET', '/businesses/42', undefined],
    ['GET', '/businesses/42/history', undefined],
    ['POST', '/businesses/42/preview', payload],
    ['POST', '/businesses/42/preview?accountOverride=true', payload],
    ['PUT', '/policy?accountId=7', payload],
    ['PUT', '/policy', payload],
    ['GET', '/submissions?status=PENDING&page=0&size=25', undefined],
    ['GET', '/submissions/one', undefined],
    ['GET', '/submissions/one/documents/TAX_ID', undefined],
    ['PATCH', '/submissions/one/review', decision]
  ]);
  global.fetch = async () => Response.json({ message: 'Conflict' }, { status: 409 });
  await assert.rejects(client.review('one', decision), (error) => error.status === 409);
  await assert.rejects(client.update(payload), (error) => error.status === 409);
});

test('review queue initially reads only pending cases and resets pagination when changing status', async () => {
  const calls = [];
  const view = await mountComponent(path.join(directory, 'Review.js'), {
    exportName: 'Queue',
    props: { revision: 0 },
    modules: {
      '@/lib/business-verification': await helpers,
      '@/components/commerce/Catalog': { CatalogPagination: 'pages' },
      './verification.module.css': { __esModule: true, default: {} },
      './shared': {
        useCopy: () => ({ t: (en) => en, label: (code) => code, date: String, title: (d) => d.titleEn }),
        Read: 'read',
        verification: { queue: (...args) => calls.push(args) }
      }
    }
  });
  const read = () => view.nodes().find((node) => node.type === 'read').props;
  read().load();
  const result = read().children(Array.from({ length: 25 }, (_, id) => ({ id, status: 'PENDING', documents: [doc] })));
  result.props.children[1].props.onPageChange(1);
  await view.flush();
  read().load();
  view
    .nodes()
    .find((node) => node.type === 'select')
    .props.onChange({ target: { value: 'SUPERSEDED' } });
  await view.flush();
  read().load();
  assert.deepEqual(calls, [
    ['PENDING', 0, 25],
    ['PENDING', 1, 25],
    ['SUPERSEDED', 0, 25]
  ]);
  view.unmount();
});
