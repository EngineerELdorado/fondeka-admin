'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { PreservedAdminPresentation, useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { RegulatorRouteBoundary } from '@/components/RegulatorPresentation';
import { isRegulatorRestrictedRoute } from '@/lib/regulator-presentation';
import { canReadSandboxHistory } from '@/lib/business-api-sandbox';
import { dashboardAccess } from '@/lib/dashboard-access.mjs';
import { reportAccessReady, reportLanding, reportRouteAllowed, reportNavigation } from '@/lib/admin-report-access';
import { DashboardNavigationContext } from '@/contexts/DashboardNavigationContext';
import { supportId, supportPermissions } from '@/lib/support.mjs';
import { SupportAlertsProvider, SupportBell, SupportBadge } from '@/components/SupportAlerts';
import navStyles from './navigation.module.css';

const navSections = [
  { id: 'quick', items: [
    { href: '/dashboard', labelKey: 'layout.nav.overview', icon: 'overview' },
    { href: '/dashboard/transactions', labelKey: 'layout.nav.transactions', icon: 'transactions' },
    { href: '/dashboard/accounts/accounts', labelKey: 'layout.nav.accounts', icon: 'accounts' },
    { href: '/dashboard/support', labelKey: 'layout.nav.supportInbox', icon: 'supportInbox', label: 'Customer service inbox', readRoles: ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT', 'STAFF'], openInNewTab: true },
    { href: '/dashboard/growth', labelKey: 'layout.nav.growth', icon: 'growth', label: 'Growth Analysis', reporting: true }
  ] },
  { id: 'reports', items: [
    { href: '/dashboard/reports/profitability', labelKey: 'layout.nav.companyHealthReports', label: 'Company health report' },
    { href: '/dashboard/reports/revenue', labelKey: 'layout.nav.revenueReports', label: 'Revenue reports' },
    { href: '/dashboard/reports/expenses', labelKey: 'layout.nav.expenseReports', label: 'Expense reports' },
    { href: '/dashboard/reports/assets', labelKey: 'layout.nav.assetReports', label: 'Asset valuation reports' }
  ] },
  { id: 'payments', items: [
    { href: '/dashboard/payments', labelKey: 'layout.nav.paymentMethods' },
    { href: '/dashboard/payment-requests', labelKey: 'layout.nav.paymentRequests' },
    { href: '/dashboard/payments/provider-coverage', labelKey: 'layout.nav.paymentProviderCoverage', label: 'Provider Coverage Map' },
    { href: '/dashboard/payout-failover', labelKey: 'layout.nav.payoutFailover', label: 'Payout failover', adminOnly: true },
    { href: '/dashboard/payout-refund-audits', labelKey: 'layout.nav.payoutRefundAudits', label: 'Payout refund audit', reporting: true },
    { href: '/dashboard/provider-investigations', labelKey: 'layout.nav.providerInvestigations', label: 'Provider investigations', reporting: true },
    { href: '/dashboard/estimated-processing-times', labelKey: 'layout.nav.estimatedProcessingTimes' },
    { href: '/dashboard/provider-fx-policies', labelKey: 'layout.nav.providerFxPolicies' }
  ] },
  { id: 'banking', items: [
    { href: '/dashboard/fiat-wallets', labelKey: 'layout.nav.fiatWallets', label: 'Fiat Wallets' },
    { href: '/dashboard/customer-holdings', labelKey: 'layout.nav.customerHoldings', label: 'Savings & crypto customers', reporting: true },
    { href: '/dashboard/bank-account-orders', labelKey: 'layout.nav.bankAccountOrders' },
    { href: '/dashboard/bank-deposit-proofs', labelKey: 'layout.nav.bankDepositProofs' },
    { href: '/dashboard/wallet-currency-audit', labelKey: 'layout.nav.walletCurrencyAudit', label: 'Wallet Currency Audit' },
    { href: '/dashboard/wallet-policy-config', labelKey: 'layout.nav.walletPolicyConfig' },
    { href: '/dashboard/wallet-migrations/legacy-usd', labelKey: 'layout.nav.legacyUsdWalletMigration' }
  ] },
  { id: 'security', items: [
    { href: '/dashboard/kycs', labelKey: 'layout.nav.kycs' },
    { href: '/dashboard/enhanced-kyc-verifications', labelKey: 'layout.nav.enhancedKycVerifications' },
    { href: '/dashboard/kyc-document-types', labelKey: 'layout.nav.kycDocumentTypes' },
    { href: '/dashboard/enhanced-kyc-requirements', labelKey: 'layout.nav.enhancedKycRequirements' },
    { href: '/dashboard/kyc-caps', labelKey: 'layout.nav.kycCaps' },
    { href: '/dashboard/kyc-default-levels', labelKey: 'layout.nav.kycDefaults' },
    { href: '/dashboard/trusted-devices', labelKey: 'layout.nav.trustedDevices' },
    { href: '/dashboard/blacklist', labelKey: 'layout.nav.blacklist' },
    { href: '/dashboard/risk/checkout-ip-blocks', labelKey: 'layout.nav.checkoutIpBlocks', label: 'Checkout IP blocks', adminOnly: true }
  ] },
  { id: 'business', items: [
    { href: '/dashboard/businesses', labelKey: 'layout.nav.businesses', label: 'Businesses' },
    { href: '/dashboard/businesses/customers', labelKey: 'layout.nav.businessToolsCustomers', icon: 'business', label: 'Business Tools Customers' },
    { href: '/dashboard/businesses/verification', labelKey: 'layout.nav.paymentApiVerification', label: 'Payment API verification', readRoles: ['ADMIN', 'SUPER_ADMIN'] },
    { href: '/dashboard/businesses/plans', labelKey: 'layout.nav.businessToolsPlans', label: 'Business Tools Plans' },
    { href: '/dashboard/businesses/migration', labelKey: 'layout.nav.businessToolsMigration', label: 'Business Tools Migration' },
    { href: '/dashboard/business-api/sandbox-transactions', labelKey: 'layout.nav.businessApiSandbox', label: 'Business API sandbox history', sandboxReadOnly: true },
    { href: '/dashboard/commerce/stores', labelKey: 'layout.nav.commerceStores', label: 'Commerce Stores' },
    { href: '/dashboard/commerce/products', labelKey: 'layout.nav.commerceProducts', label: 'Commerce Products' },
    { href: '/dashboard/commerce/marketplace-ranking-policy', labelKey: 'layout.nav.commerceMarketplaceRankingPolicy', label: 'Commerce Marketplace Ranking' },
    { href: '/dashboard/commerce/settlement-policy', labelKey: 'layout.nav.commerceSettlementPolicy', label: 'Commerce Settlement Policy' },
    { href: '/dashboard/resellers', labelKey: 'layout.nav.resellers', label: 'Reseller program', reporting: true }
  ] },
  { id: 'products', items: [
    { href: '/dashboard/cards', labelKey: 'layout.nav.cardsProducts' },
    { href: '/dashboard/cards/card-policy-config', labelKey: 'layout.nav.cardPolicyConfig' },
    { href: '/dashboard/cards/status-explanations', labelKey: 'layout.nav.cardStatusMessages', readRoles: ['ADMIN', 'SUPER_ADMIN'] },
    { href: '/dashboard/savings', labelKey: 'layout.nav.savingsProducts' },
    { href: '/dashboard/loans', labelKey: 'layout.nav.loansProducts' },
    { href: '/dashboard/loans/direct-credit', labelKey: 'layout.nav.directLoanCredit' },
    { href: '/dashboard/loans/loan-policy-config', labelKey: 'layout.nav.loanPolicyConfig' },
    { href: '/dashboard/loans/service-restrictions', labelKey: 'layout.nav.loanServiceRestrictions', label: 'Loan Service Restrictions' },
    { href: '/dashboard/loans/untrusted-borrowers', labelKey: 'layout.nav.untrustedBorrowers' },
    { href: '/dashboard/crypto', labelKey: 'layout.nav.cryptosProducts' },
    { href: '/dashboard/currency-products', labelKey: 'layout.nav.currencyProducts' },
    { href: '/dashboard/esim-products', labelKey: 'layout.nav.esimProducts' },
    { href: '/dashboard/esim', labelKey: 'layout.nav.esimsProviders' }
  ] },
  { id: 'bills', items: [
    { href: '/dashboard/bills', labelKey: 'layout.nav.billsProducts' },
    { href: '/dashboard/bills/utility-catalog', labelKey: 'layout.nav.utilityBillCatalog' },
    { href: '/dashboard/bills/utility-catalog-sync', labelKey: 'layout.nav.utilityBillCatalogSync' },
    { href: '/dashboard/bills/umeme-infrastructure', labelKey: 'layout.nav.umemeInfrastructure', label: 'Umeme infrastructure' },
    { href: '/dashboard/bills/osmose', labelKey: 'layout.nav.osmose', label: 'OSMOSE · Canal+', readRoles: ['ADMIN', 'SUPER_ADMIN'] },
    { href: '/dashboard/bills/manual-tv', labelKey: 'layout.nav.manualTv', label: 'Manual TV fulfillment' },
    { href: '/dashboard/bills/cegaweb-profiles', labelKey: 'layout.nav.cegawebProfiles' }
  ] },
  { id: 'airtime', items: [
    { href: '/dashboard/recharge-catalog', labelKey: 'layout.nav.rechargeCatalog' },
    { href: '/dashboard/recharge-catalog-sync', labelKey: 'layout.nav.rechargeCatalogSync' },
    { href: '/dashboard/recharge-failover', labelKey: 'layout.nav.rechargeFailover', label: 'Recharge failover', adminOnly: true },
    { href: '/dashboard/airtime-operator-feature-flag-overrides', labelKey: 'layout.nav.airtimeOperatorOverrides' },
    { href: '/dashboard/recharge-operator-availability-policies', labelKey: 'layout.nav.rechargeOperatorAvailability' },
    { href: '/dashboard/recharge-operator-provider-routes', labelKey: 'layout.nav.rechargeOperatorProviderRoutes' },
    { href: '/dashboard/recharge-provider-routing', labelKey: 'layout.nav.rechargeProviderRouting' }
  ] },
  { id: 'finance', items: [
    { href: '/dashboard/expenses', labelKey: 'layout.nav.expenses', label: 'Expense budgets', reporting: true },
    { href: '/dashboard/liquidity', labelKey: 'layout.nav.liquidity', label: 'Liquidity', reporting: true },
    { href: '/dashboard/assets', labelKey: 'layout.nav.assets', label: 'Asset register', reporting: true },
    { href: '/dashboard/fees/fee-configs', labelKey: 'layout.nav.feeConfigs' },
    { href: '/dashboard/fees/service-fee-configs', labelKey: 'layout.nav.businessFees', label: 'Business fees' },
    { href: '/dashboard/accounts/custom-fees', labelKey: 'layout.nav.accountsCustomFees', label: 'Accounts with Custom Fees' },
    { href: '/dashboard/currency-circuit-breaker', labelKey: 'layout.nav.currencyCircuitBreaker' }
  ] },
  { id: 'messaging', items: [
    { href: '/dashboard/service-notices', labelKey: 'layout.nav.serviceNotices', label: 'Service notices', readRoles: ['SUPER_ADMIN'], superAdminOnly: true },
    { href: '/dashboard/announcements', labelKey: 'layout.nav.announcements' },
    { href: '/dashboard/notification-push-campaigns', labelKey: 'layout.nav.pushCampaigns' },
    { href: '/dashboard/notification-push-campaign-history', labelKey: 'layout.nav.pushCampaignHistory' },
    { href: '/dashboard/referral-campaigns', labelKey: 'layout.nav.referralCampaigns' },
    { href: '/dashboard/notification-anonymous-installs', labelKey: 'layout.nav.anonymousInstalls' },
    { href: '/dashboard/whatsapp-template-catalog', labelKey: 'layout.nav.whatsappTemplateCatalog' },
    { href: '/dashboard/whatsapp-message-deliveries', labelKey: 'layout.nav.whatsappMessageDeliveries' },
    { href: '/dashboard/notification-providers', labelKey: 'layout.nav.notificationProviders' },
    { href: '/dashboard/notification-default-channels', labelKey: 'layout.nav.notificationDefaults' },
    { href: '/dashboard/notification-delivery-policy', labelKey: 'layout.nav.notificationDeliveryPolicy' },
    { href: '/dashboard/notification-announcement-event-policy', labelKey: 'layout.nav.announcementEventPolicy' }
  ] },
  { id: 'settings', items: [
    { href: '/dashboard/admins', labelKey: 'layout.nav.admins' },
    { href: '/dashboard/customer-service-visibility-policy', labelKey: 'layout.nav.customerServiceVisibility', label: 'Customer service visibility', readRoles: ['ADMIN', 'SUPER_ADMIN', 'ASSISTANT'] },
    { href: '/dashboard/registration-policy-config', labelKey: 'layout.nav.registrationPolicyConfig' },
    { href: '/dashboard/account-phone-verification-policy', labelKey: 'layout.nav.phoneVerificationPolicy' },
    { href: '/dashboard/app-version', labelKey: 'layout.nav.appVersion' },
    { href: '/dashboard/mobile-maintenance', labelKey: 'layout.nav.mobileMaintenance', label: 'Mobile maintenance' },
    { href: '/dashboard/guide-videos', labelKey: 'layout.nav.guideVideos' },
    { href: '/dashboard/geo', labelKey: 'layout.nav.geo' },
    { href: '/dashboard/feature-flags', labelKey: 'layout.nav.featureFlags' }
  ] },
  { id: 'system', items: [
    { href: '/dashboard/deployments', labelKey: 'layout.nav.deployments', label: 'Deployments', readRoles: ['SUPER_ADMIN'], superAdminOnly: true },
    { href: '/dashboard/cron-jobs', labelKey: 'layout.nav.cronJobs' },
    { href: '/dashboard/redis-caches', labelKey: 'layout.nav.redisCaches' },
    { href: '/dashboard/webhook-events', labelKey: 'layout.nav.webhookEvents' },
    { href: '/dashboard/outbox', labelKey: 'layout.nav.outbox' },
    { href: '/dashboard/liquibase/changelogs', labelKey: 'layout.nav.liquibaseChangelogs' },
    { href: '/dashboard/provider-tokens', labelKey: 'layout.nav.providerTokens' },
    { href: '/dashboard/providers/maplerad/bank-codes', labelKey: 'layout.nav.mapleradBankCodes' },
    { href: '/dashboard/providers/maplerad/sandbox', labelKey: 'layout.nav.mapleradSandbox' }
  ] },
];

const icons = {
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  transactions: 'M3 7h17l-4-4 M21 17H4l4 4',
  accounts: 'M3 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1 M13 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0 M16 4.5a3.5 3.5 0 0 1 0 6.5 M18 14a5 5 0 0 1 3 5v1',
  supportInbox: 'M5 13v-2a7 7 0 0 1 14 0v5a4 4 0 0 1-4 4h-3 M5 11h2v6H5a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2 M19 11h-2v6h2a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2',
  growth: 'M3 17l6-6 4 4 8-9 M15 6h6v6',
  reports: 'M4 3v17h17M8 15v-4m5 4V6m5 9V9',
  payments: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2 M3 10h18 M7 15h3',
  banking: 'M3 9l9-6 9 6H3z M6 12v5m6-5v5m6-5v5 M3 21h18',
  security: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M9 11.5l2 2 4-4',
  business: 'M4 7h16a1 1 0 0 1 1 1v11H3V8a1 1 0 0 1 1-1z M8 7V4h8v3 M3 12q9 3 18 0 M12 13v2',
  products: 'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',
  bills: 'M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21z M9 8h6 M9 12h4',
  airtime: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2 M11 18h2 M12 7v6 M9 10h6',
  finance: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M15 8.5h-4a1.75 1.75 0 0 0 0 3.5h2a1.75 1.75 0 0 1 0 3.5H9 M12 7v1.5m0 7V17',
  messaging: 'M3 9h6l10-5v15L9 14H3z M9 9v5 M5 14l2 6h3l-2-6 M22 10v3',
  settings: 'M3 7h5m5 0h8M3 17h9m5 0h4 M13 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  system: 'M3 4h18v6H3z M3 14h18v6H3z M7 7h1m-1 10h1',
  search: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M16 16l5 5',
  close: 'M6 6l12 12M6 18L18 6',
  external: 'M6 18L18 6 M8 6h10v10',
  chevron: 'M9 6l6 6-6 6',
  signOut: 'M10 4H4v16h6 M9 12h12m-5-5 5 5-5 5',
  moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z',
  sun: 'M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1'
};

function MenuIcon({ name, size = 19 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={icons[name]} />
  </svg>;
}

function searchText(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Only search links that survived the current profile's access checks.
function menuFor(sections, pathname, query, t, regulatorMode) {
  const terms = searchText(query).split(' ').filter(Boolean);
  let activeHref = '';
  let activeSection = pathname === '/dashboard/reports' ? 'reports' : null;
  const groups = [];
  const sectionMatches = [];
  for (const { id, items } of sections) {
    const key = id === 'banking' && regulatorMode ? 'banks' : id;
    const label = id === 'quick' ? '' : t(id === 'reports' ? 'layout.nav.reports' : `layout.menu.${key}`);
    const links = [];
    const related = [];
    const sectionWords = searchText(label);
    for (const item of items) {
      const { href, labelKey } = item;
      if ((pathname === href || (href !== '/dashboard' && pathname.startsWith(`${href}/`))) && href.length > activeHref.length) {
        activeHref = href;
        activeSection = id;
      }
      const translated = t(labelKey);
      const title = translated === labelKey && item.label ? item.label : translated;
      const link = { ...item, title };
      if (!query) {
        links.push(link);
      } else if (terms.length) {
        const words = searchText([title, item.label, href.slice('/dashboard/'.length)].join(' '));
        if (terms.every(term => words.includes(term))) links.push(link);
        else if (terms.every(term => words.includes(term) || sectionWords.includes(term))) related.push(link);
      }
    }
    if (links.length) groups.push({ id, label, links });
    if (related.length) sectionMatches.push({ id, label, links: related });
  }
  // A search for "fees" should lead to pricing pages before unrelated finance tools.
  return { groups: groups.length ? groups : sectionMatches, activeHref, activeSection };
}

export default function DashboardLayout({ children }) {
  const { isAuthenticated, loading, initialized, logout, refreshSession, session, adminProfile, enableRegulatorMode, adminProfileLoading, adminProfileError, refreshAdminProfile } = useAuth();
  const { locale, setLocale, t } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const supportWorkspace = pathname === '/dashboard/support';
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
  const canReadReports = dashboardAccess({ session, adminProfile }).read;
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

  const visibleSections = useMemo(() => {
    if (restrictedReports) return reportProfileReady ? [{ id: 'quick', items: reportNavigation(scopedAccess, locale) }] : [];
    const allowed = (item, section) => {
      const reporting = section === 'reports' || item.reporting;
      if (reporting && !canReadReports) return false;
      if (support.staff && !reporting && item.href !== '/dashboard/support') return false;
      return (item.href !== '/dashboard/support' || support.canRead)
        && (!item.readRoles || adminGroups.some(role => item.readRoles.includes(role)))
        && (!item.superAdminOnly || superAdminAuthority && Number.isSafeInteger(adminProfile?.id)
          && adminProfile.id > 0 && adminProfile.role === 'SUPER_ADMIN' && adminProfile.reportAccess?.restricted === false)
        && (!item.sandboxReadOnly || canReadSandboxHistory(session))
        && ((item.href !== '/dashboard/admins' && !item.adminOnly) || canSeeAdminsMenu)
        && (enableRegulatorMode === false || !isRegulatorRestrictedRoute(item.href));
    };
    return navSections.map(({ id, items }) => {
      const links = items.filter(item => allowed(item, id));
      if (support.staff && id === 'quick') {
        links.push(...navSections.flatMap(section => section.items).filter(item => item.href === '/dashboard/businesses/customers'));
      }
      if (id === 'system' && !support.staff && showQaStubFailureModes) {
        links.push({ href: '/dashboard/admin/stub-failure-modes', labelKey: 'layout.nav.stubFailureModes' });
      }
      return { id, items: links };
    }).filter(section => section.items.length);
  }, [support.canRead, support.staff, canReadReports, adminGroups, superAdminAuthority, canSeeAdminsMenu, showQaStubFailureModes, enableRegulatorMode, session, adminProfile, restrictedReports, reportProfileReady, scopedAccess, locale]);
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
  }, [pathname]);

  useEffect(() => {
    if (loading || !initialized) return;
    if (!isAuthenticated) {
      const id = supportId(new URLSearchParams(window.location.search).get('conversationId'));
      router.replace(supportWorkspace ? '/login?inbox=1' + (id ? '&conversationId=' + id : '') : '/login');
    }
  }, [isAuthenticated, loading, initialized, router, supportWorkspace]);

  const dialog = useRef(null);
  const search = useRef(null);
  const list = useRef(null);
  const [query, setQuery] = useState('');
  // Follow the current page until a section is explicitly opened or closed.
  const [expanded, setExpanded] = useState(undefined);
  const searchable = visibleSections.length > 1;
  const filter = searchable ? query.trim() : '';
  const { groups, activeHref, activeSection } = useMemo(
    () => menuFor(visibleSections, pathname, filter, t, enableRegulatorMode),
    [visibleSections, pathname, filter, t, enableRegulatorMode]
  );
  const openSection = expanded === undefined ? activeSection : expanded;

  useEffect(() => {
    if (!menuOpen) {
      setQuery('');
      setExpanded(undefined);
      return;
    }
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    // Avoid opening the soft keyboard over the links on touch devices.
    if (window.matchMedia('(pointer: fine)').matches) search.current?.focus();
    return () => node.close();
  }, [menuOpen]);

  useEffect(() => {
    const nav = list.current;
    if (!menuOpen || !nav) return;
    if (filter || expanded === undefined) nav.scrollTop = 0;
    if (filter) return;
    const target = expanded === undefined
      ? nav.querySelector('[aria-current="page"]')
      : nav.querySelector('[aria-expanded="true"]')?.parentElement;
    target?.scrollIntoView({ block: 'nearest' });
  }, [menuOpen, filter, expanded, activeHref]);

  const clearSearch = () => {
    setQuery('');
    search.current?.focus();
  };
  const themeLabel = t(theme === 'light' ? 'layout.switchToDark' : 'layout.switchToLight');

  const menuLink = (item, shortcut) => (
    <Link key={item.href} href={item.href} className={shortcut ? navStyles.row : navStyles.child}
      aria-current={activeHref === item.href ? 'page' : undefined}
      target={item.openInNewTab ? '_blank' : undefined}
      rel={item.openInNewTab ? 'noopener noreferrer' : undefined}
      onClick={() => setMenuOpen(false)}>
      {shortcut && <MenuIcon name={item.icon || 'reports'} />}
      <span className={navStyles.label}>{item.title}</span>
      {item.href === '/dashboard/support' && <SupportBadge />}
      {item.openInNewTab && <><MenuIcon name="external" size={16} /><span className="sr-only">{t('layout.menu.newTab')}</span></>}
    </Link>
  );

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
      <dialog ref={dialog} className={navStyles.drawer} id="dashboard-nav" aria-label={t('layout.menu.title')}
        onCancel={event => {
          event.preventDefault();
          if (query && document.activeElement === search.current) clearSearch();
          else setMenuOpen(false);
        }}
        onClick={event => { if (event.target === event.currentTarget) setMenuOpen(false); }}>
        <div className={navStyles.panel}>
          <header className={navStyles.menuHeader}>
            <img src="/icon.svg" alt="" width={38} height={38} />
            <div className={navStyles.identity}>
              <strong>{t('layout.appName')}</strong>
              <span title={userLabel}>{userLabel}</span>
            </div>
            <button type="button" className={navStyles.iconButton} aria-label={t('common.close')} onClick={() => setMenuOpen(false)}>
              <MenuIcon name="close" size={21} />
            </button>
          </header>
          {searchable && <div className={navStyles.search}>
            <MenuIcon name="search" />
            <input ref={search} value={query} type="search" autoComplete="off" spellCheck={false}
              placeholder={t('layout.menu.search')} aria-label={t('layout.menu.search')} aria-controls="dashboard-links"
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'ArrowDown' || (event.key === 'Enter' && filter)) {
                  event.preventDefault();
                  const first = list.current?.querySelector('a');
                  if (event.key === 'Enter') first?.click();
                  else first?.focus();
                }
              }} />
            {query && <button type="button" className={navStyles.iconButton} aria-label={t('layout.menu.clear')} onClick={clearSearch}>
              <MenuIcon name="close" size={17} />
            </button>}
          </div>}
          <nav ref={list} id="dashboard-links" aria-label={t('layout.menu.title')} className={navStyles.links}>
            {groups.map(({ id, label, links }) => {
              if (id === 'quick') return <div key={id}>
                {links.map(item => menuLink(item, true))}
                {searchable && !filter && <div className={navStyles.caption}>{t('layout.menu.tools')}</div>}
              </div>;
              if (filter) return <div key={id} role="group" aria-label={label}>
                <div className={navStyles.caption}>{label}</div>
                {links.map(item => menuLink(item, false))}
              </div>;
              const open = id === openSection;
              return <div key={id}>
                <button type="button" className={navStyles.row} aria-expanded={open} aria-controls={`${id}-submenu`}
                  data-current={id === activeSection} onClick={() => setExpanded(open ? null : id)}>
                  <MenuIcon name={id} />
                  <span className={navStyles.label}>{label}</span>
                  <MenuIcon name="chevron" size={16} />
                </button>
                <div id={`${id}-submenu`} role="group" aria-label={label} className={navStyles.children} hidden={!open}>
                  {open && links.map(item => menuLink(item, false))}
                </div>
              </div>;
            })}
            {!groups.length && <div className={navStyles.empty} role="status">
              <MenuIcon name="search" size={24} />
              {t('layout.menu.noResults')}
              <button type="button" onClick={clearSearch}>{t('layout.menu.reset')}</button>
            </div>}
          </nav>
          <footer className={navStyles.footer}>
            <select aria-label={t('common.language')} value={locale} onChange={event => setLocale(event.target.value)}>
              <option value="en">{t('common.english')}</option>
              <option value="fr">{t('common.french')}</option>
            </select>
            <button type="button" className={navStyles.iconButton} aria-label={themeLabel} title={themeLabel}
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>
              <MenuIcon name={theme === 'light' ? 'moon' : 'sun'} />
            </button>
            <button type="button" className={navStyles.signOut} onClick={logout}>
              <MenuIcon name="signOut" size={17} />{t('layout.signOut')}
            </button>
          </footer>
        </div>
      </dialog>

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
              aria-haspopup="dialog"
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
