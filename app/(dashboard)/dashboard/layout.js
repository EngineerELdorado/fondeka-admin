'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { PreservedAdminPresentation, useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { RegulatorRouteBoundary } from '@/components/RegulatorPresentation';
import { isRegulatorRestrictedRoute } from '@/lib/regulator-presentation';
import { canReadSandboxHistory } from '@/lib/business-api-sandbox';
import { reportAccessReady, reportLanding, reportRouteAllowed, reportNavigation } from '@/lib/admin-report-access';
import { DashboardNavigationContext } from '@/contexts/DashboardNavigationContext';
import { supportId, supportPermissions } from '@/lib/support.mjs';
import { SupportAlertsProvider, SupportBell, SupportBadge } from '@/components/SupportAlerts';
import navStyles from './navigation.module.css';

const navItems = [
  { href: '/dashboard', labelKey: 'layout.nav.overview' },
  { href: '/dashboard/growth', labelKey: 'layout.nav.growth', label: 'Growth Analysis', readRoles: ['SUPER_ADMIN'], superAdminOnly: true },
  { href: '/dashboard/reports', labelKey: 'layout.nav.reports', label: 'Reports', adminOnly: true, children: [
    { href: '/dashboard/reports/profitability', labelKey: 'layout.nav.companyHealthReports', label: 'Company health report' },
    { href: '/dashboard/reports/revenue', labelKey: 'layout.nav.revenueReports', label: 'Revenue reports' },
    { href: '/dashboard/reports/expenses', labelKey: 'layout.nav.expenseReports', label: 'Expense reports' },
    { href: '/dashboard/reports/assets', labelKey: 'layout.nav.assetReports', label: 'Asset valuation reports' }
  ] },
  { href: '/dashboard/expenses', labelKey: 'layout.nav.expenses', label: 'Expense budgets', adminOnly: true },
  { href: '/dashboard/liquidity', labelKey: 'layout.nav.liquidity', label: 'Liquidity', adminOnly: true },
  { href: '/dashboard/assets', labelKey: 'layout.nav.assets', label: 'Asset register', adminOnly: true },
  { href: '/dashboard/accounts/accounts', labelKey: 'layout.nav.accounts' },
  { href: '/dashboard/customer-holdings', labelKey: 'layout.nav.customerHoldings', label: 'Savings & crypto customers', readRoles: ['ADMIN', 'SUPER_ADMIN'] },
  { href: '/dashboard/accounts/custom-fees', labelKey: 'layout.nav.accountsCustomFees', label: 'Accounts with Custom Fees' },
  { href: '/dashboard/fiat-wallets', labelKey: 'layout.nav.fiatWallets', label: 'Fiat Wallets' },
  { href: '/dashboard/wallet-currency-audit', labelKey: 'layout.nav.walletCurrencyAudit', label: 'Wallet Currency Audit' },
  { href: '/dashboard/wallet-migrations/legacy-usd', labelKey: 'layout.nav.legacyUsdWalletMigration' },
  { href: '/dashboard/blacklist', labelKey: 'layout.nav.blacklist' },
  { href: '/dashboard/risk/checkout-ip-blocks', labelKey: 'layout.nav.checkoutIpBlocks', label: 'Checkout IP blocks', adminOnly: true },
  { href: '/dashboard/payments', labelKey: 'layout.nav.paymentMethods' },
  { href: '/dashboard/payments/provider-coverage', labelKey: 'layout.nav.paymentProviderCoverage', label: 'Provider Coverage Map' },
  { href: '/dashboard/payout-failover', labelKey: 'layout.nav.payoutFailover', label: 'Payout failover', adminOnly: true },
  { href: '/dashboard/payout-refund-audits', labelKey: 'layout.nav.payoutRefundAudits', label: 'Payout refund audit', adminOnly: true },
  { href: '/dashboard/provider-investigations', labelKey: 'layout.nav.providerInvestigations', label: 'Provider investigations', adminOnly: true },
  // Products cluster
  { href: '/dashboard/loans', labelKey: 'layout.nav.loansProducts' },
  { href: '/dashboard/savings', labelKey: 'layout.nav.savingsProducts' },
  { href: '/dashboard/loans/direct-credit', labelKey: 'layout.nav.directLoanCredit' },
  { href: '/dashboard/loans/loan-policy-config', labelKey: 'layout.nav.loanPolicyConfig' },
  { href: '/dashboard/loans/service-restrictions', labelKey: 'layout.nav.loanServiceRestrictions', label: 'Loan Service Restrictions' },
  { href: '/dashboard/loans/untrusted-borrowers', labelKey: 'layout.nav.untrustedBorrowers' },
  { href: '/dashboard/bills', labelKey: 'layout.nav.billsProducts' },
  { href: '/dashboard/bills/umeme-infrastructure', labelKey: 'layout.nav.umemeInfrastructure', label: 'Umeme infrastructure' },
  { href: '/dashboard/bills/osmose', labelKey: 'layout.nav.osmose', label: 'OSMOSE · Canal+', readRoles: ['ADMIN', 'SUPER_ADMIN'] },
  { href: '/dashboard/bills/manual-tv', labelKey: 'layout.nav.manualTv', label: 'Manual TV fulfillment' },
  { href: '/dashboard/bills/cegaweb-profiles', labelKey: 'layout.nav.cegawebProfiles' },
  { href: '/dashboard/cards', labelKey: 'layout.nav.cardsProducts' },
  { href: '/dashboard/cards/card-policy-config', labelKey: 'layout.nav.cardPolicyConfig' },
  { href: '/dashboard/crypto', labelKey: 'layout.nav.cryptosProducts' },
  { href: '/dashboard/currency-products', labelKey: 'layout.nav.currencyProducts' },
  { href: '/dashboard/esim', labelKey: 'layout.nav.esimsProviders' },
  { href: '/dashboard/esim-products', labelKey: 'layout.nav.esimProducts' },
  { href: '/dashboard/businesses', labelKey: 'layout.nav.businesses', label: 'Businesses' },
  { href: '/dashboard/business-api/sandbox-transactions', labelKey: 'layout.nav.businessApiSandbox', label: 'Business API sandbox history', sandboxReadOnly: true },
  { href: '/dashboard/businesses/customers', labelKey: 'layout.nav.businessToolsCustomers', label: 'Business Tools Customers' },
  { href: '/dashboard/businesses/verification', labelKey: 'layout.nav.paymentApiVerification', label: 'Payment API verification', readRoles: ['ADMIN', 'SUPER_ADMIN'] },
  { href: '/dashboard/businesses/plans', labelKey: 'layout.nav.businessToolsPlans', label: 'Business Tools Plans' },
  { href: '/dashboard/businesses/migration', labelKey: 'layout.nav.businessToolsMigration', label: 'Business Tools Migration' },
  { href: '/dashboard/commerce/stores', labelKey: 'layout.nav.commerceStores', label: 'Commerce Stores' },
  { href: '/dashboard/commerce/products', labelKey: 'layout.nav.commerceProducts', label: 'Commerce Products' },
  { href: '/dashboard/commerce/marketplace-ranking-policy', labelKey: 'layout.nav.commerceMarketplaceRankingPolicy', label: 'Commerce Marketplace Ranking' },
  { href: '/dashboard/commerce/settlement-policy', labelKey: 'layout.nav.commerceSettlementPolicy', label: 'Commerce Settlement Policy' },
  { href: '/dashboard/payment-requests', labelKey: 'layout.nav.paymentRequests' },
  { href: '/dashboard/recharge-catalog', labelKey: 'layout.nav.rechargeCatalog' },
  { href: '/dashboard/recharge-failover', labelKey: 'layout.nav.rechargeFailover', label: 'Recharge failover', adminOnly: true },
  { href: '/dashboard/bills/utility-catalog', labelKey: 'layout.nav.utilityBillCatalog' },
  { href: '/dashboard/airtime-operator-feature-flag-overrides', labelKey: 'layout.nav.airtimeOperatorOverrides' },
  { href: '/dashboard/recharge-operator-availability-policies', labelKey: 'layout.nav.rechargeOperatorAvailability' },
  { href: '/dashboard/recharge-operator-provider-routes', labelKey: 'layout.nav.rechargeOperatorProviderRoutes' },
  { href: '/dashboard/recharge-provider-routing', labelKey: 'layout.nav.rechargeProviderRouting' },
  { href: '/dashboard/recharge-catalog-sync', labelKey: 'layout.nav.rechargeCatalogSync' },
  { href: '/dashboard/bills/utility-catalog-sync', labelKey: 'layout.nav.utilityBillCatalogSync' },
  // Other menus
  { href: '/dashboard/trusted-devices', labelKey: 'layout.nav.trustedDevices' },
  { href: '/dashboard/transactions', labelKey: 'layout.nav.transactions' },
  { href: '/dashboard/bank-account-orders', labelKey: 'layout.nav.bankAccountOrders' },
  { href: '/dashboard/bank-deposit-proofs', labelKey: 'layout.nav.bankDepositProofs' },
  { href: '/dashboard/provider-fx-policies', labelKey: 'layout.nav.providerFxPolicies' },
  { href: '/dashboard/estimated-processing-times', labelKey: 'layout.nav.estimatedProcessingTimes' },
  { href: '/dashboard/webhook-events', labelKey: 'layout.nav.webhookEvents' },
  { href: '/dashboard/outbox', labelKey: 'layout.nav.outbox' },
  { href: '/dashboard/liquibase/changelogs', labelKey: 'layout.nav.liquibaseChangelogs' },
  { href: '/dashboard/kycs', labelKey: 'layout.nav.kycs' },
  { href: '/dashboard/kyc-document-types', labelKey: 'layout.nav.kycDocumentTypes' },
  { href: '/dashboard/enhanced-kyc-verifications', labelKey: 'layout.nav.enhancedKycVerifications' },
  { href: '/dashboard/enhanced-kyc-requirements', labelKey: 'layout.nav.enhancedKycRequirements' },
  { href: '/dashboard/kyc-caps', labelKey: 'layout.nav.kycCaps' },
  { href: '/dashboard/kyc-default-levels', labelKey: 'layout.nav.kycDefaults' },
  { href: '/dashboard/feature-flags', labelKey: 'layout.nav.featureFlags' },
  { href: '/dashboard/support', labelKey: 'layout.nav.supportInbox', label: 'Customer service inbox', readRoles: ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT', 'STAFF'], openInNewTab: true },
  { href: '/dashboard/customer-service-visibility-policy', labelKey: 'layout.nav.customerServiceVisibility', label: 'Customer service visibility', readRoles: ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT'] },
  { href: '/dashboard/wallet-policy-config', labelKey: 'layout.nav.walletPolicyConfig' },
  { href: '/dashboard/guide-videos', labelKey: 'layout.nav.guideVideos' },
  { href: '/dashboard/registration-policy-config', labelKey: 'layout.nav.registrationPolicyConfig' },
  { href: '/dashboard/account-phone-verification-policy', labelKey: 'layout.nav.phoneVerificationPolicy' },
  { href: '/dashboard/app-version', labelKey: 'layout.nav.appVersion' },
  { href: '/dashboard/mobile-maintenance', labelKey: 'layout.nav.mobileMaintenance', label: 'Mobile maintenance' },
  { href: '/dashboard/announcements', labelKey: 'layout.nav.announcements' },
  { href: '/dashboard/notification-providers', labelKey: 'layout.nav.notificationProviders' },
  { href: '/dashboard/notification-default-channels', labelKey: 'layout.nav.notificationDefaults' },
  { href: '/dashboard/notification-delivery-policy', labelKey: 'layout.nav.notificationDeliveryPolicy' },
  { href: '/dashboard/whatsapp-template-catalog', labelKey: 'layout.nav.whatsappTemplateCatalog' },
  { href: '/dashboard/whatsapp-message-deliveries', labelKey: 'layout.nav.whatsappMessageDeliveries' },
  { href: '/dashboard/notification-announcement-event-policy', labelKey: 'layout.nav.announcementEventPolicy' },
  { href: '/dashboard/notification-push-campaigns', labelKey: 'layout.nav.pushCampaigns' },
  { href: '/dashboard/notification-anonymous-installs', labelKey: 'layout.nav.anonymousInstalls' },
  { href: '/dashboard/notification-push-campaign-history', labelKey: 'layout.nav.pushCampaignHistory' },
  { href: '/dashboard/referral-campaigns', labelKey: 'layout.nav.referralCampaigns' },
  { href: '/dashboard/resellers', labelKey: 'layout.nav.resellers', label: 'Reseller program', adminOnly: true },
  { href: '/dashboard/provider-tokens', labelKey: 'layout.nav.providerTokens' },
  { href: '/dashboard/providers/maplerad/bank-codes', labelKey: 'layout.nav.mapleradBankCodes' },
  { href: '/dashboard/providers/maplerad/sandbox', labelKey: 'layout.nav.mapleradSandbox' },
  { href: '/dashboard/currency-circuit-breaker', labelKey: 'layout.nav.currencyCircuitBreaker' },
  { href: '/dashboard/cron-jobs', labelKey: 'layout.nav.cronJobs' },
  { href: '/dashboard/deployments', labelKey: 'layout.nav.deployments', label: 'Deployments', readRoles: ['SUPER_ADMIN'], superAdminOnly: true },
  { href: '/dashboard/redis-caches', labelKey: 'layout.nav.redisCaches' },
  { href: '/dashboard/admins', labelKey: 'layout.nav.admins' },
  { href: '/dashboard/fees/fee-configs', labelKey: 'layout.nav.feeConfigs' },
  { href: '/dashboard/fees/service-fee-configs', labelKey: 'layout.nav.businessFees', label: 'Business fees' },
  { href: '/dashboard/geo', labelKey: 'layout.nav.geo' }
];

export default function DashboardLayout({ children }) {
  const { isAuthenticated, loading, initialized, logout, refreshSession, session, adminProfile, enableRegulatorMode, adminProfileLoading, adminProfileError, refreshAdminProfile } = useAuth();
  const { locale, setLocale, t } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const supportWorkspace = pathname === '/dashboard/support';
  const [reportsOpen, setReportsOpen] = useState(() => pathname.startsWith('/dashboard/reports'));
  const [theme, setTheme] = useState('light');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showQaStubFailureModes, setShowQaStubFailureModes] = useState(false);
  const accessTokenPayload = session?.tokens?.accessToken?.payload || null;
  const idTokenPayload = session?.tokens?.idToken?.payload || null;
  const adminGroups = useMemo(() => {
    const rawGroups = [accessTokenPayload?.['cognito:groups'], accessTokenPayload?.groups, idTokenPayload?.['cognito:groups'], idTokenPayload?.groups];
    return rawGroups.flatMap((value) => Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []).map((group) => String(group).trim().toUpperCase());
  }, [accessTokenPayload, idTokenPayload]);
  const canSeeAdminsMenu = useMemo(
    () => adminGroups.includes('ADMIN') || adminGroups.includes('SUPER_ADMIN'),
    [adminGroups]
  );
  const superAdminAuthority = useMemo(() => {
    const raw = accessTokenPayload?.['cognito:groups'] ?? accessTokenPayload?.groups;
    return (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []).some(role => String(role).trim().toUpperCase() === 'SUPER_ADMIN');
  }, [accessTokenPayload]);
  const scopedAccess = adminProfile?.reportAccess;
  const restrictedReports = scopedAccess?.restricted === true;
  const reportProfileReady = reportAccessReady(adminProfile);
  useEffect(() => {
    if (reportProfileReady && restrictedReports && !reportRouteAllowed(pathname, scopedAccess)) router.replace(reportLanding(scopedAccess));
  }, [reportProfileReady, restrictedReports, scopedAccess, pathname, router]);
  const support = supportPermissions(session, adminProfile);
  const staffLanding = support.staff && support.canRead && pathname === '/dashboard';
  useEffect(() => {
    if (staffLanding && !adminProfileLoading && !adminProfileError) router.replace('/dashboard/support');
  }, [staffLanding, adminProfileLoading, adminProfileError, router]);

  const renderedNavItems = useMemo(() => {
    if (restrictedReports) return reportProfileReady ? reportNavigation(scopedAccess, locale) : [];
    if (support.staff) return navItems.filter(item => item.href === '/dashboard/businesses/customers' || (support.canRead && item.href === '/dashboard/support'));
    const baseItems = navItems.filter((item) => (item.href !== '/dashboard/support' || support.canRead) && (!item.readRoles || adminGroups.some((role) => item.readRoles.includes(role))) && (!item.superAdminOnly || superAdminAuthority && Number.isSafeInteger(adminProfile?.id) && adminProfile.id > 0 && adminProfile.role === 'SUPER_ADMIN' && adminProfile.reportAccess?.restricted === false) && (!item.sandboxReadOnly || canReadSandboxHistory(session)) && ((item.href !== '/dashboard/admins' && !item.adminOnly) || canSeeAdminsMenu) && (enableRegulatorMode === false || !isRegulatorRestrictedRoute(item.href)));
    if (!showQaStubFailureModes) return baseItems;
    return [...baseItems, { href: '/dashboard/admin/stub-failure-modes', labelKey: 'layout.nav.stubFailureModes' }];
  }, [support.canRead, support.staff, adminGroups, superAdminAuthority, canSeeAdminsMenu, showQaStubFailureModes, enableRegulatorMode, session, adminProfile, restrictedReports, reportProfileReady, scopedAccess, locale]);
  const userLabel = useMemo(() => {
    const payload = idTokenPayload || accessTokenPayload;
    return (
      payload?.name ||
      payload?.preferred_username ||
      payload?.email ||
      payload?.['cognito:username'] ||
      payload?.username ||
      'Admin'
    );
  }, [idTokenPayload, accessTokenPayload]);

  useEffect(() => {
    const stored = typeof window !== 'undefined' ? localStorage.getItem('fondeka-theme') : null;
    const initial = stored || 'light';
    setTheme(initial);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setShowQaStubFailureModes(['localhost', '127.0.0.1', '::1'].includes(window.location.hostname));
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
      localStorage.setItem('fondeka-theme', theme);
    }
  }, [theme]);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    setMenuOpen(false);
    if (pathname.startsWith('/dashboard/reports')) setReportsOpen(true);
  }, [pathname]);

  useEffect(() => {
    if (loading || !initialized) return;
    if (!isAuthenticated) {
      const id = supportId(new URLSearchParams(window.location.search).get('conversationId'));
      router.replace(supportWorkspace ? '/login?inbox=1' + (id ? '&conversationId=' + id : '') : '/login');
    }
  }, [isAuthenticated, loading, initialized, router, supportWorkspace]);

  const isActive = (href) => {
    return pathname === href || (href !== '/dashboard' && pathname.startsWith(`${href}/`));
  };

  const navLabel = (item) => {
    const translated = t(item.labelKey);
    return translated === item.labelKey && item.label ? item.label : translated;
  };

  if (!initialized) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', color: 'var(--text)' }}>
        {t('common.loadingSession')}
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  const cachedProfileAvailable = adminProfile && typeof adminProfile.enableRegulatorMode === 'boolean';
  const presentationPending = adminProfileLoading || (!adminProfileError && typeof enableRegulatorMode !== 'boolean');
  const presentationBlocked = presentationPending || Boolean(adminProfileError);
  const profileError = <div className="card" role="alert" style={{ margin: '1.5rem', display: 'grid', gap: '0.75rem' }}><strong>Dashboard presentation settings are unavailable.</strong><span>{adminProfileError?.message || 'Please refresh your admin profile.'}</span><div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}><button type="button" className="btn-primary" onClick={async () => { if (adminProfileError?.status === 401) await refreshSession(true); await refreshAdminProfile(); }}>Retry</button><button type="button" className="btn-neutral" onClick={logout}>Sign out</button></div></div>;
  if (!cachedProfileAvailable && presentationPending) {
    return <div className="card" role="status" style={{ margin: '1.5rem' }}>Loading dashboard presentation settings…</div>;
  }
  if (!cachedProfileAvailable && adminProfileError) {
    return profileError;
  }

  if (!reportProfileReady) {
    return <div className="card" role="alert" style={{ margin: '1.5rem' }}>
      <p>{locale === 'fr' ? 'Les autorisations du tableau de bord sont indisponibles.' : 'Dashboard access settings are unavailable.'}</p>
      <button type="button" className="btn-primary" onClick={refreshAdminProfile}>{locale === 'fr' ? 'Réessayer' : 'Retry'}</button>
      <button type="button" className="btn-neutral" onClick={logout}>{t('layout.signOut')}</button>
    </div>;
  }
  return (
    <SupportAlertsProvider key={adminProfile.id} owner={adminProfile.id} enabled={support.canRead}
      suspended={presentationBlocked} locale={locale}>
    <DashboardNavigationContext.Provider value={{ menuOpen, toggleMenu: () => setMenuOpen(value => !value) }}>
    <div className="dashboard-shell" style={{ minHeight: '100vh', display: 'flex', background: 'var(--bg)', color: 'var(--text)' }}>
      <aside
        className={`dashboard-nav${menuOpen ? ' is-open' : ''}`}
        id="dashboard-nav"
        style={{
          width: '260px',
          minWidth: '240px',
          borderRight: `1px solid var(--border)`,
          background: 'var(--surface)',
          padding: '1rem 1.1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          maxHeight: '100vh',
          overflow: 'hidden'
        }}
      >
        <header className={navStyles.menuHeader}>
          <img src="/icon.svg" alt="Fondeka" width={34} height={34} style={{ borderRadius: '10px' }} />
          <span className={navStyles.appName}>{t('layout.appName')}</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-9 12a7 7 0 0 1 10 0"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <span className={navStyles.userLabel}>{userLabel}</span>
        </header>
        <nav className="dashboard-nav-links" style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', overflowY: 'auto', minHeight: 0, paddingRight: '0.15rem' }}>
          {renderedNavItems.map((item) => (
            item.children ? <div key={item.href} className={navStyles.group}>
              <button type="button" className={navStyles.parent} data-active={isActive(item.href)} aria-expanded={reportsOpen} aria-controls="reports-submenu" onClick={() => setReportsOpen(value => !value)}>
                <svg className={navStyles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 3v17h17M8 15v-4m5 4V6m5 9V9" />
                </svg>
                <span className={navStyles.label}>{navLabel(item)}</span>
                <svg className={navStyles.chevron} width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              {reportsOpen && <div id="reports-submenu" role="group" aria-label={navLabel(item)} className={navStyles.children}>
                {item.children.map(child => <Link key={child.href} href={child.href} className={navStyles.child} onClick={() => setMenuOpen(false)} aria-current={pathname === child.href ? 'page' : undefined}>{navLabel(child)}</Link>)}
              </div>}
            </div> :
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? 'page' : undefined}
              target={item.openInNewTab ? '_blank' : undefined}
              rel={item.openInNewTab ? 'noopener noreferrer' : undefined}
              onClick={() => setMenuOpen(false)}
              style={{
                padding: '0.5rem 0.75rem',
                borderRadius: '10px',
                color: isActive(item.href) ? 'var(--accent)' : 'var(--text)',
                background: isActive(item.href) ? 'var(--accent-soft)' : 'transparent',
                fontWeight: isActive(item.href) ? 700 : 500
              }}
            >
              {navLabel(item)}{item.href === '/dashboard/support' && <SupportBadge />}
            </Link>
          ))}
        </nav>
        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <label style={{ display: 'grid', gap: '0.25rem' }}>
            <span style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.language')}</span>
            <select value={locale} onChange={(e) => setLocale(e.target.value)}>
              <option value="en">{t('common.english')}</option>
              <option value="fr">{t('common.french')}</option>
            </select>
          </label>
          <button
            onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            style={{
              border: `1px solid var(--border)`,
              background: 'var(--surface)',
              padding: '0.65rem 0.85rem',
              borderRadius: '10px',
              cursor: 'pointer',
              color: 'var(--text)'
            }}
          >
            {theme === 'light' ? t('layout.switchToDark') : t('layout.switchToLight')}
          </button>
          <button
            onClick={logout}
            style={{
              border: `1px solid var(--border)`,
              background: 'var(--surface)',
              padding: '0.65rem 0.85rem',
              borderRadius: '10px',
              cursor: 'pointer',
              color: 'var(--text)'
            }}
          >
            {t('layout.signOut')}
          </button>
        </div>
      </aside>
      {menuOpen && <div className="dashboard-menu-backdrop" onClick={() => setMenuOpen(false)} aria-hidden="true" />}

      <div className="dashboard-content" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {!supportWorkspace && <header
          className="dashboard-header"
          style={{
            height: '72px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 1.25rem',
            borderBottom: `1px solid var(--border)`,
            background: 'var(--surface)',
            position: 'sticky',
            top: 0,
            zIndex: 10
          }}
        >
          <div className="dashboard-header-left" style={{ fontWeight: 700, gap: '0.6rem' }}>
            <button
              type="button"
              className="dashboard-menu-toggle"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="dashboard-nav"
            >
              <span className="sr-only">{t('layout.toggleMenu')}</span>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
            <Link href={restrictedReports ? reportLanding(scopedAccess) : support.staff ? "/dashboard/support" : "/dashboard"} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem', color: 'inherit', textDecoration: 'none' }}>
              <img src="/icon.svg" alt="Fondeka" width={26} height={26} style={{ borderRadius: '8px' }} />
              <span>{t('layout.appName')}</span>
            </Link>
          </div>
          <SupportBell />
        </header>}
        <main className="dashboard-main" style={{ padding: '1rem 1.25rem', flex: 1 }}>
          {presentationBlocked ? <div style={{ position: 'sticky', top: '84px', height: 0, display: 'flow-root', zIndex: 20 }}>
            {presentationPending ? <div className="card" role="status">Loading dashboard presentation settings…</div> : profileError}
          </div> : null}
          <div style={{ visibility: presentationBlocked ? 'hidden' : undefined }} inert={presentationBlocked ? '' : undefined} aria-hidden={presentationBlocked || undefined}>
            <PreservedAdminPresentation blocked={presentationBlocked}>
              <Suspense fallback={<div className="card" role="status">Loading page…</div>}>
                {/* Feature flags filters its own editors; preserve its expanded sections across mode changes. */}
                {staffLanding ? null : restrictedReports ? (reportRouteAllowed(pathname, scopedAccess) ? children : <div role="status">Loading reports…</div>) : (
                <RegulatorRouteBoundary key={pathname === '/dashboard/feature-flags' ? 'feature-flags' : String(adminProfile.enableRegulatorMode)}>
                  {children}
                </RegulatorRouteBoundary>
                )}
              </Suspense>
            </PreservedAdminPresentation>
          </div>
        </main>
      </div>
    </div>
    </DashboardNavigationContext.Provider>
    </SupportAlertsProvider>
  );
}
