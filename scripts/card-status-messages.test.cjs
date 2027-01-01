const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent, dashboardAuth } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const helpers = import('data:text/javascript;base64,' + readFileSync(path.join(root, 'lib/card-status-messages.js')).toString('base64'));

const key = 'card.recovery.state.active';
const defaults = { en: 'Ready', fr: 'Prête' };
const active = { key, section: 'status', defaults, text: { en: 'Active', fr: 'Prête' }, limit: 800 };
const body = { key: 'card.notify.admin_block.body', section: 'notification', defaults: { en: 'Frozen {0}', fr: 'Gelée {0}' }, limit: 800 };
body.text = body.defaults;
const catalog = { version: 7, items: [active, body] };

async function editor(t, api, profile = { role: 'ADMIN' }) {
  const view = await mountComponent(path.join(root, 'app/(dashboard)/dashboard/cards/status-explanations/page.js'), { modules: {
    '@/lib/api': { api: { cardStatusMessages: { get: async () => catalog, ...api } } },
    '@/lib/card-status-messages': await helpers,
    '@/contexts/AuthContext': { useAuth: () => dashboardAuth(profile) },
    '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'en', t: name => name }) },
    '@/components/RegulatorPresentation': { PresentationLink: 'a' },
    './History': { History: 'message-history', Comparison: 'message-diff' }, './editor.module.css': {}
  } });
  t.after(() => view.unmount());
  await view.flush();
  return view;
}
const field = (view, lang) => view.nodes().find(node => node.props.id === 'message-' + lang).props;
async function type(view, lang, value) {
  field(view, lang).onChange({ target: { value } });
  await view.flush();
}

test('Both roles need unrestricted access and no editor fetch occurs for a restricted account', async t => {
  const { canEditCardMessages } = await helpers;
  for (const role of ['ADMIN', 'SUPER_ADMIN']) assert.ok(canEditCardMessages(dashboardAuth({ role }).adminProfile));
  for (const role of ['ASSISTANT', 'STAFF', undefined]) assert.ok(!canEditCardMessages(dashboardAuth({ role }).adminProfile));
  let count = 0;
  const view = await editor(t, { get: () => { count++; } }, { role: 'ADMIN', reportAccess: { restricted: true } });
  assert.match(view.text(), /access required/);
  assert.equal(count, 0);
});

test('Restore is staged, changes survive switching messages, and only reviewed edits publish', async t => {
  const sent = [];
  const view = await editor(t, { publish: async payload => {
    sent.push(payload);
    return { version: 8, items: [{ ...active, text: defaults }, body] };
  } });
  assert.equal(view.button('Review edits').disabled, true);
  await view.click('Restore default');
  assert.equal(field(view, 'en').value, 'Ready');
  await view.click('Support blocked the card · Message');
  await type(view, 'fr', 'Gelée');
  assert.equal(view.button('Review edits (2)').disabled, true);
  await type(view, 'fr', 'Gelée {0}');
  await view.click('Review edits (1)');
  assert.equal(sent.length, 0);
  await view.click('Publish now');
  assert.deepEqual(sent, [{ version: 7, changes: [{ key, text: defaults }] }]);
  assert.match(view.text(), /Published/);
  assert.equal(view.button('Review edits').disabled, true);
});

test('Version conflict keeps the French draft and prevents republishing stale content', async t => {
  const view = await editor(t, { publish: async () => { throw { status: 409 }; } });
  await type(view, 'fr', 'Disponible');
  await view.click('Review edits (1)');
  await view.click('Publish now');
  assert.match(view.text(), /newer version/);
  assert.equal(view.button('Publish now').disabled, true);
  await view.click('Keep editing');
  assert.equal(field(view, 'fr').value, 'Disponible');
  assert.equal(view.button('Review edits (1)').disabled, true);
});

test('Placeholder validation preserves repetitions, optional paragraphs and plain text', async () => {
  const { isValid, pendingEdits } = await helpers;
  const good = value => isValid(value, 'Pay {0} for {1} and {1}', 75, 'notification');
  assert.ok(good("L'équipe {1} paie {0} à {1}"));
  for (const value of ['{1}{1}{0}', '{1} and {0}', '{1} {0} {2}', '{1} {0} {1} }', 'Pay\n{1} {0} {1}', '<a>{1}{1}{0}', '']) {
    assert.equal(good(value), false);
  }
  assert.ok(isValid('One\n\nTwo', 'One', 20, 'status'));
  assert.deepEqual(pendingEdits([active], { [key]: { ...active.text, en: 'Active ' } }), []);
});

test('Provider previews compose subject, message and closure reason drafts in each language', async () => {
  const { previewFor, whatsappMode, messageLabel } = await helpers;
  const prefix = 'bridgecard.notify.deletion.';
  const reason = { key: prefix + 'reason.inactivity', section: 'notification' };
  const all = {
    [prefix + 'subject']: { text: { en: 'Closed', fr: 'Fermée' } },
    [prefix + 'body_with_reason']: { text: { en: 'Card {0}. {1}', fr: 'Carte {0}. {1}' } }
  };
  const drafts = { [reason.key]: { en: 'Unused.', fr: 'Inactive.' } };
  assert.equal(previewFor(reason, all, drafts, 'en').body, 'Card 5311. Unused.');
  assert.deepEqual(previewFor(reason, all, drafts, 'fr'), { body: 'Carte 5311. Inactive.', subject: 'Fermée', args: [] });
  assert.equal(whatsappMode(reason.key), 'message');
  assert.equal(whatsappMode(body.key), 'label');
  assert.equal(messageLabel(reason.key, 'fr'), 'Motif de fermeture · Inactivité');
});

test('History uses its version cursor and displays the responsible admin', async t => {
  const before = [];
  const view = await mountComponent(path.join(root, 'app/(dashboard)/dashboard/cards/status-explanations/History.js'), {
    exportName: 'History', props: { tr: en => en, locale: 'en' },
    modules: {
      '@/lib/api': { api: { cardStatusMessages: { history: async cursor => {
        before.push(cursor);
        return { entries: [{ version: cursor ? 5 : 6, createdAt: '2026-12-01T10:00:00Z', author: 'Demo Editor',
          changes: [{ key, before: defaults, after: active.text }] }], nextBefore: cursor ? null : 6 };
      } } } },
      '@/lib/card-status-messages': await helpers, '@/contexts/AuthContext': {}, '@/contexts/LocaleContext': {},
      '@/components/RegulatorPresentation': {}, './editor.module.css': {}
    }
  });
  t.after(() => view.unmount());
  await view.flush();
  await view.click('Older changes');
  assert.deepEqual(before, [undefined, 6]);
  assert.match(view.text(), /v6 · Demo Editor/);
  assert.match(view.text(), /v5 · Demo Editor/);
});

test('In-app explanations link directly to the correct permanent closure notification', async () => {
  const { relatedMessages } = await helpers;
  const status = 'card.recovery.closed.insufficient_funds';
  const base = 'bridgecard.notify.deletion.';
  const message = base + 'body_insufficient_funds';
  const reason = base + 'reason.insufficient_funds';
  const title = base + 'subject';
  const all = { [status]: {}, [reason]: {}, [message]: {}, [title]: {}, [base + 'body_with_reason']: {} };
  assert.deepEqual(relatedMessages(status, all), [reason, message, title]);
  assert.deepEqual(relatedMessages(reason, all), [status, message, title]);
  assert.deepEqual(relatedMessages(key, all), []);
});

test('Temporary holds have separate editor labels from permanent closures', async () => {
  const { messageLabel } = await helpers;
  for (const locale of ['en', 'fr']) {
    for (const status of ["provider_inactivity_6_months","provider_inactivity","provider_insufficient_funds","provider_security","provider_blocked","admin_blocked","migration_restricted","payment_provider_blocked","payment_user_blocked","loan_provider_check","activation_review"]) {
      const key = 'card.recovery.state.' + status;
      assert.notEqual(messageLabel(key, locale), key);
      assert.notEqual(messageLabel(key, locale), messageLabel('card.recovery.closed.inactivity', locale));
    }
  }
});
