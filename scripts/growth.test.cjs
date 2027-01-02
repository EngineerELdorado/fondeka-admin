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
  enabled: ['SMS', 'PUSH'],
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
  messages: { SMS: copy }
};
const draft = { run: { id: member, state: 'DRAFT', version: 0 }, definition: plan, author: 7 };

test('Growth and finance require matching unrestricted dashboard credentials and reserve writes for Super Admins', async () => {
  const { dashboardAccess } = await import('../lib/dashboard-access.mjs');
  const growthAccess = (session, adminProfile) => dashboardAccess({ session, adminProfile });
  const profile = admin('SUPER_ADMIN');
  const token = session('SUPER_ADMIN');
  assert.deepEqual(growthAccess(token, profile), { read: true, id: 42, write: true });
  for (const role of ['ADMIN', 'ASSISTANT', 'STAFF', 'CUSTOMER']) {
    for (const [auth, stored] of [[session(role), admin(role)], [token, admin(role)], [session(role), profile]]) {
      const read = auth !== token && stored !== profile && role !== 'CUSTOMER';
      assert.deepEqual(growthAccess(auth, stored), { read, id: read ? 42 : null, write: false });
    }
  }
  assert.equal(growthAccess(token, { ...profile, reportAccess: { restricted: true } }).read, false);
  assert.equal(growthAccess(token, { ...profile, id: 0 }).read, false);
  assert.equal(growthAccess(token, null).read, false);
  assert.equal(growthAccess(null, profile).read, false);
  assert.equal(growthAccess({ tokens: { idToken: token.tokens.accessToken } }, profile).read, false);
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

test('Retention combines counts per period, keeps real zeroes and explains the selected month', async () => {
  const growth = await helpers;
  const props = {
    cohorts: [
      {
        cohort: '2026-07',
        signups: 90,
        activated_7: 9,
        mature_7: 90,
        active_days_30_59: 12,
        mature_60: 60,
        active_days_60_89: 0,
        mature_90: 0
      },
      {
        cohort: '2026-08',
        signups: 20,
        activated_7: 4,
        mature_7: 10,
        active_days_30_59: 0,
        mature_60: 0,
        active_days_60_89: 0,
        mature_90: 0
      }
    ],
    monthly: [{ month: '2026-08', partial: true }]
  };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/growth/Retention.js'), {
    exportName: 'Retention',
    props,
    modules: {
      './shared': {
        useGrowth: () => ({
          t: (en) => en,
          n: String,
          locale: 'en',
          month: String,
          rate: (part, total) => (total ? growth.percent(part, total) + '%' : '—')
        })
      },
      './GrowthInfo': { GrowthInfo: 'growth-info' },
      './GrowthCharts': { StackedCounts: 'stacked-counts' },
      '@/lib/growth': growth,
      './growth.module.css': { __esModule: true, default: {} },
      './retention.module.css': { __esModule: true, default: {} }
    }
  });
  const cells = () => view.nodes().filter((node) => node.props['aria-pressed'] != null);
  const detail = () => view.nodes().find((node) => node.props.period)?.props;
  assert.match(view.text(), /13%13 of 100 accounts/);
  assert.match(view.text(), /20%12 of 60 accounts/);
  assert.match(view.text(), /—Still observing/);
  assert.match(view.text(), /20 · Partial/);
  assert.equal(cells().length, 3);
  assert.equal(detail().period.days, 60);
  assert.equal(detail().row.signups - detail().period.base, 30);
  assert.ok(view.nodes().some((node) => node.props.term === 'retentionMap'));
  props.compact = true;
  await view.flush();
  assert.equal(detail(), undefined);
  cells()[2].props.onClick();
  await view.flush();
  assert.equal(detail().row.cohort, '2026-08');
  assert.equal(detail().period.base, 10);
  cells()[2].props.onClick();
  await view.flush();
  assert.equal(detail(), undefined);
  props.cohorts = [{ ...props.cohorts[1], activated_7: 0 }];
  await view.flush();
  assert.match(view.text(), /0%0 of 10 accounts/);
  assert.equal(cells().length, 1);
  props.cohorts[0].mature_7 = 0;
  await view.flush();
  assert.equal(cells().length, 0);
  assert.match(view.text(), /No account has reached 7 days/);
  assert.doesNotMatch(view.text(), /0%|NaN|Infinity/);
  props.cohorts = [{ ...props.cohorts[0], signups: 4000, mature_7: 4000, activated_7: 1 }];
  await view.flush();
  assert.match(view.text(), /<0.1%1 of 4000 accounts/);
  props.cohorts = [];
  await view.flush();
  assert.match(view.text(), /No signups match/);
});

test('Growth keeps Overview first and puts Weekly review in See more until selected', async () => {
  const props = {
    active: 'overview',
    width: 1100,
    select: (key) => {
      props.active = key;
    }
  };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/growth/GrowthNavigation.js'), {
    exportName: 'GrowthNavigation',
    props,
    modules: {
      './shared': { useGrowth: () => ({ t: (en) => en, n: String }) },
      '@/lib/commerce-review': {},
      './GrowthCharts': { ChartIcon: 'chart-icon' },
      './growth.module.css': { __esModule: true, default: {} }
    }
  });
  const tabs = () =>
    view
      .nodes()
      .filter((node) => node.props.role === 'tab')
      .map((node) => node.props.id.slice(7));
  const more = () =>
    view
      .nodes()
      .filter((node) => node.type === 'option' && node.props.value)
      .map((node) => node.props.value);
  assert.deepEqual(tabs(), ['overview', 'retention', 'products', 'campaigns', 'audience', 'followUps', 'automation', 'ideas']);
  assert.deepEqual(more(), ['weekly', 'journeys', 'experiment']);
  assert.equal(view.button('Overview')['aria-selected'], true);
  Object.assign(props, { width: 1220, appReturn: true });
  await view.flush();
  const all = [...tabs(), ...more()].sort();
  assert.deepEqual(tabs().slice(-6), ['campaigns', 'audience', 'appReturn', 'followUps', 'automation', 'ideas']);
  const menu = view.nodes().find((node) => node.type === 'select');
  assert.equal(menu.props['aria-label'], 'See more');
  assert.equal(more()[0], 'weekly');
  menu.props.onChange({ target: { value: 'weekly' } });
  await view.flush();
  assert.equal(tabs()[0], 'overview');
  assert.equal(view.button('Weekly review')['aria-selected'], true);
  assert.ok(!more().includes('weekly'));
  props.customDates = true;
  await view.flush();
  assert.equal(view.button('Period review')['aria-selected'], true);
  await view.click('Overview');
  assert.ok(more().includes('weekly'));
  props.width = 750;
  await view.flush();
  assert.ok(more().includes('followUps'));
  menu.props.onChange({ target: { value: 'followUps' } });
  for (const width of [1100, 750, 350, 260]) {
    props.width = width;
    await view.flush();
    assert.deepEqual([...tabs(), ...more()].sort(), all);
    assert.equal(view.button('Follow-ups')['aria-selected'], true);
    assert.equal(view.button('Follow-ups').tabIndex, 0);
  }
});

test('draft sends only selected channels with bounded settings, explicit countries and plain reviewed copy', async () => {
  const { buildPlan } = await helpers;
  const build = (patch = {}, codes = ['SMS'], target = audience) =>
    buildPlan({ ...plan, ...patch }, target, codes, catalog, now);
  assert.deepEqual(build({ messages: { SMS: copy, PUSH: copy }, maxPeople: '100' }), plan);
  assert.deepEqual(Object.keys(build({ messages: { SMS: copy, PUSH: copy } }, ['SMS', 'PUSH']).messages), [
    'SMS',
    'PUSH'
  ]);
  assert.throws(() => build({}, [], audience));
  assert.throws(() => build({}, ['SMS'], { ...audience, filter: {} }));
  assert.throws(() => build({}, ['SMS'], { ...audience, locale: 'es' }));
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
    assert.throws(() => build({ messages: { SMS: { ...copy, ...patch } } }));
  const wa = { ...copy, template: 'fondeka_growth_tips_fr' };
  assert.equal(build({ messages: { WHATSAPP: wa } }, ['WHATSAPP']).messages.WHATSAPP.template, wa.template);
  assert.throws(() => build({ messages: { WHATSAPP: copy } }, ['WHATSAPP']));
  assert.throws(() => build({ messages: { WHATSAPP: { ...wa, body: 'a'.repeat(901) } } }, ['WHATSAPP']));
  assert.throws(() => build({ messages: { SMS: { ...copy, body: 'a'.repeat(321) } } }, ['SMS']));
  assert.throws(() => build({ mode: 'CSV', messages: { PUSH: copy } }, ['PUSH']));
  assert.throws(() => build({ mode: 'CSV', messages: { SMS: copy, WHATSAPP: copy } }, ['SMS', 'WHATSAPP']));
  assert.equal(build({ mode: 'CSV' }).mode, 'CSV');
});

test('super admin role, state, expiry, server switches and safety pauses govern approval controls', async () => {
  const { campaignActions } = await helpers;
  const email = {
    channel: 'SMS',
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
  assert.deepEqual(actions('DRAFT', author), ['START', 'CANCEL']);
  for (const state of ['DRAFT', 'RUNNING', 'PAUSED']) {
    assert.deepEqual(campaignActions({ ...draft, automation: true, run: { ...draft.run, state } }, reviewer, status, now), []);
  }
  assert.deepEqual(actions('DRAFT', { id: 42, review: false }), []);
  assert.deepEqual(actions('DRAFT'), ['START', 'CANCEL']);
  assert.deepEqual(actions('PAUSED', author), ['RESUME', 'CANCEL']);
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
  const userPlan = { mode: 'USER_CSV', messages: {}, fields: ['NAME', 'PHONE'] };
  assert.deepEqual(actions('DRAFT', reviewer, offline, userPlan), ['EXPORT', 'CANCEL']);
  for (const bad of [
    { markets: [] },
    { unsubscribeConfigured: false },
    { exportsEnabled: false },
    { channels: [{ ...email, paused_reason: 'PAUSED' }] }
  ])
    assert.deepEqual(actions('DRAFT', reviewer, bad, userPlan), ['CANCEL']);
  assert.deepEqual(actions('DRAFT', author, offline, userPlan), ['EXPORT', 'CANCEL']);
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
  assert.deepEqual(actions('DRAFT', author, {}, { mode: 'CSV' }), ['EXPORT', 'CANCEL']);
  assert.deepEqual(actions('DRAFT', reviewer, { exportsEnabled: false }, { mode: 'CSV' }), ['CANCEL']);
  assert.deepEqual(actions('EXPORTED', reviewer, {}, { mode: 'CSV' }), []);
  assert.deepEqual(actions('DRAFT', author, { templateSubmissionEnabled: true }, { messages: { WHATSAPP: copy } }), [
    'TEMPLATE',
    'CANCEL'
  ]);
  assert.deepEqual(actions('DRAFT', author, { templateSubmissionEnabled: false }, { messages: { WHATSAPP: copy } }), [
    'CANCEL'
  ]);
  for (const patch of [{ mode: 'CSV' }, userPlan, { messages: { WHATSAPP: copy } }])
    assert.deepEqual(actions('DRAFT', { id: 7, review: false }, { templateSubmissionEnabled: true }, patch), []);
  assert.deepEqual(actions('DRAFT', reviewer, {}, { messages: { WHATSAPP: copy } }), ['CANCEL']);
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
  const row = { channel: 'SMS', member, eventId: 'platform.7', outcome: 'OPT_OUT' };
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
  await client.consent();
  await client.pushRecovery();
  await client.followUps(2);
  await client.followUp('item');
  await client.createFollowUp({ name: 'Meta' }, 'draft-key');
  await client.reviseFollowUp('item', { version: 0, plan: { name: 'Cards' } }, 'revise-key');
  await client.decideFollowUp('item', { version: 1, operation: 'QUEUE', step: 0, maxPeople: 2 }, 'queue-key');
  await client.campaignSearch({ states: ['DRAFT'] }, 2);
  await client.previewUsers({ name: 'Export' });
  await client.createUserExport({ name: 'Export' }, 'export-key');
  const reminder = { country: 'CD', biller: 'SOCODEE', channel: 'PUSH', locale: 'fr' };
  await client.fundingJourney({ country: 'CD', weeks: 4 });
  await client.signupJourney({});
  await client.signupVersions({ country: 'CD', weeks: 4, channel: 'PUSH' });
  await client.signupVersions({});
  await client.billReminderBacktest(reminder);
  await client.opportunities(audience.filter);
  await client.previewBillReminders(reminder);
  await client.report({}, 6);
  assert.ok((await client.reportCsv(audience.filter, 24)) instanceof Blob);
  await client.preview('SMS', audience);
  await client.preview('PUSH', audience);
  await client.preview('PUSH', audience, undefined, true);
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
    ['GET', '/consent', null, null],
    ['GET', '/push/recovery', null, null],
    ['GET', '/follow-ups?page=2', null, null],
    ['GET', '/follow-ups/item', null, null],
    ['POST', '/follow-ups', { name: 'Meta' }, 'draft-key'],
    ['POST', '/follow-ups/item/revision', { version: 0, plan: { name: 'Cards' } }, 'revise-key'],
    ['POST', '/follow-ups/item/decision', { version: 1, operation: 'QUEUE', step: 0, maxPeople: 2 }, 'queue-key'],
    ['POST', '/campaigns/search?page=2&size=50', { states: ['DRAFT'] }, null],
    ['POST', '/users/exports/preview', { name: 'Export' }, null],
    ['POST', '/users/exports', { name: 'Export' }, 'export-key'],
    ['GET', '/journeys/funding?country=CD&weeks=4', null, null],
    ['GET', '/journeys/signups?weeks=8', null, null],
    ['GET', '/journeys/signups/versions?country=CD&weeks=4', null, null],
    ['GET', '/journeys/signups/versions?weeks=8', null, null],
    ['GET', '/pilots/bill-reminders/backtest?country=CD&biller=SOCODEE', null, null],
    ['POST', '/opportunities', audience.filter, null],
    ['POST', '/pilots/bill-reminders/preview', reminder, null],
    ['POST', '/report?months=6', {}, null],
    ['POST', '/report.csv?months=24', audience.filter, null],
    ['POST', '/preview/SMS', audience, null],
    ['POST', '/preview/PUSH', audience, null],
    ['POST', '/preview/PUSH?pushWithAnnouncement=true', audience, null],
    ['GET', '/campaigns?page=0', null, null],
    ['GET', '/campaigns/abc', null, null],
    ['POST', '/campaigns', plan, 'create-key'],
    ['POST', '/campaigns/abc/review', { version: 0, operation: 'START' }, 'review-key'],
    ['POST', '/campaigns/abc/whatsapp/submit?version=0', null, null],
    ['POST', '/campaigns/abc/contacts.csv?version=0', null, null],
    ['POST', '/campaigns/abc/preflight', [member], null],
    ['POST', '/feedback', [{ member }], null]
  ]);
  calls.length = 0;
  const period = { from: '2025-11-08', through: '2025-11-17' };
  const dates = 'from=2025-11-08&through=2025-11-17';
  await client.report(audience.filter, 6, undefined, period);
  await client.reportCsv(audience.filter, 6, period);
  await client.opportunities(audience.filter, undefined, period);
  await client.signupJourney({ country: 'CD', weeks: 4, period });
  await client.signupVersions({ period });
  await client.fundingJourney({ period });
  await client.billReminderBacktest({ ...reminder, period });
  await client.previewBillReminders(reminder, undefined, period);
  assert.deepEqual(calls, [
    ['POST', '/report?' + dates, audience.filter, null],
    ['POST', '/report.csv?' + dates, audience.filter, null],
    ['POST', '/opportunities?' + dates, audience.filter, null],
    ['GET', '/journeys/signups?country=CD&' + dates, null, null],
    ['GET', '/journeys/signups/versions?' + dates, null, null],
    ['GET', '/journeys/funding?' + dates, null, null],
    ['GET', '/pilots/bill-reminders/backtest?country=CD&biller=SOCODEE&' + dates, null, null],
    ['POST', '/pilots/bill-reminders/preview?' + dates, reminder, null]
  ]);
  calls.length = 0;
  const changes = { expectedVersion: 0, enabled: true, markets: ['CD'], channels: ['SMS'] };
  const stop = { expectedVersion: 1, enabled: false };
  const proposal = { strategy: 'FIRST_USE', changes };
  await client.automation();
  await client.automationProgress();
  await client.automationPreview({});
  await client.automationPreview(proposal);
  await client.updateAutomation('FIRST_USE', changes, 'first-key');
  await client.updateAutomation(null, stop, 'stop-key');
  await client.automationHistory();
  await client.automationHistory(12);
  await client.automationResults();
  await client.automationResults('FIRST_USE', { ...period, market: 'CD', locale: 'fr', version: 0 });
  assert.deepEqual(calls, [
    ['GET', '/automations', null, null],
    ['GET', '/automations/progress', null, null],
    ['POST', '/automations/preview', {}, null],
    ['POST', '/automations/preview', proposal, null],
    ['PATCH', '/automations/FIRST_USE', changes, 'first-key'],
    ['PATCH', '/automations', stop, 'stop-key'],
    ['GET', '/automations/history', null, null],
    ['GET', '/automations/history?beforeVersion=12', null, null],
    ['GET', '/automations/results', null, null],
    ['GET', '/automations/FIRST_USE/results?' + dates + '&market=CD&locale=fr&version=0', null, null]
  ]);
  global.fetch = async () => Response.json({ message: 'Reload the campaign' }, { status: 409 });
  await assert.rejects(client.review('abc', { version: 0, operation: 'START' }, 'review-key'), (error) => error.status === 409);
});

test('Growth help explains unresolved accounts in both languages and opens without submitting a form', async () => {
  for (const [locale, label, expected] of [
    ['en', 'Unresolved transactions', /Each account counts once.*payment pending confirmation.*support case/],
    ['fr', 'Transactions en attente', /une seule fois.*paiement à confirmer.*assistance/]
  ]) {
    const props = { term: 'UNRESOLVED', label };
    const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/growth/GrowthInfo.js'), {
      exportName: 'GrowthInfo',
      props,
      modules: {
        '@/contexts/LocaleContext': { useLocale: () => ({ locale }) },
        './growth.module.css': { __esModule: true, default: {} }
      }
    });
    const trigger = () => view.button('');
    assert.equal(trigger().type, 'button');
    assert.ok(trigger()['aria-label'].includes(label));
    assert.equal(trigger()['aria-expanded'], false);
    assert.equal(view.text(), '');
    await view.click('');
    assert.equal(trigger()['aria-expanded'], true);
    const tip = view.nodes().find((node) => node.props.role === 'tooltip');
    assert.equal(trigger()['aria-describedby'], tip.props.id);
    assert.match(view.text(), expected);
    await view.click('');
    assert.equal(view.text(), '');
    props.term = 'UNKNOWN_FUTURE_SIGNAL';
    await view.flush();
    assert.equal(view.nodes().length, 0);
    view.unmount();
  }
});

test('filter edits stay local until the operator applies them', async () => {
  const applied = [];
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/growth/Filters.js'), {
    exportName: 'Filters',
    props: { filter: { signals: ['DECLINING'] }, catalog, markets: [], apply: (value) => applied.push(value) },
    modules: {
      './GrowthInfo': { GrowthInfo: 'growth-info' },
      './GrowthCharts': { ActivityChange: 'activity-change' },
      '@/lib/growth-diagnostics': await diagnostics,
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
      './GrowthInfo': { GrowthInfo: 'growth-info' },
      './GrowthCharts': { ActivityChange: 'activity-change' },
      '@/lib/growth-diagnostics': await diagnostics,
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
      selected: ['SMS'],
      mode: 'INTERNAL',
      reach: { ready: true, data: [{ channel: 'SMS', reachable: 0 }] },
      ...patch
    });
  assert.equal(check({}), null);
  assert.equal(check({ refreshing: true }), 'loading');
  assert.equal(check({ catalog: { ...settings, topics: [] } }), 'settings');
  assert.equal(check({ audience: { ...audience, filter: {} } }), 'country');
  assert.equal(check({ selected: [] }), 'channel');
  assert.equal(check({ catalog: { ...settings, channels: ['WHATSAPP'] } }), 'options');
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
    './EmailReach': { EmailReach: 'email-reach' },
    './ConsentReport': { ConsentReport: 'consent-report' },
    './Readiness': { DeliveryStatus: 'delivery-status' },
    './UserExport': {},
    './Filters': {},

    '@/components/CatalogSelect': { CatalogSelect: 'catalog-select' },
    '@/lib/growth': await helpers,
    './growth.module.css': { __esModule: true, default: {} }
  };
  const folder = path.join(__dirname, '../app/(dashboard)/dashboard/growth');
  let writing = false;
  const actor = { review: false };
  const list = await mountComponent(path.join(folder, 'Campaigns.js'), {
    exportName: 'Campaigns',
    modules,
    props: {
      actor,
      create: () => {
        writing = true;
      }
    }
  });
  assert.doesNotMatch(list.text(), /Write draft|Import feedback|Export users/);
  actor.review = true;
  await list.flush();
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
  settings.data = { ...catalog, enabled: ['PUSH','ANNOUNCEMENT','SMS'], pushWithAnnouncementAvailable: true };
  await editor.flush();
  const reach = () => editor.nodes().find(node => Array.isArray(node.props.selected) && 'paired' in node.props).props;
  assert.equal(reach().paired, true);
  assert.deepEqual(reach().selected, ['PUSH']);
  const toggle = async (label) => {
    const row = editor.nodes().find(node => node.type === 'label' && node.props.children?.includes?.(label));
    row.props.children[0].props.onChange({ target: { checked: true } });
    await editor.flush();
  };
  await toggle('SMS');
  assert.equal(reach().paired, true);
  assert.deepEqual(reach().selected, ['PUSH','SMS']);
  await toggle('Announcement only');
  assert.equal(reach().paired, false);
  assert.deepEqual(reach().selected, ['SMS','ANNOUNCEMENT']);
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
      permissionChannels: ['SMS'],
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
  assert.deepEqual(buildPlan(plan, { ...audience, filter }, ['SMS'], full, now).audience.filter, filter);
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
    fields: ['PHONE', 'NAME', 'PHONE_REF'],
    phoneChannel: 'WHATSAPP',
    audience,
    maxPeople: '100',
    endAt: plan.endAt
  };
  const build = (patch) => buildUserExport({ ...input, ...patch }, full, now);
  const result = build({});
  assert.deepEqual(result, { ...input, maxPeople: 100 });
  assert.equal(build({ phoneChannel: undefined }).phoneChannel, 'SMS');
  assert.throws(() => build({ fields: ['EMAIL'] }));
  const definition = { ...result, mode: 'USER_CSV', messages: {}, controlPercent: 0 };
  assert.deepEqual(userExportPayload(definition), result);
  assert.deepEqual(planChannels(definition), ['WHATSAPP']);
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

const diagnostics = load('lib/growth-diagnostics.js');
test('report periods are inclusive, compare equal UTC spans and reject stale responses', async () => {
  const { validPeriod, checkPeriod, recoveryComplete, weekRanges } = await diagnostics;
  const period = { from: '2024-02-28', through: '2024-03-01' };
  assert.equal(validPeriod(period, '2024-03-01'), true);
  for (const bad of [
    { from: '2024-03-02' },
    { through: '2024-04-04' },
    { from: '2022-03-31' },
    { from: '2024-02-31' },
    { through: '' }
  ])
    assert.equal(validPeriod({ ...period, ...bad }, '2024-03-01'), false);
  assert.deepEqual(weekRanges(null, 'en-US', period), {
    latest: 'Feb 28, 2024 – Mar 1, 2024',
    prior: 'Feb 25, 2024 – Feb 27, 2024',
    boundary: 'Mar 2, 2024'
  });
  assert.equal(recoveryComplete(period, '2024-03-09'), false);
  assert.equal(recoveryComplete({ ...period, through: '2024-03-05' }, '2024-03-09'), true);
  assert.throws(() => checkPeriod({}, period), /not applied/);
  assert.throws(() => checkPeriod({ period: { ...period, through: '2024-03-02' } }, period), /not applied/);
  assert.deepEqual(checkPeriod({ period }, period), { period });
});

test('date selection waits for Apply, allows one day and restores the default windows', async () => {
  const applied = [];
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/growth/ReportDates.js'), {
    exportName: 'ReportDates',
    props: { period: null, apply: (value) => applied.push(value) },
    modules: {
      './shared': { useGrowth: () => ({ t: (en) => en, locale: 'en' }), Dialog: 'dialog' },
      '@/lib/growth-journeys': await load('lib/growth-journeys.js'),
      '@/lib/growth-diagnostics': await diagnostics,
      './growth.module.css': { __esModule: true, default: {} }
    }
  });
  await view.click('Date range');
  const change = async (index, value) => {
    view
      .nodes()
      .filter((node) => node.type === 'input')
      [index].props.onChange({ target: { value } });
    await view.flush();
  };
  await change(0, '2024-12-01');
  await change(1, '2024-11-30');
  assert.equal(view.button('Apply dates').disabled, true);
  await change(1, '2024-12-01');
  assert.equal(view.button('Apply dates').disabled, false);
  assert.deepEqual(applied, []);
  view
    .nodes()
    .find((node) => node.type === 'form')
    .props.onSubmit({ preventDefault() {} });
  await view.flush();
  assert.deepEqual(applied, [{ from: '2024-12-01', through: '2024-12-01' }]);
  await view.click('Date range');
  await view.click('Default dates');
  assert.equal(applied.at(-1), null);
});

test('weekly evidence uses two complete UTC weeks and keeps unavailable reports distinct from no attempts', async () => {
  const { weekRanges, isWeeklyReport, attemptTotals } = await diagnostics;
  const empty = {
    asOf: '2026-12-30T12:30:45Z',
    weekEndExclusive: '2026-12-28',
    situations: { accounts: 50 },
    firstAttempts: [],
    habits: [],
    queue: []
  };
  assert.ok(isWeeklyReport(empty));
  assert.equal(isWeeklyReport(null), false);
  assert.equal(isWeeklyReport({ ...empty, firstAttempts: null }), false);
  assert.equal(isWeeklyReport({ ...empty, weekEndExclusive: '2026-12-29' }), false);
  assert.deepEqual(weekRanges(empty.weekEndExclusive, 'en-US'), {
    latest: 'Dec 21 – Dec 27',
    prior: 'Dec 14 – Dec 20',
    boundary: 'Dec 28'
  });
  assert.equal(attemptTotals([]).failed, 0);
  const totals = attemptTotals([
    { failed: 118, pending: 4, attempts: 148, prior_failed: 30, prior_recovered_7d: 9, prior_recovery_unknown: 2 },
    { failed: 109, pending: 0, attempts: 140, prior_failed: 57, prior_recovered_7d: 11, prior_recovery_unknown: 1 }
  ]);
  assert.equal(totals.failed, 227);
  assert.equal(totals.pending, 4);
  assert.equal(totals.attempts, 288);
  assert.equal(totals.completed, null);
  assert.equal(totals.prior_failed, 87);
  assert.equal(totals.prior_recovered_7d, 20);
  assert.equal(totals.prior_recovery_unknown, 3);
  assert.ok(!('recovered_7d' in totals));
});

test('route filters keep unknown fields and narrow evidence locally without changing totals or audience', async () => {
  const { narrowRows } = await diagnostics;
  const row = Object.freeze({
    country: 'CD',
    action: 'PAY_ELECTRICITY_BILL',
    biller: 'SOCODEE',
    operator: null,
    payment_provider: 'AVADAPAY',
    bill_provider: 'UMEME',
    timeout: 3,
    unclassified: 0,
    failed: 3
  });
  const all = Object.freeze([row, { ...row, operator: 'Airtel Money', timeout: 0, unclassified: 3 }]);
  assert.deepEqual(narrowRows(all, {}), all);
  assert.deepEqual(narrowRows(all, { country: 'CD', operator: 'UNKNOWN', reason: 'timeout' }), [row]);
  assert.deepEqual(
    narrowRows(all, {
      action: row.action,
      biller: row.biller,
      payment_provider: row.payment_provider,
      bill_provider: row.bill_provider,
      reason: 'unclassified'
    }),
    [all[1]]
  );
  assert.deepEqual(narrowRows(all, { reason: 'failed' }), []);
  assert.deepEqual(narrowRows(all, { country: 'KE' }), []);
});

test('bill pilot sends only preview inputs, validates direct channels, gap bounds and paired absolute lift', async () => {
  const { pilotRequest, isPilotPreview } = await diagnostics;
  const form = {
    country: 'cd',
    biller: 'socODee ',
    channel: 'PUSH',
    locale: 'fr',
    minGapDays: '21',
    maxGapDays: 45,
    topic: 'NEWS',
    filter: { signals: ['DECLINING'] }
  };
  const base = { country: 'CD', biller: 'SOCODEE', channel: 'PUSH', locale: 'fr' };
  assert.deepEqual(pilotRequest(form), base);
  const request = pilotRequest({ ...form, baselinePercent: '30', liftPoints: '5', minGapDays: '7', maxGapDays: '60' });
  assert.deepEqual(request, { ...base, minGapDays: 7, maxGapDays: 60, baselineRate: 0.3, minimumLift: 0.05 });
  for (const patch of [
    { channel: 'ANNOUNCEMENT' },
    { locale: 'es' },
    { country: 'CD,KE' },
    { biller: ' ' },
    { minGapDays: 6 },
    { maxGapDays: 61 },
    { minGapDays: 46 },
    { maxGapDays: 30.5 },
    { liftPoints: 5 },
    { baselinePercent: 20 },
    { baselinePercent: 30, liftPoints: 0.001 },
    { baselinePercent: 90, liftPoints: 10 }
  ])
    assert.throws(() => pilotRequest({ ...form, ...patch }));
  const preview = {
    request,
    previewOnly: true,
    asOf: '2026-12-28T15:00:00Z',
    minGapDays: 7,
    maxGapDays: 60,
    reviewRequired: ['VERIFY_BILLER_JOURNEY'],
    counts: { reachable: 0, available: false },
    sizing: { perArm: 1377, total: 2754, enoughReachable: false }
  };
  assert.ok(isPilotPreview(preview, request));
  for (const patch of [
    { previewOnly: false },
    { counts: null },
    { request: { ...request, channel: 'SMS' } },
    { maxGapDays: 45 },
    { request: { ...request, baselineRate: 0.2 } }
  ])
    assert.equal(isPilotPreview({ ...preview, ...patch }, request), false);
});

const journeys = load('lib/growth-journeys.js');
test('journey filters keep complete Monday–Sunday UTC weeks, independent of report and message fields', async () => {
  const { cohortBounds, journeyParams } = await journeys;
  assert.deepEqual(cohortBounds('2027-01-03T23:59:59Z', 1), { start: '2026-12-21', end: '2026-12-27' });
  assert.deepEqual(cohortBounds('2027-01-04T00:00:00Z', 1), { start: '2026-12-28', end: '2027-01-03' });
  const values = { country: ' cd ', weeks: '4', biller: 'socODee', channel: 'PUSH', filter: { signals: ['DECLINING'] } };
  assert.deepEqual(journeyParams('funding', values), { country: 'CD', weeks: 4 });
  assert.deepEqual(journeyParams('signups', { ...values, country: '' }), { weeks: 4 });
  assert.deepEqual(journeyParams('backtest', values), { country: 'CD', biller: 'SOCODEE' });
  for (const patch of [{ country: 'CD,KE' }, { weeks: 0 }, { weeks: 13 }, { weeks: 1.5 }])
    assert.throws(() => journeyParams('funding', { ...values, ...patch }));
  for (const patch of [{ country: '' }, { biller: '' }, { biller: 'A&B' }])
    assert.throws(() => journeyParams('backtest', { ...values, ...patch }));
});
test('funding sums each result once, preserving pending, unknown and all recovery routes without provisional rates', async () => {
  const { fundingGroups, fundingSummary, windowState, fundingOutcomes } = await journeys;
  const failed = {
    week_start: '2026-12-14',
    country: 'CD',
    operator: 'Airtel',
    provider: 'AVADAPAY',
    observation_window_complete: true,
    first_result: 'FAILED',
    accounts: 30,
    succeeded_first: 0,
    recovered_same_route: 4,
    recovered_other_route: 3,
    recovered_unknown_route: 2,
    pending: 7,
    no_success_7d: 10,
    timing_unknown: 4,
    in_follow_up: 0,
    any_pending: 12,
    attempted_again: 12,
    attempted_again_within_10m: 5,
    additional_records: 16
  };
  const success = {
    ...failed,
    first_result: 'COMPLETED',
    accounts: 10,
    succeeded_first: 10,
    recovered_same_route: 0,
    recovered_other_route: 0,
    recovered_unknown_route: 0,
    pending: 0,
    no_success_7d: 0,
    timing_unknown: 0
  };
  const partial = { ...failed, week_start: '2026-12-21', observation_window_complete: false };
  const all = fundingSummary([failed, success]);
  assert.equal(all.accounts, 40);
  assert.equal(all.statuses.FAILED, 30);
  assert.equal(all.statuses.COMPLETED, 10);
  assert.equal(
    fundingOutcomes.reduce((sum, key) => sum + all[key], 0),
    40
  );
  assert.equal(all.recoveryRate, null);
  assert.equal(fundingSummary([failed]).recoveryRate, 0.3);
  assert.equal(fundingSummary([failed, partial]).recoveryRate, null);
  assert.equal(fundingSummary([partial]).recovered, 9);
  assert.equal(windowState([failed, partial]), 'mixed');
  const groups = fundingGroups([
    failed,
    success,
    partial,
    { ...failed, provider: null },
    { ...failed, country: 'KE' },
    { ...failed, operator: null }
  ]);
  assert.equal(groups.length, 5);
  assert.equal(groups[0].summary.accounts, 40);
});
test('signup activation and app coverage have independent evidence and missing steps never become zero', async () => {
  const { signupSummary } = await journeys;
  const unknown = {
    country: 'KE',
    signups: 100,
    activated: 25,
    attempted: 50,
    timing_unknown: 5,
    no_attempt_7d: 50,
    instrumented: 0,
    observed_steps: null,
    observation_window_complete: true
  };
  const measured = {
    ...unknown,
    country: 'CD',
    signups: 150,
    instrumented: 70,
    observed_steps: {
      home: 60,
      selected: 45,
      mobile_money_selected: 10,
      mobile_money_then_viewed: 5,
      mobile_money_then_submitted: 0,
      attempted: 41,
      activated: 20
    }
  };
  assert.equal(signupSummary([unknown]).steps, null);
  assert.equal(signupSummary([unknown]).activationRate, 0.25);
  const summary = signupSummary([unknown, measured]);
  assert.equal(summary.instrumented, 70);
  assert.equal(summary.activationRate, 0.2);
  assert.equal(summary.steps.home, 60);
  assert.equal(summary.steps.activated, 20);
  assert.equal(summary.steps.mobile_money_then_submitted, 0);
  assert.equal(signupSummary([{ ...measured, observation_window_complete: false }]).activationRate, null);
});
test('timing compares equal anchors, rejects mismatches and separates empty from unavailable reports', async () => {
  const { isJourneyReport } = await journeys;
  const personal = {
    anchor_from: '2026-07-31',
    anchor_before: '2026-10-29',
    rule: 'PERSONAL',
    mature_accounts: 180,
    mature_intervals: 240,
    predictions: 140,
    accounts: 120,
    observation_window_complete: true
  };
  const fixed = { ...personal, rule: 'FIXED_30' };
  const data = {
    asOf: '2026-12-28T15:40:00Z',
    timeBasis: 'RECONSTRUCTED_COMPLETED_RECEIPT_DAYS_UTC',
    observationDays: 60,
    rows: [fixed, personal]
  };
  assert.ok(isJourneyReport('backtest', data));
  assert.ok(isJourneyReport('backtest', { ...data, rows: [] }));
  assert.equal(isJourneyReport('backtest', null), false);
  for (const patch of [{ predictions: 139 }, { accounts: 111 }, { anchor_before: '2026-10-28' }, { rule: 'PERSONAL' }])
    assert.equal(isJourneyReport('backtest', { ...data, rows: [personal, { ...fixed, ...patch }] }), false);
});

async function weeklyView(exportName, props, query) {
  return mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/growth/WeeklyDecisions.js'), {
    exportName,
    props,
    modules: {
      '@/lib/growth-journeys': await journeys,
      './shared': { useGrowth: () => ({ t: (en) => en, date: String, n: String }) },
      './Journeys': { useJourney: typeof query === 'function' ? query : () => query, JourneyFacts: 'journey-facts' },
      './Evidence': {
        useEvidence: () => ({ fraction: (a, b) => a + ' / ' + b, ratio: (a, b) => (100 * a) / b + '%' })
      },
      './GrowthInfo': {},
      './JourneyCharts': {},
      './GrowthCharts': { ChartTitle: 'h3', ChartIcon: 'svg', StackedCounts: 'stacked-counts' },
      './charts.module.css': {},
      './VersionCoverage': {},
      './growth.module.css': {},
      './diagnostics.module.css': {}
    }
  });
}

test('weekly decisions keep biller pilots out of the main view and the unavailable state', async () => {
  const query = { data: { rows: [] } };
  const view = await weeklyView('WeeklyDecisions', { filter: {} }, query);
  assert.match(view.text(), /Signups and first wallet funding/);
  assert.match(view.text(), /Before the first transaction.*First wallet funding/);
  assert.doesNotMatch(view.text(), /SOCODEE|reminder timing|on hold/i);
  query.error = new Error('Unavailable');
  await view.flush();
  assert.match(view.text(), /Retry journeys/);
  assert.doesNotMatch(view.text(), /SOCODEE|on hold/i);
  view.unmount();
});

test('the weekly page loads signup and funding counts without loading the Mobile Money version report', async () => {
  const requests = [];
  const view = await weeklyView('WeeklyDecisions', { filter: {} }, (kind, params, options) => {
    if (params) requests.push([kind, !!options?.includeCurrentWeek]);
    return { data: { rows: [] } };
  });
  assert.deepEqual(requests, [['signups', true], ['funding', false]]);
  assert.doesNotMatch(view.text(), /Mobile Money|No account observation/);
  assert.match(view.text(), /Compare app versions/);
  view.unmount();
});

test('a week with no signups shows zero only when the server included the current week', async () => {
  const report = { period: { from: '2026-11-30', through: '2026-12-31' }, observationDays: 7, asOf: '2026-12-31T12:00:00Z' };
  const rows = [{ week_start: '2026-12-21', observation_window_complete: false, signups: 54 }];
  const view = await weeklyView('RecentSignups', { rows, report });
  assert.match(view.text(), /Signups this week0.*Signups last week54/);
  rows.push({ week_start: '2026-12-28', observation_window_complete: false, signups: 1 });
  await view.flush();
  assert.match(view.text(), /Signups this week1.*Signups last week54/);
  rows.pop();
  delete report.period;
  await view.flush();
  assert.doesNotMatch(view.text(), /Signups this week/);
  assert.match(view.text(), /only reports full weeks/);
  view.unmount();
});

test('the reminder hold only applies to the selected SOCODEE pilot in DR Congo', async () => {
  const props = { country: 'CD', biller: 'VIRUNGA' };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/growth/SocodeeHold.js'), {
    exportName: 'SocodeeHold',
    props,
    modules: {
      './shared': { useGrowth: () => ({ t: (en) => en }) },
      './diagnostics.module.css': {}
    }
  });
  assert.equal(view.text(), '');
  props.biller = 'SOCODEE';
  await view.flush();
  assert.match(view.text(), /reminder pilot is on hold.*Bill payments are unaffected/);
  props.country = 'KE';
  await view.flush();
  assert.equal(view.text(), '');
  view.unmount();
});

test('new accounts change the current signup week without changing the completed activation funnel', async () => {
  const { cohortDates, decisionCohort, observingSignupWeeks, signupSummary } = await journeys;
  const report = { observationDays: 7, period: { from: '2026-11-30', through: '2026-12-31' } };
  const recent = { country: 'CD', observation_window_complete: false, week_start: '2026-12-28', signups: 87 };
  const rows = [
    { ...recent, country: 'KE', signups: 30 },
    { ...recent, country: 'RW', signups: 100 },
    { ...recent, week_start: '2026-12-21', signups: 354 },
    { ...recent, week_start: '2026-12-14', observation_window_complete: true, signups: 860, attempted: 255, activated: 110 },
    { ...recent, week_start: '2026-11-30', observation_window_complete: true, signups: 500, attempted: 153, activated: 57 }
  ];
  for (const extra of [0, 1]) {
    const { selected, mature } = decisionCohort([...rows, { ...recent, signups: recent.signups + extra }], ['CD', 'KE']);
    assert.deepEqual(cohortDates(mature, report.period), { start: '2026-11-30', end: '2026-12-20' });
    const counts = signupSummary(mature);
    assert.equal(counts.signups, 1360);
    assert.equal(counts.attempted, 408);
    assert.equal(counts.activationRate, 167 / 1360);
    assert.deepEqual(observingSignupWeeks(selected, report), [
      { start: '2026-12-28', end: '2026-12-31', signups: 117 + extra, includedFrom: '2027-01-11' },
      { start: '2026-12-21', end: '2026-12-27', signups: 354, includedFrom: '2027-01-04' }
    ]);
  }
});

test('a custom signup range clips partial weeks and follows the last signup date for seven full days', async () => {
  const { cohortDates, observingSignupWeeks, signupSummary } = await journeys;
  const period = { from: '2026-12-30', through: '2026-12-31' };
  const report = { period, observationDays: 7 };
  const rows = [{ week_start: '2026-12-28', signups: 15, activated: 2, observation_window_complete: false }];
  assert.equal(signupSummary(rows).activationRate, null);
  assert.deepEqual(observingSignupWeeks(rows, report, period), [
    { start: '2026-12-30', end: '2026-12-31', signups: 15, includedFrom: '2027-01-08' }
  ]);
  const mature = [{ ...rows[0], observation_window_complete: true }];
  assert.deepEqual(cohortDates(mature, period), { start: period.from, end: period.through });
  assert.deepEqual(observingSignupWeeks(mature, report, period), []);
  assert.equal(signupSummary(mature).activationRate, 2 / 15);
});

test('weekly decisions pool only complete signup counts for the selected markets', async () => {
  const { decisionCohort, signupSummary } = await journeys;
  const rows = [
    ['2026-11-30', 549, 166, 65],
    ['2026-12-07', 401, 124, 50],
    ['2026-12-14', 340, 95, 40],
    ['2026-12-21', 1091, 300, 45]
  ].map(([week_start, signups, attempted, activated], i) => ({
    country: 'CD',
    week_start,
    signups,
    attempted,
    activated,
    no_attempt_7d: signups - attempted,
    observation_window_complete: i < 3
  }));
  rows.push({ ...rows[0], country: 'KE' });
  const { mature, selected, weekCount } = decisionCohort(rows, ['CD']);
  assert.equal(selected.length, 4);
  assert.equal(weekCount, 3);
  const counts = signupSummary(mature);
  assert.equal(counts.signups, 1290);
  assert.equal(counts.activationRate, 155 / 1290);
  assert.equal(counts.attempted, 385);
  assert.equal(counts.no_attempt_7d, 905);
  assert.equal(decisionCohort(rows, []).mature.length, 4);
  assert.equal(decisionCohort(rows, ['KE', 'UG']).mature.length, 1);
  assert.equal(decisionCohort(rows, ['NG']).mature.length, 0);
});

test('first success and later funding have distinct denominators and exclude provisional attempts', async () => {
  const { decisionCohort, fundingTargets } = await journeys;
  const failed = {
    country: 'CD',
    first_result: 'FAILED',
    observation_window_complete: true,
    accounts: 87,
    succeeded_first: 0,
    recovered_same_route: 13,
    recovered_other_route: 8,
    recovered_unknown_route: 1,
    no_success_7d: 63,
    pending: 1,
    timing_unknown: 1
  };
  const complete = {
    ...failed,
    first_result: 'COMPLETED',
    accounts: 33,
    succeeded_first: 33,
    recovered_same_route: 0,
    recovered_other_route: 0,
    recovered_unknown_route: 0
  };
  const { mature } = decisionCohort([complete, failed, { ...failed, observation_window_complete: false }], []);
  const totals = fundingTargets(mature);
  assert.equal(totals.all.succeeded_first, 33);
  assert.equal(totals.all.accounts, 120);
  assert.equal(totals.failed.accounts, 87);
  assert.equal(totals.failed.recoveryRate, 22 / 87);
  assert.equal(totals.failed.no_success_7d, 63);
  assert.equal(totals.failed.pending, 1);
  assert.equal(totals.failed.timing_unknown, 1);
  assert.equal(fundingTargets([complete]).failed.recoveryRate, null);
});

test('version coverage includes unmeasured accounts in the correct denominator and distinguishes both unknown buckets', async () => {
  const { versionGroups, versionSteps, isJourneyReport } = await journeys;
  const measured = {
    country: 'CD',
    week_start: '2026-12-14',
    app_version: '4.2.0',
    observation_window_complete: true,
    signups: 100,
    attempted: 40,
    activated: 25,
    instrumented: 72,
    mobile_money_first_records: 30,
    mobile_money_first_with_submission: 17,
    mobile_money_first_funded: 12,
    observed_steps: Object.fromEntries(versionSteps.map((step, i) => [step, [69, 52, 36, 28, 21, 19, 17, 9][i]]))
  };
  const missing = {
    ...measured,
    week_start: '2026-12-21',
    observation_window_complete: false,
    instrumented: 0,
    observed_steps: null,
    mobile_money_first_with_submission: 0
  };
  const rows = [
    measured,
    missing,
    { ...missing, app_version: 'UNKNOWN' },
    { ...missing, app_version: 'NO_ACCOUNT_OBSERVATION' }
  ];
  const report = {
    asOf: '2026-12-28T15:40:00Z',
    timeBasis: 'SIGNUP_FIRST_ACCOUNT_RESPONSE_AND_COMPLETED_RECEIPT_UTC',
    observationDays: 7,
    rows
  };
  assert.ok(isJourneyReport('versions', report));
  assert.ok(!isJourneyReport('versions', { ...report, rows: [{ ...measured, app_version: null }] }));
  assert.ok(!isJourneyReport('versions', { ...report, rows: [{ ...measured, mobile_money_first_records: null }] }));
  const groups = versionGroups(rows, false);
  assert.deepEqual(
    groups.map((row) => row.version),
    ['4.2.0', 'UNKNOWN', 'NO_ACCOUNT_OBSERVATION']
  );
  assert.equal(groups[0].instrumented, 72);
  assert.equal(groups[0].signups, 200);
  assert.equal(groups[0].mobile_money_first_with_submission, 17);
  assert.equal(groups[0].mobile_money_first_records, 60);
  assert.equal(groups[0].mobile_money_first_funded, 24);
  assert.equal(groups[0].steps.first_record_funded, 9);
  assert.equal(groups[0].complete, false);
  assert.equal(groups[1].steps, null);
  assert.equal(groups[2].steps, null);
  const weeks = versionGroups(rows, true);
  assert.equal(weeks.length, 4);
  assert.equal(weeks[0].complete, true);
  assert.deepEqual(weeks[0].steps, measured.observed_steps);
});

const automation = load('lib/growth-automation.js');
const english = (en) => en;
const settings = {
  policy: {
    version: 0,
    enabled: false,
    maxUnansweredAttempts: 2,
    cooldownDays: 30,
    minContactGapDays: 7,
    maxContactsPer30Days: 2,
    emailMinGapDays: 60,
    emailDailyLimit: 5,
    strategies: { FIRST_USE: { enabled: false, markets: [], channels: [] } }
  },
  dailyLimit: 25,
  readiness: { FIRST_USE: { supported: ['ANNOUNCEMENT', 'SMS', 'PUSH', 'WHATSAPP'], channels: {} } }
};

test('automation keeps simulated and saved versions separate across strategy and limit edits', async () => {
  const { previewBody, limitValues, limitChanges, ruleChanges, moveChannel, orderedRules } = await automation;
  const { policy, readiness } = settings;
  const values = limitValues(policy);
  const key = 'FIRST_USE';
  const first = policy.strategies[key];
  assert.deepEqual(orderedRules({ LONG_ABSENCE: {}, FIRST_USE: {}, FUNDING_HELP: {} }), [
    'FUNDING_HELP',
    'FIRST_USE',
    'LONG_ABSENCE'
  ]);
  assert.deepEqual(previewBody(settings, key, first, values, english), {});
  const channels = ['SMS', 'ANNOUNCEMENT'];
  const change = { enabled: true, markets: ['CD'], channels: moveChannel(channels, 1, -1) };
  const edits = { ...values, cooldownDays: '60' };
  const changes = { expectedVersion: 0, enabled: true, markets: ['CD'], channels: ['ANNOUNCEMENT', 'SMS'] };
  const proposal = previewBody(settings, key, change, edits, english);
  assert.deepEqual(proposal, { strategy: key, changes, limits: { expectedVersion: 0, cooldownDays: 60 } });
  assert.deepEqual(channels, ['SMS', 'ANNOUNCEMENT']);
  assert.equal(policy.enabled, false);
  assert.equal(policy.version, 0);
  const updated = { ...policy, version: 1, strategies: { FIRST_USE: change } };
  assert.deepEqual(limitChanges(updated, edits, english), { expectedVersion: 1, cooldownDays: 60 });
  assert.deepEqual(ruleChanges(updated, key, { ...change, enabled: false }, readiness[key].supported, english), {
    expectedVersion: 1,
    enabled: false
  });
  assert.deepEqual(ruleChanges(updated, key, { ...change, channels }, readiness[key].supported, english), {
    expectedVersion: 1,
    channels
  });
  assert.equal(ruleChanges(updated, key, change, readiness[key].supported, english), null);
});

test('automation validates contact limits, supported channels, market lists and dates before requests', async () => {
  const { limits, limitValues, limitChanges, previewBody, resultFilters } = await automation;
  const values = limitValues(settings.policy);
  for (const [key, max] of Object.entries(limits)) {
    for (const value of [...(key === 'emailDailyLimit' ? [] : ['0']), '', String(max + 1), '1.5', '-1', '1e1'])
      assert.throws(() => limitChanges(settings.policy, { ...values, [key]: value }, english));
    for (const value of ['1', String(max)])
      assert.equal(limitChanges(settings.policy, { ...values, [key]: value }, english)[key], Number(value));
  }
  const preview = (rule) => previewBody(settings, 'FIRST_USE', rule, values, english);
  for (const channels of [[], ['EMAIL'], ['SMS', 'SMS']])
    assert.throws(() => preview({ enabled: true, channels, markets: ['CD'] }));
  for (const markets of [[], ['cd'], ['001'], ['CD', 'CD']])
    assert.throws(() => preview({ enabled: true, channels: ['PUSH'], markets }));
  assert.deepEqual(resultFilters({ version: '' }, english), {});
  assert.throws(() => resultFilters({ version: '-1' }, english));
  assert.throws(() => resultFilters({ version: '', from: '2026-10-10' }, english));
  assert.deepEqual(
    resultFilters({ version: '0', market: 'CD', locale: 'fr', from: '2026-10-01', through: '2026-10-31' }, english),
    { version: 0, market: 'CD', locale: 'fr', from: '2026-10-01', through: '2026-10-31' }
  );
});

test('dry runs distinguish no enabled rules and zero eligible people from incomplete data', async () => {
  const { checkedSummary, checkedSimulation } = await automation;
  assert.throws(() => checkedSummary({ ...settings, readiness: {} }));
  assert.throws(() => checkedSummary({ ...settings, policy: { ...settings.policy, version: null } }));
  assert.doesNotThrow(() => checkedSimulation({ settings, strategies: {} }));
  const active = {
    ...settings,
    policy: { ...settings.policy, strategies: { FIRST_USE: { enabled: true, markets: ['CD'], channels: ['SMS'] } } }
  };
  const estimate = { eligible: 0, selected: {}, queued: 0, holdout: 0, excluded: {} };
  assert.throws(() => checkedSimulation({ settings: active, strategies: {} }));
  assert.throws(() => checkedSimulation({ settings: active, strategies: { FIRST_USE: { ...estimate, eligible: null } } }));
  assert.doesNotThrow(() => checkedSimulation({ settings: active, strategies: { FIRST_USE: estimate } }));
});

test('automation review saves only the confirmed change and retries an uncertain response with the same key', async () => {
  const { intentStore } = await helpers;
  const model = await automation;
  const requests = [];
  const saves = [];
  let sequence = 0;
  const proposedRule = { enabled: true, markets: ['CD'], channels: ['SMS'] };
  const next = { ...settings.policy, version: 1, strategies: { FIRST_USE: proposedRule } };
  const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/growth/AutomationEditor.js'), {
    exportName: 'AutomationEditor',
    props: {
      mode: 'FIRST_USE',
      initial: settings,
      intent: intentStore(() => String(++sequence)),
      saved: (policy) => saves.push(policy)
    },
    modules: {
      '@/components/CountrySelect': {},
      '@/lib/growth-automation': model,
      '@/lib/growth': await helpers,
      './AutomationFacts': { useAutomationLabels: () => ({ t: english, name: String }) },
      './AutomationPreview': { Simulation: 'simulation' },
      './shared': {
        Dialog: 'dialog',
        useRead: () => ({ data: { settings: { policy: { ...next, version: 2 } } } }),
        growth: {
          updateAutomation: async (strategy, body, key) => {
            requests.push({ strategy, body, key });
            if (requests.length === 1) throw Error('Network interrupted');
            return strategy ? next : { ...next, version: 2, cooldownDays: 15 };
          }
        }
      },
      './automation.module.css': {},
      './growth.module.css': {}
    }
  });
  const props = (name) => view.nodes().find((node) => node.type.name === name).props;
  props('StrategyFields').change(proposedRule);
  props('LimitFields').change({ ...model.limitValues(settings.policy), cooldownDays: '15' });
  await view.flush();
  await view.click('Preview changes');
  await view.click('Review strategy');
  assert.deepEqual(requests, []);
  const save = props('Confirmation').save;
  await Promise.all([save(), save()]);
  await view.flush();
  assert.equal(requests.length, 1);
  assert.deepEqual(saves, []);
  await props('Confirmation').save();
  await view.flush();
  assert.deepEqual(requests[0], { strategy: 'FIRST_USE', body: { expectedVersion: 0, ...proposedRule }, key: '1' });
  assert.deepEqual(requests[1], requests[0]);
  assert.deepEqual(saves, [next]);
  await view.click('Review limits');
  await props('Confirmation').save();
  await view.flush();
  assert.deepEqual(requests[2], { strategy: null, body: { expectedVersion: 1, cooldownDays: 15 }, key: '2' });
  assert.equal(saves.at(-1).enabled, false);
});

function growthChart(exportName, props) {
  const ratio = (value, total) => (total > 0 ? (value / total) * 100 + '%' : 'No baseline');
  const ui = { t: (en) => en, n: (value) => String(value ?? '—'), month: String, rate: ratio };
  return mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/growth/GrowthCharts.js'), {
    exportName,
    props,
    modules: {
      './shared': { useGrowth: () => ui },
      './Evidence': { useEvidence: () => ({ ratio }) },
      './charts.module.css': {}
    }
  });
}

test('signup funnel uses step denominators and withholds conversion rates for provisional cohorts', async () => {
  const props = { summary: { signups: 200, attempted: 80, activated: 20 }, complete: true };
  const flow = await growthChart('SignupFlow', props);
  assert.match(flow.text(), /Attempted transactions80accounts40% of signups/);
  assert.match(flow.text(), /Successful transactions20accounts25% of those who tried/);
  props.complete = false;
  await flow.flush();
  assert.doesNotMatch(flow.text(), /%/);
  assert.match(flow.text(), /Successful transactions20accounts/);
  props.complete = true;
  props.summary = { signups: 0, attempted: 0, activated: 0 };
  await flow.flush();
  assert.match(flow.text(), /No baseline/);
  assert.equal(flow.nodes().some((node) => node.type === 'path'), false);
  flow.unmount();
});

test('outcome charts keep unknowns and draw proportions only when counts add up', async () => {
  const items = [
    { key: 'funded', label: 'Funded', tone: 'sea', value: 30 },
    { key: 'pending', label: 'Pending', tone: 'gold', value: 10 }
  ];
  const props = { items, total: 40, center: '75%', caption: 'Funded' };
  const ring = await growthChart('BreakdownRing', props);
  const stack = await growthChart('StackedCounts', props);
  const slices = () => ring.nodes().filter((node) => node.props.strokeDasharray);
  assert.equal(slices().length, 2);
  assert.equal(stack.nodes().filter((node) => node.props.style?.flex).length, 2);
  await ring.click('Pending10');
  assert.match(ring.text(), /^25%Pending/);
  for (const value of [null, 8]) {
    items[1].value = value;
    await ring.flush();
    await stack.flush();
    assert.equal(slices().length, 0);
    assert.equal(stack.nodes().filter((node) => node.props.style?.flex).length, 0);
    assert.match(ring.text(), /Pending/);
  }
  ring.unmount();
  stack.unmount();
});

test('the monthly trend breaks at missing observations and allows inspection of a zero month', async () => {
  const chart = await growthChart('MonthlyChart', {
    metric: 'active',
    title: 'Active',
    data: [
      { month: '2026-01', active: 0 },
      { month: '2026-02', active: null },
      { month: '2026-03', active: 7 }
    ]
  });
  const slider = () => chart.nodes().find((node) => node.type === 'input').props;
  assert.equal(chart.nodes().filter((node) => node.type === 'g').length, 2);
  assert.equal(slider()['aria-valuetext'], '2026-03 · 7 Active');
  slider().onChange({ target: { value: '1' } });
  await chart.flush();
  assert.equal(slider()['aria-valuetext'], '2026-02 · — Active');
  slider().onChange({ target: { value: '0' } });
  await chart.flush();
  assert.equal(slider()['aria-valuetext'], '2026-01 · 0 Active');
  chart.unmount();
});

test('failure categories add across routes while unavailable categories stay unknown', async () => {
  const { attemptTotals } = await diagnostics;
  const result = attemptTotals([{ timeout: 1, authentication: 0, unavailable: 2 }, { timeout: 8, authentication: 0 }]);
  assert.equal(result.timeout, 9);
  assert.equal(result.authentication, 0);
  assert.equal(result.unavailable, null);
});

test('paired push keeps one message and one preview but requires two fresh transports', async () => {
  const { buildPlan, planChannels, campaignActions, pairReady, draftBlocker, newCampaignLimits } = await helpers;
  const config = { ...catalog, pushWithAnnouncementAvailable: true };
  const proposal = { ...plan, messages: { PUSH: copy, ANNOUNCEMENT: copy, SMS: copy }, pushWithAnnouncement: true };
  const selected = ['PUSH', 'SMS'];
  const paired = buildPlan(proposal, audience, selected, config, now);
  assert.equal(paired.pushWithAnnouncement, true);
  assert.deepEqual(paired.messages, { PUSH: copy, SMS: copy });
  assert.deepEqual(planChannels(paired), selected);
  const old = buildPlan({ ...proposal, pushWithAnnouncement: false }, audience, ['PUSH', 'ANNOUNCEMENT'], config, now);
  assert.deepEqual(planChannels(old), ['PUSH', 'ANNOUNCEMENT']);
  assert.ok(!Object.hasOwn(old, 'pushWithAnnouncement'));
  assert.throws(() => buildPlan(proposal, audience, selected, catalog, now));
  assert.throws(() => buildPlan(proposal, audience, ['PUSH', 'ANNOUNCEMENT'], config, now));
  assert.throws(() => buildPlan(proposal, audience, ['SMS'], config, now));
  assert.throws(() => buildPlan({ ...proposal, mode: 'CSV' }, audience, ['SMS'], config, now));
  assert.equal(
    draftBlocker({ audience, selected, catalog, mode: 'INTERNAL', pushWithAnnouncement: true, reach: { ready: true } }),
    'pair'
  );
  const status = {
    markets: ['CD'],
    approvedRoutes: ['HOME'],
    dailyLimit: 25,
    unsubscribeConfigured: true,
    channels: ['PUSH', 'SMS', 'ANNOUNCEMENT'].map((channel) => ({
      channel,
      enabled: true,
      worker_ready: true,
      last_ready_at: new Date(now - 2000).toISOString()
    }))
  };
  const actions = (definition) => campaignActions({ ...draft, definition }, author, status, now);
  assert.equal(pairReady(status, now), true);
  assert.deepEqual(actions(paired), ['START', 'CANCEL']);
  const noBudget = { ...status, dailyLimit: 0, uncappedChannels: ['PUSH', 'ANNOUNCEMENT'] };
  const withoutSms = { ...paired, messages: { PUSH: copy } };
  assert.deepEqual(campaignActions({ ...draft, definition: withoutSms }, author, noBudget, now), ['START', 'CANCEL']);
  assert.deepEqual(campaignActions({ ...draft, definition: paired }, author, noBudget, now), ['CANCEL']);
  for (const channel of noBudget.uncappedChannels)
    assert.deepEqual(newCampaignLimits([channel], noBudget), { maxPeople: 50000, controlPercent: 0 });
  assert.deepEqual(newCampaignLimits(['SMS', 'PUSH'], noBudget), { maxPeople: 100, controlPercent: 20 });
  assert.deepEqual(newCampaignLimits(['PUSH'], status), { maxPeople: 100, controlPercent: 20 });
  status.channels[2].last_ready_at = new Date(now - 45000).toISOString();
  assert.equal(pairReady(status, now), false);
  assert.deepEqual(actions(paired), ['CANCEL']);
  assert.deepEqual(actions({ ...paired, pushWithAnnouncement: false }), ['START', 'CANCEL']);
  status.channels[2].last_ready_at = new Date(now).toISOString();
  status.channels[2].paused_reason = 'pause';
  assert.equal(pairReady(status, now), false);
  assert.deepEqual(actions(paired), ['CANCEL']);
});

test('legacy email limits stay read-only and paired automation keeps its fallback', async () => {
  const { pairPush, limitValues, limitChanges, previewBody, isPolicy } = await automation;
  const { policy } = settings;
  const rule = pairPush({ enabled: true, markets: ['CD'], channels: ['SMS', 'ANNOUNCEMENT'] }, true);
  const limits = { ...limitValues(policy), emailMinGapDays: '3650', emailDailyLimit: '0' };
  const proposal = previewBody(settings, 'FIRST_USE', rule, limits, english);
  assert.deepEqual(proposal, {
    strategy: 'FIRST_USE',
    changes: { expectedVersion: 0, enabled: true, markets: ['CD'], channels: ['PUSH', 'SMS'], pushWithAnnouncement: true },
  });
  const next = { ...policy, version: 1, emailDailyLimit: 0, strategies: { FIRST_USE: rule } };
  assert.ok(isPolicy(next));
  assert.equal(limitValues(next).emailDailyLimit, undefined);
  assert.equal(limitChanges(next, limitValues(next), english), null);
  const edit = (changes) =>
    previewBody({ ...settings, policy: next }, 'FIRST_USE', { ...rule, ...changes }, limitValues(next), english);
  assert.deepEqual(edit({ channels: ['SMS'] }).changes, {
    expectedVersion: 1,
    channels: ['SMS'],
    pushWithAnnouncement: false
  });
  assert.deepEqual(edit({ pushWithAnnouncement: false }).changes, { expectedVersion: 1, pushWithAnnouncement: false });
  assert.throws(() => edit({ channels: ['PUSH', 'ANNOUNCEMENT'] }));
  const legacy = { ...policy };
  delete legacy.emailDailyLimit;
  delete legacy.emailMinGapDays;
  assert.ok(isPolicy(legacy));
  assert.deepEqual(previewBody({ ...settings, policy: legacy }, null, null, limitValues(legacy), english), {});
});

test('DR Congo operator review uses only mature first records grouped by provider', async () => {
  const { congoFunding } = await journeys;
  const failed = {
    country: 'CD',
    operator: 'Airtel Money',
    provider: 'one',
    observation_window_complete: true,
    first_result: 'FAILED',
    accounts: 10,
    recovered_same_route: 1,
    recovered_other_route: 2,
    recovered_unknown_route: 1,
    pending: 1,
    no_success_7d: 4,
    timing_unknown: 1,
    provider_timeout: 3
  };
  const rows = congoFunding([
    failed,
    { ...failed, first_result: 'COMPLETED', accounts: 13 },
    { ...failed, operator: 'orange money' },
    { ...failed, provider: 'two' },
    { ...failed, operator: null },
    { ...failed, observation_window_complete: false },
    { ...failed, country: 'KE' }
  ]);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].all.accounts, 23);
  assert.equal(rows[0].failed.recovered, 4);
  assert.equal(rows[0].failed.recoveryRate, 0.4);
  assert.equal(rows[0].failed.pending, 1);
  assert.equal(rows[1].provider, 'two');
  assert.equal(rows[2].operator, 'Orange');
  assert.equal(rows[2].failed.provider_timeout, 3);
});

test('first funding bars count confirmed successes separately from failures and later recoveries', async () => {
  const base = { country: 'CD', operator: 'Airtel', provider: 'one', observation_window_complete: true, succeeded_first: 0 };
  const rows = [
    { ...base, first_result: 'COMPLETED', accounts: 7, succeeded_first: 5 },
    { ...base, first_result: 'FAILED', accounts: 10, recovered_same_route: 2, recovered_other_route: 1, recovered_unknown_route: 0 },
    ...['PENDING', 'CANCELED', 'REFUNDED'].map((first_result) => ({ ...base, first_result, accounts: 1 })),
    { ...base, first_result: 'COMPLETED', accounts: 20, succeeded_first: 20, observation_window_complete: false },
    { ...base, provider: 'two', first_result: 'COMPLETED', accounts: 8, succeeded_first: 8 }
  ];
  const view = await weeklyView('FundingRoutes', { rows });
  const [mixed, funded] = view.nodes().filter((node) => node.type === 'stacked-counts').map((node) => node.props);
  const chart = await growthChart('StackedCounts', mixed);
  assert.equal(mixed.total, 20);
  assert.match(chart.text(), /Funded5 \(25%\)Failed10 \(50%\)/);
  assert.match(chart.text(), /Pending1 .*Canceled1 .*Refunded1 .*Late or undated2 /);
  assert.match(view.text(), /3 \/ 10 funded in 7 days/);
  assert.equal(view.text().split('After failure').length - 1, 1);
  assert.deepEqual(funded.items.map((item) => item.value), [8, 0]);
  assert.equal(funded.formatValue(8), '8 (100%)');
  chart.unmount();
  view.unmount();
});

test('push permission report counts only viewed cards and keeps the recovery subset separate', async () => {
  for (const french of [false, true]) {
    const t = (en, fr) => french ? fr : en;
    const report = {
      emailSignupAccepted: 13,
      push: { viewed: 20, accepted: 5, declined: 2, current: 200, optedIn: 4, returnedOptedIn: 1 },
      email: { viewed: 0, accepted: 0, declined: 0, current: 1200, optedIn: 0, returnedOptedIn: 0 }
    };
    const recovery = { recoveredAccounts: 71, supportedAccounts: 14, permittedAccounts: 0, candidateAccounts: 56 };
    const view = await mountComponent(path.join(__dirname, '../app/(dashboard)/dashboard/growth/ConsentReport.js'), {
      exportName: 'ConsentReport',
      props: {},
      modules: {
        './shared': {
          useGrowth: () => ({ t, n: String, date: () => 'now', rate: (x, y) => 100*x/y + '%' }),
          useRead: load => ({ data: load && (load.name === 'consent' ? report : recovery) })
        },
        './growth.module.css': { __esModule: true, default: {} }
      }
    });
    assert.doesNotMatch(view.text(), /25%/);
    await view.click(t('▸ Push permissions', '▸ Autorisations push'));
    assert.doesNotMatch(view.text(), /Accord à l’inscription|Agreed at signup|e-?mail/i);
    assert.match(view.text(), french ? /Comptes avec des thèmes actifs/ : /Accounts with active topics/);
    assert.match(view.text(), french ? /activés par défaut/ : /device defaults/);
    assert.match(view.text(), /5 · 25%/);
    assert.match(view.text(), /2 · 10%/);
    assert.doesNotMatch(view.text(), /NaN|Infinity/);
    assert.match(view.text(), french ? /0 avec consentement/ : /0 with matching permission/);
    assert.match(view.text(), french ? /56 candidats à la relance/ : /56 re-engagement candidates/);
  }
});

const followPath = name => path.join(__dirname, '../app/(dashboard)/dashboard/growth/' + name + '.js');
const followLabels = {
  locale: 'en', t: en => en, n: String, rate: (part, total) => (part / total) * 100 + '%',
  label: String, name: String, action: String, date: String
};
const followMocks = async () => ({
  './FollowUpMessages': { MessagePreview: 'message-preview', DownloadExamples: 'download-examples' },
  '@/lib/growth-follow-ups': await load('lib/growth-follow-ups.js'),
  '@/lib/transaction-actions': await load('lib/transaction-actions.js'),
  './shared': { useGrowth: () => followLabels, Dialog: 'dialog' },
  './growth.module.css': {}, './GrowthCharts': { StackedCounts: 'stacked-counts' },
  '@/components/CountrySelect': { CountrySelect: 'country-select' }
});

test('follow-up editor starts today, measures age per signup and still offers fixed starts', async () => {
  const view = await mountComponent(followPath('FollowUpEditor'), {
    exportName: 'FollowUpEditor', props: { catalog, busy: false }, modules: await followMocks()
  });
  const { initialPlan, followUpDates, planIssue } = view.modules;
  const draft = initialPlan(catalog, 'en', new Date('2027-01-01T00:00:00Z'));
  assert.equal(draft.from, '2027-01-01');
  assert.equal(draft.through, '2027-01-31');
  assert.equal(draft.perSignup, true);
  assert.equal(draft.productCadence, true);
  assert.equal(view.button('Set all to manual').disabled, true);
  assert.equal(draft.taggedOnly, false);
  assert.equal(draft.goal, 'API_ACCESS');
  assert.equal(draft.months, 6);
  assert.ok(draft.steps.every(item => item.automatic && item.limit === 50000));
  assert.deepEqual(draft.steps.filter(item => item.channel === 'ANNOUNCEMENT').map(item => item.day), [14,120]);
  assert.match(view.text(), /PUSH_PAIR/);
  assert.deepEqual(draft.steps.map(item => item.day), [0,7,14,21,35,60,90,120,165]);
  const filled = { ...draft, name: 'December', steps: [0, 14, 59].map(day => ({
    ...draft.steps[0], day, messages: { en: copy }
  })) };
  const problem = values => planIssue({ ...filled, ...values }, followLabels.t, '2026-12-29');
  assert.equal(problem({}), '');
  assert.match(problem({ from: '2025-12-30' }), /366/);
  assert.match(problem({ months: 25 }), /24/);
  assert.match(problem({ markets: [] }), /countries/);
  assert.match(problem({ steps: [filled.steps[0], filled.steps[0]] }), /Step 2/);
  assert.match(problem({ steps: [{ ...filled.steps[0], day: 181 }] }), /day/);
  assert.match(problem({ steps: [{ ...filled.steps[0], limit: 50001 }] }), /50,000/);
  assert.match(problem({ steps: [{ ...filled.steps[0], messages: { en: copy, fr: { ...copy, body:'www.example.com' } } }] }), /FR/);
  assert.match(planIssue(filled, followLabels.t, '2027-08-01'), /already ended/);
  assert.deepEqual(followUpDates(draft), { start: '2027-01-01', through: '2027-07-31', days: 181 });
  assert.deepEqual(followUpDates({...draft, through: '2027-03-31'}), { start:'2027-01-01', through:'2027-09-30', days:181 });
  assert.deepEqual(followUpDates({...draft, perSignup:false}), { start:'2027-02-01', through:'2027-07-31', days:181 });
  assert.match(problem({ steps:[{...draft.steps[0],automatic:false}] }), /automatic/);
  assert.deepEqual(followUpDates({ through: '2028-01-30', months: 1 }), {
    start: '2028-01-31', through: '2028-02-28', days: 29
  });
  assert.equal(view.button('Save draft and preview').disabled, true);
  view.nodes().find(node => node.type === 'select' && node.props.value === 'API_ACCESS')
      .props.onChange({ target: { value: 'BUY_CARD' } });
  await view.flush();
  assert.ok(view.nodes().some(node => node.type === 'select' && node.props.value === 'CARDS'));
  const actualWindow = followUpDates(initialPlan(catalog, 'en'));
  assert.equal(view.button('Add step').disabled, actualWindow.days <= 181);
});

test('virtual card follow-ups use the product name in both languages', async () => {
  const {templateSteps} = await load('lib/growth-follow-ups.js');
  for (const goal of ['BUY_CARD','FUND_CARD','WITHDRAW_FROM_CARD','CARD_ONLINE_PAYMENT']) {
    for (const step of templateSteps(catalog,goal)) {
      for (const {subject,body} of Object.values(step.messages))
        assert.doesNotMatch(subject+' '+body,/pre[ -]?paid|pr[ée][ -]?pay/i);
    }
  }
  const welcome = templateSteps(catalog,'BUY_CARD')[0].messages;
  assert.match(welcome.fr.body, /carte virtuelle/);
  assert.match(welcome.en.body, /virtual card/);
});

test('card acquisition leads with concrete uses and keeps each push concise', async () => {
  const {templateSteps} = await load('lib/growth-follow-ups.js');
  const cards = templateSteps(catalog,'BUY_CARD');
  for (const lang of ['fr','en']) {
    const messages = cards.map(step => step.messages[lang]);
    for (const {subject,body} of messages) {
      assert.ok(subject.length <= 45 && body.length <= 150, subject);
      assert.doesNotMatch(subject+' '+body,/\b(prix|frais|tarifs?|coûts?|plafonds?|fees?|prices?|costs?|limits?)\b/i);
    }
    const welcome = messages[0];
    assert.match(welcome.subject, /^ChatGPT, TikTok, Alibaba/);
    assert.match(welcome.body, lang === 'fr'
      ? /sur Fondeka\. Cliquez sur le service Cartes\./
      : /open Fondeka and tap Cards\./);
    assert.equal(new Set(messages.map(m => m.subject)).size, cards.length);
  }
  const safety = templateSteps(catalog,'CARD_ONLINE_PAYMENT')[1];
  assert.match(safety.messages.fr.body, /code à usage unique/);
  assert.match(safety.messages.en.body, /one-time code/);
});

test('follow-ups show specific uses without making examples sound exclusive', async () => {
  const {templateSteps}=await load('lib/growth-follow-ups.js');
  const plans = ['API_ACCESS','BUSINESS_API','RESELLER','BILL_PAYMENT','BUY_CARD'];
  for(const lang of ['en','fr']){
    const copy = goal => templateSteps(catalog,goal).map(step=>step.messages[lang]);
    for(const goal of plans) {
      const steps=copy(goal);
      assert.equal(new Set(steps.map(m=>m.subject)).size,9);
      for(const {subject,body} of steps) {
        assert.ok(subject.length<=55 && body.length<=165,goal+' '+subject);
        assert.doesNotMatch(subject+' '+body,/\b(prix|frais|tarifs?|coûts?|plafonds?|fees?|prices?|costs?)\b/i);
      }
    }
    const card=copy('BUY_CARD')[0];
    assert.match(card.subject,lang==='fr' ? /et bien d’autres/ : /and many more/);
    assert.match(card.body,/millions (de commerçants|of merchants).*Mastercard/i);
    assert.doesNotMatch(card.body,/millions (de plateformes|of platforms)/i);
    const access=copy('API_ACCESS');
    assert.match(access[0].subject,/Automat/i);
    assert.match(access[0].body,/Mobile Money/);
    assert.match(access[0].body,/site.*appli|website.*app/);
    assert.match(access[3].body,/vérifier le paiement|verify a payment/);
    assert.match(copy('BUSINESS_API')[0].body,/SANDBOX/);
    for(const goal of ['API_ACCESS','BUSINESS_API','BUSINESS_API_COLLECTION','BUSINESS_API_PAYOUT',
      'BUSINESS_API_RECHARGE','BUSINESS_API_BILL_PAYMENT']){
      for(const {subject,body,route} of copy(goal)){
        assert.equal(route,'BUSINESS');
        assert.doesNotMatch(subject+' '+body,/concert|billet|ticket|booking|réservation|acompte|deposit|courier|livreur/i);
      }
    }
    assert.match(copy('RESELLER')[0].body,/éligibles|eligible/);
    assert.match(copy('RESELLER')[0].body,/commission/i);
    assert.match(copy('BILL_PAYMENT')[0].body,/électricité|power/);
  }
});

test('general bills close with named providers and keep upcoming services separate', async () => {
  const { templateSteps } = await load('lib/growth-follow-ups.js');
  const steps = templateSteps(catalog, 'BILL_PAYMENT');
  assert.deepEqual(steps.map(step => step.day), [0, 7, 21, 30, 60, 90, 120, 150, 180]);
  const final = steps.at(-1);
  assert.equal(final.channel, 'PUSH');
  for (const [locale, message] of Object.entries(final.messages)) {
    assert.equal(message.route, 'BILLS');
    for (const provider of ['SNEL', 'CANAL+', 'SOCODEE', 'VIRUNGA', 'NURU']) {
      assert.ok(message.subject.includes(provider), provider);
    }
    assert.doesNotMatch(message.subject, /REGIDESO|CANAL BOX/);
    assert.doesNotMatch(message.subject + ' ' + message.body, /Rwanda|DRC|RDC|Congo|Burundi|Mali/i);
    assert.match(message.body, locale === 'fr' ? /Factures.*REGIDESO, CANAL BOX.*bientôt/ : /Bills.*REGIDESO, CANAL BOX.*coming soon/);
  }
  assert.ok(steps.slice(0, -1).every(step => !step.messages.en.subject.includes('SNEL')));
});

test('bill follow-ups use the right service in both languages and retain the supplier throughout', async () => {
  const {templateSteps}=await load('lib/growth-follow-ups.js');
  for(const [code,fr,en] of [
    ['CANAL_PLUS_DRC',/abonnement/,/subscriber/],['CANAL_PLUS_RWANDA',/abonnement/,/subscriber/],
    ['SOCODEE',/électricité/,/electricity/],['SNEL_GOMA',/électricité/,/electricity/],
    ['EKO_ELECTRICITY_PREPAID',/électricité/,/electricity/],['REGIDESO',/eau/,/water/],
    ['FACTURE_SEN_EAU_SENEGAL',/eau/,/water/],['CANAL_BOX',/connexion/,/internet/],
    ['FUTURE_PROVIDER',/référence client/,/customer reference/]
  ]){
    const custom={...catalog,billProducts:[{code,name:'Test Service'}]};
    const steps=templateSteps(custom,'BILL_PRODUCT',code);
    assert.equal(steps.length,9);
    assert.match(steps[0].messages.fr.subject+' '+steps[0].messages.fr.body,fr,code);
    assert.match(steps[0].messages.en.subject+' '+steps[0].messages.en.body,en,code);
    for(const step of steps) for(const m of Object.values(step.messages)){
      assert.equal(m.route,'BILLS');
      assert.ok(m.body.includes(code==='CANAL_PLUS_RWANDA'?'Canal+ Rwanda':'Test Service'),code);
      assert.doesNotMatch(m.body,/undefined|\bnull\b|\{\{|https?:/);
    }
  }
});

test('sensitive actions keep their warnings and private delivery',async()=>{
  const {templateSteps}=await load('lib/growth-follow-ups.js');
  for(const [goal,fr,en] of [
    ['BUY_CRYPTO',/perdre/,/lose/],['SEND_CRYPTO',/irréversible/,/irreversible/],
    ['PAY_REQUEST',/reconnaissez/,/recognise/],['COMMERCE_CHECKOUT_PAYMENT',/initiés/,/initiated/]
  ]){
    const [step]=templateSteps(catalog,goal);
    assert.equal(step.channel,'ANNOUNCEMENT');
    assert.match(step.messages.fr.body,fr);
    assert.match(step.messages.en.body,en);
  }
});

test('all transaction goals have specific, bilingual product templates with approved routes', async () => {
  const {templateSteps}=await load('lib/growth-follow-ups.js');
  const byRoute = {
    CARDS: ['BUY_CARD','FUND_CARD','WITHDRAW_FROM_CARD','CARD_ONLINE_PAYMENT'],
    BILLS: ['PAY_INTERNET_BILL','PAY_TV_SUBSCRIPTION','PAY_ELECTRICITY_BILL','PAY_WATER_BILL'],
    FUNDING: ['FUND_WALLET'],
    AIRTIME: ['SEND_AIRTIME','SEND_DATA_BUNDLES'],
    ESIM: ['E_SIM_PURCHASE','E_SIM_TOPUP'],
    BUSINESS: ['BUSINESS_API_COLLECTION','BUSINESS_API_PAYOUT','BUSINESS_API_RECHARGE','BUSINESS_API_BILL_PAYMENT'],
    HOME: ['WITHDRAW_FROM_WALLET','BUY_CRYPTO','SELL_CRYPTO','SEND_CRYPTO','SWAP_CRYPTO','CONVERT_FIAT',
      'ORDER_BANK_ACCOUNT','PAY_REQUEST','PERSONAL_SAVING_DEPOSIT','PERSONAL_SAVING_WITHDRAWAL',
      'GROUP_SAVING_CONTRIBUTION','BUY_GIFT_CARD','COMMERCE_CHECKOUT_PAYMENT','PAY_NETFLIX','INTER_TRANSFER']
  };
  for (const [route,goals] of Object.entries(byRoute)) for(const goal of goals) {
    const steps=templateSteps(catalog,goal);
    assert.equal(steps[0].day,0);
    for (const step of steps) for (const lang of ['en','fr']) {
      const {subject,body,route:link}=step.messages[lang];
      assert.equal(link,route,goal);
      assert.ok(subject.length>0 && subject.length<=150 && body.length>0 && body.length<=3000);
      assert.doesNotMatch(subject+body,/www[.]|https?:|[{}]/i);
      assert.ok(['PUSH','ANNOUNCEMENT'].includes(step.channel));
    }
  }
});

test('follow-up outcomes keep incomplete windows empty and estimate break-even without attributing signups to ads', async () => {
  const view = await mountComponent(followPath('FollowUps'), {
    exportName: 'FollowUpResults',
    props: {comparing:true,outcomes:[
      {arm:'PRODUCT',days:7,users:40,mature:20,attempted:15,activated:5,active:10,optedOut:1},
      {arm:'REFERENCE',days:30,users:45,mature:0,attempted:0,activated:0,active:0,optedOut:0}
    ]},
    modules: {...await followMocks(), './AutomationFacts':{useAutomationLabels:()=>followLabels}, './FollowUpEditor':{}}
  });
  assert.match(view.text(),/50\/50/);
  assert.match(view.text(),/25%/);
  assert.doesNotMatch(view.text(),/NaN|Infinity/);
  assert.equal(view.modules.breakEvenCustomers('50','2.50'),20);
  assert.equal(view.modules.breakEvenCustomers('50','3'),17);
  assert.equal(view.modules.breakEvenCustomers('50','0'),null);
  assert.equal(view.modules.breakEvenCustomers('','3'),null);
});

test('manual follow-up needs a separate confirmation and automatic or paused steps cannot be fired manually', async () => {
  const decisions = [];
  const step = { segment: 'ALL', automatic: false, messages: { en: copy }, topic: 'TIPS', channel: 'EMAIL', limit: 50 };
  const id = 'cf4baa11-a123-4aeb-b4ca-242362ef1043';
  const data = {
    row: { id, state: 'RUNNING', version: 3, plan: { name: 'Meta', markets: ['CD'], goal: 'BUY_CARD', steps: [step] } },
    currentStep: 0, stages: [{ queued: 0 }], eligible: 9, available: 2, readiness: 'READY',
    progress: { registrations: 90, tagged: 4, included: 90, activated: 45, contacted: 2, triedUnpaid: 3, activatedAfterContact: 1 }
  };
  const view = await mountComponent(followPath('FollowUps'), {
    exportName: 'FollowUpReview', props: { data, busy: false, decide: input => decisions.push(input), refresh() {} },
    modules: { ...await followMocks(), './AutomationFacts': { useAutomationLabels: () => followLabels },
      './FollowUpEditor': { segments: { ALL: ['All unpaid'] } } }
  });
  const url = new URL(view.modules.playLink(id));
  assert.equal(url.searchParams.get('referrer'), 'fd_campaign=' + id);
  assert.equal(url.searchParams.get('id'), 'com.fondeka.app');
  assert.match(view.text(), /50%/);
  await view.click('Queue manual follow-up');
  assert.equal(decisions.length, 0);
  const batch = view.nodes().find(node => node.type === view.modules.BatchPreview);
  const fresh = { ...data, available: 1 };
  let previews = 0;
  const preview = await mountComponent(followPath('FollowUps'), {
    exportName: 'BatchPreview', props: batch.props, modules: {
      ...await followMocks(), './AutomationFacts': {}, './FollowUpEditor': { segments: { ALL: ['All'] } },
      './shared': { useGrowth: () => followLabels, useRead: load => ({ data: load() }),
        growth: { followUp: value => { assert.equal(value, id); previews++; return fresh; } } }
    }
  });
  assert.ok(previews > 0);
  assert.equal(decisions.length, 0);
  const setMax = async value => {
    preview.nodes().find(node => node.type === 'input').props.onChange({ target: { value } });
    await preview.flush();
  };
  await setMax('2');
  assert.equal(preview.button('Confirm batch').disabled, true);
  await setMax('1');
  await preview.click('Confirm batch · 1');
  assert.deepEqual(decisions, [{ version: 3, operation: 'QUEUE', step: 0, maxPeople: 1 }]);
  for (const change of [{ currentStep: 1 }, { row: { ...data.row, version: 4 } }, { readiness: 'DAILY_LIMIT' }, { available: 0 }]) {
    Object.assign(fresh, data, change);
    await preview.flush();
    assert.doesNotMatch(preview.text(), /Confirm batch/);
  }
  batch.props.close();
  data.available = 0;
  await view.flush();
  assert.equal(view.button('Queue manual follow-up').disabled, true);
  step.automatic = true;
  await view.flush();
  assert.doesNotMatch(view.text(), /Queue manual follow-up/);
  step.automatic = false;
  data.row.state = 'PAUSED';
  await view.flush();
  assert.doesNotMatch(view.text(), /Queue manual follow-up/);
});

test('revising a saved follow-up reuses the plan ID and version without starting it', async () => {
  const calls = [];
  const row = { id: 'existing', state: 'DRAFT', version: 5, plan: { name: 'December' } };
  const editor = () => null;
  const { intentStore } = await helpers;
  const view = await mountComponent(followPath('FollowUps'), {
    exportName: 'FollowUps',
    props: { canWrite: true, catalog: { data: catalog }, intent: intentStore(() => 'edit-key') },
    modules: {
      ...await followMocks(),
      './AutomationFacts': {},
      './FollowUpEditor': { FollowUpEditor: editor },
      './shared': {
        useGrowth: () => followLabels,
        useRead: load => ({ data: load?.(), retry() {} }),
        growth: {
          followUps: () => [row],
          followUp: id => { assert.equal(id, row.id); return { row }; },
          reviseFollowUp: (...args) => { calls.push(args); return { id: row.id }; }
        }
      }
    }
  });
  view.nodes().find(node => node.type === 'button' && node.props['aria-label'] === row.plan.name).props.onClick();
  await view.flush();
  await view.click('Edit draft');
  const current = view.nodes().find(node => node.type === editor);
  assert.deepEqual(current.props.draft, row.plan);
  await current.props.save({ name: 'Revised' });
  await view.flush();
  assert.deepEqual(calls, [[row.id, { version: 5, plan: { name: 'Revised' } }, 'edit-key']]);
  assert.ok(view.button('Edit draft'));
});


test('follow-up library distinguishes buying API access, going live and paying a specific bill', async () => {
  const {templateSteps,goalLabel} = await load('lib/growth-follow-ups.js');
  const {transactionActionOption} = await load('lib/transaction-actions.js');
  const actionName = (code,locale) => transactionActionOption(code,locale).name;
  const plans = [
    ['BUY_CARD', null, 'CARDS'],['API_ACCESS', null, 'BUSINESS'],['BUSINESS_API',null,'BUSINESS'],
    ['RESELLER',null,'RESELLER'],['BILL_PAYMENT',null,'BILLS'],['BILL_PRODUCT','CANAL_PLUS_RWANDA','BILLS'],
    ['BILL_PRODUCT','SOCODEE','BILLS'],['E_SIM_PURCHASE',null,'ESIM']
  ];
  for (const [goal,code,route] of plans) {
    const steps=templateSteps(catalog,goal,code,actionName);
    assert.equal(steps.length,goal==='E_SIM_PURCHASE'?2:9);
    assert.ok(steps.every(s=>['PUSH','ANNOUNCEMENT'].includes(s.channel) && s.limit===50000 && s.automatic));
    assert.ok(steps.some(s=>s.channel==='ANNOUNCEMENT'));
    for (const [i,s] of steps.entries()) {
      if(i)assert.ok(s.day-steps[i-1].day>=3);
      assert.ok(steps.filter(prior=>prior.day<=s.day && prior.day>s.day-30).length<=4);
      for(const lang of ['en','fr']){
        const m=s.messages[lang];
        assert.equal(m.route,route);
        assert.ok(m.subject && m.subject.length<=150 && m.body && m.body.length<=3000);
        assert.doesNotMatch(m.body,/www[.]|https?:|[{}]/i);
        if(code==='CANAL_PLUS_RWANDA')assert.match(m.body+m.subject,/Canal\+ Rwanda/);
      }
    }
  }
  const access=templateSteps(catalog,'API_ACCESS',null,actionName);
  assert.match(access[0].messages.en.body,/receive confirmations automatically/);
  assert.match(access[2].messages.fr.body,/SANDBOX.*LIVE/);
  assert.match(access[1].messages.en.body,/wallet/);
  assert.match(access[1].messages.fr.body,/portefeuille/);
  const cards = templateSteps(catalog,'BUY_CARD',null,actionName);
  assert.deepEqual(cards.map(s=>s.day),[0,3,7,14,30,60,90,120,180]);
  assert.deepEqual(cards.filter(s=>s.channel==='ANNOUNCEMENT').map(s=>s.day),[7,120]);
  assert.match(cards[1].messages.fr.body,/Mobile Money/);
  assert.equal(goalLabel({goal:'BILL_PRODUCT',billCode:'CANAL_PLUS_RWANDA'},followLabels.t),'Canal+ Rwanda');
  assert.ok(templateSteps({...catalog,enabled:['EMAIL']},'API_ACCESS',null,actionName).every(s=>s.channel!=='EMAIL'));
  assert.deepEqual(templateSteps(catalog,'BUY_CARD',null,actionName,31).map(s=>s.day),[0,3,7,14,30]);
  for(const code of ['WITHDRAW_FROM_CARD','PERSONAL_SAVING_WITHDRAWAL','PAY_REQUEST','BUY_CRYPTO','SELL_CRYPTO','SEND_CRYPTO','SWAP_CRYPTO']) {
    assert.deepEqual(templateSteps(catalog,code).map(s=>s.channel),['ANNOUNCEMENT']);
  }
  assert.equal(templateSteps(catalog,'NEW_SERVICE',null,()=> 'Test')[0].messages.en.body,'');
});

test('added steps use the pair even after an explicit announcement step and allow an announcement alone', async () => {
  const view = await mountComponent(followPath('FollowUpEditor'), {
    exportName: 'FollowUpEditor', props: { catalog, busy: false }, modules: await followMocks()
  });
  const choices = () => view.nodes().filter(node => node.type === 'select' &&
      ['ANNOUNCEMENT', 'PUSH', 'ANNOUNCEMENT'].includes(node.props.value));
  assert.equal(choices().length, 9);
  assert.deepEqual(choices()[0].props.children.map(option => option.props.children), ['PUSH_PAIR','ANNOUNCEMENT']);
  choices().at(-1).props.onChange({target:{value:'ANNOUNCEMENT'}});
  await view.flush();
  await view.click('Add step');
  assert.deepEqual(choices().slice(-2).map(node => node.props.value), ['ANNOUNCEMENT','PUSH']);
  choices().at(-1).props.onChange({target:{value:'ANNOUNCEMENT'}});
  await view.flush();
  assert.equal(choices().at(-1).props.value, 'ANNOUNCEMENT');
  view.unmount();
});

test('switching a customized plan requires confirmation and saves the exact bill code', async () => {
  const saved = [];
  const view = await mountComponent(followPath('FollowUpEditor'), {
    exportName: 'FollowUpEditor',
    props: { catalog: {...catalog,billProducts:[{code:'CANAL_PLUS_RWANDA',name:'Canal+'}]}, busy:false, save:plan=>saved.push(plan) },
    modules: await followMocks()
  });
  const change = async (value, next) => {
    view.nodes().find(n=>n.type==='select'&&n.props.value===value).props.onChange({target:{value:next}});
    await view.flush();
  };
  await change('SIGNUP','FIXED');
  await view.click('Set all to manual');
  await change('API_ACCESS','BILL:CANAL_PLUS_RWANDA');
  await view.click('Keep my edits');
  assert.ok(view.nodes().some(n=>n.type==='select'&&n.props.value==='API_ACCESS'));
  await change('API_ACCESS','BILL:CANAL_PLUS_RWANDA');
  await view.click('Replace steps');
  await view.click('Set all to manual');
  view.nodes().find(n=>n.type==='input'&&n.props.maxLength===100).props.onChange({target:{value:'Canal+ Rwanda'}});
  await view.flush();
  view.nodes().find(n=>n.type==='form').props.onSubmit({preventDefault(){}});
  assert.equal(saved[0].billCode,'CANAL_PLUS_RWANDA');
  assert.equal(saved[0].goal,'BILL_PRODUCT');
  assert.ok(saved[0].steps.every(step=>!step.automatic));
});

test('paused edits keep the original audience and opened steps while allowing future delivery and end date changes', async () => {
  const { templateSteps } = await load('lib/growth-follow-ups.js');
  const steps = templateSteps(catalog, 'API_ACCESS').map((step,i)=>({...step, day:[0,14,35,60,81,102,120,141,162][i]}));
  const through = new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10);
  const draft = { name: 'Paid access', from: through, through, markets: ['CD'], taggedOnly: true, goal: 'API_ACCESS', months: 6, steps };
  const saved = [];
  const view = await mountComponent(followPath('FollowUpEditor'), {
    exportName: 'FollowUpEditor',
    props: { catalog, draft, paused: true, locked: 2, save: plan => saved.push(plan) },
    modules: await followMocks()
  });
  const controls = type => view.nodes().filter(n => n.type === type).map(n => n.props);
  assert.ok(controls('input').filter(p => p.type === 'date' || p.maxLength === 100).every(p => p.disabled));
  assert.ok(controls('country-select')[0].disabled);
  assert.ok(controls('select').slice(0, 2).every(p => p.disabled));
  assert.deepEqual(controls('fieldset').slice(1, 4).map(p => p.disabled), [true, true, false]);
  assert.doesNotMatch(view.text(), /Restore template/);
  const changeNumber = async (value, next) => {
    controls('input').find(p => p.type === 'number' && p.value === value).onChange({ target: { value: next } });
    await view.flush();
  };
  await view.click('Future steps to manual');
  await changeNumber(6, '7');
  await changeNumber(35, '20');
  assert.match(view.text(), /after today UTC/);
  assert.equal(view.button('Save future steps').disabled, true);
  await changeNumber(20, '36');
  assert.equal(view.button('Save future steps').disabled, false);
  controls('form')[0].onSubmit({preventDefault() {}});
  const [result] = saved;
  assert.deepEqual(result, {
    ...draft, months: 7,
    steps: steps.map((step, i) => i < 2 ? step : { ...step, day: i === 2 ? 36 : step.day, automatic: false })
  });
  assert.ok(steps.every(s => s.automatic));
});

test('preview reads edited messages in the selected language without substituting a template', async () => {
  const plan = { name: 'Demo', steps: [
    { day: 0, channel: 'EMAIL', messages: { en: { ...copy, body: 'Edited copy' }, fr: copy } },
    { day: 14, channel: 'PUSH', messages: { en: copy } }
  ] };
  const view = await mountComponent(followPath('FollowUpMessages'), {
    exportName: 'MessagePreview', props: { plan, starts: ['2027-01-01', '2027-01-15'] },
    modules: { ...await followMocks(), '@/lib/growth-follow-up-examples': {} }
  });
  await view.click('Preview messages');
  assert.match(view.text(), /Edited copy/);
  await view.click('fr');
  assert.match(view.text(), /Découvrez nos services/);
  assert.match(view.text(), /language is off/);
  assert.doesNotMatch(view.text(), /Edited copy/);
});

test('download uses only six bilingual December examples with paired push, independent of plan and deployment', async () => {
  const { compileComponent } = require('./helpers/component-harness.cjs');
  const compile = await compileComponent(path.join(__dirname, '../lib/growth-follow-up-examples.js'));
  const { exampleHtml } = compile({}, { './growth-follow-ups': await load('lib/growth-follow-ups.js') });
  const html = exampleHtml();
  const data = JSON.parse(html.match(/const data = (.*);/)[1]);
  assert.equal(data.length, 6);
  assert.deepEqual(data.map(x => x.names[0]), [
    'Business API · paid access', 'Business API · first live payment', 'Virtual cards · first purchase',
    'Resellers · confirmed enrollment', 'Bill payments · any bill', 'Canal+ Rwanda'
  ]);
  assert.doesNotMatch(html, /<script[^>]+src=|fetch\(|admin-api|customer-api|fd_campaign/);
  for (const offer of data) {
    assert.equal(offer.steps.length, 9);
    assert.equal(offer.steps.filter(s => s.channel === 'PUSH').length,7);
    assert.equal(offer.steps.filter(s => s.channel === 'ANNOUNCEMENT').length,2);
    assert.match(html, /Push \+ announcement/);
    for (const step of offer.steps) {
      for (const lang of ['en', 'fr']) {
        assert.ok(step.messages[lang].subject && step.messages[lang].body);
        assert.deepEqual(Object.keys(step.messages[lang]), ['subject', 'body']);
      }
    }
  }
});

test('push reach separates the recovered subset from opt-ins and explains the welcome message', async () => {
  for (const french of [true, false]) {
    const t = (en, fr) => french ? fr : en;
    const view = await mountComponent(followPath('Audience'), {
      exportName: 'Reach',
      props: {
        selected: ['PUSH', 'EMAIL'],
        result: { ready: true, data: [
          { channel: 'PUSH', matching: 100, consented: 2, reachable: 9, recoveredReachable: 7 },
          { channel: 'EMAIL', matching: 100, consented: 0, reachable: 0 }
        ] }
      },
      modules: {
        './shared': { useGrowth: () => ({ t, n: String, label: String }) },
        './EmailReach': { EmailReach: 'email-reach' },
        './Readiness': { ChannelStatus: 'channel-status' },
        '@/components/CatalogSelect': { CatalogSelect: 'catalog-select' },
        '@/lib/growth': await helpers,
        './growth.module.css': { __esModule: true, default: {} }
      }
    });
    assert.match(view.text(), french ? /7 comptes récupérés inclus/ : /7 recovered accounts included/);
    assert.match(view.text(), french ? /un seul message de bienvenue/ : /one generic welcome/);
    assert.match(view.text(), french ? /Joignables9/ : /Reachable9/);
    view.unmount();
  }
});

test('retired email cannot be selected on an old Growth catalog', async () => {
  const { buildPlan, channels, appReturnChannels, externalChannels } = await helpers;
  for (const list of [channels, appReturnChannels, externalChannels]) assert.ok(!list.includes('EMAIL'));
  assert.throws(() => buildPlan({ ...plan, messages: { EMAIL: copy } }, audience, ['EMAIL'], catalog, now));
});
