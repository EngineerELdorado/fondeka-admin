'use client';

import DateTimeFilter from '@/components/DateTimeFilter';
import { dateFilterMillis, assertDateFilterRange } from '@/lib/date-filters';

import { CountrySelect } from '@/components/CountrySelect';

import TableActions from '@/components/TableActions';

import ResponsiveTable from '@/components/ResponsiveTable';

import { CatalogSelect } from '@/components/CatalogSelect';
import { RegulatorRecord, PresentationSelect, NonRegulatorContent, PresentationLink as Link, RegulatorField } from '@/components/RegulatorPresentation';

import { regulatorVisibleFields, isRegulatorRestrictedRecord } from '@/lib/regulator-presentation';

import { useAuth } from '@/contexts/AuthContext';

import { useEffect, useMemo, useState } from 'react';
import { DataTable } from '@/components/DataTable';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { paymentMethodRouteAdminLabel } from '@/lib/payment-method-labels';
import { canExportContacts } from '@/lib/contact-exports';

const initialFilters = {
  accountId: '',
  accountReference: '',
  userReference: '',
  usernameContains: '',
  email: '',
  phone: '',
  countryId: '',
  hasWalletBalance: '',
  hasCryptoWalletBalance: '',
  startDate: '',
  endDate: '',
  blacklisted: '',
  invitedThroughReferral: ''
};

const defaultSort = {
  sortBy: 'created_at',
  sortDir: 'desc'
};

const sortByOptions = ['created_at', 'wallet_balance', 'crypto_balance', 'owed_loans'];
const sortDirOptions = ['desc', 'asc'];
const bridgecardRegistrationModeOptions = [
  { label: 'Use global setting', value: '' },
  { label: 'Async registration - allows Bridgecard manual review', value: 'REGISTER_CARDHOLDER' },
  { label: 'Synchronous registration - verifies immediately if successful', value: 'REGISTER_CARDHOLDER_SYNCHRONOUSLY' }
];
const bridgecardRegistrationModeLabel = (value) =>
  bridgecardRegistrationModeOptions.find((option) => option.value === (value || ''))?.label || value || 'Use global setting';

const pickPageTotal = (response, keys) => {
  if (!response || typeof response !== 'object') return null;
  const candidates = [
    response,
    response.page,
    response.pagination,
    response.meta,
    response.metadata,
    response.data
  ].filter((item) => item && typeof item === 'object');
  for (const candidate of candidates) {
    for (const key of keys) {
      const value = candidate[key];
      if (typeof value === 'number' && Number.isFinite(value)) return value;
    }
  }
  return null;
};

const pickOwedLoans = (item) =>
  item?.owedLoansAmount ??
  item?.owedLoans ??
  item?.owed_loans ??
  item?.loanBalance ??
  item?.account?.loanBalance ??
  item?.previousDebt ??
  null;

const sumCryptoWalletBalances = (wallets) =>
  (Array.isArray(wallets) ? wallets : []).reduce((total, wallet) => {
    const amount = Number(wallet?.balance);
    return Number.isFinite(amount) ? total + amount : total;
  }, 0);

const normalizeFiatWallets = (wallets) =>
  (Array.isArray(wallets) ? wallets : [])
    .map((wallet) => ({
      id: wallet?.fiatWalletId ?? wallet?.id ?? null,
      currency: String(wallet?.currency || '').trim().toUpperCase(),
      displayName: wallet?.displayName || wallet?.name || '',
      balance: wallet?.balance,
      walletEnabled: wallet?.walletEnabled !== false,
      legacyBalanceBacked: wallet?.legacyBalanceBacked === true
    }))
    .filter((wallet) => wallet.currency);

const formatWalletAmount = (value, currency) => {
  if (value === null || value === undefined || value === '') return '—';
  const amount = Number(value);
  const formatted = Number.isFinite(amount)
    ? amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : String(value);
  return currency ? `${formatted} ${currency}` : formatted;
};

const usdFiatWallet = (wallets) => normalizeFiatWallets(wallets).find((wallet) => wallet.currency === 'USD') || null;

const fiatWalletCurrencyOptions = (wallets) => {
  const codes = normalizeFiatWallets(wallets).map((wallet) => wallet.currency);
  const unique = Array.from(new Set(['USD', ...codes].filter(Boolean)));
  return unique.sort((a, b) => (a === 'USD' ? -1 : b === 'USD' ? 1 : a.localeCompare(b)));
};

const defaultFiatWalletCurrency = (wallets) => {
  const list = normalizeFiatWallets(wallets);
  return list.find((wallet) => wallet.currency === 'USD')?.currency || list[0]?.currency || 'USD';
};

const Modal = ({ title, onClose, children }) => (
  <div className="modal-backdrop">
    <div className="modal-surface">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontWeight: 800 }}>{title}</div>
        <button type="button" onClick={onClose} style={{ border: 'none', background: 'transparent', fontSize: '18px', cursor: 'pointer', color: 'var(--text)' }}>
          ×
        </button>
      </div>
      {children}
    </div>
  </div>
);

const DetailGrid = ({ rows }) => { const { enableRegulatorMode } = useAuth(); return (<div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.6rem' }}>
    {regulatorVisibleFields(rows, enableRegulatorMode).map((row) => (
      <div key={row.label} style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', padding: '0.6rem', border: `1px solid var(--border)`, borderRadius: '10px' }}>
        <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{row.label}</div>
        <div style={{ fontWeight: 700 }}>{row.value ?? '—'}</div>
      </div>
    ))}
  </div>); };

const FilterChip = ({ label, onClear }) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '0.35rem',
      padding: '0.35rem 0.6rem',
      background: 'var(--muted-bg, #f3f4f6)',
      borderRadius: '999px',
      fontSize: '13px',
      color: 'var(--text)'
    }}
  >
    {label}
    <button
      type="button"
      onClick={onClear}
      style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--muted)' }}
      aria-label={`Clear ${label}`}
    >
      ×
    </button>
  </span>
);

const Badge = ({ children }) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      padding: '0.2rem 0.45rem',
      background: '#eef2ff',
      color: '#4338ca',
      borderRadius: '999px',
      fontSize: '12px',
      fontWeight: 600
    }}
  >
    {children}
  </span>
);

const ReferralBadge = ({ referred }) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      padding: '0.2rem 0.5rem',
      borderRadius: '999px',
      fontSize: '12px',
      fontWeight: 700,
      background: referred ? '#ecfdf3' : '#e5e7eb',
      color: referred ? '#15803d' : '#374151'
    }}
  >
    {referred ? 'Referred' : 'Direct'}
  </span>
);

export default function AccountsListPage() {
  const { enableRegulatorMode, session } = useAuth();
  const { t } = useLocale();
  const { pushToast } = useToast();
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [pageMeta, setPageMeta] = useState({ totalElements: null, totalPages: null });
  const [filters, setFilters] = useState(initialFilters);
  const [appliedFilters, setAppliedFilters] = useState(initialFilters);
  const [sort, setSort] = useState(defaultSort);
  const [appliedSort, setAppliedSort] = useState(defaultSort);
  const [showFilters, setShowFilters] = useState(false);
  const [countries, setCountries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [showDetail, setShowDetail] = useState(false);
  const [selected, setSelected] = useState(null);
  const [detailAccount, setDetailAccount] = useState(null);
  const [detailTransactions, setDetailTransactions] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [customPricing, setCustomPricing] = useState(null);
  const [customPricingLoading, setCustomPricingLoading] = useState(false);
  const [customPricingMissing, setCustomPricingMissing] = useState(false);
  const [kycCap, setKycCap] = useState(null);
  const [kycCapLoading, setKycCapLoading] = useState(false);
  const [feeConfigs, setFeeConfigs] = useState([]);
  const [feeConfigsLoading, setFeeConfigsLoading] = useState(false);
  const [feeConfigsError, setFeeConfigsError] = useState(null);
  const [showFeeForm, setShowFeeForm] = useState(false);
  const [feeFormId, setFeeFormId] = useState(null);
  const [feeAction, setFeeAction] = useState('');
  const [feeService, setFeeService] = useState('');
  const [feePmpId, setFeePmpId] = useState('');
  const [feeCountryId, setFeeCountryId] = useState('');
  const [feeProviderPct, setFeeProviderPct] = useState('');
  const [feeProviderFlat, setFeeProviderFlat] = useState('');
  const [feeOurPct, setFeeOurPct] = useState('');
  const [feeOurFlat, setFeeOurFlat] = useState('');
  const [feeApplicationMode, setFeeApplicationMode] = useState('');
  const [feeSaving, setFeeSaving] = useState(false);
  const [pmps, setPmps] = useState([]);
  const actionOptions = [
    'BUY_CARD',
    'BUY_CRYPTO',
    'BUY_GIFT_CARD',
    'E_SIM_PURCHASE',
    'E_SIM_TOPUP',
    'FUND_CARD',
    'FUND_WALLET',
    'LOAN_DISBURSEMENT',
    'CARD_PAYMENT_REVERSAL',
    'PAY_BILL',
    'PAY_ELECTRICITY_BILL',
    'PAY_INTERNET_BILL',
    'PAY_TV_SUBSCRIPTION',
    'PAY_WATER_BILL',
    'PAY_REQUEST',
  'COMMERCE_CHECKOUT_PAYMENT',
  'CREATE_COMMERCE_STORE',
    'REPAY_LOAN',
    'CONVERT_FIAT',
    'SELL_CRYPTO',
    'SEND_AIRTIME',
    'SEND_DATA_BUNDLES',
    'SEND_CRYPTO',
    'WITHDRAW_FROM_CARD',
    'PERSONAL_SAVING_DEPOSIT',
    'PERSONAL_SAVING_WITHDRAWAL',
    'PERSONAL_SAVING_INTEREST_PAYOUT',
    'GROUP_SAVING_CONTRIBUTION',
    'GROUP_SAVING_PAYOUT',
    'GROUP_SAVING_ROUND_DISTRIBUTION',
    'WITHDRAW_FROM_WALLET'
  ].sort();

  const [showBlacklistModal, setShowBlacklistModal] = useState(false);
  const [showUnblacklistModal, setShowUnblacklistModal] = useState(false);
  const [blacklistReason, setBlacklistReason] = useState('');
  const [blacklistError, setBlacklistError] = useState(null);
  const [blacklistLoading, setBlacklistLoading] = useState(false);

  const [showCredit, setShowCredit] = useState(false);
  const [creditAmount, setCreditAmount] = useState('');
  const [creditCurrency, setCreditCurrency] = useState('');
  const [creditNote, setCreditNote] = useState('');
  const [creditAction, setCreditAction] = useState('MANUAL_ADJUSTMENT');
  const [creditError, setCreditError] = useState(null);
  const [creditLoading, setCreditLoading] = useState(false);
  const [showDebit, setShowDebit] = useState(false);
  const [debitAmount, setDebitAmount] = useState('');
  const [debitCurrency, setDebitCurrency] = useState('');
  const [debitNote, setDebitNote] = useState('');
  const [debitAction, setDebitAction] = useState('MANUAL_ADJUSTMENT');
  const [debitError, setDebitError] = useState(null);
  const [debitLoading, setDebitLoading] = useState(false);

  const [showPricingForm, setShowPricingForm] = useState(false);
  const [pricingExtraLoan, setPricingExtraLoan] = useState('');
  const [pricingMaxCollection, setPricingMaxCollection] = useState('');
  const [pricingMaxPayout, setPricingMaxPayout] = useState('');
  const [pricingSendCryptoMinimum, setPricingSendCryptoMinimum] = useState('');
  const [pricingTransactionsEligible, setPricingTransactionsEligible] = useState('');
  const [pricingBridgecardRegistrationMode, setPricingBridgecardRegistrationMode] = useState('');
  const [pricingPaymentRequestSettlementMode, setPricingPaymentRequestSettlementMode] = useState('');
  const [pricingNote, setPricingNote] = useState('');
  const [pricingError, setPricingError] = useState(null);
  const [pricingSaving, setPricingSaving] = useState(false);
  const [showPricingRemove, setShowPricingRemove] = useState(false);
  const [pricingRemoving, setPricingRemoving] = useState(false);
  const [amlLoading, setAmlLoading] = useState(false);
  const [amlResult, setAmlResult] = useState(null);
  const [amlError, setAmlError] = useState(null);

  const renderStatusBadge = (value) => {
    if (!value) return '—';
    const val = String(value).toUpperCase();
    const tone =
      val === 'COMPLETED'
        ? { bg: '#ECFDF3', fg: '#15803D' }
        : val === 'PROCESSING'
          ? { bg: '#EFF6FF', fg: '#1D4ED8' }
          : val === 'FAILED'
            ? { bg: '#FEF2F2', fg: '#B91C1C' }
            : val === 'CANCELED' || val === 'CANCELLED'
              ? { bg: '#FFF7ED', fg: '#C2410C' }
              : { bg: '#E5E7EB', fg: '#374151' };
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          padding: '0.2rem 0.5rem',
          borderRadius: '999px',
          fontSize: '12px',
          fontWeight: 700,
          background: tone.bg,
          color: tone.fg
        }}
      >
        {val}
      </span>
    );
  };

  const renderBlacklistBadge = (flag) => {
    if (flag === null || flag === undefined) return '—';
    const tone = flag ? { bg: '#FEF2F2', fg: '#B91C1C', label: 'Blacklisted' } : { bg: '#E5E7EB', fg: '#374151', label: 'Not blacklisted' };
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          padding: '0.2rem 0.5rem',
          borderRadius: '999px',
          fontSize: '12px',
          fontWeight: 700,
          background: tone.bg,
          color: tone.fg
        }}
      >
        {tone.label}
      </span>
    );
  };

  const fetchRows = async () => {
    setLoading(true);
    setError(null);
    try {
      assertDateFilterRange(appliedFilters.startDate, appliedFilters.endDate);
      const params = new URLSearchParams({ page: String(page), size: String(size) });
      params.set('sortBy', appliedSort.sortBy || defaultSort.sortBy);
      params.set('sortDir', appliedSort.sortDir || defaultSort.sortDir);
      Object.entries(appliedFilters).forEach(([key, value]) => {
        if (value === '' || value === null || value === undefined) return;
        if (['accountId', 'countryId'].includes(key)) {
          const num = Number(value);
          if (!Number.isNaN(num)) params.set(key, String(num));
        } else if (['startDate', 'endDate'].includes(key)) {
          const ts = dateFilterMillis(value, { boundary: /(?:endDate|toDate|Before)$/.test(key) ? 'end' : 'start' });
          if (!Number.isNaN(ts)) params.set(key, String(ts));
        } else if (['blacklisted', 'hasWalletBalance', 'hasCryptoWalletBalance', 'invitedThroughReferral'].includes(key)) {
          const normalized = typeof value === 'string' ? value.toLowerCase() : value;
          if (normalized === true || normalized === 'true') params.set(key, 'true');
          else if (normalized === false || normalized === 'false') params.set(key, 'false');
        } else {
          params.set(key, String(value));
        }
      });
      const res = await api.accounts.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      setPageMeta({
        totalElements: pickPageTotal(res, ['totalElements', 'total_elements', 'totalCount', 'total_count', 'total']),
        totalPages: pickPageTotal(res, ['totalPages', 'total_pages'])
      });
      const flattened = (list || []).map((item) => ({
        id: item.accountId ?? item.id,
        accountId: item.accountId ?? item.id,
        accountReference: item.accountReference ?? item.accountNumber ?? item.accountId,
        countryName: item.countryName || item.countryCode,
        countryCode: item.countryCode,
        userName: [item.userFirstName, item.userMiddleName, item.userLastName].filter(Boolean).join(' ') || item.username,
        username: item.username,
        userReference: item.userReference,
        email: item.email,
        phone: item.phoneNumber,
        emailVerified: item.emailVerified,
        phoneVerified: item.phoneVerified,
        kycStatus: item.kycStatus,
        kycProvider: item.kycProvider,
        kycLevel: item.kycLevel,
        blacklisted: item.blacklisted,
        invitedThroughReferral: item.invitedThroughReferral === true,
        inviterAccountId: item.inviterAccountId ?? null,
        inviterAccountReference: item.inviterAccountReference ?? null,
        inviterUserReference: item.inviterUserReference ?? null,
        inviterFirstName: item.inviterFirstName ?? null,
        inviterLastName: item.inviterLastName ?? null,
        inviterUsername: item.inviterUsername ?? null,
        inviterEmail: item.inviterEmail ?? null,
        inviterPhoneNumber: item.inviterPhoneNumber ?? null,
        createdAt: item.createdAt,
        balance: item.balance,
        fiatWallets: normalizeFiatWallets(item.fiatWallets),
        cryptoBalance: sumCryptoWalletBalances(item.cryptoWallets || []),
        owedLoansAmount: item.owedLoansAmount ?? null,
        owedLoans: pickOwedLoans(item),
        previousDebt: item.previousDebt,
        eligibleLoanAmount: item.eligibleLoanAmount,
        lastTransactions: item.lastTransactions || [],
        cryptoWallets: item.cryptoWallets || [],
        raw: item
      }));
      setRows(flattened);
      return flattened;
    } catch (err) {
      setError(err.message);
      setPageMeta({ totalElements: null, totalPages: null });
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRows();
  }, [page, size, appliedFilters, appliedSort]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const fetchCountries = async () => {
      try {
        const res = await api.countries.options();
        const list = Array.isArray(res) ? res : res?.content || [];
        setCountries(list);
      } catch {
        // ignore silently
      }
    };
    fetchCountries();
  }, []);
  useEffect(() => {
    const fetchPmps = async () => {
      try {
        const res = await api.paymentMethodPaymentProviders.options(new URLSearchParams({ page: '0', size: '200' }));
        const list = Array.isArray(res) ? res : res?.content || [];
        setPmps(list);
      } catch {
        // ignore
      }
    };
    fetchPmps();
  }, []);

  const applyFilters = () => {
    setPage(0);
    setAppliedFilters(filters);
    setAppliedSort(sort);
  };

  const resetFilters = () => {
    setFilters(initialFilters);
    setAppliedFilters(initialFilters);
    setSort(defaultSort);
    setAppliedSort(defaultSort);
    setPage(0);
  };

  const canGoPrevious = page > 0;
  const canGoNext = pageMeta.totalPages === null ? rows.length === size && rows.length > 0 : page + 1 < pageMeta.totalPages;

  const activeFilterChips = useMemo(() => {
    const chips = [];
    const add = (label, key) => chips.push({ label, key });
    Object.entries(appliedFilters).forEach(([key, value]) => {
      if (value === '' || value === null || value === undefined) return;
      switch (key) {
        case 'accountId':
          add(`Account ID: ${value}`, key);
          break;
        case 'accountReference':
          add(`Account ref: ${value}`, key);
          break;
        case 'userReference':
          add(`User ref: ${value}`, key);
          break;
        case 'usernameContains':
          add(`Username contains: ${value}`, key);
          break;
        case 'email':
          add(`Email: ${value}`, key);
          break;
        case 'phone':
          add(`Phone: ${value}`, key);
          break;
        case 'countryId':
          add(`Country ID: ${value}`, key);
          break;
        case 'hasWalletBalance':
          add(`Fiat wallet funded: ${value === true || value === 'true' ? 'Yes' : 'No'}`, key);
          break;
        case 'hasCryptoWalletBalance':
          add(`Crypto wallet funded: ${value === true || value === 'true' ? 'Yes' : 'No'}`, key);
          break;
        case 'startDate':
          add(`From: ${value}`, key);
          break;
        case 'endDate':
          add(`To: ${value}`, key);
          break;
        case 'blacklisted':
          add(`Blacklisted: ${value === true || value === 'true' ? 'Yes' : 'No'}`, key);
          break;
        case 'invitedThroughReferral':
          add(`Referral: ${value === true || value === 'true' ? 'Referred only' : 'Direct only'}`, key);
          break;
        default:
          break;
      }
    });
    return chips;
  }, [appliedFilters]);

  const blacklistedCount = useMemo(() => rows.filter((row) => Boolean(row?.blacklisted)).length, [rows]);
  const referredCount = useMemo(() => rows.filter((row) => Boolean(row?.invitedThroughReferral)).length, [rows]);
  const appliedSortLabel = useMemo(() => {
    const sortByLabel =
      {
        created_at: t('accounts.mostRecent'),
        wallet_balance: t('accounts.walletBalance'),
        crypto_balance: t('accounts.cryptoBalance'),
        owed_loans: t('accounts.owedLoans')
      }[appliedSort.sortBy] || t('accounts.mostRecent');
    const sortDirLabel = { desc: t('accounts.descending'), asc: t('accounts.ascending') }[appliedSort.sortDir] || t('accounts.descending');
    return `${sortByLabel} · ${sortDirLabel}`;
  }, [appliedSort, t]);

  const columns = useMemo(
    () => [
      { key: 'userName', label: 'User', priority: 0 },
      { key: 'email', label: 'Email', priority: 1 },
      { key: 'phone', label: t('accounts.phone') },
      { key: 'countryName', label: t('common.country') },
      { key: 'invitedThroughReferral', label: 'Referral', render: (row) => <ReferralBadge referred={Boolean(row.invitedThroughReferral)} /> },
      { key: 'createdAt', label: 'Created at', render: (row) => formatDateTime(row.createdAt) },
      {
        key: 'actions',
        label: 'Actions',
        width: '6rem',
        render: (row) => (
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <Link href={`/dashboard/accounts/accounts/${row.id}`} className="btn-neutral">
              {t('accounts.view')}
            </Link>
          </div>
        )
      }
    ],
    [t]
  );

  const openDetail = (row) => {
    setSelected(row);
    setDetailAccount(null);
    setDetailTransactions(null);
    setShowDetail(true);
    setInfo(null);
    setError(null);
    setShowBlacklistModal(false);
    setShowUnblacklistModal(false);
    setBlacklistReason('');
    setBlacklistError(null);
    setShowCredit(false);
    setCreditAmount('');
    setCreditNote('');
    setCreditError(null);

    setCustomPricing(null);
    setCustomPricingMissing(false);
    setShowPricingForm(false);
    setPricingExtraLoan('');
    setPricingMaxCollection('');
    setPricingMaxPayout('');
    setPricingNote('');
    setPricingError(null);
    setShowPricingRemove(false);
    setKycCap(null);
    setAmlResult(null);
    setAmlError(null);
  };

  const runAmlCheck = async () => {
    if (!selected?.id) {
      setAmlError('No account selected');
      return;
    }
    setAmlLoading(true);
    setAmlError(null);
    try {
      const res = await api.accounts.checkAml(selected.id);
      const next = {
        blackListed: Boolean(res?.blackListed),
        message: res?.message || '',
        checkedAt: Date.now()
      };
      setAmlResult(next);
      pushToast({
        tone: next.blackListed ? 'error' : 'success',
        message: next.blackListed ? 'AML check flagged this account.' : 'AML check completed.'
      });
    } catch (err) {
      let message = err?.message || 'Failed to run AML check';
      if (err?.status === 400) {
        message = `${message}. Ensure KYC includes dob, countryCode, fullName, and externalReference.`;
      } else if (err?.status === 404) {
        message = `${message}. Account or KYC was not found.`;
      }
      setAmlError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setAmlLoading(false);
    }
  };

  const loadCustomPricing = async (accountId) => {
    if (!accountId && accountId !== 0) return;
    setCustomPricingLoading(true);
    setPricingError(null);
    try {
      const res = await api.accounts.getCustomPricing(accountId);
      setCustomPricing(res || null);
      setCustomPricingMissing(false);
    } catch (err) {
      if (err?.status === 404) {
        setCustomPricing(null);
        setCustomPricingMissing(true);
      } else {
        setCustomPricing(null);
        setCustomPricingMissing(false);
        setPricingError(err.message || 'Failed to load custom KYC caps');
      }
    } finally {
      setCustomPricingLoading(false);
    }
  };

  const loadKycCap = async (kycLevel) => {
    const num = Number(kycLevel);
    if (!Number.isFinite(num)) {
      setKycCap(null);
      return;
    }
    setKycCapLoading(true);
    try {
      const params = new URLSearchParams({ page: '0', size: '1', level: String(num) });
      const res = await api.kycCaps.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      setKycCap(list?.[0] || null);
    } catch {
      setKycCap(null);
    } finally {
      setKycCapLoading(false);
    }
  };

  const loadFeeConfigs = async (accountId) => {
    if (!accountId && accountId !== 0) return;
    setFeeConfigsLoading(true);
    setFeeConfigsError(null);
    try {
      const res = await api.accounts.feeConfigs.list(accountId);
      const list = Array.isArray(res) ? res : res?.content || [];
      setFeeConfigs(list || []);
    } catch (err) {
      setFeeConfigs([]);
      setFeeConfigsError(err.message || 'Failed to load fee overrides');
    } finally {
      setFeeConfigsLoading(false);
    }
  };

  const loadAccountDetail = async ({ accountId, accountReference }) => {
    if (!accountId && accountId !== 0) return;
    setDetailLoading(true);
    try {
      const fresh = await api.accounts.get(accountId);
      setDetailAccount(fresh || null);

      const ref = fresh?.accountReference || accountReference;
      if (ref) {
        const txParams = new URLSearchParams({ page: '0', size: '1', accountReference: String(ref) });
        const txRes = await api.transactions.list(txParams);
        const list = Array.isArray(txRes) ? txRes : txRes?.content || [];
        setDetailTransactions(list || []);
      } else {
        setDetailTransactions(null);
      }

      if (enableRegulatorMode === false) await loadCustomPricing(accountId);
      await loadKycCap(fresh?.kycLevel ?? selected?.kycLevel);
      await loadFeeConfigs(accountId);
    } catch (err) {
      pushToast({ tone: 'error', message: err.message || 'Failed to load account details' });
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (!showDetail || !selected?.id) return;
    loadAccountDetail({ accountId: selected.id, accountReference: selected.accountReference });
  }, [showDetail, selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshSelectedRow = async () => {
    const refreshed = await fetchRows();
    const updated = refreshed?.find?.((r) => r.id === selected?.id);
    if (updated) setSelected(updated);
    return updated;
  };

  const submitBlacklist = async () => {
    setBlacklistError(null);
    const reason = blacklistReason.trim();
    if (!selected?.id) {
      setBlacklistError('No account selected');
      return;
    }
    if (!reason) {
      setBlacklistError('Reason is required');
      return;
    }

    setBlacklistLoading(true);
    try {
      await api.accounts.blacklist(selected.id, { reason });
      pushToast({ tone: 'success', message: 'Account blacklisted' });
      setShowBlacklistModal(false);
      setBlacklistReason('');
      const updated = await refreshSelectedRow();
      if (showDetail && (updated?.id || selected?.id)) {
        await loadAccountDetail({ accountId: updated?.id || selected.id, accountReference: updated?.accountReference || selected?.accountReference });
      }
    } catch (err) {
      const message = err.message || 'Failed to blacklist account';
      setBlacklistError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setBlacklistLoading(false);
    }
  };

  const submitUnblacklist = async () => {
    setBlacklistError(null);
    if (!selected?.id) {
      setBlacklistError('No account selected');
      return;
    }

    setBlacklistLoading(true);
    try {
      await api.accounts.removeFromBlacklist(selected.id);
      pushToast({ tone: 'success', message: 'Removed from blacklist. Access restored.' });
      setShowUnblacklistModal(false);
      const updated = await refreshSelectedRow();
      if (showDetail && (updated?.id || selected?.id)) {
        await loadAccountDetail({ accountId: updated?.id || selected.id, accountReference: updated?.accountReference || selected?.accountReference });
      }
    } catch (err) {
      const message = err.message || 'Failed to remove from blacklist';
      setBlacklistError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setBlacklistLoading(false);
    }
  };

  const submitCredit = async () => {
    setCreditError(null);
    const amountNum = Number(creditAmount);
    if (!Number.isFinite(amountNum) || amountNum < 0.01) {
      setCreditError('Amount must be at least 0.01');
      return;
    }
    const currency = String(creditCurrency || '').trim().toUpperCase();
    if (!currency) {
      setCreditError('Select wallet currency');
      return;
    }
    if (!selected?.id) {
      setCreditError('No account selected');
      return;
    }

    setCreditLoading(true);
    try {
      const payload = {
        amount: amountNum,
        currency,
        ...(creditAction ? { action: creditAction } : {}),
        ...(creditNote?.trim() ? { note: creditNote.trim() } : {})
      };
      const res = await api.accounts.creditWallet(selected.id, payload);
      const actionLabel = creditAction === 'BONUS' ? 'Bonus' : 'Manual adjustment';
      pushToast({
        tone: 'success',
        message: `Wallet credited (${actionLabel}): ${res?.amount ?? amountNum} (ref ${res?.reference || '—'})`
      });
      setShowCredit(false);
      setCreditAmount('');
      setCreditCurrency('');
      setCreditNote('');
      setCreditAction('MANUAL_ADJUSTMENT');

      await loadAccountDetail({ accountId: selected.id, accountReference: selected.accountReference });
      const refreshed = await fetchRows();
      const updated = refreshed?.find?.((r) => r.id === selected.id);
      if (updated) setSelected(updated);
    } catch (err) {
      setCreditError(err.message);
      pushToast({ tone: 'error', message: err.message });
    } finally {
      setCreditLoading(false);
    }
  };

  const submitDebit = async () => {
    setDebitError(null);
    const amountNum = Number(debitAmount);
    if (!Number.isFinite(amountNum) || amountNum < 0.01) {
      setDebitError('Amount must be at least 0.01');
      return;
    }
    const currency = String(debitCurrency || '').trim().toUpperCase();
    if (!currency) {
      setDebitError('Select wallet currency');
      return;
    }
    if (!selected?.id) {
      setDebitError('No account selected');
      return;
    }
    const confirmed = window.confirm("This will debit the user's wallet. This action is irreversible.");
    if (!confirmed) return;

    setDebitLoading(true);
    try {
      const payload = {
        amount: amountNum,
        currency,
        ...(debitAction ? { action: debitAction } : {}),
        ...(debitNote?.trim() ? { note: debitNote.trim() } : {})
      };
      const res = await api.accounts.debitWallet(selected.id, payload);
      const actionLabel = debitAction === 'WITHDRAW_FROM_WALLET' ? 'Withdraw from wallet' : 'Manual adjustment';
      const referenceLabel = res?.reference ? ` (ref ${res.reference})` : '';
      setInfo(
        <NonRegulatorContent><span>
          Wallet debited ({actionLabel}): {res?.amount ?? amountNum}
          {referenceLabel}
          {res?.transactionId ? (
            <>
              {' '}
              <Link href={`/dashboard/transactions?transactionId=${res.transactionId}`} className="btn-neutral" style={{ marginLeft: '0.4rem' }}>
                View transaction
              </Link>
            </>
          ) : null}
        </span></NonRegulatorContent>
      );
      pushToast({
        tone: 'success',
        message: `Wallet debited (${actionLabel}): ${res?.amount ?? amountNum}${referenceLabel}`
      });
      setShowDebit(false);
      setDebitAmount('');
      setDebitCurrency('');
      setDebitNote('');
      setDebitAction('MANUAL_ADJUSTMENT');

      await loadAccountDetail({ accountId: selected.id, accountReference: selected.accountReference });
      const refreshed = await fetchRows();
      const updated = refreshed?.find?.((r) => r.id === selected.id);
      if (updated) setSelected(updated);
    } catch (err) {
      let message = err.message || 'Failed to debit account';
      if (err.status === 401 || err.status === 403) {
        message = 'Not authorized';
      }
      setDebitError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setDebitLoading(false);
    }
  };

  const openFeeForm = (fee) => {
    setFeeConfigsError(null);
    setFeeFormId(fee?.id || null);
    setFeeAction(fee?.action || '');
    setFeeService(fee?.service || '');
    setFeePmpId(fee?.paymentMethodPaymentProviderId ?? '');
    setFeeCountryId(fee?.countryId ?? '');
    setFeeProviderPct(fee?.providerFeePercentage ?? '');
    setFeeProviderFlat(fee?.providerFlatFee ?? '');
    setFeeOurPct(fee?.ourFeePercentage ?? '');
    setFeeOurFlat(fee?.ourFlatFee ?? '');
    setFeeApplicationMode(fee?.feeApplicationMode || '');
    setShowFeeForm(true);
  };

  const resetFeeForm = () => {
    setFeeFormId(null);
    setFeeAction('');
    setFeeService('');
    setFeePmpId('');
    setFeeCountryId('');
    setFeeProviderPct('');
    setFeeProviderFlat('');
    setFeeOurPct('');
    setFeeOurFlat('');
    setFeeApplicationMode('');
  };

  const submitFeeForm = async () => {
    if (!selected?.id) {
      setFeeConfigsError('No account selected');
      return;
    }
    if (!feeAction) {
      setFeeConfigsError('Action is required');
      return;
    }
    const payload = {
      action: feeAction,
      service: feeService || null,
      paymentMethodPaymentProviderId: feePmpId === '' ? null : Number(feePmpId),
      countryId: feeCountryId === '' ? null : Number(feeCountryId),
      providerFeePercentage: feeProviderPct === '' ? 0 : Number(feeProviderPct),
      providerFlatFee: feeProviderFlat === '' ? 0 : Number(feeProviderFlat),
      ourFeePercentage: feeOurPct === '' ? 0 : Number(feeOurPct),
      ourFlatFee: feeOurFlat === '' ? 0 : Number(feeOurFlat),
      feeApplicationMode: feeApplicationMode || null
    };
    setFeeSaving(true);
    setFeeConfigsError(null);
    try {
      if (feeFormId) {
        await api.accounts.feeConfigs.update(selected.id, feeFormId, payload);
        pushToast({ tone: 'success', message: 'Fee override updated' });
      } else {
        await api.accounts.feeConfigs.create(selected.id, payload);
        pushToast({ tone: 'success', message: 'Fee override added' });
      }
      resetFeeForm();
      setShowFeeForm(false);
      await loadFeeConfigs(selected.id);
    } catch (err) {
      const message = err.message || 'Failed to save fee override';
      setFeeConfigsError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setFeeSaving(false);
    }
  };

  const deleteFee = async (fee) => {
    if (!selected?.id || !fee?.id) return;
    const yes = window.confirm(`Delete fee override ${fee.action} (${fee.id})?`);
    if (!yes) return;
    setFeeConfigsError(null);
    try {
      await api.accounts.feeConfigs.remove(selected.id, fee.id);
      pushToast({ tone: 'success', message: 'Fee override deleted' });
      await loadFeeConfigs(selected.id);
    } catch (err) {
      const message = err.message || 'Failed to delete fee override';
      setFeeConfigsError(message);
      pushToast({ tone: 'error', message });
    }
  };

  const openPricingForm = (seed) => {
    setPricingError(null);
    setShowPricingRemove(false);
    setShowPricingForm(true);
    const source = seed || customPricing || {};
    setPricingExtraLoan(source?.extraLoanEligibilityAmount !== undefined && source?.extraLoanEligibilityAmount !== null ? String(source.extraLoanEligibilityAmount) : '0');
    setPricingMaxCollection(source?.maxCollectionAmount !== undefined && source?.maxCollectionAmount !== null ? String(source.maxCollectionAmount) : '');
    setPricingMaxPayout(source?.maxPayoutAmount !== undefined && source?.maxPayoutAmount !== null ? String(source.maxPayoutAmount) : '');
    setPricingSendCryptoMinimum(source?.sendCryptoMinimumUsd !== undefined && source?.sendCryptoMinimumUsd !== null ? String(source.sendCryptoMinimumUsd) : '');
    setPricingTransactionsEligible(
      source?.transactionsEligibleForLoanEligibility === true
        ? 'true'
        : source?.transactionsEligibleForLoanEligibility === false
          ? 'false'
          : ''
    );
    setPricingBridgecardRegistrationMode(source?.bridgecardCardholderRegistrationMode || '');
    setPricingPaymentRequestSettlementMode(source?.paymentRequestWalletSettlementCurrencyMode || '');
    setPricingNote(source?.note ? String(source.note) : '');
  };

  const submitPricing = async () => {
    setPricingError(null);
    if (!selected?.id) {
      setPricingError('No account selected');
      return;
    }

    const extraLoan = Number(pricingExtraLoan);
    if (!Number.isFinite(extraLoan) || extraLoan < 0) {
      setPricingError('Extra loan eligibility amount must be 0 or more');
      return;
    }

    const parseOptional = (raw) => {
      if (raw === '' || raw === null || raw === undefined) return null;
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0) return NaN;
      return num;
    };

    const maxCollection = parseOptional(pricingMaxCollection);
    if (Number.isNaN(maxCollection)) {
      setPricingError('Max collection amount must be a number (or empty)');
      return;
    }
    const maxPayout = parseOptional(pricingMaxPayout);
    if (Number.isNaN(maxPayout)) {
      setPricingError('Max payout amount must be a number (or empty)');
      return;
    }
    const sendCryptoMinimum = parseOptional(pricingSendCryptoMinimum);
    if (Number.isNaN(sendCryptoMinimum)) {
      setPricingError('Send crypto minimum must be 0 or more, or empty to use the global wallet policy minimum');
      return;
    }

    setPricingSaving(true);
    try {
      const source = customPricing || {};
      const payload = {
        baseLoanEligibilityPercent: source?.baseLoanEligibilityPercent ?? null,
        extraLoanEligibilityAmount: extraLoan,
        maxCollectionAmount: maxCollection,
        maxPayoutAmount: maxPayout,
        cryptoProviderCollectionMinimumUsd: source?.cryptoProviderCollectionMinimumUsd ?? null,
        sendCryptoMinimumUsd: sendCryptoMinimum,
        transactionsEligibleForLoanEligibility:
          pricingTransactionsEligible === 'true'
            ? true
            : pricingTransactionsEligible === 'false'
              ? false
              : null,
        showDepositPrompt: source?.showDepositPrompt ?? null,
        depositPromptThresholdAmount: source?.depositPromptThresholdAmount ?? null,
        paymentRequestWalletSettlementCurrencyMode: pricingPaymentRequestSettlementMode || null,
        collectionSourceRiskBypass: source?.collectionSourceRiskBypass ?? null,
        bridgecardCardholderRegistrationMode: pricingBridgecardRegistrationMode || null,
        note: pricingNote?.trim() ? pricingNote.trim() : null
      };
      await api.accounts.updateCustomPricing(selected.id, payload);
      pushToast({ tone: 'success', message: 'Custom KYC caps saved' });
      setShowPricingForm(false);
      await loadCustomPricing(selected.id);
      await loadAccountDetail({ accountId: selected.id, accountReference: selected.accountReference });
    } catch (err) {
      const message = err.message || 'Failed to save custom KYC caps';
      setPricingError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setPricingSaving(false);
    }
  };

  const removePricing = async () => {
    if (!selected?.id) return;
    setPricingRemoving(true);
    setPricingError(null);
    try {
      await api.accounts.removeCustomPricing(selected.id);
      pushToast({ tone: 'success', message: 'Custom KYC caps removed' });
      setShowPricingRemove(false);
      setCustomPricing(null);
      setCustomPricingMissing(true);
      await loadAccountDetail({ accountId: selected.id, accountReference: selected.accountReference });
    } catch (err) {
      const message = err.message || 'Failed to remove custom KYC caps';
      setPricingError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setPricingRemoving(false);
    }
  };

  const accountView = detailAccount || selected;
  const txView = detailTransactions || selected?.lastTransactions || [];
  const fiatWallets = normalizeFiatWallets(accountView?.fiatWallets || selected?.fiatWallets);
  const usdWallet = usdFiatWallet(fiatWallets);
  const walletCurrencyOptions = fiatWalletCurrencyOptions(fiatWallets);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ fontWeight: 800, fontSize: '20px' }}>{t('accounts.accounts')}</div>
          <div style={{ color: 'var(--muted)' }}>{t('accounts.findAccounts')}</div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {canExportContacts(session) ? <Link href="/dashboard/accounts/contact-exports" className="btn-neutral">Export contacts</Link> : null}
        <Link href="/dashboard/accounts" style={{ padding: '0.55rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border)', textDecoration: 'none', color: 'var(--text)' }}>
          ← {t('accounts.accountsHub')}
        </Link>
        </div>
      </div>

      <div className="card" style={{ display: 'grid', gap: '0.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ fontWeight: 700 }}>Filters</div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => setShowFilters((prev) => !prev)}>
              {showFilters ? t('common.hideFilters') : t('common.showFilters')}
            </button>
            <button type="button" onClick={fetchRows} disabled={loading} className="btn-neutral btn-sm">
              {loading ? t('common.refreshing') : t('accounts.refreshData')}
            </button>
          </div>
        </div>
        {showFilters && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="accountId">Account ID</label>
                <input id="accountId" value={filters.accountId} onChange={(e) => setFilters((p) => ({ ...p, accountId: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="accountReference">{t('accounts.accountReferenceNumber')}</label>
                <input id="accountReference" value={filters.accountReference} onChange={(e) => setFilters((p) => ({ ...p, accountReference: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="userReference">{t('accounts.userReference')}</label>
                <input id="userReference" value={filters.userReference} onChange={(e) => setFilters((p) => ({ ...p, userReference: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="usernameContains">{t('accounts.usernameContains')}</label>
                <input id="usernameContains" value={filters.usernameContains} onChange={(e) => setFilters((p) => ({ ...p, usernameContains: e.target.value }))} />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="email">Email</label>
                <input id="email" value={filters.email} onChange={(e) => setFilters((p) => ({ ...p, email: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="phone">Phone</label>
                <input id="phone" value={filters.phone} onChange={(e) => setFilters((p) => ({ ...p, phone: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="countryId">Country</label>
                <CountrySelect records={countries} id="countryId" value={filters.countryId} onChange={(e) => setFilters((p) => ({ ...p, countryId: e.target.value }))}>
                  <option value="">All</option>
                  {countries.map((c) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(c)} key={c.id} value={c.id}>
                      {c.name} ({c.alpha2Code})
                    </option>
                  ))}
                </CountrySelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="blacklisted">{t('accounts.blacklistedFilter')}</label>
                <PresentationSelect id="blacklisted" value={filters.blacklisted} onChange={(e) => setFilters((p) => ({ ...p, blacklisted: e.target.value }))}>
                  <option value="">{t('common.all')}</option>
                  <option value="true">{t('accounts.onlyBlacklisted')}</option>
                  <option value="false">{t('accounts.onlyNotBlacklisted')}</option>
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="invitedThroughReferral">Referral</label>
                <PresentationSelect id="invitedThroughReferral" value={filters.invitedThroughReferral} onChange={(e) => setFilters((p) => ({ ...p, invitedThroughReferral: e.target.value }))}>
                  <option value="">{t('common.all')}</option>
                  <option value="true">Referred only</option>
                  <option value="false">Direct only</option>
                </PresentationSelect>
              </div>
              <NonRegulatorContent><div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="hasWalletBalance">{t('accounts.hasFiatWalletBalance')}</label>
                <PresentationSelect
                  id="hasWalletBalance"
                  value={filters.hasWalletBalance}
                  onChange={(e) => setFilters((p) => ({ ...p, hasWalletBalance: e.target.value }))}
                >
                  <option value="">{t('common.all')}</option>
                  <option value="true">{t('accounts.yesPositive')}</option>
                  <option value="false">{t('accounts.noNonPositive')}</option>
                </PresentationSelect>
              </div></NonRegulatorContent>
              <NonRegulatorContent><div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="hasCryptoWalletBalance">{t('accounts.hasCryptoWalletBalance')}</label>
                <PresentationSelect
                  id="hasCryptoWalletBalance"
                  value={filters.hasCryptoWalletBalance}
                  onChange={(e) => setFilters((p) => ({ ...p, hasCryptoWalletBalance: e.target.value }))}
                >
                  <option value="">{t('common.all')}</option>
                  <option value="true">{t('accounts.yesPositive')}</option>
                  <option value="false">{t('accounts.noCryptoPositive')}</option>
                </PresentationSelect>
              </div></NonRegulatorContent>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="startDate">{t('accounts.startDate')}</label>
                <DateTimeFilter max={filters.endDate || undefined} boundary="start" id="startDate" value={filters.startDate} onChange={(e) => setFilters((p) => ({ ...p, startDate: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="endDate">{t('accounts.endDate')}</label>
                <DateTimeFilter min={filters.startDate || undefined} boundary="end" id="endDate" value={filters.endDate} onChange={(e) => setFilters((p) => ({ ...p, endDate: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="sortBy">{t('accounts.sortBy')}</label>
                <PresentationSelect id="sortBy" value={sort.sortBy} onChange={(e) => setSort((prev) => ({ ...prev, sortBy: e.target.value }))}>
                  {sortByOptions.map((option) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option} value={option}>
                      {{
                        created_at: t('accounts.mostRecent'),
                        wallet_balance: t('accounts.walletBalance'),
                        crypto_balance: t('accounts.cryptoBalance'),
                        owed_loans: t('accounts.owedLoans')
                      }[option]}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="sortDir">{t('accounts.order')}</label>
                <PresentationSelect id="sortDir" value={sort.sortDir} onChange={(e) => setSort((prev) => ({ ...prev, sortDir: e.target.value }))}>
                  {sortDirOptions.map((option) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option} value={option}>
                      {{ desc: t('accounts.descending'), asc: t('accounts.ascending') }[option]}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.5rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="page">{t('accounts.page')}</label>
                  <input id="page" type="number" min={0} value={page} onChange={(e) => setPage(Number(e.target.value))} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="size">{t('accounts.size')}</label>
                  <input id="size" type="number" min={1} value={size} onChange={(e) => setSize(Number(e.target.value))} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label>{t('accounts.navigate')}</label>
                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                    <button type="button" className="btn-neutral" disabled={loading || !canGoPrevious} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                      ←
                    </button>
                    <button type="button" className="btn-neutral" disabled={loading || !canGoNext} onClick={() => setPage((p) => p + 1)}>
                      →
                    </button>
                    <span style={{ color: 'var(--muted)', fontSize: '13px' }}>{t('accounts.page')} {page + 1}</span>
                  </div>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" onClick={applyFilters} disabled={loading} className="btn-primary">
                {loading ? t('accounts.applying') : t('accounts.applyFilters')}
              </button>
              <button type="button" onClick={resetFilters} disabled={loading} className="btn-neutral">
                {t('savings.groups.reset')}
              </button>
              <span style={{ color: 'var(--muted)', fontSize: '13px' }}>{t('accounts.filtersQueryHelp')}</span>
            </div>
          </>
        )}

        {activeFilterChips.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            {activeFilterChips.map((chip) => (
              <FilterChip
                key={chip.key}
                label={chip.label}
                onClear={() => {
                  const next = { ...appliedFilters, [chip.key]: '' };
                  setAppliedFilters(next);
                  setFilters((p) => ({ ...p, [chip.key]: '' }));
                }}
              />
            ))}
          </div>
        )}
      </div>

      {error && <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>{error}</div>}
      {info && <div className="card" style={{ color: '#15803d', fontWeight: 700 }}>{info}</div>}
      <div className="card" style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <Badge>Total accounts: {typeof pageMeta.totalElements === 'number' ? pageMeta.totalElements.toLocaleString() : '—'}</Badge>
        <Badge>{t('accounts.visibleRows')}: {rows.length}</Badge>
        <Badge>{t('accounts.blacklistedVisible')}: {blacklistedCount}</Badge>
        <Badge>Referred: {referredCount}</Badge>
        <Badge>{t('accounts.activeSort')}: {appliedSortLabel}</Badge>
        <span style={{ color: 'var(--muted)', fontSize: '13px' }}>{t('accounts.blacklistedFilterHint')}</span>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        page={page}
        pageSize={size}
        totalPages={pageMeta.totalPages}
        totalElements={pageMeta.totalElements}
        showTotals
        onPageChange={setPage}
        canPrev={canGoPrevious}
        canNext={canGoNext}
        rowStyle={(row) =>
          row?.blacklisted
            ? {
                background: 'rgba(239, 68, 68, 0.06)'
              }
            : undefined
        }
        emptyLabel={t('accounts.noAccounts')}
      />

      {showDetail && (
        <Modal
          title={`Account ${accountView?.accountReference || accountView?.accountNumber || selected?.accountReference || selected?.id}`}
          onClose={() => setShowDetail(false)}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <NonRegulatorContent><button
                type="button"
                onClick={() => {
                  setCreditError(null);
                  setCreditAmount('');
                  setCreditCurrency(defaultFiatWalletCurrency(fiatWallets));
                  setCreditNote('');
                  setCreditAction('MANUAL_ADJUSTMENT');
                  setShowCredit(true);
                }}
                className="btn-success"
              >
                {t('accounts.creditWallet')}
              </button></NonRegulatorContent>
              <NonRegulatorContent><button
                type="button"
                onClick={() => {
                  setDebitError(null);
                  setDebitAmount('');
                  setDebitCurrency(defaultFiatWalletCurrency(fiatWallets));
                  setDebitNote('');
                  setDebitAction('MANUAL_ADJUSTMENT');
                  setShowDebit(true);
                }}
                className="btn-danger"
              >
                {t('accounts.debitWallet')}
              </button></NonRegulatorContent>
              <button
                type="button"
                onClick={() => {
                  setBlacklistError(null);
                  setBlacklistReason('');
                  setShowBlacklistModal(true);
                }}
                className="btn-danger"
                disabled={Boolean(accountView?.blacklisted)}
                title={accountView?.blacklisted ? t('accounts.accountAlreadyBlacklisted') : t('accounts.addAccountToBlacklist')}
              >
                {t('accounts.blacklistAccount')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setBlacklistError(null);
                  setShowUnblacklistModal(true);
                }}
                className="btn-neutral"
                disabled={!accountView?.blacklisted}
                title={accountView?.blacklisted ? t('accounts.restoreAccountAccess') : t('accounts.accountNotBlacklisted')}
              >
                {t('accounts.removeFromBlacklist')}
              </button>
              <button
                type="button"
                onClick={() => loadAccountDetail({ accountId: selected?.id, accountReference: selected?.accountReference })}
                className="btn-neutral"
                disabled={detailLoading}
              >
                {detailLoading ? t('common.refreshing') : t('common.refresh')}
              </button>
              <button type="button" onClick={runAmlCheck} className="btn-neutral" disabled={amlLoading}>
                {amlLoading ? t('accounts.runningAml') : t('accounts.runAmlCheck')}
              </button>
              <span style={{ color: 'var(--muted)', fontSize: '13px' }}>
                {detailLoading ? t('accounts.loadingLatestAccountData') : ' '}
              </span>
            </div>

            {(amlError || amlResult) && (
              <div
                className="card"
                style={{
                  border: amlError ? '1px solid #fecaca' : amlResult?.blackListed ? '1px solid #fecaca' : '1px solid #bbf7d0',
                  background: amlError ? '#fef2f2' : amlResult?.blackListed ? '#fef2f2' : '#f0fdf4'
                }}
              >
                {amlError ? (
                  <div style={{ color: '#991b1b', fontWeight: 700 }}>{amlError}</div>
                ) : (
                  <div style={{ display: 'grid', gap: '0.35rem' }}>
                    <div style={{ fontWeight: 800, color: amlResult?.blackListed ? '#991b1b' : '#166534' }}>
                      {t('accounts.amlResult')}: {amlResult?.blackListed ? t('accounts.blacklistedState') : t('accounts.clearState')}
                    </div>
                    <div style={{ color: 'var(--text)' }}>{amlResult?.message || t('accounts.noProviderMessage')}</div>
                    {amlResult?.checkedAt ? (
                      <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                        {t('accounts.checked')}: {new Date(amlResult.checkedAt).toLocaleString()}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            )}

            {accountView?.blacklisted && (
              <div className="card" style={{ border: '1px solid #fecaca', background: '#fef2f2', color: '#991b1b', fontWeight: 700 }}>
                {t('accounts.accountBlacklistedNotice')}
              </div>
            )}

            <DetailGrid
              rows={[
                { label: 'Account ID', value: selected?.id },
                { label: 'Account reference', value: accountView?.accountReference || selected?.accountReference },
                { label: t('accounts.user'), value: selected?.userName || selected?.username || accountView?.username },
                { label: 'Country', value: selected?.countryName || selected?.countryCode || accountView?.countryCode || '—' },
                { label: t('accounts.kycStatus'), value: accountView?.kycStatus ?? selected?.kycStatus },
                { label: t('accounts.kycLevel'), value: accountView?.kycLevel ?? selected?.kycLevel },
                { label: t('accounts.blacklisted'), value: renderBlacklistBadge(accountView?.blacklisted ?? selected?.blacklisted) },
                { label: t('accounts.balance'), value: accountView?.balance ?? selected?.balance },
                { label: 'USD fiat wallet', value: usdWallet ? formatWalletAmount(usdWallet.balance, 'USD') : formatWalletAmount(accountView?.balance ?? selected?.balance, 'USD') },
                {
                  label: t('accounts.amountOwed'),
                  value: formatAmount(
                    accountView?.owedLoansAmount ??
                    selected?.owedLoansAmount ??
                    accountView?.owedLoans ??
                    selected?.owedLoans ??
                    pickOwedLoans(accountView) ??
                    pickOwedLoans(selected)
                  )
                },
                { label: t('accounts.previousDebt'), value: formatAmount(accountView?.previousDebt ?? selected?.previousDebt) },
                { label: t('accounts.eligibleLoan'), value: accountView?.eligibleLoanAmount ?? selected?.eligibleLoanAmount }
              ]}
            />

            <NonRegulatorContent><div className="card" style={{ padding: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <div style={{ fontWeight: 800 }}>{t('accounts.customKycCaps')}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                    {t('accounts.customKycCapsHelp')}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => loadCustomPricing(selected?.id)} disabled={customPricingLoading}>
                    {customPricingLoading ? t('common.refreshing') : t('accounts.reload')}
                  </button>
                  {(customPricingMissing || !customPricing) && (
                    <button type="button" className="btn-primary btn-sm" onClick={() => openPricingForm({ extraLoanEligibilityAmount: 0 })}>
                      {t('accounts.addCustomKycCaps')}
                    </button>
                  )}
                  {customPricing && (
                    <>
                      <button type="button" className="btn-primary btn-sm" onClick={() => openPricingForm(customPricing)}>
                        {t('accounts.edit')}
                      </button>
                      <button type="button" className="btn-danger btn-sm" onClick={() => setShowPricingRemove(true)} disabled={pricingRemoving}>
                        {t('accounts.remove')}
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div style={{ marginTop: '0.75rem' }}>
                {customPricingLoading && <div style={{ color: 'var(--muted)' }}>{t('accounts.loadingCustomKycCaps')}</div>}
                {!customPricingLoading && (customPricingMissing || !customPricing) && (
                  <div style={{ color: 'var(--muted)' }}>{t('accounts.noCustomKycCaps')}</div>
                )}
                {!customPricingLoading && customPricing && (
                  <DetailGrid
                    rows={[
                      { label: 'Extra loan eligibility', value: customPricing.extraLoanEligibilityAmount },
                      { label: 'Max collection', value: customPricing.maxCollectionAmount ?? 'Default' },
                      { label: 'Max payout', value: customPricing.maxPayoutAmount ?? 'Default' },
                      {
                        label: 'Send crypto minimum',
                        value:
                          customPricing.sendCryptoMinimumUsd !== null && customPricing.sendCryptoMinimumUsd !== undefined
                            ? formatUsdAmount(customPricing.sendCryptoMinimumUsd)
                            : 'Use global wallet policy minimum'
                      },
                      {
                        label: 'Transactions count toward loan eligibility',
                        value:
                          customPricing.transactionsEligibleForLoanEligibility === true
                            ? 'Yes'
                            : customPricing.transactionsEligibleForLoanEligibility === false
                              ? 'No'
                              : 'Inherit global default'
                      },
                      {
                        label: 'Bridgecard cardholder registration',
                        value: bridgecardRegistrationModeLabel(customPricing.bridgecardCardholderRegistrationMode)
                      },
                      {
                        label: 'Payment request wallet settlement',
                        value:
                          customPricing.paymentRequestWalletSettlementCurrencyMode === 'REQUEST_CURRENCY'
                            ? 'Request currency'
                            : customPricing.paymentRequestWalletSettlementCurrencyMode === 'PAYER_CURRENCY'
                              ? 'Payer currency'
                              : 'Use global policy'
                      },
                      { label: 'Note', value: customPricing.note ?? '—' },
                      { label: 'Updated', value: customPricing.updatedAt ? formatDateTime(customPricing.updatedAt) : '—' }
                    ]}
                  />
                )}

                <div style={{ marginTop: '0.85rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <div style={{ fontWeight: 800 }}>{t('accounts.effectiveCaps')}</div>
                    <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                      KYC level: {accountView?.kycLevel ?? selected?.kycLevel ?? '—'} {kycCapLoading ? `• ${t('accounts.loadingKycCaps')}` : ''}
                    </div>
                  </div>

                  {kycCap && (
                    <div style={{ overflowX: 'auto', marginTop: '0.5rem' }}>
                      <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '520px' }}>
                        <thead>
                          <tr>
                            {[t('accounts.limit'), t('accounts.baseKyc'), t('accounts.overrideCustom'), t('accounts.effective')].map((label) => (
                              <RegulatorField field={label} key={label}><th key={label} style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                                {label}
                              </th></RegulatorField>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(() => {
                            const eligibleLoanEffective = accountView?.eligibleLoanAmount ?? selected?.eligibleLoanAmount ?? null;
                            const extraLoan = customPricing?.extraLoanEligibilityAmount ?? 0;
                            const eligibleLoanBase =
                              Number.isFinite(Number(eligibleLoanEffective)) && Number.isFinite(Number(extraLoan))
                                ? Math.max(0, Number(eligibleLoanEffective) - Number(extraLoan))
                                : null;

                            const kycCollection = kycCap?.maxCollectionAmount ?? null;
                            const overrideCollection = customPricing?.maxCollectionAmount ?? null;
                            const effectiveCollection = (customPricing?.maxCollectionAmount ?? kycCollection) ?? null;

                            const kycPayout = kycCap?.maxPayoutAmount ?? null;
                            const overridePayout = customPricing?.maxPayoutAmount ?? null;
                            const effectivePayout = (customPricing?.maxPayoutAmount ?? kycPayout) ?? null;

                            const rows = [
                              {
                                label: t('accounts.loanEligibilityComputed'),
                                base: eligibleLoanBase,
                                override: extraLoan,
                                effective: eligibleLoanEffective
                              },
                              {
                                label: t('accounts.maxCollectionDeposit'),
                                base: kycCollection,
                                override: overrideCollection,
                                effective: effectiveCollection
                              },
                              {
                                label: t('accounts.maxPayoutWithdrawal'),
                                base: kycPayout,
                                override: overridePayout,
                                effective: effectivePayout
                              }
                            ];

                            const fmt = (v, { empty = '—', defaultLabel = t('accounts.default') } = {}) => {
                              if (v === null || v === undefined) return empty;
                              if (v === defaultLabel) return defaultLabel;
                              return String(v);
                            };

                            return rows.map((row) => (
                              <RegulatorRecord record={row} key={row.label}><tr key={row.label} style={{ borderBottom: '1px solid var(--border)' }}>
                                <td style={{ padding: '0.5rem', fontWeight: 700 }}>{row.label}</td>
                                <td style={{ padding: '0.5rem' }}>{fmt(row.base)}</td>
                                <td style={{ padding: '0.5rem' }}>{fmt(row.override, { empty: t('accounts.none') })}</td>
                                <td style={{ padding: '0.5rem' }}>{fmt(row.effective)}</td>
                              </tr></RegulatorRecord>
                            ));
                          })()}
                        </tbody>
                      </ResponsiveTable>
                      <div style={{ marginTop: '0.4rem', color: 'var(--muted)', fontSize: '12px' }}>
                        Loan eligibility uses the computed `eligibleLoanAmount` from the account record; the “Override” column uses `extraLoanEligibilityAmount` from custom KYC caps when available.
                      </div>
                    </div>
                  )}

                  {!kycCapLoading && !kycCap && (
                    <div style={{ marginTop: '0.5rem', color: 'var(--muted)', fontSize: '13px' }}>
                      No KYC cap found for this KYC level; effective limits may be unknown.
                    </div>
                  )}
                </div>

                {pricingError && <div style={{ marginTop: '0.6rem', color: '#b91c1c', fontWeight: 700 }}>{pricingError}</div>}
              </div>
            </div></NonRegulatorContent>

            <div className="card" style={{ padding: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <div style={{ fontWeight: 800 }}>{t('accounts.customFeeOverrides')}</div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              {t('accounts.customFeeOverridesHelp')}
            </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => loadFeeConfigs(selected?.id)} disabled={feeConfigsLoading}>
                    {feeConfigsLoading ? t('common.refreshing') : t('accounts.reload')}
                  </button>
                  <button type="button" className="btn-primary btn-sm" onClick={() => { resetFeeForm(); setShowFeeForm(true); }}>
                    {t('accounts.addOverride')}
                  </button>
                </div>
              </div>

              <div style={{ marginTop: '0.75rem' }}>
                {feeConfigsError && <div style={{ color: '#b91c1c', fontWeight: 700, marginBottom: '0.4rem' }}>{feeConfigsError}</div>}
                {feeConfigsLoading && <div style={{ color: 'var(--muted)' }}>{t('accounts.loadingFeeOverrides')}</div>}
                {!feeConfigsLoading && feeConfigs.length === 0 && <div style={{ color: 'var(--muted)' }}>{t('accounts.noFeeOverrides')}</div>}
                {!feeConfigsLoading && feeConfigs.length > 0 && (
                  <div style={{ overflowX: 'auto' }}>
                    <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '720px' }}>
                      <thead>
                        <tr>
                            {[t('common.action'), t('common.service'), 'PMPP', t('common.country'), t('accounts.providerFeePct'), t('accounts.providerFeeFlat'), t('accounts.ourFeePct'), t('accounts.ourFeeFlat'), t('accounts.feeMode'), t('common.updated'), ''].map((h) => (
                            <RegulatorField field={h} key={h}><th key={h} style={{ textAlign: 'left', padding: '0.45rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                              {h}
                            </th></RegulatorField>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {feeConfigs.map((fee) => (
                          <RegulatorRecord record={fee} key={fee.id}><tr key={fee.id} style={{ borderBottom: '1px solid var(--border)' }}>
                            <td style={{ padding: '0.45rem' }}>{fee.action}</td>
                            <td style={{ padding: '0.45rem' }}>{fee.service || '—'}</td>
                            <td style={{ padding: '0.45rem' }}>
                              {fee.paymentMethodPaymentProviderId
                                ? (() => {
                                    const match = pmps.find((p) => String(p.id) === String(fee.paymentMethodPaymentProviderId));
                                    if (match) {
                                      return `${paymentMethodRouteAdminLabel(match)} → ${match.paymentProviderName || 'Provider'}`;
                                    }
                                    return fee.paymentMethodPaymentProviderId;
                                  })()
                                : '—'}
                            </td>
                            <td style={{ padding: '0.45rem' }}>{fee.countryId ?? '—'}</td>
                            <td style={{ padding: '0.45rem' }}>{fee.providerFeePercentage}</td>
                            <td style={{ padding: '0.45rem' }}>{fee.providerFlatFee}</td>
                            <td style={{ padding: '0.45rem' }}>{fee.ourFeePercentage}</td>
                            <td style={{ padding: '0.45rem' }}>{fee.ourFlatFee}</td>
                            <td style={{ padding: '0.45rem' }}>
                              {String(fee.feeApplicationMode || '').toUpperCase() === 'INCLUSIVE'
                                  ? t('accounts.recipientPays')
                                : String(fee.feeApplicationMode || '').toUpperCase() === 'EXCLUSIVE'
                                  ? t('accounts.senderPays')
                                  : t('accounts.useInheritedDefault')}
                            </td>
                            <td style={{ padding: '0.45rem' }}>{fee.updatedAt ? formatDateTime(fee.updatedAt) : '—'}</td>
                            <td className="data-table__cell--actions" style={{ padding: '0.45rem' }}><TableActions>
                              <button type="button" className="btn-neutral btn-sm" onClick={() => openFeeForm(fee)}>
                                {t('accounts.edit')}
                              </button>
                              <button type="button" className="btn-danger btn-sm" onClick={() => deleteFee(fee)}>
                                {t('featureFlags.delete')}
                              </button>
                            </TableActions></td>
                          </tr></RegulatorRecord>
                        ))}
                      </tbody>
                    </ResponsiveTable>
                  </div>
                )}
              </div>
            </div>

            {txView?.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ fontWeight: 700 }}>{t('accounts.recentTransaction')}</div>
                <div style={{ overflowX: 'auto' }}>
                  <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        {[t('common.created'), t('accounts.reference'), t('common.status'), t('common.service'), t('common.action'), t('common.amount')].map((label) => (
                          <RegulatorField field={label} key={label}><th key={label} style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid #e5e7eb', color: '#6b7280' }}>
                            {label}
                          </th></RegulatorField>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {txView.map((txn) => (
                        <RegulatorRecord record={txn} key={txn.transactionId || txn.id || txn.reference}><tr key={txn.transactionId || txn.id || txn.reference} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.5rem' }}>{formatDateTime(txn.createdAt)}</td>
                          <td style={{ padding: '0.5rem' }}>{txn.reference}</td>
                          <td style={{ padding: '0.5rem' }}>{renderStatusBadge(txn.status)}</td>
                          <td style={{ padding: '0.5rem' }}>{txn.service}</td>
                          <td style={{ padding: '0.5rem' }}>{txn.action}</td>
                          <td style={{ padding: '0.5rem' }}>
                            {txn.amount} {txn.currency || ''}
                          </td>
                        </tr></RegulatorRecord>
                      ))}
                    </tbody>
                  </ResponsiveTable>
                </div>
              </div>
            )}

            {fiatWallets.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <NonRegulatorContent><div style={{ fontWeight: 700 }}>Fiat wallets</div></NonRegulatorContent>
                <NonRegulatorContent><div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                  Full fiat wallet balances from `fiatWallets`. The legacy balance above remains the USD wallet balance for backward compatibility.
                </div></NonRegulatorContent>
                <div style={{ overflowX: 'auto' }}>
                  <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        {['ID', 'Currency', 'Name', 'Balance', 'Enabled', 'Legacy backed', 'Actions'].map((label) => (
                          <RegulatorField field={label} key={label}><th key={label} style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid #e5e7eb', color: '#6b7280' }}>
                            {label}
                          </th></RegulatorField>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {fiatWallets.map((wallet) => (
                        <RegulatorRecord record={wallet} key={`${wallet.id || wallet.currency}-${wallet.currency}`}><tr key={`${wallet.id || wallet.currency}-${wallet.currency}`} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.5rem' }}>{wallet.id ?? '—'}</td>
                          <td style={{ padding: '0.5rem' }}><Badge>{wallet.currency}</Badge></td>
                          <td style={{ padding: '0.5rem' }}>{wallet.displayName || '—'}</td>
                          <RegulatorField field="balance"><td style={{ padding: '0.5rem', fontWeight: 800 }}>{formatWalletAmount(wallet.balance, wallet.currency)}</td></RegulatorField>
                          <RegulatorField field="walletEnabled"><td style={{ padding: '0.5rem' }}>{wallet.walletEnabled ? 'Yes' : 'No'}</td></RegulatorField>
                          <RegulatorField field="legacyBalanceBacked"><td style={{ padding: '0.5rem' }}>{wallet.legacyBalanceBacked ? 'Yes' : 'No'}</td></RegulatorField>
                          <td style={{ padding: '0.5rem' }}>
                            {wallet.id ? (
                              <Link href={`/dashboard/accounts/balance-activities?fiatWalletId=${encodeURIComponent(wallet.id)}`} className="btn-neutral">
                                Ledger
                              </Link>
                            ) : '—'}
                          </td>
                        </tr></RegulatorRecord>
                      ))}
                    </tbody>
                  </ResponsiveTable>
                </div>
              </div>
            )}

            {selected?.cryptoWallets?.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <NonRegulatorContent><div style={{ fontWeight: 700 }}>{t('accounts.cryptoWallets')}</div></NonRegulatorContent>
                {(() => {
                  const totals = (selected?.cryptoWallets || []).reduce((acc, w) => {
                    if (!w || w.balance === undefined || w.balance === null || !w.currency) return acc;
                    const num = Number(w.balance);
                    if (Number.isNaN(num)) return acc;
                    acc[w.currency] = (acc[w.currency] || 0) + num;
                    return acc;
                  }, {});
                  const entries = Object.entries(totals);
                  if (entries.length === 0) return null;
                  return (
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
                      <span style={{ color: 'var(--muted)', fontSize: '13px' }}>{t('accounts.totalsByCurrency')}</span>
                      {entries.map(([cur, amt]) => (
                        <Badge key={cur}>
                          {amt} {cur}
                        </Badge>
                      ))}
                    </div>
                  );
                })()}
                <div style={{ overflowX: 'auto' }}>
                  <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        {['ID', t('accounts.product'), t('accounts.network'), t('accounts.balance')].map((label) => (
                          <RegulatorField field={label} key={label}><th key={label} style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid #e5e7eb', color: '#6b7280' }}>
                            {label}
                          </th></RegulatorField>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {selected.cryptoWallets.map((wallet) => (
                        <RegulatorRecord record={wallet} key={wallet.id}><tr key={wallet.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.5rem' }}>{wallet.id}</td>
                          <td style={{ padding: '0.5rem' }}>{wallet.productName}</td>
                          <td style={{ padding: '0.5rem' }}>
                            <Badge>{wallet.networkDisplayName || wallet.networkName || 'Network'}</Badge>
                          </td>
                          <RegulatorField field="balance"><td style={{ padding: '0.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <span>{wallet.balance}</span>
                              {wallet.currency && <Badge>{wallet.currency}</Badge>}
                            </div>
                          </td></RegulatorField>
                        </tr></RegulatorRecord>
                      ))}
                    </tbody>
                  </ResponsiveTable>
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {showBlacklistModal && (
        <Modal title={t('accounts.blacklistAccount')} onClose={() => (!blacklistLoading ? setShowBlacklistModal(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)' }}>
              Add <span style={{ fontWeight: 800 }}>{selected?.userName || selected?.username || 'this user'}</span> to the blacklist. Blocked accounts cannot transact.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="blacklistReason">{t('accounts.reasonRequired')}</label>
              <input
                id="blacklistReason"
                value={blacklistReason}
                onChange={(e) => setBlacklistReason(e.target.value)}
                placeholder="e.g. Chargeback risk or fraud investigation"
              />
            </div>
            {blacklistError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{blacklistError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" disabled={blacklistLoading} onClick={() => setShowBlacklistModal(false)}>
                {t('accounts.cancel')}
              </button>
              <button type="button" className="btn-danger" disabled={blacklistLoading} onClick={submitBlacklist}>
                {blacklistLoading ? 'Blacklisting…' : t('accounts.confirmBlacklist')}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showUnblacklistModal && (
        <Modal title={t('accounts.removeBlacklistRestore')} onClose={() => (!blacklistLoading ? setShowUnblacklistModal(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ fontWeight: 700 }}>
              {t('accounts.allowAccountTransact', { account: selected?.accountReference || selected?.id })}
            </div>
            <div style={{ color: 'var(--muted)' }}>{t('accounts.safeToRepeat')}</div>
            {blacklistError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{blacklistError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" disabled={blacklistLoading} onClick={() => setShowUnblacklistModal(false)}>
                {t('accounts.cancel')}
              </button>
              <button type="button" className="btn-primary" disabled={blacklistLoading} onClick={submitUnblacklist}>
                {blacklistLoading ? t('accounts.updating') : t('accounts.removeBlacklistRestore')}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showCredit && (
        <NonRegulatorContent><Modal title={t('accounts.creditWallet')} onClose={() => (!creditLoading ? setShowCredit(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)' }}>
              {t('accounts.creditingAccount', { account: accountView?.accountReference || selected?.accountReference || selected?.id })}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="creditAction">{t('common.action')}</label>
                <PresentationSelect id="creditAction" value={creditAction} onChange={(e) => setCreditAction(e.target.value)}>
                  <option value="MANUAL_ADJUSTMENT">{t('accounts.manualAdjustment')}</option>
                  <option value="BONUS">{t('accounts.bonus')}</option>
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="creditAmount">{t('accounts.amountLabel')}</label>
                <input
                  id="creditAmount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={creditAmount}
                  onChange={(e) => setCreditAmount(e.target.value)}
                  placeholder="25.50"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="creditCurrency">Wallet currency</label>
                <PresentationSelect id="creditCurrency" value={creditCurrency} onChange={(e) => setCreditCurrency(e.target.value)}>
                  <option value="">Select wallet currency</option>
                  {walletCurrencyOptions.map((code) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(code)} key={code} value={code}>{code}</option>
                  ))}
                </PresentationSelect>
                <span style={{ color: 'var(--muted)', fontSize: '12px' }}>This selects the fiat wallet to credit.</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="creditNote">{t('common.note')} (optional)</label>
                <input id="creditNote" value={creditNote} onChange={(e) => setCreditNote(e.target.value)} placeholder={t('accounts.optionalNoteReceipt')} />
              </div>
            </div>
            {creditError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{creditError}</div>}
            <div className="modal-actions">
              <button type="button" onClick={() => setShowCredit(false)} className="btn-neutral" disabled={creditLoading}>
                {t('accounts.cancel')}
              </button>
              <button type="button" onClick={submitCredit} className="btn-success" disabled={creditLoading}>
                {creditLoading ? t('accounts.crediting') : t('accounts.creditWallet')}
              </button>
            </div>
          </div>
        </Modal></NonRegulatorContent>
      )}

      {showDebit && (
        <NonRegulatorContent><Modal title={t('accounts.debitWallet')} onClose={() => (!debitLoading ? setShowDebit(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)' }}>
              {t('accounts.debitingAccount', { account: accountView?.accountReference || selected?.accountReference || selected?.id })}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="debitAction">{t('common.action')}</label>
                <PresentationSelect id="debitAction" value={debitAction} onChange={(e) => setDebitAction(e.target.value)}>
                  <option value="MANUAL_ADJUSTMENT">{t('accounts.manualAdjustment')}</option>
                  <option value="WITHDRAW_FROM_WALLET">Withdraw from wallet</option>
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="debitAmount">{t('accounts.amountLabel')}</label>
                <input
                  id="debitAmount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={debitAmount}
                  onChange={(e) => setDebitAmount(e.target.value)}
                  placeholder="25.50"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="debitCurrency">Wallet currency</label>
                <PresentationSelect id="debitCurrency" value={debitCurrency} onChange={(e) => setDebitCurrency(e.target.value)}>
                  <option value="">Select wallet currency</option>
                  {walletCurrencyOptions.map((code) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(code)} key={code} value={code}>{code}</option>
                  ))}
                </PresentationSelect>
                <span style={{ color: 'var(--muted)', fontSize: '12px' }}>This selects the fiat wallet to debit.</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="debitNote">{t('common.note')} (optional)</label>
                <input id="debitNote" value={debitNote} onChange={(e) => setDebitNote(e.target.value)} placeholder={t('accounts.optionalNoteUser')} />
              </div>
            </div>
            {debitError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{debitError}</div>}
            <div className="modal-actions">
              <button type="button" onClick={() => setShowDebit(false)} className="btn-neutral" disabled={debitLoading}>
                {t('accounts.cancel')}
              </button>
              <button type="button" onClick={submitDebit} className="btn-danger" disabled={debitLoading}>
                {debitLoading ? t('accounts.debiting') : t('accounts.debitWallet')}
              </button>
            </div>
          </div>
        </Modal></NonRegulatorContent>
      )}

      {showFeeForm && (
        <Modal title={feeFormId ? t('accounts.editFeeOverride') : t('accounts.addFeeOverride')} onClose={() => (!feeSaving ? setShowFeeForm(false) : null)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {feeConfigsError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{feeConfigsError}</div>}
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              {t('accounts.feeOverrideHelp1')}
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              {t('accounts.feeOverrideHelp2')}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeService">{t('common.service')}</label>
                <PresentationSelect id="feeService" value={feeService} onChange={(e) => setFeeService(e.target.value)}>
                  <option value="">{t('accounts.noneOption')}</option>
                  {['WALLET', 'BILL_PAYMENTS', 'LENDING', 'CARD', 'CRYPTO', 'COMMERCE', 'PAYMENT_REQUEST', 'E_SIM', 'AIRTIME_AND_DATA', 'OTHER'].map((svc) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(svc)} key={svc} value={svc}>
                      {svc}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeAction">{t('common.action')} *</label>
                <PresentationSelect id="feeAction" value={feeAction} onChange={(e) => setFeeAction(e.target.value)}>
                  <option value="">{t('accounts.selectAction')}</option>
                  {actionOptions.map((act) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(act)} key={act} value={act}>
                      {act}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feePmpId">{t('common.paymentMethod')} / {t('common.paymentProvider')}</label>
                <CatalogSelect kind="payment-route" records={pmps} countries={countries} id="feePmpId" value={feePmpId} onChange={(e) => setFeePmpId(e.target.value)}>
                  <option value="">{t('accounts.accountWide')}</option>
                  {pmps.map((p) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(p)} key={p.id} value={p.id}>
                      {paymentMethodRouteAdminLabel(p) + ' → ' + (p.paymentProviderName || 'Provider')}
                    </option>
                  ))}
                </CatalogSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeCountryId">{t('accounts.countryOptional')}</label>
                <CountrySelect records={countries} id="feeCountryId" value={feeCountryId} onChange={(e) => setFeeCountryId(e.target.value)}>
                  <option value="">{t('common.any')}</option>
                  {countries.map((c) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(c)} key={c.id} value={c.id}>
                      {c.name} {c.alpha2Code ? `(${c.alpha2Code})` : ''}
                    </option>
                  ))}
                </CountrySelect>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeProviderPct">{t('accounts.providerFeePct')}</label>
                <input id="feeProviderPct" type="number" step="0.01" value={feeProviderPct} onChange={(e) => setFeeProviderPct(e.target.value)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeProviderFlat">{t('accounts.providerFeeFlat')}</label>
                <input id="feeProviderFlat" type="number" step="0.01" value={feeProviderFlat} onChange={(e) => setFeeProviderFlat(e.target.value)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeOurPct">{t('accounts.ourFeePct')}</label>
                <input id="feeOurPct" type="number" step="0.01" value={feeOurPct} onChange={(e) => setFeeOurPct(e.target.value)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeOurFlat">{t('accounts.ourFeeFlat')}</label>
                <input id="feeOurFlat" type="number" step="0.01" value={feeOurFlat} onChange={(e) => setFeeOurFlat(e.target.value)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeApplicationMode">{t('accounts.feeChargingMode')}</label>
                <PresentationSelect id="feeApplicationMode" value={feeApplicationMode} onChange={(e) => setFeeApplicationMode(e.target.value)}>
                  <option value="">{t('accounts.useInheritedDefault')}</option>
                  <option value="EXCLUSIVE">{t('accounts.senderPays')} (EXCLUSIVE)</option>
                  <option value="INCLUSIVE">{t('accounts.recipientPays')} (INCLUSIVE)</option>
                </PresentationSelect>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  {t('accounts.feeHelp1')}
                </div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  {t('accounts.feeHelp2')}
                </div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  {t('accounts.feeHelp3')}
                </div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  {t('accounts.feeHelp4')}
                </div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  {t('accounts.feeHelp5')}
                </div>
              </div>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => { if (!feeSaving) { resetFeeForm(); setShowFeeForm(false); } }} disabled={feeSaving}>
                {t('accounts.cancel')}
              </button>
              <button type="button" className="btn-primary" onClick={submitFeeForm} disabled={feeSaving}>
                {feeSaving ? t('savings.personal.saving') : feeFormId ? t('savings.personal.save') : t('accounts.addOverride')}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showPricingForm && (
        <NonRegulatorContent><Modal title={customPricing ? t('accounts.editCustomKycCapsTitle') : t('accounts.addCustomKycCapsTitle')} onClose={() => (!pricingSaving ? setShowPricingForm(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="extraLoanEligibilityAmount">{t('accounts.extraLoanEligibility')}</label>
                <input
                  id="extraLoanEligibilityAmount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={pricingExtraLoan}
                  onChange={(e) => setPricingExtraLoan(e.target.value)}
                  placeholder="200.00"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="maxCollectionAmount">{t('accounts.maxCollectionOptional')}</label>
                <input
                  id="maxCollectionAmount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={pricingMaxCollection}
                  onChange={(e) => setPricingMaxCollection(e.target.value)}
                  placeholder="500.00"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="maxPayoutAmount">{t('accounts.maxPayoutOptional')}</label>
                <input
                  id="maxPayoutAmount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={pricingMaxPayout}
                  onChange={(e) => setPricingMaxPayout(e.target.value)}
                  placeholder="300.00"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="sendCryptoMinimumUsd">Send crypto minimum (USD, optional)</label>
                <input
                  id="sendCryptoMinimumUsd"
                  type="number"
                  min="0"
                  step="0.01"
                  value={pricingSendCryptoMinimum}
                  onChange={(e) => setPricingSendCryptoMinimum(e.target.value)}
                  placeholder="Use global wallet policy minimum"
                />
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  Applies only to SEND_CRYPTO. Leave empty to inherit the global wallet policy minimum.
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="pricingNote">{t('common.note')} (optional)</label>
                <input id="pricingNote" value={pricingNote} onChange={(e) => setPricingNote(e.target.value)} placeholder="VIP customer" />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="pricingTransactionsEligible">Transactions count toward loan eligibility</label>
                <PresentationSelect
                  id="pricingTransactionsEligible"
                  value={pricingTransactionsEligible}
                  onChange={(e) => setPricingTransactionsEligible(e.target.value)}
                >
                  <option value="">Use global default</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="pricingBridgecardRegistrationMode">Bridgecard cardholder registration mode</label>
                <PresentationSelect
                  id="pricingBridgecardRegistrationMode"
                  value={pricingBridgecardRegistrationMode}
                  onChange={(e) => setPricingBridgecardRegistrationMode(e.target.value)}
                >
                  {bridgecardRegistrationModeOptions.map((option) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option.value || 'GLOBAL'} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </PresentationSelect>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  Choose how Bridgecard should register this specific user as a cardholder. Leave as Use global setting unless this user needs a different flow. Async registration allows Bridgecard manual review through callback. Synchronous registration attempts immediate verification and continues card ordering if successful.
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="pricingPaymentRequestSettlementMode">Payment request wallet settlement</label>
                <PresentationSelect
                  id="pricingPaymentRequestSettlementMode"
                  value={pricingPaymentRequestSettlementMode}
                  onChange={(e) => setPricingPaymentRequestSettlementMode(e.target.value)}
                >
                  <option value="">Use global policy</option>
                  <option value="REQUEST_CURRENCY">Request currency</option>
                  <option value="PAYER_CURRENCY">Payer currency</option>
                </PresentationSelect>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  Account override for wallet-funded payment request settlement currency.
                </div>
              </div>
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              This account override wins over bill-product defaults for future transactions. Leave it on global default to keep inherited behavior.
            </div>
            {pricingError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{pricingError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" disabled={pricingSaving} onClick={() => setShowPricingForm(false)}>
                {t('accounts.cancel')}
              </button>
              <button type="button" className="btn-primary" disabled={pricingSaving} onClick={submitPricing}>
                {pricingSaving ? t('savings.personal.saving') : t('savings.personal.save')}
              </button>
            </div>
          </div>
        </Modal></NonRegulatorContent>
      )}

      {showPricingRemove && (
        <NonRegulatorContent><Modal title="Remove custom KYC caps" onClose={() => (!pricingRemoving ? setShowPricingRemove(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ fontWeight: 700 }}>
              Remove custom KYC caps for account <span style={{ fontWeight: 900 }}>{accountView?.accountReference || selected?.accountReference || selected?.id}</span>?
            </div>
            <div style={{ color: 'var(--muted)' }}>
              This will revert to standard KYC caps/scoring rules for loan eligibility and deposit/withdrawal limits.
            </div>
            {pricingError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{pricingError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" disabled={pricingRemoving} onClick={() => setShowPricingRemove(false)}>
                Cancel
              </button>
              <button type="button" className="btn-danger" disabled={pricingRemoving} onClick={removePricing}>
                {pricingRemoving ? 'Removing…' : 'Confirm remove'}
              </button>
            </div>
          </div>
        </Modal></NonRegulatorContent>
      )}
    </div>
  );
}
const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
};

const formatAmount = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return String(value);
  return parsed.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const formatUsdAmount = (value) => {
  const formatted = formatAmount(value);
  return formatted === '—' ? formatted : `${formatted} USD`;
};
