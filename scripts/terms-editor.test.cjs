const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { mountComponent } = require('./helpers/component-harness.cjs');

const load = (name) =>
  import(
    'data:text/javascript;base64,' +
      require('node:fs')
        .readFileSync(path.join(__dirname, '../lib/', name + '.js'))
        .toString('base64')
  );
const helpers = load('terms-of-use');
const mount = async (role, publishTerms, { restricted = false, token = role, read } = {}) => {
  const document = {
    company: 'Fondeka',
    title: 'Terms',
    articles: [{ title: 'One', paragraphs: ['Body'], steps: ['Step'], afterSteps: ['End'] }]
  };
  return mountComponent(
    path.join(__dirname, '../app/(dashboard)/dashboard/registration-policy-config/TermsEditor.js'),
    {
      modules: {
        '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'en' }) },
        '@/contexts/AuthContext': {
          useAuth: () => ({
            adminProfile: { id: 5, role, reportAccess: { restricted } },
            session: { tokens: { accessToken: { payload: { 'cognito:groups': [token] } } } }
          })
        },
        './policy.module.css': {},
        '@/lib/terms-of-use': await helpers,
        '@/lib/api': {
          api: {
            registrationPolicyConfig: {
              terms: read || (async () => ({ version: 1, en: document, fr: { ...document, title: 'Conditions' } })),
              publishTerms
            }
          }
        }
      }
    }
  );
};
const edit = async (view) => {
  await view.click('Edit terms');
  view
    .nodes()
    .find((n) => n.type === 'textarea')
    .props.onChange({ target: { value: 'New paragraph\nAnother' } });
  await view.flush();
  await view.click('Preview changes');
  assert.match(view.text(), /New paragraphAnother/);
  await view.click('Français');
  assert.match(view.text(), /Conditions/);
};

test('only Super Admins see publishing and a preview preserves the other translation', async () => {
  assert.equal((await mount('ADMIN')).text(), '');
  assert.equal((await mount('SUPER_ADMIN', null, { restricted: true })).text(), '');
  assert.equal((await mount('SUPER_ADMIN', null, { token: 'ADMIN' })).text(), '');
  let sent;
  const view = await mount('SUPER_ADMIN', async (payload) => {
    sent = payload;
    return { ...payload, version: 2 };
  });
  await edit(view);
  assert.equal(sent, undefined);
  await view.click('Publish both languages');
  assert.equal(sent.version, 1);
  assert.deepEqual(sent.en.articles[0].paragraphs, ['New paragraph', 'Another']);
  assert.deepEqual(sent.en.articles[0].steps, ['Step']);
  assert.deepEqual(sent.fr.articles[0].paragraphs, ['Body']);
  assert.match(view.text(), /v2/);
});

test('a concurrent edit leaves the local text available to copy', async () => {
  const view = await mount('SUPER_ADMIN', async () => {
    throw { status: 409 };
  });
  await edit(view);
  await view.click('Publish both languages');
  assert.match(view.text(), /newer edition/);
  assert.equal(view.button('Publish both languages').disabled, true);
  assert.ok(view.button('Download draft'));
  await view.click('English');
  assert.match(view.text(), /New paragraph/);
});

test('adding or removing an article only changes the selected language and returning from preview retains the raw lines', async (t) => {
  const prior = global.window;
  global.window = { confirm: () => true, addEventListener() {}, removeEventListener() {} };
  t.after(() => {
    global.window = prior;
  });
  let published;
  const view = await mount('SUPER_ADMIN', async (payload) => {
    published = payload;
    return { ...payload, version: 2 };
  });
  const inputs = (type) =>
    view
      .nodes()
      .filter((n) => n.type === type)
      .map((n) => n.props);
  const update = async (control, value) => {
    control.onChange({ target: { value } });
    await view.flush();
  };
  await view.click('Edit terms');
  assert.equal(view.button('Remove article').disabled, true);
  await view.click('Add article');
  await view.click('Preview changes');
  assert.match(view.text(), /Article 2.*at least one paragraph/);
  await update(inputs('input').at(-1), 'Article 2');
  await update(inputs('textarea')[0], 'First\n\nSecond');
  await update(inputs('textarea')[1], 'Pay\nConfirm');
  await update(inputs('textarea')[2], 'Finish');
  await view.click('Français');
  assert.equal(inputs('option').length, 1);
  await view.click('Add article');
  await view.click('Remove article');
  await view.click('English');
  assert.equal(inputs('option').length, 2);
  await update(inputs('select')[0], '1');
  await view.click('Preview changes');
  assert.deepEqual(inputs('li').map(item => item.children), ['Step', 'Pay', 'Confirm']);
  await view.click('Back to editing');
  assert.equal(inputs('textarea')[0].value, 'First\n\nSecond');
  await view.click('Preview changes');
  await view.click('Publish both languages');
  assert.equal(published.fr.articles.length, 1);
  assert.deepEqual(published.en.articles[1], {
    title: 'Article 2',
    paragraphs: ['First', 'Second'],
    steps: ['Pay', 'Confirm'],
    afterSteps: ['Finish']
  });
});

test('server limits, invalid replies and optional fields are handled without rewriting untouched translations', async () => {
  const { checkedEdition, prepareTerms, termsIssue } = await helpers;
  const article = { title: 'One', paragraphs: ['Original'] };
  const doc = { title: 'Terms', company: 'Fondeka', articles: [article] };
  const edition = { version: 1, en: doc, fr: { ...doc, articles: [{ ...article, paragraphs: ['  Français  '] }] } };
  assert.throws(() => checkedEdition({ ...edition, version: 0 }));
  assert.throws(() => checkedEdition({ ...edition, fr: { ...doc, articles: [null] } }));
  assert.throws(() => checkedEdition({ ...edition, en: { ...doc, articles: [{ ...article, steps: 'wrong' }] } }));
  assert.equal(termsIssue(edition), null);
  for (const invalid of [
    { title: ' ' },
    { company: 'x'.repeat(301) },
    { articles: [] },
    { articles: Array(151).fill(article) }
  ]) {
    assert.equal(termsIssue({ ...edition, fr: { ...doc, ...invalid } }).lang, 'fr');
  }
  for (const invalid of [
    { paragraphs: [] },
    { paragraphs: ['x'.repeat(12001)] },
    { steps: Array(151).fill('step') },
    { afterSteps: [null] }
  ]) {
    assert.equal(termsIssue({ ...edition, en: { ...doc, articles: [article, { ...article, ...invalid }] } }).index, 1);
  }
  assert.match(
    termsIssue({
      ...edition,
      en: { ...doc, articles: [{ ...article, paragraphs: Array(30).fill('x'.repeat(12000)) }] }
    }).message,
    /350,000/
  );
  const cleaned = prepareTerms(
    { ...edition, en: { ...doc, articles: [{ ...article, steps: ['  '], afterSteps: ['  Closing '] }] } },
    edition
  );
  assert.equal(cleaned.fr, edition.fr);
  assert.deepEqual(cleaned.en.articles[0], { ...article, afterSteps: ['Closing'] });
});

test('a failed or unconfirmed publication preserves edits and double-clicks send once', async () => {
  let calls = 0;
  let finish;
  const view = await mount('SUPER_ADMIN', (draft) => {
    calls++;
    return new Promise((resolve) => {
      finish = () => resolve(draft);
    });
  });
  await edit(view);
  const submit = view.button('Publish both languages').onClick;
  const first = submit();
  await submit();
  assert.equal(calls, 1);
  finish();
  await first;
  await view.flush();
  assert.match(view.text(), /Publication unconfirmed/);
  await view.click('English');
  assert.match(view.text(), /New paragraph/);
  assert.ok(view.button('Download draft'));
});

test('terms use a single authenticated, uncached endpoint and preserve conflicts', async (t) => {
  const { api } = await load('api');
  const previous = global.fetch;
  t.after(() => {
    global.fetch = previous;
    api.setAuthToken(null);
  });
  const calls = [];
  global.fetch = async (url, init) => {
    assert.equal(new URL(url, 'https://example.invalid').pathname, '/admin-api/registration-policy-config/terms');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.headers.Authorization, 'Bearer mock');
    calls.push([init.method || 'GET', init.body && JSON.parse(init.body)]);
    return Response.json({}, { status: init.method === 'PUT' ? 409 : 200 });
  };
  api.setAuthToken('mock');
  const draft = { version: 2, en: { title: 'Terms' }, fr: { title: 'Conditions' } };
  await api.registrationPolicyConfig.terms();
  await assert.rejects(api.registrationPolicyConfig.publishTerms(draft), { status: 409 });
  assert.deepEqual(calls, [
    ['GET', undefined],
    ['PUT', draft]
  ]);
});
