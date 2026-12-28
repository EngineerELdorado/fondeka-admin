const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent } = require('./helpers/component-harness.cjs');

const load = (file) =>
  import('data:text/javascript;base64,' + readFileSync(path.join(__dirname, '..', file)).toString('base64'));
const helpers = load('lib/growth.js');
const catalog = {
  signals: ['SECOND_DAY_DUE', 'DECLINING', 'SANDBOX_ONLY'],
  stages: ['ACTIVE', 'LAPSED_30'],
  events: ['UNSAFE', 'INTEREST', 'REQUESTED_HELP', 'GUIDE_VIEW'],
  ownership: ['POS', 'API', 'STORE'],
  actions: ['SEND_AIRTIME', 'SEND_DATA_BUNDLES'],
  channels: ['EMAIL', 'PUSH', 'ANNOUNCEMENT', 'SMS', 'WHATSAPP'],
  topics: ['TIPS'],
  routes: { HOME: 'https://fondeka.com/home' },
  markets: ['CD'],
  enabled: ['EMAIL', 'PUSH'],
  health: [],
  exportsEnabled: true
};
const session = (role) => ({ tokens: { accessToken: { payload: { 'cognito:groups': [role] } } } });
const admin = (role) => ({ id: 42, role, reportAccess: { restricted: false } });
const author = { id: 7, review: true },
  reviewer = { id: 42, review: true };
const now = Date.parse('2026-12-01T10:00:00Z');
const member = '11111111-2222-4333-8444-555555555555';
const audience = { filter: { countries: ['CD'], signals: ['SECOND_DAY_DUE'] }, topic: 'TIPS', locale: 'fr' };
const copy = { subject: 'Bienvenue', body: 'Découvrez nos services.', route: 'HOME' };
const plan = {
  name: 'Test',
  audience,
  mode: 'INTERNAL',
  goal: 'SEND_AIRTIME',
  recurring: false,
  controlPercent: 20,
  windowDays: 14,
  maxPeople: 100,
  endAt: new Date(now + 86400000).toISOString(),
  messages: { EMAIL: copy }
};
const draft = { run: { id: member, state: 'DRAFT', version: 0 }, definition: plan, author: 7 };

test('Growth requires an unrestricted admin session and checks both profile and token for review', async () => {
  const { growthAccess } = await helpers;
  for (const role of ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT', 'STAFF']) {
    const rights = growthAccess(session(role), admin(role));
    assert.equal(rights.read, ['ADMIN', 'SUPER_ADMIN'].includes(role));
    assert.equal(rights.review, role === 'SUPER_ADMIN');
  }
  assert.equal(growthAccess(session('ADMIN'), admin('SUPER_ADMIN')).review, false);
  assert.equal(growthAccess(session('SUPER_ADMIN'), admin('ADMIN')).review, false);
  assert.equal(growthAccess(session('ADMIN'), { ...admin('ADMIN'), reportAccess: { restricted: true } }).read, false);
  assert.equal(growthAccess(null, admin('SUPER_ADMIN')).read, false);
});

test('filter applies only selected catalog fields and ideas intersect without mutating applied filters', async () => {
  const { buildFilter, withSignal, reportMonths } = await helpers;
  assert.deepEqual(buildFilter({ countries: '', stages: [], unused: 'field', minAgeDays: '' }, catalog), {});
  const filter = buildFilter(
    {
      countries: 'cd, KE CD',
      signals: ['DECLINING'],
      stages: ['ACTIVE', 'LAPSED_30'],
      used: 'SEND_AIRTIME',
      neverUsed: 'SEND_DATA_BUNDLES',
      minAgeDays: '0',
      minSuccesses: '2',
      event: 'INTEREST',
      excludeEvent: 'GUIDE_VIEW',
      product: 'api',
      owns: ['API'],
      excludes: ['POS']
    },
    catalog
  );
  assert.deepEqual(filter, {
    countries: ['CD', 'KE'],
    signals: ['DECLINING'],
    stages: ['ACTIVE', 'LAPSED_30'],
    used: 'SEND_AIRTIME',
    neverUsed: 'SEND_DATA_BUNDLES',
    minAgeDays: 0,
    minSuccesses: 2,
    event: 'INTEREST',
    excludeEvent: 'GUIDE_VIEW',
    product: 'API',
    owns: ['API'],
    excludes: ['POS']
  });
  assert.deepEqual(withSignal(filter, 'SANDBOX_ONLY'), { ...filter, signals: ['DECLINING', 'SANDBOX_ONLY'] });
  assert.deepEqual(withSignal(filter, 'DECLINING'), filter);
  assert.deepEqual(filter.signals, ['DECLINING']);
  for (const patch of [
    { signals: ['UNKNOWN'] },
    { countries: 'COD' },
    { minAgeDays: 32, maxAgeDays: 12 },
    { minSuccesses: 1000001 },
    { owns: ['POS'], excludes: ['POS'] },
    { lastFailure: 'UNLISTED' },
    { event: 'UNSAFE' },
    { excludeEvent: 'REQUESTED_HELP' },
    { product: 'API' }
  ])
    assert.throws(() => buildFilter(patch, catalog));
  assert.deepEqual([0, 1, 6, 24, 25, 1.5].map(reportMonths), [false, true, true, true, false, false]);
});

test('cohorts divide by mature accounts and distinguish zero from unavailable', async () => {
  const { cohortWindows, percent } = await helpers;
  const row = {
    signups: 100,
    activated_7: 15,
    mature_7: 50,
    active_days_30_59: 0,
    mature_60: 7,
    active_days_60_89: 0,
    mature_90: 0
  };
  assert.deepEqual(
    cohortWindows.map(([a, b]) => percent(row[a], row[b])),
    [30, 0, null]
  );
  assert.equal(percent(-1, 5), -20);
});

test('draft sends only selected channels with bounded settings, explicit countries and plain reviewed copy', async () => {
  const { buildPlan } = await helpers;
  const build = (patch = {}, codes = ['EMAIL'], target = audience) =>
    buildPlan({ ...plan, ...patch }, target, codes, catalog, now);
  assert.deepEqual(build({ messages: { EMAIL: copy, PUSH: copy }, maxPeople: '100' }), plan);
  assert.deepEqual(Object.keys(build({ messages: { EMAIL: copy, PUSH: copy } }, ['EMAIL', 'PUSH']).messages), [
    'EMAIL',
    'PUSH'
  ]);
  assert.throws(() => build({}, [], audience));
  assert.throws(() => build({}, ['EMAIL'], { ...audience, filter: {} }));
  assert.throws(() => build({}, ['EMAIL'], { ...audience, locale: 'es' }));
  for (const patch of [
    { endAt: new Date(now).toISOString() },
    { endAt: new Date(now + 91 * 86400000).toISOString() },
    { goal: '' },
    { maxPeople: 50001 },
    { controlPercent: 51 },
    { windowDays: 0 },
    { windowDays: 31 },
    { mode: 'CSV', recurring: true }
  ])
    assert.throws(() => build(patch));
  for (const patch of [{ body: 'Visit www.example.com' }, { subject: 'line\nbreak' }, { body: '{{user}}' }, { route: 'OTHER' }])
    assert.throws(() => build({ messages: { EMAIL: { ...copy, ...patch } } }));
  const wa = { ...copy, template: 'fondeka_growth_tips_fr' };
  assert.equal(build({ messages: { WHATSAPP: wa } }, ['WHATSAPP']).messages.WHATSAPP.template, wa.template);
  assert.throws(() => build({ messages: { WHATSAPP: copy } }, ['WHATSAPP']));
  assert.throws(() => build({ messages: { WHATSAPP: { ...wa, body: 'a'.repeat(901) } } }, ['WHATSAPP']));
  assert.throws(() => build({ messages: { SMS: { ...copy, body: 'a'.repeat(321) } } }, ['SMS']));
  assert.throws(() => build({ mode: 'CSV', messages: { PUSH: copy } }, ['PUSH']));
  assert.throws(() => build({ mode: 'CSV', messages: { SMS: copy, EMAIL: copy } }, ['SMS', 'EMAIL']));
  assert.equal(build({ mode: 'CSV' }).mode, 'CSV');
});

test('author, state, expiry, server switches and safety pauses govern approval controls', async () => {
  const { campaignActions } = await helpers;
  const email = {
    channel: 'EMAIL',
    enabled: true,
    worker_ready: true,
    last_ready_at: new Date(now - 3000).toISOString(),
    paused_reason: null
  };
  const status = {
    channels: [email],
    markets: ['CD'],
    approvedRoutes: ['HOME'],
    exportsEnabled: true,
    unsubscribeConfigured: true,
    dailyLimit: 100
  };
  const actions = (state, actor = reviewer, config = {}, patch = {}) =>
    campaignActions(
      { ...draft, run: { ...draft.run, state }, definition: { ...plan, ...patch } },
      actor,
      { ...status, ...config },
      now
    );
  assert.deepEqual(actions('DRAFT', author), ['CANCEL']);
  assert.deepEqual(actions('DRAFT', { id: 42, review: false }), []);
  assert.deepEqual(actions('DRAFT'), ['START', 'CANCEL']);
  assert.deepEqual(actions('PAUSED', author), ['CANCEL']);
  assert.deepEqual(actions('PAUSED'), ['RESUME', 'CANCEL']);
  assert.deepEqual(actions('RUNNING', author), ['PAUSE', 'CANCEL']);
  for (const config of [
    { channels: [] },
    { markets: [] },
    { dailyLimit: 0 },
    { unsubscribeConfigured: false },
    { approvedRoutes: [] },
    { channels: [{ ...email, enabled: false }] },
    { channels: [{ ...email, worker_ready: false }] },
    { channels: [{ ...email, last_ready_at: new Date(now - 45000).toISOString() }] },
    { channels: [{ ...email, paused_reason: 'COMPLAINT' }] }
  ])
    assert.deepEqual(actions('DRAFT', reviewer, config), ['CANCEL']);
  assert.deepEqual(actions('DRAFT', reviewer, {}, { endAt: new Date(now).toISOString() }), ['CANCEL']);
  assert.deepEqual(campaignActions(draft, reviewer, null, now), ['CANCEL']);
  const offline = {
    dailyLimit: 0,
    approvedRoutes: [],
    channels: [{ ...email, enabled: false, worker_ready: false, last_ready_at: null }]
  };
  assert.deepEqual(actions('DRAFT', reviewer, offline, { mode: 'CSV' }), ['EXPORT', 'CANCEL']);
  const userPlan = { mode: 'USER_CSV', messages: {}, fields: ['NAME', 'EMAIL'] };
  assert.deepEqual(actions('DRAFT', reviewer, offline, userPlan), ['EXPORT', 'CANCEL']);
  for (const bad of [
    { markets: [] },
    { unsubscribeConfigured: false },
    { exportsEnabled: false },
    { channels: [{ ...email, paused_reason: 'PAUSED' }] }
  ])
    assert.deepEqual(actions('DRAFT', reviewer, bad, userPlan), ['CANCEL']);
  assert.deepEqual(actions('DRAFT', author, offline, userPlan), ['CANCEL']);
  assert.deepEqual(actions('DRAFT', reviewer, offline, { ...userPlan, fields: ['EMAIL', 'PHONE'], phoneChannel: 'WHATSAPP' }), [
    'CANCEL'
  ]);
  assert.deepEqual(
    actions(
      'DRAFT',
      reviewer,
      { unsubscribeConfigured: false, channels: [{ ...email, channel: 'ANNOUNCEMENT' }] },
      { messages: { ANNOUNCEMENT: copy } }
    ),
    ['START', 'CANCEL']
  );
  assert.deepEqual(actions('DRAFT', author, {}, { mode: 'CSV' }), ['CANCEL']);
  assert.deepEqual(actions('DRAFT', reviewer, { exportsEnabled: false }, { mode: 'CSV' }), ['CANCEL']);
  assert.deepEqual(actions('EXPORTED', reviewer, {}, { mode: 'CSV' }), []);
  assert.deepEqual(actions('DRAFT', author, {}, { messages: { WHATSAPP: copy } }), ['CANCEL']);
  assert.deepEqual(actions('DRAFT', reviewer, {}, { messages: { WHATSAPP: copy } }), ['TEMPLATE', 'CANCEL']);
});

test('retries keep the key only for the same operation, version and payload', async () => {
  const { intentStore } = await helpers;
  let index = 0;
  const run = intentStore(() => String(++index));
  const keys = [];
  const fail = async (_, key) => {
    keys.push(key);
    throw Error('timeout');
  };
  const ok = async (_, key) => keys.push(key);
  await assert.rejects(run('create', plan, fail));
  await run('create', { ...plan, name: 'Changed' }, ok);
  await run('create', plan, ok);
  await run('create', plan, ok);
  const review = { operation: 'START', version: 0 };
  await assert.rejects(run('review:1', review, fail));
  await run('review:1', { ...review, version: 1 }, ok);
  await run('review:2', review, ok);
  await run('review:1', review, ok);
  assert.deepEqual(keys, ['1', '2', '1', '3', '4', '5', '6', '4']);
});

test('preflight accepts opaque references only and feedback retains stable event IDs', async () => {
  const { parseBatch } = await helpers;
  const row = { channel: 'EMAIL', member, eventId: 'platform.7', outcome: 'OPT_OUT' };
  assert.deepEqual(parseBatch(JSON.stringify([row]), true), [row]);
  assert.deepEqual(parseBatch(JSON.stringify([member, member]), false), [member]);
  for (const input of ['{}', '[]', 'bad', JSON.stringify(['user@example.com']), JSON.stringify(Array(501).fill(member))])
    assert.throws(() => parseBatch(input, false));
  for (const patch of [{ member: '42' }, { outcome: 'VIEW' }, { channel: 'ALL' }, { eventId: '' }])
    assert.throws(() => parseBatch(JSON.stringify([{ ...row, ...patch }]), true));
});

test('admin API uses private requests and separate CSV, preflight, template and decision endpoints', async (t) => {
  const { api } = await load('lib/api.js');
  const original = global.fetch;
  t.after(() => {
    global.fetch = original;
  });
  const calls = [];
  global.fetch = async (url, init) => {
    assert.equal(init.cache, 'no-store');
    assert.equal(init.headers.Authorization, 'Bearer test-admin');
    const u = new URL(url, 'https://test.invalid');
    assert.ok(u.pathname.startsWith('/admin-api/growth/'));
    calls.push([
      init.method || 'GET',
      u.pathname.slice('/admin-api/growth'.length) + u.search,
      init.body ? JSON.parse(init.body) : null,
      init.headers['Idempotency-Key'] || null
    ]);
    return u.pathname.endsWith('.csv') ? new Response('stub', { headers: { 'Content-Type': 'text/csv' } }) : Response.json({});
  };
  api.setAuthToken('test-admin');
  const client = api.growth;
  await client.catalog();
  await client.readiness();
  await client.campaignSearch({ states: ['DRAFT'] }, 2);
  await client.previewUsers({ name: 'Export' });
  await client.createUserExport({ name: 'Export' }, 'export-key');
  await client.report({}, 6);
  assert.ok((await client.reportCsv(audience.filter, 24)) instanceof Blob);
  await client.preview('EMAIL', audience);
  await client.campaigns(0);
  await client.campaign('abc');
  await client.create(plan, 'create-key');
  await client.review('abc', { version: 0, operation: 'START' }, 'review-key');
  await client.submitTemplate('abc', 0);
  assert.ok((await client.exportContacts('abc', 0)) instanceof Blob);
  await client.preflight('abc', [member]);
  await client.feedback([{ member }]);
  assert.deepEqual(calls, [
    ['GET', '/catalog', null, null],
    ['GET', '/readiness', null, null],
    ['POST', '/campaigns/search?page=2&size=50', { states: ['DRAFT'] }, null],
    ['POST', '/users/exports/preview', { name: 'Export' }, null],
    ['POST', '/users/exports', { name: 'Export' }, 'export-key'],
    ['POST', '/report?months=6', {}, null],
    ['POST', '/report.csv?months=24', audience.filter, null],
    ['POST', '/preview/EMAIL', audience, null],
    ['GET', '/campaigns?page=0', null, null],
    ['GET', '/campaigns/abc', null, null],
    ['POST', '/campaigns', plan, 'create-key'],
    ['POST', '/campaigns/abc/review', { version: 0, operation: 'START' }, 'review-key'],
    ['POST', '/campaigns/abc/whatsapp/submit?version=0', null, null],
    ['POST', '/campaigns/abc/contacts.csv?version=0', null, null],
    ['POST', '/campaigns/abc/preflight', [member], null],
    ['POST', '/feedback', [{ member }], null]
  ]);
  global.fetch = async () => Response.json({ message: 'Reload the campaign' }, { status: 409 });
  await assert.rejects(client.review('abc', { version: 0, operation: 'START' }, 'review-key'), (error) => error.status === 409);
});

test('filter edits stay local until the operator applies them', async () => {
  const applied = [];
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/growth/Filters.js'), {
    exportName: 'Filters',
    props: { filter: { signals: ['DECLINING'] }, catalog, markets: [], apply: (value) => applied.push(value) },
    modules: {
      './shared': {
        useGrowth: () => ({ locale: 'en', t: (en) => en, label: (code) => code }),
        Dialog: 'dialog',
        ActionField: 'action-field'
      },
      '@/lib/growth': await helpers,
      './growth.module.css': { __esModule: true, default: {} }
    }
  });
  await view.click(new Intl.DisplayNames(['en'], { type: 'region' }).of('CD') + ' · CD');
  assert.equal(applied.length, 0);
  const submit = () =>
    view
      .nodes()
      .find((node) => node.type === 'form')
      .props.onSubmit({ preventDefault() {} });
  submit();
  assert.deepEqual(applied, [{ countries: ['CD'], signals: ['DECLINING'] }]);
  await view.click('Reset');
  assert.equal(applied.length, 1);
  submit();
  assert.deepEqual(applied[1], {});
  view.unmount();
});

test('Growth explains the change in active accounts and uses the right base for each rate', async () => {
  const { percent } = await helpers;
  const report = {
    asOf: '2026-12-27T09:00:00Z',
    stages: [],
    monthly: [],
    totals: {
      accounts: 160,
      active: 80,
      previous_active: 100,
      net_active_change: -20,
      first_success: 12,
      returned: 8,
      lapsed: 40,
      retained: 60,
      repeat: 20,
      activated_7d: 2,
      matured: 5
    }
  };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/growth/Reports.js'), {
    exportName: 'Overview',
    props: { report },
    modules: {
      './shared': {
        useGrowth: () => ({
          t: (en) => en,
          n: String,
          locale: 'en',
          date: String,
          rate: (part, total) => (total ? percent(part, total) + '%' : '—')
        })
      },
      '@/lib/growth': await helpers,
      './growth.module.css': { __esModule: true, default: {} }
    }
  });
  assert.match(view.text(), /20 fewer \(20%\)/);
  assert.match(view.text(), /50% of 160 accounts/);
  assert.match(view.text(), /\+12.*\+8.*−40/);
  assert.match(view.text(), /60%60 of 100/);
  assert.match(view.text(), /25%20 of 80/);
  assert.match(view.text(), /40%2 of 5/);
  for (const key of Object.keys(report.totals)) report.totals[key] = 0;
  await view.flush();
  assert.match(view.text(), /No change/);
  assert.match(view.text(), /No accounts match/);
  assert.doesNotMatch(view.text(), /NaN|Infinity/);
  view.unmount();
});

test('draft saving explains missing inputs independently of provider readiness', async () => {
  const { draftBlocker } = await helpers;
  const settings = { ...catalog, enabled: [], markets: [] };
  const check = (patch) =>
    draftBlocker({
      catalog: settings,
      audience,
      selected: ['EMAIL'],
      mode: 'INTERNAL',
      reach: { ready: true, data: [{ channel: 'EMAIL', reachable: 0 }] },
      ...patch
    });
  assert.equal(check({}), null);
  assert.equal(check({ refreshing: true }), 'loading');
  assert.equal(check({ catalog: { ...settings, topics: [] } }), 'settings');
  assert.equal(check({ audience: { ...audience, filter: {} } }), 'country');
  assert.equal(check({ selected: [] }), 'channel');
  assert.equal(check({ catalog: { ...settings, channels: ['SMS'] } }), 'options');
  assert.equal(check({ mode: 'CSV', selected: ['PUSH'] }), 'csv');
  assert.equal(check({ catalog: { ...settings, routes: {} } }), 'destination');
  assert.equal(check({ reach: {} }), 'preview');
  assert.equal(check({ reach: { data: [{ failed: true }] } }), 'failed');
});

test('campaign list and audience preview allow writing before settings, country or preview are ready', async () => {
  const modules = {
    './shared': {
      useGrowth: () => ({ t: (en) => en, n: String, locale: 'en', label: String }),
      useRead: () => ({}),
      ReadState: 'read-state',
      Languages: 'languages',
      ActionField: 'action-field'
    },
    './Audience': {},
    './Readiness': { DeliveryStatus: 'delivery-status' },
    './UserExport': {},
    './Filters': {},

    '@/components/CatalogSelect': { CatalogSelect: 'catalog-select' },
    '@/lib/growth': await helpers,
    './growth.module.css': { __esModule: true, default: {} }
  };
  const folder = path.join(__dirname, '../app/(dashboard)/dashboard/growth');
  let writing = false;
  const list = await mountComponent(path.join(folder, 'Campaigns.js'), {
    exportName: 'Campaigns',
    modules,
    props: {
      actor: { review: false },
      create: () => {
        writing = true;
      }
    }
  });
  assert.ok(!list.button('Write draft').disabled);
  await list.click('Write draft');
  assert.ok(writing);
  list.unmount();
  const settings = { error: new Error('offline') };
  const editor = await mountComponent(path.join(folder, 'Audience.js'), {
    exportName: 'Audience',
    modules,
    props: { settings, query: {}, filter: {}, writing }
  });
  const name = () => editor.nodes().find((node) => node.props.form === 'growth-draft').props;
  name().onChange({ target: { value: 'Our draft' } });
  settings.error = undefined;
  settings.data = { ...catalog, routes: {} };
  await editor.flush();
  assert.equal(name().value, 'Our draft');
  assert.match(editor.text(), /No approved destinations yet/);
  assert.match(editor.text(), /Choose at least one country/);
  assert.equal(editor.button('Save draft').disabled, true);
  assert.equal(editor.button('Save draft')['aria-describedby'], 'save-requirement');
  editor.unmount();
  const previewProps = {
    settings,
    query: {},
    filter: {},
    write: () => {
      previewProps.writing = true;
    }
  };
  const preview = await mountComponent(path.join(folder, 'Audience.js'), {
    exportName: 'Audience',
    modules,
    props: previewProps
  });
  assert.ok(!preview.button('Write draft →Campaign for review').disabled);
  await preview.click('Write draft →Campaign for review');
  assert.equal(preview.button('Save draft').disabled, true);
  preview.unmount();
});
test('catalog filters preserve zero and false, reject invalid windows and retain exact campaign criteria', async () => {
  const { buildFilter, buildSearch, buildPlan } = await helpers;
  const full = {
    ...catalog,
    platforms: ['ANDROID', 'WEB'],
    locales: ['en', 'fr'],
    modes: ['INTERNAL', 'CSV', 'USER_CSV'],
    campaignStates: ['DRAFT', 'RUNNING']
  };
  const filter = buildFilter(
    {
      countries: 'cd',
      maxSuccesses: '0',
      emailVerified: false,
      phoneVerified: true,
      platforms: ['ANDROID'],
      locales: ['en'],
      permissionChannels: ['EMAIL'],
      permissionTopic: 'TIPS',
      registeredFrom: '2026-10-01T10:00:00+02:00',
      registeredBefore: '2026-11-01T00:00:00Z',
      anySignals: ['DECLINING', 'SECOND_DAY_DUE'],
      excludeSignals: ['SANDBOX_ONLY'],
      contactedBy: member,
      activity: { minSuccesses: '0', maxActiveDays: '0', maxFailures: '2', days: '90', actions: ['SEND_AIRTIME'] }
    },
    full
  );
  assert.equal(filter.registeredFrom, '2026-10-01T08:00:00.000Z');
  assert.equal(filter.emailVerified, false);
  assert.equal(filter.maxSuccesses, 0);
  assert.deepEqual(filter.contactedBy, [member]);
  assert.deepEqual(filter.activity, { minSuccesses: 0, maxActiveDays: 0, maxFailures: 2, days: 90, actions: ['SEND_AIRTIME'] });
  assert.deepEqual(buildPlan(plan, { ...audience, filter }, ['EMAIL'], full, now).audience.filter, filter);
  assert.deepEqual(buildFilter({ activity: { actions: [], days: '' }, usedNone: [], permissionTopic: '' }, full), {});
  for (const input of [
    { activity: { days: 3 } },
    { activity: { days: 3651, minFailures: 0 } },
    { activity: { minSuccesses: 2, maxSuccesses: 1 } },
    { activity: { minSuccesses: 2, days: 1, from: '2026-10-01' } },
    { registeredFrom: '2026-12-01', registeredBefore: '2026-11-01' },
    { permissionChannels: ['UNKNOWN'] },
    { contactedBy: ['x'] },
    { contactedBy: Array.from({ length: 101 }, (_, i) => String(i).padStart(8, '0') + member.slice(8)) },
    { usedAll: ['SEND_AIRTIME'], usedNone: ['SEND_AIRTIME'] },
    { signals: ['DECLINING'], excludeSignals: ['DECLINING'] },
    { locales: ['xx'] },
    { emailVerified: 'false' }
  ])
    assert.throws(() => buildFilter(input, full));
  assert.throws(() => buildFilter({ minDaysSinceSuccess: 12 }, { ...full, filters: ['countries'] }));
  assert.throws(() => buildFilter({ activity: { minFailures: 1 } }, { ...full, activityFilters: ['days'] }));
  const search = {
    states: ['DRAFT'],
    modes: ['USER_CSV'],
    topics: ['TIPS'],
    channels: ['SMS'],
    locales: ['en'],
    countries: ['CD'],
    goals: ['SEND_AIRTIME'],
    recurring: false
  };
  assert.deepEqual(buildSearch({ ...search, search: '  50%_  ', authorId: '7' }, full), {
    ...search,
    search: '50%_',
    authorId: 7
  });
  assert.throws(() => buildSearch({ modes: ['UNSUPPORTED'] }, full));
  assert.throws(() => buildSearch({ states: ['DRAFT'] }, { ...full, campaignFilters: ['search'] }));
});

test('user exports require ordered, unique, related columns and reuse the exact preview request', async () => {
  const { buildUserExport, userExportPayload, planChannels } = await helpers;
  const full = {
    ...catalog,
    exportFields: ['NAME', 'EMAIL', 'PHONE', 'PHONE_REF', 'EMAIL_UNSUBSCRIBE_URL'],
    modes: ['USER_CSV'],
    locales: ['fr'],
    phoneChannels: ['SMS', 'WHATSAPP']
  };
  const input = {
    name: 'Users',
    fields: ['PHONE', 'NAME', 'EMAIL', 'PHONE_REF'],
    phoneChannel: 'WHATSAPP',
    audience,
    maxPeople: '100',
    endAt: plan.endAt
  };
  const build = (patch) => buildUserExport({ ...input, ...patch }, full, now);
  const result = build({});
  assert.deepEqual(result, { ...input, maxPeople: 100 });
  assert.equal(build({ phoneChannel: undefined }).phoneChannel, 'SMS');
  assert.equal(Object.hasOwn(build({ fields: ['EMAIL'] }), 'phoneChannel'), false);
  const definition = { ...result, mode: 'USER_CSV', messages: {}, controlPercent: 0 };
  assert.deepEqual(userExportPayload(definition), result);
  assert.deepEqual(planChannels(definition), ['EMAIL', 'WHATSAPP']);
  for (const patch of [
    { fields: ['NAME'] },
    { fields: ['EMAIL', 'EMAIL'] },
    { fields: ['EMAIL', 'PHONE_REF'] },
    { fields: ['PHONE', 'EMAIL_UNSUBSCRIBE_URL'] },
    { phoneChannel: 'PUSH' },
    { fields: ['EMAIL', 'BALANCE'] },
    { maxPeople: '0' },
    { maxPeople: '50001' },
    { endAt: new Date(now + 91 * 86400000).toISOString() },
    { audience: { ...audience, filter: {} } }
  ])
    assert.throws(() => build(patch));
});

test('a submitted WhatsApp template must keep the original body, permission topic and destination', async () => {
  const { buildPlan } = await helpers;
  const message = { ...copy, template: 'fondeka_growth_tips_v1' };
  const settings = {
    ...catalog,
    topics: ['TIPS', 'NEWS'],
    routes: { ...catalog.routes, BUSINESS: 'https://fondeka.com/business' },
    whatsappTemplates: [{ locale: 'fr', topic: 'TIPS', copy: message }]
  };
  const build = (patch, topic = 'TIPS') =>
    buildPlan(
      { ...plan, messages: { WHATSAPP: { ...message, ...patch } } },
      { ...audience, topic },
      ['WHATSAPP'],
      settings,
      now
    );
  assert.deepEqual(build({}).messages.WHATSAPP, message);
  assert.throws(() => build({ body: 'Edited' }));
  assert.throws(() => build({ route: 'BUSINESS' }));
  assert.throws(() => build({}, 'NEWS'));
});

test('Growth audience examples produce editable filters using supported catalog options only', async () => {
  const { audienceExamples, withoutCriterion, buildFilter } = await helpers;
  const full = {
    ...catalog,
    filters: [
      'maxAgeDays',
      'maxSuccesses',
      'signals',
      'stages',
      'countries',
      'emailVerified',
      'minDaysSinceSuccess',
      'usedNone',
      'activity'
    ],
    activityFilters: ['days', 'minSuccesses', 'actions']
  };
  const presets = audienceExamples(full);
  assert.deepEqual(
    presets.map((row) => row.id),
    ['activation', 'retention', 'reactivation', 'expansion']
  );
  assert.equal(presets[0].filter.maxSuccesses, 0);
  assert.deepEqual(presets[1].filter.signals, ['SECOND_DAY_DUE']);
  assert.deepEqual(presets[2].filter.stages, ['LAPSED_30']);
  const example = presets[3].filter;
  assert.deepEqual(example, {
    countries: ['CD'],
    emailVerified: true,
    minDaysSinceSuccess: 21,
    usedNone: ['SEND_DATA_BUNDLES'],
    activity: { actions: ['SEND_AIRTIME'], days: 90, minSuccesses: 3 }
  });
  assert.deepEqual(buildFilter(example, full), example);
  const edited = withoutCriterion(example, 'emailVerified');
  assert.equal(edited.emailVerified, undefined);
  assert.equal(example.emailVerified, true);
  assert.deepEqual(edited.activity, example.activity);
  assert.deepEqual(withoutCriterion({ event: 'GUIDE_VIEW', product: 'API' }, 'event'), {});
  assert.deepEqual(withoutCriterion({ event: 'GUIDE_VIEW', excludeEvent: 'UNSAFE', product: 'API' }, 'event'), {
    excludeEvent: 'UNSAFE',
    product: 'API'
  });
  for (const override of [{ actions: ['SEND_AIRTIME'] }, { activityFilters: ['days'] }, { filters: ['stages'] }]) {
    assert.ok(!audienceExamples({ ...full, ...override }).some((row) => row.id === 'expansion'));
  }
  assert.deepEqual(audienceExamples(null), []);
});

test('Growth compares mature accounts by assignment and waits for both full windows to estimate the change', async () => {
  const { experimentSummary } = await helpers;
  const campaign = { control: false, assigned: 900, mature: 900, converted: 108 };
  const control = { control: true, assigned: 100, mature: 100, converted: 4 };
  assert.deepEqual(experimentSummary([control, campaign]), { points: 8, additional: 72 });
  assert.deepEqual(experimentSummary([{ ...campaign, assigned: 930 }, control]), { points: 8, additional: null });
  assert.deepEqual(experimentSummary([campaign, { ...control, assigned: 101 }]), { points: 8, additional: null });
  assert.deepEqual(experimentSummary([{ ...campaign, converted: 0 }, control]), { points: -4, additional: -36 });
  assert.deepEqual(experimentSummary([{ ...campaign, converted: 36 }, control]), { points: 0, additional: 0 });
  assert.equal(experimentSummary([campaign]), null);
  assert.equal(experimentSummary([campaign, { ...control, mature: 0, converted: 0 }]), null);
  assert.equal(experimentSummary([campaign, { ...control, converted: 101 }]), null);
});
