const { dashboardAuth } = require('./helpers/component-harness.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const reportAccessHelpers = import('data:text/javascript;base64,' + Buffer.from(require('node:fs').readFileSync(path.join(__dirname, '../lib/admin-report-access.js'), 'utf8')).toString('base64'));
const { mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');

test('All dashboard roles can open Growth and financial reports while unrelated tools stay restricted', async t => {
  const refreshSession = async () => {};
  for (const role of ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT', 'STAFF', 'CUSTOMER']) {
    const view = await mountComponent(path.join(root, 'app/(dashboard)/dashboard/layout.js'), {
      props: { children: null }, modules: {
      '@/components/SupportAlerts': { SupportAlertsProvider: 'support-provider', SupportBadge: 'support-badge', SupportBell: 'support-bell' },
      '@/lib/support.mjs': await import('../lib/support.mjs'),
        'next/link': { __esModule: true, default: 'a' },
        'next/navigation': { useRouter: () => ({}), usePathname: () => '/dashboard/reports/expenses' },
        '@/contexts/AuthContext': { PreservedAdminPresentation: 'div', useAuth: () => ({ isAuthenticated: true, initialized: true, loading: false, refreshSession, session: { tokens: { accessToken: { payload: { 'cognito:groups': [role] } } } }, adminProfile: { id: 42, role, enableRegulatorMode: false, reportAccess: { restricted: false, billProductIds: [], permissions: [], version: null } }, enableRegulatorMode: false, reportAccess: { restricted: false, billProductIds: [], permissions: [], version: null } }) },
        '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'fr', t: key => ({
          'layout.nav.paymentApiVerification': 'Vérification de l’API de paiement',
          'layout.menu.business': 'Entreprises et commerce'
        })[key] || key }) },
        '@/contexts/DashboardNavigationContext': { DashboardNavigationContext: { Provider: 'navigation-provider' } },
        '@/components/RegulatorPresentation': { RegulatorRouteBoundary: 'div' },
        '@/lib/regulator-presentation': { isRegulatorRestrictedRoute: () => false },
        '@/lib/admin-report-access': await reportAccessHelpers,
        '@/lib/business-api-sandbox': { canReadSandboxHistory: () => false },
        './navigation.module.css': { __esModule: true, default: {} }
      }
    }); t.after(() => view.unmount()); await view.flush();
    assert.equal(view.nodes().some(node => node.props.href === '/dashboard/growth'), role !== 'CUSTOMER', role);
    const search = view.nodes().find(node => node.props.type === 'search');
    assert.ok(search);
    const allowed = role !== 'CUSTOMER';
    const toggle = () => view.nodes().find(node => node.props['aria-controls'] === 'reports-submenu');
    assert.equal(Boolean(toggle()), allowed, role);
    const links = () => view.nodes().filter(node => node.type === 'a' && node.props.href?.startsWith('/dashboard/reports/'));
    if (search) {
      const filter = async value => { search.props.onChange({ target: { value } }); await view.flush(); };
      await filter('Growth');
      assert.equal(view.nodes().some(node => node.props.href === '/dashboard/growth'), role !== 'CUSTOMER');
      await filter('ENTREPRISES verification');
      assert.equal(view.nodes().some(node => node.props.href === '/dashboard/businesses/verification'), ['ADMIN', 'SUPER_ADMIN'].includes(role));
      await filter('expenses');
      assert.equal(links().length, allowed ? 1 : 0);
      await filter('no-such-tool');
      assert.match(view.text(), /layout.menu.noResults/);
      await view.click('layout.menu.reset');
    }
    if (!allowed) { assert.equal(links().length, 0); continue; }
    assert.equal(toggle().props['aria-expanded'], true);
    assert.deepEqual(links().map(node => node.props.href), ['/dashboard/reports/profitability', '/dashboard/reports/revenue', '/dashboard/reports/expenses', '/dashboard/reports/assets']);
    assert.equal(links().find(link => link.props.href === '/dashboard/reports/expenses').props['aria-current'], 'page');
    toggle().props.onClick(); await view.flush(); assert.equal(links().length, 0);
    toggle().props.onClick(); await view.flush(); assert.equal(links().length, 4);
    if (role === 'STAFF') {
      for (const [section, paths] of [
        ['payments', ['payout-refund-audits', 'provider-investigations']],
        ['banking', ['customer-holdings']],
        ['business', ['resellers']]
      ]) {
        view.nodes().find(node => node.props['aria-controls'] === section + '-submenu').props.onClick();
        await view.flush();
        for (const path of paths) assert.ok(view.nodes().some(node => node.props.href === '/dashboard/' + path));
      }
      assert.ok(!view.nodes().some(node => node.props.href === '/dashboard/payout-failover'));
      view.nodes().find(node => node.props['aria-controls'] === 'finance-submenu').props.onClick();
      await view.flush();
      assert.deepEqual(view.nodes().filter(node => node.type === 'a' && ['/dashboard/expenses', '/dashboard/assets', '/dashboard/liquidity'].includes(node.props.href)).length, 3);
      assert.ok(!view.nodes().some(node => node.props.href === '/dashboard/fees/fee-configs'));
      continue;
    }
    view.nodes().find(node => node.props['aria-controls'] === 'payments-submenu').props.onClick();
    await view.flush();
    assert.equal(toggle().props['aria-expanded'], false);
    assert.equal(links().length, 0);
    assert.ok(view.nodes().some(node => node.props.href === '/dashboard/payments'));
  }
});

test('dedicated report pages reuse the matching export flow, localize labels and deny other roles', async t => {
  for (const kind of ['revenue', 'expenses', 'assets']) for (const role of ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT', 'STAFF', 'CUSTOMER']) {
    const view = await mountComponent(path.join(root, 'components/ReportsPage.js'), { props: { kind }, modules: {
      'next/link': { __esModule: true, default: 'a' },
      '@/contexts/AuthContext': { useAuth: () => dashboardAuth({ id: 1, role }) },
      '@/contexts/LocaleContext': { useLocale: () => ({ locale: 'fr' }) },
      '@/components/RevenueReportExport': { __esModule: true, default: 'revenue-export' },
      '@/components/ExpenseReportExport': { __esModule: true, default: 'expense-export' },
      '@/components/AssetReportExport': { __esModule: true, default: 'asset-export' }
    } }); t.after(() => view.unmount());
    const exports = view.nodes().filter(node => ['revenue-export', 'expense-export', 'asset-export'].includes(node.type));
    if (role !== 'CUSTOMER') {
      assert.deepEqual(exports.map(node => node.type), [kind === 'revenue' ? 'revenue-export' : kind === 'assets' ? 'asset-export' : 'expense-export']);
      assert.match(view.text(), kind === 'revenue' ? /Rapports de revenus/ : kind === 'assets' ? /Rapports de valorisation des actifs/ : /Rapports de dépenses/);
      if (kind === 'assets') assert.ok(view.nodes().some(node => node.props.href === '/dashboard/assets'));
      if (kind === 'expenses') assert.ok(view.nodes().some(node => node.props.href === '/dashboard/expenses'));
    } else { assert.equal(exports.length, 0); assert.match(view.text(), /accès administrateur/); }
  }
});
