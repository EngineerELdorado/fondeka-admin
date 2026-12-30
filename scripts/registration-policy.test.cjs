const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { mountComponent } = require('./helpers/component-harness.cjs');

async function mount(config, update) {
  const view = await mountComponent(
    path.join(__dirname, '../app/(dashboard)/dashboard/registration-policy-config/page.js'),
    {
      modules: {
        '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'en' }) },
        '@/contexts/AuthContext': { useAuth: () => ({}) },
        './policy.module.css': {},
        './TermsEditor': () => null,
        '@/lib/api': { api: { registrationPolicyConfig: { get: async () => config, update } } }
      }
    }
  );
  await view.flush();
  return view;
}

const consent = view => view.nodes().find(node => node.props.name === 'showSignupConsents').props;

test('consent visibility and phone verification save only the changed field', async () => {
  let config = { forcePhoneVerificationBeforeNextStep: true, showSignupConsents: false };
  const writes = [];
  const view = await mount(config, async changes => {
    writes.push(changes);
    config = { ...config, ...changes };
    return config;
  });
  assert.equal(consent(view).checked, false);
  assert.equal(view.button('Save').disabled, true);
  consent(view).onChange({ target: { checked: true } });
  await view.flush();
  await view.click('Save');
  assert.equal(consent(view).checked, true);
  assert.equal(view.button('Save').disabled, true);
  view.check(false);
  await view.click('Save');
  assert.deepEqual(writes, [{ showSignupConsents: true }, { forcePhoneVerificationBeforeNextStep: false }]);
  assert.equal(consent(view).checked, true);
});

test('older servers keep consent controls disabled and cannot falsely confirm a save', async () => {
  const old = { forcePhoneVerificationBeforeNextStep: true };
  const previous = await mount(old);
  assert.equal(consent(previous).disabled, true);
  const view = await mount({ ...old, showSignupConsents: false }, async () => old);
  consent(view).onChange({ target: { checked: true } });
  await view.flush();
  await view.click('Save');
  assert.match(view.text(), /Could not save signup settings/);
});
