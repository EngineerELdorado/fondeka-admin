const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent, compileComponent } = require('./helpers/component-harness.cjs');

const helpers = import(
  'data:text/javascript;base64,' + readFileSync(path.join(__dirname, '../lib/growth.js')).toString('base64')
);
const levels = ['REPEAT_DAYS', 'ONE_DAY_SUCCESS', 'TRIED_ONLY', 'RECENT_UNUSED', 'OLDER_UNUSED'];
const catalog = {
  appReturnPriorities: levels,
  channels: ['EMAIL', 'SMS', 'WHATSAPP', 'PUSH', 'ANNOUNCEMENT'],
  topics: ['TIPS'],
  routes: { HOME: 'https://www.fondeka.com/HomeScreen' },
  markets: ['CD'],
  actions: ['FUND_WALLET']
};

test('app return keeps a missing token goal and rejects unrelated campaigns', async () => {
  const { buildPlan } = await helpers;
  const draft = {
    name: 'Return',
    messages: { SMS: { subject: 'Hi', body: 'Open Fondeka', route: 'HOME' } },
    maxPeople: 100,
    mode: 'INTERNAL',
    goal: null,
    recurring: true,
    endAt: Date.now() + 86400000,
    controlPercent: 10,
    windowDays: 14
  };
  const audience = { filter: { countries: ['CD'] }, topic: 'TIPS', locale: 'fr', appReturn: levels.slice(0, 2) };
  assert.deepEqual(buildPlan(draft, audience, ['SMS'], catalog).audience, audience);
  for (const appReturn of [null, [], ['UNKNOWN']]) {
    assert.throws(() => buildPlan(draft, { ...audience, appReturn }, ['SMS'], catalog));
  }
  assert.throws(() => buildPlan({ ...draft, mode: 'CSV' }, audience, ['SMS'], catalog));
  assert.throws(() => buildPlan({ ...draft, goal: 'FUND_WALLET' }, audience, ['SMS'], catalog));
  assert.throws(() => buildPlan(draft, audience, ['PUSH'], catalog));
});

test('app return starts with prior customers and allows a reviewed draft at zero reach', async () => {
  let saved;
  const CountryField = () => null;
  const tiers = levels.map((priority) => ({
    priority,
    accounts: 4,
    verifiedEmails: 4,
    verifiedPhones: 2,
    eligible: 0,
    routes: {}
  }));
  const ui = await mountComponent(path.resolve(__dirname, '../app/(dashboard)/dashboard/growth/AppReturn.js'), {
    exportName: 'AppReturn',
    props: {
      canWrite: true,
      catalog,
      intent: async (method, plan) => {
        saved = plan;
        return { id: 'draft' };
      },
      onCreated: () => {}
    },
    modules: {
      '@/lib/growth': await helpers,
      './Audience': { CountryField, CopyFields: () => null },
      './Readiness': { ChannelStatus: () => null },
      './GrowthInfo': {},
      './growth.module.css': {},
      './return.module.css': {},
      './shared': {
        growth: {},
        ActionField: () => null,
        useRead: () => ({ data: { tiers } }),
        useGrowth: () => ({ t: (en) => en, n: String, date: String, label: String, locale: 'en' })
      }
    }
  });
  assert.match(ui.text(), /No eligible invitations yet/);
  assert.ok(ui.button('Save draft').disabled);
  ui.nodes()
    .find((node) => node.type === CountryField)
    .props.apply({ countries: ['CD'] });
  ui.nodes()
    .find((node) => node.type === 'select')
    .props.onChange({ target: { value: 'fr' } });
  await ui.flush();
  assert.ok(!ui.button('Save draft').disabled);
  await ui
    .nodes()
    .find((node) => node.type === 'form')
    .props.onSubmit({ preventDefault() {} });
  assert.deepEqual(saved.audience.appReturn, levels.slice(0, 2));
  assert.equal(saved.audience.locale, 'fr');
  assert.equal(saved.goal, null);
  assert.match(saved.messages.SMS.body, /Ouvrez Fondeka/);
  assert.equal(saved.messages.WHATSAPP.template, 'fondeka_growth_return_wallet_v1');
  assert.equal(saved.messages.SMS.route, 'HOME');
  assert.equal(saved.recurring, false);
  assert.equal(saved.maxPeople, 100);
  for (const locale of ['en', 'fr'])
    for (const theme of ['wallet', 'cards', 'bills', 'everyday']) {
      const messages = ui.modules.invitations(locale, theme);
      assert.ok(messages.SMS.body.length <= 320);
      assert.match(messages.WHATSAPP.template, /^fondeka_growth_[a-z0-9_]+$/);
      assert.ok(Object.values(messages).every((m) => m.route === 'HOME' && m.body.includes('Fondeka')));
    }
  ui.unmount();
});

const folder = path.resolve(__dirname, '../app/(dashboard)/dashboard/growth');
const asOf = '2026-12-29T20:00:00Z';
const tier = (priority, accounts, routes = {}) => ({
  priority,
  accounts,
  verifiedEmails: accounts,
  verifiedPhones: accounts,
  eligible: Object.values(routes).reduce((a, b) => a + b, 0),
  routes
});

test('older catalogs hide App return and a normal campaign still needs a transaction goal', async () => {
  const { hasAppReturn, buildPlan } = await helpers;
  for (const appReturnPriorities of [undefined, [], null, 'REPEAT_DAYS']) {
    assert.equal(hasAppReturn({ appReturnPriorities }), false);
  }
  assert.ok(hasAppReturn(catalog));
  assert.throws(
    () =>
      buildPlan(
        { name: 'Regular', goal: null, mode: 'INTERNAL' },
        { filter: { countries: ['CD'] }, topic: 'TIPS', locale: 'en' },
        ['SMS'],
        catalog
      ),
    /campaign goal/
  );
});

test('catalog ranking drives the comparison, and only selected rows contribute to channel allocation', async () => {
  const { appReturnPreview, appReturnTotals, appReturnChannels } = await helpers;
  const tiers = [
    tier(levels[0], 120, { WHATSAPP: 5, SMS: 14 }),
    tier(levels[1], 80),
    tier(levels[2], 13, { SMS: 1 }),
    tier(levels[3], 10),
    tier(levels[4], 20)
  ];
  const preview = (rows) => appReturnPreview({ asOf, tiers: rows }, levels, appReturnChannels);
  assert.deepEqual(preview([...tiers].reverse()).tiers, tiers);
  assert.deepEqual(appReturnTotals(tiers, levels.slice(0, 2), appReturnChannels), {
    missing: 243,
    accounts: 200,
    eligible: 19,
    routes: { WHATSAPP: 5, SMS: 14 }
  });
  assert.equal(appReturnTotals(tiers, levels, appReturnChannels).eligible, 20);
  assert.deepEqual(appReturnTotals(tiers, [levels[1]], ['SMS']).routes, { SMS: 0 });
  const withFailures = tiers.map((row) => ({ ...row, failedRetiredPush: 2 }));
  assert.equal(appReturnTotals(preview(withFailures).tiers, [levels[0]], ['SMS']).failedRetiredPush, 10);
  assert.equal(appReturnTotals([tiers[0], ...withFailures.slice(1)], levels, ['SMS']).failedRetiredPush, undefined);
  assert.throws(() => preview([{ ...tiers[0], failedRetiredPush: 121 }, ...tiers.slice(1)]));
  for (const rows of [
    [],
    tiers.slice(1),
    [tiers[1], ...tiers.slice(1)],
    [{ ...tiers[0], eligible: 0 }, ...tiers.slice(1)]
  ])
    assert.throws(() => preview(rows));
});

test('app return preview is authenticated, abortable, private and separate from per-channel previews', async (t) => {
  const { api } = await import(
    'data:text/javascript;base64,' + readFileSync(path.resolve(folder, '../../../../lib/api.js')).toString('base64')
  );
  const signal = new AbortController().signal;
  const payload = { audience: { filter: {}, locale: 'en', topic: 'TIPS', appReturn: levels }, channels: ['SMS'] };
  const old = global.fetch;
  t.after(() => {
    global.fetch = old;
  });
  global.fetch = async (url, init) => {
    assert.equal(new URL(url, 'https://test.invalid').pathname, '/admin-api/growth/app-return/preview');
    assert.equal(init.method, 'POST');
    assert.equal(init.signal, signal);
    assert.equal(init.cache, 'no-store');
    assert.equal(init.headers.Authorization, 'Bearer simulated');
    assert.deepEqual(JSON.parse(init.body), payload);
    return Response.json({ asOf, tiers: levels.map((p) => tier(p, 0)) });
  };
  api.setAuthToken('simulated');
  assert.equal((await api.growth.appReturn(payload, signal)).tiers.length, levels.length);
});

test('app return plans enforce Home, Tips, bounded plain copy, and the submitted WhatsApp body for this language', async () => {
  const { buildPlan } = await helpers;
  const copy = { subject: 'Explore Wallet', body: 'Open Fondeka', route: 'HOME', template: 'fondeka_growth_wallet_v1' };
  const target = {
    filter: { countries: ['CD'], lastSuccess: 'FUND_WALLET' },
    topic: 'TIPS',
    locale: 'en',
    appReturn: [levels[0]]
  };
  const settings = {
    ...catalog,
    routes: { ...catalog.routes, CARDS: 'https://fondeka.com/cards' },
    whatsappTemplates: [{ locale: 'en', topic: 'TIPS', copy }]
  };
  function build(message = {}, channel = 'WHATSAPP', audience = {}, patch = {}) {
    return buildPlan(
      {
        name: 'App return',
        mode: 'INTERNAL',
        endAt: Date.now() + 86400000,
        goal: null,
        controlPercent: 10,
        maxPeople: 100,
        windowDays: 14,
        messages: { [channel]: { ...copy, ...message } },
        ...patch
      },
      { ...target, ...audience },
      [channel],
      settings
    );
  }
  assert.deepEqual(build().messages, { WHATSAPP: copy });
  assert.throws(() => build({ body: 'A new message' }));
  assert.equal(
    build({ body: 'A new message', template: 'fondeka_growth_wallet_v2' }).messages.WHATSAPP.body,
    'A new message'
  );
  assert.throws(() => build({ template: 'fondeka_growth_UPPER' }));
  for (const [channel, size] of [
    ['WHATSAPP', 900],
    ['SMS', 320]
  ]) {
    const valid = { body: 'a'.repeat(size), template: 'fondeka_growth_wallet_v2' };
    assert.deepEqual(build(valid, channel).audience, target);
    for (const invalid of [
      { body: valid.body + 'a' },
      { subject: '' },
      { subject: 'hi\nthere' },
      { subject: '{{name}}' },
      { body: 'https://example.org' },
      { route: 'CARDS' }
    ])
      assert.throws(() => build(invalid, channel));
  }
  for (const invalid of [{ topic: 'NEWS' }, { locale: 'es' }, { filter: {} }, { appReturn: [levels[0], levels[0]] }])
    assert.throws(() => build({}, 'SMS', invalid));
  for (const invalid of [
    { name: ' ' },
    { name: 'a'.repeat(121) },
    { maxPeople: 0 },
    { endAt: Date.now() },
    { windowDays: 31 }
  ])
    assert.throws(() => build({}, 'SMS', {}, invalid));
});

// Exercise the actual request hook, including AbortSignal and response identity on refresh.
const sharedModule = compileComponent(path.join(folder, 'shared.js'));
async function testModules(growth) {
  const compile = await sharedModule;
  const lib = await helpers;
  return (hooks) => {
    const shared = compile(hooks, {
      '@/lib/api': { api: { growth } },
      '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'en' }) },
      '@/lib/growth': lib,
      '@/lib/transaction-actions': {},
      '@/components/CatalogSelect': {},
      './GrowthInfo': {},
      './growth.module.css': {}
    });
    return {
      './shared': shared,
      '@/lib/growth': lib,
      './growth.module.css': {},
      './return.module.css': {},
      './Audience': { CountryField: 'countries', CopyFields: 'editor', useReach: () => ({}) },
      './GrowthInfo': {},
      './Readiness': {},
      './EmailReach': {},
      './Filters': {},
      './ConsentReport': {},
      './UserExport': { useExportPreview: () => ({}) }
    };
  };
}

test('changing markets, product, language and channels cancels old counts and preserves edits across retries', async () => {
  const calls = [];
  let resolveFirst,
    fail = false,
    saved;
  const growth = {
    appReturn: (body, signal) => {
      calls.push({ body, signal });
      if (calls.length === 1)
        return new Promise((resolve) => {
          resolveFirst = resolve;
        });
      if (fail) throw new Error('offline');
      return { asOf, tiers: levels.map((p) => ({ ...tier(p, 25, { [body.channels[0]]: 1 }), failedRetiredPush: 3 })) };
    },
    create: async (plan) => {
      saved = plan;
      return { id: 'draft', state: 'DRAFT' };
    }
  };
  const { intentStore } = await helpers;
  const ui = await mountComponent(path.join(folder, 'AppReturn.js'), {
    exportName: 'AppReturn',
    props: {
      canWrite: true,
      catalog: { ...catalog, enabled: ['PUSH', 'SMS', 'WHATSAPP'] },
      intent: intentStore(() => 'key'),
      onCreated: (id) => assert.equal(id, 'draft')
    },
    modules: await testModules(growth)
  });
  await ui.flush();
  assert.deepEqual(calls[0].body, {
    audience: { filter: {}, topic: 'TIPS', locale: 'en', appReturn: levels },
    channels: ['SMS', 'WHATSAPP']
  });
  const country = () => ui.nodes().find((node) => node.type === 'countries').props;
  const editor = () => ui.nodes().find((node) => node.type === 'editor').props;
  const submit = () =>
    ui
      .nodes()
      .find((node) => node.type === 'form')
      .props.onSubmit({ preventDefault() {} });
  editor().change({ body: 'Custom wallet' });
  country().apply({ countries: ['CD'] });
  await ui.flush();
  assert.equal(calls[0].signal.aborted, true);
  resolveFirst({ asOf, tiers: levels.map((p) => tier(p, 999)) });
  await ui.flush();
  assert.match(ui.text(), /Missing push125Selected accounts50Eligible people2/);
  assert.match(ui.text(), /failed push to a retired token\s*·\s*15/);
  const filter = (value) =>
    ui
      .nodes()
      .find((node) => node.type?.name === 'ActionField')
      .props.onChange(value);
  filter('FUND_WALLET');
  await ui.flush();
  assert.deepEqual(calls.at(-1).body.audience.filter, { countries: ['CD'], lastSuccess: 'FUND_WALLET' });
  filter('');
  await ui.flush();
  assert.deepEqual(calls.at(-1).body.audience.filter, { countries: ['CD'] });
  const changeSelect = async (index, value) => {
    ui.nodes()
      .filter((node) => node.type === 'select')
      [index].props.onChange({ target: { value } });
    await ui.flush();
  };
  await changeSelect(0, 'fr');
  editor().change({ body: 'Mon texte' });
  await changeSelect(1, 'cards');
  assert.notEqual(editor().copy.body, 'Mon texte');
  await changeSelect(1, 'wallet');
  assert.equal(editor().copy.body, 'Mon texte');
  await changeSelect(0, 'en');
  const toggleSms = async () => {
    ui.nodes()
      .find((node) => node.props.type === 'checkbox')
      .props.onChange();
    await ui.flush();
  };
  await toggleSms();
  assert.deepEqual(calls.at(-1).body.channels, ['WHATSAPP']);
  assert.match(ui.text(), /WhatsApp · 2/);
  await toggleSms();
  assert.deepEqual(calls.at(-1).body.channels, ['SMS', 'WHATSAPP']);
  assert.equal(editor().copy.body, 'Custom wallet');
  fail = true;
  await ui.click('Refresh');
  assert.equal(ui.button('Save draft').disabled, true);
  assert.doesNotMatch(ui.text(), /Missing push|No eligible invitations yet/);
  await submit();
  assert.equal(saved, undefined);
  fail = false;
  await ui
    .nodes()
    .find((node) => node.type?.name === 'ReadState')
    .props.query.retry();
  await ui.flush();
  await submit();
  assert.equal(saved.messages.SMS.body, 'Custom wallet');
  assert.deepEqual(Object.keys(saved.messages), ['SMS', 'WHATSAPP']);
  assert.equal(saved.channels, undefined);
  assert.equal(saved.windowDays, 14);
  assert.equal(saved.controlPercent, 10);
  assert.match(saved.endAt, /T23:59:59\.000Z$/);
  ui.unmount();
});

function returnDetails(recurring = false) {
  return {
    run: { id: 'return', state: 'DRAFT', version: 3, people: 0, contacts: 0, controls: 0 },
    author: 7,
    deliveries: [],
    outcomes: [],
    definition: {
      mode: 'INTERNAL',
      name: 'Return',
      recurring,
      goal: null,
      controlPercent: 10,
      windowDays: 14,
      endAt: new Date(Date.now() + 86400000).toISOString(),
      messages: { SMS: { route: 'HOME' }, WHATSAPP: { route: 'HOME' } },
      audience: { filter: { countries: ['CD'] }, appReturn: [levels[1]], topic: 'TIPS', locale: 'fr' }
    }
  };
}

test('launch uses saved priorities, a fresh preview, confirmation and current readiness even for recurring drafts', async () => {
  const { intentStore } = await helpers;
  const data = {
    dailyLimit: 200,
    unsubscribeConfigured: true,
    approvedRoutes: ['HOME'],
    markets: ['CD'],
    channels: ['WHATSAPP', 'SMS'].map((channel) => ({
      channel,
      enabled: true,
      worker_ready: true,
      last_ready_at: new Date().toISOString()
    }))
  };
  const previews = [],
    writes = [];
  let eligible = 0,
    ready = true;
  const growth = {
    appReturn(body) {
      previews.push(body);
      return { asOf, tiers: [tier(levels[1], 10, { WHATSAPP: eligible })] };
    },
    review(id, payload, key) {
      writes.push({ id, payload, key });
    }
  };
  const open = async (recurring) => {
    const details = returnDetails(recurring);
    const ui = await mountComponent(path.join(folder, 'Campaigns.js'), {
      exportName: 'Decision',
      modules: await testModules(growth),
      props: {
        details,
        actor: { id: 7, review: true },
        catalog,
        blocked: [],
        busy: false,
        setBusy() {},
        reload() {},
        readiness: { data, check: async () => (ready ? data : { ...data, unsubscribeConfigured: false }) },
        intent: intentStore(() => 'review-key')
      }
    });
    await ui.flush();
    assert.deepEqual(previews.at(-1), { audience: details.definition.audience, channels: ['SMS', 'WHATSAPP'] });
    return ui;
  };
  const once = await open(false);
  assert.ok(once.button('Start').disabled);
  assert.match(once.text(), /one-time invitation needs/);
  once.unmount();
  const recurring = await open(true);
  assert.match(recurring.text(), /newly eligible people/);
  assert.ok(!recurring.button('Start').disabled);
  await recurring.click('Start');
  assert.equal(writes.length, 0);
  ready = false;
  await recurring.click('Confirm · Start');
  assert.equal(writes.length, 0);
  assert.match(recurring.text(), /Readiness changed/);
  recurring.unmount();
  ready = true;
  eligible = 1;
  const changed = await open(false);
  assert.ok(!changed.button('Start').disabled);
  eligible = 0;
  await changed.click('Start');
  assert.ok(changed.button('Confirm · Start').disabled);
  assert.equal(writes.length, 0);
  changed.unmount();
  eligible = 1;
  const fresh = await open(false);
  await fresh.click('Start');
  await fresh.click('Confirm · Start');
  assert.deepEqual(writes, [{ id: 'return', payload: { version: 3, operation: 'START' }, key: 'review-key' }]);
  fresh.unmount();
});

test('app return compares mature registrations by arm, keeping ongoing activity and deliveries separate', async () => {
  const details = returnDetails();
  details.run.state = 'FINISHED';
  details.outcomes = [
    { control: true, assigned: 15, mature: 10, seen: 9, registered: 2, converted: 1 },
    { control: false, assigned: 100, mature: 50, seen: 80, registered: 52, converted: 20 }
  ];
  details.liftPercentagePoints = 30;
  details.deliveries = [{ channel: 'EMAIL', state: 'DELIVERED', members: 88, unsubscribed: 1 }];
  const ui = await mountComponent(path.join(folder, 'Campaigns.js'), {
    exportName: 'Results',
    props: { details },
    modules: await testModules({})
  });
  assert.match(
    ui.text(),
    /Campaign40%.*Mobile activity so far · 80.*registrations so far · 52.*20 \/ 50.*Control10%.*1 \/ 10/
  );
  assert.match(ui.text(), /\+30 points/);
  assert.doesNotMatch(ui.text(), /transaction creation time/i);
  const deliveryTable = ui.nodes().find((node) => node.type?.name === 'Table');
  assert.equal(deliveryTable.props.rows[0][2], '88');
  details.outcomes[0].mature = 0;
  details.outcomes[0].converted = 0;
  await ui.flush();
  assert.match(ui.text(), /Control—.*Observed difference—/);
  details.outcomes = [];
  await ui.flush();
  assert.match(ui.text(), /Campaign—.*Control—/);
  ui.unmount();
});
