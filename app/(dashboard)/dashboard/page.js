'use client';

import DateTimeFilter from '@/components/DateTimeFilter';
import { dateFilterMillis, assertDateFilterRange } from '@/lib/date-filters';

import { CountrySelect } from '@/components/CountrySelect';

import TableActions from '@/components/TableActions';

import ResponsiveTable from '@/components/ResponsiveTable';

import { CatalogSelect } from '@/components/CatalogSelect';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip, Legend } from 'recharts';
import { useRouter } from 'next/navigation';
import { useLocale } from '@/contexts/LocaleContext';
import { useAuth } from '@/contexts/AuthContext';
import { RegulatorOverview } from '@/components/RegulatorOverview';
import { regulatorDashboardFilterOptions, regulatorDashboardFilters, isReviewDashboardResponse } from '@/lib/regulator-dashboard';
import RevenueReportExport from '@/components/RevenueReportExport';
import { api } from '@/lib/api';
import { paymentMethodAdminLabel } from '@/lib/payment-method-labels';

const DISPLAY_LOCALE = 'en-US';

const formatNumber = (val) => {
  if (val === null || val === undefined) return '—';
  const num = Number(val);
  if (Number.isNaN(num)) return val;
  return num.toLocaleString(DISPLAY_LOCALE);
};

const formatCurrency = (val) => {
  if (val === null || val === undefined) return '—';
  const num = Number(val);
  if (Number.isNaN(num)) return val;
  return num.toLocaleString(DISPLAY_LOCALE, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const formatNativeCurrency = (value, currency) => {
  if (value === null || value === undefined) return '—';
  const number = Number(value);
  if (!Number.isFinite(number)) return `${value} ${currency || ''}`.trim();
  try {
    return new Intl.NumberFormat(DISPLAY_LOCALE, {
      style: 'currency',
      currency: currency || 'USD',
      maximumFractionDigits: 2
    }).format(number);
  } catch {
    return `${number.toLocaleString(DISPLAY_LOCALE)} ${currency || ''}`.trim();
  }
};

const formatRoundedNativeAmount = (value, currency, maximumFractionDigits = 2) => {
  if (value === null || value === undefined) return '—';
  const number = Number(value);
  if (!Number.isFinite(number)) return `${value} ${currency || ''}`.trim();
  const minimumVisibleValue = 10 ** -maximumFractionDigits;
  if (number !== 0 && Math.abs(number) < minimumVisibleValue) {
    return `${number < 0 ? '-' : ''}<${minimumVisibleValue.toLocaleString(DISPLAY_LOCALE, { maximumFractionDigits })} ${currency || ''}`.trim();
  }
  return `${number.toLocaleString(DISPLAY_LOCALE, { maximumFractionDigits })} ${currency || ''}`.trim();
};

const hasNonZeroAmount = (value) => Number.isFinite(Number(value)) && Number(value) !== 0;

const formatPercentage = (val) => {
  if (val === null || val === undefined) return '—';
  const num = Number(val);
  if (Number.isNaN(num)) return val;
  const fixed = num.toFixed(2).replace(/\.00$/, '');
  return `${fixed}%`;
};

const formatEnumLabel = (value) => {
  if (!value) return '—';
  const raw = String(value);
  const special = {
    E_SIM: 'eSIM',
    COMMERCE: 'Commerce',
    COMMERCE_CHECKOUT_PAYMENT: 'Checkout payment',
    CREATE_COMMERCE_STORE: 'Create commerce store',

    PAYMENT_REQUEST: 'Payment request',
    BILL_PAYMENTS: 'Bill payments',
    AIRTIME_AND_DATA: 'Airtime & data'
  };
  if (special[raw]) return special[raw];
  return raw
    .toLowerCase()
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(' ');
};

const getResellerCostValue = (row) => Number(row?.usdResellerCost ?? row?.resellerCost) || 0;
const getReferralCostValue = (row) => Number(row?.usdReferralCost ?? row?.referralCost) || 0;
const getFxMarginValue = (row) => Number(row?.usdFxMarginAmount ?? row?.usdFxMargin ?? row?.fxMargin ?? row?.fxMarginRevenue) || 0;
const getFeeValue = (row) => Number(row?.usdFee ?? row?.fee ?? row?.fees ?? row?.allFees) || 0;
const getCommissionValue = (row) => Number(row?.usdCommission ?? row?.commission) || 0;
const getInterestRevenueValue = (row) => Number(row?.usdInterestRevenue ?? row?.interestRevenue) || 0;
const getRevenueValue = (row) => {
  if (row?.usdRevenue !== undefined && row?.usdRevenue !== null) return Number(row.usdRevenue) || 0;
  if (row?.revenue !== undefined && row?.revenue !== null) return Number(row.revenue) || 0;
  return 0;
};
const getPaidRevenueValue = (row) => {
  if (row?.paidRevenue !== undefined && row?.paidRevenue !== null) return Number(row.paidRevenue) || 0;
  if (row?.usdPaidRevenue !== undefined && row?.usdPaidRevenue !== null) return Number(row.usdPaidRevenue) || 0;
  return 0;
};
const getUnpaidRevenueValue = (row) => {
  if (row?.unpaidRevenue !== undefined && row?.unpaidRevenue !== null) return Number(row.unpaidRevenue) || 0;
  if (row?.usdUnpaidRevenue !== undefined && row?.usdUnpaidRevenue !== null) return Number(row.usdUnpaidRevenue) || 0;
  return 0;
};
const getNetRevenueValue = (row) => getRevenueValue(row) - getReferralCostValue(row) - getResellerCostValue(row);
const CARD_TRANSACTION_ACTIONS = new Set(['FUND_CARD', 'WITHDRAW_FROM_CARD', 'CARD_ONLINE_TRANSACTION']);

const getCardTransactionsValue = (row, dashboardData) => {
  const actionRows = Array.isArray(dashboardData?.actions) ? dashboardData.actions : [];
  if (actionRows.length > 0) {
    return actionRows.reduce((sum, item) => {
      if (!CARD_TRANSACTION_ACTIONS.has(String(item?.action || '').toUpperCase())) return sum;
      return sum + (Number(item?.count) || 0);
    }, 0);
  }

  const candidates = [
    row?.cardTransactions,
    row?.cardsTransactions,
    row?.cardRelatedTransactions,
    row?.cardTransactionCount
  ];
  const match = candidates.find((value) => value !== undefined && value !== null);
  if (match === undefined) return null;
  const count = Number(match);
  return Number.isFinite(count) ? count : null;
};
const CURRENCY_METRIC_KEYS = new Set(['loanDisbursedVolume', 'loansOutstanding', 'loansOutstandingLate', 'loansOutstandingCurrent', 'loanPaidBackVolume', 'fxMargin']);
const formatMetricCardValue = (key, value) => (CURRENCY_METRIC_KEYS.has(key) ? formatCurrency(value) : formatNumber(value));

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(DISPLAY_LOCALE, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
};

const formatDuration = (ms) => {
  if (ms === null || ms === undefined || Number.isNaN(ms) || ms < 0) return '—';
  const minutes = Math.floor(ms / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
};

const formatInputDate = (date) => {
  if (!date || Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

const toMillis = (value, { endOfDay = false } = {}) => dateFilterMillis(value, { boundary: endOfDay ? 'end' : 'start' });

const serviceOptions = ['WALLET', 'BILL_PAYMENTS', 'LENDING', 'CARD', 'CRYPTO', 'COMMERCE', 'PAYMENT_REQUEST', 'E_SIM', 'AIRTIME_AND_DATA', 'OTHER'];
const actionOptions = [
  'BUY_CARD',
  'BUY_CRYPTO',
  'CONVERT_FIAT',
  'BUY_GIFT_CARD',
  'E_SIM_PURCHASE',
  'E_SIM_TOPUP',
  'FUND_CARD',
  'FUND_WALLET',
  'INTER_TRANSFER',
  'LOAN_DISBURSEMENT',
  'LOAN_REQUEST',
  'CARD_PAYMENT_REVERSAL',
  'CARD_ONLINE_PAYMENT',
  'PAY_BILL',
  'PAY_ELECTRICITY_BILL',
  'PAY_INTERNET_BILL',
  'PAY_TV_SUBSCRIPTION',
  'PAY_WATER_BILL',
  'PAY_REQUEST',
  'COMMERCE_CHECKOUT_PAYMENT',
  'CREATE_COMMERCE_STORE',
  'REPAY_LOAN',
  'SELL_CRYPTO',
  'SEND_AIRTIME',
  'SEND_DATA_BUNDLES',
  'SEND_CRYPTO',
  'WITHDRAW_FROM_CARD',
  'PERSONAL_SAVING_DEPOSIT',
  'PERSONAL_SAVING_WITHDRAWAL',
  'PERSONAL_SAVING_INTEREST_PAYOUT',
  'GROUP_SAVING_PAYOUT',
  'GROUP_SAVING_ROUND_DISTRIBUTION',
  'WITHDRAW_FROM_WALLET'
].sort();
const statusOptions = ['INITIATED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELED'];
const STALE_MINUTES_MIN = 1;
const STALE_MINUTES_MAX = 43200;
const STALE_MINUTES_PRESETS = [1, 3, 5, 10, 15, 30, 45, 60, 90, 120, 180, 240, 360, 720, 1440, 2880, 4320, 10080, 20160, 43200];
const STUCK_CRITICAL_COUNT_THRESHOLD = 20;
const STUCK_CRITICAL_AGE_MS = 6 * 60 * 60 * 1000;
const STUCK_POLL_INTERVAL_MS = 30 * 1000;
const STUCK_STATUS_OPTIONS = ['FUNDED', 'EXECUTING', 'UNKNOWN', 'MANUAL_INTERVENTION_REQUIRED'];

const clampStaleMinutes = (value) => {
  const num = Math.floor(Number(value));
  if (!Number.isFinite(num)) return STALE_MINUTES_MIN;
  return Math.min(STALE_MINUTES_MAX, Math.max(STALE_MINUTES_MIN, num));
};

const formatStaleMinutesLabel = (minutes) => {
  const value = clampStaleMinutes(minutes);
  if (value < 60) return `${value} minute${value === 1 ? '' : 's'}`;
  if (value < 1440) {
    const hours = value / 60;
    const rounded = Number.isInteger(hours) ? String(hours) : hours.toFixed(1).replace(/\.0$/, '');
    return `${rounded} hour${hours === 1 ? '' : 's'}`;
  }
  const days = value / 1440;
  const rounded = Number.isInteger(days) ? String(days) : days.toFixed(1).replace(/\.0$/, '');
  return `${rounded} day${days === 1 ? '' : 's'}`;
};

const normalizeStuckStatus = (value) => {
  const normalized = String(value || '').trim().toUpperCase();
  return STUCK_STATUS_OPTIONS.includes(normalized) ? normalized : STUCK_STATUS_OPTIONS[0];
};

const resolveRailLabelFromType = (paymentMethodType) => {
  const normalized = String(paymentMethodType || '').trim().toUpperCase();
  if (normalized === 'MOBILE_MONEY') return 'Mobile Money';
  if (normalized === 'CRYPTO') return 'Crypto';
  if (normalized === 'BALANCE') return 'Balance';
  if (normalized === 'CREDIT') return 'Loan';
  return null;
};

const isAvadaPayRow = (row) => {
  const provider = String(row?.paymentProviderName || row?.paymentProvider || row?.provider || '').toUpperCase();
  return provider.includes('AVADAPAY');
};

const createInitialFilters = () => {
  const now = new Date(Date.now());
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return {
    accountId: '',
    accountReference: '',
    userReference: '',
    userEmail: '',
    userPhone: '',
    countryId: '',
    service: '',
    action: '',
    status: '',
    paymentMethodId: '',
    paymentProviderId: '',
    billProductId: '',
    billProviderId: '',
    startDate: formatInputDate(start),
    endDate: formatInputDate(end)
  };
};

const Pill = ({ children, tone = 'var(--accent)', soft }) => (
  <span
    className="pill"
    style={{
      background: soft || 'var(--accent-soft)',
      color: tone,
      fontWeight: 700,
      border: `1px solid color-mix(in srgb, ${tone} 32%, transparent)`
    }}
  >
    {children}
  </span>
);

const Table = ({ columns, rows, emptyLabel = 'No data' }) => (
  <div className="table-scroll">
    <ResponsiveTable className="data-table dashboard-summary-table">
      <thead>
        <tr style={{ color: 'var(--muted)' }}>
          {columns.map((col) => (
            <th key={col.key} className="data-table__cell" style={{ textAlign: 'left', padding: '0.5rem' }}>
              {col.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {(!rows || rows.length === 0) && (
          <tr>
            <td colSpan={columns.length} style={{ padding: '0.75rem', color: 'var(--muted)' }}>
              {emptyLabel}
            </td>
          </tr>
        )}
        {rows?.map((row, idx) => (
          <tr key={idx} style={{ borderTop: '1px solid var(--border)' }}>
            {columns.map((col) => (
              <td key={col.key} className={`data-table__cell${col.key === 'actions' ? ' data-table__cell--actions' : ''}`} style={{ padding: '0.5rem', fontWeight: col.bold ? 700 : 500 }}>
                {col.render ? col.render(row) : row[col.key]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </ResponsiveTable>
  </div>
);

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

const RefreshIcon = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M20 12a8 8 0 1 1-2.2-5.6"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M20 5v6h-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const formatCryptoHoldings = (list) =>
  (list || []).map((item, idx) => ({
    id: item.productNetworkId || idx,
    asset: [item.productName || item.symbol || 'Asset', item.networkName].filter(Boolean).join(' • '),
    network: item.networkName || '—',
    symbol: item.symbol || '—',
    balance: item.balance ?? '0',
    balanceFiat: item.balanceFiat ?? '0'
  }));

const formatFiatHoldings = (list) =>
  (list || []).map((item, idx) => ({
    id: item.currencyProductId ?? `${item.currency || 'currency'}-${idx}`,
    currencyProductId: item.currencyProductId ?? '—',
    currency: item.currency || '—',
    displayName: item.displayName || item.currency || 'Currency',
    logoUrl: item.logoUrl || null,
    balance: item.balance ?? 0,
    balanceFiat: item.balanceFiat ?? null,
    walletCount: item.walletCount ?? 0,
    usdValuationAvailable: item.usdValuationAvailable !== false && item.balanceFiat !== null && item.balanceFiat !== undefined
  }));

export default function DashboardPage() {
  const { enableRegulatorMode } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const [filters, setFilters] = useState(createInitialFilters);
  const [appliedFilters, setAppliedFilters] = useState(() => filters);
  const [data, setData] = useState(null);
  const [dataKey, setDataKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [datePreset, setDatePreset] = useState('month');
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [paymentProviders, setPaymentProviders] = useState([]);
  const [billProducts, setBillProducts] = useState([]);
  const [billProviders, setBillProviders] = useState([]);
  const [countries, setCountries] = useState([]);
  const [showHoldings, setShowHoldings] = useState(false);
  const [showFiatHoldings, setShowFiatHoldings] = useState(false);
  const [showCompletedBreakdown, setShowCompletedBreakdown] = useState(false);
  const [showRevenueBreakdown, setShowRevenueBreakdown] = useState(false);
  const [showSavingsBreakdown, setShowSavingsBreakdown] = useState(false);
  const [showCustomerLiabilities, setShowCustomerLiabilities] = useState(false);
  const [showLoanBreakdown, setShowLoanBreakdown] = useState(false);
  const [staleMinutes, setStaleMinutes] = useState(3);
  const [staleMinutesMode, setStaleMinutesMode] = useState('preset');
  const [fundedStuckReport, setFundedStuckReport] = useState(null);
  const [fundedStuckLoading, setFundedStuckLoading] = useState(false);
  const [fundedStuckError, setFundedStuckError] = useState(null);
  const [selectedStuckStatus, setSelectedStuckStatus] = useState('EXECUTING');
  const [stuckCriticalWindows, setStuckCriticalWindows] = useState(0);
  const [stuckItemsModal, setStuckItemsModal] = useState(null);
  const [stuckItemsPage, setStuckItemsPage] = useState(0);
  const [stuckItemsSize, setStuckItemsSize] = useState(100);
  const [stuckItemsData, setStuckItemsData] = useState(null);
  const [stuckItemsLoading, setStuckItemsLoading] = useState(false);
  const [stuckItemsError, setStuckItemsError] = useState(null);
  const [stuckRowActionLoading, setStuckRowActionLoading] = useState({});
  const [stuckRowActionError, setStuckRowActionError] = useState({});
  const [stuckRowProviderStatus, setStuckRowProviderStatus] = useState({});
  const [refreshing, setRefreshing] = useState(false);
  const refreshInFlight = useRef(false);
  const refreshTimerRef = useRef(null);
  const queuedDashboardRefresh = useRef(null), latestDashboardFetch = useRef(null), dashboardMounted = useRef(true);
  const reviewMode = enableRegulatorMode === true;
  const filterOptions = useMemo(() => {
    const options = { services: serviceOptions, actions: actionOptions, countries, paymentMethods, paymentProviders, billProducts, billProviders };
    return reviewMode ? regulatorDashboardFilterOptions(options) : options;
  }, [reviewMode, countries, paymentMethods, paymentProviders, billProducts, billProviders]);
  const displayedFilters = reviewMode ? regulatorDashboardFilters(filters, filterOptions) : filters;
  const requestKey = JSON.stringify(reviewMode ? { ...regulatorDashboardFilters(appliedFilters, filterOptions), reviewMode: true } : appliedFilters);
  const requestFilters = useMemo(() => JSON.parse(requestKey), [requestKey]);
  const latestRequestKey = useRef(requestKey); latestRequestKey.current = requestKey;

  useEffect(() => {
    dashboardMounted.current = true;
    return () => {
      dashboardMounted.current = false; queuedDashboardRefresh.current = null;
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  const applyFilters = () => {
    setAppliedFilters(displayedFilters);
    setShowFilters(false);
  };

  const resetFilters = () => {
    const next = createInitialFilters();
    setFilters(next);
    setAppliedFilters(next);
    setDatePreset('month');
  };

  const fetchDashboard = useCallback(
    async ({ silent = false } = {}) => {
      if (refreshInFlight.current) {
        queuedDashboardRefresh.current = { silent: queuedDashboardRefresh.current?.silent === false ? false : silent };
        return;
      }
      refreshInFlight.current = true;
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
      }
      setRefreshing(true);
      if (!silent) {
        setLoading(true);
      }
      setError(null);
      try {
        assertDateFilterRange(requestFilters.startDate, requestFilters.endDate);
        const params = new URLSearchParams();
        Object.entries(requestFilters).forEach(([key, value]) => {
          if (value === '' || value === null || value === undefined) return;
          if (['accountId', 'countryId', 'paymentMethodId', 'paymentProviderId', 'billProductId', 'billProviderId'].includes(key)) {
            const num = Number(value);
            if (!Number.isNaN(num)) params.set(key, String(num));
          } else if (['startDate', 'endDate'].includes(key)) {
            const ts = toMillis(value, { endOfDay: key === 'endDate' });
            if (ts !== null) params.set(key, String(ts));
          } else {
            params.set(key, String(value));
          }
        });
        const res = await api.getDashboard(params);
        if (latestRequestKey.current === requestKey && dashboardMounted.current) {
          if (reviewMode && !isReviewDashboardResponse(res)) throw new Error('This backend does not yet support the scoped review dashboard. Deploy the updated backend, then refresh.');
          setData(res || null); setDataKey(requestKey);
          setLastUpdated(new Date());
        }
      } catch (err) {
        if (latestRequestKey.current === requestKey && dashboardMounted.current) {
          setError(err.message);
          if (reviewMode) { setData(null); setDataKey(''); }
        }
      } finally {
        refreshInFlight.current = false;
        refreshTimerRef.current = setTimeout(() => {
          setRefreshing(false);
        }, 450);
        if (!silent) setLoading(false);
        if (queuedDashboardRefresh.current && dashboardMounted.current) {
          const queued = queuedDashboardRefresh.current; queuedDashboardRefresh.current = null;
          void latestDashboardFetch.current?.(queued);
        }
      }
    },
    [requestFilters, requestKey, reviewMode]
  );
  latestDashboardFetch.current = fetchDashboard;

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchDashboard({ silent: true });
    }, 1000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchDashboard]);

  const fetchFundedStuckReport = useCallback(
    async ({ silent = false } = {}) => {
      if (reviewMode) return;
      if (!silent) setFundedStuckLoading(true);
      setFundedStuckError(null);
      try {
        const params = new URLSearchParams({ staleMinutes: String(staleMinutes) });
        const res = await api.transactions.fundedStuckReport(params);
        setFundedStuckReport(res || null);

        const fundedActions = Array.isArray(res?.fundedActions) ? res.fundedActions : [];
        const executingActions = Array.isArray(res?.executingActions) ? res.executingActions : [];
        const unknownActions = Array.isArray(res?.unknownActions) ? res.unknownActions : [];
        const manualInterventionRequiredActions = Array.isArray(res?.manualInterventionRequiredActions) ? res.manualInterventionRequiredActions : [];
        const legacyActions = Array.isArray(res?.actions) ? res.actions : [];
        const list = [...fundedActions, ...executingActions, ...unknownActions, ...manualInterventionRequiredActions, ...legacyActions];
        const fallbackTotalCount =
          (Number(res?.fundedCount) || 0) +
          (Number(res?.executingCount) || 0) +
          (Number(res?.unknownCount) || 0) +
          (Number(res?.manualInterventionRequiredCount) || 0);
        const totalCount = Number(res?.totalCount) || fallbackTotalCount;
        const oldestTs = list
          .map((item) => Date.parse(item?.oldestUpdatedAt || ''))
          .filter((ts) => Number.isFinite(ts))
          .reduce((min, ts) => (min === null ? ts : Math.min(min, ts)), null);
        const oldestAgeMs = oldestTs !== null ? Date.now() - oldestTs : 0;
        const isCritical = totalCount >= STUCK_CRITICAL_COUNT_THRESHOLD || oldestAgeMs > STUCK_CRITICAL_AGE_MS;
        setStuckCriticalWindows((prev) => (isCritical ? prev + 1 : 0));
      } catch (err) {
        setFundedStuckError(err?.message || 'Failed to load stuck transactions report.');
      } finally {
        if (!silent) setFundedStuckLoading(false);
      }
    },
    [staleMinutes, reviewMode]
  );

  useEffect(() => {
    fetchFundedStuckReport();
  }, [fetchFundedStuckReport]);

  useEffect(() => {
    const interval = setInterval(() => {
      fetchFundedStuckReport({ silent: true });
    }, STUCK_POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [fetchFundedStuckReport]);

  useEffect(() => {
    const fetchOptions = async () => {
      try {
        const [pmRes, provRes, billProductRes, billProviderRes, countryRes] = await Promise.all([
          api.paymentMethods.options(new URLSearchParams({ page: '0', size: '200' })),
          api.paymentProviders.list(new URLSearchParams({ page: '0', size: '200' })),
          api.billProducts.options(new URLSearchParams({ page: '0', size: '200' })),
          api.billProviders.list(new URLSearchParams({ page: '0', size: '200' })),
          api.countries.options()
        ]);
        const toList = (res) => (Array.isArray(res) ? res : res?.content || []);
        setPaymentMethods(toList(pmRes));
        setPaymentProviders(toList(provRes));
        setBillProducts(toList(billProductRes));
        setBillProviders(toList(billProviderRes));
        setCountries(toList(countryRes));
      } catch {
        // silent fail; dropdowns will stay empty
      }
    };
    fetchOptions();
  }, []);


  const totals = data?.totals || {};
  const metrics = data?.metrics || {};
  const timeseries = useMemo(() => data?.timeseries || [], [data?.timeseries]);
  const holdings = data?.holdings || {};
  const fiatHoldingsRows = useMemo(() => formatFiatHoldings(holdings.fiatHoldings), [holdings.fiatHoldings]);
  const fiatValuationIncomplete = useMemo(() => fiatHoldingsRows.some((row) => !row.usdValuationAvailable), [fiatHoldingsRows]);
  const cryptoHoldingsRows = useMemo(() => formatCryptoHoldings(holdings.cryptoHoldings), [holdings.cryptoHoldings]);
  const savingsAggregates = data?.savingsAggregates || {};
  const customerLiabilities = data?.customerLiabilities || {};
  const savingsByCurrency = Array.isArray(savingsAggregates.byCurrency) ? savingsAggregates.byCurrency : [];
  const currentSavingsByCurrency = savingsByCurrency.filter((row) =>
    hasNonZeroAmount(row.currentAllLiabilityWithAccruedInterest ?? row.currentAllLiability)
  );
  const customerLiabilitiesByCurrency = Array.isArray(customerLiabilities.byCurrency) ? customerLiabilities.byCurrency : [];
  const activeLiabilityCurrencies = customerLiabilitiesByCurrency.filter((row) =>
    hasNonZeroAmount(row.totalOwedToCustomersWithAccruedSavingsInterest ?? row.totalOwedToCustomers)
  );
  const zeroLiabilityCurrencies = customerLiabilitiesByCurrency.filter((row) =>
    !hasNonZeroAmount(row.totalOwedToCustomersWithAccruedSavingsInterest ?? row.totalOwedToCustomers)
  );
  const fundedStuckFundedCount = Number(fundedStuckReport?.fundedCount) || 0;
  const fundedStuckExecutingCount = Number(fundedStuckReport?.executingCount) || 0;
  const fundedStuckUnknownCount = Number(fundedStuckReport?.unknownCount) || 0;
  const fundedStuckManualInterventionRequiredCount = Number(fundedStuckReport?.manualInterventionRequiredCount) || 0;
  const fundedStuckTotalCount =
    Number(fundedStuckReport?.totalCount) ||
    fundedStuckFundedCount + fundedStuckExecutingCount + fundedStuckUnknownCount + fundedStuckManualInterventionRequiredCount;
  const selectedStuckLabel = selectedStuckStatus;
  const fundedStuckActions = useMemo(() => {
    const splitActionsByStatus = {
      FUNDED: fundedStuckReport?.fundedActions,
      EXECUTING: fundedStuckReport?.executingActions,
      UNKNOWN: fundedStuckReport?.unknownActions,
      MANUAL_INTERVENTION_REQUIRED: fundedStuckReport?.manualInterventionRequiredActions
    };
    const splitActions = splitActionsByStatus[selectedStuckStatus];
    const fallbackActions = selectedStuckStatus === 'FUNDED' ? fundedStuckReport?.actions : [];
    const list = Array.isArray(splitActions) ? splitActions : Array.isArray(fallbackActions) ? fallbackActions : [];
    return list
      .slice()
      .sort((a, b) => (Number(b?.count) || 0) - (Number(a?.count) || 0));
  }, [fundedStuckReport, selectedStuckStatus]);
  const showFundedStuckSection = fundedStuckTotalCount > 0;
  const chartData = useMemo(
    () =>
      (timeseries || [])
        .slice()
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
        .map((p) => ({
          ...p,
          revenue: getRevenueValue(p),
          paidRevenue: getPaidRevenueValue(p),
          unpaidRevenue: getUnpaidRevenueValue(p),
          fxMargin: getFxMarginValue(p),
          interestRevenue: getInterestRevenueValue(p),
          referralCost: getReferralCostValue(p),
          resellerCost: getResellerCostValue(p),
          netRevenue: getNetRevenueValue(p),
          label: p.date
        })),
    [timeseries]
  );

  const dateBounds = useMemo(() => {
    try {
      const start = appliedFilters.startDate ? new Date(toMillis(appliedFilters.startDate)) : null;
      const end = appliedFilters.endDate ? new Date(toMillis(appliedFilters.endDate, { endOfDay: true })) : null;
      const format = (date, input) => date.toLocaleString(DISPLAY_LOCALE, {
        month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
        ...(String(input).includes('.') ? { fractionalSecondDigits: 3 } : {})
      });
      return { start, end, range: start && end ? `${format(start, appliedFilters.startDate)} → ${format(end, appliedFilters.endDate)}` : '' };
    } catch {
      // Request validation displays invalid filter errors without crashing the summary.
      return { start: null, end: null, range: '' };
    }
  }, [appliedFilters.startDate, appliedFilters.endDate]);

  const dateLabel = useMemo(() => {
    const { start, end, range } = dateBounds;
    if (!start || !end) return t('dashboard.dateRangeNotSet');
    const today = new Date(Date.now());
    const startOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const endOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
    const matches = (from, through) => start.getTime() === from.getTime() && end.getTime() === through.getTime();
    if (matches(startOfDay(today), endOfDay(today))) return t('dashboard.viewingToday');
    const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
    if (matches(startOfDay(yesterday), endOfDay(yesterday))) return t('dashboard.viewingYesterday');
    const monday = startOfDay(today); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    if (matches(monday, endOfDay(today))) return t('dashboard.viewingThisWeek');
    if (matches(new Date(today.getFullYear(), today.getMonth(), 1), new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59, 999))) return t('dashboard.viewingThisMonth');
    const yearStart = new Date(today.getFullYear(), 0, 1);
    if (matches(yearStart, endOfDay(today)) || matches(yearStart, new Date(today.getFullYear(), 11, 31, 23, 59, 59, 999))) return t('dashboard.viewingThisYear');
    return range;
  }, [dateBounds, t]);

  const activeFilterCount = useMemo(
    () => Object.entries(requestFilters).filter(([key, value]) => key !== 'reviewMode' && value !== '' && value !== null && value !== undefined).length,
    [requestFilters]
  );

  const totalRevenue = useMemo(() => {
    return getRevenueValue(totals);
  }, [totals]);
  const totalPaidRevenue = useMemo(() => getPaidRevenueValue(totals), [totals]);
  const totalUnpaidRevenue = useMemo(() => getUnpaidRevenueValue(totals), [totals]);

  const totalReferralCost = useMemo(() => getReferralCostValue(totals), [totals]);
  const totalResellerCost = useMemo(() => getResellerCostValue(totals), [totals]);
  const totalNetRevenue = useMemo(() => totalRevenue - totalReferralCost - totalResellerCost, [totalRevenue, totalReferralCost, totalResellerCost]);

  const providerFeesTotal = useMemo(
    () => timeseries.reduce((sum, point) => sum + (Number(point?.providerFees) || 0), 0),
    [timeseries]
  );

  const grossProfit = useMemo(() => totalRevenue, [totalRevenue]);

  const goToTransactions = (status) => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    const query = params.toString();
    router.push(`/dashboard/transactions${query ? `?${query}` : ''}`);
  };

  const goToFundedStuckAction = (action, status = selectedStuckStatus) => {
    const params = new URLSearchParams();
    params.set('status', normalizeStuckStatus(status));
    if (action) params.set('action', String(action));
    params.set('endDate', String(Date.now() - staleMinutes * 60 * 1000));
    router.push(`/dashboard/transactions?${params.toString()}`);
  };

  const openFundedStuckItems = (action, status = selectedStuckStatus) => {
    setStuckItemsModal({ action: action || null, status: normalizeStuckStatus(status) });
    setStuckItemsPage(0);
    setStuckItemsSize(100);
    setStuckItemsData(null);
    setStuckItemsError(null);
    setStuckRowActionLoading({});
    setStuckRowActionError({});
    setStuckRowProviderStatus({});
  };

  const fetchFundedStuckItems = useCallback(
    async ({ action, status, page: targetPage, size: targetSize }) => {
      if (!action) return;
      setStuckItemsLoading(true);
      setStuckItemsError(null);
      try {
        const params = new URLSearchParams({
          action: String(action),
          status: normalizeStuckStatus(status),
          staleMinutes: String(staleMinutes),
          page: String(Math.max(0, Number(targetPage) || 0)),
          size: String(Math.min(500, Math.max(1, Number(targetSize) || 100)))
        });
        const res = await api.transactions.fundedStuckItems(params);
        setStuckItemsData(res || null);
      } catch (err) {
        setStuckItemsError(err?.message || 'Failed to load stuck items.');
      } finally {
        setStuckItemsLoading(false);
      }
    },
    [staleMinutes]
  );

  const runReplayFulfillment = async (row) => {
    const transactionId = row?.transactionId || row?.id;
    if (!transactionId) return;
    const railLabel = resolveRailLabelFromType(row?.paymentMethodType);
    if (!railLabel) {
      setStuckRowActionError((prev) => ({ ...prev, [transactionId]: 'Unknown payment method type; cannot detect rail label.' }));
      return;
    }
    setStuckRowActionLoading((prev) => ({ ...prev, [transactionId]: true }));
    setStuckRowActionError((prev) => ({ ...prev, [transactionId]: null }));
    try {
      await api.transactions.retryPostWebhook(transactionId, { force: true, railLabel });
      setStuckRowProviderStatus((prev) => ({ ...prev, [transactionId]: `Replay submitted (${railLabel}).` }));
      fetchFundedStuckItems({ action: stuckItemsModal?.action, status: stuckItemsModal?.status, page: stuckItemsPage, size: stuckItemsSize });
    } catch (err) {
      setStuckRowActionError((prev) => ({ ...prev, [transactionId]: err?.message || 'Replay failed.' }));
    } finally {
      setStuckRowActionLoading((prev) => ({ ...prev, [transactionId]: false }));
    }
  };

  const checkProviderStatus = async (row) => {
    const transactionId = row?.transactionId || row?.id;
    if (!transactionId) return;
    setStuckRowActionLoading((prev) => ({ ...prev, [transactionId]: true }));
    setStuckRowActionError((prev) => ({ ...prev, [transactionId]: null }));
    try {
      const res = await api.transactions.momoStatus(transactionId);
      const summary = typeof res === 'string' ? res : JSON.stringify(res);
      setStuckRowProviderStatus((prev) => ({ ...prev, [transactionId]: summary }));
    } catch (err) {
      setStuckRowActionError((prev) => ({ ...prev, [transactionId]: err?.message || 'Provider status check failed.' }));
    } finally {
      setStuckRowActionLoading((prev) => ({ ...prev, [transactionId]: false }));
    }
  };

  useEffect(() => {
    if (!stuckItemsModal?.action) return;
    fetchFundedStuckItems({ action: stuckItemsModal.action, status: stuckItemsModal.status, page: stuckItemsPage, size: stuckItemsSize });
  }, [stuckItemsModal?.action, stuckItemsModal?.status, stuckItemsPage, stuckItemsSize, fetchFundedStuckItems]);

  const kpiCards = [
    {
      label: t('dashboard.fiatBalance'),
      value: formatCurrency(holdings.fiatBalanceTotal),
      sub: fiatValuationIncomplete ? `${t('dashboard.acrossFiatAccounts')} · USD total incomplete` : t('dashboard.acrossFiatAccounts'),
      tone: '#2563eb',
      onClick: () => {
        setShowFiatHoldings(true);
        fetchDashboard();
      }
    },
    {
      label: t('dashboard.cryptoBalanceUsd'),
      value: formatCurrency(holdings.cryptoBalanceFiat),
      sub: t('dashboard.allCryptoConverted'),
      tone: '#0ea5e9',
      onClick: () => setShowHoldings(true)
    },
    {
      label: t('dashboard.savingsBalances'),
      value: formatCurrency(savingsAggregates.currentAllLiability),
      sub: t('dashboard.savingsExcludesInterests'),
      tone: '#7c3aed',
      onClick: () => setShowSavingsBreakdown(true),
      menu: {
        label: t('dashboard.savingsBreakdown'),
        onClick: () => setShowSavingsBreakdown(true)
      }
    },
    {
      label: t('dashboard.savingsInterest'),
      value: formatCurrency(savingsAggregates.allAccruedInterest),
      sub: t('dashboard.savingsIncludesInterests'),
      tone: '#5b21b6',
      onClick: () => setShowSavingsBreakdown(true),
      menu: {
        label: t('dashboard.savingsBreakdown'),
        onClick: () => setShowSavingsBreakdown(true)
      }
    },
    {
      label: 'Customer Funds Liability',
      value: formatCurrency(customerLiabilities.totalOwedToCustomersWithAccruedSavingsInterest),
      sub: "Total of customer's money",
      tone: '#b45309',
      onClick: () => setShowCustomerLiabilities(true),
      menu: {
        label: 'Liability breakdown',
        onClick: () => setShowCustomerLiabilities(true)
      }
    },
    {
      label: t('dashboard.completed'),
      value: formatNumber(totals.completedCount),
      sub: `Volume ${formatCurrency(totals.completedVolume)}`,
      tone: '#16a34a',
      onClick: () => setShowCompletedBreakdown(true),
      menu: {
        label: t('dashboard.viewCompletedTransactions'),
        onClick: () => goToTransactions('COMPLETED')
      }
    },
    {
      label: t('dashboard.grossProfit'),
      value: formatCurrency(grossProfit),
      sub: t('dashboard.beforeReferralCosts'),
      tone: '#2563eb'
    },
    {
      label: t('dashboard.netRevenue'),
      value: formatCurrency(totalNetRevenue),
      sub: t('dashboard.afterCosts'),
      tone: '#15803d',
      onClick: () => setShowRevenueBreakdown(true),
      menu: {
        label: t('dashboard.revenueBreakdown'),
        onClick: () => setShowRevenueBreakdown(true)
      }
    }
  ];

  const applyDatePreset = (preset) => {
    const now = new Date(Date.now());
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);

    if (preset === 'today') {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      setFilters((p) => ({ ...p, startDate: formatInputDate(start), endDate: formatInputDate(end) }));
      setDatePreset(preset);
      return;
    }

    if (preset === 'last7') {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - 6);
      setFilters((p) => ({ ...p, startDate: formatInputDate(start), endDate: formatInputDate(end) }));
      setDatePreset(preset);
      return;
    }

    if (preset === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
      setFilters((p) => ({ ...p, startDate: formatInputDate(start), endDate: formatInputDate(endOfMonth) }));
      setDatePreset(preset);
      return;
    }

    if (preset === 'year') {
      const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      setFilters((p) => ({ ...p, startDate: formatInputDate(start), endDate: formatInputDate(end) }));
      setDatePreset(preset);
      return;
    }

    setFilters((p) => ({ ...p, startDate: '', endDate: '' }));
    setDatePreset('');
  };

  const providerFeesColumn = { key: 'providerFees', label: t('dashboard.providerFees'), render: (row) => formatCurrency(row.providerFees) };

  const metricCards = [
    { key: 'cardsIssued', label: t('dashboard.cardsIssued') },
    { key: 'cardTransactions', label: t('dashboard.cardTransactions'), getValue: getCardTransactionsValue },
    { key: 'loansDisbursed', label: t('dashboard.loansDisbursed'), onClick: () => setShowLoanBreakdown(true) },
    { key: 'loanDisbursedVolume', label: t('dashboard.loanDisbursedVolume'), onClick: () => setShowLoanBreakdown(true) },
    { key: 'loansOpen', label: t('dashboard.loansOpen'), onClick: () => setShowLoanBreakdown(true) },
    {
      key: 'loansOutstandingCurrent',
      label: 'Current outstanding',
      sub: `Current open loans ${formatNumber(metrics?.loansOpenCurrent)}`,
      onClick: () => setShowLoanBreakdown(true)
    },
    {
      key: 'loansOutstandingLate',
      label: 'Late outstanding',
      sub: `Late open loans ${formatNumber(metrics?.loansOpenLate)}`,
      onClick: () => setShowLoanBreakdown(true)
    },
    { key: 'loanPaidBackVolume', label: t('dashboard.loansReimbursed'), onClick: () => setShowLoanBreakdown(true) },
    { key: 'fxMargin', label: 'FX margin', getValue: () => getFxMarginValue(totals) },
    { key: 'kycApproved', label: t('dashboard.kycApproved') },
    { key: 'newAccounts', label: t('dashboard.newAccounts') },
    { key: 'activeAccounts', label: t('dashboard.activeAccounts') }
  ];

  const filterToggle = <button type="button" className="btn-neutral btn-sm" aria-expanded={showFilters} aria-controls="dashboard-filters" onClick={() => setShowFilters(previous => !previous)}>{showFilters ? t('common.hideFilters') : t('common.showFilters')}</button>;
  const filterPanel = showFilters && (
          <div id="dashboard-filters" className="card" style={{ border: `1px dashed var(--border)`, background: 'color-mix(in srgb, var(--surface) 95%, var(--bg) 5%)' }}>
            <div style={{ fontWeight: 700 }}>{t('common.filters')}</div>
            <div className="dashboard-filters-grid" style={{ marginTop: '0.75rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', minWidth: '0' }}>
                  <label htmlFor="startDate" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.start')}</label>
                  <DateTimeFilter max={displayedFilters.endDate || undefined} boundary="start"
                    id="startDate"

                    value={displayedFilters.startDate}
                    onChange={(e) => {
                      setFilters((p) => ({ ...p, startDate: e.target.value }));
                      setDatePreset('');
                    }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', minWidth: '0' }}>
                  <label htmlFor="endDate" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.end')}</label>
                  <DateTimeFilter min={displayedFilters.startDate || undefined} boundary="end"
                    id="endDate"

                    value={displayedFilters.endDate}
                    onChange={(e) => {
                      setFilters((p) => ({ ...p, endDate: e.target.value }));
                      setDatePreset('');
                    }}
                  />
                </div>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  <button type="button" className={`btn-sm ${datePreset === 'today' ? 'btn-primary' : 'btn-neutral'}`} onClick={() => applyDatePreset('today')}>
                    {t('dashboard.today')}
                  </button>
                  <button type="button" className={`btn-sm ${datePreset === 'last7' ? 'btn-primary' : 'btn-neutral'}`} onClick={() => applyDatePreset('last7')}>
                    {t('dashboard.last7Days')}
                  </button>
                  <button type="button" className={`btn-sm ${datePreset === 'month' ? 'btn-primary' : 'btn-neutral'}`} onClick={() => applyDatePreset('month')}>
                    {t('dashboard.thisMonth')}
                  </button>
                  <button type="button" className={`btn-sm ${datePreset === 'year' ? 'btn-primary' : 'btn-neutral'}`} onClick={() => applyDatePreset('year')}>
                    {t('dashboard.thisYear')}
                  </button>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => applyDatePreset('')}>
                    {t('common.clear')}
                  </button>
                </div>
            </div>

            <div className="dashboard-filters-wide-grid" style={{ marginTop: '0.75rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="service" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.service')}</label>
                  <select id="service" value={displayedFilters.service} onChange={(e) => setFilters((p) => ({ ...p, service: e.target.value }))}>
                    <option value="">{t('common.all')}</option>
                    {filterOptions.services.map((svc) => (
                      <option key={svc} value={svc}>
                        {formatEnumLabel(svc)}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="status" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.status')}</label>
                  <select id="status" value={displayedFilters.status} onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}>
                    <option value="">{t('common.any')}</option>
                    {statusOptions.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="paymentMethodId" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.paymentMethod')}</label>
                  <CatalogSelect kind="payment-method" records={filterOptions.paymentMethods} countries={filterOptions.countries} id="paymentMethodId" value={displayedFilters.paymentMethodId} onChange={(e) => setFilters((p) => ({ ...p, paymentMethodId: e.target.value }))}>
                    <option value="">{t('common.any')}</option>
                    {filterOptions.paymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.id}>
                        {paymentMethodAdminLabel(pm)}
                      </option>
                    ))}
                  </CatalogSelect>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="paymentProviderId" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.paymentProvider')}</label>
                  <select id="paymentProviderId" value={displayedFilters.paymentProviderId} onChange={(e) => setFilters((p) => ({ ...p, paymentProviderId: e.target.value }))}>
                    <option value="">{t('common.any')}</option>
                    {filterOptions.paymentProviders.map((prov) => (
                      <option key={prov.id} value={prov.id}>
                        {prov.name || prov.displayName || prov.id}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="billProductId" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.billProduct')}</label>
                  <CatalogSelect kind="bill-product" records={filterOptions.billProducts} countries={filterOptions.countries} id="billProductId" value={displayedFilters.billProductId} onChange={(e) => setFilters((p) => ({ ...p, billProductId: e.target.value }))}>
                    <option value="">{t('common.any')}</option>
                    {filterOptions.billProducts.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.displayName || product.code || product.id}
                      </option>
                    ))}
                  </CatalogSelect>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="billProviderId" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.billProvider')}</label>
                  <select id="billProviderId" value={displayedFilters.billProviderId} onChange={(e) => setFilters((p) => ({ ...p, billProviderId: e.target.value }))}>
                    <option value="">{t('common.any')}</option>
                    {filterOptions.billProviders.map((prov) => (
                      <option key={prov.id} value={prov.id}>
                        {prov.displayName || prov.name || prov.id}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="accountReference" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.accountRef')}</label>
                  <input id="accountReference" value={displayedFilters.accountReference} onChange={(e) => setFilters((p) => ({ ...p, accountReference: e.target.value }))} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="userReference" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.userRef')}</label>
                  <input id="userReference" value={displayedFilters.userReference} onChange={(e) => setFilters((p) => ({ ...p, userReference: e.target.value }))} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="countryId" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.country')}</label>
                  <CountrySelect records={filterOptions.countries} id="countryId" value={displayedFilters.countryId} onChange={(e) => setFilters((p) => ({ ...p, countryId: e.target.value }))}>
                    <option value="">{t('common.any')}</option>
                    {filterOptions.countries.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.alpha2Code ? `(${c.alpha2Code})` : ''}
                      </option>
                    ))}
                  </CountrySelect>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="accountId" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.accountId')}</label>
                  <input id="accountId" value={displayedFilters.accountId} onChange={(e) => setFilters((p) => ({ ...p, accountId: e.target.value }))} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="action" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.action')}</label>
                  <select id="action" value={displayedFilters.action} onChange={(e) => setFilters((p) => ({ ...p, action: e.target.value }))}>
                    <option value="">{t('common.any')}</option>
                    {filterOptions.actions.map((act) => (
                      <option key={act} value={act}>
                        {formatEnumLabel(act)}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="userEmail" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.userEmail')}</label>
                  <input id="userEmail" value={displayedFilters.userEmail} onChange={(e) => setFilters((p) => ({ ...p, userEmail: e.target.value }))} placeholder="email@example.com" />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="userPhone" style={{ color: 'var(--muted)', fontSize: '12px' }}>{t('common.userPhone')}</label>
                  <input id="userPhone" value={displayedFilters.userPhone} onChange={(e) => setFilters((p) => ({ ...p, userPhone: e.target.value }))} placeholder="+243" />
                </div>
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.6rem' }}>
              <button type="button" className="btn-primary" onClick={applyFilters} disabled={loading}>
                {loading ? t('dashboard.applying') : t('dashboard.applyFilters')}
              </button>
              <button type="button" className="btn-neutral" onClick={resetFilters} disabled={loading}>
                {t('dashboard.reset')}
              </button>
              <span style={{ fontSize: '12px', color: 'var(--muted)' }}>{t('dashboard.filtersHelp')}</span>
            </div>
          </div>
        );
  const currentReviewData = dataKey === requestKey && isReviewDashboardResponse(data) ? data : null;
  if (reviewMode) return <RegulatorOverview metrics={currentReviewData?.reviewMetrics} dashboardData={currentReviewData} periodLabel={dateLabel} loading={loading} error={error} onRefresh={() => fetchDashboard()} filterControls={filterToggle} filterPanel={filterPanel} />;


  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'grid', gap: '0.9rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div style={{ fontWeight: 900, fontSize: 'var(--font-heading)' }}>{t('dashboard.performance')}</div>
              <div className="pill" style={{ background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 900, fontSize: '13px' }}>
                {dateLabel}
              </div>
            </div>
            {dateBounds.range && <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              {dateLabel !== dateBounds.range ? `${dateBounds.range} · ` : ''}{t('dashboard.localTime')}
            </div>}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            {activeFilterCount > 0 && <Pill tone="#0ea5e9">{t('dashboard.applied', { count: activeFilterCount })}</Pill>}
            {filterToggle}
            <button type="button" onClick={() => setAutoRefresh((prev) => !prev)} aria-pressed={autoRefresh} className="btn-neutral btn-sm">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <RefreshIcon size={14} />
                Auto refresh
                <span
                  aria-hidden="true"
                  style={{
                    position: 'relative',
                    width: '30px',
                    height: '16px',
                    borderRadius: '999px',
                    border: `1px solid ${autoRefresh ? 'var(--accent)' : 'var(--border)'}`,
                    background: autoRefresh ? 'color-mix(in srgb, var(--accent) 12%, var(--surface))' : 'var(--bg)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '1px',
                    transition: 'all 0.2s ease'
                  }}
                >
                  <span
                    className={`refresh-thumb${refreshing ? ' is-refreshing' : ''}`}
                    style={{
                      width: '12px',
                      height: '12px',
                      borderRadius: '999px',
                      background: autoRefresh ? 'var(--accent)' : 'var(--muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '2px',
                      color: '#fff',
                      transform: autoRefresh ? 'translateX(14px)' : 'translateX(0)',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <span className="refresh-dot" />
                    <span className="refresh-dot" />
                    <span className="refresh-dot" />
                  </span>
                </span>
              </span>
            </button>
            <button type="button" onClick={() => fetchDashboard()} className="btn-neutral" disabled={loading}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <RefreshIcon size={14} />
                {loading ? t('common.refreshing') : t('common.refresh')}
              </span>
            </button>
          </div>
        </div>

        {filterPanel}
      </div>

      {error && (
        <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>
          {error}
        </div>
      )}

      <div className="dashboard-kpi-grid">
        {kpiCards.map((kpi) => (
          <div
            key={kpi.label}
            className="card"
            style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', cursor: kpi.onClick ? 'pointer' : 'default', position: 'relative' }}
            onClick={kpi.onClick}
            role={kpi.onClick ? 'button' : undefined}
            tabIndex={kpi.onClick ? 0 : undefined}
            onKeyDown={kpi.onClick ? (e) => (e.key === 'Enter' || e.key === ' ') && kpi.onClick() : undefined}
          >
            {kpi.menu ? (
              <button
                type="button"
                aria-label={kpi.menu.label}
                onClick={(e) => {
                  e.stopPropagation();
                  kpi.menu.onClick();
                }}
                style={{
                  position: 'absolute',
                  top: '0.55rem',
                  right: '0.55rem',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  color: 'var(--muted)',
                  width: '30px',
                  height: '30px',
                  borderRadius: '999px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                  lineHeight: 1
                }}
              >
                ⋯
              </button>
            ) : null}
            <div style={{ fontSize: '13px', color: 'var(--muted)', paddingRight: kpi.menu ? '2rem' : undefined, overflowWrap: 'anywhere' }}>{kpi.label}</div>
            <div style={{ fontSize: 'var(--font-stat)', fontWeight: 800, color: kpi.tone || 'var(--accent)', marginTop: 'auto' }}>{kpi.value}</div>
            <div style={{ fontSize: '12px', color: 'var(--muted)' }}>{kpi.sub}</div>
          </div>
        ))}
      </div>

      <div className="dashboard-split-grid">
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className="card" style={{ display: 'grid', gap: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 800 }}>{t('dashboard.volumeTrend')}</div>
            </div>
            {chartData.length === 0 ? (
              <div style={{ color: 'var(--muted)', minHeight: '200px', display: 'flex', alignItems: 'center' }}>{t('dashboard.noDataWindow')}</div>
            ) : (
              <div className="dashboard-chart">
                <ResponsiveContainer>
                  <LineChart data={chartData} margin={{ top: 10, right: 20, bottom: 5, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis
                      yAxisId="left"
                      tickFormatter={(v) => formatCurrency(v)}
                      tick={{ fontSize: 11 }}
                      width={70}
                    />
                    <Tooltip
                      formatter={(value, name) => {
                        if (name === 'volume') return [formatCurrency(value), t('dashboard.volume')];
                        if (name === 'revenue') return [formatCurrency(value), t('dashboard.totalRevenue')];
                        if (name === 'paidRevenue') return [formatCurrency(value), t('dashboard.paidRevenue')];
                        if (name === 'unpaidRevenue') return [formatCurrency(value), t('dashboard.unpaidRevenue')];
                        if (name === 'providerFees' || name === t('dashboard.providerFees')) return [formatCurrency(value), t('dashboard.providerFees')];
                        if (name === 'fxMargin') return [formatCurrency(value), 'FX margin'];
                        if (name === 'interestRevenue') return [formatCurrency(value), 'Interest revenue'];
                        if (name === 'referralCost') return [formatCurrency(value), t('dashboard.referralCost')];
                        if (name === 'resellerCost' || name === t('dashboard.resellerCost')) return [formatCurrency(value), t('dashboard.resellerCost')];
                        if (name === 'netRevenue' || name === t('dashboard.netRevenue')) return [formatCurrency(value), t('dashboard.netRevenue')];
                        return [value, name];
                      }}
                      labelFormatter={(label) => t('dashboard.dateLabel', { label })}
                    />
                    <Legend />
                    <Line type="monotone" dataKey="volume" name={t('dashboard.volume')} stroke="#0f172a" strokeWidth={2.5} dot={false} yAxisId="left" />
                    <Line type="monotone" dataKey="revenue" name={t('dashboard.totalRevenue')} stroke="#16a34a" strokeWidth={2} dot={false} yAxisId="left" />
                    <Line type="monotone" dataKey="paidRevenue" name={t('dashboard.paidRevenue')} stroke="#22c55e" strokeWidth={2} dot={false} yAxisId="left" />
                    <Line type="monotone" dataKey="unpaidRevenue" name={t('dashboard.unpaidRevenue')} stroke="#f59e0b" strokeWidth={2} dot={false} yAxisId="left" />
                    <Line type="monotone" dataKey="providerFees" name={t('dashboard.providerFees')} stroke="#f97316" strokeWidth={2} dot={false} yAxisId="left" />
                    <Line type="monotone" dataKey="fxMargin" name="FX margin" stroke="#0891b2" strokeWidth={2} dot={false} yAxisId="left" />
                    <Line type="monotone" dataKey="interestRevenue" name="Interest revenue" stroke="#4f46e5" strokeWidth={2} dot={false} yAxisId="left" />
                    <Line type="monotone" dataKey="referralCost" name={t('dashboard.referralCost')} stroke="#ea580c" strokeWidth={2} dot={false} yAxisId="left" />
                    <Line type="monotone" dataKey="resellerCost" name={t('dashboard.resellerCost')} stroke="#be185d" strokeWidth={2} dot={false} yAxisId="left" />
                    <Line type="monotone" dataKey="netRevenue" name={t('dashboard.netRevenue')} stroke="#7c3aed" strokeWidth={2} dot={false} yAxisId="left" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
            {timeseries.length > 0 && (
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', color: 'var(--muted)', fontSize: '12px' }}>
                <span>{t('dashboard.from')} {timeseries[0]?.date}</span>
                <span>→</span>
                <span>{timeseries[timeseries.length - 1]?.date}</span>
              </div>
            )}
          </div>

        </div>
        {showFundedStuckSection ? (
          <div
            className="card"
            style={{
              display: 'grid',
              gap: '0.6rem',
              border: '1px solid #f5c2c7',
              background: 'linear-gradient(180deg, rgba(185,28,28,0.07) 0%, rgba(185,28,28,0.02) 100%)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 800, color: '#991b1b' }}>
                <span
                  aria-hidden="true"
                  style={{ width: '8px', height: '8px', borderRadius: '999px', background: '#dc2626', boxShadow: '0 0 0 4px rgba(220,38,38,0.12)' }}
                />
                Stuck {selectedStuckLabel} • By action
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div
                  role="tablist"
                  aria-label="Stuck status bucket"
                  style={{ display: 'inline-flex', border: '1px solid rgba(220,38,38,0.25)', borderRadius: '10px', overflow: 'hidden' }}
                >
                  {STUCK_STATUS_OPTIONS.map((status, index) => {
                    const isLast = index === STUCK_STATUS_OPTIONS.length - 1;
                    return (
                      <button
                        key={status}
                        type="button"
                        role="tab"
                        aria-selected={selectedStuckStatus === status}
                        onClick={() => setSelectedStuckStatus(status)}
                        className="btn-neutral btn-sm"
                        style={{
                          borderRadius: 0,
                          border: 'none',
                          borderRight: isLast ? 'none' : '1px solid rgba(220,38,38,0.25)',
                          background: selectedStuckStatus === status ? 'rgba(220,38,38,0.14)' : 'transparent',
                          color: selectedStuckStatus === status ? '#991b1b' : 'var(--text)',
                          fontWeight: selectedStuckStatus === status ? 800 : 600
                        }}
                      >
                        Stuck {status}
                      </button>
                    );
                  })}
                </div>
                <Pill tone="#991b1b" soft="rgba(220,38,38,0.09)">FUNDED: {formatNumber(fundedStuckFundedCount)}</Pill>
                <Pill tone="#991b1b" soft="rgba(220,38,38,0.09)">EXECUTING: {formatNumber(fundedStuckExecutingCount)}</Pill>
                <Pill tone="#991b1b" soft="rgba(220,38,38,0.09)">UNKNOWN: {formatNumber(fundedStuckUnknownCount)}</Pill>
                <Pill tone="#991b1b" soft="rgba(220,38,38,0.09)">
                  MANUAL_INTERVENTION_REQUIRED: {formatNumber(fundedStuckManualInterventionRequiredCount)}
                </Pill>
                <Pill tone="#991b1b" soft="rgba(220,38,38,0.09)">Total: {formatNumber(fundedStuckTotalCount)}</Pill>
                <label htmlFor="staleMinutesInline" style={{ margin: 0, fontSize: '12px', color: 'var(--muted)' }}>
                  staleMinutes
                </label>
                <select
                  id="staleMinutesInline"
                  value={staleMinutesMode === 'custom' ? 'custom' : String(clampStaleMinutes(staleMinutes))}
                  onChange={(e) => {
                    if (e.target.value === 'custom') {
                      setStaleMinutesMode('custom');
                    } else {
                      setStaleMinutesMode('preset');
                      setStaleMinutes(clampStaleMinutes(e.target.value));
                    }
                    setStuckCriticalWindows(0);
                  }}
                  style={{ width: 'auto', minWidth: 'min(110px, 100%)' }}
                >
                  {STALE_MINUTES_PRESETS.map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {formatStaleMinutesLabel(minutes)}
                    </option>
                  ))}
                  <option value="custom">Custom...</option>
                </select>
                {staleMinutesMode === 'custom' && (
                  <input
                    type="number"
                    min={STALE_MINUTES_MIN}
                    max={STALE_MINUTES_MAX}
                    step={1}
                    value={staleMinutes}
                    onChange={(e) => {
                      setStaleMinutes(clampStaleMinutes(e.target.value));
                      setStuckCriticalWindows(0);
                    }}
                    style={{ width: 'auto', minWidth: 'min(110px, 100%)' }}
                  />
                )}
                <span style={{ fontSize: '11px', color: 'var(--muted)' }}>{formatStaleMinutesLabel(staleMinutes)}</span>
                <button type="button" className="btn-neutral btn-sm" onClick={() => fetchFundedStuckReport()} disabled={fundedStuckLoading}>
                  {fundedStuckLoading ? 'Refreshing...' : 'Refresh'}
                </button>
              </div>
            </div>
            <div
              style={{
                fontSize: '12px',
                color: '#7f1d1d',
                background: 'rgba(220,38,38,0.08)',
                border: '1px solid rgba(220,38,38,0.18)',
                borderRadius: '8px',
                padding: '0.45rem 0.6rem'
              }}
            >
              {formatNumber(fundedStuckTotalCount)} stuck transaction{fundedStuckTotalCount === 1 ? '' : 's'} older than {formatStaleMinutesLabel(staleMinutes)}.
              {' '}FUNDED: {formatNumber(fundedStuckFundedCount)} • EXECUTING: {formatNumber(fundedStuckExecutingCount)} •
              {' '}UNKNOWN: {formatNumber(fundedStuckUnknownCount)} • MANUAL_INTERVENTION_REQUIRED: {formatNumber(fundedStuckManualInterventionRequiredCount)}.
            </div>
            <Table
              columns={[
                { key: 'action', label: 'Action', render: (row) => formatEnumLabel(row.action) },
                {
                  key: 'count',
                  label: 'Count',
                  render: (row) => (
                    <span
                      style={{
                        display: 'inline-flex',
                        padding: '0.12rem 0.45rem',
                        borderRadius: '999px',
                        fontWeight: 800,
                        color: '#991b1b',
                        background: 'rgba(220,38,38,0.12)',
                        border: '1px solid rgba(220,38,38,0.2)'
                      }}
                    >
                      {formatNumber(row.count)}
                    </span>
                  ),
                  bold: true
                },
                { key: 'oldestUpdatedAt', label: 'Oldest update', render: (row) => formatDateTime(row.oldestUpdatedAt) },
                {
                  key: 'drill',
                  label: 'Drill-down',
                  render: (row) => (
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <button type="button" className="btn-neutral btn-sm" onClick={() => openFundedStuckItems(row.action, selectedStuckStatus)}>
                        View stuck
                      </button>
                      <button type="button" className="btn-neutral btn-sm" onClick={() => goToFundedStuckAction(row.action, selectedStuckStatus)}>
                        Open tx
                      </button>
                    </div>
                  )
                }
              ]}
              rows={fundedStuckActions}
              emptyLabel={fundedStuckLoading ? 'Loading report...' : `No stuck ${selectedStuckLabel} transactions.`}
            />
          </div>
        ) : (
          <div className="card" style={{ display: 'grid', gap: '0.5rem' }}>
            <div style={{ fontWeight: 800 }}>{t('dashboard.keyMetrics')}</div>
            <div className="dashboard-metrics-grid">
              {metricCards.map((m) => (
                <div
                  key={m.key}
                  style={{
                    padding: '0.75rem',
                    border: `1px solid var(--border)`,
                    borderRadius: '12px',
                    display: 'grid',
                    gap: '0.15rem',
                    background: 'color-mix(in srgb, var(--surface) 90%, var(--accent-soft) 10%)',
                    cursor: m.onClick ? 'pointer' : 'default'
                  }}
                  onClick={m.onClick}
                  role={m.onClick ? 'button' : undefined}
                  tabIndex={m.onClick ? 0 : undefined}
                  onKeyDown={m.onClick ? (e) => (e.key === 'Enter' || e.key === ' ') && m.onClick() : undefined}
                >
                  <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{m.label}</div>
                  <div style={{ fontWeight: 800, fontSize: '18px' }}>{formatMetricCardValue(m.key, m.getValue ? m.getValue(metrics, data) : metrics?.[m.key])}</div>
                  {m.sub ? <div style={{ fontSize: '12px', color: 'var(--muted)' }}>{m.sub}</div> : null}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="dashboard-tables-grid">
        {showFundedStuckSection && (
          <div className="card" style={{ display: 'grid', gap: '0.5rem' }}>
            <div style={{ fontWeight: 800 }}>{t('dashboard.keyMetrics')}</div>
            <div className="dashboard-metrics-grid">
              {metricCards.map((m) => (
                <div
                  key={m.key}
                  style={{
                    padding: '0.75rem',
                    border: `1px solid var(--border)`,
                    borderRadius: '12px',
                    display: 'grid',
                    gap: '0.15rem',
                    background: 'color-mix(in srgb, var(--surface) 90%, var(--accent-soft) 10%)',
                    cursor: m.onClick ? 'pointer' : 'default'
                  }}
                  onClick={m.onClick}
                  role={m.onClick ? 'button' : undefined}
                  tabIndex={m.onClick ? 0 : undefined}
                  onKeyDown={m.onClick ? (e) => (e.key === 'Enter' || e.key === ' ') && m.onClick() : undefined}
                >
                  <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{m.label}</div>
                  <div style={{ fontWeight: 800, fontSize: '18px' }}>{formatMetricCardValue(m.key, m.getValue ? m.getValue(metrics, data) : metrics?.[m.key])}</div>
                  {m.sub ? <div style={{ fontSize: '12px', color: 'var(--muted)' }}>{m.sub}</div> : null}
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="card" style={{ display: 'grid', gap: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ fontWeight: 800 }}>Service mix</div>
            <RevenueReportExport />
          </div>
          <Table
            columns={[
              { key: 'service', label: 'Service', render: (row) => ({ BUSINESS_API: 'Api transactions', BUSINESS_TOOLS: 'Business activations' }[row.service] || formatEnumLabel(row.service)) },
              {
                key: 'count',
                label: 'Count',
                render: (row) => formatNumber(row.count),
                bold: true
              },
              { key: 'volume', label: 'Volume', render: (row) => formatCurrency(row.volume) },
              providerFeesColumn,
              { key: 'fxMargin', label: 'FX margin', render: (row) => formatCurrency(getFxMarginValue(row)) },
              { key: 'interestRevenue', label: 'Interest revenue', render: (row) => formatCurrency(getInterestRevenueValue(row)) },
              { key: 'revenue', label: 'Revenue', render: (row) => formatCurrency(getRevenueValue(row)) },
              { key: 'referralCost', label: 'Referral cost', render: (row) => formatCurrency(getReferralCostValue(row)) },
              { key: 'resellerCost', label: t('dashboard.resellerCost'), render: (row) => formatCurrency(getResellerCostValue(row)) },
              { key: 'netRevenue', label: t('dashboard.netRevenue'), render: (row) => formatCurrency(getNetRevenueValue(row)) }
            ]}
            rows={data?.services}
          />
        </div>
        <div className="card" style={{ display: 'grid', gap: '0.5rem' }}>
          <div style={{ fontWeight: 800 }}>Actions</div>
          <Table
            columns={[
              { key: 'action', label: 'Action', render: (row) => formatEnumLabel(row.action) },
              {
                key: 'count',
                label: 'Count',
                render: (row) => formatNumber(row.count),
                bold: true
              },
              { key: 'volume', label: 'Volume', render: (row) => formatCurrency(row.volume) },
              providerFeesColumn,
              { key: 'fxMargin', label: 'FX margin', render: (row) => formatCurrency(getFxMarginValue(row)) },
              { key: 'interestRevenue', label: 'Interest revenue', render: (row) => formatCurrency(getInterestRevenueValue(row)) },
              { key: 'revenue', label: 'Revenue', render: (row) => formatCurrency(getRevenueValue(row)) },
              { key: 'referralCost', label: 'Referral cost', render: (row) => formatCurrency(getReferralCostValue(row)) },
              { key: 'resellerCost', label: t('dashboard.resellerCost'), render: (row) => formatCurrency(getResellerCostValue(row)) },
              { key: 'netRevenue', label: t('dashboard.netRevenue'), render: (row) => formatCurrency(getNetRevenueValue(row)) }
            ]}
            rows={data?.actions}
          />
        </div>
        <div className="card" style={{ display: 'grid', gap: '0.5rem' }}>
          <div style={{ fontWeight: 800 }}>Payment rails</div>
          <Table
            columns={[
              { key: 'paymentMethodName', label: 'Method', render: (row) => paymentMethodAdminLabel(row) },
              {
                key: 'count',
                label: 'Count',
                render: (row) => formatNumber(row.count),
                bold: true
              },
              { key: 'volume', label: 'Volume', render: (row) => formatCurrency(row.volume) },
              providerFeesColumn,
              { key: 'fxMargin', label: 'FX margin', render: (row) => formatCurrency(getFxMarginValue(row)) },
              { key: 'revenue', label: 'Revenue', render: (row) => formatCurrency(getRevenueValue(row)) },
              { key: 'referralCost', label: 'Referral cost', render: (row) => formatCurrency(getReferralCostValue(row)) },
              { key: 'resellerCost', label: t('dashboard.resellerCost'), render: (row) => formatCurrency(getResellerCostValue(row)) },
              { key: 'netRevenue', label: t('dashboard.netRevenue'), render: (row) => formatCurrency(getNetRevenueValue(row)) }
            ]}
            rows={data?.paymentMethods}
          />
        </div>
        <div className="card" style={{ display: 'grid', gap: '0.5rem' }}>
          <div style={{ fontWeight: 800 }}>Bill products</div>
          <Table
            columns={[
              { key: 'billProductName', label: 'Product', render: (row) => row.billProductName || row.billProductId || '—' },
              {
                key: 'count',
                label: 'Count',
                render: (row) => formatNumber(row.count),
                bold: true
              },
              { key: 'volume', label: 'Volume', render: (row) => formatCurrency(row.volume) },
              providerFeesColumn,
              { key: 'fee', label: 'Our fees', render: (row) => formatCurrency(row.fee) },
              { key: 'commission', label: 'Commission', render: (row) => formatCurrency(row.commission) },
              { key: 'fxMargin', label: 'FX margin', render: (row) => formatCurrency(getFxMarginValue(row)) },
              { key: 'referralCost', label: 'Referral cost', render: (row) => formatCurrency(getReferralCostValue(row)) },
              { key: 'resellerCost', label: t('dashboard.resellerCost'), render: (row) => formatCurrency(getResellerCostValue(row)) },
              {
                key: 'revenue',
                label: 'Total revenue',
                render: (row) => formatCurrency(getRevenueValue(row))
              },
              { key: 'netRevenue', label: t('dashboard.netRevenue'), render: (row) => formatCurrency(getNetRevenueValue(row)) }
            ]}
            rows={data?.billProducts}
          />
        </div>
        <div className="card" style={{ display: 'grid', gap: '0.5rem' }}>
          <div style={{ fontWeight: 800 }}>Bill providers</div>
          <Table
            columns={[
              { key: 'billProviderName', label: 'Provider', render: (row) => row.billProviderName || row.billProviderId || '—' },
              {
                key: 'count',
                label: 'Count',
                render: (row) => formatNumber(row.count),
                bold: true
              },
              { key: 'volume', label: 'Volume', render: (row) => formatCurrency(row.volume) },
              providerFeesColumn,
              { key: 'fee', label: 'Our fees', render: (row) => formatCurrency(row.fee) },
              { key: 'commission', label: 'Commission', render: (row) => formatCurrency(row.commission) },
              { key: 'fxMargin', label: 'FX margin', render: (row) => formatCurrency(getFxMarginValue(row)) },
              { key: 'referralCost', label: 'Referral cost', render: (row) => formatCurrency(getReferralCostValue(row)) },
              { key: 'resellerCost', label: t('dashboard.resellerCost'), render: (row) => formatCurrency(getResellerCostValue(row)) },
              {
                key: 'revenue',
                label: 'Total revenue',
                render: (row) => formatCurrency(getRevenueValue(row))
              },
              { key: 'netRevenue', label: t('dashboard.netRevenue'), render: (row) => formatCurrency(getNetRevenueValue(row)) }
            ]}
            rows={data?.billProviders}
          />
        </div>
        <div className="card" style={{ display: 'grid', gap: '0.5rem' }}>
          <div style={{ fontWeight: 800 }}>Geo</div>
          <Table
            columns={[
              { key: 'countryName', label: 'Country', render: (row) => row.countryName || row.countryCode || row.countryId || '—' },
              {
                key: 'count',
                label: 'Count',
                render: (row) => formatNumber(row.count),
                bold: true
              },
              { key: 'volume', label: 'Volume', render: (row) => formatCurrency(row.volume) },
              providerFeesColumn,
              { key: 'fxMargin', label: 'FX margin', render: (row) => formatCurrency(getFxMarginValue(row)) },
              { key: 'revenue', label: 'Revenue', render: (row) => formatCurrency(getRevenueValue(row)) },
              { key: 'referralCost', label: 'Referral cost', render: (row) => formatCurrency(getReferralCostValue(row)) },
              { key: 'resellerCost', label: t('dashboard.resellerCost'), render: (row) => formatCurrency(getResellerCostValue(row)) },
              { key: 'netRevenue', label: t('dashboard.netRevenue'), render: (row) => formatCurrency(getNetRevenueValue(row)) }
            ]}
            rows={data?.countries}
          />
        </div>
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <div style={{ fontWeight: 800 }}>Top accounts</div>
          </div>
          <Table
            columns={[
              { key: 'accountReference', label: 'Account', render: (row) => row.accountReference || row.accountId },
              { key: 'username', label: 'User', render: (row) => row.userFullName || row.username || '—' },
              { key: 'walletBalance', label: 'Wallet Balance', render: (row) => formatCurrency(row.walletBalance) },
              {
                key: 'count',
                label: 'Transactions',
                render: (row) => formatNumber(row.count),
                bold: true
              },
              { key: 'volume', label: 'Volume', render: (row) => formatCurrency(row.volume) },
              providerFeesColumn,
              { key: 'fxMargin', label: 'FX margin', render: (row) => formatCurrency(getFxMarginValue(row)) },
              { key: 'revenue', label: 'Revenue', render: (row) => formatCurrency(getRevenueValue(row)) },
              { key: 'referralCost', label: 'Referral cost', render: (row) => formatCurrency(getReferralCostValue(row)) },
              { key: 'resellerCost', label: t('dashboard.resellerCost'), render: (row) => formatCurrency(getResellerCostValue(row)) },
              { key: 'netRevenue', label: t('dashboard.netRevenue'), render: (row) => formatCurrency(getNetRevenueValue(row)) }
            ]}
            rows={data?.topAccounts}
            emptyLabel="No accounts in this window"
          />
        </div>
        <div className="card" style={{ display: 'grid', gap: '0.5rem' }}>
          <div style={{ fontWeight: 800 }}>Status health</div>
          <Table
            columns={[
              { key: 'status', label: 'Status' },
              {
                key: 'count',
                label: 'Count',
                render: (row) => formatNumber(row.count),
                bold: true
              },
              { key: 'volume', label: 'Volume', render: (row) => formatCurrency(row.volume) },
              providerFeesColumn,
              { key: 'fxMargin', label: 'FX margin', render: (row) => formatCurrency(getFxMarginValue(row)) },
              { key: 'revenue', label: 'Revenue', render: (row) => formatCurrency(getRevenueValue(row)) },
              { key: 'referralCost', label: 'Referral cost', render: (row) => formatCurrency(getReferralCostValue(row)) },
              { key: 'resellerCost', label: t('dashboard.resellerCost'), render: (row) => formatCurrency(getResellerCostValue(row)) },
              { key: 'netRevenue', label: t('dashboard.netRevenue'), render: (row) => formatCurrency(getNetRevenueValue(row)) }
            ]}
            rows={data?.statuses}
          />
        </div>
      </div>

      {stuckItemsModal?.action && (
        <Modal title={`Stuck ${normalizeStuckStatus(stuckItemsModal.status)} items • ${formatEnumLabel(stuckItemsModal.action)}`} onClose={() => setStuckItemsModal(null)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                status={stuckItemsData?.status || normalizeStuckStatus(stuckItemsModal.status)} • staleMinutes={staleMinutes} • generated {formatDateTime(stuckItemsData?.generatedAt)}
              </div>
              <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn-neutral btn-sm"
                  onClick={() => setStuckItemsPage((p) => Math.max(0, p - 1))}
                  disabled={stuckItemsLoading || stuckItemsPage === 0}
                >
                  ←
                </button>
                <button
                  type="button"
                  className="btn-neutral btn-sm"
                  onClick={() => setStuckItemsPage((p) => p + 1)}
                  disabled={stuckItemsLoading || ((stuckItemsPage + 1) * stuckItemsSize >= (Number(stuckItemsData?.totalCount) || 0))}
                >
                  →
                </button>
                <span style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  Page {stuckItemsPage + 1} • Total {formatNumber(stuckItemsData?.totalCount || 0)}
                </span>
              </div>
            </div>

            {stuckItemsError && (
              <div style={{ color: '#b91c1c', fontWeight: 700, border: '1px solid #fecdd3', background: '#fef2f2', borderRadius: '10px', padding: '0.6rem 0.75rem' }}>
                {stuckItemsError}
              </div>
            )}

            <Table
              columns={[
                { key: 'transactionId', label: 'Transaction ID' },
                { key: 'reference', label: 'Reference' },
                { key: 'status', label: 'Status', render: (row) => row.status || normalizeStuckStatus(stuckItemsModal?.status) },
                {
                  key: 'user',
                  label: 'User',
                  render: (row) => row.username || row.userName || row.userFullName || row.customer || row.customerName || '—'
                },
                { key: 'updatedAt', label: 'Updated', render: (row) => formatDateTime(row.updatedAt) },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (row) => (
                    <div style={{ display: 'grid', gap: '0.35rem' }}>
                      <TableActions><div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {normalizeStuckStatus(row?.status || stuckItemsModal?.status) === 'EXECUTING' && (
                          <button
                            type="button"
                            className="btn-primary btn-sm"
                            onClick={() => runReplayFulfillment(row)}
                            disabled={Boolean(stuckRowActionLoading[row.transactionId || row.id]) || !resolveRailLabelFromType(row?.paymentMethodType)}
                            title={!resolveRailLabelFromType(row?.paymentMethodType) ? 'Unknown payment method type for rail detection' : ''}
                          >
                            {stuckRowActionLoading[row.transactionId || row.id] ? 'Replaying...' : 'Replay Fulfillment'}
                          </button>
                        )}
                        {normalizeStuckStatus(row?.status || stuckItemsModal?.status) === 'EXECUTING' && isAvadaPayRow(row) && (
                          <button
                            type="button"
                            className="btn-neutral btn-sm"
                            onClick={() => checkProviderStatus(row)}
                            disabled={Boolean(stuckRowActionLoading[row.transactionId || row.id])}
                          >
                            Check Provider Status
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-neutral btn-sm"
                          onClick={() => router.push(`/dashboard/transactions?transactionId=${encodeURIComponent(row.transactionId)}`)}
                        >
                          Open
                        </button>
                      </div></TableActions>
                      {stuckRowActionError[row.transactionId || row.id] && (
                        <div style={{ color: '#b91c1c', fontSize: '12px', fontWeight: 700 }}>{stuckRowActionError[row.transactionId || row.id]}</div>
                      )}
                      {stuckRowProviderStatus[row.transactionId || row.id] && (
                        <div style={{ color: 'var(--muted)', fontSize: '12px', whiteSpace: 'pre-wrap' }}>{stuckRowProviderStatus[row.transactionId || row.id]}</div>
                      )}
                    </div>
                  )
                }
              ]}
              rows={stuckItemsData?.items || []}
              emptyLabel={stuckItemsLoading ? 'Loading stuck items...' : 'No stuck items found for this action.'}
            />
          </div>
        </Modal>
      )}

      {showRevenueBreakdown && (
        <Modal title={t('dashboard.revenueBreakdownTitle')} onClose={() => setShowRevenueBreakdown(false)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              {t('dashboard.revenueBreakdownHelp')}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.6rem' }}>
              {[
              { label: t('dashboard.bookedRevenue'), value: formatCurrency(totalRevenue) },
              { label: t('dashboard.fullyRealized'), value: formatCurrency(totalPaidRevenue) },
              { label: t('dashboard.openLoanExposure'), value: formatCurrency(totalUnpaidRevenue) },
                { label: 'Fees', value: formatCurrency(getFeeValue(totals)) },
                { label: 'Commission', value: formatCurrency(getCommissionValue(totals)) },
                { label: 'FX margin', value: formatCurrency(getFxMarginValue(totals)) },
                { label: 'Interest revenue', value: formatCurrency(getInterestRevenueValue(totals)) }
              ].map((item) => (
                <div
                  key={item.label}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.15rem',
                    padding: '0.6rem',
                    border: '1px solid var(--border)',
                    borderRadius: '10px'
                  }}
                >
                  <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{item.label}</div>
                  <div style={{ fontWeight: 800, fontSize: '18px' }}>{item.value}</div>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {showCompletedBreakdown && (
        <Modal title={t('dashboard.completedBreakdownTitle')} onClose={() => setShowCompletedBreakdown(false)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              {t('dashboard.completedBreakdownHelp')}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.6rem' }}>
              {[
                { label: t('dashboard.completed'), value: formatNumber(totals.completedCount), tone: '#16a34a' },
                { label: t('dashboard.volume'), value: formatCurrency(totals.completedVolume), tone: '#0f172a' },
                { label: t('dashboard.bookedRevenue'), value: formatCurrency(totalRevenue), tone: '#15803d' },
                { label: t('dashboard.providerFees'), value: formatCurrency(providerFeesTotal), tone: '#f97316' },
                { label: 'FX margin', value: formatCurrency(getFxMarginValue(totals)), tone: '#0891b2' },
                { label: 'Interest revenue', value: formatCurrency(getInterestRevenueValue(totals)), tone: '#4f46e5' },
                { label: t('dashboard.grossProfit'), value: formatCurrency(grossProfit), tone: '#2563eb' },
                { label: t('dashboard.referralCost'), value: formatCurrency(totalReferralCost), tone: '#ea580c' },
                { label: t('dashboard.resellerCost'), value: formatCurrency(totalResellerCost), tone: '#be185d' },
                { label: t('dashboard.netRevenue'), value: formatCurrency(totalNetRevenue), tone: '#15803d' }
              ].map((item) => (
                <div
                  key={item.label}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.15rem',
                    padding: '0.6rem',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    background: item.label === t('dashboard.grossProfit') ? 'rgba(37, 99, 235, 0.08)' : 'var(--surface)'
                  }}
                >
                  <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{item.label}</div>
                  <div style={{ fontWeight: 800, fontSize: '18px', color: item.tone }}>{item.value}</div>
                </div>
              ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowCompletedBreakdown(false)}>
                {t('common.close')}
              </button>
              <button type="button" className="btn-primary" onClick={() => goToTransactions('COMPLETED')}>
                {t('dashboard.viewCompletedTransactions')}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showCustomerLiabilities && (
        <Modal title="Customer Funds Liability" onClose={() => setShowCustomerLiabilities(false)}>
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
                gap: '0.75rem',
                padding: '1rem',
                border: '1px solid var(--border)',
                borderRadius: '12px',
                background: 'var(--accent-soft)'
              }}
            >
              <div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', fontWeight: 700 }}>TOTAL OWED, INCLUDING ACCRUED INTEREST</div>
                <div style={{ fontWeight: 900, fontSize: 'clamp(1.8rem, 4vw, 2.5rem)', lineHeight: 1.1, marginTop: '0.3rem' }}>
                  {formatCurrency(customerLiabilities.totalOwedToCustomersWithAccruedSavingsInterest)}
                </div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.4rem' }}>Current snapshot for the active account filters</div>
              </div>
              <div style={{ alignSelf: 'center', paddingLeft: '0.75rem', borderLeft: '1px solid var(--border)' }}>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Principal liability</div>
                <div style={{ fontWeight: 800, fontSize: '18px', marginTop: '0.15rem' }}>{formatCurrency(customerLiabilities.totalOwedToCustomers)}</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.5rem' }}>
                  + {formatCurrency(customerLiabilities.savingsAccruedInterest)} accrued savings interest
                </div>
              </div>
            </div>

            <section style={{ display: 'grid', gap: '0.55rem' }}>
              <div style={{ fontWeight: 800 }}>Consolidated USD breakdown</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', border: '1px solid var(--border)', borderRadius: '12px', overflow: 'hidden' }}>
                {[
                  { label: 'Fiat wallets', amount: customerLiabilities.walletFiatBalances },
                  { label: 'Crypto', amount: customerLiabilities.cryptoFiatBalances, note: 'USD value' },
                  { label: 'Savings principal', amount: customerLiabilities.savingsLiability },
                  { label: 'Savings interest', amount: customerLiabilities.savingsAccruedInterest }
                ].map((item) => (
                  <div key={item.label} style={{ padding: '0.8rem', borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
                    <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{item.label}{item.note ? ` · ${item.note}` : ''}</div>
                    <div style={{ fontWeight: 800, fontSize: '17px', marginTop: '0.25rem' }}>{formatCurrency(item.amount)}</div>
                  </div>
                ))}
              </div>
            </section>

            <section style={{ display: 'grid', gap: '0.55rem' }}>
              <div>
                <div style={{ fontWeight: 800 }}>Native liability by currency</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.2rem' }}>
                  Native amounts stay separate by currency. Crypto quantities are rounded to six decimal places for display.
                </div>
              </div>
              {activeLiabilityCurrencies.length === 0 ? (
                <div style={{ padding: '0.85rem', border: '1px solid var(--border)', borderRadius: '10px', color: 'var(--muted)' }}>
                  No native-currency liability breakdown returned.
                </div>
              ) : (
                <div style={{ display: 'grid', gap: '0.55rem' }}>
                  {activeLiabilityCurrencies.map((row) => {
                    const cryptoOnly = hasNonZeroAmount(row.cryptoBalances) && !hasNonZeroAmount(row.walletFiatBalances) && !hasNonZeroAmount(row.savingsLiability);
                    const precision = cryptoOnly ? 6 : 2;
                    const components = [
                      { label: 'Fiat wallets', value: row.walletFiatBalances, precision: 2 },
                      { label: 'Crypto', value: row.cryptoBalances, precision: 6 },
                      { label: 'Savings', value: row.savingsLiability, precision: 2 },
                      { label: 'Interest', value: row.savingsAccruedInterest, precision: 2 }
                    ].filter((item) => hasNonZeroAmount(item.value));
                    return (
                      <div key={row.currency} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', padding: '0.75rem 0.85rem', border: '1px solid var(--border)', borderRadius: '10px' }}>
                        <div style={{ flex: '0 0 70px', fontWeight: 900, fontSize: '16px' }}>{row.currency}</div>
                        <div style={{ flex: '1 1 320px', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                          {components.map((item) => (
                            <div key={item.label} style={{ minWidth: 'min(105px, 100%)' }}>
                              <div style={{ color: 'var(--muted)', fontSize: '11px' }}>{item.label}</div>
                              <div style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', marginTop: '0.1rem' }}>{formatRoundedNativeAmount(item.value, row.currency, item.precision)}</div>
                            </div>
                          ))}
                        </div>
                        <div style={{ flex: '0 1 190px', marginLeft: 'auto', textAlign: 'right' }}>
                          <div style={{ color: 'var(--muted)', fontSize: '11px' }}>Total incl. interest</div>
                          <div style={{ fontWeight: 900, fontVariantNumeric: 'tabular-nums', marginTop: '0.1rem' }}>
                            {formatRoundedNativeAmount(row.totalOwedToCustomersWithAccruedSavingsInterest, row.currency, precision)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {zeroLiabilityCurrencies.length > 0 ? (
                <details style={{ borderTop: '1px solid var(--border)', paddingTop: '0.65rem' }}>
                  <summary style={{ cursor: 'pointer', color: 'var(--muted)', fontSize: '12px', fontWeight: 700 }}>
                    {zeroLiabilityCurrencies.length} {zeroLiabilityCurrencies.length === 1 ? 'currency has' : 'currencies have'} no current liability
                  </summary>
                  <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.5rem' }}>
                    {zeroLiabilityCurrencies.map((row) => row.currency).join(', ')}
                  </div>
                </details>
              ) : null}
            </section>
          </div>
        </Modal>
      )}

      {showFiatHoldings && (
        <Modal title="Fiat Wallet Holdings" onClose={() => setShowFiatHoldings(false)}>
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem', padding: '1rem', border: '1px solid var(--border)', borderRadius: '12px', background: 'var(--accent-soft)' }}>
              <div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', fontWeight: 700 }}>AVAILABLE USD VALUE</div>
                <div style={{ fontWeight: 900, fontSize: 'clamp(1.8rem, 4vw, 2.5rem)', lineHeight: 1.1, marginTop: '0.3rem' }}>{formatCurrency(holdings.fiatBalanceTotal)}</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.4rem' }}>Current fiat-wallet snapshot for the active account filters</div>
              </div>
              <div style={{ alignSelf: 'center', paddingLeft: '0.75rem', borderLeft: '1px solid var(--border)' }}>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Coverage</div>
                <div style={{ fontWeight: 800, fontSize: '18px', marginTop: '0.15rem' }}>{formatNumber(fiatHoldingsRows.length)} currencies</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.5rem' }}>
                  {formatNumber(fiatHoldingsRows.reduce((total, row) => total + (Number(row.walletCount) || 0), 0))} contributing wallets
                </div>
              </div>
            </div>
            {fiatValuationIncomplete ? (
              <div style={{ padding: '0.7rem', border: '1px solid var(--warning)', borderRadius: '10px', color: 'var(--warning)', fontWeight: 700 }}>
                USD valuation is unavailable for one or more currencies. The fiat USD total includes only holdings with an available valuation and is incomplete.
              </div>
            ) : null}
            <section style={{ display: 'grid', gap: '0.55rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontWeight: 800 }}>Balance by currency</div>
                  <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.2rem' }}>Native balances stay separate. USD values use the configured currency-product rates.</div>
                </div>
                <button type="button" className="btn-neutral btn-sm" disabled={loading || refreshing} onClick={() => fetchDashboard()}>
                  {loading || refreshing ? 'Refreshing…' : 'Refresh holdings'}
                </button>
              </div>
              {fiatHoldingsRows.length === 0 ? (
                <div style={{ padding: '0.85rem', border: '1px solid var(--border)', borderRadius: '10px', color: 'var(--muted)' }}>No fiat wallet holdings.</div>
              ) : (
                <div style={{ display: 'grid', gap: '0.55rem' }}>
                  {fiatHoldingsRows.map((row) => (
                    <div key={row.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', padding: '0.75rem 0.85rem', border: '1px solid var(--border)', borderRadius: '10px' }}>
                      <div style={{ flex: '0 0 70px', fontWeight: 900, fontSize: '16px' }}>{row.currency}</div>
                      <div style={{ flex: '1 1 260px' }}>
                        <div style={{ color: 'var(--muted)', fontSize: '11px' }}>{row.displayName} · Product {row.currencyProductId}</div>
                        <div style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums', marginTop: '0.1rem' }}>{formatNativeCurrency(row.balance, row.currency)}</div>
                      </div>
                      <div style={{ flex: '0 1 130px' }}>
                        <div style={{ color: 'var(--muted)', fontSize: '11px' }}>Wallets</div>
                        <div style={{ fontWeight: 700, marginTop: '0.1rem' }}>{formatNumber(row.walletCount)}</div>
                      </div>
                      <div style={{ flex: '0 1 170px', marginLeft: 'auto', textAlign: 'right' }}>
                        <div style={{ color: 'var(--muted)', fontSize: '11px' }}>USD value</div>
                        <div style={{ fontWeight: 900, marginTop: '0.1rem' }}>
                          {row.usdValuationAvailable ? formatCurrency(row.balanceFiat) : <span style={{ color: 'var(--warning)' }}>Unavailable</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Wallet counts include zero-balance wallets. Sandbox wallets and migrated legacy balances are excluded by the backend.</div>
            </section>
          </div>
        </Modal>
      )}

      {showHoldings && (
        <Modal title="Crypto Holdings" onClose={() => setShowHoldings(false)}>
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem', padding: '1rem', border: '1px solid var(--border)', borderRadius: '12px', background: 'var(--accent-soft)' }}>
              <div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', fontWeight: 700 }}>TOTAL USD VALUE</div>
                <div style={{ fontWeight: 900, fontSize: 'clamp(1.8rem, 4vw, 2.5rem)', lineHeight: 1.1, marginTop: '0.3rem' }}>{formatCurrency(holdings.cryptoBalanceFiat)}</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.4rem' }}>Current crypto snapshot for the active account filters</div>
              </div>
              <div style={{ alignSelf: 'center', paddingLeft: '0.75rem', borderLeft: '1px solid var(--border)' }}>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Holdings</div>
                <div style={{ fontWeight: 800, fontSize: '18px', marginTop: '0.15rem' }}>{formatNumber(cryptoHoldingsRows.length)} asset networks</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.5rem' }}>Native quantities remain separate by asset and network</div>
              </div>
            </div>
            <section style={{ display: 'grid', gap: '0.55rem' }}>
              <div>
                <div style={{ fontWeight: 800 }}>Holdings by asset and network</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.2rem' }}>Native quantities are rounded to six decimal places for display.</div>
              </div>
              {cryptoHoldingsRows.length === 0 ? (
                <div style={{ padding: '0.85rem', border: '1px solid var(--border)', borderRadius: '10px', color: 'var(--muted)' }}>No crypto holdings.</div>
              ) : (
                <div style={{ display: 'grid', gap: '0.55rem' }}>
                  {cryptoHoldingsRows.map((row) => (
                    <div key={row.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', padding: '0.75rem 0.85rem', border: '1px solid var(--border)', borderRadius: '10px' }}>
                      <div style={{ flex: '0 0 70px', fontWeight: 900, fontSize: '16px' }}>{row.symbol}</div>
                      <div style={{ flex: '1 1 280px' }}>
                        <div style={{ color: 'var(--muted)', fontSize: '11px' }}>{row.asset}</div>
                        <div style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums', marginTop: '0.1rem' }}>{formatRoundedNativeAmount(row.balance, row.symbol, 6)}</div>
                      </div>
                      <div style={{ flex: '0 1 170px', marginLeft: 'auto', textAlign: 'right' }}>
                        <div style={{ color: 'var(--muted)', fontSize: '11px' }}>USD value</div>
                        <div style={{ fontWeight: 900, marginTop: '0.1rem' }}>{formatCurrency(row.balanceFiat)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </Modal>
      )}

      {showSavingsBreakdown && (
        <Modal title={t('dashboard.savingsAggregatesTitle')} onClose={() => setShowSavingsBreakdown(false)}>
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem', padding: '1rem', border: '1px solid var(--border)', borderRadius: '12px', background: 'var(--accent-soft)' }}>
              <div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', fontWeight: 700 }}>CURRENT LIABILITY, INCLUDING INTEREST</div>
                <div style={{ fontWeight: 900, fontSize: 'clamp(1.8rem, 4vw, 2.5rem)', lineHeight: 1.1, marginTop: '0.3rem' }}>{formatCurrency(savingsAggregates.currentAllLiabilityWithAccruedInterest)}</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.4rem' }}>Current savings principal, group treasury, and accrued personal-savings interest</div>
              </div>
              <div style={{ alignSelf: 'center', paddingLeft: '0.75rem', borderLeft: '1px solid var(--border)' }}>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Current principal and treasury</div>
                <div style={{ fontWeight: 800, fontSize: '18px', marginTop: '0.15rem' }}>{formatCurrency(savingsAggregates.currentAllLiability)}</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.5rem' }}>+ {formatCurrency(savingsAggregates.allAccruedInterest)} accrued interest</div>
              </div>
            </div>

            <section style={{ display: 'grid', gap: '0.55rem' }}>
              <div style={{ fontWeight: 800 }}>Consolidated USD breakdown</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 165px), 1fr))', border: '1px solid var(--border)', borderRadius: '12px', overflow: 'hidden' }}>
                {[
                  { label: 'Open savings', amount: savingsAggregates.currentOpenSavingsLiability },
                  { label: 'Locked savings', amount: savingsAggregates.currentLockedSavingsLiability },
                  { label: 'Likelemba treasury', amount: savingsAggregates.currentLikelembaLiability },
                  { label: 'AVEC treasury', amount: savingsAggregates.currentAvecLiability },
                  { label: 'Accrued interest', amount: savingsAggregates.allAccruedInterest }
                ].map((item) => (
                  <div key={item.label} style={{ padding: '0.8rem', borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
                    <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{item.label}</div>
                    <div style={{ fontWeight: 800, fontSize: '17px', marginTop: '0.25rem' }}>{formatCurrency(item.amount)}</div>
                  </div>
                ))}
              </div>
            </section>

            <section style={{ display: 'grid', gap: '0.55rem' }}>
              <div>
                <div style={{ fontWeight: 800 }}>Current liability by currency</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.2rem' }}>Native amounts stay separate by currency and are rounded to two decimal places for display.</div>
              </div>
              {currentSavingsByCurrency.length === 0 ? (
                <div style={{ padding: '0.85rem', border: '1px solid var(--border)', borderRadius: '10px', color: 'var(--muted)' }}>No current native-currency savings liability.</div>
              ) : (
                <div style={{ display: 'grid', gap: '0.55rem' }}>
                  {currentSavingsByCurrency.map((row) => {
                    const components = [
                      { label: 'Open', value: row.currentOpenSavingsLiability },
                      { label: 'Locked', value: row.currentLockedSavingsLiability },
                      { label: 'Likelemba', value: row.currentLikelembaLiability },
                      { label: 'AVEC', value: row.currentAvecLiability },
                      { label: 'Interest', value: row.allAccruedInterest }
                    ].filter((item) => hasNonZeroAmount(item.value));
                    return (
                      <div key={row.currency} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', padding: '0.75rem 0.85rem', border: '1px solid var(--border)', borderRadius: '10px' }}>
                        <div style={{ flex: '0 0 70px', fontWeight: 900, fontSize: '16px' }}>{row.currency}</div>
                        <div style={{ flex: '1 1 340px', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                          {components.map((item) => (
                            <div key={item.label} style={{ minWidth: 'min(105px, 100%)' }}>
                              <div style={{ color: 'var(--muted)', fontSize: '11px' }}>{item.label}</div>
                              <div style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', marginTop: '0.1rem' }}>{formatRoundedNativeAmount(item.value, row.currency, 2)}</div>
                            </div>
                          ))}
                        </div>
                        <div style={{ flex: '0 1 190px', marginLeft: 'auto', textAlign: 'right' }}>
                          <div style={{ color: 'var(--muted)', fontSize: '11px' }}>Total incl. interest</div>
                          <div style={{ fontWeight: 900, fontVariantNumeric: 'tabular-nums', marginTop: '0.1rem' }}>{formatRoundedNativeAmount(row.currentAllLiabilityWithAccruedInterest, row.currency, 2)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <details style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 800 }}>Historical deposits and contributions</summary>
              <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.35rem' }}>Historical amounts can be larger than current liability after withdrawals.</div>
              <div style={{ display: 'grid', gap: '0.55rem', marginTop: '0.65rem' }}>
                {savingsByCurrency.map((row) => (
                  <div key={row.currency} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', padding: '0.65rem 0.75rem', border: '1px solid var(--border)', borderRadius: '10px' }}>
                    <div style={{ flex: '0 0 70px', fontWeight: 900 }}>{row.currency}</div>
                    <div style={{ flex: '1 1 360px', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                      {[
                        { label: 'Open', value: row.openSavings },
                        { label: 'Locked', value: row.lockedSavings },
                        { label: 'Likelemba', value: row.likelemba },
                        { label: 'AVEC', value: row.avec }
                      ].filter((item) => hasNonZeroAmount(item.value)).map((item) => (
                        <div key={item.label} style={{ minWidth: 'min(105px, 100%)' }}>
                          <div style={{ color: 'var(--muted)', fontSize: '11px' }}>{item.label}</div>
                          <div style={{ fontWeight: 700, marginTop: '0.1rem' }}>{formatRoundedNativeAmount(item.value, row.currency, 2)}</div>
                        </div>
                      ))}
                    </div>
                    <div style={{ flex: '0 1 170px', marginLeft: 'auto', textAlign: 'right' }}>
                      <div style={{ color: 'var(--muted)', fontSize: '11px' }}>Historical total</div>
                      <div style={{ fontWeight: 900, marginTop: '0.1rem' }}>{formatRoundedNativeAmount(row.all, row.currency, 2)}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: '0.75rem', padding: '0.75rem', border: '1px solid var(--border)', borderRadius: '10px' }}>
                <div style={{ color: 'var(--muted)', fontSize: '11px' }}>Consolidated historical USD total</div>
                <div style={{ fontWeight: 900, fontSize: '18px', marginTop: '0.15rem' }}>{formatCurrency(savingsAggregates.all)}</div>
              </div>
            </details>
          </div>
        </Modal>
      )}

      {showLoanBreakdown && (
        <Modal
          title={
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span>Loan details</span>
              <div className="pill" style={{ background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 900, fontSize: '13px' }}>
                {dateLabel}
              </div>
            </div>
          }
          onClose={() => setShowLoanBreakdown(false)}
        >
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Loan amount percentages are based on disbursed principal. Open-loan risk percentages use either total open loans or total approved loans, and archived-loan percentages use archived totals.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.6rem' }}>
              {[
                { label: 'Disbursed principal', value: formatCurrency(metrics?.loanDisbursedVolume), sub: `Loans disbursed ${formatNumber(metrics?.loansDisbursed)}` },
                { label: 'Collected interest', value: formatCurrency(metrics?.loanInterestVolume), sub: `USD-normalized from repayments • Of disbursed principal ${formatPercentage(metrics?.loanInterestVolumePercentage)}` },
                { label: 'Total due volume', value: formatCurrency(metrics?.loanDueVolume), sub: `Of disbursed principal ${formatPercentage(metrics?.loanDueVolumePercentage)}` },
                { label: 'Paid back volume', value: formatCurrency(metrics?.loanPaidBackVolume), sub: `Of disbursed principal ${formatPercentage(metrics?.loanPaidBackVolumePercentage)}` },
                { label: 'Outstanding balance', value: formatCurrency(metrics?.loansOutstanding), sub: `Open loans ${formatNumber(metrics?.loansOpen)} • Of disbursed principal ${formatPercentage(metrics?.loansOutstandingPercentage)}` },
                { label: 'Penalties total', value: formatCurrency(metrics?.loansFinesApplied), sub: `Of disbursed principal ${formatPercentage(metrics?.loansFinesAppliedPercentage)}` },
                {
                  label: 'Late outstanding',
                  value: formatCurrency(metrics?.loansOutstandingLate),
                  sub: `Late open loans ${formatNumber(metrics?.loansOpenLate)} • Of disbursed principal ${formatPercentage(metrics?.loansOutstandingLatePercentage)}`
                },
                {
                  label: 'Current outstanding',
                  value: formatCurrency(metrics?.loansOutstandingCurrent),
                  sub: `Current open loans ${formatNumber(metrics?.loansOpenCurrent)} • Of disbursed principal ${formatPercentage(metrics?.loansOutstandingCurrentPercentage)}`
                }
              ].map((item) => (
                <div
                  key={item.label}
                  style={{
                    display: 'grid',
                    gap: '0.15rem',
                    padding: '0.6rem',
                    border: '1px solid var(--border)',
                    borderRadius: '10px'
                  }}
                >
                  <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{item.label}</div>
                  <div style={{ fontWeight: 800, fontSize: '18px' }}>{item.value}</div>
                  <div style={{ fontSize: '12px', color: 'var(--muted)' }}>{item.sub}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '0.75rem' }}>
              <div className="card" style={{ display: 'grid', gap: '0.4rem', padding: '0.75rem' }}>
                <div style={{ fontWeight: 800 }}>Loan volume</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Principal, collected interest, due, paid back, and outstanding.</div>
                <div style={{ height: 220 }}>
                  <ResponsiveContainer>
                    <BarChart
                      data={[
                        { name: 'Disbursed', amount: Number(metrics?.loanDisbursedVolume) || 0 },
                        { name: 'Collected interest (USD)', amount: Number(metrics?.loanInterestVolume) || 0 },
                        { name: 'Due', amount: Number(metrics?.loanDueVolume) || 0 },
                        { name: 'Paid back', amount: Number(metrics?.loanPaidBackVolume) || 0 },
                        { name: 'Outstanding', amount: Number(metrics?.loansOutstanding) || 0 }
                      ]}
                      margin={{ top: 10, right: 10, bottom: 0, left: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis tickFormatter={(value) => formatNumber(value)} tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(value) => [formatCurrency(value), 'Amount']} />
                      <Bar dataKey="amount" fill="#2563eb" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="card" style={{ display: 'grid', gap: '0.4rem', padding: '0.75rem' }}>
                <div style={{ fontWeight: 800 }}>Loan lifecycle</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Approved portfolio split into open and closed loans.</div>
                <div style={{ height: 220 }}>
                  <ResponsiveContainer>
                    <BarChart
                      data={[
                        { name: 'Approved', count: Number(metrics?.loansApprovedTotal) || 0 },
                        { name: 'Closed', count: Number(metrics?.loansClosed) || 0 },
                        { name: 'Open', count: Number(metrics?.loansOpen) || 0 }
                      ]}
                      margin={{ top: 10, right: 10, bottom: 0, left: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(value) => [formatNumber(value), 'Loans']} />
                      <Bar dataKey="count" fill="#0f766e" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="card" style={{ display: 'grid', gap: '0.4rem', padding: '0.75rem' }}>
                <div style={{ fontWeight: 800 }}>Outstanding split</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Current vs late outstanding balances.</div>
                <div style={{ height: 220 }}>
                  <ResponsiveContainer>
                    <BarChart
                      data={[
                        { name: 'Current', amount: Number(metrics?.loansOutstandingCurrent) || 0 },
                        { name: 'Late', amount: Number(metrics?.loansOutstandingLate) || 0 }
                      ]}
                      margin={{ top: 10, right: 10, bottom: 0, left: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis tickFormatter={(value) => formatNumber(value)} tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(value) => [formatCurrency(value), 'Outstanding']} />
                      <Bar dataKey="amount" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="card" style={{ display: 'grid', gap: '0.4rem', padding: '0.75rem' }}>
                <div style={{ fontWeight: 800 }}>Archived debt</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Paid vs remaining archived debt balance.</div>
                <div style={{ height: 220 }}>
                  <ResponsiveContainer>
                    <BarChart
                      data={[
                        { name: 'Paid', amount: Number(metrics?.archivedLoansPaidAmount) || 0 },
                        { name: 'Remaining', amount: Number(metrics?.archivedLoansRemainingAmount) || 0 }
                      ]}
                      margin={{ top: 10, right: 10, bottom: 0, left: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis tickFormatter={(value) => formatNumber(value)} tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(value) => [formatCurrency(value), 'Archived debt']} />
                      <Bar dataKey="amount" fill="#7c3aed" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              <div style={{ fontWeight: 800 }}>Portfolio volume</div>
              <Table
                columns={[
                  { key: 'label', label: 'Metric' },
                  { key: 'amount', label: 'Amount', render: (row) => formatCurrency(row.amount) },
                  { key: 'percentage', label: 'Of disbursed principal %', render: (row) => (row.percentage === null || row.percentage === undefined ? '—' : formatPercentage(row.percentage)) }
                ]}
                rows={[
                  { label: 'Disbursed principal', amount: metrics?.loanDisbursedVolume, percentage: null },
                  { label: 'Collected interest (USD)', amount: metrics?.loanInterestVolume, percentage: metrics?.loanInterestVolumePercentage },
                  { label: 'Total due volume', amount: metrics?.loanDueVolume, percentage: metrics?.loanDueVolumePercentage },
                  { label: 'Paid back volume', amount: metrics?.loanPaidBackVolume, percentage: metrics?.loanPaidBackVolumePercentage },
                  { label: 'Outstanding balance', amount: metrics?.loansOutstanding, percentage: metrics?.loansOutstandingPercentage }
                ]}
              />
            </div>
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              <div style={{ fontWeight: 800 }}>Lifecycle</div>
              <Table
                columns={[
                  { key: 'label', label: 'Metric' },
                  { key: 'count', label: 'Count', render: (row) => formatNumber(row.count) },
                  { key: 'percentage', label: 'Of approved loans %', render: (row) => (row.percentage === null || row.percentage === undefined ? '—' : formatPercentage(row.percentage)) }
                ]}
                rows={[
                  { label: 'Approved loans', count: metrics?.loansApprovedTotal, percentage: null },
                  { label: 'Open loans', count: metrics?.loansOpen, percentage: metrics?.loansOpenPercentage },
                  { label: 'Closed loans', count: metrics?.loansClosed, percentage: metrics?.loansClosedPercentage }
                ]}
              />
            </div>
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              <div style={{ fontWeight: 800 }}>Open-loan risk split</div>
              <Table
                columns={[
                  { key: 'label', label: 'Metric' },
                  { key: 'count', label: 'Count', render: (row) => formatNumber(row.count) },
                  { key: 'openShare', label: 'Of open loans %', render: (row) => formatPercentage(row.openShare) },
                  { key: 'totalShare', label: 'Of approved loans %', render: (row) => formatPercentage(row.totalShare) },
                  { key: 'amount', label: 'Outstanding amount', render: (row) => formatCurrency(row.amount) },
                  { key: 'amountShare', label: 'Of disbursed principal %', render: (row) => formatPercentage(row.amountShare) }
                ]}
                rows={[
                  {
                    label: 'Late open loans',
                    count: metrics?.loansOpenLate,
                    openShare: metrics?.loansOpenLatePercentage,
                    totalShare: metrics?.loansOpenLatePercentageOfTotal,
                    amount: metrics?.loansOutstandingLate,
                    amountShare: metrics?.loansOutstandingLatePercentage
                  },
                  {
                    label: 'Current open loans',
                    count: metrics?.loansOpenCurrent,
                    openShare: metrics?.loansOpenCurrentPercentage,
                    totalShare: metrics?.loansOpenCurrentPercentageOfTotal,
                    amount: metrics?.loansOutstandingCurrent,
                    amountShare: metrics?.loansOutstandingCurrentPercentage
                  }
                ]}
              />
            </div>
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              <div style={{ fontWeight: 800 }}>Penalties</div>
              <Table
                columns={[
                  { key: 'label', label: 'Metric' },
                  { key: 'amount', label: 'Amount', render: (row) => formatCurrency(row.amount) },
                  { key: 'percentage', label: 'Of disbursed principal %', render: (row) => formatPercentage(row.percentage) }
                ]}
                rows={[
                  { label: 'Penalties applied', amount: metrics?.loansFinesApplied, percentage: metrics?.loansFinesAppliedPercentage },
                  { label: 'Penalties collected', amount: metrics?.loansFinesCollected, percentage: metrics?.loansFinesCollectedPercentage },
                  { label: 'Penalties outstanding', amount: metrics?.loansFinesOutstanding, percentage: metrics?.loansFinesOutstandingPercentage }
                ]}
              />
            </div>
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              <div style={{ fontWeight: 800 }}>Archived debt</div>
              <Table
                columns={[
                  { key: 'label', label: 'Metric' },
                  { key: 'count', label: 'Count', render: (row) => (row.count === null || row.count === undefined ? '—' : formatNumber(row.count)) },
                  { key: 'countPercentage', label: 'Of archived loans %', render: (row) => (row.countPercentage === null || row.countPercentage === undefined ? '—' : formatPercentage(row.countPercentage)) },
                  { key: 'amount', label: 'Amount', render: (row) => (row.amount === null || row.amount === undefined ? '—' : formatCurrency(row.amount)) },
                  { key: 'amountPercentage', label: 'Of archived debt %', render: (row) => (row.amountPercentage === null || row.amountPercentage === undefined ? '—' : formatPercentage(row.amountPercentage)) }
                ]}
                rows={[
                  { label: 'Archived loans', count: metrics?.archivedLoansCount, countPercentage: null, amount: metrics?.archivedLoansAmount, amountPercentage: null },
                  { label: 'Archived loans still unpaid', count: metrics?.archivedLoansOpenCount, countPercentage: metrics?.archivedLoansOpenPercentage, amount: metrics?.archivedLoansRemainingAmount, amountPercentage: metrics?.archivedLoansRemainingPercentage },
                  { label: 'Archived loans settled', count: metrics?.archivedLoansSettledCount, countPercentage: metrics?.archivedLoansSettledPercentage, amount: metrics?.archivedLoansPaidAmount, amountPercentage: metrics?.archivedLoansPaidPercentage }
                ]}
              />
            </div>
          </div>
        </Modal>
      )}

    </div>
  );
}
