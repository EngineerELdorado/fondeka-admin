'use client';

import { useCatalogCodes } from '@/lib/use-catalog-codes';
import { CRYPTO_ASSETS } from '@/lib/crypto-catalog';

import { CountrySelect } from '@/components/CountrySelect';

import TableActions from '@/components/TableActions';

import ResponsiveTable from '@/components/ResponsiveTable';

import { CatalogSelect } from '@/components/CatalogSelect';
import { RegulatorRecord, PresentationSelect, NonRegulatorContent, PresentationLink as Link, RegulatorField, RegulatorList } from '@/components/RegulatorPresentation';

import { regulatorVisibleFields, isRegulatorRestrictedRecord } from '@/lib/regulator-presentation';

import { useAuth } from '@/contexts/AuthContext';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { AnnouncementPopupFields } from '@/components/AnnouncementPopupFields';
import { announcementPopupDraft, notificationAnnouncementPayload } from '@/lib/announcement-popup';

import { useToast } from '@/contexts/ToastContext';
import { BusinessToolsAccountPanel } from '@/components/BusinessToolsAccountPanel';
import BusinessApiMobileMoneyCountriesPanel from '@/components/BusinessApiMobileMoneyCountriesPanel';
import CrossBorderDestinationsPanel from '@/components/CrossBorderDestinationsPanel';
import ResellerAccountPanel from '@/components/resellers/AccountWorkspace';
import { SandboxHistoryLink } from '@/components/business-api-sandbox/Common';
import { AccountRegulatorModePanel } from '@/components/AccountRegulatorModePanel';
import COUNTRIES from '@/data/countries';
import { paymentMethodAdminLabel, paymentMethodRouteAdminLabel } from '@/lib/payment-method-labels';
import { enhancedKycRequirementCodeOptions, enhancedKycDocumentText, enhancedKycDocumentRank, matchesEnhancedKycRequirement } from '@/lib/enhanced-kyc-documents';

const notificationAnnouncementSeverityOptions = ['INFO', 'WARNING', 'CRITICAL'];
const emptyEnhancedKycRequirementDraft = {
  code: '',
  ...enhancedKycDocumentText(''),
  required: true,
  groupCode: '',
  groupTitleEn: '',
  groupTitleFr: '',
  minRequiredInGroup: '',
  supportedFormats: 'jpg, jpeg, png, pdf',
  supportedContentTypes: 'image/jpeg, image/png, application/pdf',
  allowedSources: 'GALLERY, FILES, CAMERA',
  rank: '10'
};
const emptyWalletActionOverrideDraft = {
  depositTitleEn: '',
  depositTitleFr: '',
  depositSubtitleEn: '',
  depositSubtitleFr: '',
  depositShowSubText: true,
  withdrawTitleEn: '',
  withdrawTitleFr: '',
  withdrawSubtitleEn: '',
  withdrawSubtitleFr: '',
  withdrawShowSubText: true
};
const emptyNotificationAnnouncement = {
  ...announcementPopupDraft(),
  enabled: false,
  link: '',
  image: '',
  severity: '',
  downloadUpdate: false,
  startAt: '',
  endAt: ''
};
const createAccountRewardRuleDraft = (accountId = '') => ({
  id: '',
  inviterAccountId: accountId ? String(accountId) : '',
  action: '',
  netAmountSharePct: '',
  maxTransactions: '',
  minPoints: '',
  maxPoints: '',
  enabled: true,
  notes: ''
});
const bridgecardRegistrationModeOptions = [
  { label: 'Use global setting', value: '' },
  { label: 'Async registration - allows Bridgecard manual review', value: 'REGISTER_CARDHOLDER' },
  { label: 'Synchronous registration - verifies immediately if successful', value: 'REGISTER_CARDHOLDER_SYNCHRONOUSLY' }
];
const bridgecardRegistrationModeLabel = (value) =>
  bridgecardRegistrationModeOptions.find((option) => option.value === (value || ''))?.label || value || 'Use global setting';


const Modal = ({ title, onClose, children }) => (
  <div className="modal-backdrop">
    <div className="modal-surface" role="dialog" aria-modal="true" aria-label={title}>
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

const getCardHolderProviderProfiles = (holder) => {
  const profiles = holder?.providerProfiles || holder?.cardHolderProviderProfiles || holder?.cardProviderProfiles;
  return Array.isArray(profiles) ? profiles : [];
};

const cardHolderProviderName = (profile) =>
  String(profile?.cardProviderName || profile?.providerName || profile?.cardProvider?.cardProviderName || profile?.cardProvider?.name || '').trim().toUpperCase();

const cardHolderProviderSummary = (holder) => {
  const profiles = getCardHolderProviderProfiles(holder);
  if (!profiles.length) return [];
  return profiles.map((profile) => {
    const provider = cardHolderProviderName(profile) || `PROVIDER ${profile?.cardProviderId || profile?.providerId || '—'}`;
    const verified = profile?.verified === null || profile?.verified === undefined ? '—' : profile.verified ? 'Yes' : 'No';
    return {
      provider,
      reference: profile?.externalReference || '—',
      status: profile?.status || '—',
      verified
    };
  });
};

const cardProductProviderLabel = (mapping) => {
  if (!mapping) return '—';
  const product = mapping.cardBrandName || mapping.productName || mapping.cardProductName || `Product ${mapping.cardProductId || ''}`.trim();
  const provider = mapping.cardProviderName || mapping.providerName || `Provider ${mapping.cardProviderId || ''}`.trim();
  const label = mapping.label ? ` (${mapping.label})` : '';
  return `${product || 'Product'} → ${provider || 'Provider'}${label}`;
};

const accountEmailValue = (account) => {
  const candidates = [
    account?.email,
    account?.userEmail,
    account?.customerEmail,
    account?.contactEmail,
    account?.contact?.email,
    account?.user?.email,
    account?.username
  ];
  return String(candidates.find((value) => typeof value === 'string' && value.includes('@')) || '').trim();
};

const PHONE_VERIFICATION_REQUIRED_FEATURE_FLAG_KEY = 'account.phone_verification.required';
const ENHANCED_KYC_VERIFICATION_REQUIRED_FEATURE_FLAG_KEY = 'account.enhanced_kyc_verification.required';

const featureFlagOverrideAccountId = (entry) => entry?.accountId ?? entry?.account_id ?? entry?.account?.id ?? null;
const featureFlagOverrideEmail = (entry) => String(entry?.email ?? entry?.accountEmail ?? entry?.userEmail ?? entry?.account?.email ?? '').trim().toLowerCase();
const featureFlagOverrideTarget = (entry, accountIdValue, emailValue) => {
  const accountIdMatch = String(featureFlagOverrideAccountId(entry) ?? '') === String(accountIdValue ?? '');
  const normalizedEmail = String(emailValue || '').trim().toLowerCase();
  const entryEmail = featureFlagOverrideEmail(entry);
  if (accountIdMatch) return 'ACCOUNT';
  if (normalizedEmail && entryEmail === normalizedEmail) return 'EMAIL';
  return null;
};
const splitCsvList = (value) =>
  String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
const isBlank = (value) => value === null || value === undefined || String(value).trim() === '';
const toStringOrEmpty = (value) => (value === null || value === undefined ? '' : String(value));

const buildEnhancedKycRequirementPayload = (draft, accountIdValue) => {
  const groupCode = String(draft.groupCode || '').trim().toUpperCase();
  const minRequiredInGroup = String(draft.minRequiredInGroup || '').trim();
  const uploadList = field => splitCsvList(draft[field]).length ? splitCsvList(draft[field]) : splitCsvList(emptyEnhancedKycRequirementDraft[field]);
  return {
    purpose: 'ACCOUNT_FORCE',
    accountId: Number(accountIdValue),
    countryCode: null,
    email: null,
    code: String(draft.code || '').trim().toUpperCase(),
    titleEn: String(draft.titleEn || '').trim(),
    titleFr: String(draft.titleFr || '').trim(),
    descriptionEn: String(draft.descriptionEn || '').trim(),
    descriptionFr: String(draft.descriptionFr || '').trim(),
    required: Boolean(draft.required),
    groupCode: groupCode || null,
    groupTitleEn: String(draft.groupTitleEn || '').trim() || null,
    groupTitleFr: String(draft.groupTitleFr || '').trim() || null,
    minRequiredInGroup: minRequiredInGroup ? Number(minRequiredInGroup) : null,
    supportedFormats: uploadList('supportedFormats').map((item) => item.toLowerCase()),
    supportedContentTypes: uploadList('supportedContentTypes'),
    allowedSources: uploadList('allowedSources').map((item) => item.toUpperCase()),
    active: true,
    rank: Number(draft.rank || 0)
  };
};

const MultiSelect = ({ label, options, values, onChange, helperText }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
    <div style={{ fontWeight: 600 }}>{label}</div>
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
        gap: '0.35rem',
        maxHeight: '220px',
        overflow: 'auto',
        padding: '0.4rem',
        border: `1px solid var(--border)`,
        borderRadius: '10px',
        background: 'var(--panel, transparent)'
      }}
    >
      {options.map((option) => (
        <RegulatorField field={option} key={option}><label key={option} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '13px' }}>
          <input
            type="checkbox"
            checked={values.includes(option)}
            onChange={(e) => {
              const checked = e.target.checked;
              if (checked) {
                onChange([...values, option]);
              } else {
                onChange(values.filter((value) => value !== option));
              }
            }}
          />
          <span>{option}</span>
        </label></RegulatorField>
      ))}
    </div>
    {helperText ? <div style={{ fontSize: '12px', color: 'var(--muted)' }}>{helperText}</div> : null}
  </div>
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

const BlacklistBadge = ({ blacklisted }) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      padding: '0.2rem 0.5rem',
      borderRadius: '999px',
      fontSize: '12px',
      fontWeight: 700,
      background: blacklisted ? '#FEF2F2' : '#E5E7EB',
      color: blacklisted ? '#B91C1C' : '#374151'
    }}
  >
    {blacklisted ? 'Blacklisted' : 'Not blacklisted'}
  </span>
);

const RecoveryStatusBadge = ({ value }) => {
  const normalized = String(value || 'NONE').toUpperCase();
  const tone =
    normalized === 'READY_TO_VERIFY_DEVICE'
      ? { bg: '#ecfdf3', fg: '#166534' }
      : normalized === 'WAITING_SUPPORT_APPROVAL'
        ? { bg: '#eff6ff', fg: '#1d4ed8' }
        : normalized === 'PENDING_FACTOR_VERIFICATION'
          ? { bg: '#fefce8', fg: '#a16207' }
          : normalized === 'BLOCKED'
            ? { bg: '#fef2f2', fg: '#b91c1c' }
            : normalized === 'EXPIRED'
              ? { bg: '#fff7ed', fg: '#c2410c' }
              : { bg: '#f3f4f6', fg: '#374151' };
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
      {normalized}
    </span>
  );
};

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

const formatAmountWithCurrency = (value, currency) => {
  const formatted = formatAmount(value);
  const normalizedCurrency = String(currency || '').trim().toUpperCase();
  return formatted === '—' || !normalizedCurrency ? formatted : `${formatted} ${normalizedCurrency}`;
};

const getReferralRewardCurrency = (reward) =>
  String(
    reward?.currency ||
      reward?.pointsCurrency ||
      reward?.rewardCurrency ||
      reward?.metadata?.currency ||
      reward?.metadata?.pointsCurrency ||
      ''
  ).trim().toUpperCase();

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

const getUsdFiatWallet = (wallets) => normalizeFiatWallets(wallets).find((wallet) => wallet.currency === 'USD') || null;

const fiatWalletCurrencyOptions = (wallets) => {
  const codes = normalizeFiatWallets(wallets).map((wallet) => wallet.currency);
  const unique = Array.from(new Set(['USD', ...codes].filter(Boolean)));
  return unique.sort((a, b) => (a === 'USD' ? -1 : b === 'USD' ? 1 : a.localeCompare(b)));
};

const defaultFiatWalletCurrency = (wallets) => {
  const list = normalizeFiatWallets(wallets);
  return list.find((wallet) => wallet.currency === 'USD')?.currency || list[0]?.currency || 'USD';
};

const formatAuthState = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  return Boolean(value) ? 'ON' : 'OFF';
};

const formatNullableToggle = (value, { nullLabel = 'Inherit global default', trueLabel = 'Forced on', falseLabel = 'Forced off' } = {}) => {
  if (value === null || value === undefined || value === '') return nullLabel;
  return Boolean(value) ? trueLabel : falseLabel;
};

const formatDepositPromptThresholdValue = (value, { empty = 'Inherit global threshold' } = {}) => {
  if (value === null || value === undefined || value === '') return empty;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return String(value);
  return parsed.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const pickFirstDefined = (...values) => values.find((value) => value !== null && value !== undefined && value !== '');

const getNestedDeviceDetails = (account) => {
  const candidates = [
    account?.mobileDevice,
    account?.lastSeenDevice,
    account?.lastMobileDevice,
    account?.clientDevice,
    account?.device,
    account?.trustedDevice,
    account?.latestTrustedDevice,
    account?.deviceDetails,
    account?.mobileDeviceDetails
  ];
  return candidates.find((value) => value && typeof value === 'object' && !Array.isArray(value)) || null;
};

const resolveMobileDeviceDetails = (account) => {
  const device = getNestedDeviceDetails(account) || {};
  const pick = (...keys) => pickFirstDefined(...keys.map((key) => device?.[key]), ...keys.map((key) => account?.[key]));
  const platform = pick(
    'platform',
    'devicePlatform',
    'mobilePlatform',
    'mobileDevicePlatform',
    'lastSeenClientPlatform',
    'os'
  );
  const rows = [
    { label: 'Device platform', value: platform ? formatPlatformLabel(platform) : null },
    { label: 'Device name', value: pick('deviceName', 'mobileDeviceName', 'name') },
    { label: 'Device model', value: pick('deviceModel', 'model', 'mobileDeviceModel') },
    { label: 'Manufacturer', value: pick('manufacturer', 'deviceManufacturer', 'brand') },
    { label: 'OS version', value: pick('osVersion', 'deviceOsVersion', 'mobileOsVersion') },
    { label: 'App build', value: pick('appBuild', 'buildNumber', 'mobileAppBuild', 'lastSeenClientBuild') },
    { label: 'Device ID', value: pick('deviceId', 'mobileDeviceId', 'lastSeenDeviceId') },
    { label: 'Device status', value: pick('status', 'deviceStatus') },
    { label: 'Preferred language', value: pick('preferredLanguage', 'language', 'deviceLanguage') },
    {
      label: 'Device last seen',
      value: (() => {
        const value = pick('lastSeenAt', 'deviceLastSeenAt', 'mobileDeviceSeenAt', 'lastSeenClientAt');
        return value ? formatDateTime(value) : null;
      })()
    }
  ].filter((row) => row.value !== null && row.value !== undefined && row.value !== '');

  return {
    rows,
    raw: Object.keys(device).length ? device : null
  };
};

const resolveOwedAmount = (value) =>
  pickFirstDefined(value?.owedLoansAmount, value?.owedLoans, value?.loanBalance, value?.account?.loanBalance, value?.previousDebt);

const resolveOwedBreakdown = (value) => ({
  total: resolveOwedAmount(value),
  due: pickFirstDefined(value?.dueAmount, value?.amountDue, value?.loanDueAmount, value?.outstandingDueAmount),
  fines: pickFirstDefined(value?.finesAmount, value?.fineAmount, value?.loanFineAmount, value?.totalFineAmount),
  archived: pickFirstDefined(value?.archivedAmount, value?.archivedDebtAmount, value?.archivedPendingAmount, value?.previousDebt)
});

const resolveTransactionAuthValues = (account) => {
  const effective = pickFirstDefined(
    account?.enforceAuth,
    account?.enforceTransactionAuth,
    account?.enforce_transaction_auth
  );
  const accountLevel = pickFirstDefined(
    account?.enforceAuthAccount,
    account?.enforceTransactionAuthAccount,
    account?.enforce_transaction_auth_account,
    effective
  );
  const platform = pickFirstDefined(
    account?.enforceAuthPlatform,
    account?.enforceTransactionAuthPlatform,
    account?.enforce_transaction_auth_platform
  );
  const global = pickFirstDefined(
    account?.enforceAuthGlobal,
    account?.enforceTransactionAuthGlobal,
    account?.enforce_transaction_auth_global
  );
  return { effective, accountLevel, platform, global };
};

const formatJsonPreview = (value, maxLen = 120) => {
  if (value === null || value === undefined) return '—';
  let text = '';
  if (typeof value === 'string') {
    text = value;
  } else {
    try {
      text = JSON.stringify(value);
    } catch (err) {
      text = String(value);
    }
  }
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(0, maxLen - 3))}...`;
};

const formatJsonFull = (value) => {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch (err) {
    return String(value);
  }
};

const fadeInStyle = (ready) => ({
  opacity: ready ? 1 : 0,
  transform: ready ? 'translateY(0px)' : 'translateY(6px)',
  transition: 'opacity 0.35s ease, transform 0.35s ease'
});

const normalizeFactorList = (value) => (Array.isArray(value) ? value.filter(Boolean) : []);
const humanizeEnum = (value) =>
  String(value || '')
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
const formatPlatformLabel = (value) => {
  const normalized = String(value || '').toLowerCase();
  if (normalized === 'ios') return 'iPhone';
  if (normalized === 'android') return 'Android';
  return value ? String(value).toUpperCase() : '—';
};
const normalizeTrustedDevicePolicy = (value) => ({
  maxTrustedDevicesOverride:
    value?.maxTrustedDevicesOverride === null || value?.maxTrustedDevicesOverride === undefined || value?.maxTrustedDevicesOverride === ''
      ? ''
      : String(value.maxTrustedDevicesOverride),
  effectiveMaxTrustedDevices:
    value?.effectiveMaxTrustedDevices === null || value?.effectiveMaxTrustedDevices === undefined ? null : value.effectiveMaxTrustedDevices,
  recoverySelfServiceEnabledOverride:
    value?.recoverySelfServiceEnabledOverride === null || value?.recoverySelfServiceEnabledOverride === undefined ? 'GLOBAL' : value.recoverySelfServiceEnabledOverride ? 'ENABLED' : 'DISABLED',
  effectiveRecoverySelfServiceEnabled:
    value?.effectiveRecoverySelfServiceEnabled === null || value?.effectiveRecoverySelfServiceEnabled === undefined ? null : Boolean(value.effectiveRecoverySelfServiceEnabled)
});
const normalizeRecoveryStatus = (value) => ({
  ...value,
  requiredFactors: normalizeFactorList(value?.requiredFactors),
  completedFactors: normalizeFactorList(value?.completedFactors),
  pendingFactors: normalizeFactorList(value?.pendingFactors),
  unavailableFactors: normalizeFactorList(value?.unavailableFactors),
  status: String(value?.status || 'NONE').toUpperCase()
});

const DEPOSIT_PROMPT_FEATURE_FLAG_KEY = 'wallet.deposit_prompt';
const normalizeRecoveryHistoryItem = (value) => ({
  ...value,
  requiredFactors: normalizeFactorList(value?.metadata?.requiredFactors ?? value?.requiredFactors),
  completedFactors: normalizeFactorList(value?.metadata?.completedFactors ?? value?.completedFactors),
  pendingFactors: normalizeFactorList(value?.metadata?.pendingFactors ?? value?.pendingFactors),
  unavailableFactors: normalizeFactorList(value?.metadata?.unavailableFactors ?? value?.unavailableFactors),
  status: String(value?.status || '').toUpperCase(),
  eventType: String(value?.eventType || '').toUpperCase(),
  actorType: String(value?.actorType || '').toUpperCase(),
  factor: value?.factor ? String(value.factor).toUpperCase() : '',
  supportDecision: value?.supportDecision ? String(value.supportDecision).toUpperCase() : '',
  supportDecisionReason: value?.metadata?.supportDecisionReason ?? value?.supportDecisionReason ?? null
});

const formatEffectiveCapSource = (value) => {
  const normalized = String(value || '').toUpperCase();
  if (!normalized) return '—';
  const labels = {
    ACCOUNT_OVERRIDE: 'Account override',
    KYC_LEVEL_CAP: 'KYC level cap',
    GLOBAL_WALLET_POLICY: 'Global wallet policy',
    GLOBAL_LOAN_POLICY: 'Global loan policy',
    GLOBAL_UNTRUSTED_LOAN_POLICY: 'Global untrusted loan policy',
    DEFAULT_ZERO: 'Default zero'
  };
  return labels[normalized] || humanizeEnum(normalized);
};

const createEmptyCardholderForm = () => ({
  firstName: '',
  lastName: '',
  phone: '',
  emailAddress: '',
  address: {
    address: '',
    city: '',
    state: '',
    country: '',
    postalCode: '',
    houseNo: ''
  },
  identity: {
    idType: '',
    bvn: '',
    idNumber: '',
    selfieImage: '',
    idImage: '',
    backIdImage: '',
    gender: '',
    countryIso2: ''
  }
});

const paymentMethodActionRuleOptions = [
  'FUND_WALLET',
  'WITHDRAW_FROM_WALLET',
  'REFUND_TO_WALLET',
  'BONUS',
  'MANUAL_ADJUSTMENT',
  'PAY_INTERNET_BILL',
  'PAY_TV_SUBSCRIPTION',
  'PAY_ELECTRICITY_BILL',
  'PAY_WATER_BILL',
  'LOAN_REQUEST',
  'LOAN_DISBURSEMENT',
  'REPAY_LOAN',
  'FUND_CARD',
  'WITHDRAW_FROM_CARD',
  'BUY_CARD',
  'CARD_ONLINE_PAYMENT',
  'CARD_PAYMENT_REVERSAL',
  'CARD_MAINTENANCE',
  'BUY_CRYPTO',
  'CONVERT_FIAT',
  'SELL_CRYPTO',
  'RECEIVE_CRYPTO',
  'SEND_CRYPTO',
  'SWAP_CRYPTO',
  'REQUEST_PAYMENT',
  'PAY_REQUEST',
  'COMMERCE_CHECKOUT_PAYMENT',
  'CREATE_COMMERCE_STORE',
  'SETTLEMENT',
  'GROUP_SAVING_ROUND_DISTRIBUTION',
  'E_SIM_PURCHASE',
  'E_SIM_TOPUP',
  'SEND_AIRTIME',
  'SEND_DATA_BUNDLES',
  'BUY_GIFT_CARD',
  'PAY_NETFLIX',
  'INTER_TRANSFER',
  'OTHER'
].sort();

const paymentMethodTypeRuleOptions = ['MOBILE_MONEY', 'CRYPTO', 'BALANCE', 'CREDIT', 'AIRTIME', 'BANK'];

const fallbackPaymentMethodNameRuleOptions = [
  'MPESA_DRC',
  'AIRTEL_MONEY_DRC',
  'ORANGE_MONEY_DRC',
  'AFRIMONEY_DRC',
  'GHANA_MOBILE_MONEY',
  'GHANA_BANK_TRANSFER',
  'MPESA_KENYA',
  'AIRTEL_MONEY_KENYA',
  'KENYA_BANK_TRANSFER',
  'MTN_MOMO_CAMEROON',
  'ORANGE_MONEY_CAMEROON',
  'MTN_MOMO_COTE_DIVOIRE',
  'ORANGE_MONEY_COTE_DIVOIRE',
  'MOOV_MONEY_COTE_DIVOIRE',
  'WAVE_COTE_DIVOIRE',
  'MTN_MOMO_BENIN',
  'ORANGE_MONEY_BENIN',
  'MOOV_MONEY_BENIN',
  'CELTIS_MONEY_BENIN',
  'WAVE_BENIN',
  'MTN_MOMO_UGANDA',
  'AIRTEL_MONEY_UGANDA',
  'TIGO_PESA_TANZANIA',
  'AIRTEL_MONEY_TANZANIA',
  'HALOPESA_TANZANIA',
  'NIGERIA_NIP_BANK_TRANSFER',
  'BTC',
  'ETH',
  'USDT',
  'OTHER_CRYPTOS',
  'FONDEKA',
  'BANK',
  'CARD',
  'APPLE_PAY_OR_GOOGLE_PAY',
  'PAYPAL',
  'EQUITY_DRC',
  'BTC_LIGHTENING',
  'VODACOM_DRC',
  'AIRTEL_DRC',
  'ORANGE_DRC',
  'AFRICELL_DRC',
  'STABLECOINS',
  'USDC',
  'BNB',
  'SOL',
  'EURC',
  'INT_EURO_BANK_ACCOUNT',
  'INT_USD_BANK_ACCOUNT',
  'FONDEKA_BALANCE',
  'PAY_LATER',
  'AIRTIME_TOPUP'
].sort();

const providerRoutingContextOptions = ['COLLECTION', 'PAYOUT'];
const providerRoutingFilterActionOptions = [''].concat(paymentMethodActionRuleOptions);
const createEmptyProviderRoutingForm = () => ({
  id: null,
  paymentMethodPaymentProviderId: '',
  action: '',
  context: '',
  rank: 1,
  active: true
});
const normalizeEnumValue = (value) => (typeof value === 'string' ? value.trim().toUpperCase() : '');
const nullableBoolean = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return null;
};
const formatAllowLocalMobileMoney = (value) => {
  if (value === null || value === undefined || value === '') return 'Default: enabled';
  return value ? 'Enabled' : 'Disabled';
};
const formatFeeAmountRange = (minAmount, maxAmount) => {
  const hasMin = minAmount !== null && minAmount !== undefined && minAmount !== '';
  const hasMax = maxAmount !== null && maxAmount !== undefined && maxAmount !== '';
  if (!hasMin && !hasMax) return 'Default';
  if (hasMin && hasMax) return `${Number(minAmount).toFixed(2)} - ${Number(maxAmount).toFixed(2)}`;
  if (hasMin) return `>= ${Number(minAmount).toFixed(2)}`;
  return `<= ${Number(maxAmount).toFixed(2)}`;
};

export default function AccountDetailPage() {
  const { enableRegulatorMode } = useAuth();
  const params = useParams();
  const router = useRouter();
const { pushToast } = useToast();
const accountId = params?.id;

const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showOwedBreakdown, setShowOwedBreakdown] = useState(false);
  const [showDepositPromptBreakdown, setShowDepositPromptBreakdown] = useState(false);
const [trustedDeviceOverride, setTrustedDeviceOverride] = useState(false);
const [trustedDeviceSaving, setTrustedDeviceSaving] = useState(false);
  const [trustedDevicePolicy, setTrustedDevicePolicy] = useState({
    maxTrustedDevicesOverride: '',
    effectiveMaxTrustedDevices: null,
    recoverySelfServiceEnabledOverride: 'GLOBAL',
    effectiveRecoverySelfServiceEnabled: null
  });
  const [trustedDevicePolicyLoading, setTrustedDevicePolicyLoading] = useState(false);
  const [trustedDevicePolicySaving, setTrustedDevicePolicySaving] = useState(false);
  const [recoveryStatus, setRecoveryStatus] = useState(null);
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoveryError, setRecoveryError] = useState(null);
  const [recoveryApproving, setRecoveryApproving] = useState(false);
  const [recoveryRejecting, setRecoveryRejecting] = useState(false);
  const [recoveryHistory, setRecoveryHistory] = useState([]);
  const [recoveryHistoryLoading, setRecoveryHistoryLoading] = useState(false);
  const [recoveryRejectModalOpen, setRecoveryRejectModalOpen] = useState(false);
  const [recoveryRejectReason, setRecoveryRejectReason] = useState('');
  const [showRecoverySection, setShowRecoverySection] = useState(false);
  const [expandedRecoveryHistory, setExpandedRecoveryHistory] = useState(new Set());
  const [appVersionOverride, setAppVersionOverride] = useState('');
  const [appVersionSaving, setAppVersionSaving] = useState(false);
  const [appVersionError, setAppVersionError] = useState(null);
  const [appVersionInfo, setAppVersionInfo] = useState(null);
  const [phoneNumberDraft, setPhoneNumberDraft] = useState('');
  const [phoneSaving, setPhoneSaving] = useState(false);
  const [phoneVerificationStatusSaving, setPhoneVerificationStatusSaving] = useState(false);
  const [phoneError, setPhoneError] = useState(null);
  const [phoneInfo, setPhoneInfo] = useState(null);
  const [phoneVerificationOverride, setPhoneVerificationOverride] = useState(null);
  const [phoneVerificationLoading, setPhoneVerificationLoading] = useState(false);
  const [phoneVerificationSaving, setPhoneVerificationSaving] = useState(false);
  const [phoneVerificationError, setPhoneVerificationError] = useState(null);
  const [phoneVerificationInfo, setPhoneVerificationInfo] = useState(null);
  const [enhancedKycVerificationOverride, setEnhancedKycVerificationOverride] = useState(null);
  const [enhancedKycVerificationLoading, setEnhancedKycVerificationLoading] = useState(false);
  const [enhancedKycVerificationSaving, setEnhancedKycVerificationSaving] = useState(false);
  const [enhancedKycVerificationError, setEnhancedKycVerificationError] = useState(null);
  const [enhancedKycVerificationInfo, setEnhancedKycVerificationInfo] = useState(null);
  const [showEnhancedKycRequirementForm, setShowEnhancedKycRequirementForm] = useState(false);
  const [enhancedKycRequirementDrafts, setEnhancedKycRequirementDrafts] = useState([]);
  const [enhancedKycRequirementResults, setEnhancedKycRequirementResults] = useState({});
  const [enhancedKycRequirementProgress, setEnhancedKycRequirementProgress] = useState('');
  const enhancedKycRequestLock = useRef(false);
  const enhancedKycRequestScope = useRef(accountId);
  enhancedKycRequestScope.current = accountId;
  const enhancedKycRequestPayloads = useRef({});
  const enhancedKycDraftCache = useRef({});
  const enhancedKycCustomSequence = useRef(0);
  const [enhancedKycRequirementSaving, setEnhancedKycRequirementSaving] = useState(false);
  const [enhancedKycRequirementError, setEnhancedKycRequirementError] = useState(null);
  useEffect(() => {
    enhancedKycRequestLock.current = null;
    enhancedKycRequestPayloads.current = {};
    enhancedKycDraftCache.current = {};
    setShowEnhancedKycRequirementForm(false);
    setEnhancedKycRequirementDrafts([]);
    setEnhancedKycRequirementResults({});
    setEnhancedKycRequirementSaving(false);
    return () => { enhancedKycRequestLock.current = null; };
  }, [accountId]);
  const [walletActionOverride, setWalletActionOverride] = useState(null);
  const [walletActionOverrideDraft, setWalletActionOverrideDraft] = useState(emptyWalletActionOverrideDraft);
  const [walletActionOverrideLoading, setWalletActionOverrideLoading] = useState(false);
  const [walletActionOverrideSaving, setWalletActionOverrideSaving] = useState(false);
  const [walletActionOverrideError, setWalletActionOverrideError] = useState(null);
  const [walletActionOverrideInfo, setWalletActionOverrideInfo] = useState(null);
  const [showWalletActionOverrideSection, setShowWalletActionOverrideSection] = useState(false);
  const [transactions, setTransactions] = useState([]);
  const [notifications, setNotifications] = useState([]);
const [notificationsLoading, setNotificationsLoading] = useState(false);
const [notificationsError, setNotificationsError] = useState(null);
const [notificationsPage, setNotificationsPage] = useState(0);
const [notificationsSize, setNotificationsSize] = useState(5);
const [notificationsMeta, setNotificationsMeta] = useState({ totalElements: null, totalPages: null, size: null, number: null });
const [notificationBodyModal, setNotificationBodyModal] = useState(null);
const [notificationDataModal, setNotificationDataModal] = useState(null);
  const [customPricing, setCustomPricing] = useState(null);
  const [customPricingLoading, setCustomPricingLoading] = useState(false);
  const [customPricingMissing, setCustomPricingMissing] = useState(false);
  const [walletPolicyReference, setWalletPolicyReference] = useState(null);
  const [depositPromptFlagReference, setDepositPromptFlagReference] = useState(null);
  const [depositPromptFlagAccountOverride, setDepositPromptFlagAccountOverride] = useState(null);
  const [effectiveCaps, setEffectiveCaps] = useState(null);
  const [effectiveCapsLoading, setEffectiveCapsLoading] = useState(false);
  const [effectiveCapsError, setEffectiveCapsError] = useState(null);

  const [feeConfigs, setFeeConfigs] = useState([]);
  const [feeConfigsLoading, setFeeConfigsLoading] = useState(false);
  const [feeConfigsError, setFeeConfigsError] = useState(null);
  const [pmps, setPmps] = useState([]);
  const [billProducts, setBillProducts] = useState([]);
  const [countries, setCountries] = useState([]);
  const [countryCodeDraft, setCountryCodeDraft] = useState('');
  const [countrySaving, setCountrySaving] = useState(false);
  const [countryError, setCountryError] = useState(null);
  const [countryInfo, setCountryInfo] = useState(null);

  const [showPricingForm, setShowPricingForm] = useState(false);
  const [pricingBaseLoanPercent, setPricingBaseLoanPercent] = useState('');
  const [pricingExtraLoan, setPricingExtraLoan] = useState('');
  const [pricingMaxCollection, setPricingMaxCollection] = useState('');
  const [pricingMaxPayout, setPricingMaxPayout] = useState('');
  const [pricingSendCryptoMinimum, setPricingSendCryptoMinimum] = useState('');
  const [pricingShowDepositPromptOverride, setPricingShowDepositPromptOverride] = useState('GLOBAL');
  const [pricingDepositPromptThresholdOverride, setPricingDepositPromptThresholdOverride] = useState('');
  const [pricingBridgecardRegistrationMode, setPricingBridgecardRegistrationMode] = useState('');
  const [pricingPaymentRequestSettlementMode, setPricingPaymentRequestSettlementMode] = useState('');
  const [pricingNote, setPricingNote] = useState('');
  const [pricingError, setPricingError] = useState(null);
  const [pricingSaving, setPricingSaving] = useState(false);
  const [showPricingRemove, setShowPricingRemove] = useState(false);
  const [pricingRemoving, setPricingRemoving] = useState(false);
  const [cryptoCollectionMinimumOverride, setCryptoCollectionMinimumOverride] = useState('');
  const [cryptoCollectionMinimumSaving, setCryptoCollectionMinimumSaving] = useState(false);
  const [cryptoCollectionMinimumError, setCryptoCollectionMinimumError] = useState(null);
  const [cryptoCollectionMinimumInfo, setCryptoCollectionMinimumInfo] = useState(null);

  const [showFeeForm, setShowFeeForm] = useState(false);
  const [feeFormId, setFeeFormId] = useState(null);
  const [feeAction, setFeeAction] = useState('');
  const [feeService, setFeeService] = useState('');
  const [feePmpId, setFeePmpId] = useState('');
  const [feeCountryId, setFeeCountryId] = useState('');
  const [feeFromCryptoProductId, setFeeFromCryptoProductId] = useState('');
  const [feeToCryptoProductId, setFeeToCryptoProductId] = useState('');
  const [feeProviderPct, setFeeProviderPct] = useState('');
  const [feeProviderFlat, setFeeProviderFlat] = useState('');
  const [feeOurPct, setFeeOurPct] = useState('');
  const [feeOurFlat, setFeeOurFlat] = useState('');
  const [feeMinAmount, setFeeMinAmount] = useState('');
  const [feeMaxAmount, setFeeMaxAmount] = useState('');
  const [feeApplicationMode, setFeeApplicationMode] = useState('');
  const [feeSaving, setFeeSaving] = useState(false);
  const [paymentMethodActionConfigs, setPaymentMethodActionConfigs] = useState([]);
  const [paymentMethodActionConfigsLoading, setPaymentMethodActionConfigsLoading] = useState(false);
  const [paymentMethodActionConfigsError, setPaymentMethodActionConfigsError] = useState(null);
  const [billProductOverrides, setBillProductOverrides] = useState([]);
  const [billProductOverridesLoading, setBillProductOverridesLoading] = useState(false);
  const [billProductOverridesError, setBillProductOverridesError] = useState(null);
  const [showBillProductOverrideForm, setShowBillProductOverrideForm] = useState(false);
  const [billProductOverrideProductId, setBillProductOverrideProductId] = useState('');
  const [billProductOverrideEnabled, setBillProductOverrideEnabled] = useState(true);
  const [billProductOverrideNote, setBillProductOverrideNote] = useState('');
  const [billProductOverrideSaving, setBillProductOverrideSaving] = useState(false);
  const [showPaymentMethodActionForm, setShowPaymentMethodActionForm] = useState(false);
  const [paymentMethodActionFormId, setPaymentMethodActionFormId] = useState(null);
  const [paymentMethodAction, setPaymentMethodAction] = useState('');
  const [paymentMethodCountryCode, setPaymentMethodCountryCode] = useState('');
  const [paymentMethodIncludeTypes, setPaymentMethodIncludeTypes] = useState([]);
  const [paymentMethodExcludeTypes, setPaymentMethodExcludeTypes] = useState([]);
  const [paymentMethodIncludeNames, setPaymentMethodIncludeNames] = useState([]);
  const [paymentMethodExcludeNames, setPaymentMethodExcludeNames] = useState([]);
  const { options: paymentMethodNameRuleOptions } = useCatalogCodes('paymentMethods', 'name', [...fallbackPaymentMethodNameRuleOptions, ...CRYPTO_ASSETS], [paymentMethodIncludeNames, paymentMethodExcludeNames]);
  const [paymentMethodAllowLocalMobileMoneyForUsdWallet, setPaymentMethodAllowLocalMobileMoneyForUsdWallet] = useState('');
  const [paymentMethodActive, setPaymentMethodActive] = useState(true);
  const [paymentMethodRank, setPaymentMethodRank] = useState(0);
  const [paymentMethodActionSaving, setPaymentMethodActionSaving] = useState(false);
  const [providerRoutingRows, setProviderRoutingRows] = useState([]);
  const [providerRoutingLoading, setProviderRoutingLoading] = useState(false);
  const [providerRoutingError, setProviderRoutingError] = useState(null);
  const [providerRoutingFilters, setProviderRoutingFilters] = useState({ active: '', action: '', context: '' });
  const [showProviderRoutingForm, setShowProviderRoutingForm] = useState(false);
  const [providerRoutingForm, setProviderRoutingForm] = useState(() => createEmptyProviderRoutingForm());
  const [providerRoutingSaving, setProviderRoutingSaving] = useState(false);
  const [cardProductCardProviders, setCardProductCardProviders] = useState([]);
  const [showCardPriceForm, setShowCardPriceForm] = useState(false);
  const [cardPrices, setCardPrices] = useState([]);
  const [cardPricesLoading, setCardPricesLoading] = useState(false);
  const [cardPricesError, setCardPricesError] = useState(null);
  const [cardPriceFormId, setCardPriceFormId] = useState(null);
  const [cardPriceCpcpId, setCardPriceCpcpId] = useState('');
  const [cardPriceAmount, setCardPriceAmount] = useState('');
  const [cardPriceSaving, setCardPriceSaving] = useState(false);
  const [cardProviderStatusOverrides, setCardProviderStatusOverrides] = useState([]);
  const [cardProviderStatusLoading, setCardProviderStatusLoading] = useState(false);
  const [cardProviderStatusError, setCardProviderStatusError] = useState(null);
  const [showCardProviderStatusForm, setShowCardProviderStatusForm] = useState(false);
  const [cardProviderStatusFormId, setCardProviderStatusFormId] = useState(null);
  const [cardProviderStatusTargetType, setCardProviderStatusTargetType] = useState('ACCOUNT');
  const [cardProviderStatusEmail, setCardProviderStatusEmail] = useState('');
  const [cardProviderStatusCpcpId, setCardProviderStatusCpcpId] = useState('');
  const [cardProviderStatusActive, setCardProviderStatusActive] = useState(true);
  const [cardProviderStatusSaving, setCardProviderStatusSaving] = useState(false);
  const [manualReferralInviterAccountId, setManualReferralInviterAccountId] = useState('');
  const [manualReferralInviterEmail, setManualReferralInviterEmail] = useState('');
  const [manualReferralReason, setManualReferralReason] = useState('');
  const [manualReferralSaving, setManualReferralSaving] = useState(false);
  const [manualReferralError, setManualReferralError] = useState(null);
  const [manualReferralInfo, setManualReferralInfo] = useState(null);
  const [accountRewardRules, setAccountRewardRules] = useState([]);
  const [accountRewardRulesLoading, setAccountRewardRulesLoading] = useState(false);
  const [accountRewardRulesError, setAccountRewardRulesError] = useState(null);
  const [accountRewardRulesInfo, setAccountRewardRulesInfo] = useState(null);
  const [showAccountRewardRuleForm, setShowAccountRewardRuleForm] = useState(false);
  const [accountRewardRuleDraft, setAccountRewardRuleDraft] = useState(createAccountRewardRuleDraft());
  const [accountRewardRuleErrors, setAccountRewardRuleErrors] = useState({});
  const [accountRewardRuleSaving, setAccountRewardRuleSaving] = useState(false);
  const [accountRewardRuleActionLoading, setAccountRewardRuleActionLoading] = useState('');
  const [accountReferralInsight, setAccountReferralInsight] = useState(null);
  const [accountReferralRewards, setAccountReferralRewards] = useState([]);
  const [accountReferralRewardsLoading, setAccountReferralRewardsLoading] = useState(false);
  const [accountReferralRewardsError, setAccountReferralRewardsError] = useState(null);
  const [accountReferralRewardsInfo, setAccountReferralRewardsInfo] = useState(null);
  const [clearReferralRewardCurrency, setClearReferralRewardCurrency] = useState('');
  const [clearReferralRewardReason, setClearReferralRewardReason] = useState('');
  const [clearReferralRewardsSaving, setClearReferralRewardsSaving] = useState(false);
  const [referralRewardActionLoading, setReferralRewardActionLoading] = useState('');
  const [loanProducts, setLoanProducts] = useState([]);
  const [loanRates, setLoanRates] = useState([]);
  const [loanRatesLoading, setLoanRatesLoading] = useState(false);
  const [loanRatesError, setLoanRatesError] = useState(null);
  const [showLoanRateForm, setShowLoanRateForm] = useState(false);
  const [loanRateFormId, setLoanRateFormId] = useState(null);
  const [loanRateProductId, setLoanRateProductId] = useState('');
  const [loanRateInterest, setLoanRateInterest] = useState('');
  const [loanRateSaving, setLoanRateSaving] = useState(false);
  const [cryptoProducts, setCryptoProducts] = useState([]);
  const [cryptoRates, setCryptoRates] = useState([]);
  const [cryptoRatesLoading, setCryptoRatesLoading] = useState(false);
  const [cryptoRatesError, setCryptoRatesError] = useState(null);
  const [showCryptoRateForm, setShowCryptoRateForm] = useState(false);
  const [cryptoRateFormId, setCryptoRateFormId] = useState(null);
  const [cryptoRateProductId, setCryptoRateProductId] = useState('');
  const [cryptoRateAsk, setCryptoRateAsk] = useState('');
  const [cryptoRateBid, setCryptoRateBid] = useState('');
  const [cryptoRateSaving, setCryptoRateSaving] = useState(false);
  const [cryptoNetworks, setCryptoNetworks] = useState([]);
  const [cryptoLimits, setCryptoLimits] = useState([]);
  const [cryptoLimitsLoading, setCryptoLimitsLoading] = useState(false);
  const [cryptoLimitsError, setCryptoLimitsError] = useState(null);
  const [showCryptoLimitForm, setShowCryptoLimitForm] = useState(false);
  const [cryptoLimitFormId, setCryptoLimitFormId] = useState(null);
  const [cryptoLimitNetworkId, setCryptoLimitNetworkId] = useState('');
  const [cryptoLimitBuy, setCryptoLimitBuy] = useState('');
  const [cryptoLimitSell, setCryptoLimitSell] = useState('');
const [cryptoLimitSend, setCryptoLimitSend] = useState('');
const [cryptoLimitReceive, setCryptoLimitReceive] = useState('');
const [cryptoLimitSwap, setCryptoLimitSwap] = useState('');
const [cryptoLimitSaving, setCryptoLimitSaving] = useState(false);
const [confirmPrompt, setConfirmPrompt] = useState(null);
const [confirmLoading, setConfirmLoading] = useState(false);
const [confirmError, setConfirmError] = useState('');
const [showCardholderSync, setShowCardholderSync] = useState(false);
const [cardholderForm, setCardholderForm] = useState(() => createEmptyCardholderForm());
const [cardholderError, setCardholderError] = useState(null);
const [cardholderSaving, setCardholderSaving] = useState(false);
const [cardholderResult, setCardholderResult] = useState(null);

  useEffect(() => {
    const nextCode = account?.country?.alpha2Code || account?.countryCode || '';
    setCountryCodeDraft(nextCode || '');
  }, [account?.country?.alpha2Code, account?.countryCode]);
const [showCredit, setShowCredit] = useState(false);
const [creditAmount, setCreditAmount] = useState('');
const [creditCurrency, setCreditCurrency] = useState('');
const [creditInternalFeeAmount, setCreditInternalFeeAmount] = useState('');
const [creditCommissionAmount, setCreditCommissionAmount] = useState('');
const [creditGrossAmount, setCreditGrossAmount] = useState('');
const [creditNote, setCreditNote] = useState('');
const [creditAction, setCreditAction] = useState('MANUAL_ADJUSTMENT');
const [creditError, setCreditError] = useState(null);
const [creditLoading, setCreditLoading] = useState(false);
const [creditResult, setCreditResult] = useState(null);
const [showDebit, setShowDebit] = useState(false);
const [debitAmount, setDebitAmount] = useState('');
const [debitCurrency, setDebitCurrency] = useState('');
const [debitInternalFeeAmount, setDebitInternalFeeAmount] = useState('');
const [debitCommissionAmount, setDebitCommissionAmount] = useState('');
const [debitGrossAmount, setDebitGrossAmount] = useState('');
const [debitNote, setDebitNote] = useState('');
const [debitAction, setDebitAction] = useState('MANUAL_ADJUSTMENT');
const [debitError, setDebitError] = useState(null);
const [debitLoading, setDebitLoading] = useState(false);
const [debitResult, setDebitResult] = useState(null);
const [showBlacklistModal, setShowBlacklistModal] = useState(false);
const [showUnblacklistModal, setShowUnblacklistModal] = useState(false);
const [blacklistReason, setBlacklistReason] = useState('');
const [blacklistError, setBlacklistError] = useState(null);
const [blacklistLoading, setBlacklistLoading] = useState(false);
const [showCryptoCredit, setShowCryptoCredit] = useState(false);
const [cryptoCreditWallet, setCryptoCreditWallet] = useState(null);
const [cryptoCreditAmount, setCryptoCreditAmount] = useState('');
const [cryptoCreditNote, setCryptoCreditNote] = useState('');
const [cryptoCreditAction, setCryptoCreditAction] = useState('MANUAL_ADJUSTMENT');
const [cryptoCreditError, setCryptoCreditError] = useState(null);
const [cryptoCreditLoading, setCryptoCreditLoading] = useState(false);
const [showNotification, setShowNotification] = useState(false);
const [notificationSubject, setNotificationSubject] = useState('');
const [notificationMessage, setNotificationMessage] = useState('');
const [notificationChannels, setNotificationChannels] = useState(['PUSH']);
const [notificationAnnouncement, setNotificationAnnouncement] = useState(emptyNotificationAnnouncement);
const [notificationError, setNotificationError] = useState(null);
const [notificationLoading, setNotificationLoading] = useState(false);
const [notificationResult, setNotificationResult] = useState(null);
const notificationLock = useRef(false);
const notificationScope = useRef(accountId);
notificationScope.current = accountId;
useEffect(() => {
  setShowNotification(false);
  setNotificationResult(null);
  setNotificationError(null);
}, [accountId]);
const [loanEligibility, setLoanEligibility] = useState(null);
const [loanEligibilityLoading, setLoanEligibilityLoading] = useState(false);
const [loanEligibilityError, setLoanEligibilityError] = useState(null);
const [showLoanEligibilityDetails, setShowLoanEligibilityDetails] = useState(false);
const [showLegacyEligibilityAdjust, setShowLegacyEligibilityAdjust] = useState(false);
const [legacyEligibilityAmount, setLegacyEligibilityAmount] = useState('');
const [legacyEligibilityNote, setLegacyEligibilityNote] = useState('');
const [legacyEligibilitySaving, setLegacyEligibilitySaving] = useState(false);
const [legacyEligibilityAdjustError, setLegacyEligibilityAdjustError] = useState(null);
const [transactionAuthOverride, setTransactionAuthOverride] = useState(false);
const [transactionAuthSaving, setTransactionAuthSaving] = useState(false);

  const paymentMethodTypeConflicts = useMemo(
    () => paymentMethodIncludeTypes.filter((type) => paymentMethodExcludeTypes.includes(type)),
    [paymentMethodIncludeTypes, paymentMethodExcludeTypes]
  );
  const paymentMethodNameConflicts = useMemo(
    () => paymentMethodIncludeNames.filter((name) => paymentMethodExcludeNames.includes(name)),
    [paymentMethodIncludeNames, paymentMethodExcludeNames]
  );
  const paymentMethodCountryCodeValid = useMemo(
    () => !paymentMethodCountryCode || /^[A-Z]{2,4}$/.test(paymentMethodCountryCode),
    [paymentMethodCountryCode]
  );
  const canSavePaymentMethodRule = paymentMethodTypeConflicts.length === 0 && paymentMethodNameConflicts.length === 0 && paymentMethodCountryCodeValid;
  const providerRoutingFormAction = normalizeEnumValue(providerRoutingForm.action);
  const providerRoutingFormContext = normalizeEnumValue(providerRoutingForm.context);
  const providerRoutingActionContextWarning = Boolean(providerRoutingFormAction && providerRoutingFormContext);
  const providerRoutingFilteredRows = useMemo(() => {
    return providerRoutingRows.filter((row) => {
      if (providerRoutingFilters.active !== '') {
        if (String(Boolean(row?.active)) !== providerRoutingFilters.active) return false;
      }
      const actionFilter = normalizeEnumValue(providerRoutingFilters.action);
      if (actionFilter && normalizeEnumValue(row?.action) !== actionFilter) return false;
      const contextFilter = normalizeEnumValue(providerRoutingFilters.context);
      if (contextFilter && normalizeEnumValue(row?.context) !== contextFilter) return false;
      return true;
    });
  }, [providerRoutingRows, providerRoutingFilters]);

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
    'RECEIVE_CRYPTO',
    'CONVERT_FIAT',
    'SELL_CRYPTO',
    'SEND_AIRTIME',
    'SEND_DATA_BUNDLES',
    'SEND_CRYPTO',
    'SWAP_CRYPTO',
    'WITHDRAW_FROM_CARD',
    'PERSONAL_SAVING_DEPOSIT',
    'PERSONAL_SAVING_WITHDRAWAL',
    'PERSONAL_SAVING_INTEREST_PAYOUT',
    'GROUP_SAVING_CONTRIBUTION',
    'GROUP_SAVING_PAYOUT',
    'GROUP_SAVING_ROUND_DISTRIBUTION',
    'WITHDRAW_FROM_WALLET'
  ].sort();

  const loadAccount = async () => {
    if (!accountId) return;
    setLoading(true);
    setError(null);
    try {
      const acc = await api.accounts.get(accountId);
      setAccount(acc || null);
      const targetId = acc?.id ?? (Number.isFinite(Number(accountId)) ? Number(accountId) : null);
      if (acc?.accountReference) {
        const txParams = new URLSearchParams({ page: '0', size: '10', accountReference: String(acc.accountReference) });
        const txRes = await api.transactions.list(txParams);
        const list = Array.isArray(txRes) ? txRes : txRes?.content || [];
        setTransactions(list || []);
      }
      await loadTrustedDevicePolicy(targetId);
      await loadRecovery(targetId);
      await loadRecoveryHistory(targetId);
      if (enableRegulatorMode === false) await loadCustomPricing(targetId);
      if (enableRegulatorMode === false) await loadLoanEligibility(targetId);
      if (enableRegulatorMode === false) await loadEffectiveCaps(targetId);
      await loadFeeConfigs(targetId);
      await loadPaymentMethodActionConfigs(targetId);
      await loadBillProductOverrides(targetId);
      await loadProviderRouting(targetId);
      await loadCardPrices(targetId);
      await loadCardProviderStatusOverrides(targetId, acc);
      if (enableRegulatorMode === false) await loadLoanRates(targetId);
      if (enableRegulatorMode === false) await loadCryptoRates(targetId);
      if (enableRegulatorMode === false) await loadCryptoLimits(targetId);
      await loadPhoneVerificationOverride(targetId, acc);
      await loadEnhancedKycVerificationOverride(targetId, acc);
      if (enableRegulatorMode === false) await loadWalletActionOverride(targetId);
      await loadAccountRewardRules(targetId);
      await loadAccountReferralRewards(targetId);
    } catch (err) {
      setError(err.message || 'Failed to load account');
      pushToast({ tone: 'error', message: err.message || 'Failed to load account' });
    } finally {
      setLoading(false);
    }
  };

  const loadTrustedDevicePolicy = async (id) => {
    if (!id && id !== 0) {
      setTrustedDevicePolicy({
        maxTrustedDevicesOverride: '',
        effectiveMaxTrustedDevices: null,
        recoverySelfServiceEnabledOverride: 'GLOBAL',
        effectiveRecoverySelfServiceEnabled: null
      });
      return;
    }
    setTrustedDevicePolicyLoading(true);
    try {
      const res = await api.devices.accountPolicy.get(id);
      setTrustedDevicePolicy(normalizeTrustedDevicePolicy(res || {}));
    } catch (err) {
      if (err?.status === 404) {
        setTrustedDevicePolicy({
          maxTrustedDevicesOverride: '',
          effectiveMaxTrustedDevices: null,
          recoverySelfServiceEnabledOverride: 'GLOBAL',
          effectiveRecoverySelfServiceEnabled: null
        });
      } else {
        throw err;
      }
    } finally {
      setTrustedDevicePolicyLoading(false);
    }
  };

  const loadRecovery = async (id) => {
    if (!id && id !== 0) {
      setRecoveryStatus(null);
      return;
    }
    setRecoveryLoading(true);
    setRecoveryError(null);
    try {
      const res = await api.devices.recovery.getByAccount(id);
      setRecoveryStatus(normalizeRecoveryStatus(res || {}));
    } catch (err) {
      if (err?.status === 404) {
        setRecoveryStatus({ status: 'NONE' });
        setRecoveryError(null);
      } else {
        setRecoveryStatus(null);
        setRecoveryError(err.message || 'Failed to load device recovery status');
      }
    } finally {
      setRecoveryLoading(false);
    }
  };

  const loadRecoveryHistory = async (id) => {
    if (!id && id !== 0) {
      setRecoveryHistory([]);
      return;
    }
    setRecoveryHistoryLoading(true);
    try {
      const params = new URLSearchParams({ size: '50' });
      const res = await api.devices.recovery.historyByAccount(id, params);
      const list = Array.isArray(res) ? res : res?.content || res?.items || [];
      setRecoveryHistory((list || []).map((item) => normalizeRecoveryHistoryItem(item)));
    } catch (err) {
      if (err?.status === 404) {
        setRecoveryHistory([]);
      } else {
        setRecoveryError(err.message || 'Failed to load recovery history');
      }
    } finally {
      setRecoveryHistoryLoading(false);
    }
  };

  const refreshRecoveryState = async (id) => {
    await Promise.all([loadRecovery(id), loadRecoveryHistory(id)]);
  };

  const saveAccountCountry = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) return;
    const trimmed = String(countryCodeDraft || '').trim().toUpperCase();
    if (!trimmed) {
      setCountryError('Country code is required.');
      return;
    }
    setCountryError(null);
    setCountryInfo(null);
    setCountrySaving(true);
    try {
      const res = await api.accounts.updateCountry(resolvedAccountId, { countryCode: trimmed });
      setAccount(res || null);
      setCountryInfo(`Country updated to ${trimmed}.`);
      pushToast({ tone: 'success', message: `Account country updated to ${trimmed}.` });
    } catch (err) {
      const message = err.message || 'Failed to update account country';
      setCountryError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setCountrySaving(false);
    }
  };

  const createManualReferralBindingForAccount = async () => {
    const inviterAccountId = String(manualReferralInviterAccountId || '').trim();
    const inviterEmail = String(manualReferralInviterEmail || '').trim();
    const reason = String(manualReferralReason || '').trim();
    const inviteeAccountId = account?.id ?? resolvedAccountId;
    const inviteeEmail = accountEmailValue(account);

    if (!inviterAccountId && !inviterEmail) {
      setManualReferralError('Enter inviter account ID or inviter email.');
      return;
    }
    if ((inviteeAccountId === null || inviteeAccountId === undefined || inviteeAccountId === '') && !inviteeEmail) {
      setManualReferralError('Invitee account ID or email is required.');
      return;
    }
    if (inviterAccountId && (!Number.isInteger(Number(inviterAccountId)) || Number(inviterAccountId) <= 0)) {
      setManualReferralError('Inviter account ID must be a positive integer.');
      return;
    }

    const payload = {
      ...(inviterAccountId ? { inviterAccountId: Number(inviterAccountId) } : {}),
      ...(inviterEmail ? { inviterEmail } : {}),
      ...(inviteeAccountId !== null && inviteeAccountId !== undefined && inviteeAccountId !== '' ? { inviteeAccountId: Number(inviteeAccountId) } : { inviteeEmail }),
      ...(reason ? { reason } : {})
    };

    setManualReferralSaving(true);
    setManualReferralError(null);
    setManualReferralInfo(null);
    try {
      const res = await api.referrals.createBinding(payload);
      setManualReferralInfo(`Referral binding created${res?.id ? `: ${res.id}` : ''}.`);
      setManualReferralReason('');
      pushToast({ tone: 'success', message: 'Referral binding created.' });
      await loadAccount();
    } catch (err) {
      const message = err.message || 'Failed to create referral binding';
      setManualReferralError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setManualReferralSaving(false);
    }
  };

  const loadAccountRewardRules = async (id = resolvedAccountId) => {
    if (id === null || id === undefined || id === '') {
      setAccountRewardRules([]);
      return;
    }
    setAccountRewardRulesLoading(true);
    setAccountRewardRulesError(null);
    try {
      const res = await api.referrals.accountRewardRules.list(new URLSearchParams({ inviterAccountId: String(id) }));
      const list = Array.isArray(res) ? res : res?.content || res?.items || res?.rewardRules || [];
      setAccountRewardRules(list || []);
    } catch (err) {
      setAccountRewardRules([]);
      setAccountRewardRulesError(err.message || 'Failed to load referral reward overrides');
    } finally {
      setAccountRewardRulesLoading(false);
    }
  };

  const loadAccountReferralRewards = async (id = resolvedAccountId) => {
    if (id === null || id === undefined || id === '') {
      setAccountReferralInsight(null);
      setAccountReferralRewards([]);
      return;
    }
    setAccountReferralRewardsLoading(true);
    setAccountReferralRewardsError(null);
    try {
      const res = await api.referrals.account(id, { rewardPage: 0, rewardSize: 50 });
      const rewards = Array.isArray(res?.rewards) ? res.rewards : [];
      setAccountReferralInsight(res || null);
      setAccountReferralRewards(rewards);
    } catch (err) {
      setAccountReferralInsight(null);
      setAccountReferralRewards([]);
      setAccountReferralRewardsError(err.message || 'Failed to load referral rewards');
    } finally {
      setAccountReferralRewardsLoading(false);
    }
  };

  const clearAccountReferralRewards = () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) return;
    const reason = String(clearReferralRewardReason || '').trim();
    const currency = String(clearReferralRewardCurrency || '').trim().toUpperCase();
    if (!reason) {
      setAccountReferralRewardsError('Enter a reason before clearing referral points.');
      return;
    }
    const scope = currency || 'all approved currencies';
    openConfirm({
      title: 'Clear referral points',
      message: `Clear approved referral rewards for account #${resolvedAccountId} (${scope})? This reverses reward rows for ledger history and cannot be undone from the dashboard.`,
      onConfirm: async () => {
        setClearReferralRewardsSaving(true);
        setAccountReferralRewardsError(null);
        setAccountReferralRewardsInfo(null);
        try {
          const payload = { reason };
          if (currency) payload.currency = currency;
          const res = await api.referrals.clearAccountRewards(resolvedAccountId, payload);
          const count = res?.count ?? res?.clearedCount ?? res?.reversedCount;
          const total = res?.totalPoints ?? res?.clearedPoints ?? res?.reversedPoints;
          const details = [count !== undefined ? `${count} rewards` : null, total !== undefined ? `${formatAmount(total)} points` : null].filter(Boolean);
          const message = `Referral points cleared${details.length ? ` (${details.join(', ')})` : ''}.`;
          setAccountReferralRewardsInfo(message);
          setClearReferralRewardReason('');
          pushToast({ tone: 'success', message });
          await loadAccountReferralRewards(resolvedAccountId);
        } catch (err) {
          const message = err.message || 'Failed to clear referral rewards';
          setAccountReferralRewardsError(message);
          pushToast({ tone: 'error', message });
          throw err;
        } finally {
          setClearReferralRewardsSaving(false);
        }
      }
    });
  };

  const reverseAccountReferralReward = (reward) => {
    const rewardId = reward?.id;
    if (!rewardId) {
      setAccountReferralRewardsError('This reward is missing an ID.');
      return;
    }
    const reason = window.prompt('Reason for reversing this referral reward', 'Paid manually by support');
    if (reason === null) return;
    const trimmedReason = String(reason || '').trim();
    if (!trimmedReason) {
      setAccountReferralRewardsError('Enter a reason before reversing a referral reward.');
      return;
    }
    openConfirm({
      title: 'Reverse referral reward',
      message: `Reverse reward #${rewardId}? This soft-deletes it by marking it REVERSED, so it is no longer redeemable but remains in the ledger.`,
      onConfirm: async () => {
        setReferralRewardActionLoading(`reverse-${rewardId}`);
        setAccountReferralRewardsError(null);
        setAccountReferralRewardsInfo(null);
        try {
          await api.referrals.removeReward(rewardId, { reason: trimmedReason });
          const message = `Referral reward #${rewardId} reversed.`;
          setAccountReferralRewardsInfo(message);
          pushToast({ tone: 'success', message });
          await loadAccountReferralRewards(resolvedAccountId);
        } catch (err) {
          const message = err.message || 'Failed to reverse referral reward';
          setAccountReferralRewardsError(message);
          pushToast({ tone: 'error', message });
          throw err;
        } finally {
          setReferralRewardActionLoading('');
        }
      }
    });
  };

  const openAccountRewardRuleForm = async (rule = null) => {
    setAccountRewardRulesError(null);
    setAccountRewardRuleErrors({});
    if (!rule) {
      setAccountRewardRuleDraft(createAccountRewardRuleDraft(resolvedAccountId));
      setShowAccountRewardRuleForm(true);
      return;
    }
    try {
      const full = rule?.id ? await api.referrals.accountRewardRules.get(rule.id) : rule;
      setAccountRewardRuleDraft({
        id: full?.id ? String(full.id) : '',
        inviterAccountId: String(full?.inviterAccountId || resolvedAccountId || ''),
        action: full?.action || '',
        netAmountSharePct: toStringOrEmpty(full?.netAmountSharePct),
        maxTransactions: toStringOrEmpty(full?.maxTransactions),
        minPoints: toStringOrEmpty(full?.minPoints),
        maxPoints: toStringOrEmpty(full?.maxPoints),
        enabled: full?.enabled !== false,
        notes: toStringOrEmpty(full?.notes)
      });
      setShowAccountRewardRuleForm(true);
    } catch (err) {
      const message = err.message || 'Failed to load referral reward override';
      setAccountRewardRulesError(message);
      pushToast({ tone: 'error', message });
    }
  };

  const buildAccountRewardRulePayload = () => {
    const errors = {};
    const inviterAccountId = Number(resolvedAccountId ?? accountRewardRuleDraft.inviterAccountId);
    const percentage = Number(accountRewardRuleDraft.netAmountSharePct);
    const maxTransactions = isBlank(accountRewardRuleDraft.maxTransactions) ? null : Number(accountRewardRuleDraft.maxTransactions);
    const minPoints = isBlank(accountRewardRuleDraft.minPoints) ? null : Number(accountRewardRuleDraft.minPoints);
    const maxPoints = isBlank(accountRewardRuleDraft.maxPoints) ? null : Number(accountRewardRuleDraft.maxPoints);

    if (!Number.isInteger(inviterAccountId) || inviterAccountId <= 0) errors.inviterAccountId = 'Inviter account ID must be a positive integer.';
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) errors.netAmountSharePct = 'Percentage must be between 0 and 100.';
    if (maxTransactions !== null && (!Number.isInteger(maxTransactions) || maxTransactions < 1)) errors.maxTransactions = 'Max transactions must be a positive integer.';
    if (minPoints !== null && (!Number.isFinite(minPoints) || minPoints < 0)) errors.minPoints = 'Min points must be zero or greater.';
    if (maxPoints !== null && (!Number.isFinite(maxPoints) || maxPoints < 0)) errors.maxPoints = 'Max points must be zero or greater.';
    if (minPoints !== null && maxPoints !== null && minPoints > maxPoints) errors.maxPoints = 'Max points must be greater than or equal to min points.';

    if (Object.keys(errors).length) {
      setAccountRewardRuleErrors(errors);
      return null;
    }
    setAccountRewardRuleErrors({});
    return {
      inviterAccountId,
      action: accountRewardRuleDraft.action || null,
      netAmountSharePct: percentage,
      maxTransactions,
      minPoints,
      maxPoints,
      enabled: Boolean(accountRewardRuleDraft.enabled),
      notes: accountRewardRuleDraft.notes?.trim() || null
    };
  };

  const saveAccountRewardRule = async () => {
    const payload = buildAccountRewardRulePayload();
    if (!payload) return;
    setAccountRewardRuleSaving(true);
    setAccountRewardRulesError(null);
    setAccountRewardRulesInfo(null);
    try {
      if (accountRewardRuleDraft.id) {
        await api.referrals.accountRewardRules.update(accountRewardRuleDraft.id, payload);
        setAccountRewardRulesInfo('Referral reward override updated.');
        pushToast({ tone: 'success', message: 'Referral reward override updated.' });
      } else {
        await api.referrals.accountRewardRules.create(payload);
        setAccountRewardRulesInfo('Referral reward override created.');
        pushToast({ tone: 'success', message: 'Referral reward override created.' });
      }
      setShowAccountRewardRuleForm(false);
      await loadAccountRewardRules(payload.inviterAccountId);
    } catch (err) {
      const message = err?.status === 400
        ? err.message || 'Invalid or duplicate referral reward override.'
        : err.message || 'Failed to save referral reward override';
      setAccountRewardRulesError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setAccountRewardRuleSaving(false);
    }
  };

  const setAccountRewardRuleEnabled = async (rule, enabled) => {
    if (!rule?.id) return;
    const key = `${enabled ? 'enable' : 'disable'}-${rule.id}`;
    setAccountRewardRuleActionLoading(key);
    setAccountRewardRulesError(null);
    setAccountRewardRulesInfo(null);
    try {
      if (enabled) await api.referrals.accountRewardRules.enable(rule.id);
      else await api.referrals.accountRewardRules.disable(rule.id);
      setAccountRewardRulesInfo(`Referral reward override ${enabled ? 'enabled' : 'disabled'}.`);
      pushToast({ tone: 'success', message: `Referral reward override ${enabled ? 'enabled' : 'disabled'}.` });
      await loadAccountRewardRules(resolvedAccountId);
    } catch (err) {
      const message = err.message || `Failed to ${enabled ? 'enable' : 'disable'} referral reward override`;
      setAccountRewardRulesError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setAccountRewardRuleActionLoading('');
    }
  };

  const deleteAccountRewardRule = (rule) => {
    if (!rule?.id) return;
    openConfirm({
      title: 'Delete referral reward override',
      message: 'Delete this referral reward override? Use disable when you only want to pause a deal temporarily.',
      onConfirm: async () => {
        setAccountRewardRulesError(null);
        setAccountRewardRulesInfo(null);
        try {
          await api.referrals.accountRewardRules.remove(rule.id);
          setAccountRewardRulesInfo('Referral reward override deleted.');
          pushToast({ tone: 'success', message: 'Referral reward override deleted.' });
          await loadAccountRewardRules(resolvedAccountId);
        } catch (err) {
          const message = err.message || 'Failed to delete referral reward override';
          setAccountRewardRulesError(message);
          pushToast({ tone: 'error', message });
          throw err;
        }
      }
    });
  };

  const loadCustomPricing = async (id) => {
    if (!id && id !== 0) return;
    setCustomPricingLoading(true);
    setPricingError(null);
    try {
      const res = await api.accounts.getCustomPricing(id);
      setCustomPricing(res || null);
      setCustomPricingMissing(!res);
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

  const loadWalletPolicyReference = async () => {
    try {
      const res = await api.walletPolicyConfig.get();
      setWalletPolicyReference(res || null);
    } catch {
      setWalletPolicyReference(null);
    }
  };

  const walletActionOverrideToDraft = (override) => ({
    depositTitleEn: override?.depositTitleEn ?? '',
    depositTitleFr: override?.depositTitleFr ?? '',
    depositSubtitleEn: override?.depositSubtitleEn ?? '',
    depositSubtitleFr: override?.depositSubtitleFr ?? '',
    depositShowSubText: override?.depositShowSubText !== false,
    withdrawTitleEn: override?.withdrawTitleEn ?? '',
    withdrawTitleFr: override?.withdrawTitleFr ?? '',
    withdrawSubtitleEn: override?.withdrawSubtitleEn ?? '',
    withdrawSubtitleFr: override?.withdrawSubtitleFr ?? '',
    withdrawShowSubText: override?.withdrawShowSubText !== false
  });

  const loadWalletActionOverride = async (accountIdValue = resolvedAccountId) => {
    if (accountIdValue === null || accountIdValue === undefined) {
      setWalletActionOverride(null);
      setWalletActionOverrideDraft(emptyWalletActionOverrideDraft);
      return;
    }
    setWalletActionOverrideLoading(true);
    setWalletActionOverrideError(null);
    try {
      const res = await api.accounts.walletActions.get(accountIdValue);
      setWalletActionOverride(res || null);
      setWalletActionOverrideDraft(walletActionOverrideToDraft(res || {}));
    } catch (err) {
      if (err?.status === 404) {
        setWalletActionOverride(null);
        setWalletActionOverrideDraft(emptyWalletActionOverrideDraft);
      } else {
        setWalletActionOverride(null);
        setWalletActionOverrideError(err.message || 'Failed to load wallet button override');
      }
    } finally {
      setWalletActionOverrideLoading(false);
    }
  };

  const loadDepositPromptFlagReference = async (accountIdValue) => {
    try {
      const [flagRes, overridesRes] = await Promise.all([
        api.featureFlags.get(DEPOSIT_PROMPT_FEATURE_FLAG_KEY),
        accountIdValue === null || accountIdValue === undefined
          ? Promise.resolve([])
          : api.featureFlags.listOverrides(DEPOSIT_PROMPT_FEATURE_FLAG_KEY)
      ]);
      setDepositPromptFlagReference(flagRes || null);
      const overrides = Array.isArray(overridesRes) ? overridesRes : overridesRes?.content || overridesRes?.overrides || [];
      const matching = overrides.find((entry) => String(entry?.accountId ?? entry?.account_id ?? entry?.id ?? '') === String(accountIdValue));
      setDepositPromptFlagAccountOverride(
        matching && (matching.enabled === true || matching.enabled === false) ? Boolean(matching.enabled) : null
      );
    } catch {
      setDepositPromptFlagReference(null);
      setDepositPromptFlagAccountOverride(null);
    }
  };

  const loadPhoneVerificationOverride = async (accountIdValue = resolvedAccountId, sourceAccount = account) => {
    if (accountIdValue === null || accountIdValue === undefined) {
      setPhoneVerificationOverride(null);
      return;
    }
    setPhoneVerificationLoading(true);
    setPhoneVerificationError(null);
    try {
      const res = await api.featureFlags.listOverrides(PHONE_VERIFICATION_REQUIRED_FEATURE_FLAG_KEY);
      const overrides = Array.isArray(res) ? res : res?.content || res?.overrides || [];
      const emailValue = accountEmailValue(sourceAccount);
      const matching = overrides.find((entry) => featureFlagOverrideTarget(entry, accountIdValue, emailValue));
      const targetType = matching ? featureFlagOverrideTarget(matching, accountIdValue, emailValue) : null;
      setPhoneVerificationOverride(
        matching
          ? {
              ...matching,
              enabled: Boolean(matching.enabled),
              targetType
            }
          : null
      );
    } catch (err) {
      setPhoneVerificationOverride(null);
      setPhoneVerificationError(err.message || 'Failed to load phone verification requirement');
    } finally {
      setPhoneVerificationLoading(false);
    }
  };

  const loadEnhancedKycVerificationOverride = async (accountIdValue = resolvedAccountId, sourceAccount = account) => {
    if (accountIdValue === null || accountIdValue === undefined) {
      setEnhancedKycVerificationOverride(null);
      return;
    }
    setEnhancedKycVerificationLoading(true);
    setEnhancedKycVerificationError(null);
    try {
      const res = await api.featureFlags.listOverrides(ENHANCED_KYC_VERIFICATION_REQUIRED_FEATURE_FLAG_KEY);
      const overrides = Array.isArray(res) ? res : res?.content || res?.overrides || [];
      const emailValue = accountEmailValue(sourceAccount);
      const matching = overrides.find((entry) => featureFlagOverrideTarget(entry, accountIdValue, emailValue));
      const targetType = matching ? featureFlagOverrideTarget(matching, accountIdValue, emailValue) : null;
      setEnhancedKycVerificationOverride(
        matching
          ? {
              ...matching,
              enabled: Boolean(matching.enabled),
              targetType
            }
          : null
      );
    } catch (err) {
      setEnhancedKycVerificationOverride(null);
      setEnhancedKycVerificationError(err.message || 'Failed to load enhanced verification requirement');
    } finally {
      setEnhancedKycVerificationLoading(false);
    }
  };

  const loadEffectiveCaps = async (id) => {
    if (!id && id !== 0) {
      setEffectiveCaps(null);
      return;
    }
    setEffectiveCapsLoading(true);
    setEffectiveCapsError(null);
    try {
      const res = await api.accounts.getEffectiveCaps(id);
      setEffectiveCaps(res || null);
    } catch (err) {
      setEffectiveCaps(null);
      setEffectiveCapsError(err.message || 'Failed to load effective caps');
    } finally {
      setEffectiveCapsLoading(false);
    }
  };

  const loadFeeConfigs = async (id) => {
    if (!id && id !== 0) return;
    setFeeConfigsLoading(true);
    setFeeConfigsError(null);
    try {
      const res = await api.accounts.feeConfigs.list(id);
      const list = Array.isArray(res) ? res : res?.content || [];
      setFeeConfigs(list || []);
    } catch (err) {
      setFeeConfigs([]);
      setFeeConfigsError(err.message || 'Failed to load fee overrides');
    } finally {
      setFeeConfigsLoading(false);
    }
  };

  const loadPaymentMethodActionConfigs = async (id) => {
    if (!id && id !== 0) return;
    setPaymentMethodActionConfigsLoading(true);
    setPaymentMethodActionConfigsError(null);
    try {
      const params = new URLSearchParams({ accountId: String(id), page: '0', size: '200' });
      const res = await api.paymentMethodActionConfigs.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      setPaymentMethodActionConfigs(list || []);
    } catch (err) {
      setPaymentMethodActionConfigs([]);
      setPaymentMethodActionConfigsError(err.message || 'Failed to load payment method rules');
    } finally {
      setPaymentMethodActionConfigsLoading(false);
    }
  };

  const loadBillProductOverrides = async (id) => {
    if (!id && id !== 0) return;
    setBillProductOverridesLoading(true);
    setBillProductOverridesError(null);
    try {
      const res = await api.accounts.billProductOverrides.list(id);
      const list = Array.isArray(res) ? res : res?.content || [];
      setBillProductOverrides(list || []);
    } catch (err) {
      setBillProductOverrides([]);
      setBillProductOverridesError(err.message || 'Failed to load bill product overrides');
    } finally {
      setBillProductOverridesLoading(false);
    }
  };

  const loadProviderRouting = async (id) => {
    if (!id && id !== 0) return;
    setProviderRoutingLoading(true);
    setProviderRoutingError(null);
    try {
      const res = await api.accounts.providerRouting.list(id);
      const list = Array.isArray(res) ? res : res?.content || [];
      setProviderRoutingRows(list || []);
    } catch (err) {
      setProviderRoutingRows([]);
      setProviderRoutingError(err.message || 'Failed to load provider routing overrides');
    } finally {
      setProviderRoutingLoading(false);
    }
  };

  const loadLoanRates = async (id) => {
    if (!id && id !== 0) return;
    setLoanRatesLoading(true);
    setLoanRatesError(null);
    try {
      const res = await api.accounts.loanRates.list(id);
      const list = Array.isArray(res) ? res : res?.content || [];
      setLoanRates(list || []);
    } catch (err) {
      setLoanRates([]);
      setLoanRatesError(err.message || 'Failed to load loan rate overrides');
    } finally {
      setLoanRatesLoading(false);
    }
  };

  const loadCryptoRates = async (id) => {
    if (!id && id !== 0) return;
    setCryptoRatesLoading(true);
    setCryptoRatesError(null);
    try {
      const res = await api.accounts.cryptoRates.list(id);
      const list = Array.isArray(res) ? res : res?.content || [];
      setCryptoRates(list || []);
    } catch (err) {
      setCryptoRates([]);
      setCryptoRatesError(err.message || 'Failed to load crypto rate overrides');
    } finally {
      setCryptoRatesLoading(false);
    }
  };

  const loadCryptoLimits = async (id) => {
    if (!id && id !== 0) return;
    setCryptoLimitsLoading(true);
    setCryptoLimitsError(null);
    try {
      const res = await api.accounts.cryptoLimits.list(id);
      const list = Array.isArray(res) ? res : res?.content || [];
      setCryptoLimits(list || []);
    } catch (err) {
      setCryptoLimits([]);
      setCryptoLimitsError(err.message || 'Failed to load crypto limits');
    } finally {
      setCryptoLimitsLoading(false);
    }
  };

  const loadCardPrices = async (id) => {
    if (!id && id !== 0) return;
    setCardPricesLoading(true);
    setCardPricesError(null);
    try {
      const res = await api.accounts.cardPrices.list(id);
      const list = Array.isArray(res) ? res : res?.content || [];
      setCardPrices(list || []);
    } catch (err) {
      setCardPrices([]);
      setCardPricesError(err.message || 'Failed to load card price overrides');
    } finally {
      setCardPricesLoading(false);
    }
  };

  const loadCardProviderStatusOverrides = async (id = resolvedAccountId, sourceAccount = account) => {
    const email = accountEmailValue(sourceAccount);
    if ((id === null || id === undefined || id === '') && !email) return;
    setCardProviderStatusLoading(true);
    setCardProviderStatusError(null);
    try {
      const [accountRes, emailRes] = await Promise.all([
        id === null || id === undefined || id === '' ? Promise.resolve([]) : api.accounts.cardProviderStatusOverrides.list(id),
        email ? api.cardProviderStatusOverrides.list(new URLSearchParams({ email })) : Promise.resolve([])
      ]);
      const toList = (res) => (Array.isArray(res) ? res : res?.content || []);
      const seen = new Set();
      const merged = [...toList(accountRes), ...toList(emailRes)].filter((row) => {
        const key = row?.id === null || row?.id === undefined ? `${row?.accountId || ''}:${row?.email || ''}:${row?.cardProductCardProviderId || ''}` : String(row.id);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      setCardProviderStatusOverrides(merged);
    } catch (err) {
      setCardProviderStatusOverrides([]);
      setCardProviderStatusError(err.message || 'Failed to load card provider status overrides');
    } finally {
      setCardProviderStatusLoading(false);
    }
  };

  const loadNotifications = async (id) => {
    if (!id && id !== 0) return;
    const targetPage = Number.isFinite(Number(notificationsPage)) ? Number(notificationsPage) : 0;
    const rawSize = Number(notificationsSize);
    const targetSize = Number.isFinite(rawSize) ? Math.min(50, Math.max(1, rawSize)) : 5;
    setNotificationsLoading(true);
    setNotificationsError(null);
    try {
      const params = new URLSearchParams({ page: String(targetPage), size: String(targetSize) });
      const res = await api.accounts.notifications.list(id, params);
      const list = Array.isArray(res) ? res : res?.content || [];
      setNotifications(list || []);
      setNotificationsMeta({
        totalElements: res?.totalElements ?? null,
        totalPages: res?.totalPages ?? null,
        size: res?.size ?? targetSize,
        number: res?.number ?? targetPage
      });
    } catch (err) {
      setNotifications([]);
      setNotificationsMeta({ totalElements: null, totalPages: null, size: targetSize, number: targetPage });
      setNotificationsError(err.message || 'Failed to load notifications');
    } finally {
      setNotificationsLoading(false);
    }
  };

  useEffect(() => {
    loadAccount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  useEffect(() => {
    setNotificationsPage(0);
  }, [accountId]);

  useEffect(() => {
    if (account?.enforceTrustedDevice === undefined) return;
    setTrustedDeviceOverride(Boolean(account.enforceTrustedDevice));
  }, [account?.enforceTrustedDevice]);

  useEffect(() => {
    const tx = resolveTransactionAuthValues(account);
    if (tx.accountLevel === undefined) return;
    setTransactionAuthOverride(Boolean(tx.accountLevel));
  }, [account, account?.enforceAuth, account?.enforceTransactionAuth, account?.enforce_transaction_auth, account?.enforceAuthAccount, account?.enforceTransactionAuthAccount, account?.enforce_transaction_auth_account]);

  useEffect(() => {
    setAppVersionOverride(account?.customBackendAppVersion ?? account?.customAppVersion ?? '');
  }, [account?.customBackendAppVersion, account?.customAppVersion]);

  useEffect(() => {
    setPhoneNumberDraft(account?.phoneNumber || account?.phone || '');
  }, [account?.phoneNumber, account?.phone]);

  useEffect(() => {
    setCryptoCollectionMinimumOverride(
      customPricing?.cryptoProviderCollectionMinimumUsd !== undefined && customPricing?.cryptoProviderCollectionMinimumUsd !== null
        ? String(customPricing.cryptoProviderCollectionMinimumUsd)
        : ''
    );
  }, [customPricing?.cryptoProviderCollectionMinimumUsd]);

  const updateCardholderField = (field, value) => {
    setCardholderForm((prev) => ({ ...prev, [field]: value }));
  };

  const updateCardholderAddress = (field, value) => {
    setCardholderForm((prev) => ({
      ...prev,
      address: { ...prev.address, [field]: value }
    }));
  };

  const updateCardholderIdentity = (field, value) => {
    setCardholderForm((prev) => ({
      ...prev,
      identity: { ...prev.identity, [field]: value }
    }));
  };

  const openCardholderSync = () => {
    setCardholderForm(createEmptyCardholderForm());
    setCardholderError(null);
    setCardholderResult(null);
    setShowCardholderSync(true);
  };

  const openCredit = () => {
    setCreditAmount('');
    setCreditCurrency(defaultFiatWalletCurrency(fiatWallets));
    setCreditInternalFeeAmount('');
    setCreditCommissionAmount('');
    setCreditGrossAmount('');
    setCreditNote('');
    setCreditAction('MANUAL_ADJUSTMENT');
    setCreditError(null);
    setCreditResult(null);
    setShowCredit(true);
  };

  const openDebit = () => {
    setDebitAmount('');
    setDebitCurrency(defaultFiatWalletCurrency(fiatWallets));
    setDebitInternalFeeAmount('');
    setDebitCommissionAmount('');
    setDebitGrossAmount('');
    setDebitNote('');
    setDebitAction('MANUAL_ADJUSTMENT');
    setDebitError(null);
    setDebitResult(null);
    setShowDebit(true);
  };

  const openCryptoCredit = (wallet) => {
    setCryptoCreditWallet(wallet || null);
    setCryptoCreditAmount('');
    setCryptoCreditNote('');
    setCryptoCreditAction('MANUAL_ADJUSTMENT');
    setCryptoCreditError(null);
    setShowCryptoCredit(true);
  };

  const openNotification = () => {
    if (notificationLock.current) return;
    setNotificationSubject('');
    setNotificationMessage('');
    setNotificationChannels(['PUSH']);
    setNotificationAnnouncement(emptyNotificationAnnouncement);
    setNotificationError(null);
    setNotificationResult(null);
    setShowNotification(true);
  };

  const submitBlacklist = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setBlacklistError('No account loaded');
      return;
    }
    const reason = String(blacklistReason || '').trim();
    if (!reason) {
      setBlacklistError('Reason is required');
      return;
    }
    setBlacklistLoading(true);
    setBlacklistError(null);
    try {
      await api.accounts.blacklist(resolvedAccountId, { reason });
      setShowBlacklistModal(false);
      setBlacklistReason('');
      await loadAccount();
      pushToast({ tone: 'success', message: 'Account blacklisted' });
    } catch (err) {
      const message = err?.message || 'Failed to blacklist account';
      setBlacklistError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setBlacklistLoading(false);
    }
  };

  const submitUnblacklist = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setBlacklistError('No account loaded');
      return;
    }
    setBlacklistLoading(true);
    setBlacklistError(null);
    try {
      await api.accounts.removeFromBlacklist(resolvedAccountId);
      setShowUnblacklistModal(false);
      await loadAccount();
      pushToast({ tone: 'success', message: 'Removed from blacklist. Access restored.' });
    } catch (err) {
      const message = err?.message || 'Failed to remove from blacklist';
      setBlacklistError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setBlacklistLoading(false);
    }
  };

  const submitCardholderSync = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setCardholderError('No account loaded');
      return;
    }

    const firstName = cardholderForm.firstName.trim();
    const lastName = cardholderForm.lastName.trim();
    const phone = cardholderForm.phone.trim();
    const emailAddress = cardholderForm.emailAddress.trim();
    const address = {
      address: cardholderForm.address.address.trim(),
      city: cardholderForm.address.city.trim(),
      state: cardholderForm.address.state.trim(),
      country: cardholderForm.address.country.trim(),
      postalCode: cardholderForm.address.postalCode.trim(),
      houseNo: cardholderForm.address.houseNo.trim()
    };
    const identity = {
      idType: cardholderForm.identity.idType.trim(),
      bvn: cardholderForm.identity.bvn.trim(),
      idNumber: cardholderForm.identity.idNumber.trim(),
      selfieImage: cardholderForm.identity.selfieImage.trim(),
      idImage: cardholderForm.identity.idImage.trim(),
      backIdImage: cardholderForm.identity.backIdImage.trim(),
      gender: cardholderForm.identity.gender.trim(),
      countryIso2: cardholderForm.identity.countryIso2.trim()
    };

    if (!firstName) {
      setCardholderError('First name is required');
      return;
    }
    if (!lastName) {
      setCardholderError('Last name is required');
      return;
    }
    if (!phone) {
      setCardholderError('Phone is required');
      return;
    }
    if (!emailAddress) {
      setCardholderError('Email is required');
      return;
    }
    if (!address.address || !address.city || !address.state || !address.country) {
      setCardholderError('Address, city, state, and country are required');
      return;
    }
    if (!identity.idType) {
      setCardholderError('ID type is required');
      return;
    }
    if (!identity.selfieImage) {
      setCardholderError('Selfie image URL is required');
      return;
    }
    if (!identity.idNumber && !identity.bvn) {
      setCardholderError('Provide either an ID number or BVN');
      return;
    }

    setCardholderSaving(true);
    setCardholderError(null);
    setCardholderResult(null);
    try {
      const payload = {
        accountId: resolvedAccountId,
        firstName,
        lastName,
        phone,
        emailAddress,
        address: {
          address: address.address,
          city: address.city,
          state: address.state,
          country: address.country,
          ...(address.postalCode ? { postalCode: address.postalCode } : {}),
          ...(address.houseNo ? { houseNo: address.houseNo } : {})
        },
        identity: {
          idType: identity.idType,
          ...(identity.bvn ? { bvn: identity.bvn } : {}),
          ...(identity.idNumber ? { idNumber: identity.idNumber } : {}),
          ...(identity.gender ? { gender: identity.gender } : {}),
          ...(identity.countryIso2 ? { countryIso2: identity.countryIso2 } : {}),
          selfieImage: identity.selfieImage,
          ...(identity.idImage ? { idImage: identity.idImage } : {}),
          ...(identity.backIdImage ? { backIdImage: identity.backIdImage } : {})
        }
      };
      const res = await api.cardHolders.registerSync(payload);
      setCardholderResult(res || null);
      const providerProfiles = cardHolderProviderSummary(res);
      const bridgeCardProfile = providerProfiles.find((profile) => profile.provider === 'BRIDGECARD');
      const providerReference = bridgeCardProfile?.reference && bridgeCardProfile.reference !== '—' ? bridgeCardProfile.reference : res?.externalReference;
      pushToast({
        tone: 'success',
        message: providerReference ? `BridgeCard card holder created (ref ${providerReference})` : 'BridgeCard card holder created'
      });
    } catch (err) {
      const message = err?.name === 'AbortError'
        ? 'Request timed out. This call can take up to 45 seconds.'
        : err.message || 'Failed to create cardholder';
      setCardholderError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setCardholderSaving(false);
    }
  };

  const saveTrustedDeviceOverride = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      pushToast({ tone: 'error', message: 'No account loaded' });
      return;
    }
    setTrustedDeviceSaving(true);
    setError(null);
    try {
      const res = await api.accounts.update(resolvedAccountId, { enforceTrustedDevice: trustedDeviceOverride });
      const nextValue = res?.enforceTrustedDevice ?? trustedDeviceOverride;
      setAccount((prev) => (prev ? { ...prev, enforceTrustedDevice: Boolean(nextValue) } : prev));
      pushToast({
        tone: 'success',
        message: `Trusted device override ${nextValue ? 'enabled' : 'disabled'}`
      });
    } catch (err) {
      const message = err.message || 'Failed to update trusted device override';
      setError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setTrustedDeviceSaving(false);
    }
  };

  const saveTrustedDevicePolicy = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      pushToast({ tone: 'error', message: 'No account loaded' });
      return;
    }
    const override = trustedDevicePolicy.maxTrustedDevicesOverride === '' ? null : Number(trustedDevicePolicy.maxTrustedDevicesOverride);
    const recoveryOverride =
      trustedDevicePolicy.recoverySelfServiceEnabledOverride === 'GLOBAL'
        ? null
        : trustedDevicePolicy.recoverySelfServiceEnabledOverride === 'ENABLED';
    if (override !== null && (!Number.isInteger(override) || override < 1 || override > 50)) {
      const message = 'Max trusted devices override must be an integer between 1 and 50, or blank to use the global value.';
      setError(message);
      pushToast({ tone: 'error', message });
      return;
    }
    setTrustedDevicePolicySaving(true);
    setError(null);
    try {
      const res = await api.devices.accountPolicy.update(resolvedAccountId, {
        maxTrustedDevicesOverride: override,
        recoverySelfServiceEnabledOverride: recoveryOverride
      });
      setTrustedDevicePolicy(normalizeTrustedDevicePolicy(res || {}));
      pushToast({
        tone: 'success',
        message: override === null ? 'Trusted device limit override cleared' : 'Trusted device limit override updated'
      });
    } catch (err) {
      const message = err.message || 'Failed to update trusted device limit override';
      setError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setTrustedDevicePolicySaving(false);
    }
  };

  const approveRecovery = async () => {
    if (!recoveryStatus?.recoveryId) {
      pushToast({ tone: 'error', message: 'No active recovery request to approve' });
      return;
    }
    setRecoveryApproving(true);
    setRecoveryError(null);
    try {
      await api.devices.recovery.supportApprove(recoveryStatus.recoveryId);
      await refreshRecoveryState(resolvedAccountId);
      pushToast({ tone: 'success', message: 'Recovery support approval recorded' });
    } catch (err) {
      const message = err.message || 'Failed to approve recovery';
      setRecoveryError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setRecoveryApproving(false);
    }
  };

  const rejectRecovery = async () => {
    if (!recoveryStatus?.recoveryId) {
      pushToast({ tone: 'error', message: 'No active recovery request to reject' });
      return;
    }
    setRecoveryRejecting(true);
    setRecoveryError(null);
    try {
      const payload = recoveryRejectReason.trim() ? { reason: recoveryRejectReason.trim() } : undefined;
      await api.devices.recovery.supportReject(recoveryStatus.recoveryId, payload);
      setRecoveryRejectModalOpen(false);
      setRecoveryRejectReason('');
      await refreshRecoveryState(resolvedAccountId);
      pushToast({ tone: 'success', message: 'Recovery rejected' });
    } catch (err) {
      const message = err.message || 'Failed to reject recovery';
      setRecoveryError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setRecoveryRejecting(false);
    }
  };

  const saveTransactionAuthOverride = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      pushToast({ tone: 'error', message: 'No account loaded' });
      return;
    }
    setTransactionAuthSaving(true);
    setError(null);
    try {
      const res = await api.accounts.updateAuthEnforcement(resolvedAccountId, { enforceAuth: transactionAuthOverride });
      const nextResolved = resolveTransactionAuthValues(res || {});
      const nextAccountValue = nextResolved.accountLevel ?? transactionAuthOverride;
      setAccount((prev) => (
        prev
          ? {
              ...prev,
              enforceAuthAccount: Boolean(nextAccountValue),
              enforceAuth: pickFirstDefined(res?.enforceAuth, res?.enforceTransactionAuth, res?.enforce_transaction_auth, prev?.enforceAuth),
              enforceTransactionAuth: pickFirstDefined(res?.enforceTransactionAuth, res?.enforceAuth, prev?.enforceTransactionAuth),
              enforce_transaction_auth: pickFirstDefined(res?.enforce_transaction_auth, res?.enforceTransactionAuth, res?.enforceAuth, prev?.enforce_transaction_auth)
            }
          : prev
      ));
      pushToast({
        tone: 'success',
        message: `Transaction auth enforcement ${nextAccountValue ? 'enabled' : 'disabled'} for account`
      });
    } catch (err) {
      const message = err.message || 'Failed to update account transaction auth enforcement';
      setError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setTransactionAuthSaving(false);
    }
  };

  const saveAppVersionOverride = async (nextValue) => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      pushToast({ tone: 'error', message: 'No account loaded' });
      return;
    }
    const rawValue = typeof nextValue === 'string' ? nextValue : appVersionOverride;
    const trimmed = rawValue.trim();
    setAppVersionSaving(true);
    setAppVersionError(null);
    setAppVersionInfo(null);
    try {
      await api.accounts.setAppVersionOverride(resolvedAccountId, { appVersion: trimmed ? trimmed : null });
      const refreshed = await api.accounts.get(resolvedAccountId);
      setAccount(refreshed || null);
      setAppVersionInfo(trimmed ? `Override set to ${trimmed}.` : 'Override cleared; using global version.');
      pushToast({
        tone: 'success',
        message: trimmed ? `App version override set to ${trimmed}` : 'App version override cleared'
      });
    } catch (err) {
      const message = err.message || 'Failed to update app version override';
      setAppVersionError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setAppVersionSaving(false);
    }
  };

  const saveAccountPhone = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      pushToast({ tone: 'error', message: 'No account loaded' });
      return;
    }
    const trimmed = String(phoneNumberDraft || '').trim();
    if (!trimmed) {
      setPhoneError('Phone number is required.');
      return;
    }
    setPhoneSaving(true);
    setPhoneError(null);
    setPhoneInfo(null);
    try {
      const updated = await api.accounts.updatePhone(resolvedAccountId, { phoneNumber: trimmed });
      setAccount((prev) => (prev ? { ...prev, ...(updated || {}), phoneNumber: trimmed, phone: trimmed } : updated || prev));
      setPhoneInfo(`Phone number updated to ${trimmed}.`);
      pushToast({ tone: 'success', message: `Account phone updated to ${trimmed}` });
    } catch (err) {
      const message = err.message || 'Failed to update phone number';
      setPhoneError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setPhoneSaving(false);
    }
  };

  const updatePhoneVerificationStatus = async (verified) => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      pushToast({ tone: 'error', message: 'No account loaded' });
      return;
    }
    const actionLabel = verified ? 'mark this phone number as verified' : 'mark this phone number as unverified';
    const consequence = verified
      ? 'This clears the phone-verification requirement and bypasses automatic enforcement while the phone remains verified.'
      : 'Automatic enforcement may require verification again if this account meets the configured policy.';
    if (!window.confirm(`Are you sure you want to ${actionLabel}? ${consequence}`)) return;

    setPhoneVerificationStatusSaving(true);
    setPhoneError(null);
    setPhoneInfo(null);
    try {
      const updated = await api.accounts.updatePhoneVerification(resolvedAccountId, { verified });
      setAccount((prev) => (prev ? { ...prev, ...(updated || {}), phoneVerified: verified } : updated || prev));
      const message = verified ? 'Phone number marked as verified.' : 'Phone number marked as unverified.';
      setPhoneInfo(message);
      pushToast({ tone: 'success', message });
      await loadPhoneVerificationOverride(resolvedAccountId, updated || account);
    } catch (err) {
      const message = err?.message || 'Failed to update phone verification status';
      setPhoneError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setPhoneVerificationStatusSaving(false);
    }
  };

  const requirePhoneVerificationForAccount = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      pushToast({ tone: 'error', message: 'No account loaded' });
      return;
    }
    setPhoneVerificationSaving(true);
    setPhoneVerificationError(null);
    setPhoneVerificationInfo(null);
    try {
      await api.featureFlags.upsertOverride(PHONE_VERIFICATION_REQUIRED_FEATURE_FLAG_KEY, resolvedAccountId, { enabled: true });
      setPhoneVerificationInfo('Phone verification requirement enabled.');
      pushToast({ tone: 'success', message: 'Phone verification requirement enabled.' });
      await loadPhoneVerificationOverride(resolvedAccountId, account);
    } catch (err) {
      const message = err.message || 'Failed to require phone verification';
      setPhoneVerificationError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setPhoneVerificationSaving(false);
    }
  };

  const removePhoneVerificationRequirement = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      pushToast({ tone: 'error', message: 'No account loaded' });
      return;
    }
    const targetType = phoneVerificationOverride?.targetType;
    const emailValue = accountEmailValue(account);
    setPhoneVerificationSaving(true);
    setPhoneVerificationError(null);
    setPhoneVerificationInfo(null);
    try {
      if (targetType === 'EMAIL' && emailValue) {
        await api.featureFlags.removeOverrideByEmail(PHONE_VERIFICATION_REQUIRED_FEATURE_FLAG_KEY, emailValue);
      } else {
        await api.featureFlags.removeOverride(PHONE_VERIFICATION_REQUIRED_FEATURE_FLAG_KEY, resolvedAccountId);
      }
      setPhoneVerificationOverride(null);
      setPhoneVerificationInfo('Phone verification requirement removed.');
      pushToast({ tone: 'success', message: 'Phone verification requirement removed.' });
    } catch (err) {
      const message = err.message || 'Failed to remove phone verification requirement';
      setPhoneVerificationError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setPhoneVerificationSaving(false);
    }
  };

  const saveWalletActionOverride = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      pushToast({ tone: 'error', message: 'No account loaded' });
      return;
    }
    const payload = {
      depositTitleEn: String(walletActionOverrideDraft.depositTitleEn || '').trim(),
      depositTitleFr: String(walletActionOverrideDraft.depositTitleFr || '').trim(),
      depositSubtitleEn: String(walletActionOverrideDraft.depositSubtitleEn || '').trim(),
      depositSubtitleFr: String(walletActionOverrideDraft.depositSubtitleFr || '').trim(),
      depositShowSubText: Boolean(walletActionOverrideDraft.depositShowSubText),
      withdrawTitleEn: String(walletActionOverrideDraft.withdrawTitleEn || '').trim(),
      withdrawTitleFr: String(walletActionOverrideDraft.withdrawTitleFr || '').trim(),
      withdrawSubtitleEn: String(walletActionOverrideDraft.withdrawSubtitleEn || '').trim(),
      withdrawSubtitleFr: String(walletActionOverrideDraft.withdrawSubtitleFr || '').trim(),
      withdrawShowSubText: Boolean(walletActionOverrideDraft.withdrawShowSubText)
    };
    const missingText = Object.entries(payload).some(([key, value]) => !key.endsWith('ShowSubText') && !value);
    if (missingText) {
      setWalletActionOverrideError('Provide separate EN and FR title/subtitle text for both deposit and withdraw.');
      return;
    }
    setWalletActionOverrideSaving(true);
    setWalletActionOverrideError(null);
    setWalletActionOverrideInfo(null);
    try {
      const res = await api.accounts.walletActions.update(resolvedAccountId, payload);
      setWalletActionOverride(res || payload);
      setWalletActionOverrideDraft(walletActionOverrideToDraft(res || payload));
      setWalletActionOverrideInfo('Wallet button override saved.');
      pushToast({ tone: 'success', message: 'Wallet button override saved.' });
    } catch (err) {
      const message = err.message || 'Failed to save wallet button override';
      setWalletActionOverrideError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setWalletActionOverrideSaving(false);
    }
  };

  const removeWalletActionOverride = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      pushToast({ tone: 'error', message: 'No account loaded' });
      return;
    }
    setWalletActionOverrideSaving(true);
    setWalletActionOverrideError(null);
    setWalletActionOverrideInfo(null);
    try {
      await api.accounts.walletActions.remove(resolvedAccountId);
      setWalletActionOverride(null);
      setWalletActionOverrideDraft(emptyWalletActionOverrideDraft);
      setWalletActionOverrideInfo('Wallet button override removed. This account now uses global defaults.');
      pushToast({ tone: 'success', message: 'Wallet button override removed.' });
    } catch (err) {
      const message = err.message || 'Failed to remove wallet button override';
      setWalletActionOverrideError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setWalletActionOverrideSaving(false);
    }
  };

  const removeEnhancedKycVerificationRequirement = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      pushToast({ tone: 'error', message: 'No account loaded' });
      return;
    }
    const targetType = enhancedKycVerificationOverride?.targetType;
    const emailValue = accountEmailValue(account);
    setEnhancedKycVerificationSaving(true);
    setEnhancedKycVerificationError(null);
    setEnhancedKycVerificationInfo(null);
    try {
      if (targetType === 'EMAIL' && emailValue) {
        await api.featureFlags.removeOverrideByEmail(ENHANCED_KYC_VERIFICATION_REQUIRED_FEATURE_FLAG_KEY, emailValue);
      } else {
        await api.featureFlags.removeOverride(ENHANCED_KYC_VERIFICATION_REQUIRED_FEATURE_FLAG_KEY, resolvedAccountId);
      }
      setEnhancedKycVerificationOverride(null);
      setEnhancedKycVerificationInfo('Enhanced verification requirement removed.');
      pushToast({ tone: 'success', message: 'Enhanced verification requirement removed.' });
    } catch (err) {
      const message = err.message || 'Failed to remove enhanced verification requirement';
      setEnhancedKycVerificationError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setEnhancedKycVerificationSaving(false);
    }
  };

  const openEnhancedKycRequirementForm = () => {
    if (enhancedKycRequestLock.current) return;
    setEnhancedKycRequirementDrafts([]);
    setEnhancedKycRequirementResults({});
    setEnhancedKycRequirementProgress('');
    enhancedKycRequestPayloads.current = {};
    enhancedKycDraftCache.current = {};
    enhancedKycCustomSequence.current = 0;
    setEnhancedKycRequirementError(null);
    setShowEnhancedKycRequirementForm(true);
  };

  const addEnhancedKycDocument = (code = '') => {
    if (enhancedKycRequestLock.current) return;
    const key = code || `custom-${++enhancedKycCustomSequence.current}`;
    setEnhancedKycRequirementDrafts(previous => previous.some(draft => draft.key === key) ? previous : [...previous,
      enhancedKycDraftCache.current[key] || { ...emptyEnhancedKycRequirementDraft, key, code, ...enhancedKycDocumentText(code), rank: String(enhancedKycDocumentRank(code) + (code ? 0 : (enhancedKycCustomSequence.current - 1) * 10)) }
    ].sort((left, right) => Number(left.rank) - Number(right.rank)));
    setEnhancedKycRequirementError(null);
  };

  const removeEnhancedKycDocument = key => {
    if (enhancedKycRequestLock.current || enhancedKycRequestPayloads.current[key] || enhancedKycRequirementSaving || ['saved', 'uncertain', 'conflict'].includes(enhancedKycRequirementResults[key]?.state)) return;
    const draft = enhancedKycRequirementDrafts.find(item => item.key === key);
    if (draft) enhancedKycDraftCache.current[key] = draft;
    setEnhancedKycRequirementDrafts(previous => previous.filter(item => item.key !== key));
    setEnhancedKycRequirementResults(previous => { const next = { ...previous }; delete next[key]; return next; });
    delete enhancedKycRequestPayloads.current[key];
    setEnhancedKycRequirementError(null);
  };

  const updateEnhancedKycRequirementDraft = (key, field, value) => {
    if (enhancedKycRequestLock.current || enhancedKycRequestPayloads.current[key]) return;
    setEnhancedKycRequirementDrafts(previous => previous.map(draft => draft.key === key ? { ...draft, [field]: value } : draft).sort((left, right) => Number(left.rank) - Number(right.rank)));
  };

  const requestEnhancedKycDocumentsForAccount = async () => {
    if (enhancedKycRequestLock.current) return;
    if (resolvedAccountId == null) { setEnhancedKycRequirementError('No account loaded.'); return; }
    if (!enhancedKycRequirementDrafts.length) { setEnhancedKycRequirementError('Select at least one document.'); return; }
    const codes = new Set(), requests = [];
    for (const draft of enhancedKycRequirementDrafts) {
      const payload = enhancedKycRequestPayloads.current[draft.key] || buildEnhancedKycRequirementPayload(draft, resolvedAccountId);
      const label = payload.code || 'Custom document';
      let message = '';
      if (!payload.code) message = 'Document code is required.';
      else if (codes.has(payload.code)) message = 'Select each document code only once.';
      else if (!payload.titleEn || !payload.titleFr) message = 'English and French titles are required.';
      else if (!Number.isInteger(payload.rank) || payload.rank < 0) message = 'Rank must be a nonnegative whole number.';
      else if (payload.minRequiredInGroup !== null && (!Number.isInteger(payload.minRequiredInGroup) || payload.minRequiredInGroup <= 0)) message = 'Min required in group must be a positive integer.';
      else if (payload.minRequiredInGroup !== null && !payload.groupCode) message = 'Group code is required when min required in group is set.';
      if (message) { setEnhancedKycRequirementError(`${label}: ${message}`); return; }
      codes.add(payload.code); requests.push({ key: draft.key, payload });
    }

    const token = { scope: accountId };
    enhancedKycRequestLock.current = token;
    const current = () => enhancedKycRequestLock.current === token && enhancedKycRequestScope.current === token.scope;
    const result = (key, state, message) => setEnhancedKycRequirementResults(previous => ({ ...previous, [key]: { state, message } }));
    const readExisting = async () => {
      const rows = await api.enhancedKycDocumentRequirements.list(new URLSearchParams({ purpose: 'ACCOUNT_FORCE', accountId: String(resolvedAccountId) }));
      if (!Array.isArray(rows)) throw new Error('Existing document requests could not be verified. Please retry.');
      return rows;
    };
    setEnhancedKycRequirementSaving(true); setEnhancedKycRequirementError(null);
    setEnhancedKycVerificationError(null); setEnhancedKycVerificationInfo(null);
    setEnhancedKycRequirementProgress('Checking existing document requests…');
    let completed = 0, firstError = '';
    try {
      let existing = await readExisting();
      if (!current()) return;
      for (const [index, { key, payload }] of requests.entries()) {
        if (!current()) return;
        if (existing.some(row => matchesEnhancedKycRequirement(row, payload))) {
          enhancedKycRequestPayloads.current[key] = payload;
          result(key, 'saved', 'Requested'); completed += 1; continue;
        }
        const previousIntent = ['saved', 'uncertain', 'conflict'].includes(enhancedKycRequirementResults[key]?.state);
        if (previousIntent || existing.some(row => Number(row.accountId) === payload.accountId && row.purpose === payload.purpose && String(row.code).toUpperCase() === payload.code)) {
          const message = 'An existing requirement differs. Review it in Enhanced KYC requirements before changing it.';
          result(key, previousIntent ? 'conflict' : 'error', message); firstError ||= `${payload.code}: ${message}`; continue;
        }
        enhancedKycRequestPayloads.current[key] = payload;
        setEnhancedKycRequirementProgress(`Requesting ${index + 1} of ${requests.length}: ${payload.titleEn}…`);
        result(key, 'sending', 'Saving…');
        try {
          const saved = await api.enhancedKycDocumentRequirements.create(payload);
          if (!current()) return;
          if (!matchesEnhancedKycRequirement(saved, payload)) throw new Error('The saved document request could not be confirmed.');
          existing.push(saved); result(key, 'saved', 'Requested'); completed += 1;
        } catch (error) {
          if (!current()) return;
          const uncertain = !error.status || error.status >= 500;
          if (uncertain || error.status === 409) {
            try {
              existing = await readExisting();
              if (!current()) return;
              if (existing.some(row => matchesEnhancedKycRequirement(row, payload))) { result(key, 'saved', 'Requested'); completed += 1; continue; }
            } catch { /* Preserve this exact intent until a later read can reconcile it. */ }
          }
          if (!current()) return;
          const message = uncertain ? 'Save not confirmed. Retry checks existing requests before sending this same document again.' : error.message || 'This document could not be requested.';
          result(key, uncertain ? 'uncertain' : 'error', message);
          if (!uncertain) delete enhancedKycRequestPayloads.current[key];
          firstError ||= `${payload.code}: ${message}`;
          if (uncertain || error.status === 401 || error.status === 403) break;
        }
      }
      if (completed) {
        setEnhancedKycRequirementProgress('Confirming enhanced verification…');
        await api.featureFlags.upsertOverride(ENHANCED_KYC_VERIFICATION_REQUIRED_FEATURE_FLAG_KEY, resolvedAccountId, { enabled: true });
        if (!current()) return;
        setEnhancedKycVerificationOverride({ accountId: resolvedAccountId, enabled: true, targetType: 'ACCOUNT' });
      }
      if (completed === requests.length) {
        const message = `Requested ${completed} ${completed === 1 ? 'document' : 'documents'} and enabled enhanced verification.`;
        setEnhancedKycVerificationInfo(message); pushToast({ tone: 'success', message });
        setShowEnhancedKycRequirementForm(false);
      } else {
        setEnhancedKycRequirementError(`${completed} of ${requests.length} documents confirmed. ${firstError}`);
      }
    } catch (error) {
      if (current()) setEnhancedKycRequirementError(`${completed ? `${completed} document request(s) confirmed. ` : ''}${error.message || 'Document requests could not be saved.'} Retry will check existing requests first.`);
    } finally {
      if (enhancedKycRequestLock.current === token) {
        enhancedKycRequestLock.current = null;
        setEnhancedKycRequirementSaving(false); setEnhancedKycRequirementProgress('');
      }
    }
  };

  const submitCredit = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setCreditError('No account loaded');
      return;
    }
    const amountNum = Number(creditAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setCreditError('Amount must be greater than 0');
      return;
    }
    const currency = String(creditCurrency || '').trim().toUpperCase();
    if (!currency) {
      setCreditError('Select wallet currency');
      return;
    }
    const parseOptionalNumber = (raw) => {
      if (raw === '' || raw === null || raw === undefined) return null;
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) return NaN;
      return parsed;
    };
    const internalFeeNum = parseOptionalNumber(creditInternalFeeAmount);
    if (Number.isNaN(internalFeeNum) || (internalFeeNum !== null && internalFeeNum < 0)) {
      setCreditError('Internal fee amount must be 0 or more');
      return;
    }
    const commissionNum = parseOptionalNumber(creditCommissionAmount);
    if (Number.isNaN(commissionNum) || (commissionNum !== null && commissionNum < 0)) {
      setCreditError('Commission amount must be 0 or more');
      return;
    }
    const grossAmountNum = parseOptionalNumber(creditGrossAmount);
    if (Number.isNaN(grossAmountNum) || (grossAmountNum !== null && grossAmountNum <= 0)) {
      setCreditError('Gross amount must be greater than 0');
      return;
    }
    setCreditLoading(true);
    setCreditError(null);
    try {
      const payload = {
        amount: amountNum,
        currency,
        ...(internalFeeNum !== null ? { internalFeeAmount: internalFeeNum } : {}),
        ...(commissionNum !== null ? { commissionAmount: commissionNum } : {}),
        ...(grossAmountNum !== null ? { grossAmount: grossAmountNum } : {}),
        ...(creditAction ? { action: creditAction } : {}),
        ...(creditNote?.trim() ? { note: creditNote.trim() } : {})
      };
      const res = await api.accounts.creditWallet(resolvedAccountId, payload);
      setCreditResult(res || null);
      const actionLabel = creditAction === 'BONUS' ? 'Bonus' : 'Manual adjustment';
      pushToast({
        tone: 'success',
        message: `Wallet credited (${actionLabel}): ${res?.amount ?? amountNum}${res?.reference ? ` (ref ${res.reference})` : ''}`
      });
      setShowCredit(false);
      setCreditAmount('');
      setCreditCurrency('');
      setCreditInternalFeeAmount('');
      setCreditCommissionAmount('');
      setCreditGrossAmount('');
      setCreditNote('');
      setCreditAction('MANUAL_ADJUSTMENT');
      await loadAccount();
    } catch (err) {
      const message = err.message || 'Failed to credit account';
      setCreditError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setCreditLoading(false);
    }
  };

  const submitDebit = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setDebitError('No account loaded');
      return;
    }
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
    const parseOptionalNumber = (raw) => {
      if (raw === '' || raw === null || raw === undefined) return null;
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) return NaN;
      return parsed;
    };
    const internalFeeNum = parseOptionalNumber(debitInternalFeeAmount);
    if (Number.isNaN(internalFeeNum) || (internalFeeNum !== null && internalFeeNum < 0)) {
      setDebitError('Internal fee amount must be 0 or more');
      return;
    }
    const commissionNum = parseOptionalNumber(debitCommissionAmount);
    if (Number.isNaN(commissionNum) || (commissionNum !== null && commissionNum < 0)) {
      setDebitError('Commission amount must be 0 or more');
      return;
    }
    const grossAmountNum = parseOptionalNumber(debitGrossAmount);
    if (Number.isNaN(grossAmountNum) || (grossAmountNum !== null && grossAmountNum <= 0)) {
      setDebitError('Gross amount must be greater than 0');
      return;
    }
    const confirmed = window.confirm("This will debit the user's wallet. This action is irreversible.");
    if (!confirmed) return;

    setDebitLoading(true);
    setDebitError(null);
    try {
      const payload = {
        amount: amountNum,
        currency,
        ...(internalFeeNum !== null ? { internalFeeAmount: internalFeeNum } : {}),
        ...(commissionNum !== null ? { commissionAmount: commissionNum } : {}),
        ...(grossAmountNum !== null ? { grossAmount: grossAmountNum } : {}),
        ...(debitAction ? { action: debitAction } : {}),
        ...(debitNote?.trim() ? { note: debitNote.trim() } : {})
      };
      const res = await api.accounts.debitWallet(resolvedAccountId, payload);
      const actionLabel = debitAction === 'WITHDRAW_FROM_WALLET' ? 'Withdraw from wallet' : 'Manual adjustment';
      setDebitResult(res || null);
      pushToast({
        tone: 'success',
        message: `Wallet debited (${actionLabel}): ${res?.amount ?? amountNum}${res?.reference ? ` (ref ${res.reference})` : ''}`
      });
      await loadAccount();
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

  const submitCryptoCredit = async () => {
    if (!cryptoCreditWallet?.id) {
      setCryptoCreditError('No crypto wallet selected');
      return;
    }
    const rawAmount = String(cryptoCreditAmount).trim();
    const amountNum = Number(rawAmount);
    if (!rawAmount || !Number.isFinite(amountNum) || amountNum <= 0) {
      setCryptoCreditError('Amount must be greater than 0');
      return;
    }
    setCryptoCreditLoading(true);
    setCryptoCreditError(null);
    try {
      const payload = {
        amount: rawAmount,
        ...(cryptoCreditAction ? { action: cryptoCreditAction } : {}),
        ...(cryptoCreditNote?.trim() ? { note: cryptoCreditNote.trim() } : {})
      };
      const res = await api.cryptoWallets.credit(cryptoCreditWallet.id, payload);
      const amountLabel = res?.cryptoAmount ?? rawAmount;
      const currencyLabel = res?.cryptoCurrency || cryptoCreditWallet?.currency || '';
      const statusLabel = res?.status ? ` • ${res.status}` : '';
      const refLabel = res?.reference ? ` (ref ${res.reference})` : '';
      pushToast({
        tone: 'success',
        message: `Crypto wallet credited: ${amountLabel} ${currencyLabel}${refLabel}${statusLabel}`
      });
      setShowCryptoCredit(false);
      setCryptoCreditWallet(null);
      setCryptoCreditAmount('');
      setCryptoCreditNote('');
      setCryptoCreditAction('MANUAL_ADJUSTMENT');
      await loadAccount();
    } catch (err) {
      const message = err.message || 'Failed to credit crypto wallet';
      setCryptoCreditError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setCryptoCreditLoading(false);
    }
  };

  const submitNotification = async () => {
    if (notificationLock.current) return;
    const scope = accountId;
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setNotificationError('No account loaded');
      return;
    }
    const subject = notificationSubject.trim();
    const messageText = notificationMessage.trim();
    if (!subject || !messageText) {
      setNotificationError('Subject and message are required');
      return;
    }
    const selectedChannels = Array.from(new Set(notificationChannels));
    if (selectedChannels.length === 0) {
      setNotificationError('Select at least one channel');
      return;
    }
    notificationLock.current = true;
    setNotificationLoading(true);
    setNotificationError(null);
    setNotificationResult(null);
    try {
      const announcementPayload = notificationAnnouncementPayload(notificationAnnouncement, subject, messageText);
      const res = await api.notifications.pushTest({
        accountId: resolvedAccountId,
        subject,
        message: messageText,
        channels: selectedChannels,
        ...(announcementPayload ? { announcement: announcementPayload } : {})
      });
      if (notificationScope.current !== scope) return;
      const channelResults = Array.isArray(res?.channels) ? res.channels : [];
      const skippedWhatsApp = channelResults.find((entry) => entry?.channel === 'WHATSAPP' && entry?.attempted === false);
      if (res?.attempted) {
        pushToast({
          tone: skippedWhatsApp ? 'warning' : 'success',
          message: skippedWhatsApp
            ? `Notification sent on supported channels. WhatsApp skipped: ${skippedWhatsApp.reason || 'Generic WhatsApp messages are not supported.'}`
            : 'Notification sent'
        });
        setNotificationResult(res);
      } else {
        const reason = res?.reason || 'Notification not attempted';
        setNotificationError(reason);
        pushToast({ tone: 'error', message: reason });
        setNotificationResult(res);
      }
    } catch (err) {
      if (notificationScope.current !== scope) return;
      const message = err.message || 'Failed to send notification';
      setNotificationError(message);
      pushToast({ tone: 'error', message });
    } finally {
      notificationLock.current = false;
      setNotificationLoading(false);
    }
  };

  const loadLoanEligibility = async (id) => {
    if (id === null || id === undefined) return;
    setLoanEligibilityLoading(true);
    setLoanEligibilityError(null);
    try {
      const res = await api.accounts.getLoanEligibility(id);
      setLoanEligibility(res || null);
    } catch (err) {
      setLoanEligibility(null);
      setLoanEligibilityError(err.message || 'Failed to load loan eligibility');
    } finally {
      setLoanEligibilityLoading(false);
    }
  };

  const openLegacyEligibilityAdjust = () => {
    setLegacyEligibilityAdjustError(null);
    setLegacyEligibilityAmount(
      loanEligibility?.legacyMigratedEligibility !== null && loanEligibility?.legacyMigratedEligibility !== undefined
        ? String(loanEligibility.legacyMigratedEligibility)
        : ''
    );
    setLegacyEligibilityNote('');
    setShowLegacyEligibilityAdjust(true);
  };

  const saveLegacyEligibilityAdjust = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) return;
    const trimmedAmount = String(legacyEligibilityAmount || '').trim();
    const trimmedNote = String(legacyEligibilityNote || '').trim();
    const parsedAmount = Number(trimmedAmount);

    if (!trimmedAmount || !Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setLegacyEligibilityAdjustError('Legacy amount must be 0 or greater.');
      return;
    }
    if (!trimmedNote) {
      setLegacyEligibilityAdjustError('A note is required for legacy eligibility adjustments.');
      return;
    }

    setLegacyEligibilitySaving(true);
    setLegacyEligibilityAdjustError(null);
    try {
      await api.accounts.updateLegacyLoanEligibilityAmount(resolvedAccountId, {
        amount: parsedAmount,
        note: trimmedNote
      });
      pushToast({ tone: 'success', message: 'Legacy eligibility amount updated' });
      setShowLegacyEligibilityAdjust(false);
      await loadLoanEligibility(resolvedAccountId);
    } catch (err) {
      const message = err.message || 'Failed to update legacy eligibility amount';
      setLegacyEligibilityAdjustError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setLegacyEligibilitySaving(false);
    }
  };

  useEffect(() => {
    const fetchOptions = async () => {
      try {
        const [pmpRes, billProductsRes, countryRes, cardProductProvidersRes, loanProductsRes, cryptoProductsRes, cryptoNetworksRes] = await Promise.all([
          api.paymentMethodPaymentProviders.options(new URLSearchParams({ page: '0', size: '200' })),
          api.billProducts.options(new URLSearchParams({ page: '0', size: '500' })),
          api.countries.options(),
          api.cardProductCardProviders.list(new URLSearchParams({ page: '0', size: '200' })),
          api.loanProducts.list(new URLSearchParams({ page: '0', size: '200' })),
          api.cryptoProducts.options(),
          api.cryptoProductCryptoNetworks.options()
        ]);
        const toList = (res) => (Array.isArray(res) ? res : res?.content || []);
        setPmps(toList(pmpRes));
        setBillProducts(toList(billProductsRes));
        setCountries(toList(countryRes));
        setCardProductCardProviders(toList(cardProductProvidersRes));
        setLoanProducts(toList(loanProductsRes));
        setCryptoProducts(toList(cryptoProductsRes));
        setCryptoNetworks(toList(cryptoNetworksRes));
        await loadWalletPolicyReference();
      } catch {
        // ignore
      }
    };
    fetchOptions();
  }, []);

  const openPricingForm = (seed) => {
    setPricingError(null);
    setShowPricingRemove(false);
    setShowPricingForm(true);
    const source = seed || customPricing || {};
    setPricingBaseLoanPercent(source?.baseLoanEligibilityPercent !== undefined && source?.baseLoanEligibilityPercent !== null ? String(source.baseLoanEligibilityPercent) : '');
    setPricingExtraLoan(source?.extraLoanEligibilityAmount !== undefined && source?.extraLoanEligibilityAmount !== null ? String(source.extraLoanEligibilityAmount) : '0');
    setPricingMaxCollection(source?.maxCollectionAmount !== undefined && source?.maxCollectionAmount !== null ? String(source.maxCollectionAmount) : '');
    setPricingMaxPayout(source?.maxPayoutAmount !== undefined && source?.maxPayoutAmount !== null ? String(source.maxPayoutAmount) : '');
    setPricingSendCryptoMinimum(source?.sendCryptoMinimumUsd !== undefined && source?.sendCryptoMinimumUsd !== null ? String(source.sendCryptoMinimumUsd) : '');
    setPricingShowDepositPromptOverride(
      source?.showDepositPrompt === null || source?.showDepositPrompt === undefined ? 'GLOBAL' : source.showDepositPrompt ? 'ENABLED' : 'DISABLED'
    );
    setPricingDepositPromptThresholdOverride(
      source?.depositPromptThresholdAmount !== undefined && source?.depositPromptThresholdAmount !== null ? String(source.depositPromptThresholdAmount) : ''
    );
    setPricingBridgecardRegistrationMode(source?.bridgecardCardholderRegistrationMode || '');
    setPricingPaymentRequestSettlementMode(source?.paymentRequestWalletSettlementCurrencyMode || '');
    setPricingNote(source?.note ? String(source.note) : '');
  };

  const buildCustomPricingPayload = ({
    source = customPricing || {},
    baseLoanEligibilityPercent,
    extraLoanEligibilityAmount,
    maxCollectionAmount,
    maxPayoutAmount,
    note,
    cryptoProviderCollectionMinimumUsd,
    sendCryptoMinimumUsd,
    transactionsEligibleForLoanEligibility,
    showDepositPrompt,
    depositPromptThresholdAmount,
    collectionSourceRiskBypass,
    bridgecardCardholderRegistrationMode,
    paymentRequestWalletSettlementCurrencyMode
  } = {}) => ({
    baseLoanEligibilityPercent:
      baseLoanEligibilityPercent !== undefined ? baseLoanEligibilityPercent : (source?.baseLoanEligibilityPercent ?? null),
    extraLoanEligibilityAmount:
      extraLoanEligibilityAmount !== undefined ? extraLoanEligibilityAmount : (source?.extraLoanEligibilityAmount ?? 0),
    maxCollectionAmount:
      maxCollectionAmount !== undefined ? maxCollectionAmount : (source?.maxCollectionAmount ?? null),
    maxPayoutAmount:
      maxPayoutAmount !== undefined ? maxPayoutAmount : (source?.maxPayoutAmount ?? null),
    cryptoProviderCollectionMinimumUsd:
      cryptoProviderCollectionMinimumUsd !== undefined ? cryptoProviderCollectionMinimumUsd : (source?.cryptoProviderCollectionMinimumUsd ?? null),
    sendCryptoMinimumUsd:
      sendCryptoMinimumUsd !== undefined ? sendCryptoMinimumUsd : (source?.sendCryptoMinimumUsd ?? null),
    transactionsEligibleForLoanEligibility:
      transactionsEligibleForLoanEligibility !== undefined ? transactionsEligibleForLoanEligibility : (source?.transactionsEligibleForLoanEligibility ?? null),
    showDepositPrompt:
      showDepositPrompt !== undefined ? showDepositPrompt : (source?.showDepositPrompt ?? null),
    depositPromptThresholdAmount:
      depositPromptThresholdAmount !== undefined ? depositPromptThresholdAmount : (source?.depositPromptThresholdAmount ?? null),
    collectionSourceRiskBypass:
      collectionSourceRiskBypass !== undefined ? collectionSourceRiskBypass : (source?.collectionSourceRiskBypass ?? null),
    bridgecardCardholderRegistrationMode:
      bridgecardCardholderRegistrationMode !== undefined
        ? bridgecardCardholderRegistrationMode
        : (source?.bridgecardCardholderRegistrationMode ?? null),
    paymentRequestWalletSettlementCurrencyMode:
      paymentRequestWalletSettlementCurrencyMode !== undefined
        ? paymentRequestWalletSettlementCurrencyMode
        : (source?.paymentRequestWalletSettlementCurrencyMode ?? null),
    note:
      note !== undefined ? note : (source?.note ?? null)
  });

  const submitPricing = async () => {
    setPricingError(null);
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setPricingError('No account loaded');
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

    const baseLoanPercent = parseOptional(pricingBaseLoanPercent);
    if (Number.isNaN(baseLoanPercent)) {
      setPricingError('Base loan eligibility percent must be a number (or empty)');
      return;
    }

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

    let showDepositPrompt = null;
    if (pricingShowDepositPromptOverride === 'ENABLED') showDepositPrompt = true;
    if (pricingShowDepositPromptOverride === 'DISABLED') showDepositPrompt = false;

    const depositPromptThresholdRaw = String(pricingDepositPromptThresholdOverride ?? '').trim();
    let depositPromptThresholdAmount = null;
    if (depositPromptThresholdRaw) {
      const parsed = Number(depositPromptThresholdRaw);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setPricingError('Deposit prompt threshold override must be 0 or greater, or empty to inherit the global threshold');
        return;
      }
      depositPromptThresholdAmount = parsed;
    }

    setPricingSaving(true);
    try {
      const payload = buildCustomPricingPayload({
        baseLoanEligibilityPercent: baseLoanPercent,
        extraLoanEligibilityAmount: extraLoan,
        maxCollectionAmount: maxCollection,
        maxPayoutAmount: maxPayout,
        sendCryptoMinimumUsd: sendCryptoMinimum,
        showDepositPrompt,
        depositPromptThresholdAmount,
        bridgecardCardholderRegistrationMode: pricingBridgecardRegistrationMode || null,
        paymentRequestWalletSettlementCurrencyMode: pricingPaymentRequestSettlementMode || null,
        note: pricingNote?.trim() ? pricingNote.trim() : null
      });
      await api.accounts.updateCustomPricing(resolvedAccountId, payload);
      pushToast({ tone: 'success', message: 'Custom KYC caps saved' });
      setShowPricingForm(false);
      await loadCustomPricing(resolvedAccountId);
      await loadEffectiveCaps(resolvedAccountId);
      await loadWalletPolicyReference();
      await loadAccount();
    } catch (err) {
      const message = err.message || 'Failed to save custom KYC caps';
      setPricingError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setPricingSaving(false);
    }
  };

  const removePricing = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) return;
    setPricingRemoving(true);
    setPricingError(null);
    try {
      await api.accounts.removeCustomPricing(resolvedAccountId);
      pushToast({ tone: 'success', message: 'Custom KYC caps removed' });
      setShowPricingRemove(false);
      setCustomPricing(null);
      setCustomPricingMissing(true);
      await loadEffectiveCaps(resolvedAccountId);
      await loadAccount();
    } catch (err) {
      const message = err.message || 'Failed to remove custom KYC caps';
      setPricingError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setPricingRemoving(false);
    }
  };

  const saveCryptoCollectionMinimumOverride = async (nextValue) => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      pushToast({ tone: 'error', message: 'No account loaded' });
      return;
    }
    const rawValue = typeof nextValue === 'string' ? nextValue : cryptoCollectionMinimumOverride;
    const trimmed = String(rawValue ?? '').trim();
    if (trimmed) {
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        const message = 'Minimum amount override must be greater than 0, or blank to use the global minimum.';
        setCryptoCollectionMinimumError(message);
        setCryptoCollectionMinimumInfo(null);
        pushToast({ tone: 'error', message });
        return;
      }
    }

    setCryptoCollectionMinimumSaving(true);
    setCryptoCollectionMinimumError(null);
    setCryptoCollectionMinimumInfo(null);
    try {
      const payload = buildCustomPricingPayload({
        cryptoProviderCollectionMinimumUsd: trimmed ? Number(trimmed) : null
      });
      await api.accounts.updateCustomPricing(resolvedAccountId, payload);
      await loadCustomPricing(resolvedAccountId);
      await loadEffectiveCaps(resolvedAccountId);
      setCryptoCollectionMinimumInfo(trimmed ? `Override set to ${trimmed}.` : 'Override cleared; using the global minimum.');
      pushToast({
        tone: 'success',
        message: trimmed ? 'Crypto collection minimum override saved' : 'Crypto collection minimum override cleared'
      });
    } catch (err) {
      const message = err.message || 'Failed to update crypto collection minimum override';
      setCryptoCollectionMinimumError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setCryptoCollectionMinimumSaving(false);
    }
  };

  const openFeeForm = (fee) => {
    setFeeConfigsError(null);
    setFeeFormId(fee?.id || null);
    setFeeAction(fee?.action || '');
    setFeeService(fee?.service || '');
    setFeePmpId(fee?.paymentMethodPaymentProviderId ?? '');
    setFeeCountryId(fee?.countryId ?? '');
    setFeeFromCryptoProductId(fee?.fromCryptoProductId ?? '');
    setFeeToCryptoProductId(fee?.toCryptoProductId ?? '');
    setFeeProviderPct(fee?.providerFeePercentage ?? '');
    setFeeProviderFlat(fee?.providerFlatFee ?? '');
    setFeeOurPct(fee?.ourFeePercentage ?? '');
    setFeeOurFlat(fee?.ourFlatFee ?? '');
    setFeeMinAmount(fee?.minAmount ?? '');
    setFeeMaxAmount(fee?.maxAmount ?? '');
    setFeeApplicationMode(fee?.feeApplicationMode || '');
    setShowFeeForm(true);
  };

  const resetFeeForm = () => {
    setFeeFormId(null);
    setFeeAction('');
    setFeeService('');
    setFeePmpId('');
    setFeeCountryId('');
    setFeeFromCryptoProductId('');
    setFeeToCryptoProductId('');
    setFeeProviderPct('');
    setFeeProviderFlat('');
    setFeeOurPct('');
    setFeeOurFlat('');
    setFeeMinAmount('');
    setFeeMaxAmount('');
    setFeeApplicationMode('');
  };

  const submitFeeForm = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setFeeConfigsError('No account loaded');
      return;
    }
    if (!feeAction) {
      setFeeConfigsError('Action is required');
      return;
    }
    const normalizedAction = String(feeAction || '').toUpperCase();
    const normalizedService = String(feeService || '').toUpperCase();
    const fromCryptoProductId = feeFromCryptoProductId === '' ? null : Number(feeFromCryptoProductId);
    const toCryptoProductId = feeToCryptoProductId === '' ? null : Number(feeToCryptoProductId);
    if ((fromCryptoProductId === null) !== (toCryptoProductId === null)) {
      setFeeConfigsError('Set both From crypto and To crypto together for account-specific swap pricing.');
      return;
    }
    if (fromCryptoProductId !== null && toCryptoProductId !== null && fromCryptoProductId === toCryptoProductId) {
      setFeeConfigsError('From crypto and To crypto cannot be the same product.');
      return;
    }
    if (normalizedAction === 'SWAP_CRYPTO') {
      if (normalizedService !== 'CRYPTO') {
        setFeeConfigsError('SWAP_CRYPTO account overrides must use service = CRYPTO.');
        return;
      }
    }
    if (feeMinAmount !== '' && feeMaxAmount !== '' && Number(feeMinAmount) > Number(feeMaxAmount)) {
      setFeeConfigsError('Minimum amount cannot be greater than maximum amount.');
      return;
    }
    const payload = {
      action: feeAction,
      service: feeService || null,
      paymentMethodPaymentProviderId: feePmpId === '' ? null : Number(feePmpId),
      countryId: feeCountryId === '' ? null : Number(feeCountryId),
      fromCryptoProductId,
      toCryptoProductId,
      providerFeePercentage: feeProviderPct === '' ? 0 : Number(feeProviderPct),
      providerFlatFee: feeProviderFlat === '' ? 0 : Number(feeProviderFlat),
      ourFeePercentage: feeOurPct === '' ? 0 : Number(feeOurPct),
      ourFlatFee: feeOurFlat === '' ? 0 : Number(feeOurFlat),
      minAmount: feeMinAmount === '' ? null : Number(feeMinAmount),
      maxAmount: feeMaxAmount === '' ? null : Number(feeMaxAmount),
      feeApplicationMode: feeApplicationMode || null
    };
    setFeeSaving(true);
    setFeeConfigsError(null);
    try {
      if (feeFormId) {
        await api.accounts.feeConfigs.update(resolvedAccountId, feeFormId, payload);
        pushToast({ tone: 'success', message: 'Fee override updated' });
      } else {
        await api.accounts.feeConfigs.create(resolvedAccountId, payload);
        pushToast({ tone: 'success', message: 'Fee override added' });
      }
      resetFeeForm();
      setShowFeeForm(false);
      await loadFeeConfigs(resolvedAccountId);
    } catch (err) {
      const message = err.message || 'Failed to save fee override';
      setFeeConfigsError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setFeeSaving(false);
    }
  };

  const getCryptoProductLabel = (id) => {
    if (id === null || id === undefined || id === '') return '—';
    const match = cryptoProducts.find((item) => String(item.id) === String(id));
    return match?.displayName || match?.name || match?.code || `Crypto #${id}`;
  };

  const deleteFee = (fee) => {
    if (resolvedAccountId === null || resolvedAccountId === undefined || !fee?.id) return;
    openConfirm({
      title: 'Delete fee override',
      message: `Delete fee override ${fee.action} (${fee.id})?`,
      onConfirm: async () => {
        setFeeConfigsError(null);
        try {
          await api.accounts.feeConfigs.remove(resolvedAccountId, fee.id);
          pushToast({ tone: 'success', message: 'Fee override deleted' });
          await loadFeeConfigs(resolvedAccountId);
        } catch (err) {
          const message = err.message || 'Failed to delete fee override';
          setFeeConfigsError(message);
          pushToast({ tone: 'error', message });
          throw err;
        }
      }
    });
  };

  const openPaymentMethodActionForm = (rule) => {
    setPaymentMethodActionConfigsError(null);
    setPaymentMethodActionFormId(rule?.id || null);
    setPaymentMethodAction(rule?.action || '');
    setPaymentMethodCountryCode(rule?.countryCode || '');
    setPaymentMethodIncludeTypes(Array.isArray(rule?.includeTypes) ? rule.includeTypes : []);
    setPaymentMethodExcludeTypes(Array.isArray(rule?.excludeTypes) ? rule.excludeTypes : []);
    setPaymentMethodIncludeNames(Array.isArray(rule?.includeNames) ? rule.includeNames : []);
    setPaymentMethodExcludeNames(Array.isArray(rule?.excludeNames) ? rule.excludeNames : []);
    setPaymentMethodAllowLocalMobileMoneyForUsdWallet(
      rule?.allowLocalMobileMoneyForUsdWallet === null || rule?.allowLocalMobileMoneyForUsdWallet === undefined
        ? ''
        : String(Boolean(rule.allowLocalMobileMoneyForUsdWallet))
    );
    setPaymentMethodActive(Boolean(rule?.active ?? true));
    setPaymentMethodRank(rule?.rank ?? 0);
    setShowPaymentMethodActionForm(true);
  };

  const resetPaymentMethodActionForm = () => {
    setPaymentMethodActionFormId(null);
    setPaymentMethodAction('');
    setPaymentMethodCountryCode('');
    setPaymentMethodIncludeTypes([]);
    setPaymentMethodExcludeTypes([]);
    setPaymentMethodIncludeNames([]);
    setPaymentMethodExcludeNames([]);
    setPaymentMethodAllowLocalMobileMoneyForUsdWallet('');
    setPaymentMethodActive(true);
    setPaymentMethodRank(0);
  };

  const openBillProductOverrideForm = (override = null) => {
    setBillProductOverridesError(null);
    const productId = override?.billProductId ?? override?.billProduct?.id ?? '';
    setBillProductOverrideProductId(productId === null || productId === undefined ? '' : String(productId));
    setBillProductOverrideEnabled(Boolean(override?.enabled ?? true));
    setBillProductOverrideNote(override?.note || '');
    setShowBillProductOverrideForm(true);
  };

  const resetBillProductOverrideForm = () => {
    setBillProductOverrideProductId('');
    setBillProductOverrideEnabled(true);
    setBillProductOverrideNote('');
  };

  const submitBillProductOverrideForm = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setBillProductOverridesError('No account loaded');
      return;
    }
    if (!billProductOverrideProductId) {
      setBillProductOverridesError('Bill product is required');
      return;
    }
    const billProductIdNum = Number(billProductOverrideProductId);
    if (!Number.isFinite(billProductIdNum)) {
      setBillProductOverridesError('Bill product ID is invalid');
      return;
    }
    setBillProductOverrideSaving(true);
    setBillProductOverridesError(null);
    try {
      await api.accounts.billProductOverrides.upsert(resolvedAccountId, billProductIdNum, {
        enabled: Boolean(billProductOverrideEnabled),
        note: billProductOverrideNote?.trim() ? billProductOverrideNote.trim() : null
      });
      pushToast({ tone: 'success', message: 'Bill product override saved' });
      resetBillProductOverrideForm();
      setShowBillProductOverrideForm(false);
      await loadBillProductOverrides(resolvedAccountId);
    } catch (err) {
      const message = err.message || 'Failed to save bill product override';
      setBillProductOverridesError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setBillProductOverrideSaving(false);
    }
  };

  const deleteBillProductOverride = (override) => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) return;
    const billProductId = override?.billProductId ?? override?.billProduct?.id;
    if (billProductId === null || billProductId === undefined) return;
    const billProductLabel =
      override?.billProduct?.displayName ||
      override?.billProduct?.name ||
      override?.billProductName ||
      `bill product ${billProductId}`;
    openConfirm({
      title: 'Remove bill product override',
      message: `Remove override for ${billProductLabel}? This will fallback to the global product status.`,
      onConfirm: async () => {
        setBillProductOverridesError(null);
        try {
          await api.accounts.billProductOverrides.remove(resolvedAccountId, billProductId);
          pushToast({ tone: 'success', message: 'Bill product override removed' });
          await loadBillProductOverrides(resolvedAccountId);
        } catch (err) {
          const message = err.message || 'Failed to remove bill product override';
          setBillProductOverridesError(message);
          pushToast({ tone: 'error', message });
          throw err;
        }
      }
    });
  };

  const submitPaymentMethodActionForm = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setPaymentMethodActionConfigsError('No account loaded');
      return;
    }
    if (!canSavePaymentMethodRule) {
      setPaymentMethodActionConfigsError('Resolve include/exclude conflicts before saving');
      return;
    }
    setPaymentMethodActionSaving(true);
    setPaymentMethodActionConfigsError(null);
    const payload = {
      accountId: resolvedAccountId,
      action: paymentMethodAction || null,
      countryCode: paymentMethodCountryCode ? paymentMethodCountryCode.toUpperCase() : null,
      includeTypes: paymentMethodIncludeTypes.length ? paymentMethodIncludeTypes : null,
      excludeTypes: paymentMethodExcludeTypes.length ? paymentMethodExcludeTypes : null,
      includeNames: paymentMethodIncludeNames.length ? paymentMethodIncludeNames : null,
      excludeNames: paymentMethodExcludeNames.length ? paymentMethodExcludeNames : null,
      allowLocalMobileMoneyForUsdWallet: nullableBoolean(paymentMethodAllowLocalMobileMoneyForUsdWallet),
      active: Boolean(paymentMethodActive),
      rank: paymentMethodRank === '' ? 0 : Number(paymentMethodRank)
    };
    try {
      if (paymentMethodActionFormId) {
        await api.paymentMethodActionConfigs.update(paymentMethodActionFormId, payload);
        pushToast({ tone: 'success', message: 'Payment method rule updated' });
      } else {
        await api.paymentMethodActionConfigs.create(payload);
        pushToast({ tone: 'success', message: 'Payment method rule added' });
      }
      resetPaymentMethodActionForm();
      setShowPaymentMethodActionForm(false);
      await loadPaymentMethodActionConfigs(resolvedAccountId);
    } catch (err) {
      const message = err.message || 'Failed to save payment method rule';
      setPaymentMethodActionConfigsError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setPaymentMethodActionSaving(false);
    }
  };

  const deletePaymentMethodActionRule = (rule) => {
    if (resolvedAccountId === null || resolvedAccountId === undefined || !rule?.id) return;
    openConfirm({
      title: 'Delete payment method rule',
      message: `Delete payment method rule ${rule.id}?`,
      onConfirm: async () => {
        setPaymentMethodActionConfigsError(null);
        try {
          await api.paymentMethodActionConfigs.remove(rule.id);
          pushToast({ tone: 'success', message: 'Payment method rule deleted' });
          await loadPaymentMethodActionConfigs(resolvedAccountId);
        } catch (err) {
          const message = err.message || 'Failed to delete payment method rule';
          setPaymentMethodActionConfigsError(message);
          pushToast({ tone: 'error', message });
          throw err;
        }
      }
    });
  };

  const getPmpLabel = (paymentMethodPaymentProviderId) => {
    if (!paymentMethodPaymentProviderId && paymentMethodPaymentProviderId !== 0) return '—';
    const match = pmps.find((p) => String(p.id) === String(paymentMethodPaymentProviderId));
    if (!match) return `PMPP #${paymentMethodPaymentProviderId}`;
    const method = paymentMethodRouteAdminLabel(match);
    const provider = match.paymentProviderName || 'Provider';
    return `${method} -> ${provider}`;
  };

  const getBillProductLabel = (billProductId) => {
    if (!billProductId && billProductId !== 0) return '—';
    const match = billProducts.find((p) => String(p.id) === String(billProductId));
    if (!match) return `Bill product #${billProductId}`;
    const displayName = match.displayName || match.name || match.title || match.code || `Bill product #${billProductId}`;
    const code = match.code ? ` (${match.code})` : '';
    return `${displayName}${code}`;
  };

  const openProviderRoutingForm = (row = null) => {
    setProviderRoutingError(null);
    if (!row) {
      setProviderRoutingForm(createEmptyProviderRoutingForm());
    } else {
      setProviderRoutingForm({
        id: row.id || null,
        paymentMethodPaymentProviderId: row.paymentMethodPaymentProviderId ?? '',
        action: row.action || '',
        context: row.context || '',
        rank: row.rank ?? 1,
        active: Boolean(row.active ?? true)
      });
    }
    setShowProviderRoutingForm(true);
  };

  const resetProviderRoutingForm = () => {
    setProviderRoutingForm(createEmptyProviderRoutingForm());
  };

  const submitProviderRoutingForm = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setProviderRoutingError('No account loaded');
      return;
    }
    if (!providerRoutingForm.paymentMethodPaymentProviderId && providerRoutingForm.paymentMethodPaymentProviderId !== 0) {
      setProviderRoutingError('Payment method/provider is required');
      return;
    }
    const rankNum = Number(providerRoutingForm.rank);
    if (!Number.isFinite(rankNum)) {
      setProviderRoutingError('Rank must be a number');
      return;
    }

    setProviderRoutingSaving(true);
    setProviderRoutingError(null);
    const payload = {
      paymentMethodPaymentProviderId: Number(providerRoutingForm.paymentMethodPaymentProviderId),
      action: providerRoutingFormAction || null,
      context: providerRoutingFormContext || null,
      rank: rankNum,
      active: Boolean(providerRoutingForm.active)
    };
    try {
      if (providerRoutingForm.id) {
        await api.accounts.providerRouting.update(resolvedAccountId, providerRoutingForm.id, payload);
        pushToast({ tone: 'success', message: 'Provider routing override updated' });
      } else {
        await api.accounts.providerRouting.create(resolvedAccountId, payload);
        pushToast({ tone: 'success', message: 'Provider routing override created' });
      }
      resetProviderRoutingForm();
      setShowProviderRoutingForm(false);
      await loadProviderRouting(resolvedAccountId);
    } catch (err) {
      const message = err.message || 'Failed to save provider routing override';
      setProviderRoutingError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setProviderRoutingSaving(false);
    }
  };

  const disableProviderRouting = (row) => {
    if (resolvedAccountId === null || resolvedAccountId === undefined || !row?.id) return;
    openConfirm({
      title: 'Disable provider routing override',
      message: `Disable provider routing override ${row.id}?`,
      onConfirm: async () => {
        setProviderRoutingError(null);
        const payload = {
          paymentMethodPaymentProviderId: Number(row.paymentMethodPaymentProviderId),
          action: normalizeEnumValue(row.action) || null,
          context: normalizeEnumValue(row.context) || null,
          rank: Number(row.rank ?? 1),
          active: false
        };
        try {
          await api.accounts.providerRouting.update(resolvedAccountId, row.id, payload);
          pushToast({ tone: 'success', message: 'Provider routing override disabled' });
          await loadProviderRouting(resolvedAccountId);
        } catch (err) {
          const message = err.message || 'Failed to disable provider routing override';
          setProviderRoutingError(message);
          pushToast({ tone: 'error', message });
          throw err;
        }
      }
    });
  };

  const deleteProviderRouting = (row) => {
    if (resolvedAccountId === null || resolvedAccountId === undefined || !row?.id) return;
    openConfirm({
      title: 'Delete provider routing override',
      message: `Delete provider routing override ${row.id}?`,
      onConfirm: async () => {
        setProviderRoutingError(null);
        try {
          await api.accounts.providerRouting.remove(resolvedAccountId, row.id);
          pushToast({ tone: 'success', message: 'Provider routing override deleted' });
          await loadProviderRouting(resolvedAccountId);
        } catch (err) {
          const message = err.message || 'Failed to delete provider routing override';
          setProviderRoutingError(message);
          pushToast({ tone: 'error', message });
          throw err;
        }
      }
    });
  };

  const openCardPriceForm = (override) => {
    setCardPricesError(null);
    setCardPriceFormId(override?.id || null);
    setCardPriceCpcpId(override?.cardProductCardProviderId ?? '');
    setCardPriceAmount(override?.price ?? '');
    setShowCardPriceForm(true);
  };

  const openLoanRateForm = (override) => {
    setLoanRatesError(null);
    setLoanRateFormId(override?.id || null);
    setLoanRateProductId(override?.loanProductId ?? '');
    setLoanRateInterest(override?.interestPercentage ?? '');
    setShowLoanRateForm(true);
  };

  const resetLoanRateForm = () => {
    setLoanRateFormId(null);
    setLoanRateProductId('');
    setLoanRateInterest('');
  };

  const submitLoanRateForm = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setLoanRatesError('No account loaded');
      return;
    }
    if (!loanRateProductId) {
      setLoanRatesError('Loan product is required');
      return;
    }
    const rateNum = Number(loanRateInterest);
    if (!Number.isFinite(rateNum) || rateNum < 0) {
      setLoanRatesError('Interest must be 0 or greater');
      return;
    }
    setLoanRateSaving(true);
    setLoanRatesError(null);
    const payload = { loanProductId: Number(loanRateProductId), interestPercentage: rateNum };
    try {
      if (loanRateFormId) {
        await api.accounts.loanRates.update(resolvedAccountId, loanRateFormId, payload);
        pushToast({ tone: 'success', message: 'Loan rate override updated' });
      } else {
        await api.accounts.loanRates.create(resolvedAccountId, payload);
        pushToast({ tone: 'success', message: 'Loan rate override added' });
      }
      resetLoanRateForm();
      setShowLoanRateForm(false);
      await loadLoanRates(resolvedAccountId);
    } catch (err) {
      const message = err.message || 'Failed to save loan rate override';
      setLoanRatesError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setLoanRateSaving(false);
    }
  };

  const deleteLoanRate = (override) => {
    if (resolvedAccountId === null || resolvedAccountId === undefined || !override?.id) return;
    openConfirm({
      title: 'Delete loan rate override',
      message: `Delete loan rate override ${override.id}?`,
      onConfirm: async () => {
        setLoanRatesError(null);
        try {
          await api.accounts.loanRates.remove(resolvedAccountId, override.id);
          pushToast({ tone: 'success', message: 'Loan rate override deleted' });
          await loadLoanRates(resolvedAccountId);
        } catch (err) {
          const message = err.message || 'Failed to delete loan rate override';
          setLoanRatesError(message);
          pushToast({ tone: 'error', message });
          throw err;
        }
      }
    });
  };

  const openCryptoRateForm = (override) => {
    setCryptoRatesError(null);
    setCryptoRateFormId(override?.id || null);
    setCryptoRateProductId(override?.cryptoProductId ?? '');
    setCryptoRateAsk(
      override?.ask === null || override?.ask === undefined ? '' : String(Number(override.ask) * 100)
    );
    setCryptoRateBid(
      override?.bid === null || override?.bid === undefined ? '' : String(Number(override.bid) * 100)
    );
    setShowCryptoRateForm(true);
  };

  const resetCryptoRateForm = () => {
    setCryptoRateFormId(null);
    setCryptoRateProductId('');
    setCryptoRateAsk('');
    setCryptoRateBid('');
  };

  const submitCryptoRateForm = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setCryptoRatesError('No account loaded');
      return;
    }
    if (!cryptoRateProductId) {
      setCryptoRatesError('Crypto product is required');
      return;
    }
    const askNum = cryptoRateAsk === '' ? null : Number(cryptoRateAsk);
    const bidNum = cryptoRateBid === '' ? null : Number(cryptoRateBid);
    if (askNum !== null && (!Number.isFinite(askNum) || askNum < 0)) {
      setCryptoRatesError('Ask must be 0 or more (as a percent)');
      return;
    }
    if (bidNum !== null && (!Number.isFinite(bidNum) || bidNum < 0)) {
      setCryptoRatesError('Bid must be 0 or more (as a percent)');
      return;
    }
    setCryptoRateSaving(true);
    setCryptoRatesError(null);
    const payload = { cryptoProductId: Number(cryptoRateProductId), ask: askNum, bid: bidNum };
    try {
      await api.accounts.cryptoRates.upsert(resolvedAccountId, payload);
      pushToast({ tone: 'success', message: cryptoRateFormId ? 'Crypto rate override updated' : 'Crypto rate override added' });
      resetCryptoRateForm();
      setShowCryptoRateForm(false);
      await loadCryptoRates(resolvedAccountId);
    } catch (err) {
      const message = err.message || 'Failed to save crypto rate override';
      setCryptoRatesError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setCryptoRateSaving(false);
    }
  };

  const openCryptoLimitForm = (override) => {
    setCryptoLimitsError(null);
    setCryptoLimitFormId(override?.id || null);
    setCryptoLimitNetworkId(override?.cryptoProductCryptoNetworkId ?? '');
    setCryptoLimitBuy(override?.dailyBuyLimitUsd ?? '');
    setCryptoLimitSell(override?.dailySellLimitUsd ?? '');
    setCryptoLimitSend(override?.dailySendLimitUsd ?? '');
    setCryptoLimitReceive(override?.dailyReceiveLimitUsd ?? '');
    setCryptoLimitSwap(override?.dailySwapLimitUsd ?? '');
    setShowCryptoLimitForm(true);
  };

  const resetCryptoLimitForm = () => {
    setCryptoLimitFormId(null);
    setCryptoLimitNetworkId('');
    setCryptoLimitBuy('');
    setCryptoLimitSell('');
    setCryptoLimitSend('');
    setCryptoLimitReceive('');
    setCryptoLimitSwap('');
  };

  const submitCryptoLimitForm = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setCryptoLimitsError('No account loaded');
      return;
    }
    if (!cryptoLimitNetworkId) {
      setCryptoLimitsError('Network is required');
      return;
    }
    const parseAmount = (raw) => {
      if (raw === '' || raw === null || raw === undefined) return null;
      const num = Number(raw);
      return Number.isFinite(num) ? num : NaN;
    };
    const buy = parseAmount(cryptoLimitBuy);
    const sell = parseAmount(cryptoLimitSell);
    const send = parseAmount(cryptoLimitSend);
    const receive = parseAmount(cryptoLimitReceive);
    const swap = parseAmount(cryptoLimitSwap);
    const invalid = [buy, sell, send, receive, swap].find((v) => Number.isNaN(v));
    if (invalid !== undefined) {
      setCryptoLimitsError('Limits must be numbers or blank');
      return;
    }
    setCryptoLimitSaving(true);
    setCryptoLimitsError(null);
    const payload = {
      cryptoProductCryptoNetworkId: Number(cryptoLimitNetworkId),
      dailyBuyLimitUsd: buy,
      dailySellLimitUsd: sell,
      dailySendLimitUsd: send,
      dailyReceiveLimitUsd: receive,
      dailySwapLimitUsd: swap
    };
    try {
      await api.accounts.cryptoLimits.upsert(resolvedAccountId, payload);
      pushToast({ tone: 'success', message: cryptoLimitFormId ? 'Crypto limit updated' : 'Crypto limit added' });
      resetCryptoLimitForm();
      setShowCryptoLimitForm(false);
      await loadCryptoLimits(resolvedAccountId);
    } catch (err) {
      const message = err.message || 'Failed to save crypto limit';
      setCryptoLimitsError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setCryptoLimitSaving(false);
    }
  };

  const deleteCryptoLimit = (override) => {
    if (resolvedAccountId === null || resolvedAccountId === undefined || !override?.id) return;
    openConfirm({
      title: 'Delete crypto limit override',
      message: `Delete crypto limit override ${override.id}?`,
      onConfirm: async () => {
        setCryptoLimitsError(null);
        try {
          await api.accounts.cryptoLimits.remove(resolvedAccountId, override.id);
          pushToast({ tone: 'success', message: 'Crypto limit override deleted' });
          await loadCryptoLimits(resolvedAccountId);
        } catch (err) {
          const message = err.message || 'Failed to delete crypto limit override';
          setCryptoLimitsError(message);
          pushToast({ tone: 'error', message });
          throw err;
        }
      }
    });
  };

  const deleteCryptoRate = (override) => {
    if (resolvedAccountId === null || resolvedAccountId === undefined || !override?.id) return;
    openConfirm({
      title: 'Delete crypto rate override',
      message: `Delete crypto rate override ${override.id}?`,
      onConfirm: async () => {
        setCryptoRatesError(null);
        try {
          await api.accounts.cryptoRates.remove(resolvedAccountId, override.id);
          pushToast({ tone: 'success', message: 'Crypto rate override deleted' });
          await loadCryptoRates(resolvedAccountId);
        } catch (err) {
          const message = err.message || 'Failed to delete crypto rate override';
          setCryptoRatesError(message);
          pushToast({ tone: 'error', message });
          throw err;
        }
      }
    });
  };

  const resetCardPriceForm = () => {
    setCardPriceFormId(null);
    setCardPriceCpcpId('');
    setCardPriceAmount('');
  };

  const resetCardProviderStatusForm = () => {
    setCardProviderStatusFormId(null);
    setCardProviderStatusTargetType('ACCOUNT');
    setCardProviderStatusEmail(accountEmailValue(account));
    setCardProviderStatusCpcpId('');
    setCardProviderStatusActive(true);
  };

  const openCardProviderStatusForm = (override = null) => {
    setCardProviderStatusError(null);
    setCardProviderStatusFormId(override?.id || null);
    setCardProviderStatusTargetType(override?.email ? 'EMAIL' : 'ACCOUNT');
    setCardProviderStatusEmail(override?.email || accountEmailValue(account));
    setCardProviderStatusCpcpId(override?.cardProductCardProviderId ?? '');
    setCardProviderStatusActive(Boolean(override?.active ?? true));
    setShowCardProviderStatusForm(true);
  };

  const submitCardProviderStatusForm = async () => {
    if (!cardProviderStatusCpcpId) {
      setCardProviderStatusError('Product/provider is required');
      return;
    }
    const mappingId = Number(cardProviderStatusCpcpId);
    if (!Number.isInteger(mappingId) || mappingId <= 0) {
      setCardProviderStatusError('Product/provider ID is invalid');
      return;
    }

    const targetIsEmail = cardProviderStatusTargetType === 'EMAIL';
    const email = cardProviderStatusEmail.trim();
    if (targetIsEmail && !email) {
      setCardProviderStatusError('Email is required for an email override');
      return;
    }
    if (!targetIsEmail && (resolvedAccountId === null || resolvedAccountId === undefined)) {
      setCardProviderStatusError('No account loaded');
      return;
    }

    const payload = {
      cardProductCardProviderId: mappingId,
      active: Boolean(cardProviderStatusActive),
      ...(targetIsEmail ? { email } : { accountId: Number(resolvedAccountId) })
    };

    setCardProviderStatusSaving(true);
    setCardProviderStatusError(null);
    try {
      if (cardProviderStatusFormId) {
        await api.cardProviderStatusOverrides.update(cardProviderStatusFormId, payload);
        pushToast({ tone: 'success', message: 'Card provider status override updated' });
      } else {
        await api.cardProviderStatusOverrides.create(payload);
        pushToast({ tone: 'success', message: 'Card provider status override added' });
      }
      resetCardProviderStatusForm();
      setShowCardProviderStatusForm(false);
      await loadCardProviderStatusOverrides(resolvedAccountId, account);
    } catch (err) {
      const message = err.message || 'Failed to save card provider status override';
      setCardProviderStatusError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setCardProviderStatusSaving(false);
    }
  };

  const deleteCardProviderStatusOverride = (override) => {
    if (!override?.id) return;
    const target = override.email ? `email ${override.email}` : `account #${override.accountId || resolvedAccountId}`;
    openConfirm({
      title: 'Delete card provider status override',
      message: `Delete status override for ${target}?`,
      onConfirm: async () => {
        setCardProviderStatusError(null);
        try {
          await api.cardProviderStatusOverrides.remove(override.id);
          pushToast({ tone: 'success', message: 'Card provider status override deleted' });
          await loadCardProviderStatusOverrides(resolvedAccountId, account);
        } catch (err) {
          const message = err.message || 'Failed to delete card provider status override';
          setCardProviderStatusError(message);
          pushToast({ tone: 'error', message });
          throw err;
        }
      }
    });
  };

  const submitCardPriceForm = async () => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) {
      setCardPricesError('No account loaded');
      return;
    }
    if (!cardPriceCpcpId) {
      setCardPricesError('Provider/product is required');
      return;
    }
    const priceNum = Number(cardPriceAmount);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setCardPricesError('Price must be 0 or greater');
      return;
    }
    setCardPriceSaving(true);
    setCardPricesError(null);
    const payload = { cardProductCardProviderId: Number(cardPriceCpcpId), price: priceNum };
    try {
      if (cardPriceFormId) {
        await api.accounts.cardPrices.update(resolvedAccountId, cardPriceFormId, payload);
        pushToast({ tone: 'success', message: 'Card price override updated' });
      } else {
        await api.accounts.cardPrices.create(resolvedAccountId, payload);
        pushToast({ tone: 'success', message: 'Card price override added' });
      }
      resetCardPriceForm();
      setShowCardPriceForm(false);
      await loadCardPrices(resolvedAccountId);
    } catch (err) {
      const message = err.message || 'Failed to save card price override';
      setCardPricesError(message);
      pushToast({ tone: 'error', message });
    } finally {
      setCardPriceSaving(false);
    }
  };

  const deleteCardPrice = (override) => {
    if (resolvedAccountId === null || resolvedAccountId === undefined || !override?.id) return;
    openConfirm({
      title: 'Delete card price override',
      message: `Delete card price override ${override.id}?`,
      onConfirm: async () => {
        setCardPricesError(null);
        try {
          await api.accounts.cardPrices.remove(resolvedAccountId, override.id);
          pushToast({ tone: 'success', message: 'Card price override deleted' });
          await loadCardPrices(resolvedAccountId);
        } catch (err) {
          const message = err.message || 'Failed to delete card price override';
          setCardPricesError(message);
          pushToast({ tone: 'error', message });
          throw err;
        }
      }
    });
  };

  const accountView = useMemo(() => account || {}, [account]);
  const authView = useMemo(() => resolveTransactionAuthValues(accountView), [accountView]);
  const mobileDeviceDetails = useMemo(() => resolveMobileDeviceDetails(accountView), [accountView]);
  const txView = transactions || [];
  const fiatWallets = normalizeFiatWallets(accountView?.fiatWallets);
  const usdWallet = getUsdFiatWallet(fiatWallets);
  const walletCurrencyOptions = fiatWalletCurrencyOptions(fiatWallets);
  const cryptoWallets = accountView?.cryptoWallets || [];
  const owedBreakdown = useMemo(() => resolveOwedBreakdown(accountView), [accountView]);
  const depositPromptOverrideActive =
    customPricing?.showDepositPrompt !== null && customPricing?.showDepositPrompt !== undefined ||
    customPricing?.depositPromptThresholdAmount !== null && customPricing?.depositPromptThresholdAmount !== undefined;
  const globalDepositPromptStatus =
    depositPromptFlagReference?.enabled === true ? 'Feature Flag: On' :
    depositPromptFlagReference?.enabled === false ? 'Feature Flag: Off' :
    'Feature flag unknown';
  const accountDepositPromptFeatureFlagStatus =
    depositPromptFlagAccountOverride === true ? 'Account Override: On' :
    depositPromptFlagAccountOverride === false ? 'Account Override: Off' :
    'Inherited';
  const depositPromptVisibilitySummary =
    customPricing?.showDepositPrompt === true
      ? 'Forced on'
      : customPricing?.showDepositPrompt === false
        ? 'Forced off'
        : accountDepositPromptFeatureFlagStatus;
  const depositPromptThresholdSummary =
    customPricing?.depositPromptThresholdAmount !== null && customPricing?.depositPromptThresholdAmount !== undefined
      ? formatDepositPromptThresholdValue(customPricing.depositPromptThresholdAmount, { empty: '—' })
      : `Inherited · ${formatDepositPromptThresholdValue(walletPolicyReference?.depositPromptThresholdAmount, { empty: 'Client fallback' })}`;
  const resolvedAccountId = useMemo(() => {
    if (account?.id !== undefined && account?.id !== null) return account.id;
    const num = Number(accountId);
    return Number.isFinite(num) ? num : null;
  }, [account, accountId]);
  const accountReferralRewardSummary = useMemo(() => {
    return accountReferralRewards.reduce(
      (acc, reward) => {
        const points = Number(reward?.points);
        const value = Number.isFinite(points) ? points : 0;
        acc.total += value;
        if (String(reward?.status || '').toUpperCase() === 'APPROVED') acc.approved += value;
        if (String(reward?.status || '').toUpperCase() === 'PENDING') acc.pending += value;
        return acc;
      },
      { total: 0, approved: 0, pending: 0 }
    );
  }, [accountReferralRewards]);
  const approvedReferralRewardCurrencies = useMemo(() => {
    const currencies = accountReferralRewards
      .filter((reward) => String(reward?.status || '').toUpperCase() === 'APPROVED')
      .map((reward) => getReferralRewardCurrency(reward))
      .filter(Boolean);
    return Array.from(new Set(currencies)).sort();
  }, [accountReferralRewards]);

  useEffect(() => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) return;
    if (enableRegulatorMode === false) loadDepositPromptFlagReference(resolvedAccountId);
  }, [resolvedAccountId, enableRegulatorMode]);

  useEffect(() => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) return;
    if (enableRegulatorMode === false) loadLoanEligibility(resolvedAccountId);
  }, [resolvedAccountId, enableRegulatorMode]);

  useEffect(() => {
    if (resolvedAccountId === null || resolvedAccountId === undefined) return;
    loadNotifications(resolvedAccountId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedAccountId, notificationsPage, notificationsSize]);

  const openConfirm = ({ title, message, onConfirm }) => {
    setConfirmPrompt({ title, message, onConfirm });
    setConfirmError('');
  };

  const handleConfirm = async () => {
    if (!confirmPrompt?.onConfirm) {
      setConfirmPrompt(null);
      return;
    }
    setConfirmLoading(true);
    setConfirmError('');
    try {
      await confirmPrompt.onConfirm();
      setConfirmPrompt(null);
    } catch (err) {
      setConfirmError(err.message || 'Failed to complete action');
    } finally {
      setConfirmLoading(false);
    }
  };

  const notificationRows = notifications || [];
  const notificationsCanPrev = notificationsPage > 0;
  const notificationsCanNext = notificationsMeta.totalPages === null ? true : notificationsPage + 1 < notificationsMeta.totalPages;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <div style={{ fontWeight: 800, fontSize: '20px' }}>
              {[accountView?.userFirstName, accountView?.userLastName].filter(Boolean).join(' ') ||
                accountView?.username ||
                accountView?.accountReference ||
                `Account ${accountId}`}
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ color: 'var(--muted)' }}>Detailed view with custom KYC caps, fee overrides, and payment method rules.</span>
              {accountView?.id !== undefined && (
                <Badge>Account ID: {accountView.id}</Badge>
              )}
              {accountView?.kycLevel !== undefined && accountView?.kycLevel !== null && (
                <Badge>KYC Level: {accountView.kycLevel}</Badge>
              )}
              {(accountView?.country?.alpha2Code || accountView?.countryCode) && (
                <Badge>Country: {accountView?.country?.alpha2Code || accountView.countryCode}</Badge>
              )}
              {accountView?.blacklisted !== undefined && accountView?.blacklisted !== null && (
                <BlacklistBadge blacklisted={Boolean(accountView?.blacklisted)} />
              )}
            </div>
          </div>
        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn-neutral" onClick={() => router.back()}>
            ← Back
          </button>
          <button type="button" className="btn-neutral" onClick={loadAccount} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          {account && resolvedAccountId != null ? <SandboxHistoryLink accountId={resolvedAccountId} /> : null}
          <button type="button" className="btn-neutral" onClick={openNotification}>
            Send notification
          </button>
          <NonRegulatorContent><button type="button" className="btn-success" onClick={openCredit}>
            Credit wallet
          </button></NonRegulatorContent>
          <NonRegulatorContent><button type="button" className="btn-danger" onClick={openDebit}>
            Debit wallet
          </button></NonRegulatorContent>
          {accountView?.blacklisted ? (
            <button
              type="button"
              className="btn-neutral"
              onClick={() => {
                setBlacklistError(null);
                setShowUnblacklistModal(true);
              }}
            >
              Remove from blacklist
            </button>
          ) : (
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                setBlacklistError(null);
                setBlacklistReason('');
                setShowBlacklistModal(true);
              }}
            >
              Blacklist account
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>
          {error}
        </div>
      )}

      <details className="card account-setting account-verification" key={`identity-verification-${resolvedAccountId}`}>
        <summary className="account-verification__summary">
          <span className="account-verification__icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 4 6v6c0 4 3.5 7 8 9 4.5-2 8-5 8-9V6l-8-3Z" /><circle cx="12" cy="10" r="2.2" /><path d="M8.5 16a3.7 3.7 0 0 1 7 0" /></svg></span>
          <span className="account-verification__title">Identity verification<span>Enhanced verification and phone security</span></span>
          <span className="account-verification__statuses">
            <span className="account-verification__status" data-tone={enhancedKycVerificationLoading || !account ? 'neutral' : enhancedKycVerificationOverride?.enabled ? 'attention' : 'neutral'}>Enhanced: {enhancedKycVerificationLoading || !account ? 'Loading…' : enhancedKycVerificationError ? 'Unavailable' : enhancedKycVerificationOverride?.enabled ? 'Required by account override' : 'No account override'}</span>
            <span className="account-verification__status" data-tone={loading || !account ? 'neutral' : Boolean(accountView?.phoneVerified ?? accountView?.phoneNumberVerified) ? 'success' : 'attention'}>Phone: {loading || !account ? 'Loading…' : Boolean(accountView?.phoneVerified ?? accountView?.phoneNumberVerified) ? 'Verified' : 'Unverified'}</span>
          </span>
          <span className="account-verification__chevron" aria-hidden="true" />
        </summary>
        <div className="account-setting__body account-verification__body">
          <section className="account-verification__section" aria-labelledby="enhanced-verification-heading">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                <h3 id="enhanced-verification-heading" className="account-verification__heading">Enhanced verification</h3>
                <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                  {enhancedKycVerificationLoading
                    ? 'Checking requirement…'
                    : enhancedKycVerificationOverride?.enabled
                      ? `Required for this account${enhancedKycVerificationOverride.targetType === 'EMAIL' ? ' by email override' : ''}.`
                      : 'Not required by account override.'}
                </div>
              </div>
              <button
                type="button"
                className="btn-neutral btn-sm"
                onClick={() => loadEnhancedKycVerificationOverride(resolvedAccountId, accountView)}
                disabled={enhancedKycVerificationLoading || resolvedAccountId === null || resolvedAccountId === undefined}
              >
                {enhancedKycVerificationLoading ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>

            {(enhancedKycVerificationError || enhancedKycVerificationInfo) && (
              <div style={{ marginTop: '0.5rem', color: enhancedKycVerificationError ? '#b91c1c' : '#15803d', fontWeight: 700 }}>
                {enhancedKycVerificationError || enhancedKycVerificationInfo}
              </div>
            )}

            <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-neutral btn-sm"
                onClick={openEnhancedKycRequirementForm}
                disabled={loading || enhancedKycRequirementSaving || resolvedAccountId === null || resolvedAccountId === undefined}
              >
                Request document
              </button>
              <button
                type="button"
                className="btn-danger btn-sm"
                onClick={removeEnhancedKycVerificationRequirement}
                disabled={enhancedKycVerificationSaving || enhancedKycVerificationLoading || resolvedAccountId === null || resolvedAccountId === undefined || !enhancedKycVerificationOverride?.enabled}
              >
                {enhancedKycVerificationSaving ? 'Saving…' : 'Remove enhanced verification requirement'}
              </button>
            </div>
          </section>
          <section className="account-verification__section" aria-labelledby="phone-verification-heading">
            <h3 id="phone-verification-heading" className="account-verification__heading">Phone number verification</h3>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>

                <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                  Current: {accountView?.phoneNumber || accountView?.phone || '—'}
                </div>
              </div>
              <button type="button" className="btn-neutral btn-sm" onClick={loadAccount} disabled={loading}>
                {loading ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>

            {(phoneError || phoneInfo) && (
              <div style={{ marginTop: '0.5rem', color: phoneError ? '#b91c1c' : '#15803d', fontWeight: 700 }}>
                {phoneError || phoneInfo}
              </div>
            )}

            <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 'min(240px, 100%)', flex: 1 }}>
                <span>Phone number</span>
                <input
                  value={phoneNumberDraft}
                  onChange={(e) => setPhoneNumberDraft(e.target.value)}
                  placeholder="+243970000000"
                />
              </label>
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={saveAccountPhone}
                disabled={phoneSaving || resolvedAccountId === null || resolvedAccountId === undefined}
              >
                {phoneSaving ? 'Saving…' : 'Update phone'}
              </button>
            </div>

            <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                  <h4 className="account-verification__subheading">Verification status</h4>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                    Current status: <strong style={{ color: 'var(--text)' }}>
                      {Boolean(accountView?.phoneVerified ?? accountView?.phoneNumberVerified) ? 'Verified' : 'Unverified'}
                    </strong>
                  </div>
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                    A verified phone bypasses automatic enforcement. Marking it unverified allows the policy to require verification again when the account is eligible.
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-success btn-sm"
                    onClick={() => updatePhoneVerificationStatus(true)}
                    disabled={
                      phoneVerificationStatusSaving ||
                      resolvedAccountId === null ||
                      resolvedAccountId === undefined ||
                      !String(accountView?.phoneNumber || accountView?.phone || '').trim() ||
                      Boolean(accountView?.phoneVerified ?? accountView?.phoneNumberVerified)
                    }
                  >
                    {phoneVerificationStatusSaving ? 'Saving…' : 'Mark as verified'}
                  </button>
                  <button
                    type="button"
                    className="btn-danger btn-sm"
                    onClick={() => updatePhoneVerificationStatus(false)}
                    disabled={
                      phoneVerificationStatusSaving ||
                      resolvedAccountId === null ||
                      resolvedAccountId === undefined ||
                      !Boolean(accountView?.phoneVerified ?? accountView?.phoneNumberVerified)
                    }
                  >
                    {phoneVerificationStatusSaving ? 'Saving…' : 'Mark as unverified'}
                  </button>
                </div>
              </div>
            </div>

            <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                  <h4 className="account-verification__subheading">Verification requirement</h4>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                    {phoneVerificationLoading
                      ? 'Checking requirement…'
                      : phoneVerificationOverride?.enabled
                        ? `Required for this account${phoneVerificationOverride.targetType === 'EMAIL' ? ' by email override' : ''}.`
                        : 'Not required by account override.'}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-neutral btn-sm"
                  onClick={() => loadPhoneVerificationOverride(resolvedAccountId, accountView)}
                  disabled={phoneVerificationLoading || resolvedAccountId === null || resolvedAccountId === undefined}
                >
                  {phoneVerificationLoading ? 'Refreshing…' : 'Refresh'}
                </button>
              </div>

              {(phoneVerificationError || phoneVerificationInfo) && (
                <div style={{ marginTop: '0.5rem', color: phoneVerificationError ? '#b91c1c' : '#15803d', fontWeight: 700 }}>
                  {phoneVerificationError || phoneVerificationInfo}
                </div>
              )}

              <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={requirePhoneVerificationForAccount}
                  disabled={phoneVerificationSaving || phoneVerificationLoading || resolvedAccountId === null || resolvedAccountId === undefined || phoneVerificationOverride?.enabled}
                >
                  {phoneVerificationSaving ? 'Saving…' : 'Require phone verification'}
                </button>
                <button
                  type="button"
                  className="btn-danger btn-sm"
                  onClick={removePhoneVerificationRequirement}
                  disabled={phoneVerificationSaving || phoneVerificationLoading || resolvedAccountId === null || resolvedAccountId === undefined || !phoneVerificationOverride?.enabled}
                >
                  {phoneVerificationSaving ? 'Saving…' : 'Remove phone verification requirement'}
                </button>
              </div>
            </div>

          </section>
        </div>
      </details>

      <DetailGrid
        rows={[
          { label: 'Account reference', value: accountView?.accountReference },
          { label: 'User', value: accountView?.username },
          { label: 'Phone', value: accountView?.phoneNumber || accountView?.phone },
          { label: 'Created at', value: formatDateTime(accountView?.createdAt) },
          { label: 'KYC status', value: accountView?.kycStatus },
          { label: 'Blacklist', value: <BlacklistBadge blacklisted={Boolean(accountView?.blacklisted)} /> },
          { label: 'Balance', value: accountView?.balance },
          { label: 'USD fiat wallet', value: usdWallet ? formatAmountWithCurrency(usdWallet.balance, 'USD') : formatAmountWithCurrency(accountView?.balance, 'USD') },
          {
            label: 'Amount owed',
            value: (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <span>{formatAmount(owedBreakdown.total)}</span>
                <button
                  type="button"
                  onClick={() => setShowOwedBreakdown(true)}
                  aria-label="View amount owed breakdown"
                  title="View amount owed breakdown"
                  style={{
                    border: `1px solid var(--border)`,
                    background: 'var(--card, #fff)',
                    color: 'var(--text)',
                    borderRadius: '999px',
                    width: '26px',
                    height: '26px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    fontWeight: 800,
                    lineHeight: 1
                  }}
                >
                  ⋯
                </button>
              </div>
            )
          },
          {
            label: 'Total profit',
            value: loanEligibility ? formatAmountWithCurrency(loanEligibility.profit, loanEligibility.profitCurrency || 'USD') : '—'
          },
          {
            label: 'Eligible loan',
            value: loanEligibility ? formatAmountWithCurrency(loanEligibility.earnedEligibility, loanEligibility.eligibilityCurrency || 'USD') : accountView?.eligibleLoanAmount
          }
        ]}
      />

      {account && resolvedAccountId !== null && resolvedAccountId !== undefined ? (
        <AccountRegulatorModePanel accountId={resolvedAccountId} refreshKey={account} accountLoading={loading} />
      ) : null}

      {account && resolvedAccountId !== null && resolvedAccountId !== undefined ? <CrossBorderDestinationsPanel key={`international-destinations-${resolvedAccountId}`} accountId={resolvedAccountId} /> : null}

      {resolvedAccountId !== null && resolvedAccountId !== undefined ? (
        <BusinessToolsAccountPanel accountId={resolvedAccountId} />
      ) : null}

      {account && resolvedAccountId !== null && resolvedAccountId !== undefined ? (
        <details className="card account-setting" key={`api-countries-section-${resolvedAccountId}`}>
          <summary>Account API settings — Mobile Money countries</summary>
          <div className="account-setting__body" style={{ padding: '1rem' }}>
            <BusinessApiMobileMoneyCountriesPanel key={`api-countries-${resolvedAccountId}`} accountId={resolvedAccountId} />
          </div>
        </details>
      ) : null}

      {resolvedAccountId !== null && resolvedAccountId !== undefined ? <ResellerAccountPanel key={`reseller-${resolvedAccountId}`} accountId={resolvedAccountId} onEnrollmentChanged={loadAccount} /> : null}

      <details className="card" style={{ padding: '1rem' }}>
        <summary style={{ cursor: 'pointer', listStyle: 'none' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <div style={{ fontWeight: 800 }}>Referral Attribution</div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              {accountView?.invitedThroughReferral ? 'This account was created through a referral binding.' : 'Not referred.'}
            </div>
          </div>
        </summary>

        {accountView?.invitedThroughReferral ? (
          <div style={{ marginTop: '0.75rem' }}>
            <DetailGrid
              rows={[
                { label: 'Inviter account ID', value: accountView?.inviterAccountId },
                { label: 'Inviter account reference', value: accountView?.inviterAccountReference },
                { label: 'Inviter user reference', value: accountView?.inviterUserReference },
                {
                  label: 'Inviter name',
                  value: [accountView?.inviterFirstName, accountView?.inviterLastName].filter(Boolean).join(' ') || '—'
                },
                { label: 'Inviter username', value: accountView?.inviterUsername },
                { label: 'Inviter email', value: accountView?.inviterEmail },
                { label: 'Inviter phone', value: accountView?.inviterPhoneNumber }
              ]}
            />
          </div>
        ) : null}

        {!accountView?.invitedThroughReferral && (
        <div style={{ marginTop: '0.9rem', display: 'grid', gap: '0.65rem', borderTop: '1px solid var(--border)', paddingTop: '0.85rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
            <div style={{ fontWeight: 700 }}>Create manual binding</div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Bind an inviter to this account. Account ID is used for this invitee when available.
            </div>
          </div>
          {manualReferralError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{manualReferralError}</div>}
          {manualReferralInfo && <div style={{ color: '#15803d', fontWeight: 700 }}>{manualReferralInfo}</div>}
          <DetailGrid
            rows={[
              { label: 'Invitee account ID', value: accountView?.id ?? resolvedAccountId ?? '—' },
              { label: 'Invitee email', value: accountEmailValue(accountView) || '—' }
            ]}
          />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="manualReferralInviterAccountId">Inviter account ID</label>
              <input
                id="manualReferralInviterAccountId"
                type="number"
                min="1"
                value={manualReferralInviterAccountId}
                onChange={(e) => setManualReferralInviterAccountId(e.target.value)}
                placeholder="10"
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="manualReferralInviterEmail">Inviter email</label>
              <input
                id="manualReferralInviterEmail"
                type="email"
                value={manualReferralInviterEmail}
                onChange={(e) => setManualReferralInviterEmail(e.target.value)}
                placeholder="inviter@example.com"
              />
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="manualReferralReason">Reason</label>
            <textarea
              id="manualReferralReason"
              rows={2}
              value={manualReferralReason}
              onChange={(e) => setManualReferralReason(e.target.value)}
              placeholder="Support correction"
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-neutral"
              onClick={() => {
                setManualReferralInviterAccountId('');
                setManualReferralInviterEmail('');
                setManualReferralReason('');
                setManualReferralError(null);
                setManualReferralInfo(null);
              }}
              disabled={manualReferralSaving}
            >
              Clear
            </button>
            <button type="button" className="btn-primary" onClick={createManualReferralBindingForAccount} disabled={manualReferralSaving}>
              {manualReferralSaving ? 'Creating…' : 'Create binding'}
            </button>
          </div>
        </div>
        )}
      </details>

      <details className="card" style={{ padding: '1rem' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Referral rewards earned</summary>
        <div style={{ display: 'grid', gap: '0.75rem', marginTop: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
              <div style={{ fontWeight: 700 }}>Referral rewards earned</div>
              <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                Points granted to this account as the inviter. Showing the latest 50 rewards returned by the backend.
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn-neutral btn-sm" onClick={() => loadAccountReferralRewards(resolvedAccountId)} disabled={accountReferralRewardsLoading}>
                {accountReferralRewardsLoading ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
          </div>
        {accountReferralRewardsError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{accountReferralRewardsError}</div>}
        {accountReferralRewardsInfo && <div style={{ color: '#15803d', fontWeight: 700 }}>{accountReferralRewardsInfo}</div>}
        <DetailGrid
          rows={[
            { label: 'Approved points', value: formatAmount(accountReferralRewardSummary.approved) },
            { label: 'Pending points', value: formatAmount(accountReferralRewardSummary.pending) },
            { label: 'Total points in page', value: formatAmount(accountReferralRewardSummary.total) },
            { label: 'Rewards returned', value: accountReferralRewards.length }
          ]}
        />
        {accountReferralInsight?.invitedBy && (
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            This account was invited by {typeof accountReferralInsight.invitedBy === 'string' ? accountReferralInsight.invitedBy : accountReferralInsight.invitedBy?.email || accountReferralInsight.invitedBy?.accountId || 'another account'}.
          </div>
        )}
        <div style={{ border: '1px solid var(--border)', borderRadius: '10px', padding: '0.75rem', display: 'grid', gap: '0.65rem' }}>
          <div>
            <div style={{ fontWeight: 700 }}>Clear approved referral points</div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Use this after manually paying a bonus. Approved rewards are reversed for audit history; rows are not deleted.
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="clearReferralRewardCurrency">Currency (optional)</label>
              <input
                id="clearReferralRewardCurrency"
                list="clearReferralRewardCurrencyOptions"
                value={clearReferralRewardCurrency}
                onChange={(e) => setClearReferralRewardCurrency(e.target.value.toUpperCase())}
                placeholder="Blank clears all"
              />
              {approvedReferralRewardCurrencies.length > 0 && (
                <datalist id="clearReferralRewardCurrencyOptions">
                  {approvedReferralRewardCurrencies.map((currency) => (
                    <option key={currency} value={currency} />
                  ))}
                </datalist>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="clearReferralRewardReason">Reason</label>
              <input
                id="clearReferralRewardReason"
                value={clearReferralRewardReason}
                onChange={(e) => setClearReferralRewardReason(e.target.value)}
                placeholder="Paid manually by support"
              />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn-danger btn-sm"
              onClick={clearAccountReferralRewards}
              disabled={clearReferralRewardsSaving || accountReferralRewardSummary.approved <= 0}
            >
              {clearReferralRewardsSaving ? 'Clearing…' : 'Clear approved points'}
            </button>
          </div>
        </div>
        {accountReferralRewardsLoading && <div style={{ color: 'var(--muted)' }}>Loading referral rewards…</div>}
        {!accountReferralRewardsLoading && accountReferralRewards.length === 0 && (
          <div style={{ color: 'var(--muted)' }}>No referral rewards found for this account.</div>
        )}
        {!accountReferralRewardsLoading && accountReferralRewards.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '980px' }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--muted)', borderBottom: '1px solid var(--border)' }}>
                  {['Date', 'Campaign', 'Invitee', 'Event', 'Points', 'Status', 'Suspicious', 'Reason', 'Actions'].map((label) => (
                    <RegulatorField field={label} key={label}><th key={label} style={{ padding: '0.45rem' }}>{label}</th></RegulatorField>
                  ))}
                </tr>
              </thead>
              <tbody>
                {accountReferralRewards.map((reward) => {
                  const rewardId = reward.id;
                  const canReverseReward = rewardId && String(reward.status || '').toUpperCase() === 'APPROVED';
                  return (
                    <RegulatorRecord record={reward} key={rewardId || `${reward.campaignId}-${reward.inviteeAccountId}-${reward.createdAt}`}><tr key={rewardId || `${reward.campaignId}-${reward.inviteeAccountId}-${reward.createdAt}`} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '0.45rem' }}>{formatDateTime(reward.createdAt)}</td>
                      <td style={{ padding: '0.45rem' }}>{reward.campaignName || reward.campaignId || '—'}</td>
                      <td style={{ padding: '0.45rem' }}>
                        <div style={{ display: 'grid', gap: '0.1rem' }}>
                          <span>{reward.inviteeName || '—'}</span>
                          {reward.inviteeAccountId ? (
                            <Link href={`/dashboard/accounts/accounts/${encodeURIComponent(reward.inviteeAccountId)}`} style={{ fontSize: '12px' }}>
                              #{reward.inviteeAccountId}
                            </Link>
                          ) : null}
                        </div>
                      </td>
                      <td style={{ padding: '0.45rem' }}>{reward.milestoneEvent || '—'}</td>
                      <td style={{ padding: '0.45rem', fontWeight: 700 }}>{formatAmountWithCurrency(reward.points, getReferralRewardCurrency(reward))}</td>
                      <td style={{ padding: '0.45rem' }}><Badge>{reward.status || '—'}</Badge></td>
                      <td style={{ padding: '0.45rem' }}>{reward.suspicious ? 'Yes' : 'No'}</td>
                      <td style={{ padding: '0.45rem', maxWidth: '220px' }}>{reward.statusReason || '—'}</td>
                      <td style={{ padding: '0.45rem' }}>
                        <button
                          type="button"
                          className="btn-danger btn-sm"
                          onClick={() => reverseAccountReferralReward(reward)}
                          disabled={!canReverseReward || referralRewardActionLoading === `reverse-${rewardId}`}
                        >
                          {referralRewardActionLoading === `reverse-${rewardId}` ? 'Reversing…' : 'Reverse'}
                        </button>
                      </td>
                    </tr></RegulatorRecord>
                  );
                })}
              </tbody>
            </ResponsiveTable>
          </div>
        )}
        </div>
      </details>

      <details className="card account-setting" key={`referral-reward-overrides-${resolvedAccountId}`}><summary>Referral reward overrides</summary><div className="account-setting__body" style={{ padding: '1rem', display: 'grid', gap: '0.65rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

              <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                Configure custom referral remuneration when this account is the inviter.
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn-neutral btn-sm" onClick={() => loadAccountRewardRules(resolvedAccountId)} disabled={accountRewardRulesLoading}>
                {accountRewardRulesLoading ? 'Refreshing…' : 'Refresh'}
              </button>
              <button type="button" className="btn-primary btn-sm" onClick={() => openAccountRewardRuleForm()} disabled={resolvedAccountId === null || resolvedAccountId === undefined}>
                Add reward override
              </button>
            </div>
          </div>
          {accountRewardRulesError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{accountRewardRulesError}</div>}
          {accountRewardRulesInfo && <div style={{ color: '#15803d', fontWeight: 700 }}>{accountRewardRulesInfo}</div>}
          {accountRewardRulesLoading && <div style={{ color: 'var(--muted)' }}>Loading referral reward overrides…</div>}
          {!accountRewardRulesLoading && accountRewardRules.length === 0 && (
            <div style={{ color: 'var(--muted)' }}>No custom reward overrides for this account.</div>
          )}
          {!accountRewardRulesLoading && accountRewardRules.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '760px' }}>
                <thead>
                  <tr style={{ textAlign: 'left', color: 'var(--muted)', borderBottom: '1px solid var(--border)' }}>
                    {['Action', 'Percentage', 'Max tx', 'Min', 'Max', 'Enabled', 'Notes', 'Actions'].map((label) => (
                      <RegulatorField field={label} key={label}><th key={label} style={{ padding: '0.45rem' }}>{label}</th></RegulatorField>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {accountRewardRules.map((rule) => (
                    <RegulatorRecord record={rule} key={rule.id || `${rule.inviterAccountId}-${rule.action || 'default'}`}><tr key={rule.id || `${rule.inviterAccountId}-${rule.action || 'default'}`} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '0.45rem' }}>{rule.action || 'Default for this inviter'}</td>
                      <td style={{ padding: '0.45rem' }}>{rule.netAmountSharePct === null || rule.netAmountSharePct === undefined ? '—' : `${rule.netAmountSharePct}%`}</td>
                      <td style={{ padding: '0.45rem' }}>{rule.maxTransactions ?? '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{rule.minPoints ?? '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{rule.maxPoints ?? '—'}</td>
                      <td style={{ padding: '0.45rem' }}>
                        <Badge>{rule.enabled === false ? 'Disabled' : 'Enabled'}</Badge>
                      </td>
                      <td style={{ padding: '0.45rem', maxWidth: '220px' }}>{rule.notes || '—'}</td>
                      <td className="data-table__cell--actions" style={{ padding: '0.45rem' }}>
                        <TableActions><div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <button type="button" className="btn-neutral btn-sm" onClick={() => openAccountRewardRuleForm(rule)} disabled={Boolean(accountRewardRuleActionLoading)}>
                            Edit
                          </button>
                          {rule.enabled === false ? (
                            <button type="button" className="btn-success btn-sm" onClick={() => setAccountRewardRuleEnabled(rule, true)} disabled={accountRewardRuleActionLoading === `enable-${rule.id}`}>
                              {accountRewardRuleActionLoading === `enable-${rule.id}` ? 'Enabling…' : 'Enable'}
                            </button>
                          ) : (
                            <button type="button" className="btn-neutral btn-sm" onClick={() => setAccountRewardRuleEnabled(rule, false)} disabled={accountRewardRuleActionLoading === `disable-${rule.id}`}>
                              {accountRewardRuleActionLoading === `disable-${rule.id}` ? 'Disabling…' : 'Disable'}
                            </button>
                          )}
                          <button type="button" className="btn-danger btn-sm" onClick={() => deleteAccountRewardRule(rule)} disabled={Boolean(accountRewardRuleActionLoading)}>
                            Delete
                          </button>
                        </div></TableActions>
                      </td>
                    </tr></RegulatorRecord>
                  ))}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
        </div></details>

      <details className="card account-setting" key={`account-country-${resolvedAccountId}`}><summary>Account country</summary><div className="account-setting__body" style={{ padding: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Current: {accountView?.country?.name || accountView?.country?.alpha2Code || accountView?.countryCode || '—'}
            </div>
          </div>
          <button type="button" className="btn-neutral btn-sm" onClick={loadAccount} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {(countryError || countryInfo) && (
          <div style={{ marginTop: '0.5rem', color: countryError ? '#b91c1c' : '#15803d', fontWeight: 700 }}>
            {countryError || countryInfo}
          </div>
        )}

        <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 'min(240px, 100%)', flex: 1 }}>
            <span>Country (ISO alpha-2)</span>
            <CountrySelect records={COUNTRIES} value={countryCodeDraft} onChange={(e) => setCountryCodeDraft(e.target.value)}>
              <option value="">Select country</option>
              {COUNTRIES.map((country) => (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(country)} key={country.cca2} value={country.cca2}>
                  {country.flag} {country.name} ({country.cca2})
                </option>
              ))}
            </CountrySelect>
          </label>
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={saveAccountCountry}
            disabled={countrySaving || resolvedAccountId === null || resolvedAccountId === undefined}
          >
            {countrySaving ? 'Saving…' : 'Update country'}
          </button>
        </div>
      </div></details>

      <NonRegulatorContent><div className="card" style={{ padding: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <div style={{ fontWeight: 800 }}>Account Wallet Button Override</div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              {walletActionOverrideLoading
                ? 'Checking override…'
                : walletActionOverride
                  ? 'This account has custom deposit and withdraw button text.'
                  : 'Use global defaults.'}
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              Provide EN and FR separately. The backend resolves the final customer language from Accept-Language.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-neutral btn-sm"
              onClick={() => loadWalletActionOverride(resolvedAccountId)}
              disabled={walletActionOverrideLoading || resolvedAccountId === null || resolvedAccountId === undefined}
            >
              {walletActionOverrideLoading ? 'Refreshing…' : 'Refresh'}
            </button>
            <button
              type="button"
              className="btn-neutral btn-sm"
              onClick={() => setShowWalletActionOverrideSection((prev) => !prev)}
            >
              {showWalletActionOverrideSection ? 'Hide override' : 'Show override'}
            </button>
          </div>
        </div>

        {showWalletActionOverrideSection && (
          <>
            {(walletActionOverrideError || walletActionOverrideInfo) && (
              <div style={{ marginTop: '0.5rem', color: walletActionOverrideError ? '#b91c1c' : '#15803d', fontWeight: 700 }}>
                {walletActionOverrideError || walletActionOverrideInfo}
              </div>
            )}

            <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.75rem' }}>
              {[
                {
                  label: 'Deposit',
                  titleEn: 'depositTitleEn',
                  titleFr: 'depositTitleFr',
                  subtitleEn: 'depositSubtitleEn',
                  subtitleFr: 'depositSubtitleFr',
                  showSubText: 'depositShowSubText',
                  titlePlaceholderEn: 'Top up',
                  titlePlaceholderFr: 'Recharger',
                  subtitlePlaceholderEn: 'Add funds',
                  subtitlePlaceholderFr: 'Ajouter des fonds'
                },
                {
                  label: 'Withdraw',
                  titleEn: 'withdrawTitleEn',
                  titleFr: 'withdrawTitleFr',
                  subtitleEn: 'withdrawSubtitleEn',
                  subtitleFr: 'withdrawSubtitleFr',
                  showSubText: 'withdrawShowSubText',
                  titlePlaceholderEn: 'Cash out',
                  titlePlaceholderFr: 'Retirer',
                  subtitlePlaceholderEn: 'Send money',
                  subtitlePlaceholderFr: 'Envoyer de l’argent'
                }
              ].map((action) => (
                <div key={action.label} style={{ display: 'grid', gap: '0.65rem', padding: '0.75rem', border: '1px solid var(--border)', borderRadius: '12px' }}>
                  <div style={{ fontWeight: 800 }}>{action.label} button</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
                    <label style={{ display: 'grid', gap: '0.25rem' }}>
                      <span>Title EN</span>
                      <input
                        value={walletActionOverrideDraft[action.titleEn] || ''}
                        onChange={(e) => setWalletActionOverrideDraft((prev) => ({ ...prev, [action.titleEn]: e.target.value }))}
                        placeholder={action.titlePlaceholderEn}
                        disabled={walletActionOverrideSaving || walletActionOverrideLoading}
                      />
                    </label>
                    <label style={{ display: 'grid', gap: '0.25rem' }}>
                      <span>Title FR</span>
                      <input
                        value={walletActionOverrideDraft[action.titleFr] || ''}
                        onChange={(e) => setWalletActionOverrideDraft((prev) => ({ ...prev, [action.titleFr]: e.target.value }))}
                        placeholder={action.titlePlaceholderFr}
                        disabled={walletActionOverrideSaving || walletActionOverrideLoading}
                      />
                    </label>
                    <label style={{ display: 'grid', gap: '0.25rem' }}>
                      <span>Subtitle EN</span>
                      <input
                        value={walletActionOverrideDraft[action.subtitleEn] || ''}
                        onChange={(e) => setWalletActionOverrideDraft((prev) => ({ ...prev, [action.subtitleEn]: e.target.value }))}
                        placeholder={action.subtitlePlaceholderEn}
                        disabled={walletActionOverrideSaving || walletActionOverrideLoading}
                      />
                    </label>
                    <label style={{ display: 'grid', gap: '0.25rem' }}>
                      <span>Subtitle FR</span>
                      <input
                        value={walletActionOverrideDraft[action.subtitleFr] || ''}
                        onChange={(e) => setWalletActionOverrideDraft((prev) => ({ ...prev, [action.subtitleFr]: e.target.value }))}
                        placeholder={action.subtitlePlaceholderFr}
                        disabled={walletActionOverrideSaving || walletActionOverrideLoading}
                      />
                    </label>
                  </div>
                  <RegulatorField field={action}><label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(walletActionOverrideDraft[action.showSubText])}
                      onChange={(e) => setWalletActionOverrideDraft((prev) => ({ ...prev, [action.showSubText]: e.target.checked }))}
                      disabled={walletActionOverrideSaving || walletActionOverrideLoading}
                    />
                    Show subtitle
                  </label></RegulatorField>
                </div>
              ))}
            </div>

            <div style={{ marginTop: '0.75rem', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-danger btn-sm"
                onClick={removeWalletActionOverride}
                disabled={walletActionOverrideSaving || walletActionOverrideLoading || resolvedAccountId === null || resolvedAccountId === undefined || !walletActionOverride}
              >
                {walletActionOverrideSaving ? 'Saving…' : 'Use global defaults'}
              </button>
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={saveWalletActionOverride}
                disabled={walletActionOverrideSaving || walletActionOverrideLoading || resolvedAccountId === null || resolvedAccountId === undefined}
              >
                {walletActionOverrideSaving ? 'Saving…' : 'Save wallet button override'}
              </button>
            </div>
          </>
        )}
      </div></NonRegulatorContent>

      <details className="card account-setting" key={`manual-bridgecard-card-holder-creation-${resolvedAccountId}`}><summary>Manual BridgeCard card holder creation</summary><div className="account-setting__body" style={{ padding: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Use this when async BridgeCard card holder creation fails. Requires admin-supplied KYC data and images.
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              Sync call can take up to 45 seconds. Provider rate-limits retries to once per minute.
            </div>
          </div>
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={openCardholderSync}
            disabled={resolvedAccountId === null || resolvedAccountId === undefined}
          >
            Create/Retry BridgeCard card holder
          </button>
        </div>
      </div></details>

      <details className="card account-setting" key={`app-version-${resolvedAccountId}`}><summary>App Version</summary><div className="account-setting__body" style={{ padding: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Backend version: <span style={{ fontWeight: 700 }}>{accountView?.backendAppVersion ?? accountView?.appVersion ?? '—'}</span>
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              {accountView?.customBackendAppVersion ?? accountView?.customAppVersion
                ? `Custom backend version: ${accountView?.customBackendAppVersion ?? accountView?.customAppVersion}`
                : 'Using global backend version'}
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Mobile app version: <span style={{ fontWeight: 700 }}>{accountView?.mobileAppVersion ?? accountView?.lastSeenClientVersion ?? 'Not yet reported'}</span>
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Mobile app version seen at: <span style={{ fontWeight: 700 }}>{accountView?.mobileAppVersionAt ?? accountView?.lastSeenClientVersionAt ? formatDateTime(accountView?.mobileAppVersionAt ?? accountView?.lastSeenClientVersionAt) : 'Unknown'}</span>
            </div>
            {mobileDeviceDetails.rows.length > 0 ? (
              <div style={{ display: 'grid', gap: '0.2rem', marginTop: '0.4rem' }}>
                {mobileDeviceDetails.rows.map((row) => (
                  <div key={row.label} style={{ color: 'var(--muted)', fontSize: '13px' }}>
                    {row.label}: <span style={{ fontWeight: 700 }}>{row.value}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ color: 'var(--muted)', fontSize: '13px', marginTop: '0.4rem' }}>
                Device details: <span style={{ fontWeight: 700 }}>Not yet reported</span>
              </div>
            )}
            {mobileDeviceDetails.raw ? (
              <details style={{ marginTop: '0.35rem' }}>
                <summary style={{ cursor: 'pointer', color: 'var(--muted)', fontSize: '13px', fontWeight: 700 }}>
                  Additional device details
                </summary>
                <NonRegulatorContent><pre style={{ margin: '0.45rem 0 0', whiteSpace: 'pre-wrap', overflowX: 'auto', color: 'var(--text)', fontSize: '12px' }}>
                  {formatJsonFull(mobileDeviceDetails.raw)}
                </pre></NonRegulatorContent>
              </details>
            ) : null}
          </div>
          <button type="button" className="btn-neutral btn-sm" onClick={loadAccount} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {(appVersionError || appVersionInfo) && (
          <div style={{ marginTop: '0.5rem', color: appVersionError ? '#b91c1c' : '#15803d', fontWeight: 700 }}>
            {appVersionError || appVersionInfo}
          </div>
        )}

        <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 'min(220px, 100%)', flex: 1 }}>
            <span>Override version</span>
            <input
              value={appVersionOverride}
              onChange={(e) => setAppVersionOverride(e.target.value)}
              placeholder="Leave empty to use global version"
            />
          </label>
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => saveAppVersionOverride()}
            disabled={appVersionSaving || resolvedAccountId === null || resolvedAccountId === undefined}
          >
            {appVersionSaving ? 'Saving...' : 'Save override'}
          </button>
          <button
            type="button"
            className="btn-neutral btn-sm"
            onClick={() => saveAppVersionOverride('')}
            disabled={
              appVersionSaving ||
              resolvedAccountId === null ||
              resolvedAccountId === undefined ||
              !(accountView?.customBackendAppVersion ?? accountView?.customAppVersion)
            }
          >
            Clear override
          </button>
        </div>
      </div></details>

      <NonRegulatorContent><details className="card account-setting" key={`loan-eligibility-${resolvedAccountId}`}><summary>Loan eligibility</summary><div className="account-setting__body" style={{ padding: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Available eligibility is the customer-equivalent amount. Legacy migration stays audit-safe through admin adjustment entries, not direct history edits.
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              {loanEligibilityLoading
                ? 'Loading…'
                : loanEligibility
                  ? `Available eligibility: ${formatAmountWithCurrency(loanEligibility.availableEligibility, loanEligibility.eligibilityCurrency || 'USD')}`
                  : 'No eligibility data available.'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-neutral btn-sm"
              onClick={() => setShowLoanEligibilityDetails((prev) => !prev)}
            >
              {showLoanEligibilityDetails ? 'Hide details' : 'Show details'}
            </button>
            <button
              type="button"
              className="btn-neutral btn-sm"
              onClick={() => loadLoanEligibility(resolvedAccountId)}
              disabled={loanEligibilityLoading || resolvedAccountId === null || resolvedAccountId === undefined}
            >
              {loanEligibilityLoading ? 'Loading…' : 'Refresh'}
            </button>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={openLegacyEligibilityAdjust}
              disabled={loanEligibilityLoading || !loanEligibility || resolvedAccountId === null || resolvedAccountId === undefined}
            >
              Set Legacy Amount
            </button>
          </div>
        </div>

        {showLoanEligibilityDetails ? (
        <div style={{ marginTop: '0.75rem' }}>
          {loanEligibilityError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{loanEligibilityError}</div>}
          {loanEligibilityLoading && <div style={{ color: 'var(--muted)' }}>Loading loan eligibility…</div>}
          {!loanEligibilityLoading && !loanEligibility && <div style={{ color: 'var(--muted)' }}>No eligibility data available.</div>}
          {!loanEligibilityLoading && loanEligibility && (
            <div style={{ display: 'grid', gap: '0.85rem' }}>
              <DetailGrid
                rows={[
                  { label: 'Available Eligibility', value: formatAmountWithCurrency(loanEligibility.availableEligibility, loanEligibility.eligibilityCurrency || 'USD') },
                  { label: 'Total Earned Eligibility', value: formatAmountWithCurrency(loanEligibility.earnedEligibility, loanEligibility.eligibilityCurrency || 'USD') },
                  { label: 'Outstanding Active Loan Balance', value: formatAmount(loanEligibility.activeLoanBalance) },
                  { label: 'Archived Debt Balance', value: formatAmount(loanEligibility.archivedDebtBalance) }
                ]}
              />
              <DetailGrid
                rows={[
                  { label: 'Account ID', value: loanEligibility.accountId },
                  { label: 'Has completed tx', value: loanEligibility.hasCompletedTransactions ? 'Yes' : 'No' },
                  { label: 'Profit', value: formatAmountWithCurrency(loanEligibility.profit, loanEligibility.profitCurrency || 'USD') },
                  { label: 'Legacy Base Eligibility', value: formatAmountWithCurrency(loanEligibility.baseEligibility, loanEligibility.eligibilityCurrency || 'USD') },
                  { label: 'Extra eligibility', value: formatAmountWithCurrency(loanEligibility.extraEligibility, loanEligibility.eligibilityCurrency || 'USD') },
                  { label: 'Total eligibility (reference)', value: formatAmountWithCurrency(loanEligibility.totalEligibility, loanEligibility.eligibilityCurrency || 'USD') },
                  { label: 'Outstanding Loan Balance', value: formatAmount(loanEligibility.outstandingLoanBalance) },
                  { label: 'Legacy Migrated Eligibility', value: formatAmountWithCurrency(loanEligibility.legacyMigratedEligibility, loanEligibility.eligibilityCurrency || 'USD') },
                  { label: 'Admin Legacy Adjustment', value: formatAmountWithCurrency(loanEligibility.legacyAdjustmentAmount, loanEligibility.eligibilityCurrency || 'USD') }
                ]}
              />
              <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                Compare the user app against <strong>Available Eligibility</strong>. Legacy Base Eligibility is only the migrated legacy component. New rule changes affect new completed transactions only and do not rewrite earned history.
              </div>
            </div>
          )}
        </div>
        ) : null}
      </div></details></NonRegulatorContent>

      <details className="card account-setting" key={`transaction-auth-enforcement-${resolvedAccountId}`}><summary>Transaction Auth Enforcement</summary><div className="account-setting__body" style={{ padding: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Effective auth = global && platform && account. If global/platform is OFF, account-level ON does not enforce.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
              <input type="checkbox" checked={transactionAuthOverride} onChange={(e) => setTransactionAuthOverride(e.target.checked)} />
              {transactionAuthOverride ? 'Enabled' : 'Disabled'}
            </label>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={saveTransactionAuthOverride}
              disabled={transactionAuthSaving || resolvedAccountId === null || resolvedAccountId === undefined}
            >
              {transactionAuthSaving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
        <div style={{ marginTop: '0.75rem' }}>
          <DetailGrid
            rows={[
              { label: 'enforceAuth (effective)', value: formatAuthState(authView?.effective) },
              { label: 'enforceAuthAccount', value: formatAuthState(authView?.accountLevel) },
              { label: 'enforceAuthPlatform', value: formatAuthState(authView?.platform) },
              { label: 'enforceAuthGlobal', value: formatAuthState(authView?.global) }
            ]}
          />
        </div>
      </div></details>

      <details className="card account-setting" key={`trusted-device-security-${resolvedAccountId}`}><summary>Trusted Device Security</summary><div className="account-setting__body" style={{ padding: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Separate account-level trusted-device policy. This is independent from transaction auth enforcement.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
              <input type="checkbox" checked={trustedDeviceOverride} onChange={(e) => setTrustedDeviceOverride(e.target.checked)} />
              {trustedDeviceOverride ? 'Enabled' : 'Disabled'}
            </label>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={saveTrustedDeviceOverride}
              disabled={trustedDeviceSaving || resolvedAccountId === null || resolvedAccountId === undefined}
            >
              {trustedDeviceSaving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
        <div style={{ marginTop: '0.75rem' }}>
          <DetailGrid
            rows={[
              { label: 'enforceTrustedDevice', value: formatAuthState(accountView?.enforceTrustedDevice) },
              {
                label: 'effectiveMaxTrustedDevices',
                value:
                  trustedDevicePolicy.effectiveMaxTrustedDevices === null || trustedDevicePolicy.effectiveMaxTrustedDevices === undefined
                    ? '—'
                    : String(trustedDevicePolicy.effectiveMaxTrustedDevices)
              },
              {
                label: 'maxTrustedDevicesOverride',
                value: trustedDevicePolicy.maxTrustedDevicesOverride === '' ? 'Global default' : trustedDevicePolicy.maxTrustedDevicesOverride
              },
              {
                label: 'recoverySelfServiceEnabledOverride',
                value:
                  trustedDevicePolicy.recoverySelfServiceEnabledOverride === 'GLOBAL'
                    ? 'Use global policy'
                    : trustedDevicePolicy.recoverySelfServiceEnabledOverride === 'ENABLED'
                      ? 'Enabled for this account'
                      : 'Disabled for this account'
              },
              {
                label: 'effectiveRecoverySelfServiceEnabled',
                value:
                  trustedDevicePolicy.effectiveRecoverySelfServiceEnabled === null
                    ? '—'
                    : trustedDevicePolicy.effectiveRecoverySelfServiceEnabled
                      ? 'Enabled'
                      : 'Disabled'
              }
            ]}
          />
        </div>
        <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.5rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', maxWidth: '320px' }}>
            <label htmlFor="maxTrustedDevicesOverride">Max trusted devices override</label>
            <input
              id="maxTrustedDevicesOverride"
              type="number"
              min={1}
              max={50}
              step={1}
              value={trustedDevicePolicy.maxTrustedDevicesOverride}
              onChange={(e) => setTrustedDevicePolicy((prev) => ({ ...prev, maxTrustedDevicesOverride: e.target.value }))}
              placeholder="Leave blank to use global value"
              disabled={trustedDevicePolicyLoading || trustedDevicePolicySaving || resolvedAccountId === null || resolvedAccountId === undefined}
            />
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              Blank means no override, so the account uses the global trusted-device limit again.
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', maxWidth: '320px' }}>
            <label htmlFor="recoverySelfServiceEnabledOverride">Self-service recovery override</label>
            <PresentationSelect
              id="recoverySelfServiceEnabledOverride"
              value={trustedDevicePolicy.recoverySelfServiceEnabledOverride}
              onChange={(e) => setTrustedDevicePolicy((prev) => ({ ...prev, recoverySelfServiceEnabledOverride: e.target.value }))}
              disabled={trustedDevicePolicyLoading || trustedDevicePolicySaving || resolvedAccountId === null || resolvedAccountId === undefined}
            >
              <option value="GLOBAL">Use global policy</option>
              <option value="ENABLED">Enabled for this account</option>
              <option value="DISABLED">Disabled for this account</option>
            </PresentationSelect>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              Use this override when a specific account should be allowed or blocked from in-app recovery regardless of the global policy.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-neutral btn-sm"
              onClick={() => loadTrustedDevicePolicy(resolvedAccountId)}
              disabled={trustedDevicePolicyLoading || trustedDevicePolicySaving || resolvedAccountId === null || resolvedAccountId === undefined}
            >
              {trustedDevicePolicyLoading ? 'Refreshing…' : 'Refresh limit'}
            </button>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={saveTrustedDevicePolicy}
              disabled={trustedDevicePolicyLoading || trustedDevicePolicySaving || resolvedAccountId === null || resolvedAccountId === undefined}
            >
              {trustedDevicePolicySaving ? 'Saving…' : 'Save policy'}
            </button>
            <button
              type="button"
              className="btn-neutral btn-sm"
              onClick={() => setTrustedDevicePolicy((prev) => ({ ...prev, maxTrustedDevicesOverride: '', recoverySelfServiceEnabledOverride: 'GLOBAL' }))}
              disabled={trustedDevicePolicyLoading || trustedDevicePolicySaving}
            >
              Clear override
            </button>
          </div>
        </div>
      </div></details>

      <div className="card" style={{ padding: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
            <div style={{ fontWeight: 800 }}>Trusted Device Recovery</div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Admin only completes the <code>SUPPORT_APPROVAL</code> factor here. The client device must still finish challenge and verify after recovery is ready.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => setShowRecoverySection((prev) => !prev)}>
              {showRecoverySection ? 'Hide recovery' : 'Show recovery'}
            </button>
          </div>
        </div>

        {showRecoverySection && (
          <>
            <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-neutral btn-sm"
                onClick={() => refreshRecoveryState(resolvedAccountId)}
                disabled={recoveryLoading || resolvedAccountId === null || resolvedAccountId === undefined}
              >
                {recoveryLoading ? 'Refreshing…' : 'Refresh'}
              </button>
              {recoveryStatus?.status === 'WAITING_SUPPORT_APPROVAL' && (
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={approveRecovery}
                  disabled={recoveryApproving || recoveryLoading || !recoveryStatus?.recoveryId}
                >
                  {recoveryApproving ? 'Approving…' : 'Approve recovery'}
                </button>
              )}
              {recoveryStatus?.status === 'WAITING_SUPPORT_APPROVAL' && (
                <button
                  type="button"
                  className="btn-danger btn-sm"
                  onClick={() => setRecoveryRejectModalOpen(true)}
                  disabled={recoveryRejecting || recoveryLoading || !recoveryStatus?.recoveryId}
                >
                  {recoveryRejecting ? 'Rejecting…' : 'Reject recovery'}
                </button>
              )}
            </div>

            {recoveryError ? (
              <div style={{ marginTop: '0.75rem', color: '#b91c1c', fontWeight: 700 }}>{recoveryError}</div>
            ) : null}

            {recoveryLoading ? (
              <div style={{ marginTop: '0.75rem', color: 'var(--muted)' }}>Loading recovery status…</div>
            ) : recoveryStatus?.status === 'NONE' || !recoveryStatus ? (
              <div style={{ marginTop: '0.75rem', color: 'var(--muted)' }}>No active recovery request.</div>
            ) : (
              <div style={{ marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <RecoveryStatusBadge value={recoveryStatus?.status} />
                  {recoveryStatus?.nextAction ? <Badge>{humanizeEnum(recoveryStatus.nextAction)}</Badge> : null}
                  {recoveryStatus?.deviceTrusted !== undefined ? <Badge>{recoveryStatus.deviceTrusted ? 'Device trusted' : 'Device not yet trusted'}</Badge> : null}
                  {recoveryStatus?.supportDecision ? <Badge>{humanizeEnum(recoveryStatus.supportDecision)}</Badge> : null}
                </div>

                <DetailGrid
                  rows={[
                    { label: 'Current recovery status', value: recoveryStatus?.status || '—' },
                    { label: 'Recovery ID', value: recoveryStatus?.recoveryId || '—' },
                    { label: 'Requested device', value: recoveryStatus?.deviceId || '—' },
                    { label: 'Device name', value: recoveryStatus?.deviceName || '—' },
                    { label: 'Platform', value: formatPlatformLabel(recoveryStatus?.platform) },
                    { label: 'Started at', value: formatDateTime(recoveryStatus?.startedAt) },
                    { label: 'Expires at', value: formatDateTime(recoveryStatus?.expiresAt) },
                    { label: 'Support decision', value: recoveryStatus?.supportDecision ? humanizeEnum(recoveryStatus.supportDecision) : '—' },
                    { label: 'Support decision reason', value: recoveryStatus?.supportDecisionReason || '—' },
                    { label: 'Masked email', value: recoveryStatus?.maskedEmail || '—' },
                    { label: 'Masked phone', value: recoveryStatus?.maskedPhoneNumber || '—' }
                  ]}
                />

                <DetailGrid
                  rows={[
                    { label: 'Required checks', value: recoveryStatus?.requiredFactors?.length ? recoveryStatus.requiredFactors.join(', ') : '—' },
                    { label: 'Completed checks', value: recoveryStatus?.completedFactors?.length ? recoveryStatus.completedFactors.join(', ') : '—' },
                    { label: 'Pending checks', value: recoveryStatus?.pendingFactors?.length ? recoveryStatus.pendingFactors.join(', ') : '—' },
                    { label: 'Unavailable checks', value: recoveryStatus?.unavailableFactors?.length ? recoveryStatus.unavailableFactors.join(', ') : '—' }
                  ]}
                />

                {recoveryStatus?.status === 'PENDING_FACTOR_VERIFICATION' ? (
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>Waiting on the user to complete OTP or KYC prerequisites.</div>
                ) : null}
                {recoveryStatus?.status === 'REJECTED' ? (
                  <div style={{ color: '#b91c1c', fontSize: '13px', fontWeight: 600 }}>
                    Recovery was rejected{recoveryStatus?.supportDecisionReason ? `: ${recoveryStatus.supportDecisionReason}` : '.'} The user must restart recovery if another attempt is needed.
                  </div>
                ) : null}
                {recoveryStatus?.status === 'READY_TO_VERIFY_DEVICE' ? (
                  <div style={{ color: '#166534', fontSize: '13px', fontWeight: 600 }}>Recovery checks are complete. The new device is trusted and waiting for the client to verify the device session.</div>
                ) : null}
                {recoveryStatus?.status === 'BLOCKED' ? (
                  <div style={{ color: '#b91c1c', fontSize: '13px', fontWeight: 600 }}>Recovery is blocked. Review unavailable factors and adjust policy or use a different recovery path.</div>
                ) : null}
                {recoveryStatus?.status === 'EXPIRED' ? (
                  <div style={{ color: '#9a3412', fontSize: '13px', fontWeight: 600 }}>This recovery request expired. Ask the user to restart recovery from their device.</div>
                ) : null}
              </div>
            )}

            <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ fontWeight: 800 }}>Recovery history</div>
                <button
                  type="button"
                  className="btn-neutral btn-sm"
                  onClick={() => loadRecoveryHistory(resolvedAccountId)}
                  disabled={recoveryHistoryLoading || resolvedAccountId === null || resolvedAccountId === undefined}
                >
                  {recoveryHistoryLoading ? 'Refreshing…' : 'Refresh history'}
                </button>
              </div>

              {recoveryHistoryLoading ? (
                <div style={{ color: 'var(--muted)' }}>Loading recovery history…</div>
              ) : recoveryHistory.length === 0 ? (
                <div style={{ color: 'var(--muted)' }}>No recovery history.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {recoveryHistory.map((item) => {
                    const itemKey = item.id || `${item.recoveryId}-${item.createdAt}-${item.eventType}`;
                    const isExpanded = expandedRecoveryHistory.has(itemKey);
                    return (
                      <div key={itemKey} style={{ border: '1px solid var(--border)', borderRadius: '12px', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                            <div style={{ fontWeight: 800 }}>{humanizeEnum(item.eventType || 'UNKNOWN_EVENT')}</div>
                            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                              {[item.deviceName || item.deviceId || 'Unknown device', formatPlatformLabel(item.platform), formatDateTime(item.createdAt)].join(' • ')}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn-neutral btn-sm"
                            onClick={() =>
                              setExpandedRecoveryHistory((prev) => {
                                const next = new Set(prev);
                                if (next.has(itemKey)) next.delete(itemKey);
                                else next.add(itemKey);
                                return next;
                              })
                            }
                          >
                            {isExpanded ? 'Hide details' : 'Show details'}
                          </button>
                        </div>

                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          {item.status ? <RecoveryStatusBadge value={item.status} /> : null}
                          {item.factor ? <Badge>{item.factor}</Badge> : null}
                          {item.actorType ? <Badge>{humanizeEnum(item.actorType)}</Badge> : null}
                        </div>

                        {isExpanded && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                            <DetailGrid
                              rows={[
                                { label: 'ID', value: item.id || '—' },
                                { label: 'Recovery ID', value: item.recoveryId || '—' },
                                { label: 'Account ID', value: item.accountId || '—' },
                                { label: 'Device ID', value: item.deviceId || '—' },
                                { label: 'Next action', value: item.nextAction ? humanizeEnum(item.nextAction) : '—' },
                                { label: 'Started at', value: formatDateTime(item.startedAt) },
                                { label: 'Expires at', value: formatDateTime(item.expiresAt) },
                                { label: 'Support decision', value: item.supportDecision ? humanizeEnum(item.supportDecision) : '—' },
                                { label: 'Trusted device', value: item.deviceTrusted === undefined ? '—' : item.deviceTrusted ? 'Yes' : 'No' }
                              ]}
                            />
                            <DetailGrid
                              rows={[
                                { label: 'Reason', value: item.reason || '—' },
                                {
                                  label: 'Support decision reason',
                                  value: item.supportDecisionReason || '—'
                                },
                                { label: 'Required checks', value: item.requiredFactors?.length ? item.requiredFactors.join(', ') : '—' },
                                { label: 'Completed checks', value: item.completedFactors?.length ? item.completedFactors.join(', ') : '—' },
                                { label: 'Pending checks', value: item.pendingFactors?.length ? item.pendingFactors.join(', ') : '—' },
                                { label: 'Unavailable checks', value: item.unavailableFactors?.length ? item.unavailableFactors.join(', ') : '—' }
                              ]}
                            />
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                              <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Metadata</div>
                              <NonRegulatorContent><pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', padding: '0.75rem', border: '1px solid var(--border)', borderRadius: '10px', background: 'var(--panel, transparent)' }}>
                                {formatJsonFull(item.metadata)}
                              </pre></NonRegulatorContent>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <NonRegulatorContent><details className="card account-setting" key={`custom-kyc-caps-${resolvedAccountId}`}><summary>Custom KYC Caps</summary><div className="account-setting__body" style={{ padding: '1rem', ...fadeInStyle(!customPricingLoading) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Per-account overrides for loan eligibility, deposit prompt behavior, and deposit/withdrawal caps.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => loadCustomPricing(resolvedAccountId)} disabled={customPricingLoading}>
              {customPricingLoading ? 'Loading…' : 'Reload'}
            </button>
            {(customPricingMissing || !customPricing) && (
              <button type="button" className="btn-primary btn-sm" onClick={() => openPricingForm({ extraLoanEligibilityAmount: 0 })}>
                Add custom KYC caps
              </button>
            )}
            {customPricing && (
              <>
                <button type="button" className="btn-primary btn-sm" onClick={() => openPricingForm(customPricing)}>
                  Edit
                </button>
                <button type="button" className="btn-danger btn-sm" onClick={() => setShowPricingRemove(true)} disabled={pricingRemoving}>
                  Remove
                </button>
              </>
            )}
          </div>
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          {customPricingLoading && <div style={{ color: 'var(--muted)' }}>Loading custom KYC caps…</div>}
          {!customPricingLoading && (customPricingMissing || !customPricing) && (
            <div style={{ color: 'var(--muted)' }}>No custom KYC caps configured.</div>
          )}
          {!customPricingLoading && customPricing && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <Badge>{depositPromptOverrideActive ? 'Account Override' : 'Inherited'}</Badge>
                <span style={{ color: 'var(--muted)', fontSize: '13px' }}>
                  Deposit prompt default: {globalDepositPromptStatus}
                </span>
              </div>
              <DetailGrid
                rows={[
                  {
                    label: 'Base loan eligibility %',
                    value:
                      customPricing.baseLoanEligibilityPercent !== null && customPricing.baseLoanEligibilityPercent !== undefined
                        ? customPricing.baseLoanEligibilityPercent
                        : 'Default policy'
                  },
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
                  {
                    label: 'Deposit prompt',
                    value: (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                        <span>{depositPromptVisibilitySummary}</span>
                        <button
                          type="button"
                          onClick={() => setShowDepositPromptBreakdown(true)}
                          aria-label="Show deposit prompt details"
                          style={{
                            border: '1px solid var(--border)',
                            background: 'transparent',
                            color: 'var(--muted)',
                            borderRadius: '999px',
                            width: '1.7rem',
                            height: '1.7rem',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            fontWeight: 800,
                            lineHeight: 1
                          }}
                        >
                          …
                        </button>
                      </div>
                    )
                  }
                ]}
              />
            </div>
          )}

          <div style={{ marginTop: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                <div style={{ fontWeight: 800 }}>Effective Caps &amp; Policy Inputs</div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  These are the resolved operational limits and policy inputs currently applied to this account. They are not the same as the amount the account can borrow right now.
                </div>
              </div>
              <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                KYC level: {effectiveCaps?.kycLevel ?? accountView?.kycLevel ?? '—'} {effectiveCapsLoading ? '• loading resolved caps…' : ''}
              </div>
            </div>

            {effectiveCapsError && <div style={{ marginTop: '0.5rem', color: '#b91c1c', fontWeight: 700 }}>{effectiveCapsError}</div>}
            {effectiveCapsLoading && <div style={{ marginTop: '0.5rem', color: 'var(--muted)', fontSize: '13px' }}>Loading resolved caps…</div>}
            {!effectiveCapsLoading && !effectiveCaps && (
              <div style={{ marginTop: '0.5rem', color: 'var(--muted)', fontSize: '13px' }}>
                No resolved effective caps available for this account.
              </div>
            )}
            {!effectiveCapsLoading && effectiveCaps && (
              <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.85rem' }}>
                <div style={{ fontWeight: 700 }}>Operational Limits</div>
                <DetailGrid
                  rows={[
                    {
                      label: 'KYC max loan amount',
                      value: (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span>{formatAmount(effectiveCaps.kycMaxLoanAmount)}</span>
                          <Badge>{formatEffectiveCapSource(effectiveCaps.kycMaxLoanAmountSource)}</Badge>
                        </span>
                      )
                    },
                    {
                      label: 'Max collection amount',
                      value: (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span>{formatAmount(effectiveCaps.maxCollectionAmount)}</span>
                          <Badge>{formatEffectiveCapSource(effectiveCaps.maxCollectionAmountSource)}</Badge>
                        </span>
                      )
                    },
                    {
                      label: 'Max payout amount',
                      value: (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span>{formatAmount(effectiveCaps.maxPayoutAmount)}</span>
                          <Badge>{formatEffectiveCapSource(effectiveCaps.maxPayoutAmountSource)}</Badge>
                        </span>
                      )
                    },
                    {
                      label: 'Crypto collection minimum',
                      value: (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span>{formatAmount(effectiveCaps.cryptoProviderCollectionMinimumUsd)}</span>
                          <Badge>{formatEffectiveCapSource(effectiveCaps.cryptoProviderCollectionMinimumUsdSource)}</Badge>
                        </span>
                      )
                    },
                    {
                      label: 'Send crypto minimum',
                      value: (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span>{formatUsdAmount(effectiveCaps.sendCryptoMinimumUsd)}</span>
                          <Badge>{formatEffectiveCapSource(effectiveCaps.sendCryptoMinimumUsdSource)}</Badge>
                        </span>
                      )
                    }
                  ]}
                />

                <div style={{ fontWeight: 700 }}>Behavior &amp; Flags</div>
                <DetailGrid
                  rows={[
                    {
                      label: 'Transactions eligible for loan eligibility',
                      value: (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span>
                            {effectiveCaps.transactionsEligibleForLoanEligibility === true
                              ? 'Yes'
                              : effectiveCaps.transactionsEligibleForLoanEligibility === false
                                ? 'No'
                                : '—'}
                          </span>
                          <Badge>{formatEffectiveCapSource(effectiveCaps.transactionsEligibleForLoanEligibilitySource)}</Badge>
                        </span>
                      )
                    },
                    {
                      label: 'Show deposit prompt',
                      value: (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span>
                            {effectiveCaps.showDepositPrompt === true
                              ? 'Yes'
                              : effectiveCaps.showDepositPrompt === false
                                ? 'No'
                                : '—'}
                          </span>
                          <Badge>{formatEffectiveCapSource(effectiveCaps.showDepositPromptSource)}</Badge>
                        </span>
                      )
                    },
                    {
                      label: 'Deposit prompt threshold',
                      value: (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span>{formatAmount(effectiveCaps.depositPromptThresholdAmount)}</span>
                          <Badge>{formatEffectiveCapSource(effectiveCaps.depositPromptThresholdAmountSource)}</Badge>
                        </span>
                      )
                    }
                  ]}
                />

                <div style={{ fontWeight: 700 }}>Loan Policy Inputs</div>
                <DetailGrid
                  rows={[
                    {
                      label: 'Base loan eligibility percent',
                      value: (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span>
                            {effectiveCaps.baseLoanEligibilityPercent === null || effectiveCaps.baseLoanEligibilityPercent === undefined
                              ? '—'
                              : `${formatAmount(effectiveCaps.baseLoanEligibilityPercent)}%`}
                          </span>
                          <Badge>{formatEffectiveCapSource(effectiveCaps.baseLoanEligibilityPercentSource)}</Badge>
                        </span>
                      )
                    },
                    {
                      label: 'Extra loan eligibility amount',
                      value: (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span>{formatAmount(effectiveCaps.extraLoanEligibilityAmount)}</span>
                          <Badge>{formatEffectiveCapSource(effectiveCaps.extraLoanEligibilityAmountSource)}</Badge>
                        </span>
                      )
                    }
                  ]}
                />

                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  Use <strong>Available Eligibility</strong> as the current borrowable amount. These values are resolved caps and policy inputs, not current borrowing capacity.
                </div>
              </div>
            )}
          </div>

          {pricingError && <div style={{ marginTop: '0.6rem', color: '#b91c1c', fontWeight: 700 }}>{pricingError}</div>}
        </div>
      </div></details></NonRegulatorContent>

      <NonRegulatorContent><details className="card account-setting" key={`crypto-provider-collection-limits-${resolvedAccountId}`}><summary>Crypto Provider Collection Limits</summary><div className="account-setting__body" style={{ padding: '1rem', ...fadeInStyle(!customPricingLoading) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Account-level override for the global crypto collection minimum.
            </div>
          </div>
          <button
            type="button"
            className="btn-neutral btn-sm"
            onClick={() => loadCustomPricing(resolvedAccountId)}
            disabled={customPricingLoading || cryptoCollectionMinimumSaving || resolvedAccountId === null || resolvedAccountId === undefined}
          >
            {customPricingLoading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {(cryptoCollectionMinimumError || cryptoCollectionMinimumInfo) && (
          <div style={{ marginTop: '0.5rem', color: cryptoCollectionMinimumError ? '#b91c1c' : '#15803d', fontWeight: 700 }}>
            {cryptoCollectionMinimumError || cryptoCollectionMinimumInfo}
          </div>
        )}

        <div style={{ marginTop: '0.75rem' }}>
          <DetailGrid
            rows={[
              {
                label: 'Account crypto collection minimum override (USD)',
                value: customPricing?.cryptoProviderCollectionMinimumUsd ?? 'Use global minimum'
              }
            ]}
          />
        </div>

        <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 'min(260px, 100%)', flex: 1 }}>
            <span>Minimum amount override (USD)</span>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={cryptoCollectionMinimumOverride}
              onChange={(e) => setCryptoCollectionMinimumOverride(e.target.value)}
              placeholder="Leave blank to use the global minimum"
              disabled={customPricingLoading || cryptoCollectionMinimumSaving || resolvedAccountId === null || resolvedAccountId === undefined}
            />
            <span style={{ color: 'var(--muted)', fontSize: '12px' }}>
              Overrides the global crypto collection minimum for this account only. Leave blank to use the global minimum.
            </span>
          </label>
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => saveCryptoCollectionMinimumOverride()}
            disabled={customPricingLoading || cryptoCollectionMinimumSaving || resolvedAccountId === null || resolvedAccountId === undefined}
          >
            {cryptoCollectionMinimumSaving ? 'Saving…' : 'Save override'}
          </button>
          <button
            type="button"
            className="btn-neutral btn-sm"
            onClick={() => saveCryptoCollectionMinimumOverride('')}
            disabled={
              customPricingLoading ||
              cryptoCollectionMinimumSaving ||
              resolvedAccountId === null ||
              resolvedAccountId === undefined ||
              (customPricing?.cryptoProviderCollectionMinimumUsd === null || customPricing?.cryptoProviderCollectionMinimumUsd === undefined)
            }
          >
            Clear override
          </button>
        </div>
      </div></details></NonRegulatorContent>

      <details className="card account-setting" key={`custom-fee-overrides-${resolvedAccountId}`}><summary>Custom Fee Overrides</summary><div className="account-setting__body" style={{ padding: '1rem', ...fadeInStyle(!feeConfigsLoading) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Per-account fee rules and fee charging policy exceptions. Leave PMPP blank for account-wide action overrides.
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              For swaps, pricing precedence is: account pair override, then global pair rule, then account-wide swap rule, then global swap rule.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => loadFeeConfigs(resolvedAccountId)} disabled={feeConfigsLoading}>
              {feeConfigsLoading ? 'Loading…' : 'Reload'}
            </button>
            <button type="button" className="btn-primary btn-sm" onClick={() => { resetFeeForm(); setShowFeeForm(true); }}>
              Add override
            </button>
          </div>
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          {feeConfigsError && <div style={{ color: '#b91c1c', fontWeight: 700, marginBottom: '0.4rem' }}>{feeConfigsError}</div>}
          {feeConfigsLoading && <div style={{ color: 'var(--muted)' }}>Loading fee overrides…</div>}
          {!feeConfigsLoading && feeConfigs.length === 0 && <div style={{ color: 'var(--muted)' }}>No fee overrides.</div>}
          {!feeConfigsLoading && feeConfigs.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '720px' }}>
                <thead>
                  <tr>
                          {['Action', 'Service', 'From', 'To', 'PMPP', 'Country', 'Provider %', 'Provider flat', 'Our %', 'Our flat', 'Amount range', 'Fee mode', 'Updated', ''].map((h) => (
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
                      <RegulatorField field="fromCryptoProductId"><td style={{ padding: '0.45rem' }}>{fee.fromCryptoProductId ? getCryptoProductLabel(fee.fromCryptoProductId) : '—'}</td></RegulatorField>
                      <RegulatorField field="toCryptoProductId"><td style={{ padding: '0.45rem' }}>{fee.toCryptoProductId ? getCryptoProductLabel(fee.toCryptoProductId) : '—'}</td></RegulatorField>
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
                            <td style={{ padding: '0.45rem' }}>{formatFeeAmountRange(fee.minAmount, fee.maxAmount)}</td>
                            <td style={{ padding: '0.45rem' }}>
                              {String(fee.feeApplicationMode || '').toUpperCase() === 'INCLUSIVE'
                                ? 'Recipient pays'
                                : String(fee.feeApplicationMode || '').toUpperCase() === 'EXCLUSIVE'
                                  ? 'Sender pays'
                                  : 'Use inherited default'}
                            </td>
                            <td style={{ padding: '0.45rem' }}>{fee.updatedAt ? formatDateTime(fee.updatedAt) : '—'}</td>
                      <td className="data-table__cell--actions" style={{ padding: '0.45rem' }}><TableActions>
                        <button type="button" className="btn-neutral btn-sm" onClick={() => openFeeForm(fee)}>
                          Edit
                        </button>
                        <button type="button" className="btn-danger btn-sm" onClick={() => deleteFee(fee)}>
                          Delete
                        </button>
                      </TableActions></td>
                    </tr></RegulatorRecord>
                  ))}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
        </div>
      </div></details>

      <details className="card account-setting" key={`custom-payment-method-rules-${resolvedAccountId}`}><summary>Custom Payment Method Rules</summary><div className="account-setting__body" style={{ padding: '1rem', ...fadeInStyle(!paymentMethodActionConfigsLoading) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Account-level overrides for payment method filtering. If none exist, global defaults apply.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => loadPaymentMethodActionConfigs(resolvedAccountId)} disabled={paymentMethodActionConfigsLoading}>
              {paymentMethodActionConfigsLoading ? 'Loading…' : 'Reload'}
            </button>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => {
                resetPaymentMethodActionForm();
                setShowPaymentMethodActionForm(true);
              }}
            >
              Add custom rule
            </button>
          </div>
        </div>

        <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.75rem' }}>
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: '10px',
              padding: '0.75rem',
              background: paymentMethodActionConfigs.length ? '#ecfdf3' : '#eff6ff',
              color: paymentMethodActionConfigs.length ? '#166534' : '#1d4ed8',
              fontWeight: 700
            }}
          >
            {paymentMethodActionConfigs.length ? 'Custom rules active for this account' : 'Using global defaults'}
          </div>
          {paymentMethodActionConfigsError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{paymentMethodActionConfigsError}</div>}
          {paymentMethodActionConfigsLoading && <div style={{ color: 'var(--muted)' }}>Loading payment method rules…</div>}
          {!paymentMethodActionConfigsLoading && paymentMethodActionConfigs.length === 0 && (
            <div style={{ color: 'var(--muted)' }}>No custom payment method rules.</div>
          )}
          {!paymentMethodActionConfigsLoading && paymentMethodActionConfigs.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1120px' }}>
                <thead>
                  <tr>
                    {['Action', 'Country', 'Rank', 'Active', 'Local MM for USD wallet', 'Include Types', 'Exclude Types', 'Include Names', 'Exclude Names', 'Updated', ''].map((h) => (
                      <RegulatorField field={h} key={h}><th key={h} style={{ textAlign: 'left', padding: '0.45rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                        {h}
                      </th></RegulatorField>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paymentMethodActionConfigs.map((rule) => (
                    <RegulatorRecord record={rule} key={rule.id}><tr key={rule.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '0.45rem' }}>{rule.action || '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{rule.countryCode || '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{rule.rank ?? 0}</td>
                      <td style={{ padding: '0.45rem' }}>{rule.active ? 'Yes' : 'No'}</td>
                      <RegulatorField field="allowLocalMobileMoneyForUsdWallet"><td style={{ padding: '0.45rem' }}>{formatAllowLocalMobileMoney(rule.allowLocalMobileMoneyForUsdWallet)}</td></RegulatorField>
                      <td style={{ padding: '0.45rem' }}>{Array.isArray(rule.includeTypes) && rule.includeTypes.length ? <RegulatorList values={rule.includeTypes} separator={', '} /> : '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{Array.isArray(rule.excludeTypes) && rule.excludeTypes.length ? <RegulatorList values={rule.excludeTypes} separator={', '} /> : '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{Array.isArray(rule.includeNames) && rule.includeNames.length ? <RegulatorList values={rule.includeNames} separator={', '} /> : '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{Array.isArray(rule.excludeNames) && rule.excludeNames.length ? <RegulatorList values={rule.excludeNames} separator={', '} /> : '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{rule.updatedAt ? formatDateTime(rule.updatedAt) : '—'}</td>
                      <td className="data-table__cell--actions" style={{ padding: '0.45rem' }}><TableActions>
                        <button type="button" className="btn-neutral btn-sm" onClick={() => openPaymentMethodActionForm(rule)}>
                          Edit
                        </button>
                        <button type="button" className="btn-danger btn-sm" onClick={() => deletePaymentMethodActionRule(rule)}>
                          Delete
                        </button>
                      </TableActions></td>
                    </tr></RegulatorRecord>
                  ))}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
        </div>
      </div></details>

      <details className="card account-setting" key={`bill-product-overrides-${resolvedAccountId}`}><summary>Bill Product Overrides</summary><div className="account-setting__body" style={{ padding: '1rem', ...fadeInStyle(!billProductOverridesLoading) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Per-account enable/disable override. If removed, product falls back to global `is_active`.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => loadBillProductOverrides(resolvedAccountId)} disabled={billProductOverridesLoading}>
              {billProductOverridesLoading ? 'Loading…' : 'Reload'}
            </button>
            <button type="button" className="btn-primary btn-sm" onClick={() => { resetBillProductOverrideForm(); setShowBillProductOverrideForm(true); }}>
              Add override
            </button>
          </div>
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          {billProductOverridesError && <div style={{ color: '#b91c1c', fontWeight: 700, marginBottom: '0.4rem' }}>{billProductOverridesError}</div>}
          {billProductOverridesLoading && <div style={{ color: 'var(--muted)' }}>Loading bill product overrides…</div>}
          {!billProductOverridesLoading && billProductOverrides.length === 0 && <div style={{ color: 'var(--muted)' }}>No bill product overrides.</div>}
          {!billProductOverridesLoading && billProductOverrides.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '700px' }}>
                <thead>
                  <tr>
                    {['Bill product', 'Enabled', 'Note', 'Updated', ''].map((h) => (
                      <RegulatorField field={h} key={h}><th key={h} style={{ textAlign: 'left', padding: '0.45rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                        {h}
                      </th></RegulatorField>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {billProductOverrides.map((override, index) => {
                    const billProductId = override?.billProductId ?? override?.billProduct?.id ?? override?.productId ?? null;
                    const rowKey = override?.id ?? `${billProductId || 'unknown'}-${index}`;
                    return (
                      <RegulatorRecord record={override} key={rowKey}><tr key={rowKey} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '0.45rem' }}>{getBillProductLabel(billProductId)}</td>
                        <td style={{ padding: '0.45rem' }}>
                          <Badge>{override?.enabled ? 'Enabled' : 'Disabled'}</Badge>
                        </td>
                        <td style={{ padding: '0.45rem' }}>{override?.note || '—'}</td>
                        <td style={{ padding: '0.45rem' }}>{override?.updatedAt ? formatDateTime(override.updatedAt) : '—'}</td>
                        <td className="data-table__cell--actions" style={{ padding: '0.45rem' }}><TableActions>
                          <button type="button" className="btn-neutral btn-sm" onClick={() => openBillProductOverrideForm(override)}>
                            Edit
                          </button>
                          <button type="button" className="btn-danger btn-sm" onClick={() => deleteBillProductOverride(override)}>
                            Remove
                          </button>
                        </TableActions></td>
                      </tr></RegulatorRecord>
                    );
                  })}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
        </div>
      </div></details>

      <details className="card account-setting" key={`provider-routing-overrides-${resolvedAccountId}`}><summary>Provider Routing Overrides</summary><div className="account-setting__body" style={{ padding: '1rem', ...fadeInStyle(!providerRoutingLoading) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Account-level payment method/provider routing. Resolution order: account action, account context, account default, then global rules.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => loadProviderRouting(resolvedAccountId)} disabled={providerRoutingLoading}>
              {providerRoutingLoading ? 'Loading…' : 'Reload'}
            </button>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => openProviderRoutingForm()}
            >
              Add override
            </button>
          </div>
        </div>

        <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.75rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.65rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="providerRoutingFilterActive">Active</label>
              <PresentationSelect
                id="providerRoutingFilterActive"
                value={providerRoutingFilters.active}
                onChange={(e) => setProviderRoutingFilters((prev) => ({ ...prev, active: e.target.value }))}
              >
                <option value="">All</option>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </PresentationSelect>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="providerRoutingFilterAction">Action</label>
              <PresentationSelect
                id="providerRoutingFilterAction"
                value={providerRoutingFilters.action}
                onChange={(e) => setProviderRoutingFilters((prev) => ({ ...prev, action: e.target.value }))}
              >
                {providerRoutingFilterActionOptions.map((option) => (
                  <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option || 'all'} value={option}>
                    {option || 'All'}
                  </option>
                ))}
              </PresentationSelect>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="providerRoutingFilterContext">Context</label>
              <PresentationSelect
                id="providerRoutingFilterContext"
                value={providerRoutingFilters.context}
                onChange={(e) => setProviderRoutingFilters((prev) => ({ ...prev, context: e.target.value }))}
              >
                <option value="">All</option>
                {providerRoutingContextOptions.map((option) => (
                  <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option} value={option}>
                    {option}
                  </option>
                ))}
              </PresentationSelect>
            </div>
          </div>

          {providerRoutingError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{providerRoutingError}</div>}
          {providerRoutingLoading && <div style={{ color: 'var(--muted)' }}>Loading provider routing overrides…</div>}
          {!providerRoutingLoading && providerRoutingRows.length === 0 && <div style={{ color: 'var(--muted)' }}>No provider routing overrides.</div>}
          {!providerRoutingLoading && providerRoutingRows.length > 0 && providerRoutingFilteredRows.length === 0 && (
            <div style={{ color: 'var(--muted)' }}>No overrides match the selected filters.</div>
          )}
          {!providerRoutingLoading && providerRoutingFilteredRows.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '980px' }}>
                <thead>
                  <tr>
                    {['Payment method', 'Provider', 'Action', 'Context', 'Rank', 'Active', 'Updated', ''].map((h) => (
                      <RegulatorField field={h} key={h}><th key={h} style={{ textAlign: 'left', padding: '0.45rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                        {h}
                      </th></RegulatorField>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {providerRoutingFilteredRows.map((row) => {
                    const match = pmps.find((p) => String(p.id) === String(row.paymentMethodPaymentProviderId));
                    const methodName = paymentMethodAdminLabel(row, match ? paymentMethodRouteAdminLabel(match) : '—');
                    const providerName = row.providerName || row.paymentProviderName || match?.paymentProviderName || '—';
                    return (
                      <RegulatorRecord record={row} key={row.id}><tr key={row.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '0.45rem' }}>{methodName}</td>
                        <td style={{ padding: '0.45rem' }}>{providerName}</td>
                        <td style={{ padding: '0.45rem' }}>{row.action || '—'}</td>
                        <td style={{ padding: '0.45rem' }}>{row.context || '—'}</td>
                        <td style={{ padding: '0.45rem' }}>{row.rank ?? 1}</td>
                        <td style={{ padding: '0.45rem' }}>{row.active ? 'Yes' : 'No'}</td>
                        <td style={{ padding: '0.45rem' }}>{row.updatedAt ? formatDateTime(row.updatedAt) : '—'}</td>
                        <td className="data-table__cell--actions" style={{ padding: '0.45rem' }}><TableActions>
                          <button type="button" className="btn-neutral btn-sm" onClick={() => openProviderRoutingForm(row)}>
                            Edit
                          </button>
                          {row.active && (
                            <button type="button" className="btn-neutral btn-sm" onClick={() => disableProviderRouting(row)}>
                              Disable
                            </button>
                          )}
                          <button type="button" className="btn-danger btn-sm" onClick={() => deleteProviderRouting(row)}>
                            Delete
                          </button>
                        </TableActions></td>
                      </tr></RegulatorRecord>
                    );
                  })}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
        </div>
      </div></details>

      <details className="card account-setting" key={`card-provider-status-overrides-${resolvedAccountId}`}><summary>Card Provider Status Overrides</summary><div className="account-setting__body" style={{ padding: '1rem', ...fadeInStyle(!cardProviderStatusLoading) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Override card product/provider availability for this account or its email. Account overrides take priority over email overrides.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => loadCardProviderStatusOverrides(resolvedAccountId, accountView)} disabled={cardProviderStatusLoading}>
              {cardProviderStatusLoading ? 'Loading…' : 'Reload'}
            </button>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => {
                resetCardProviderStatusForm();
                setShowCardProviderStatusForm(true);
              }}
            >
              Add override
            </button>
          </div>
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          {cardProviderStatusError && <div style={{ color: '#b91c1c', fontWeight: 700, marginBottom: '0.4rem' }}>{cardProviderStatusError}</div>}
          {cardProviderStatusLoading && <div style={{ color: 'var(--muted)' }}>Loading card provider status overrides…</div>}
          {!cardProviderStatusLoading && cardProviderStatusOverrides.length === 0 && <div style={{ color: 'var(--muted)' }}>No card provider status overrides.</div>}
          {!cardProviderStatusLoading && cardProviderStatusOverrides.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '720px' }}>
                <thead>
                  <tr>
                    {['Target', 'Product / Provider', 'Override', 'Updated', ''].map((h) => (
                      <RegulatorField field={h} key={h}><th key={h} style={{ textAlign: 'left', padding: '0.45rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                        {h}
                      </th></RegulatorField>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cardProviderStatusOverrides.map((override) => {
                    const match = cardProductCardProviders.find((c) => String(c.id) === String(override.cardProductCardProviderId));
                    const targetLabel = override.email ? `Email: ${override.email}` : `Account: #${override.accountId || resolvedAccountId}`;
                    return (
                      <RegulatorRecord record={override} key={override.id}><tr key={override.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '0.45rem' }}>{targetLabel}</td>
                        <td style={{ padding: '0.45rem' }}>{match ? cardProductProviderLabel(match) : override.cardProductCardProviderId}</td>
                        <td style={{ padding: '0.45rem' }}>
                          <Badge>{override.active ? 'Exposed' : 'Hidden'}</Badge>
                        </td>
                        <td style={{ padding: '0.45rem' }}>{override.updatedAt ? formatDateTime(override.updatedAt) : '—'}</td>
                        <td className="data-table__cell--actions" style={{ padding: '0.45rem' }}><TableActions>
                          <button type="button" className="btn-neutral btn-sm" onClick={() => openCardProviderStatusForm(override)}>
                            Edit
                          </button>
                          <button type="button" className="btn-danger btn-sm" onClick={() => deleteCardProviderStatusOverride(override)}>
                            Delete
                          </button>
                        </TableActions></td>
                      </tr></RegulatorRecord>
                    );
                  })}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
        </div>
      </div></details>

      <details className="card account-setting" key={`custom-card-pricing-${resolvedAccountId}`}><summary>Custom Card Pricing</summary><div className="account-setting__body" style={{ padding: '1rem', ...fadeInStyle(!cardPricesLoading) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>Overrides card price per product/provider for this account.</div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => loadCardPrices(resolvedAccountId)} disabled={cardPricesLoading}>
              {cardPricesLoading ? 'Loading…' : 'Reload'}
            </button>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => {
                resetCardPriceForm();
                setShowCardPriceForm(true);
              }}
            >
              Add override
            </button>
          </div>
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          {cardPricesError && <div style={{ color: '#b91c1c', fontWeight: 700, marginBottom: '0.4rem' }}>{cardPricesError}</div>}
          {cardPricesLoading && <div style={{ color: 'var(--muted)' }}>Loading card price overrides…</div>}
          {!cardPricesLoading && cardPrices.length === 0 && <div style={{ color: 'var(--muted)' }}>No card price overrides.</div>}
          {!cardPricesLoading && cardPrices.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '560px' }}>
                <thead>
                  <tr>
                    {['Product / Provider', 'Price', 'Updated', ''].map((h) => (
                      <RegulatorField field={h} key={h}><th key={h} style={{ textAlign: 'left', padding: '0.45rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                        {h}
                      </th></RegulatorField>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cardPrices.map((override) => (
                    <RegulatorRecord record={override} key={override.id}><tr key={override.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '0.45rem' }}>
                        {(() => {
                          const match = cardProductCardProviders.find((c) => String(c.id) === String(override.cardProductCardProviderId));
                          if (match) {
                            return `${match.cardBrandName || match.productName || 'Product'} → ${match.cardProviderName || 'Provider'}`;
                          }
                          return override.cardProductCardProviderId;
                        })()}
                      </td>
                      <td style={{ padding: '0.45rem' }}>{override.price}</td>
                      <td style={{ padding: '0.45rem' }}>{override.updatedAt ? formatDateTime(override.updatedAt) : '—'}</td>
                      <td className="data-table__cell--actions" style={{ padding: '0.45rem' }}><TableActions>
                        <button type="button" className="btn-neutral btn-sm" onClick={() => openCardPriceForm(override)}>
                          Edit
                        </button>
                        <button type="button" className="btn-danger btn-sm" onClick={() => deleteCardPrice(override)}>
                          Delete
                        </button>
                      </TableActions></td>
                    </tr></RegulatorRecord>
                  ))}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
        </div>
      </div></details>

      <NonRegulatorContent><details className="card account-setting" key={`custom-crypto-rates-${resolvedAccountId}`}><summary>Custom Crypto Rates</summary><div className="account-setting__body" style={{ padding: '1rem', ...fadeInStyle(!cryptoRatesLoading) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>Override ask/bid spreads per crypto product for this account.</div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => loadCryptoRates(resolvedAccountId)} disabled={cryptoRatesLoading}>
              {cryptoRatesLoading ? 'Loading…' : 'Reload'}
            </button>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => {
                resetCryptoRateForm();
                setShowCryptoRateForm(true);
              }}
            >
              Add override
            </button>
          </div>
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          {cryptoRatesError && <div style={{ color: '#b91c1c', fontWeight: 700, marginBottom: '0.4rem' }}>{cryptoRatesError}</div>}
          {cryptoRatesLoading && <div style={{ color: 'var(--muted)' }}>Loading crypto rate overrides…</div>}
          {!cryptoRatesLoading && cryptoRates.length === 0 && <div style={{ color: 'var(--muted)' }}>No crypto rate overrides.</div>}
          {!cryptoRatesLoading && cryptoRates.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '560px' }}>
                <thead>
                  <tr>
                    {['Product', 'Ask', 'Bid', 'Updated', ''].map((h) => (
                      <RegulatorField field={h} key={h}><th key={h} style={{ textAlign: 'left', padding: '0.45rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                        {h}
                      </th></RegulatorField>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cryptoRates.map((override) => (
                    <RegulatorRecord record={override} key={override.id}><tr key={override.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <RegulatorField field="cryptoProductId"><td style={{ padding: '0.45rem' }}>
                        {(() => {
                          const match = cryptoProducts.find((p) => String(p.id) === String(override.cryptoProductId));
                          return match?.name || match?.displayName || match?.symbol || override.cryptoProductId;
                        })()}
                      </td></RegulatorField>
                      <td style={{ padding: '0.45rem' }}>
                        {override.ask === null || override.ask === undefined ? '—' : `${override.ask}%`}
                      </td>
                      <td style={{ padding: '0.45rem' }}>
                        {override.bid === null || override.bid === undefined ? '—' : `${override.bid}%`}
                      </td>
                      <td style={{ padding: '0.45rem' }}>{override.updatedAt ? formatDateTime(override.updatedAt) : '—'}</td>
                      <td className="data-table__cell--actions" style={{ padding: '0.45rem' }}><TableActions>
                        <button type="button" className="btn-neutral btn-sm" onClick={() => openCryptoRateForm(override)}>
                          Edit
                        </button>
                        <button type="button" className="btn-danger btn-sm" onClick={() => deleteCryptoRate(override)}>
                          Delete
                        </button>
                      </TableActions></td>
                    </tr></RegulatorRecord>
                  ))}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
        </div>
      </div></details></NonRegulatorContent>

      <NonRegulatorContent><details className="card account-setting" key={`custom-crypto-limits-${resolvedAccountId}`}><summary>Custom Crypto Limits</summary><div className="account-setting__body" style={{ padding: '1rem', ...fadeInStyle(!cryptoLimitsLoading) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>Daily USD limits per crypto network for this account.</div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => loadCryptoLimits(resolvedAccountId)} disabled={cryptoLimitsLoading}>
              {cryptoLimitsLoading ? 'Loading…' : 'Reload'}
            </button>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => {
                resetCryptoLimitForm();
                setShowCryptoLimitForm(true);
              }}
            >
              Add override
            </button>
          </div>
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          {cryptoLimitsError && <div style={{ color: '#b91c1c', fontWeight: 700, marginBottom: '0.4rem' }}>{cryptoLimitsError}</div>}
          {cryptoLimitsLoading && <div style={{ color: 'var(--muted)' }}>Loading crypto limits…</div>}
          {!cryptoLimitsLoading && cryptoLimits.length === 0 && <div style={{ color: 'var(--muted)' }}>No crypto limits.</div>}
          {!cryptoLimitsLoading && cryptoLimits.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '720px' }}>
                <thead>
                  <tr>
                    {['Network', 'Buy (USD)', 'Sell (USD)', 'Send (USD)', 'Receive (USD)', 'Swap (USD)', 'Updated', ''].map((h) => (
                      <RegulatorField field={h} key={h}><th key={h} style={{ textAlign: 'left', padding: '0.45rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                        {h}
                      </th></RegulatorField>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cryptoLimits.map((override) => (
                    <RegulatorRecord record={override} key={override.id}><tr key={override.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <RegulatorField field="cryptoProductCryptoNetworkId"><td style={{ padding: '0.45rem' }}>
                        {(() => {
                          const match = cryptoNetworks.find((c) => String(c.id) === String(override.cryptoProductCryptoNetworkId));
                          if (match) {
                            const prod = match.cryptoProductName || match.cryptoProductDisplayName || match.cryptoProductSymbol || 'Product';
                            const net = match.cryptoNetworkName || match.cryptoNetworkDisplayName || 'Network';
                            return `${prod} • ${net}`;
                          }
                          return override.cryptoProductCryptoNetworkId;
                        })()}
                      </td></RegulatorField>
                      <td style={{ padding: '0.45rem' }}>{override.dailyBuyLimitUsd ?? '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{override.dailySellLimitUsd ?? '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{override.dailySendLimitUsd ?? '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{override.dailyReceiveLimitUsd ?? '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{override.dailySwapLimitUsd ?? '—'}</td>
                      <td style={{ padding: '0.45rem' }}>{override.updatedAt ? formatDateTime(override.updatedAt) : '—'}</td>
                      <td className="data-table__cell--actions" style={{ padding: '0.45rem' }}><TableActions>
                        <button type="button" className="btn-neutral btn-sm" onClick={() => openCryptoLimitForm(override)}>
                          Edit
                        </button>
                        <button type="button" className="btn-danger btn-sm" onClick={() => deleteCryptoLimit(override)}>
                          Delete
                        </button>
                      </TableActions></td>
                    </tr></RegulatorRecord>
                  ))}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
        </div>
      </div></details></NonRegulatorContent>

      <NonRegulatorContent><details className="card account-setting" key={`custom-loan-rates-${resolvedAccountId}`}><summary>Custom Loan Rates</summary><div className="account-setting__body" style={{ padding: '1rem', ...fadeInStyle(!loanRatesLoading) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>

            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>Override interest percentage per loan product for this account.</div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => loadLoanRates(resolvedAccountId)} disabled={loanRatesLoading}>
              {loanRatesLoading ? 'Loading…' : 'Reload'}
            </button>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => {
                resetLoanRateForm();
                setShowLoanRateForm(true);
              }}
            >
              Add override
            </button>
          </div>
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          {loanRatesError && <div style={{ color: '#b91c1c', fontWeight: 700, marginBottom: '0.4rem' }}>{loanRatesError}</div>}
          {loanRatesLoading && <div style={{ color: 'var(--muted)' }}>Loading loan rate overrides…</div>}
          {!loanRatesLoading && loanRates.length === 0 && <div style={{ color: 'var(--muted)' }}>No loan rate overrides.</div>}
          {!loanRatesLoading && loanRates.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '560px' }}>
                <thead>
                  <tr>
                    {['Loan product', 'Interest %', 'Updated', ''].map((h) => (
                      <RegulatorField field={h} key={h}><th key={h} style={{ textAlign: 'left', padding: '0.45rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                        {h}
                      </th></RegulatorField>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loanRates.map((override) => (
                    <RegulatorRecord record={override} key={override.id}><tr key={override.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <RegulatorField field="loanProductId"><td style={{ padding: '0.45rem' }}>
                        {(() => {
                          const match = loanProducts.find((l) => String(l.id) === String(override.loanProductId));
                          return match?.title || override.loanProductId;
                        })()}
                      </td></RegulatorField>
                      <td style={{ padding: '0.45rem' }}>{override.interestPercentage}</td>
                      <td style={{ padding: '0.45rem' }}>{override.updatedAt ? formatDateTime(override.updatedAt) : '—'}</td>
                      <td className="data-table__cell--actions" style={{ padding: '0.45rem' }}><TableActions>
                        <button type="button" className="btn-neutral btn-sm" onClick={() => openLoanRateForm(override)}>
                          Edit
                        </button>
                        <button type="button" className="btn-danger btn-sm" onClick={() => deleteLoanRate(override)}>
                          Delete
                        </button>
                      </TableActions></td>
                    </tr></RegulatorRecord>
                  ))}
                </tbody>
              </ResponsiveTable>
            </div>
          )}
        </div>
      </div></details></NonRegulatorContent>

      {txView?.length > 0 && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', ...fadeInStyle(!loading) }}>
          <div style={{ fontWeight: 700 }}>Recent transactions</div>
          <div style={{ overflowX: 'auto' }}>
            <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1100px' }}>
              <thead>
                <tr>
                  {['ID', 'Created', 'Reference', 'Action', 'Status', 'Amount', 'Method', 'Customer', 'Actions'].map((label) => (
                    <RegulatorField field={label} key={label}><th key={label} style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid #e5e7eb', color: '#6b7280' }}>
                      {label}
                    </th></RegulatorField>
                  ))}
                </tr>
              </thead>
              <tbody>
                {txView.map((txn) => {
                  const transactionId = txn.transactionId || txn.id;
                  return (
                    <RegulatorRecord record={txn} key={transactionId || txn.reference}><tr key={transactionId || txn.reference} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.5rem' }}>{transactionId ?? '—'}</td>
                      <td style={{ padding: '0.5rem' }}>{formatDateTime(txn.createdAt)}</td>
                      <td style={{ padding: '0.5rem' }}>{txn.reference || '—'}</td>
                      <td style={{ padding: '0.5rem' }}>{txn.action || '—'}</td>
                      <td style={{ padding: '0.5rem' }}>
                        <Badge>{txn.status || '—'}</Badge>
                      </td>
                      <td style={{ padding: '0.5rem' }}>
                        {`${txn.amount ?? '—'} ${txn.currency || ''}`.trim()}
                      </td>
                      <td style={{ padding: '0.5rem' }}>{paymentMethodAdminLabel(txn)}</td>
                      <td style={{ padding: '0.5rem' }}>{txn.customer || '—'}</td>
                      <td style={{ padding: '0.5rem' }}>
                        {transactionId ? (
                          <Link href={`/dashboard/transactions?transactionId=${encodeURIComponent(transactionId)}`} className="btn-neutral btn-sm">
                            View
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr></RegulatorRecord>
                  );
                })}
              </tbody>
            </ResponsiveTable>
          </div>
        </div>
      )}

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', ...fadeInStyle(!notificationsLoading) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <div style={{ fontWeight: 700 }}>Notification history</div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>Latest notifications sent to this account.</div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-neutral btn-sm"
              onClick={() => loadNotifications(resolvedAccountId)}
              disabled={notificationsLoading || resolvedAccountId === null || resolvedAccountId === undefined}
            >
              {notificationsLoading ? 'Loading…' : 'Refresh'}
            </button>
            <button
              type="button"
              className="btn-neutral btn-sm"
              onClick={() => setNotificationsPage((prev) => Math.max(0, prev - 1))}
              disabled={notificationsLoading || !notificationsCanPrev}
            >
              ← Prev
            </button>
            <button
              type="button"
              className="btn-neutral btn-sm"
              onClick={() => setNotificationsPage((prev) => prev + 1)}
              disabled={notificationsLoading || !notificationsCanNext}
            >
              Next →
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: 'min(140px, 100%)' }}>
            <span>Page</span>
            <input
              type="number"
              min={0}
              value={notificationsPage}
              onChange={(e) => setNotificationsPage(Math.max(0, Number(e.target.value)))}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: 'min(140px, 100%)' }}>
            <span>Size</span>
            <input
              type="number"
              min={1}
              max={50}
              value={notificationsSize}
              onChange={(e) => {
                const next = Math.min(50, Math.max(1, Number(e.target.value)));
                setNotificationsSize(next);
                setNotificationsPage(0);
              }}
            />
          </label>
          {notificationsMeta.totalElements !== null && (
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              {notificationsMeta.totalElements} notifications total
              {notificationsMeta.totalPages !== null && notificationsMeta.totalPages > 0 ? ` · page ${notificationsPage + 1}/${notificationsMeta.totalPages}` : ''}
            </div>
          )}
        </div>

        {notificationsError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{notificationsError}</div>}
        {resolvedAccountId === null || resolvedAccountId === undefined ? (
          <div style={{ color: 'var(--muted)' }}>No account loaded.</div>
        ) : notificationsLoading ? (
          <div style={{ color: 'var(--muted)' }}>Loading notifications…</div>
        ) : notificationRows.length === 0 ? (
          <div style={{ color: 'var(--muted)' }}>No notifications yet.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <ResponsiveTable style={{ width: '100%', borderCollapse: 'collapse', minWidth: '760px' }}>
              <thead>
                <tr>
                  {['Created', 'Category', 'Subject', 'Body', 'Data', 'Read', 'Archived'].map((label) => (
                    <RegulatorField field={label} key={label}><th key={label} style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid #e5e7eb', color: '#6b7280' }}>
                      {label}
                    </th></RegulatorField>
                  ))}
                </tr>
              </thead>
              <tbody>
                {notificationRows.map((note) => (
                  <RegulatorRecord record={note} key={note.id}><tr key={note.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '0.5rem' }}>{formatDateTime(note.createdAt)}</td>
                    <td style={{ padding: '0.5rem' }}>{note.category || '—'}</td>
                    <td style={{ padding: '0.5rem' }}>{note.subject || '—'}</td>
                    <td style={{ padding: '0.5rem', maxWidth: '240px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{note.body || '—'}</span>
                        {note.body && (
                          <button
                            type="button"
                            onClick={() => setNotificationBodyModal({ subject: note.subject, body: note.body, createdAt: note.createdAt })}
                            style={{ border: 'none', padding: 0, background: 'transparent', color: '#2563eb', textAlign: 'left', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}
                          >
                            See more
                          </button>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '0.5rem', maxWidth: '220px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {formatJsonPreview(note.data, 120)}
                        </span>
                        {note.data !== null && note.data !== undefined && (
                          <button
                            type="button"
                            onClick={() => setNotificationDataModal({ subject: note.subject, data: note.data, createdAt: note.createdAt })}
                            style={{ border: 'none', padding: 0, background: 'transparent', color: '#2563eb', textAlign: 'left', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}
                          >
                            See more
                          </button>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '0.5rem' }}>{note.readAt ? formatDateTime(note.readAt) : 'Unread'}</td>
                    <td style={{ padding: '0.5rem' }}>{note.archivedAt ? formatDateTime(note.archivedAt) : '—'}</td>
                  </tr></RegulatorRecord>
                ))}
              </tbody>
            </ResponsiveTable>
          </div>
        )}
      </div>

      {fiatWallets.length > 0 && (
        <NonRegulatorContent><div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', ...fadeInStyle(!loading) }}>
          <div style={{ fontWeight: 700 }}>Fiat wallets</div>
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            Full fiat wallet balances from `fiatWallets`. The legacy balance above remains the USD wallet balance for backward compatibility.
          </div>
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
                    <RegulatorField field="balance"><td style={{ padding: '0.5rem', fontWeight: 800 }}>{formatAmountWithCurrency(wallet.balance, wallet.currency)}</td></RegulatorField>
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
        </div></NonRegulatorContent>
      )}

      {cryptoWallets.length > 0 && (
        <NonRegulatorContent><div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', ...fadeInStyle(!loading) }}>
          <div style={{ fontWeight: 700 }}>Crypto wallets</div>
          {(() => {
            const totals = cryptoWallets.reduce((acc, w) => {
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
                <span style={{ color: 'var(--muted)', fontSize: '13px' }}>Totals by currency:</span>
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
                  {['ID', 'Product', 'Network', 'Balance', 'Actions'].map((label) => (
                    <RegulatorField field={label} key={label}><th key={label} style={{ textAlign: 'left', padding: '0.5rem', borderBottom: '1px solid #e5e7eb', color: '#6b7280' }}>
                      {label}
                    </th></RegulatorField>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cryptoWallets.map((wallet) => (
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
                    <td style={{ padding: '0.5rem' }}>
                      <button type="button" className="btn-success btn-sm" onClick={() => openCryptoCredit(wallet)}>
                        Credit
                      </button>
                    </td>
                  </tr></RegulatorRecord>
                ))}
              </tbody>
            </ResponsiveTable>
          </div>
        </div></NonRegulatorContent>
      )}

      {notificationBodyModal && (
        <Modal title={notificationBodyModal.subject ? `Notification: ${notificationBodyModal.subject}` : 'Notification body'} onClose={() => setNotificationBodyModal(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {notificationBodyModal.createdAt && (
              <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{formatDateTime(notificationBodyModal.createdAt)}</div>
            )}
            <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: '14px' }}>
              {notificationBodyModal.body || '—'}
            </div>
          </div>
        </Modal>
      )}

      {notificationDataModal && (
        <Modal title={notificationDataModal.subject ? `Notification data: ${notificationDataModal.subject}` : 'Notification data'} onClose={() => setNotificationDataModal(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {notificationDataModal.createdAt && (
              <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{formatDateTime(notificationDataModal.createdAt)}</div>
            )}
            <NonRegulatorContent><pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: '13px' }}>
              {formatJsonFull(notificationDataModal.data)}
            </pre></NonRegulatorContent>
          </div>
        </Modal>
      )}

      {showPricingForm && (
        <NonRegulatorContent><Modal title={`${customPricing ? 'Edit' : 'Add'} custom KYC caps`} onClose={() => (!pricingSaving ? setShowPricingForm(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              Deposit prompt default: {globalDepositPromptStatus} • Account flag: {accountDepositPromptFeatureFlagStatus} • Default threshold:{' '}
              {formatDepositPromptThresholdValue(walletPolicyReference?.depositPromptThresholdAmount, { empty: 'Client fallback' })}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="extraLoanEligibilityAmount">Extra loan eligibility amount</label>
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
                <label htmlFor="baseLoanEligibilityPercent">Base loan eligibility percent (optional)</label>
                <input
                  id="baseLoanEligibilityPercent"
                  type="number"
                  min="0"
                  step="0.01"
                  value={pricingBaseLoanPercent}
                  onChange={(e) => setPricingBaseLoanPercent(e.target.value)}
                  placeholder="35"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="maxCollectionAmount">Max collection amount (optional)</label>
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
                <label htmlFor="maxPayoutAmount">Max payout amount (optional)</label>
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
                <label htmlFor="pricingShowDepositPromptOverride">Account Deposit Prompt Override</label>
                <PresentationSelect
                  id="pricingShowDepositPromptOverride"
                  value={pricingShowDepositPromptOverride}
                  onChange={(e) => setPricingShowDepositPromptOverride(e.target.value)}
                >
                  <option value="GLOBAL">Use global default</option>
                  <option value="ENABLED">Force on</option>
                  <option value="DISABLED">Force off</option>
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="pricingDepositPromptThresholdOverride">Account Deposit Prompt Threshold Override</label>
                <input
                  id="pricingDepositPromptThresholdOverride"
                  type="number"
                  min="0"
                  step="0.01"
                  value={pricingDepositPromptThresholdOverride}
                  onChange={(e) => setPricingDepositPromptThresholdOverride(e.target.value)}
                  placeholder="Leave empty to inherit the global wallet policy"
                />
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
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="pricingNote">Note (optional)</label>
                <input id="pricingNote" value={pricingNote} onChange={(e) => setPricingNote(e.target.value)} placeholder="VIP customer" />
              </div>
            </div>
            {pricingError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{pricingError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" disabled={pricingSaving} onClick={() => setShowPricingForm(false)}>
                Cancel
              </button>
              <button type="button" className="btn-primary" disabled={pricingSaving} onClick={submitPricing}>
                {pricingSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </Modal></NonRegulatorContent>
      )}

      {showPricingRemove && (
        <NonRegulatorContent><Modal title="Remove custom KYC caps" onClose={() => (!pricingRemoving ? setShowPricingRemove(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ fontWeight: 700 }}>
              Remove custom KYC caps for account <span style={{ fontWeight: 900 }}>{accountView?.accountReference || accountView?.id}</span>?
            </div>
            <div style={{ color: 'var(--muted)' }}>
              This will revert this account to the global/default rules for loan eligibility, deposit prompt behavior, and deposit/withdrawal limits.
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

      {confirmPrompt && (
        <Modal title={confirmPrompt.title || 'Confirm action'} onClose={() => (!confirmLoading ? setConfirmPrompt(null) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ color: 'var(--text)' }}>{confirmPrompt.message || 'Are you sure?'}</div>
            {confirmError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{confirmError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setConfirmPrompt(null)} disabled={confirmLoading}>
                Cancel
              </button>
              <button type="button" className="btn-danger" onClick={handleConfirm} disabled={confirmLoading}>
                {confirmLoading ? 'Working…' : 'Confirm'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showCardholderSync && (
        <Modal title="Create/Retry BridgeCard card holder" onClose={() => (!cardholderSaving ? setShowCardholderSync(false) : null)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              Account ID: <span style={{ fontWeight: 700 }}>{resolvedAccountId ?? '—'}</span>
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              Provide required fields. Sync call can take up to 45 seconds.
            </div>

            <div style={{ fontWeight: 700 }}>Identity</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-idType">ID type *</label>
                <input
                  id="cardholder-idType"
                  value={cardholderForm.identity.idType}
                  onChange={(e) => updateCardholderIdentity('idType', e.target.value)}
                  placeholder="NIGERIAN_BVN_VERIFICATION"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-idNumber">ID number</label>
                <input
                  id="cardholder-idNumber"
                  value={cardholderForm.identity.idNumber}
                  onChange={(e) => updateCardholderIdentity('idNumber', e.target.value)}
                  placeholder="OP0739797"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-bvn">BVN</label>
                <input
                  id="cardholder-bvn"
                  value={cardholderForm.identity.bvn}
                  onChange={(e) => updateCardholderIdentity('bvn', e.target.value)}
                  placeholder="22222222222222"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-gender">Gender</label>
                <input
                  id="cardholder-gender"
                  value={cardholderForm.identity.gender}
                  onChange={(e) => updateCardholderIdentity('gender', e.target.value)}
                  placeholder="M"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-countryIso2">Country ISO2</label>
                <input
                  id="cardholder-countryIso2"
                  value={cardholderForm.identity.countryIso2}
                  onChange={(e) => updateCardholderIdentity('countryIso2', e.target.value)}
                  placeholder="NG"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-selfieImage">Selfie image URL *</label>
                <input
                  id="cardholder-selfieImage"
                  value={cardholderForm.identity.selfieImage}
                  onChange={(e) => updateCardholderIdentity('selfieImage', e.target.value)}
                  placeholder="https://image.com/selfie.jpg"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-idImage">ID front image URL</label>
                <input
                  id="cardholder-idImage"
                  value={cardholderForm.identity.idImage}
                  onChange={(e) => updateCardholderIdentity('idImage', e.target.value)}
                  placeholder="https://image.com/id-front.jpg"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-backIdImage">ID back image URL</label>
                <input
                  id="cardholder-backIdImage"
                  value={cardholderForm.identity.backIdImage}
                  onChange={(e) => updateCardholderIdentity('backIdImage', e.target.value)}
                  placeholder="https://image.com/id-back.jpg"
          />
        </div>
      </div>

            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Provide either BVN or ID number.</div>

            <div style={{ fontWeight: 700 }}>Personal details</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-firstName">First name *</label>
                <input
                  id="cardholder-firstName"
                  value={cardholderForm.firstName}
                  onChange={(e) => updateCardholderField('firstName', e.target.value)}
                  placeholder="John"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-lastName">Last name *</label>
                <input
                  id="cardholder-lastName"
                  value={cardholderForm.lastName}
                  onChange={(e) => updateCardholderField('lastName', e.target.value)}
                  placeholder="Doe"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-phone">Phone *</label>
                <input
                  id="cardholder-phone"
                  value={cardholderForm.phone}
                  onChange={(e) => updateCardholderField('phone', e.target.value)}
                  placeholder="+2348122277789"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-email">Email *</label>
                <input
                  id="cardholder-email"
                  type="email"
                  value={cardholderForm.emailAddress}
                  onChange={(e) => updateCardholderField('emailAddress', e.target.value)}
                  placeholder="testingboy@gmail.com"
                />
              </div>
            </div>

            <div style={{ fontWeight: 700 }}>Address</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-address">Address *</label>
                <input
                  id="cardholder-address"
                  value={cardholderForm.address.address}
                  onChange={(e) => updateCardholderAddress('address', e.target.value)}
                  placeholder="9 Jibowu Street"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-city">City *</label>
                <input
                  id="cardholder-city"
                  value={cardholderForm.address.city}
                  onChange={(e) => updateCardholderAddress('city', e.target.value)}
                  placeholder="Aba North"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-state">State *</label>
                <input
                  id="cardholder-state"
                  value={cardholderForm.address.state}
                  onChange={(e) => updateCardholderAddress('state', e.target.value)}
                  placeholder="Abia"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-country">Country *</label>
                <input
                  id="cardholder-country"
                  value={cardholderForm.address.country}
                  onChange={(e) => updateCardholderAddress('country', e.target.value)}
                  placeholder="Nigeria"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-postalCode">Postal code</label>
                <input
                  id="cardholder-postalCode"
                  value={cardholderForm.address.postalCode}
                  onChange={(e) => updateCardholderAddress('postalCode', e.target.value)}
                  placeholder="1000242"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardholder-houseNo">House no</label>
                <input
                  id="cardholder-houseNo"
                  value={cardholderForm.address.houseNo}
                  onChange={(e) => updateCardholderAddress('houseNo', e.target.value)}
                  placeholder="13"
                />
              </div>
            </div>

            {cardholderError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{cardholderError}</div>}
            {cardholderResult && (
              <div style={{ border: `1px solid var(--border)`, borderRadius: '12px', padding: '0.65rem' }}>
                <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>Result</div>
                <div style={{ display: 'grid', gap: '0.3rem', fontSize: '12px', color: 'var(--muted)' }}>
                  {cardHolderProviderSummary(cardholderResult).map((profile) => (
                    <div key={profile.provider}>
                      {profile.provider}: ref {profile.reference} • status {profile.status} • verified {profile.verified}
                    </div>
                  ))}
                  <div>Legacy/common reference: {cardholderResult?.externalReference ?? '—'}</div>
                  <div>Internal reference: {cardholderResult?.internalReference ?? cardholderResult?.id ?? '—'}</div>
                </div>
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowCardholderSync(false)} disabled={cardholderSaving}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitCardholderSync} disabled={cardholderSaving}>
                {cardholderSaving ? 'Creating…' : 'Create/Retry BridgeCard card holder'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showCredit && (
        <NonRegulatorContent><Modal title="Credit wallet" onClose={() => (!creditLoading ? setShowCredit(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="creditAction">Action</label>
                <PresentationSelect id="creditAction" value={creditAction} onChange={(e) => setCreditAction(e.target.value)}>
                  <option value="MANUAL_ADJUSTMENT">Manual adjustment</option>
                  <option value="BONUS">Bonus</option>
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="creditAmount">Amount</label>
                <input
                  id="creditAmount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={creditAmount}
                  onChange={(e) => setCreditAmount(e.target.value)}
                  placeholder="100.00"
                />
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>amount = net credited to user wallet.</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="creditCurrency">Wallet currency</label>
                <PresentationSelect id="creditCurrency" value={creditCurrency} onChange={(e) => setCreditCurrency(e.target.value)}>
                  <option value="">Select wallet currency</option>
                  {walletCurrencyOptions.map((code) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(code)} key={code} value={code}>{code}</option>
                  ))}
                </PresentationSelect>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>This selects the fiat wallet to credit.</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="creditNote">Note (optional)</label>
                <input
                  id="creditNote"
                  value={creditNote}
                  onChange={(e) => setCreditNote(e.target.value)}
                  placeholder="Optional note shown on receipt"
                />
              </div>
            </div>
            <details style={{ border: '1px solid var(--border)', borderRadius: '10px', padding: '0.6rem 0.75rem' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Advanced (optional)</summary>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem', marginTop: '0.65rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="creditInternalFeeAmount">Internal fee amount</label>
                  <input
                    id="creditInternalFeeAmount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={creditInternalFeeAmount}
                    onChange={(e) => setCreditInternalFeeAmount(e.target.value)}
                    placeholder="20.00"
                  />
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>internalFeeAmount = our fee.</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="creditCommissionAmount">Commission amount</label>
                  <input
                    id="creditCommissionAmount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={creditCommissionAmount}
                    onChange={(e) => setCreditCommissionAmount(e.target.value)}
                    placeholder="5.00"
                  />
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>commissionAmount = commission recorded on the transaction.</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="creditGrossAmount">Gross amount</label>
                  <input
                    id="creditGrossAmount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={creditGrossAmount}
                    onChange={(e) => setCreditGrossAmount(e.target.value)}
                    placeholder="120.00"
                  />
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>grossAmount = net + fee + commission. Leave empty to let backend compute.</div>
                </div>
              </div>
            </details>
            {creditError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{creditError}</div>}
            {creditResult && (
              <div style={{ border: `1px solid var(--border)`, borderRadius: '12px', padding: '0.65rem' }}>
                <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>Credit created</div>
                <div style={{ display: 'grid', gap: '0.3rem', fontSize: '12px', color: 'var(--muted)' }}>
                  <div>Transaction ID: {creditResult?.transactionId ?? '—'}</div>
                  <div>Reference: {creditResult?.reference ?? '—'}</div>
                  <div>Amount: {creditResult?.amount ?? '—'}</div>
                  <div>Internal fee: {creditResult?.internalFeeAmount ?? '—'}</div>
                  <div>Commission: {creditResult?.commissionAmount ?? '—'}</div>
                  <div>Gross amount: {creditResult?.grossAmount ?? '—'}</div>
                </div>
                {creditResult?.transactionId && (
                  <div style={{ marginTop: '0.5rem' }}>
                    <Link href={`/dashboard/transactions?transactionId=${creditResult.transactionId}`} className="btn-neutral">
                      View transaction
                    </Link>
                  </div>
                )}
              </div>
            )}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowCredit(false)} disabled={creditLoading}>
                Cancel
              </button>
              <button type="button" className="btn-success" onClick={submitCredit} disabled={creditLoading}>
                {creditLoading ? 'Crediting…' : 'Credit wallet'}
              </button>
            </div>
          </div>
        </Modal></NonRegulatorContent>
      )}

      {showDebit && (
        <NonRegulatorContent><Modal title="Debit wallet" onClose={() => (!debitLoading ? setShowDebit(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="debitAction">Action</label>
                <PresentationSelect id="debitAction" value={debitAction} onChange={(e) => setDebitAction(e.target.value)}>
                  <option value="MANUAL_ADJUSTMENT">Manual adjustment</option>
                  <option value="WITHDRAW_FROM_WALLET">Withdraw from wallet</option>
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="debitAmount">Amount</label>
                <input
                  id="debitAmount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={debitAmount}
                  onChange={(e) => setDebitAmount(e.target.value)}
                  placeholder="25.00"
                />
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>amount = net/business amount.</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="debitCurrency">Wallet currency</label>
                <PresentationSelect id="debitCurrency" value={debitCurrency} onChange={(e) => setDebitCurrency(e.target.value)}>
                  <option value="">Select wallet currency</option>
                  {walletCurrencyOptions.map((code) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(code)} key={code} value={code}>{code}</option>
                  ))}
                </PresentationSelect>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>This selects the fiat wallet to debit.</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="debitNote">Note (optional)</label>
                <input
                  id="debitNote"
                  value={debitNote}
                  onChange={(e) => setDebitNote(e.target.value)}
                  placeholder="Optional note shown to user"
                />
              </div>
            </div>
            <details style={{ border: '1px solid var(--border)', borderRadius: '10px', padding: '0.6rem 0.75rem' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Advanced (optional)</summary>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem', marginTop: '0.65rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="debitInternalFeeAmount">Internal fee amount</label>
                  <input
                    id="debitInternalFeeAmount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={debitInternalFeeAmount}
                    onChange={(e) => setDebitInternalFeeAmount(e.target.value)}
                    placeholder="2.00"
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="debitCommissionAmount">Commission amount</label>
                  <input
                    id="debitCommissionAmount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={debitCommissionAmount}
                    onChange={(e) => setDebitCommissionAmount(e.target.value)}
                    placeholder="1.00"
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="debitGrossAmount">Gross amount</label>
                  <input
                    id="debitGrossAmount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={debitGrossAmount}
                    onChange={(e) => setDebitGrossAmount(e.target.value)}
                    placeholder="28.00"
                  />
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Debit wallet movement. Leave empty for backend to compute amount + fee + commission.</div>
                </div>
              </div>
            </details>
            {debitError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{debitError}</div>}
            {debitResult && (
              <div style={{ border: `1px solid var(--border)`, borderRadius: '12px', padding: '0.65rem' }}>
                <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>Debit created</div>
                <div style={{ display: 'grid', gap: '0.3rem', fontSize: '12px', color: 'var(--muted)' }}>
                  <div>Transaction ID: {debitResult?.transactionId ?? '—'}</div>
                  <div>Reference: {debitResult?.reference ?? '—'}</div>
                  <div>Amount: {debitResult?.amount ?? '—'}</div>
                  <div>Internal fee: {debitResult?.internalFeeAmount ?? '—'}</div>
                  <div>Commission: {debitResult?.commissionAmount ?? '—'}</div>
                  <div>Gross amount: {debitResult?.grossAmount ?? '—'}</div>
                </div>
                {debitResult?.transactionId && (
                  <div style={{ marginTop: '0.5rem' }}>
                    <Link href={`/dashboard/transactions?transactionId=${debitResult.transactionId}`} className="btn-neutral">
                      View transaction
                    </Link>
                  </div>
                )}
              </div>
            )}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowDebit(false)} disabled={debitLoading}>
                Close
              </button>
              <button type="button" className="btn-danger" onClick={submitDebit} disabled={debitLoading}>
                {debitLoading ? 'Debiting…' : 'Debit wallet'}
              </button>
            </div>
          </div>
        </Modal></NonRegulatorContent>
      )}

      {showAccountRewardRuleForm && (
        <Modal title={`${accountRewardRuleDraft.id ? 'Edit' : 'Add'} referral reward override`} onClose={() => (!accountRewardRuleSaving ? setShowAccountRewardRuleForm(false) : null)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              This configures rewards paid to account <strong>#{accountRewardRuleDraft.inviterAccountId || resolvedAccountId || '—'}</strong> when they invite other customers.
              Leave action blank for this inviter&apos;s default rule.
            </div>
            {accountRewardRulesError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{accountRewardRulesError}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="accountRewardRuleInviterAccountId">Inviter account ID</label>
                <input
                  id="accountRewardRuleInviterAccountId"
                  type="number"
                  min="1"
                  value={accountRewardRuleDraft.inviterAccountId}
                  onChange={(e) => setAccountRewardRuleDraft((prev) => ({ ...prev, inviterAccountId: e.target.value }))}
                  disabled
                />
                {accountRewardRuleErrors.inviterAccountId && <div style={{ color: '#b91c1c', fontSize: '12px' }}>{accountRewardRuleErrors.inviterAccountId}</div>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="accountRewardRuleAction">Action</label>
                <PresentationSelect
                  id="accountRewardRuleAction"
                  value={accountRewardRuleDraft.action}
                  onChange={(e) => setAccountRewardRuleDraft((prev) => ({ ...prev, action: e.target.value }))}
                  disabled={accountRewardRuleSaving}
                >
                  <option value="">Default for this inviter</option>
                  {paymentMethodActionRuleOptions.map((action) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(action)} key={action} value={action}>{action}</option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="accountRewardRulePct">Net amount share %</label>
                <input
                  id="accountRewardRulePct"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={accountRewardRuleDraft.netAmountSharePct}
                  onChange={(e) => setAccountRewardRuleDraft((prev) => ({ ...prev, netAmountSharePct: e.target.value }))}
                  disabled={accountRewardRuleSaving}
                />
                {accountRewardRuleErrors.netAmountSharePct && <div style={{ color: '#b91c1c', fontSize: '12px' }}>{accountRewardRuleErrors.netAmountSharePct}</div>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="accountRewardRuleMaxTransactions">Max tx</label>
                <input
                  id="accountRewardRuleMaxTransactions"
                  type="number"
                  min="1"
                  value={accountRewardRuleDraft.maxTransactions}
                  onChange={(e) => setAccountRewardRuleDraft((prev) => ({ ...prev, maxTransactions: e.target.value }))}
                  placeholder="No cap"
                  disabled={accountRewardRuleSaving}
                />
                {accountRewardRuleErrors.maxTransactions && <div style={{ color: '#b91c1c', fontSize: '12px' }}>{accountRewardRuleErrors.maxTransactions}</div>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="accountRewardRuleMinPoints">Min points</label>
                <input
                  id="accountRewardRuleMinPoints"
                  type="number"
                  min="0"
                  step="0.01"
                  value={accountRewardRuleDraft.minPoints}
                  onChange={(e) => setAccountRewardRuleDraft((prev) => ({ ...prev, minPoints: e.target.value }))}
                  placeholder="No minimum"
                  disabled={accountRewardRuleSaving}
                />
                {accountRewardRuleErrors.minPoints && <div style={{ color: '#b91c1c', fontSize: '12px' }}>{accountRewardRuleErrors.minPoints}</div>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="accountRewardRuleMaxPoints">Max points</label>
                <input
                  id="accountRewardRuleMaxPoints"
                  type="number"
                  min="0"
                  step="0.01"
                  value={accountRewardRuleDraft.maxPoints}
                  onChange={(e) => setAccountRewardRuleDraft((prev) => ({ ...prev, maxPoints: e.target.value }))}
                  placeholder="No maximum"
                  disabled={accountRewardRuleSaving}
                />
                {accountRewardRuleErrors.maxPoints && <div style={{ color: '#b91c1c', fontSize: '12px' }}>{accountRewardRuleErrors.maxPoints}</div>}
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
              <input
                type="checkbox"
                checked={accountRewardRuleDraft.enabled}
                onChange={(e) => setAccountRewardRuleDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
                disabled={accountRewardRuleSaving}
              />
              Enabled
            </label>
            <div style={{ display: 'grid', gap: '0.25rem' }}>
              <label htmlFor="accountRewardRuleNotes">Notes</label>
              <textarea
                id="accountRewardRuleNotes"
                rows={3}
                value={accountRewardRuleDraft.notes}
                onChange={(e) => setAccountRewardRuleDraft((prev) => ({ ...prev, notes: e.target.value }))}
                placeholder="Influencer campaign rate"
                disabled={accountRewardRuleSaving}
              />
            </div>
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowAccountRewardRuleForm(false)} disabled={accountRewardRuleSaving}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={saveAccountRewardRule} disabled={accountRewardRuleSaving}>
                {accountRewardRuleSaving ? 'Saving…' : 'Save override'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showBlacklistModal && (
        <Modal title="Blacklist account" onClose={() => (!blacklistLoading ? setShowBlacklistModal(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)' }}>
              Add <span style={{ fontWeight: 800 }}>{accountView?.username || accountView?.accountReference || `account ${resolvedAccountId}`}</span> to the blacklist.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="blacklistReason">Reason (required)</label>
              <input
                id="blacklistReason"
                value={blacklistReason}
                onChange={(e) => setBlacklistReason(e.target.value)}
                placeholder="e.g. Fraud investigation"
              />
            </div>
            {blacklistError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{blacklistError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowBlacklistModal(false)} disabled={blacklistLoading}>
                Cancel
              </button>
              <button type="button" className="btn-danger" onClick={submitBlacklist} disabled={blacklistLoading}>
                {blacklistLoading ? 'Blacklisting…' : 'Confirm blacklist'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showEnhancedKycRequirementForm && (
        <Modal title="Request enhanced KYC documents" onClose={() => (!enhancedKycRequirementSaving ? setShowEnhancedKycRequirementForm(false) : null)}>
          <div style={{ display: 'grid', gap: '1rem' }}>
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: '13px' }}>
              Select the documents to request from account <strong>#{resolvedAccountId ?? '—'}</strong>. Each document has its own instructions. Saving enables enhanced verification for this customer.
            </p>
            <fieldset disabled={enhancedKycRequirementSaving} style={{ border: 0, padding: 0, margin: 0 }}>
              <legend style={{ fontWeight: 700, marginBottom: '0.6rem' }}>Documents to request</legend>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '0.5rem' }}>
                {enhancedKycRequirementCodeOptions.filter(code => enableRegulatorMode === false || !isRegulatorRestrictedRecord(code)).map(code => {
                  const selected = enhancedKycRequirementDrafts.some(draft => draft.key === code);
                  const frozen = ['saved', 'uncertain', 'conflict'].includes(enhancedKycRequirementResults[code]?.state);
                  return <label key={code} style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', border: '1px solid var(--border)', borderRadius: '8px', padding: '0.65rem', background: selected ? 'var(--accent-soft)' : 'var(--surface)', cursor: frozen ? 'default' : 'pointer' }}>
                    <input type="checkbox" aria-label={`Request ${enhancedKycDocumentText(code).titleEn}`} checked={selected} disabled={enhancedKycRequirementSaving || frozen} onChange={event => event.target.checked ? addEnhancedKycDocument(code) : removeEnhancedKycDocument(code)} style={{ width: 'auto', margin: 0 }} />
                    <span>{enhancedKycDocumentText(code).titleEn}</span>
                  </label>;
                })}
              </div>
              <button type="button" className="btn-neutral btn-sm" style={{ marginTop: '0.65rem' }} disabled={enhancedKycRequirementSaving} onClick={() => addEnhancedKycDocument()}>Add custom document</button>
            </fieldset>
            <div role="status" aria-live="polite" style={{ fontSize: '13px', color: 'var(--muted)' }}>
              {enhancedKycRequirementProgress || `${enhancedKycRequirementDrafts.length} ${enhancedKycRequirementDrafts.length === 1 ? 'document selected' : 'documents selected'}`}
            </div>
            {enhancedKycRequirementDrafts.map((draft, index) => {
              const result = enhancedKycRequirementResults[draft.key];
              const frozen = ['saved', 'uncertain', 'conflict'].includes(result?.state);
              const locked = enhancedKycRequirementSaving || frozen;
              return <details key={draft.key} data-document-key={draft.key} className="card" style={{ padding: '0.75rem' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
                  {draft.titleEn || draft.code || `Custom document ${index + 1}`}
                  <span style={{ marginLeft: '0.6rem', fontWeight: 400, fontSize: '12px', color: result?.state === 'saved' ? 'var(--success)' : 'var(--muted)' }}>{result?.state === 'saved' ? 'Requested' : result?.state === 'sending' ? 'Saving…' : result?.state === 'uncertain' ? 'Needs confirmation' : result?.state === 'error' || result?.state === 'conflict' ? 'Needs attention' : 'Edit details'}</span>
                </summary>
                <div style={{ display: 'grid', gap: '0.75rem', marginTop: '0.75rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
                    <label style={{ display: 'grid', gap: '0.25rem' }}><span>Document code</span><input value={draft.code} readOnly={!draft.key.startsWith('custom-')} disabled={locked} onChange={event => updateEnhancedKycRequirementDraft(draft.key, 'code', event.target.value)} placeholder="CUSTOM_DOCUMENT_CODE" /></label>
                    <label style={{ display: 'grid', gap: '0.25rem' }}><span>Rank</span><input type="number" min="0" step="1" value={draft.rank} disabled={locked} onChange={event => updateEnhancedKycRequirementDraft(draft.key, 'rank', event.target.value)} /></label>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
                    <label style={{ display: 'grid', gap: '0.25rem' }}>
                      <span>Title EN</span>
                      <input value={draft.titleEn} onChange={(e) => updateEnhancedKycRequirementDraft(draft.key, 'titleEn', e.target.value)} disabled={locked} />
                    </label>
                    <label style={{ display: 'grid', gap: '0.25rem' }}>
                      <span>Title FR</span>
                      <input value={draft.titleFr} onChange={(e) => updateEnhancedKycRequirementDraft(draft.key, 'titleFr', e.target.value)} disabled={locked} />
                    </label>
                  </div>

                  <label style={{ display: 'grid', gap: '0.25rem' }}>
                    <span>Description EN</span>
                    <textarea rows={3} value={draft.descriptionEn} onChange={(e) => updateEnhancedKycRequirementDraft(draft.key, 'descriptionEn', e.target.value)} disabled={locked} />
                  </label>
                  <label style={{ display: 'grid', gap: '0.25rem' }}>
                    <span>Description FR</span>
                    <textarea rows={3} value={draft.descriptionFr} onChange={(e) => updateEnhancedKycRequirementDraft(draft.key, 'descriptionFr', e.target.value)} disabled={locked} />
                  </label>

                  <details className="card" style={{ padding: '0.75rem' }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 800 }}>Alternative group and upload options</summary>
                    <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.75rem' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
                        <label style={{ display: 'grid', gap: '0.25rem' }}>
                          <span>Group code</span>
                          <input value={draft.groupCode} onChange={(e) => updateEnhancedKycRequirementDraft(draft.key, 'groupCode', e.target.value)} placeholder="SOURCE_OF_FUNDS_EXTRA" disabled={locked} />
                        </label>
                        <label style={{ display: 'grid', gap: '0.25rem' }}>
                          <span>Group title EN</span>
                          <input value={draft.groupTitleEn} onChange={(e) => updateEnhancedKycRequirementDraft(draft.key, 'groupTitleEn', e.target.value)} disabled={locked} />
                        </label>
                        <label style={{ display: 'grid', gap: '0.25rem' }}>
                          <span>Group title FR</span>
                          <input value={draft.groupTitleFr} onChange={(e) => updateEnhancedKycRequirementDraft(draft.key, 'groupTitleFr', e.target.value)} disabled={locked} />
                        </label>
                        <label style={{ display: 'grid', gap: '0.25rem' }}>
                          <span>Min required in group</span>
                          <input type="number" min="1" value={draft.minRequiredInGroup} onChange={(e) => updateEnhancedKycRequirementDraft(draft.key, 'minRequiredInGroup', e.target.value)} disabled={locked} />
                        </label>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
                        <label style={{ display: 'grid', gap: '0.25rem' }}>
                          <span>Supported formats</span>
                          <input value={draft.supportedFormats} onChange={(e) => updateEnhancedKycRequirementDraft(draft.key, 'supportedFormats', e.target.value)} disabled={locked} />
                        </label>
                        <label style={{ display: 'grid', gap: '0.25rem' }}>
                          <span>Content types</span>
                          <input value={draft.supportedContentTypes} onChange={(e) => updateEnhancedKycRequirementDraft(draft.key, 'supportedContentTypes', e.target.value)} disabled={locked} />
                        </label>
                        <label style={{ display: 'grid', gap: '0.25rem' }}>
                          <span>Allowed sources</span>
                          <input value={draft.allowedSources} onChange={(e) => updateEnhancedKycRequirementDraft(draft.key, 'allowedSources', e.target.value)} disabled={locked} />
                        </label>
                      </div>
                    </div>
                  </details>

                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700 }}>
                    <input type="checkbox" checked={draft.required} onChange={(e) => updateEnhancedKycRequirementDraft(draft.key, 'required', e.target.checked)} disabled={locked} style={{ width: 'auto', margin: 0 }} />
                    Required
                  </label>

                  {!frozen && <button type="button" className="btn-neutral btn-sm" disabled={locked} onClick={() => removeEnhancedKycDocument(draft.key)}>Remove document</button>}
                </div>
                {result && result.state !== 'saved' && result.state !== 'sending' && <p role="alert" style={{ fontSize: '13px', color: 'var(--danger)', marginBottom: 0 }}>{result.message}</p>}
              </details>;
            })}
            {enhancedKycRequirementError && <div role="alert" style={{ color: 'var(--danger)', fontWeight: 700 }}>{enhancedKycRequirementError} <Link href="/dashboard/enhanced-kyc-requirements">Manage existing requirements</Link></div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowEnhancedKycRequirementForm(false)} disabled={enhancedKycRequirementSaving}>Close</button>
              <button type="button" className="btn-primary" onClick={requestEnhancedKycDocumentsForAccount} disabled={enhancedKycRequirementSaving || !enhancedKycRequirementDrafts.length}>
                {enhancedKycRequirementSaving ? 'Requesting…' : Object.keys(enhancedKycRequirementResults).length ? enhancedKycRequirementDrafts.every(draft => enhancedKycRequirementResults[draft.key]?.state === 'saved') ? 'Confirm requests' : 'Retry remaining requests' : `Request ${enhancedKycRequirementDrafts.length} ${enhancedKycRequirementDrafts.length === 1 ? 'document' : 'documents'}`}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showUnblacklistModal && (
        <Modal title="Remove from blacklist" onClose={() => (!blacklistLoading ? setShowUnblacklistModal(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)' }}>
              Remove <span style={{ fontWeight: 800 }}>{accountView?.accountReference || `account ${resolvedAccountId}`}</span> from blacklist and restore access?
            </div>
            {blacklistError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{blacklistError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowUnblacklistModal(false)} disabled={blacklistLoading}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitUnblacklist} disabled={blacklistLoading}>
                {blacklistLoading ? 'Updating…' : 'Remove from blacklist'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showCryptoCredit && (
        <NonRegulatorContent><Modal title={`Credit crypto wallet ${cryptoCreditWallet?.id ?? ''}`} onClose={() => (!cryptoCreditLoading ? setShowCryptoCredit(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)' }}>
              Account ID: <span style={{ fontWeight: 700 }}>{resolvedAccountId ?? '—'}</span>
              {cryptoCreditWallet?.currency ? ` · ${cryptoCreditWallet.currency}` : ''}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cryptoCreditAction">Action</label>
                <PresentationSelect id="cryptoCreditAction" value={cryptoCreditAction} onChange={(e) => setCryptoCreditAction(e.target.value)}>
                  <option value="MANUAL_ADJUSTMENT">Manual adjustment</option>
                  <option value="BONUS">Bonus</option>
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cryptoCreditAmount">Amount</label>
                <input
                  id="cryptoCreditAmount"
                  type="number"
                  min="0"
                  step="0.00000001"
                  value={cryptoCreditAmount}
                  onChange={(e) => setCryptoCreditAmount(e.target.value)}
                  placeholder="0.00050000"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cryptoCreditNote">Note (optional)</label>
                <input
                  id="cryptoCreditNote"
                  value={cryptoCreditNote}
                  onChange={(e) => setCryptoCreditNote(e.target.value)}
                  placeholder="Optional note shown on receipt"
                />
              </div>
            </div>
            {cryptoCreditError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{cryptoCreditError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowCryptoCredit(false)} disabled={cryptoCreditLoading}>
                Cancel
              </button>
              <button type="button" className="btn-success" onClick={submitCryptoCredit} disabled={cryptoCreditLoading}>
                {cryptoCreditLoading ? 'Crediting…' : 'Credit wallet'}
              </button>
            </div>
          </div>
        </Modal></NonRegulatorContent>
      )}

      {showNotification && (
        <Modal title="Send notification" onClose={() => (!notificationLoading ? setShowNotification(false) : null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <fieldset disabled={notificationLoading} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ color: 'var(--muted)', fontSize: '13px' }}>Select at least one channel.</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="notificationSubject">Subject</label>
                <input
                  id="notificationSubject"
                  value={notificationSubject}
                  onChange={(e) => setNotificationSubject(e.target.value)}
                  placeholder="Your title"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="notificationMessage">Message</label>
                <textarea
                  id="notificationMessage"
                  rows={4}
                  value={notificationMessage}
                  onChange={(e) => setNotificationMessage(e.target.value)}
                  placeholder="Your message"
                />
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                {['PUSH', 'EMAIL', 'SMS', 'WHATSAPP'].map((channel) => (
                  <RegulatorField field={channel} key={channel}><label key={channel} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={notificationChannels.includes(channel)}
                      onChange={(e) => {
                        setNotificationChannels((prev) => {
                          if (e.target.checked) return Array.from(new Set([...prev, channel]));
                          return prev.filter((item) => item !== channel);
                        });
                      }}
                    />
                    {channel}
                  </label></RegulatorField>
                ))}
              </div>
              {notificationChannels.includes('WHATSAPP') && (
                <div style={{ color: '#b45309', fontSize: '12px', fontWeight: 700 }}>
                  Generic WhatsApp messages are not supported here. WhatsApp will be skipped; use EMAIL, SMS, PUSH, or an approved WhatsApp template.
                </div>
              )}
              <div style={{ border: '1px solid var(--border)', borderRadius: '12px', padding: '0.75rem', display: 'grid', gap: '0.75rem' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
                  <input
                    type="checkbox"
                    style={{ width: 'auto' }}
                    checked={notificationAnnouncement.enabled}
                    onChange={(e) => setNotificationAnnouncement((prev) => ({ ...prev, enabled: e.target.checked }))}
                  />
                  Also show as in-app announcement
                </label>
                {notificationAnnouncement.enabled ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
                    <AnnouncementPopupFields draft={notificationAnnouncement} setDraft={setNotificationAnnouncement} />
                    <label style={{ display: 'grid', gap: '0.25rem' }}>
                      <span>Severity</span>
                      <PresentationSelect value={notificationAnnouncement.severity} onChange={(e) => setNotificationAnnouncement((prev) => ({ ...prev, severity: e.target.value }))}>
                        <option value="">Select severity</option>
                        {notificationAnnouncementSeverityOptions.map((option) => (
                          <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option} value={option}>{option}</option>
                        ))}
                      </PresentationSelect>
                    </label>
                    <label style={{ display: 'grid', gap: '0.25rem' }}>
                      <span>Start at (UTC)</span>
                      <input type="datetime-local" value={notificationAnnouncement.startAt} onChange={(e) => setNotificationAnnouncement((prev) => ({ ...prev, startAt: e.target.value }))} />
                    </label>
                    <label style={{ display: 'grid', gap: '0.25rem' }}>
                      <span>End at (UTC)</span>
                      <input type="datetime-local" value={notificationAnnouncement.endAt} onChange={(e) => setNotificationAnnouncement((prev) => ({ ...prev, endAt: e.target.value }))} />
                    </label>
                    <label style={{ display: 'grid', gap: '0.25rem' }}>
                      <span>Legacy link</span>
                      <input value={notificationAnnouncement.link} onChange={(e) => setNotificationAnnouncement((prev) => ({ ...prev, link: e.target.value }))} placeholder="https://fondeka.com/private" />
                    </label>
                    <label style={{ display: 'grid', gap: '0.25rem' }}>
                      <span>Image URL</span>
                      <input value={notificationAnnouncement.image} onChange={(e) => setNotificationAnnouncement((prev) => ({ ...prev, image: e.target.value }))} placeholder="https://cdn.fondeka.com/banner.png" />
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', alignSelf: 'end', minHeight: '42px' }}>
                      <input type="checkbox" checked={notificationAnnouncement.downloadUpdate} onChange={(e) => setNotificationAnnouncement((prev) => ({ ...prev, downloadUpdate: e.target.checked }))} />
                      Download update
                    </label>
                  </div>
                ) : null}
              </div>
            </fieldset>
            {notificationError && <div role="alert" style={{ color: '#b91c1c', fontWeight: 700 }}>{notificationError}</div>}
            {notificationResult?.announcementId ? (
              <div style={{ border: `1px solid var(--border)`, borderRadius: '12px', padding: '0.65rem', color: '#15803d', fontWeight: 700 }}>
                Announcement created: <Link href={`/dashboard/announcements?announcementId=${encodeURIComponent(notificationResult.announcementId)}`}>#{notificationResult.announcementId} · Edit announcement</Link>
              </div>
            ) : null}
            {notificationResult?.channels?.length > 0 && (
              <div style={{ border: `1px solid var(--border)`, borderRadius: '12px', padding: '0.65rem' }}>
                <div style={{ fontWeight: 700, marginBottom: '0.4rem' }}>Channel status</div>
                <div style={{ display: 'grid', gap: '0.35rem' }}>
                  {notificationResult.channels.map((entry) => (
                    <div key={entry.channel} style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
                      <span style={{ fontWeight: 600 }}>{entry.channel}</span>
                      <span style={{ color: entry.attempted ? '#15803d' : '#b91c1c' }}>
                        {entry.attempted ? 'Sent' : entry.reason || 'Not attempted'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setShowNotification(false)} disabled={notificationLoading}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitNotification} disabled={notificationLoading}>
                {notificationLoading ? 'Sending…' : 'Send'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showFeeForm && (
        <Modal title={`${feeFormId ? 'Edit' : 'Add'} fee override`} onClose={() => (!feeSaving ? setShowFeeForm(false) : null)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {feeConfigsError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{feeConfigsError}</div>}
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Overrides the default fee mode for this action on this account when the app does not explicitly choose a fee mode.
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              This applies across fee-bearing flows, not only payouts. Older app versions also use this override when they send no explicit fee mode.
            </div>
            <NonRegulatorContent><div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Account custom swap fees let you override pricing for a specific customer and a specific crypto pair. Pair-specific account rules take priority over global pair pricing and generic account-level swap pricing.
            </div></NonRegulatorContent>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeService">Service</label>
                <PresentationSelect id="feeService" value={feeService} onChange={(e) => setFeeService(e.target.value)}>
                  <option value="">None</option>
                  {['WALLET', 'BILL_PAYMENTS', 'LENDING', 'CARD', 'CRYPTO', 'COMMERCE', 'PAYMENT_REQUEST', 'E_SIM', 'AIRTIME_AND_DATA', 'OTHER'].map((svc) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(svc)} key={svc} value={svc}>
                      {svc}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeAction">Action *</label>
                <PresentationSelect
                  id="feeAction"
                  value={feeAction}
                  onChange={(e) => {
                    const nextAction = e.target.value;
                    setFeeAction(nextAction);
                    if (String(nextAction || '').toUpperCase() === 'SWAP_CRYPTO') {
                      setFeeService('CRYPTO');
                    }
                  }}
                >
                  <option value="">Select action</option>
                  {actionOptions.map((act) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(act)} key={act} value={act}>
                      {act}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              {String(feeAction || '').toUpperCase() === 'SWAP_CRYPTO' && (
                <>
                  <NonRegulatorContent><div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <label htmlFor="feeFromCryptoProductId">From crypto</label>
                    <PresentationSelect id="feeFromCryptoProductId" value={feeFromCryptoProductId} onChange={(e) => setFeeFromCryptoProductId(e.target.value)}>
                      <option value="">Select source crypto</option>
                      {cryptoProducts.map((cp) => (
                        <option data-regulator-restricted={isRegulatorRestrictedRecord(cp)} key={cp.id} value={cp.id}>
                          {cp.displayName || cp.name || cp.code || cp.id}
                        </option>
                      ))}
                    </PresentationSelect>
                  </div></NonRegulatorContent>
                  <NonRegulatorContent><div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <label htmlFor="feeToCryptoProductId">To crypto</label>
                    <PresentationSelect id="feeToCryptoProductId" value={feeToCryptoProductId} onChange={(e) => setFeeToCryptoProductId(e.target.value)}>
                      <option value="">Select destination crypto</option>
                      {cryptoProducts.map((cp) => (
                        <option data-regulator-restricted={isRegulatorRestrictedRecord(cp)} key={cp.id} value={cp.id}>
                          {cp.displayName || cp.name || cp.code || cp.id}
                        </option>
                      ))}
                    </PresentationSelect>
                  </div></NonRegulatorContent>
                </>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feePmpId">Payment method / provider</label>
                <CatalogSelect kind="payment-route" records={pmps} countries={countries} id="feePmpId" value={feePmpId} onChange={(e) => setFeePmpId(e.target.value)}>
                  <option value="">Account-wide</option>
                  {pmps.map((p) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(p)} key={p.id} value={p.id}>
                      {paymentMethodRouteAdminLabel(p) + ' → ' + (p.paymentProviderName || 'Provider')}
                    </option>
                  ))}
                </CatalogSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeCountryId">Country (optional)</label>
                <CountrySelect records={countries} id="feeCountryId" value={feeCountryId} onChange={(e) => setFeeCountryId(e.target.value)}>
                  <option value="">Any</option>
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
                <label htmlFor="feeProviderPct">Provider fee %</label>
                <input id="feeProviderPct" type="number" step="0.01" value={feeProviderPct} onChange={(e) => setFeeProviderPct(e.target.value)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeProviderFlat">Provider flat</label>
                <input id="feeProviderFlat" type="number" step="0.01" value={feeProviderFlat} onChange={(e) => setFeeProviderFlat(e.target.value)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeOurPct">Our fee %</label>
                <input id="feeOurPct" type="number" step="0.01" value={feeOurPct} onChange={(e) => setFeeOurPct(e.target.value)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeOurFlat">Our flat</label>
                <input id="feeOurFlat" type="number" step="0.01" value={feeOurFlat} onChange={(e) => setFeeOurFlat(e.target.value)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeMinAmount">Minimum amount</label>
                <input id="feeMinAmount" type="number" min={0} step="0.01" value={feeMinAmount} onChange={(e) => setFeeMinAmount(e.target.value)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeMaxAmount">Maximum amount</label>
                <input id="feeMaxAmount" type="number" min={0} step="0.01" value={feeMaxAmount} onChange={(e) => setFeeMaxAmount(e.target.value)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="feeApplicationMode">Account fee application override</label>
                <PresentationSelect id="feeApplicationMode" value={feeApplicationMode} onChange={(e) => setFeeApplicationMode(e.target.value)}>
                  <option value="">Use inherited default</option>
                  <option value="EXCLUSIVE">Sender pays fees (EXCLUSIVE)</option>
                  <option value="INCLUSIVE">Recipient pays fees (INCLUSIVE)</option>
                </PresentationSelect>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  Choose how fees apply for this action on this account.
                </div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  Used when the app does not explicitly choose how fees should be applied.
                </div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  EXCLUSIVE: fees are added on top of the entered amount. INCLUSIVE: fees are deducted from the entered amount.
                </div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  This rule is action-specific. Different actions on the same account can use different fee modes.
                </div>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  Use inherited default to fall back to the action-level global rule, then to the master global fee mode.
                </div>
                {String(feeAction || '').toUpperCase() === 'SWAP_CRYPTO' && (
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                    For swaps, keep INCLUSIVE. Fees are applied once on the source value before conversion into the destination asset.
                  </div>
                )}
              </div>
            </div>

            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              Leave both empty to make this the default fee for the scope. Set only minimum for amounts at or above that value. Set only maximum for amounts at or below that value. Set both to apply only within that range.
            </div>

            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => { if (!feeSaving) { resetFeeForm(); setShowFeeForm(false); } }} disabled={feeSaving}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitFeeForm} disabled={feeSaving}>
                {feeSaving ? 'Saving…' : feeFormId ? 'Update' : 'Add'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showBillProductOverrideForm && (
        <Modal title="Bill product override" onClose={() => (!billProductOverrideSaving ? setShowBillProductOverrideForm(false) : null)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {billProductOverridesError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{billProductOverridesError}</div>}
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Override applies only to account <strong>#{resolvedAccountId ?? '—'}</strong>.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="billProductOverrideId">Bill product *</label>
                <CatalogSelect kind="bill-product" records={billProducts} countries={countries}
                  id="billProductOverrideId"
                  value={billProductOverrideProductId}
                  onChange={(e) => setBillProductOverrideProductId(e.target.value)}
                >
                  <option value="">Select</option>
                  {billProducts.map((product) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(product)} key={product.id} value={product.id}>
                      {getBillProductLabel(product.id)}
                    </option>
                  ))}
                </CatalogSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="billProductOverrideNote">Note (optional)</label>
                <input
                  id="billProductOverrideNote"
                  value={billProductOverrideNote}
                  onChange={(e) => setBillProductOverrideNote(e.target.value)}
                  placeholder="Reason for account-specific override"
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  id="billProductOverrideEnabled"
                  type="checkbox"
                  checked={billProductOverrideEnabled}
                  onChange={(e) => setBillProductOverrideEnabled(e.target.checked)}
                />
                <label htmlFor="billProductOverrideEnabled">Enabled for this account</label>
              </div>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  if (!billProductOverrideSaving) {
                    resetBillProductOverrideForm();
                    setShowBillProductOverrideForm(false);
                  }
                }}
                disabled={billProductOverrideSaving}
              >
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitBillProductOverrideForm} disabled={billProductOverrideSaving}>
                {billProductOverrideSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showPaymentMethodActionForm && (
        <Modal title={`${paymentMethodActionFormId ? 'Edit' : 'Add'} payment method rule`} onClose={() => (!paymentMethodActionSaving ? setShowPaymentMethodActionForm(false) : null)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {paymentMethodActionConfigsError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{paymentMethodActionConfigsError}</div>}
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Saving as account override for account <strong>#{resolvedAccountId ?? '—'}</strong>.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="paymentMethodRuleAction">Action</label>
                <PresentationSelect id="paymentMethodRuleAction" value={paymentMethodAction} onChange={(e) => setPaymentMethodAction(e.target.value)}>
                  <option value="">Global (all actions)</option>
                  {paymentMethodActionRuleOptions.map((option) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="paymentMethodRuleCountry">Country code</label>
                <input
                  id="paymentMethodRuleCountry"
                  value={paymentMethodCountryCode}
                  onChange={(e) => setPaymentMethodCountryCode(e.target.value.toUpperCase())}
                  placeholder="CD"
                />
                <div style={{ fontSize: '12px', color: paymentMethodCountryCodeValid ? 'var(--muted)' : '#b91c1c' }}>
                  {paymentMethodCountryCodeValid ? 'Optional. 2-4 uppercase letters.' : 'Invalid country code.'}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="paymentMethodRuleRank">Rank</label>
                <input
                  id="paymentMethodRuleRank"
                  type="number"
                  value={paymentMethodRank}
                  onChange={(e) => setPaymentMethodRank(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  id="paymentMethodRuleActive"
                  type="checkbox"
                  checked={paymentMethodActive}
                  onChange={(e) => setPaymentMethodActive(e.target.checked)}
                />
                <label htmlFor="paymentMethodRuleActive">Active</label>
              </div>
            </div>

            <MultiSelect
              label="Include Types"
              options={paymentMethodTypeRuleOptions}
              values={paymentMethodIncludeTypes}
              onChange={setPaymentMethodIncludeTypes}
              helperText={paymentMethodIncludeTypes.length ? 'Only these types are allowed.' : 'Leave empty for no type restriction.'}
            />
            <MultiSelect
              label="Exclude Types"
              options={paymentMethodTypeRuleOptions}
              values={paymentMethodExcludeTypes}
              onChange={setPaymentMethodExcludeTypes}
              helperText="Excluded types are always removed."
            />
            {paymentMethodTypeConflicts.length > 0 && (
              <div style={{ color: '#b91c1c', fontSize: '12px' }}>
                Include/exclude type conflicts: {paymentMethodTypeConflicts.join(', ')}
              </div>
            )}

            <NonRegulatorContent><div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="paymentMethodRuleAllowLocalMobileMoneyForUsdWallet">Allow local mobile money for USD wallet</label>
              <PresentationSelect
                id="paymentMethodRuleAllowLocalMobileMoneyForUsdWallet"
                value={paymentMethodAllowLocalMobileMoneyForUsdWallet}
                onChange={(e) => setPaymentMethodAllowLocalMobileMoneyForUsdWallet(e.target.value)}
              >
                <option value="">Default - enabled</option>
                <option value="true">Enabled</option>
                <option value="false">Disabled</option>
              </PresentationSelect>
              <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                Applies to USD wallet FUND_WALLET and WITHDRAW_FROM_WALLET mobile money lookups. Disabled hides local mobile money when USD rails exist.
              </div>
            </div></NonRegulatorContent>

            <MultiSelect
              label="Include Names"
              options={paymentMethodNameRuleOptions}
              values={paymentMethodIncludeNames}
              onChange={setPaymentMethodIncludeNames}
              helperText={paymentMethodIncludeNames.length ? 'Only these names are allowed.' : 'Leave empty for no name restriction.'}
            />
            <MultiSelect
              label="Exclude Names"
              options={paymentMethodNameRuleOptions}
              values={paymentMethodExcludeNames}
              onChange={setPaymentMethodExcludeNames}
              helperText="Excluded names are always removed."
            />
            {paymentMethodNameConflicts.length > 0 && (
              <div style={{ color: '#b91c1c', fontSize: '12px' }}>
                Include/exclude name conflicts: {paymentMethodNameConflicts.join(', ')}
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  if (!paymentMethodActionSaving) {
                    resetPaymentMethodActionForm();
                    setShowPaymentMethodActionForm(false);
                  }
                }}
                disabled={paymentMethodActionSaving}
              >
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitPaymentMethodActionForm} disabled={paymentMethodActionSaving || !canSavePaymentMethodRule}>
                {paymentMethodActionSaving ? 'Saving…' : paymentMethodActionFormId ? 'Update' : 'Add'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showProviderRoutingForm && (
        <Modal
          title={`${providerRoutingForm.id ? 'Edit' : 'Add'} provider routing override`}
          onClose={() => (!providerRoutingSaving ? setShowProviderRoutingForm(false) : null)}
        >
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {providerRoutingError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{providerRoutingError}</div>}
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Saving as account override for account <strong>#{resolvedAccountId ?? '—'}</strong>.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="providerRoutingPmpId">Payment method / provider *</label>
                <CatalogSelect kind="payment-route" records={pmps} countries={countries}
                  id="providerRoutingPmpId"
                  value={providerRoutingForm.paymentMethodPaymentProviderId}
                  onChange={(e) => setProviderRoutingForm((prev) => ({ ...prev, paymentMethodPaymentProviderId: e.target.value }))}
                >
                  <option value="">Select</option>
                  {pmps.map((p) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(p)} key={p.id} value={p.id}>
                      {getPmpLabel(p.id)}
                    </option>
                  ))}
                </CatalogSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="providerRoutingAction">Action</label>
                <PresentationSelect
                  id="providerRoutingAction"
                  value={providerRoutingForm.action}
                  onChange={(e) => setProviderRoutingForm((prev) => ({ ...prev, action: e.target.value }))}
                >
                  <option value="">Any action</option>
                  {paymentMethodActionRuleOptions.map((option) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="providerRoutingContext">Context</label>
                <PresentationSelect
                  id="providerRoutingContext"
                  value={providerRoutingForm.context}
                  onChange={(e) => setProviderRoutingForm((prev) => ({ ...prev, context: e.target.value }))}
                >
                  <option value="">Any context</option>
                  {providerRoutingContextOptions.map((option) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="providerRoutingRank">Rank</label>
                <input
                  id="providerRoutingRank"
                  type="number"
                  value={providerRoutingForm.rank}
                  onChange={(e) => setProviderRoutingForm((prev) => ({ ...prev, rank: e.target.value }))}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  id="providerRoutingActive"
                  type="checkbox"
                  checked={providerRoutingForm.active}
                  onChange={(e) => setProviderRoutingForm((prev) => ({ ...prev, active: e.target.checked }))}
                />
                <label htmlFor="providerRoutingActive">Active</label>
              </div>
            </div>

            {providerRoutingActionContextWarning && (
              <div
                style={{
                  border: '1px solid #facc15',
                  background: '#fef9c3',
                  color: '#854d0e',
                  borderRadius: '10px',
                  padding: '0.65rem',
                  fontSize: '13px',
                  fontWeight: 600
                }}
              >
                Both action and context are set. This is allowed, but backend resolution prefers action.
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  if (!providerRoutingSaving) {
                    resetProviderRoutingForm();
                    setShowProviderRoutingForm(false);
                  }
                }}
                disabled={providerRoutingSaving}
              >
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitProviderRoutingForm} disabled={providerRoutingSaving}>
                {providerRoutingSaving ? 'Saving…' : providerRoutingForm.id ? 'Update' : 'Add'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showCardPriceForm && (
        <Modal title={`${cardPriceFormId ? 'Edit' : 'Add'} card price override`} onClose={() => (!cardPriceSaving ? setShowCardPriceForm(false) : null)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {cardPricesError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{cardPricesError}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardPriceCpcpId">Product / Provider *</label>
                <PresentationSelect
                  id="cardPriceCpcpId"
                  value={cardPriceCpcpId}
                  onChange={(e) => setCardPriceCpcpId(e.target.value)}
                >
                  <option value="">Select</option>
                  {cardProductCardProviders.map((c) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(c)} key={c.id} value={c.id}>
                      {(c.cardBrandName || c.productName || 'Product') + ' → ' + (c.cardProviderName || 'Provider')}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardPriceAmount">Price *</label>
                <input
                  id="cardPriceAmount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={cardPriceAmount}
                  onChange={(e) => setCardPriceAmount(e.target.value)}
                  placeholder="49.99"
                />
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => { if (!cardPriceSaving) { resetCardPriceForm(); setShowCardPriceForm(false); } }} disabled={cardPriceSaving}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitCardPriceForm} disabled={cardPriceSaving}>
                {cardPriceSaving ? 'Saving…' : cardPriceFormId ? 'Update' : 'Add'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showCardProviderStatusForm && (
        <Modal
          title={`${cardProviderStatusFormId ? 'Edit' : 'Add'} card provider status override`}
          onClose={() => (!cardProviderStatusSaving ? setShowCardProviderStatusForm(false) : null)}
        >
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {cardProviderStatusError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{cardProviderStatusError}</div>}
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Set exactly one target. Account overrides win over email overrides when both exist.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardProviderStatusTargetType">Target *</label>
                <PresentationSelect
                  id="cardProviderStatusTargetType"
                  value={cardProviderStatusTargetType}
                  onChange={(e) => setCardProviderStatusTargetType(e.target.value)}
                >
                  <option value="ACCOUNT">This account</option>
                  <option value="EMAIL">Email</option>
                </PresentationSelect>
              </div>
              {cardProviderStatusTargetType === 'EMAIL' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="cardProviderStatusEmail">Email *</label>
                  <input
                    id="cardProviderStatusEmail"
                    type="email"
                    value={cardProviderStatusEmail}
                    onChange={(e) => setCardProviderStatusEmail(e.target.value)}
                    placeholder="qa@fondeka.com"
                  />
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cardProviderStatusCpcpId">Product / Provider *</label>
                <PresentationSelect
                  id="cardProviderStatusCpcpId"
                  value={cardProviderStatusCpcpId}
                  onChange={(e) => setCardProviderStatusCpcpId(e.target.value)}
                >
                  <option value="">Select</option>
                  {cardProductCardProviders.map((c) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(c)} key={c.id} value={c.id}>
                      {cardProductProviderLabel(c)}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginTop: '1.45rem' }}>
                <input
                  type="checkbox"
                  checked={cardProviderStatusActive}
                  onChange={(e) => setCardProviderStatusActive(e.target.checked)}
                />
                <span>{cardProviderStatusActive ? 'Expose this provider' : 'Hide this provider'}</span>
              </label>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  if (!cardProviderStatusSaving) {
                    resetCardProviderStatusForm();
                    setShowCardProviderStatusForm(false);
                  }
                }}
                disabled={cardProviderStatusSaving}
              >
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitCardProviderStatusForm} disabled={cardProviderStatusSaving}>
                {cardProviderStatusSaving ? 'Saving…' : cardProviderStatusFormId ? 'Update' : 'Add'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showOwedBreakdown && (
        <Modal title="Amount owed breakdown" onClose={() => setShowOwedBreakdown(false)}>
          <div style={{ display: 'grid', gap: '0.85rem', marginTop: '0.75rem' }}>
            <DetailGrid
              rows={[
                { label: 'Total owed', value: formatAmount(owedBreakdown.total) },
                { label: 'Due amount', value: formatAmount(owedBreakdown.due) },
                { label: 'Fines amount', value: formatAmount(owedBreakdown.fines) },
                { label: 'Archived amount', value: formatAmount(owedBreakdown.archived) }
              ]}
            />
            <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
              Archived amount falls back to the account&apos;s previous debt when no dedicated archived field is returned.
            </div>
          </div>
        </Modal>
      )}

      {showLegacyEligibilityAdjust && (
        <Modal title="Set Legacy Eligibility Amount" onClose={() => (!legacyEligibilitySaving ? setShowLegacyEligibilityAdjust(false) : null)}>
          <div style={{ display: 'grid', gap: '0.85rem', marginTop: '0.75rem' }}>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              This sets the effective legacy baseline. Backend records the delta as an admin adjustment entry instead of rewriting the original migration row.
            </div>
            <div style={{ display: 'grid', gap: '0.25rem' }}>
              <label htmlFor="legacyEligibilityAmount">Legacy amount</label>
              <input
                id="legacyEligibilityAmount"
                type="number"
                min="0"
                step="0.01"
                value={legacyEligibilityAmount}
                onChange={(e) => setLegacyEligibilityAmount(e.target.value)}
                placeholder="125.50"
              />
            </div>
            <div style={{ display: 'grid', gap: '0.25rem' }}>
              <label htmlFor="legacyEligibilityNote">Adjustment note</label>
              <textarea
                id="legacyEligibilityNote"
                rows={3}
                value={legacyEligibilityNote}
                onChange={(e) => setLegacyEligibilityNote(e.target.value)}
                placeholder="Support correction after legacy review"
              />
            </div>
            {legacyEligibilityAdjustError ? <div style={{ color: '#b91c1c', fontWeight: 700 }}>{legacyEligibilityAdjustError}</div> : null}
            <div className="modal-actions">
              <button type="button" className="btn-neutral" disabled={legacyEligibilitySaving} onClick={() => setShowLegacyEligibilityAdjust(false)}>
                Cancel
              </button>
              <button type="button" className="btn-primary" disabled={legacyEligibilitySaving} onClick={saveLegacyEligibilityAdjust}>
                {legacyEligibilitySaving ? 'Saving…' : 'Set Legacy Amount'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showDepositPromptBreakdown && (
        <NonRegulatorContent><Modal title="Deposit prompt details" onClose={() => setShowDepositPromptBreakdown(false)}>
          <div style={{ display: 'grid', gap: '0.85rem', marginTop: '0.75rem' }}>
            <DetailGrid
              rows={[
                { label: 'Visibility', value: depositPromptVisibilitySummary },
                { label: 'Threshold', value: depositPromptThresholdSummary },
                { label: 'Default visibility', value: globalDepositPromptStatus },
                { label: 'Feature-flag account override', value: accountDepositPromptFeatureFlagStatus },
                {
                  label: 'Default threshold',
                  value: formatDepositPromptThresholdValue(walletPolicyReference?.depositPromptThresholdAmount, { empty: 'Client fallback' })
                }
              ]}
            />
          </div>
        </Modal></NonRegulatorContent>
      )}

      {showLoanRateForm && (
        <NonRegulatorContent><Modal title={`${loanRateFormId ? 'Edit' : 'Add'} loan rate override`} onClose={() => (!loanRateSaving ? setShowLoanRateForm(false) : null)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {loanRatesError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{loanRatesError}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="loanRateProductId">Loan product *</label>
                <PresentationSelect id="loanRateProductId" value={loanRateProductId} onChange={(e) => setLoanRateProductId(e.target.value)}>
                  <option value="">Select</option>
                  {loanProducts.map((lp) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(lp)} key={lp.id} value={lp.id}>
                      {lp.title || `Product ${lp.id}`} {lp.minAmount !== undefined && lp.maxAmount !== undefined ? `( $${lp.minAmount} - $${lp.maxAmount} )` : ''}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="loanRateInterest">Interest % *</label>
                <input
                  id="loanRateInterest"
                  type="number"
                  step="0.0001"
                  min="0"
                  value={loanRateInterest}
                  onChange={(e) => setLoanRateInterest(e.target.value)}
                  placeholder="e.g. 3 for 3%"
                />
              </div>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  if (!loanRateSaving) {
                    resetLoanRateForm();
                    setShowLoanRateForm(false);
                  }
                }}
                disabled={loanRateSaving}
              >
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitLoanRateForm} disabled={loanRateSaving}>
                {loanRateSaving ? 'Saving…' : loanRateFormId ? 'Update' : 'Add'}
              </button>
            </div>
          </div>
        </Modal></NonRegulatorContent>
      )}

      {showCryptoRateForm && (
        <NonRegulatorContent><Modal title={`${cryptoRateFormId ? 'Edit' : 'Add'} crypto rate override`} onClose={() => (!cryptoRateSaving ? setShowCryptoRateForm(false) : null)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {cryptoRatesError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{cryptoRatesError}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cryptoRateProductId">Crypto product *</label>
                <PresentationSelect
                  id="cryptoRateProductId"
                  value={cryptoRateProductId}
                  onChange={(e) => setCryptoRateProductId(e.target.value)}
                >
                  <option value="">Select</option>
                  {cryptoProducts.map((cp) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(cp)} key={cp.id} value={cp.id}>
                      {cp.name || cp.displayName || cp.symbol || `Product ${cp.id}`}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cryptoRateAsk">Ask (%)</label>
                <input
                  id="cryptoRateAsk"
                  type="number"
                  step="0.01"
                  min="0"
                  value={cryptoRateAsk}
                  onChange={(e) => setCryptoRateAsk(e.target.value)}
                  placeholder="e.g. 20 for 20%"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cryptoRateBid">Bid (%)</label>
                <input
                  id="cryptoRateBid"
                  type="number"
                  step="0.01"
                  min="0"
                  value={cryptoRateBid}
                  onChange={(e) => setCryptoRateBid(e.target.value)}
                  placeholder="e.g. 15 for 15%"
                />
              </div>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  if (!cryptoRateSaving) {
                    resetCryptoRateForm();
                    setShowCryptoRateForm(false);
                  }
                }}
                disabled={cryptoRateSaving}
              >
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitCryptoRateForm} disabled={cryptoRateSaving}>
                {cryptoRateSaving ? 'Saving…' : cryptoRateFormId ? 'Update' : 'Add'}
              </button>
            </div>
          </div>
        </Modal></NonRegulatorContent>
      )}

      {showCryptoLimitForm && (
        <NonRegulatorContent><Modal title={`${cryptoLimitFormId ? 'Edit' : 'Add'} crypto limit override`} onClose={() => (!cryptoLimitSaving ? setShowCryptoLimitForm(false) : null)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {cryptoLimitsError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{cryptoLimitsError}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cryptoLimitNetworkId">Network *</label>
                <PresentationSelect
                  id="cryptoLimitNetworkId"
                  value={cryptoLimitNetworkId}
                  onChange={(e) => setCryptoLimitNetworkId(e.target.value)}
                >
                  <option value="">Select</option>
                  {cryptoNetworks.map((net) => (
                    <option data-regulator-restricted={isRegulatorRestrictedRecord(net)} key={net.id} value={net.id}>
                      {(net.cryptoProductName || net.cryptoProductDisplayName || net.cryptoProductSymbol || 'Product') +
                        ' • ' +
                        (net.cryptoNetworkName || net.cryptoNetworkDisplayName || 'Network')}
                    </option>
                  ))}
                </PresentationSelect>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.6rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="cryptoLimitBuy">Daily buy limit (USD)</label>
                  <input
                    id="cryptoLimitBuy"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cryptoLimitBuy}
                    onChange={(e) => setCryptoLimitBuy(e.target.value)}
                    placeholder="5000"
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="cryptoLimitSell">Daily sell limit (USD)</label>
                  <input
                    id="cryptoLimitSell"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cryptoLimitSell}
                    onChange={(e) => setCryptoLimitSell(e.target.value)}
                    placeholder="3000"
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="cryptoLimitSend">Daily send limit (USD)</label>
                  <input
                    id="cryptoLimitSend"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cryptoLimitSend}
                    onChange={(e) => setCryptoLimitSend(e.target.value)}
                    placeholder="2000"
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="cryptoLimitReceive">Daily receive limit (USD)</label>
                  <input
                    id="cryptoLimitReceive"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cryptoLimitReceive}
                    onChange={(e) => setCryptoLimitReceive(e.target.value)}
                    placeholder="8000"
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="cryptoLimitSwap">Daily swap limit (USD)</label>
                  <input
                    id="cryptoLimitSwap"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cryptoLimitSwap}
                    onChange={(e) => setCryptoLimitSwap(e.target.value)}
                    placeholder="1500"
                  />
                </div>
              </div>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  if (!cryptoLimitSaving) {
                    resetCryptoLimitForm();
                    setShowCryptoLimitForm(false);
                  }
                }}
                disabled={cryptoLimitSaving}
              >
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitCryptoLimitForm} disabled={cryptoLimitSaving}>
                {cryptoLimitSaving ? 'Saving…' : cryptoLimitFormId ? 'Update' : 'Add'}
              </button>
            </div>
          </div>
        </Modal></NonRegulatorContent>
      )}

      {recoveryRejectModalOpen && (
        <Modal title="Reject recovery" onClose={() => (!recoveryRejecting ? setRecoveryRejectModalOpen(false) : null)}>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              This reason is stored in recovery history and may be used by support later.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="recoveryRejectReason">Reason</label>
              <textarea
                id="recoveryRejectReason"
                value={recoveryRejectReason}
                onChange={(e) => setRecoveryRejectReason(e.target.value)}
                rows={4}
                placeholder="Document mismatch during support review"
                disabled={recoveryRejecting}
              />
            </div>
            <div className="modal-actions">
              <button type="button" className="btn-neutral" onClick={() => setRecoveryRejectModalOpen(false)} disabled={recoveryRejecting}>
                Cancel
              </button>
              <button type="button" className="btn-danger" onClick={rejectRecovery} disabled={recoveryRejecting}>
                {recoveryRejecting ? 'Rejecting…' : 'Reject recovery'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
