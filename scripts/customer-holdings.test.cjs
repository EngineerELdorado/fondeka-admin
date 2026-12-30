const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent, compileComponent, dashboardAuth } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const load = name => import(`data:text/javascript;base64,${Buffer.from(readFileSync(path.join(root, name), 'utf8')).toString('base64')}`);
const page = (content, number = 0, total = content.length) => ({ content, page: { number, size: 20, totalElements: total, totalPages: Math.ceil(total / 20) } });
const customer = { accountId: 7, accountReference: 'ACC-7', name: 'Alice Saver', email: 'alice@test.invalid', phone: '+243123456789', countryName: 'Congo', estimatedHoldingsUsd: '100.25', personalSavingCount: 1, activeGroupMembershipCount: 1, cryptoWalletCount: 1,
  savingsBalances: [{ currency: 'USD', amount: '100.25', pendingAmount: '0' }], cryptoBalances: [{ currency: 'BTC', amount: '0.000000000000000001', pendingAmount: null }] };
const saving = { id: 11, name: 'Main saving', reference: 'S-11', principalBalance: '100.25', pendingWithdrawalAmount: '0', currency: 'USD', status: 'ACTIVE' };
const crypto = { id: 41, productName: 'Bitcoin', currency: 'BTC', balance: '0.000000000000000001', networkName: 'BITCOIN' };
const group = { groupId: 21, memberId: 31, name: 'Current group', reference: 'G-21', type: 'LIKELEMBA', role: 'MEMBER', groupStatus: 'ACTIVE', contributionAmount: '10.00', currency: 'USD', frequency: 'MONTHLY' };
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : node && typeof node === 'object' && node.props ? textOf(node.props.children) : node == null || typeof node === 'boolean' ? '' : String(node);
async function fixture(t, { exportName = 'CustomerHoldingsWorkspace', props = {}, handlers = {}, role = 'SUPER_ADMIN', review = false, locale = 'en' } = {}) {
  const calls = [], defaults = {
    list: query => page([customer], query.page, 41), get: () => customer,
    savings: (_id, query) => page([saving], query.page, 41), groups: (_id, query) => page([group], query.page), crypto: (_id, query) => page([crypto], query.page),
    savingDetails: id => ({ ...saving, id, appliedInterestPercentage: '0.025', withdrawableAmount: '101.00' }),
    cryptoDetails: id => ({ ...crypto, id, balance: 0.000000000000000001 }),
    savingActivities: (_id, query) => page([{ id: 51, savingId: 11, activityType: 'DEPOSIT', status: 'COMPLETED', amount: '100.25' }], query.page, 41),
    cryptoActivities: (_id, query) => page([{ id: 61, cryptoWalletId: 41, delta: '0.000000000000000001', currency: 'BTC', activityType: 'DEPOSIT' }], query.page, 41),
    exportContacts: () => new Blob(['Name,Email,Phone\r\nAlice,alice@test.invalid,+243123456789'])
  };
  const methods = Object.fromEntries(Object.entries(defaults).map(([name, fallback]) => [name, async (...args) => { calls.push({ name, args }); return (handlers[name] || fallback)(...args); }]));
  const h = await load('lib/customer-holdings.js');
  const common = await compileComponent(path.join(root, 'lib/use-admin-resource.js'));
  const view = await mountComponent(path.join(root, 'components/holdings/CustomerHoldings.js'), { exportName, props, modules: hooks => ({
    '@/lib/api': { api: { customerHoldings: methods } }, '@/lib/use-admin-resource': common(hooks), './CustomerEmailCampaigns': { __esModule: true, default: 'email-campaign-dialog' }, '@/lib/customer-holdings': h,
    '@/contexts/AuthContext': { useAuth: () => ({ ...dashboardAuth({ id: 1, role }), enableRegulatorMode: review }) }, '@/contexts/LocaleContext': { useLocale: () => ({ locale }) },
    'next/link': { __esModule: true, default: 'a' }, '@/components/DataTable': { DataTable: 'data-table' }, '@/components/ContentModal': { ContentModal: 'modal' },
    './holdings.module.css': { __esModule: true, default: new Proxy({}, { get: (_v, key) => key }) }
  }) });
  t.after(() => view.unmount());await view.flush();
  const table = () => view.nodes().find(node => node.type === 'data-table')?.props;
  const paged = () => view.nodes().find(node => node.type?.name === 'PagedTable')?.props;
  return { view, calls, table, paged };
}

test('amounts preserve the smallest crypto units and pagination rejects malformed responses', async () => {
  const h = await load('lib/customer-holdings.js');
  assert.equal(h.holdingAmount('0.000000000000000001', 'BTC'), '0.000000000000000001 BTC');
  assert.equal(h.holdingAmount('123456789012345.120000', 'USDT'), '123456789012345.12 USDT');
  assert.equal(h.holdingAmount('0.000000', 'USD'), '0 USD');assert.equal(h.positiveAmount('0.000000000000000001'), true);
  assert.equal(h.positiveAmount('0'), false);assert.equal(h.positiveAmount(null), false);
  assert.throws(() => h.holdingsPage({ content: [] }));assert.equal(h.holdingsPage(page([customer])).page.totalElements, 1);
});

test('the directory prioritizes contacts, uses server filters and pagination and only reads current positions', async t => {
  const f = await fixture(t);
  assert.deepEqual(f.calls[0].args[0], { kind: 'ALL', search: '', sort: 'HOLDINGS_DESC', page: 0, size: 20 });
  const table = f.paged();assert.equal(table.resource.data.page.totalElements, 41);
  assert.equal(table.columns[0].key, 'selected');
  assert.match(textOf(table.columns.find(row => row.key === 'name').render(customer)), /Alice Saver.*ACC-7.*Congo/);
  const contacts = table.columns.find(row => row.key === 'contacts').render(customer).props.children;
  assert.equal(contacts[0].props.href, 'mailto:alice@test.invalid');
  assert.equal(contacts[1].props.href, 'tel:+243123456789');
  await f.view.click('Show filters');
  const search = f.view.nodes().find(row => row.props['aria-label'] === 'Search customers');search.props.onChange({ target: { value: '  alice@test.invalid ' } });
  const kind = f.view.nodes().find(row => row.props['aria-label'] === 'Holdings');kind.props.onChange({ target: { value: 'CRYPTO' } });await f.view.flush();
  assert.equal(f.calls.length, 1);
  f.view.nodes().find(row => row.type === 'form').props.onSubmit({ preventDefault() {} });await f.view.flush();
  assert.deepEqual(f.calls.at(-1).args[0], { kind: 'CRYPTO', search: 'alice@test.invalid', sort: 'HOLDINGS_DESC', page: 0, size: 20 });
  f.paged().onPageChange(1);await f.view.flush();assert.equal(f.calls.at(-1).args[0].page, 1);
  assert.ok(f.calls.every(row => row.name === 'list'));
});

test('holdings ordering is server-side, resets pagination, displays valuation gaps and preserves email selections', async t => {
  const f = await fixture(t);
  assert.equal(f.calls[0].args[0].sort, 'HOLDINGS_DESC');
  const value = f.paged().columns.find(row => row.key === 'estimatedHoldingsUsd');
  assert.equal(textOf(value.render(customer)), '100.25 USD');
  assert.equal(textOf(value.render({ ...customer, estimatedHoldingsUsd: null })), 'Value unavailable');
  assert.equal(textOf(value.render({ ...customer, estimatedHoldingsUsd: null, personalSavingCount: 0, cryptoWalletCount: 0 })), 'Group funds separate');
  f.paged().columns.find(row => row.key === 'selected').render(customer).props.onChange({ target: { checked: true } });await f.view.flush();
  f.paged().onPageChange(1);await f.view.flush();assert.equal(f.calls.at(-1).args[0].page, 1);
  f.view.nodes().find(row => row.props['aria-label'] === 'Order by').props.onChange({ target: { value: 'HOLDINGS_ASC' } });await f.view.flush();
  assert.deepEqual(f.calls.at(-1).args[0], { kind: 'ALL', search: '', sort: 'HOLDINGS_ASC', page: 0, size: 20 });
  await f.view.click('Email selected (1)');
  const dialog = f.view.nodes().find(row => row.type === 'email-campaign-dialog');
  assert.deepEqual(dialog.props.audience, { kind: 'ALL', search: '', accountIds: [7] });
});

test('contacts export uses the applied filters for all matching customers, independently of the visible page', async t => {
  const before = { document: global.document, create: URL.createObjectURL, revoke: URL.revokeObjectURL }, downloads = [];
  global.document = { createElement: () => ({ click() { downloads.push(this.download); }, remove() {} }), body: { appendChild() {} } };
  URL.createObjectURL = () => 'blob:test';URL.revokeObjectURL = () => {};
  t.after(() => { global.document = before.document;URL.createObjectURL = before.create;URL.revokeObjectURL = before.revoke; });
  const f = await fixture(t);f.paged().onPageChange(1);await f.view.flush();
  await f.view.click('Export contacts (CSV)');
  assert.deepEqual(f.calls.find(row => row.name === 'exportContacts').args, [{ kind: 'ALL', search: '', sort: 'HOLDINGS_DESC' }]);
  assert.deepEqual(downloads, ['customer-holdings-contacts.csv']);
});

test('filters start collapsed, retain an unapplied draft when hidden and do not fetch until applied', async t => {
  const f = await fixture(t);
  assert.equal(f.view.button('Show filters')['aria-expanded'], false);
  assert.equal(f.view.nodes().some(node => node.type === 'form'), false);
  await f.view.click('Show filters');
  f.view.nodes().find(node => node.props['aria-label'] === 'Search customers').props.onChange({ target: { value: '  Alice  ' } });await f.view.flush();
  await f.view.click('Hide filters');await f.view.click('Show filters');
  assert.equal(f.view.nodes().find(node => node.props['aria-label'] === 'Search customers').props.value, '  Alice  ');
  assert.equal(f.calls.length, 1);
  f.view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });await f.view.flush();
  assert.equal(f.calls.at(-1).args[0].search, 'Alice');
  const toggle = f.view.nodes().find(node => node.props['aria-controls'] === 'customer-holdings-filters');toggle.props.onClick();await f.view.flush();
  assert.match(f.view.text(), /Alice/);assert.equal(f.view.nodes().some(node => node.type === 'form'), false);
});

test('clearing filters restores the full directory at page zero, clears recipients and preserves ordering', async t => {
  const f = await fixture(t);await f.view.click('Show filters');
  f.view.nodes().find(node => node.props['aria-label'] === 'Holdings').props.onChange({ target: { value: 'CRYPTO' } });await f.view.flush();
  f.view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });await f.view.flush();
  f.paged().columns.find(node => node.key === 'selected').render(customer).props.onChange({ target: { checked: true } });await f.view.flush();
  f.paged().onPageChange(1);await f.view.flush();
  await f.view.click('Clear filters');
  assert.deepEqual(f.calls.at(-1).args[0], { kind: 'ALL', search: '', sort: 'HOLDINGS_DESC', page: 0, size: 20 });
  assert.equal(f.paged().columns.find(node => node.key === 'selected').render(customer).props.checked, false);
  assert.equal(f.view.nodes().find(node => node.props['aria-label'] === 'Holdings').props.value, 'ALL');
  await f.view.click('Email customers');
  assert.deepEqual(f.view.nodes().find(node => node.type === 'email-campaign-dialog').props.audience, { kind: 'ALL', search: '', accountIds: [] });
});

test('campaign actions keep the applied audience and clearing selection returns to all filtered customers', async t => {
  const f = await fixture(t);await f.view.click('Show filters');
  f.view.nodes().find(node => node.props['aria-label'] === 'Holdings').props.onChange({ target: { value: 'PERSONAL_SAVINGS' } });await f.view.flush();
  f.view.nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });await f.view.flush();
  f.paged().columns.find(node => node.key === 'selected').render(customer).props.onChange({ target: { checked: true } });await f.view.flush();
  assert.deepEqual(f.paged().rowStyle(customer), { background: 'var(--accent-soft)' });
  f.view.nodes().find(node => node.props['aria-label'] === 'Holdings').props.onChange({ target: { value: 'CRYPTO' } });await f.view.flush();
  await f.view.click('Email selected (1)');
  let dialog = f.view.nodes().find(node => node.type === 'email-campaign-dialog');
  assert.deepEqual(dialog.props.audience, { kind: 'PERSONAL_SAVINGS', search: '', accountIds: [7] });
  dialog.props.onClose();await f.view.flush();await f.view.click('Clear selected customers');await f.view.click('Email customers');
  assert.deepEqual(f.view.nodes().find(node => node.type === 'email-campaign-dialog').props.audience, { kind: 'PERSONAL_SAVINGS', search: '', accountIds: [] });
  assert.ok(f.calls.every(call => call.name === 'list'));
});

test('a failed directory disables export and recipient composition while campaign history stays accessible', async t => {
  const f = await fixture(t, { handlers: { list: () => { throw new Error('Directory unavailable'); } } });
  assert.equal(f.view.button('Export contacts (CSV)').disabled, true);assert.equal(f.view.button('Email customers').disabled, true);
  assert.match(f.paged().resource.error, /Directory unavailable/);
  await f.view.click('Campaign history');assert.equal(f.view.nodes().find(node => node.type === 'email-campaign-dialog').props.audience, null);
});

test('customer details expose contact/profile links and switch scoped sections without loading unrelated accounts', async t => {
  const f = await fixture(t, { exportName: 'CustomerHoldingsDetail', props: { accountId: 7, onClose() {} } });
  assert.equal(f.calls[0].name, 'get');assert.equal(f.calls[0].args[0], 7);
  assert.ok(f.view.nodes().some(row => row.type === 'a' && row.props.href === '/dashboard/accounts/accounts/7'));
  await f.view.click('Group memberships');
  assert.equal(f.view.nodes().find(row => row.type?.name === 'HoldingPositions').props.section, 'groups');
  assert.ok(f.calls.every(row => row.name === 'get'));
});

test('all position sections are paginated by the selected account and groups link to complete group records', async t => {
  for (const section of ['savings', 'groups', 'crypto']) {
    const records = [], f = await fixture(t, { exportName: 'HoldingPositions', props: { accountId: 7, section, onRecord: row => records.push(row) } });
    assert.equal(f.calls[0].name, section);assert.equal(f.calls[0].args[0], 7);assert.deepEqual(f.calls[0].args[1], { page: 0, size: 20 });
    const column = f.paged().columns.find(row => row.key === 'actions');
    if (section === 'groups') assert.equal(column.render(group).props.href, '/dashboard/savings/groups/21');
    else { column.render(section === 'savings' ? saving : crypto).props.onClick();assert.equal(records[0].kind, section); }
    f.paged().onPageChange(1);await f.view.flush();assert.equal(f.calls.at(-1).args[1].page, 1);
  }
});

test('saving and crypto detail histories have independent pagination and preserve the exact current balance', async t => {
  for (const [kind, position, method] of [['savings', saving, 'savingActivities'], ['crypto', crypto, 'cryptoActivities']]) {
    const f = await fixture(t, { exportName: 'HoldingRecord', props: { record: { kind, position }, onBack() {} } });
    assert.equal(f.calls.find(row => row.name === method).args[0], position.id);
    const facts = f.view.nodes().find(row => row.type?.name === 'Facts').props.value;
    assert.equal(kind === 'crypto' ? facts.balance : facts.principalBalance, kind === 'crypto' ? crypto.balance : saving.principalBalance);
    f.paged().onPageChange(1);await f.view.flush();assert.equal(f.calls.at(-1).args[1].page, 1);
    assert.equal(f.calls.filter(row => row.name.endsWith('Details')).length, 1);
  }
});

test('a mismatched customer response is rejected and retries stay available', async t => {
  const f = await fixture(t, { exportName: 'CustomerHoldingsDetail', props: { accountId: 7, onClose() {} }, handlers: { get: () => ({ ...customer, accountId: 8 }) } });
  const state = f.view.nodes().find(row => row.type?.name === 'ReadState').props.resource;
  assert.match(state.error, /could not be confirmed/);assert.ok(!f.view.nodes().some(row => row.type?.name === 'HoldingPositions'));
});

test('obsolete filtered contact reads are cancelled and never replace the latest customer list', async t => {
  let release;
  const f = await fixture(t, { handlers: { list: query => query.search ? page([{ ...customer, accountId: 8, name: 'Chloe Crypto' }]) : new Promise(resolve => { release = resolve; }) } });
  await f.view.click('Show filters');
  f.view.nodes().find(row => row.props['aria-label'] === 'Search customers').props.onChange({ target: { value: 'Chloe' } });await f.view.flush();
  f.view.nodes().find(row => row.type === 'form').props.onSubmit({ preventDefault() {} });await f.view.flush();
  assert.equal(f.paged().resource.data.content[0].name, 'Chloe Crypto');assert.equal(f.calls[0].args[1].signal.aborted, true);
  release(page([customer]));await f.view.flush();assert.equal(f.paged().resource.data.content[0].name, 'Chloe Crypto');
});

test('customer holdings navigation is reachable from savings, crypto and the admin sidebar and stays restricted in Review mode', async () => {
  for (const name of ['app/(dashboard)/dashboard/layout.js', 'app/(dashboard)/dashboard/savings/page.js', 'app/(dashboard)/dashboard/crypto/page.js', 'components/SavingsAdmin.js']) assert.match(readFileSync(path.join(root, name), 'utf8'), /\/dashboard\/customer-holdings/);
  const presentation = await load('lib/regulator-presentation.js');assert.equal(presentation.isRegulatorRestrictedRoute('/dashboard/customer-holdings'), true);
});

test('all staff can open holdings and inspect positions, only Super Admins can choose recipients or export contacts', async t => {
  for (const role of ['STAFF', 'ASSISTANT', 'ADMIN', 'SUPER_ADMIN']) {
    const page = await fixture(t, { role, exportName: 'default' });
    assert.ok(page.view.nodes().some(n => n.type?.name === 'CustomerHoldingsWorkspace'));
    const f = await fixture(t, { role });
    assert.equal(f.paged().resource.data.content[0].accountId, 7);
    assert.equal(f.paged().columns.some(row => row.key === 'selected'), role === 'SUPER_ADMIN');
    assert.equal(f.view.text().includes('Export contacts'), role === 'SUPER_ADMIN');
    assert.equal(f.view.text().includes('Email customers'), role === 'SUPER_ADMIN');
    f.paged().columns.find(row => row.key === 'actions').render(customer).props.onClick();
    await f.view.flush();
    const details = f.view.nodes().find(n => n.type?.name === 'CustomerHoldingsDetail');
    assert.equal(typeof details.props.onEmail === 'function', role === 'SUPER_ADMIN');
  }
});

test('restricted roles and Review mode never fetch the financial contact directory; French labels are present', async t => {
  for (const options of [{ role: 'CUSTOMER' }, { role: 'ADMIN', review: true }]) {
    const f = await fixture(t, { exportName: 'default', ...options });assert.deepEqual(f.calls, []);assert.doesNotMatch(f.view.text(), /alice@test/);
  }
  const f = await fixture(t, { locale: 'fr' });assert.match(f.view.text(), /Clients avec épargne ou cryptos/);assert.match(f.view.text(), /Exporter les contacts \(CSV\)/);
});

test('all holdings and activity APIs are authenticated no-store GETs with bounded, scoped queries', async t => {
  const previous = global.fetch, calls = [];t.after(() => { global.fetch = previous; });
  global.fetch = async (url, init) => { calls.push({ url, init });return url.includes('contacts.csv') ? new Response('Name,Email,Phone', { headers: { 'content-type': 'text/csv' } }) : Response.json({}); };
  const { api } = await load('lib/api.js');api.setAuthToken('test-token');const h = api.customerHoldings;
  await h.list({ kind: 'CRYPTO', search: '+243 test', sort: 'HOLDINGS_DESC', page: 0, size: 20 });await h.get(7);await h.savings(7, { page: 0, size: 20 });await h.groups(7, { page: 0, size: 20 });await h.crypto(7, { page: 0, size: 20 });
  await h.savingDetails(11);await h.savingActivities(11, { page: 1, size: 20 });await h.cryptoDetails(41);await h.cryptoActivities(41, { page: 1, size: 20 });assert.ok(await h.exportContacts({ kind: 'CRYPTO', search: '+243 test' }) instanceof Blob);
  assert.equal(new URL(calls[0].url, 'https://local.test').searchParams.get('search'), '+243 test');
  assert.equal(new URL(calls[0].url, 'https://local.test').searchParams.get('sort'), 'HOLDINGS_DESC');
  assert.ok(calls.some(row => row.url.includes('/savings/11/activities')));assert.ok(calls.some(row => row.url.includes('/crypto-wallets/41/activities')));
  for (const row of calls) { assert.ok(!row.init.method || row.init.method === 'GET');assert.equal(row.init.cache, 'no-store');assert.equal(row.init.headers.Authorization, 'Bearer test-token'); }
});
