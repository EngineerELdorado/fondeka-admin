const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { mountComponent } = require('./helpers/component-harness.cjs');

async function fixture(t, options = {}) {
  const calls = [];
  const request = async (target, command) => {
    calls.push({ target, command: structuredClone(command) });
    if (options.failOnce && calls.length === 1) throw new Error('Connection lost');
    return { requestId: command.requestId, requirements: command.requirements };
  };
  const api = { enhancedKycDocumentRequirements: { list: async () => [], replaceForAccount: request, replaceForEmail: request,
    create: () => { throw new Error('Must not add an individual requirement'); }, update: () => { throw new Error('Must not update an individual requirement'); } } };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/enhanced-kyc-requirements/page.js'), { modules: {
    '@/lib/api': { api }, '@/components/CountrySelect': { CountrySelect: 'select' }, '@/components/DataTable': { DataTable: 'table' }
  } });
  t.after(() => view.unmount()); await view.flush(); await view.click('Add requirement');
  const form = () => view.nodes().find(n => n.type?.name === 'RequirementForm').props;
  for (const [field, value] of Object.entries({ code: 'SELFIE', titleEn: 'New selfie', titleFr: 'Nouveau selfie', ...options.target })) {
    form().updateDraft(field, value); await view.flush();
  }
  return { view, calls, form };
}

for (const [label, target, expected] of [['account', { accountId: '7' }, 7], ['email', { email: 'owner@example.test' }, 'owner@example.test']]) {
  test(`requesting a document from the policy editor replaces the whole ${label} request`, async t => {
    const f = await fixture(t, { target }); await f.view.click('Request this document from user');
    assert.equal(f.calls.length, 1); assert.equal(f.calls[0].target, expected);
    assert.equal(f.calls[0].command.requirements.length, 1);
    assert.equal(f.calls[0].command.requirements[0].purpose, 'ACCOUNT_FORCE');
    assert.equal(f.calls[0].command.requirements[0].countryCode, null);
    assert.equal(f.calls[0].command.requirements[0].email, null);
    assert.match(f.view.text(), /Previous document requests have been replaced/);
  });
}

test('an uncertain policy-page document request retains its full payload and ID for retry', async t => {
  const f = await fixture(t, { target: { accountId: '7' }, failOnce: true });
  await f.view.click('Request this document from user'); assert.match(f.view.text(), /Save not confirmed/);
  assert.equal(f.form().saving, true);
  await f.view.click('Request this document from user'); assert.deepEqual(f.calls[0], f.calls[1]);
  assert.match(f.view.text(), /Previous document requests have been replaced/);
});
