'use client';

import { CountrySelect } from '@/components/CountrySelect';

import { PresentationSelect, NonRegulatorContent, PresentationLink as Link, RegulatorField } from '@/components/RegulatorPresentation';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import { useAuth } from '@/contexts/AuthContext';
import { isRegulatorRestrictedService, isRegulatorRestrictedRecord } from '@/lib/regulator-presentation';
import { api } from '@/lib/api';
import BusinessApiLivePaymentsPanel from '@/components/BusinessApiLivePaymentsPanel';
import BusinessApiMobileMoneyCountriesPanel from '@/components/BusinessApiMobileMoneyCountriesPanel';
import CardVisibilityPanel from '@/components/resellers/CardVisibilityPanel';
import BillReceiptDocumentsPanel, { BILL_RECEIPT_DOCUMENT_FLAG_KEY } from '@/components/BillReceiptDocumentsPanel';
import { InternationalTransactionsSettings } from '@/components/CrossBorderActionsPanel';
import { isCrossBorderPolicyKey } from '@/lib/cross-border-policy';
import { FEATURE_FLAG_AREAS, featureFlagArea, featureFlagSectionVisible, matchesFeatureFlagView } from '@/lib/feature-flags-workspace';
import styles from './feature-flags.module.css';
import SupportBrandingControl from '@/components/SupportBrandingControl';

const LABELS = {
  trusted_device_enforcement: 'Enforce Trusted Device',
  'trusted_device_enforcement.web': 'Web portal device approval',
  auto_refund: 'Auto Refunds',
  'crypto.external.collection.verified_only': 'Restrict crypto collection to verified users',
  'crypto.external.collection.allow_public_endpoints': 'Allow public crypto payment links',
  'kyc.allow_gallery_upload': 'Allow KYC gallery upload',
  avecLoanRequestReasonEnabled: 'AVEC loan request reason',
  enableRegulatorMode: 'Review mode',
  'customer_service.enabled': 'Customer service FAB',
  'commerce.enabled': 'Commerce',
  'commerce.storefront.enabled': 'Commerce Storefront',
  'commerce.marketplace.enabled': 'Commerce Marketplace',
  'commerce.marketplace.require_store_verification': 'Require store verification for marketplace',
  'commerce.marketplace.products.physical.enabled': 'Marketplace physical products',
  'commerce.marketplace.products.digital.enabled': 'Marketplace digital products',
  'commerce.marketplace.products.service.enabled': 'Marketplace service products',
  'commerce.marketplace.products.training.enabled': 'Show training products in the marketplace',
  'commerce.pos.enabled': 'Commerce POS',
  'business_tools.access.enforced': 'Business Tools access enforcement',
  'business_tools.pricing.per_tool': 'Business Tools per-tool pricing',
  'business_tools.reseller.visible': 'Reseller card on Business Tools',
  'business_api.live_payments.enabled': 'Default for live API payments',
  'service.loans.enabled': 'Loans',
  'savings.enabled': 'Savings',
  'service.crypto.enabled': 'Crypto',
  'service.cards.enabled': 'Cards',
  'service.bill_payments.enabled': 'Bill payments',
  'service.bank_accounts.enabled': 'Bank accounts',
  'account.phone_verification.required': 'Phone number verification',
  'account.enhanced_kyc_verification.required': 'Enhanced verification'
};

const WARNINGS = {
  trusted_device_enforcement: 'Warning: Disabling trusted device enforcement reduces security for customer endpoints.',
  'trusted_device_enforcement.web': 'The web portal defaults to bypass when this flag is not stored. Explicit account overrides take precedence over this global setting.',
  auto_refund: 'Warning: Disabling auto refunds will route failed refunds to manual review.',
  'kyc.allow_gallery_upload': 'If disabled, customers must capture KYC documents directly instead of uploading from their gallery.',
  avecLoanRequestReasonEnabled: 'If disabled, the client app hides the AVEC loan request reason field and does not send notes in loan request payloads.',
  enableRegulatorMode: 'Controls review-mode presentation in compatible customer clients and the admin dashboard. Defaults to off. Manage customer overrides here and admin overrides under Admins.',
  'customer_service.enabled': 'If disabled, the client app hides the customer service floating action button.',
  'business_tools.access.enforced': 'Enforcement is separate from plan availability and entitlement. Enable only after pricing, migration, client rollout and exception review are complete. Public marketplace and payer checkout remain outside this requirement.',
  'business_tools.pricing.per_tool': 'Keep disabled for bundle compatibility until compatible app and web clients can handle independent tool offers. This flag does not change access enforcement.'
};

const ACTION_LIMIT_PREFIX = 'limit.check.action.';
const ACTION_LIMIT_WARNING = 'Disabling limit checks may allow transactions above regulatory or internal limits.';
const ACTION_LIMIT_EXPLANATION = 'If disabled, amount limits (KYC caps or custom limits) are not enforced for this action.';
const CRYPTO_SPREAD_GLOBAL_KEY = 'crypto.spread.enabled';
const CRYPTO_SPREAD_ACTION_PREFIX = 'crypto.spread.action.';
const SHOW_CRYPTO_SPREAD_SECTION = false;
const INTER_TRANSFER_FLAG_KEY = 'wallet.inter_transfer.enabled';
const CARD_ORDERING_FEATURE_FLAG_KEY = 'card.order_card';
const TRUSTED_DEVICE_GLOBAL_KEY = 'trusted_device_enforcement';
const TRUSTED_DEVICE_ANDROID_KEY = 'trusted_device_enforcement.android';
const TRUSTED_DEVICE_IOS_KEY = 'trusted_device_enforcement.ios';
const TRUSTED_DEVICE_WEB_KEY = 'trusted_device_enforcement.web';
const TRANSACTION_AUTH_GLOBAL_KEY = 'transaction_auth_enforcement';
const TRANSACTION_AUTH_ANDROID_KEY = 'transaction_auth_enforcement.android';
const TRANSACTION_AUTH_IOS_KEY = 'transaction_auth_enforcement.ios';
const APP_OPEN_AUTH_GLOBAL_KEY = 'app_open_auth_enforcement';
const APP_OPEN_AUTH_ANDROID_KEY = 'app_open_auth_enforcement.android';
const APP_OPEN_AUTH_IOS_KEY = 'app_open_auth_enforcement.ios';
const CUSTOMER_SERVICE_ENABLED_KEY = 'customer_service.enabled';
const BUSINESS_TOOLS_ENFORCEMENT_KEY = 'business_tools.access.enforced';
const BUSINESS_TOOLS_PER_TOOL_KEY = 'business_tools.pricing.per_tool';
const BUSINESS_API_LIVE_PAYMENTS_KEY = 'business_api.live_payments.enabled';
const REGULATOR_MODE_KEY = 'enableRegulatorMode';
const REGULATOR_MODE_HELP = 'An explicit account override takes priority in both directions. Disabled forces review mode off; delete the override to follow the global setting again. Changing the global setting preserves account overrides. Country overrides do not apply.';
const COMMERCE_ENABLED_KEY = 'commerce.enabled';
const COMMERCE_SURFACE_FLAGS = [
  {
    key: COMMERCE_ENABLED_KEY,
    label: 'Commerce',
    description: 'Master switch for all customer commerce surfaces.'
  },
  {
    key: 'commerce.storefront.enabled',
    label: 'Storefront',
    description: 'Controls storefront visibility and access in the client app.'
  },
  {
    key: 'commerce.marketplace.enabled',
    label: 'Marketplace',
    description: 'Controls marketplace visibility and access in the client app.'
  },
  {
    key: 'commerce.marketplace.require_store_verification',
    label: 'Require store verification for marketplace',
    description:
      'When enabled, only verified stores appear in marketplace discovery. When disabled, active public stores can appear even if they are not verified. Product rules still apply.',
    defaultEnabled: true,
    inheritsCommerceEnabled: false
  },
  {
    key: 'commerce.pos.enabled',
    label: 'POS',
    description: 'Controls POS visibility and access in the client app.'
  }
];
const COMMERCE_SURFACE_KEYS = new Set(COMMERCE_SURFACE_FLAGS.filter((item) => item.inheritsCommerceEnabled !== false).map((item) => item.key));
const MARKETPLACE_PRODUCT_TYPE_FLAGS = [
  {
    key: 'commerce.marketplace.products.physical.enabled',
    label: 'Physical products',
    description: 'Controls physical product visibility and checkout in the marketplace. Storefront and POS are not affected.'
  },
  {
    key: 'commerce.marketplace.products.digital.enabled',
    label: 'Digital products',
    description: 'Controls digital product visibility and checkout in the marketplace. Storefront and POS are not affected.'
  },
  {
    key: 'commerce.marketplace.products.service.enabled',
    label: 'Service products',
    description: 'Controls service product visibility and checkout in the marketplace. Storefront and POS are not affected.'
  },
  {
    key: 'commerce.marketplace.products.training.enabled',
    label: 'Show training products in the marketplace',
    description: 'Controls training discovery in the marketplace. It does not affect paid learner access, training prices, direct-link/storefront visibility, or authoring permissions.'
  }
];
const MARKETPLACE_PRODUCT_TYPE_KEYS = new Set(MARKETPLACE_PRODUCT_TYPE_FLAGS.map((item) => item.key));
const SAVINGS_ENABLED_KEY = 'savings.enabled';
const SAVINGS_OPERATION_FLAGS = {
  'personal_saving.create': {
    label: ['Create savings', 'Créer une épargne'],
    description: ['Controls creation of new personal savings. Existing savings, deposits and withdrawals keep their own settings.', 'Contrôle la création de nouvelles épargnes personnelles. Les épargnes existantes, dépôts et retraits conservent leurs propres réglages.']
  },
  'personal_saving.deposit': {
    label: ['Deposit into savings', 'Déposer dans une épargne'],
    description: ['Controls new deposits into existing personal savings. Creation, viewing savings and withdrawals keep their own settings.', 'Contrôle les nouveaux dépôts dans les épargnes personnelles existantes. La création, la consultation et les retraits conservent leurs propres réglages.']
  }
};
const CUSTOMER_MESSAGE_FLAGS = new Set([
  SAVINGS_ENABLED_KEY, 'service.crypto.enabled', ...Object.keys(SAVINGS_OPERATION_FLAGS),
  'crypto.buy_crypto', 'crypto.sell_crypto', 'crypto.send_crypto', 'crypto.receive_crypto'
]);
const hasCustomerMessage = key => CUSTOMER_MESSAGE_FLAGS.has(String(key));
const PHONE_VERIFICATION_REQUIRED_KEY = 'account.phone_verification.required';
const ENHANCED_KYC_VERIFICATION_REQUIRED_KEY = 'account.enhanced_kyc_verification.required';
const AVEC_LOAN_REQUEST_REASON_KEY = 'avecLoanRequestReasonEnabled';
const CUSTOMER_APP_SERVICE_FLAGS = [
  { key: 'service.loans.enabled', label: 'Loans' },
  { key: SAVINGS_ENABLED_KEY, label: 'Savings' },
  { key: 'service.crypto.enabled', label: 'Crypto' },
  { key: 'service.cards.enabled', label: 'Cards' },
  { key: 'service.bill_payments.enabled', label: 'Bill payments' },
  { key: 'service.bank_accounts.enabled', label: 'Bank accounts' }
];
const CUSTOMER_APP_SERVICE_KEYS = new Set(CUSTOMER_APP_SERVICE_FLAGS.map((item) => item.key));
const ACCOUNT_VERIFICATION_REQUIREMENT_FLAGS = [
  {
    key: PHONE_VERIFICATION_REQUIRED_KEY,
    label: 'Phone number verification',
    description: 'Force the customer to verify their phone number before continuing.'
  },
  {
    key: ENHANCED_KYC_VERIFICATION_REQUIRED_KEY,
    label: 'Enhanced verification',
    description: 'Force the customer to complete enhanced verification before continuing.',
    disabledMessageEn: 'Please complete enhanced verification to continue using your account.',
    disabledMessageFr: 'Veuillez compléter la vérification renforcée pour continuer à utiliser votre compte.'
  }
];
const HIDDEN_FEATURE_FLAG_KEYS = new Set([
  'requesting_loan.enabled',
  'personal_saving.interest_payout.open.enabled',
  'personal_saving.interest_payout.locked.enabled'
]);
const HIDDEN_FEATURE_FLAG_GROUP_KEYS = new Set(['country', 'province', 'municipality', 'town', 'relograde', 'payment_method_network']);

const ACTION_LABELS = {
  fund_wallet: 'Wallet Deposit',
  withdraw_from_wallet: 'Wallet Payout',
  refund_to_wallet: 'Refund To Wallet',
  bonus: 'Bonus',
  manual_adjustment: 'Manual Adjustment',
  pay_internet_bill: 'Internet',
  pay_tv_subscription: 'TV Subscription',
  pay_electricity_bill: 'Electricity',
  pay_water_bill: 'Water',
  loan_request: 'Loan Request',
  loan_disbursement: 'Loan Disbursement',
  group_saving_round_distribution: 'Group Saving Round Distribution',
  repay_loan: 'Loan Repayment',
  fund_card: 'Card Funding',
  withdraw_from_card: 'Card Withdrawal',
  buy_card: 'Card Purchase',
  card_online_payment: 'Card Online Payment',
  card_maintenance: 'Card Maintenance',
  buy_crypto: 'Crypto Buy',
  sell_crypto: 'Crypto Sell',
  receive_crypto: 'Crypto Receive',
  send_crypto: 'Crypto Send',
  swap_crypto: 'Crypto Swap',
  request_payment: 'Request Payment',
  pay_request: 'Pay Request',
  commerce_checkout_payment: 'Checkout Payment',
  create_commerce_store: 'Create Commerce Store',
  commerce_store_creation: 'Commerce Store Creation',
  settlement: 'Settlement',
  e_sim_purchase: 'eSIM Purchase',
  e_sim_topup: 'eSIM Top-up',
  send_airtime: 'Send Airtime',
  send_data_bundles: 'Send Data Bundles',
  buy_gift_card: 'Gift Card Purchase',
  pay_netflix: 'Netflix',
  inter_transfer: 'Inter Transfer',
  other: 'Other'
};

const SUPPORTED_KEYS = [
  'wallet',
  'bill_payments',
  'lending',
  'card',
  'crypto',
  'payment_request',
  'e_sim',
  'airtime',
  'beneficiary',
  'kyc',
  'device',
  'fees',
  'geo',
  'transactions',
  'payment_methods',
  'support',
  'storage',
  'iban',
  'gift_cards'
];

const CRYPTO_COLLECTION_GATE_KEY = 'crypto.external.collection.verified_only';
const CRYPTO_COLLECTION_PUBLIC_ENDPOINTS_KEY = 'crypto.external.collection.allow_public_endpoints';
const NOTIFICATION_PERMISSION_WELCOME_KEY = 'notification.permission.request_on_welcome_screen';
const CRYPTO_COLLECTION_GATE_KYC_STATUSES = ['APPROVED', 'PROVISIONALLY_APPROVED'];
const GENERIC_DISABLED_MESSAGE_HELP =
  'Optional. Shown to users when this feature is disabled. If left empty, the app will use the default maintenance message.';
const SAVINGS_DISABLED_MESSAGE_HELP =
  'Explain the savings pause and the next steps customers can take. The message applies to global, country and account restrictions. Leave both languages blank to use the default savings notice.';
const DISABLED_BEHAVIOR_OPTIONS = [
  { value: 'BLOCK_REQUEST', label: 'Block request' },
  { value: 'ACCEPT_AND_QUEUE', label: 'Accept and queue' }
];
const CLIENT_PRESENTATION_OPTIONS = [
  { value: 'SHOW', label: 'Show', description: 'Show the feature normally.' },
  { value: 'HIDE', label: 'Hide', description: 'Remove the service from the app UI.' },
  { value: 'SHOW_UNAVAILABLE', label: 'Show unavailable', description: 'Show a disabled service card as unavailable.' },
  { value: 'SHOW_COMING_SOON', label: 'Show coming soon', description: 'Show a disabled service card as coming soon.' }
];
const ENABLED_CLIENT_PRESENTATION = 'SHOW';
const DISABLED_CLIENT_PRESENTATION_FALLBACK = 'SHOW_UNAVAILABLE';
const QUEUED_PROVIDER_WORK_MODE_OPTIONS = [
  { value: 'HOLD_ALL_PROVIDER_WORK', label: 'Hold all provider work' },
  { value: 'ALLOW_CARD_HOLDER_VERIFICATION', label: 'Allow cardholder verification' }
];
const IBAN_OVERRIDE_TYPES = [
  {
    prefix: 'iban.enabled',
    label: 'IBAN available',
    help: 'Allows this account to receive usable IBAN / bank transfer details for the selected currency.'
  },
  {
    prefix: 'iban.application.enabled',
    label: 'IBAN application enabled',
    help: 'Allows this account to start enhanced verification for the selected currency.'
  },
  {
    prefix: 'iban.default_account.enabled',
    label: 'Default Fondeka bank account',
    help: 'Allows or blocks returning the default Fondeka bank account for the selected currency.'
  }
];
const IBAN_CURRENCY_OPTIONS = ['USD', 'EUR', 'GBP', 'CDF'];

const formatKeyPart = (value) =>
  String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatLabel = (key) => {
  if (LABELS[key]) return LABELS[key];
  const raw = String(key || '');
  const apiProduct = raw.match(/^business_api\.bill_products\.([a-z][a-z0-9_]*)\.enabled$/);
  if (apiProduct) return `${formatKeyPart(apiProduct[1]).replace(/\bSnel\b/g, 'SNEL').replace(/\bDrc\b/g, 'DRC').replace(/\bCanal Plus\b/g, 'Canal+')} · API opt-in`;
  if (!raw.includes('.')) return formatKeyPart(raw);
  return raw
    .split('.')
    .map((part) => formatKeyPart(part))
    .join(' · ');
};

const isActionLimitKey = (key) => String(key || '').startsWith(ACTION_LIMIT_PREFIX);

const actionFromLimitKey = (key) => String(key || '').replace(ACTION_LIMIT_PREFIX, '');

const formatActionLabel = (key) => {
  const action = actionFromLimitKey(key);
  return ACTION_LABELS[action] || formatKeyPart(action);
};

const getDisabledMessagePlaceholder = (key) =>
  key === SAVINGS_ENABLED_KEY
    ? 'Optional. Shown to users when savings is globally disabled.'
    : 'Optional. Shown to users when this feature is disabled.';

const getDisabledMessageHelp = (key) => (key === SAVINGS_ENABLED_KEY ? SAVINGS_DISABLED_MESSAGE_HELP : GENERIC_DISABLED_MESSAGE_HELP);
const supportsCountryOverrides = (key) => key === SAVINGS_ENABLED_KEY || CUSTOMER_APP_SERVICE_KEYS.has(String(key || '')) || COMMERCE_SURFACE_KEYS.has(String(key || '')) || MARKETPLACE_PRODUCT_TYPE_KEYS.has(String(key || ''));
const normalizeDisabledBehavior = (value) => (value === 'ACCEPT_AND_QUEUE' ? 'ACCEPT_AND_QUEUE' : 'BLOCK_REQUEST');
const normalizeClientPresentation = (value, fallback = ENABLED_CLIENT_PRESENTATION) => {
  const normalized = String(value || '').trim().toUpperCase();
  return CLIENT_PRESENTATION_OPTIONS.some((option) => option.value === normalized) ? normalized : fallback;
};
const formatDisabledBehavior = (value) => {
  const normalized = normalizeDisabledBehavior(value);
  return DISABLED_BEHAVIOR_OPTIONS.find((option) => option.value === normalized)?.label || normalized;
};
const formatClientPresentation = (value) => {
  const normalized = normalizeClientPresentation(value, DISABLED_CLIENT_PRESENTATION_FALLBACK);
  return CLIENT_PRESENTATION_OPTIONS.find((option) => option.value === normalized)?.label || normalized;
};
const isCardOrderingFeatureFlag = (key) => String(key || '') === CARD_ORDERING_FEATURE_FLAG_KEY;
const normalizeQueuedProviderWorkMode = (value, key) => {
  if (value === 'ALLOW_CARD_HOLDER_VERIFICATION' && isCardOrderingFeatureFlag(key)) return 'ALLOW_CARD_HOLDER_VERIFICATION';
  return 'HOLD_ALL_PROVIDER_WORK';
};
const formatQueuedProviderWorkMode = (value, key) => {
  const normalized = normalizeQueuedProviderWorkMode(value, key);
  return QUEUED_PROVIDER_WORK_MODE_OPTIONS.find((option) => option.value === normalized)?.label || normalized;
};
const isOutboxDispatchKey = (key) => String(key || '').startsWith('outbox.dispatch.');

const isCryptoSpreadActionKey = (key) => String(key || '').startsWith(CRYPTO_SPREAD_ACTION_PREFIX);
const actionFromCryptoSpreadKey = (key) => String(key || '').replace(CRYPTO_SPREAD_ACTION_PREFIX, '');
const formatCryptoSpreadActionLabel = (key) => {
  const action = actionFromCryptoSpreadKey(key);
  return ACTION_LABELS[action] || formatKeyPart(action);
};
const normalizeActionToken = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, '_');
const isSavingsRelatedKey = (key) => {
  const raw = String(key || '');
  return raw === SAVINGS_ENABLED_KEY || raw === AVEC_LOAN_REQUEST_REASON_KEY || raw.startsWith('personal_saving.') || raw.startsWith('group_saving.') || raw.startsWith('savings.');
};
const isHiddenFeatureFlag = (key) => {
  const raw = String(key || '');
  return HIDDEN_FEATURE_FLAG_KEYS.has(raw) || raw.startsWith('payment.method.');
};

const normalizeOverride = (entry) => {
  if (!entry || typeof entry !== 'object') return null;
  const accountId = entry.accountId ?? entry.account_id ?? entry.id ?? entry?.account?.id ?? '';
  const email = entry.email ?? entry.emailAddress ?? entry.accountEmail ?? entry?.account?.email ?? '';
  const firstName = entry.firstName ?? entry.accountFirstName ?? entry?.account?.firstName ?? '';
  const lastName = entry.lastName ?? entry.accountLastName ?? entry?.account?.lastName ?? '';
  const username = entry.username ?? entry.accountUsername ?? entry?.account?.username ?? '';
  const accountReference = entry.accountReference ?? entry?.account?.accountReference ?? '';
  const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
  if ((accountId === null || accountId === undefined || accountId === '') && !email) return null;
  const hasAccount = accountId !== null && accountId !== undefined && accountId !== '';
  const normalizedTarget = hasAccount ? String(accountId) : String(email);
  const targetType = hasAccount ? 'account' : 'email';
  return {
    id: `${targetType}:${normalizedTarget}`,
    accountId: hasAccount ? String(accountId) : '',
    email: hasAccount ? '' : String(email),
    targetType,
    targetLabel: hasAccount ? `Account ${accountId}` : `Email ${email}`,
    displayName: fullName || username || '',
    displayEmail: hasAccount ? String(email || '') : String(email || ''),
    username: String(username || ''),
    accountReference: String(accountReference || ''),
    enabled: Boolean(entry.enabled),
    clientPresentation: Boolean(entry.enabled)
      ? ENABLED_CLIENT_PRESENTATION
      : normalizeClientPresentation(entry.clientPresentation ?? entry.client_presentation, DISABLED_CLIENT_PRESENTATION_FALLBACK)
  };
};

const normalizeCountryOverride = (entry) => {
  if (!entry || typeof entry !== 'object') return null;
  const countryCode = String(entry.countryCode ?? entry.country_code ?? entry.code ?? '').trim().toUpperCase();
  if (!countryCode) return null;
  return {
    id: `country:${countryCode}`,
    accountId: '',
    email: '',
    countryCode,
    targetType: 'country',
    targetLabel: `Country ${countryCode}`,
    enabled: Boolean(entry.enabled),
    clientPresentation: Boolean(entry.enabled)
      ? ENABLED_CLIENT_PRESENTATION
      : normalizeClientPresentation(entry.clientPresentation ?? entry.client_presentation, DISABLED_CLIENT_PRESENTATION_FALLBACK)
  };
};

function CollapsibleSection({ title, subtitle = null, count = null, children, defaultOpen = false, view, category = 'general', searchTerms = [], hidden = false }) {
  const { enableRegulatorMode } = useAuth();
  if (enableRegulatorMode !== false && isRegulatorRestrictedService(title)) return null;
  const visible = featureFlagSectionVisible(view, category, title, subtitle, searchTerms);
  return <details hidden={hidden || !visible} open={defaultOpen || Boolean(view?.query.trim())} className={styles.section} data-settings-section={title}>
    <summary><strong>{title}</strong><span className={styles.sectionSummaryEnd}>{count !== null && <span>{count}</span>}<svg className={styles.sectionChevron} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m7 4 6 6-6 6" /></svg></span></summary>
    <div className={styles.sectionBody}>{subtitle && <p className={styles.sectionSubtitle}>{subtitle}</p>}{children}</div>
  </details>;
}

function FeatureFlagMeta({ flag }) {
  if (!flag?.key) return null;
  if (flag.key === REGULATOR_MODE_KEY) return <div style={{ color: 'var(--muted)', fontSize: '12px', marginTop: '0.2rem' }}>Presentation signal only. Backend payment authorization and service eligibility are unchanged.</div>;
  const dispatch = isOutboxDispatchKey(flag.key);
  return (
    <div style={{ display: 'grid', gap: '0.2rem', color: 'var(--muted)', fontSize: '12px', marginTop: '0.2rem' }}>
      <div>Disabled behavior: {formatDisabledBehavior(flag.disabledBehavior)}</div>
      {normalizeDisabledBehavior(flag.disabledBehavior) === 'ACCEPT_AND_QUEUE' && (
        <div>Queued provider work: {formatQueuedProviderWorkMode(flag.queuedProviderWorkMode, flag.key)}</div>
      )}
      {!flag.enabled && <div>Client presentation: {formatClientPresentation(flag.clientPresentation)}</div>}
      {dispatch && <div>Worker/provider dispatch control. Turning it off pauses provider submission but does not block transaction creation by itself.</div>}
    </div>
  );
}

const getOverrideErrorMessage = (err, fallback) => {
  if (err?.status === 404) return 'Account or email not found';
  return err?.message || fallback;
};

function ClientPresentationSelect({ id, value, onChange, disabled = false }) {
  const selectedValue = normalizeClientPresentation(value, DISABLED_CLIENT_PRESENTATION_FALLBACK);
  const selected = CLIENT_PRESENTATION_OPTIONS.find((option) => option.value === selectedValue);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
      <label htmlFor={id}>Client presentation</label>
      <PresentationSelect id={id} value={selectedValue} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {CLIENT_PRESENTATION_OPTIONS.map((option) => (
          <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option.value} value={option.value}>
            {option.label} ({option.value})
          </option>
        ))}
      </PresentationSelect>
      <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{selected?.description}</div>
    </div>
  );
}

const withOverrideIdentity = async (entry) => {
  if (!entry || entry.targetType !== 'account' || !entry.accountId) return entry;
  if (entry.displayName || entry.displayEmail) return entry;
  try {
    const account = await api.accounts.get(entry.accountId);
    const fullName = [account?.firstName, account?.lastName].filter(Boolean).join(' ').trim();
    return {
      ...entry,
      displayName: fullName || account?.username || '',
      displayEmail: account?.email || '',
      username: account?.username || '',
      accountReference: entry.accountReference || account?.accountReference || ''
    };
  } catch {
    return entry;
  }
};

export default function FeatureFlagsPage() {
  const { t, locale } = useLocale();
  const fr = String(locale).startsWith('fr');
  const say = (en, french) => fr ? french : en;
  const [settingsArea, setSettingsArea] = useState('all');
  const [settingsQuery, setSettingsQuery] = useState('');
  const flagView = { area: settingsArea, query: settingsQuery };
  useEffect(() => { if (typeof window !== 'undefined') setSettingsQuery(new URLSearchParams(window.location.search).get('q') || ''); }, []);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let timer;
    const reveal = () => {
      if (!window.location.hash) return;
      setSettingsArea('all');
      setSettingsQuery('');
      clearTimeout(timer);
      timer = setTimeout(() => {
        let target;
        try { target = document.getElementById(decodeURIComponent(window.location.hash.slice(1))); } catch { return; }
        if (!target) return;
        const nested = target.querySelector('details');
        if (nested) nested.open = true;
        let parent = target.closest('details');
        while (parent) { parent.open = true; parent = parent.parentElement?.closest('details'); }
        target.scrollIntoView({ block: 'start' });
      }, 0);
    };
    reveal(); window.addEventListener('hashchange', reveal);
    return () => { clearTimeout(timer); window.removeEventListener('hashchange', reveal); };
  }, []);
  const { session, refreshSession, refreshAdminProfile, enableRegulatorMode } = useAuth();
  const canManageRegulatorMode = useMemo(() => {
    const access = session?.tokens?.accessToken?.payload || {};
    const id = session?.tokens?.idToken?.payload || {};
    const groups = [access['cognito:groups'], access.groups, id['cognito:groups'], id.groups].flatMap((value) => Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []).map((group) => String(group).trim().toUpperCase());
    return groups.includes('ADMIN') || groups.includes('SUPER_ADMIN');
  }, [session]);
  const [allFlags, setFlags] = useState([]);
  const flags = useMemo(() => enableRegulatorMode === false ? allFlags : allFlags.filter((flag) => !isRegulatorRestrictedService(flag.key)), [allFlags, enableRegulatorMode]);
  const regulatorModeFlag = flags.find((flag) => flag.key === REGULATOR_MODE_KEY);
  const [cryptoProductNamesById, setCryptoProductNamesById] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState('');
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [draftKey, setDraftKey] = useState('');
  const [draftEnabled, setDraftEnabled] = useState(true);
  const [draftDisabledBehavior, setDraftDisabledBehavior] = useState('BLOCK_REQUEST');
  const [draftQueuedProviderWorkMode, setDraftQueuedProviderWorkMode] = useState('HOLD_ALL_PROVIDER_WORK');
  const [draftClientPresentation, setDraftClientPresentation] = useState(DISABLED_CLIENT_PRESENTATION_FALLBACK);
  const [draftDisabledMessageEn, setDraftDisabledMessageEn] = useState('');
  const [draftDisabledMessageFr, setDraftDisabledMessageFr] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [editDialog, setEditDialog] = useState(null);
  const [editLoading, setEditLoading] = useState(false);
  const [editDraftEnabled, setEditDraftEnabled] = useState(true);
  const [editDraftDisabledBehavior, setEditDraftDisabledBehavior] = useState('BLOCK_REQUEST');
  const [editDraftQueuedProviderWorkMode, setEditDraftQueuedProviderWorkMode] = useState('HOLD_ALL_PROVIDER_WORK');
  const [editDraftClientPresentation, setEditDraftClientPresentation] = useState(DISABLED_CLIENT_PRESENTATION_FALLBACK);
  const [editDraftDisabledMessageEn, setEditDraftDisabledMessageEn] = useState('');
  const [editDraftDisabledMessageFr, setEditDraftDisabledMessageFr] = useState('');
  const [overrideDialog, setOverrideDialog] = useState(null);
  const [overridesLoading, setOverridesLoading] = useState(false);
  const [overridesSaving, setOverridesSaving] = useState(false);
  const [overrideAccountId, setOverrideAccountId] = useState('');
  const [overrideEnabled, setOverrideEnabled] = useState(true);
  const [overrideClientPresentation, setOverrideClientPresentation] = useState(DISABLED_CLIENT_PRESENTATION_FALLBACK);
  const [overrideEmail, setOverrideEmail] = useState('');
  const [overrideEmailEnabled, setOverrideEmailEnabled] = useState(true);
  const [overrideEmailClientPresentation, setOverrideEmailClientPresentation] = useState(DISABLED_CLIENT_PRESENTATION_FALLBACK);
  const [overrideWebPolicy, setOverrideWebPolicy] = useState('INHERIT');
  const [overrideEmailWebPolicy, setOverrideEmailWebPolicy] = useState('INHERIT');
  const [overrideCountryCode, setOverrideCountryCode] = useState('');
  const [overrideCountryEnabled, setOverrideCountryEnabled] = useState(true);
  const [overrideCountryClientPresentation, setOverrideCountryClientPresentation] = useState(DISABLED_CLIENT_PRESENTATION_FALLBACK);
  const [overrides, setOverrides] = useState([]);
  const [spreadActionDraft, setSpreadActionDraft] = useState('');
  const [spreadActionEnabled, setSpreadActionEnabled] = useState(true);
  const [ibanOverrideAccountId, setIbanOverrideAccountId] = useState('');
  const [ibanOverrideCurrency, setIbanOverrideCurrency] = useState('USD');
  const [ibanOverridePrefix, setIbanOverridePrefix] = useState('iban.application.enabled');
  const [ibanOverrideEnabled, setIbanOverrideEnabled] = useState(true);
  const [ibanOverrideSaving, setIbanOverrideSaving] = useState(false);
  const canEditOverrides = overrideDialog?.key !== REGULATOR_MODE_KEY || canManageRegulatorMode;
  const canPresentFlag = (key) => enableRegulatorMode === false || !isRegulatorRestrictedService(key);

  useEffect(() => {
    if (enableRegulatorMode !== true) return;
    // This page stays mounted across mode changes so open nonfinancial sections
    // survive. Dismiss editors for services that have just become hidden.
    setEditDialog((current) => isRegulatorRestrictedService(current?.key) ? null : current);
    setOverrideDialog((current) => isRegulatorRestrictedService(current?.key) ? null : current);
    setConfirm((current) => isRegulatorRestrictedService(current?.key) ? null : current);
    setDeleteConfirm((current) => isRegulatorRestrictedService(current?.key) ? null : current);
    setDraftKey((current) => isRegulatorRestrictedService(current) ? '' : current);
  }, [enableRegulatorMode]);

  const showFlagError = async (err, fallback, key) => {
    if (key === REGULATOR_MODE_KEY && err?.status === 401) await refreshSession(true);
    setError(key === REGULATOR_MODE_KEY && err?.status === 403 ? `Permission denied. ${err?.message || fallback}` : err?.message || fallback);
  };

  const ibanOverrideCurrencyCode = ibanOverrideCurrency.trim().toUpperCase();
  const ibanOverrideKey = ibanOverrideCurrencyCode ? `${ibanOverridePrefix}.${ibanOverrideCurrencyCode}` : '';
  const selectedIbanOverrideType = IBAN_OVERRIDE_TYPES.find((option) => option.prefix === ibanOverridePrefix) || IBAN_OVERRIDE_TYPES[0];

  const customerAppServiceRows = useMemo(
    () =>
      CUSTOMER_APP_SERVICE_FLAGS.filter((service) => enableRegulatorMode === false || !isRegulatorRestrictedService(service.key)).map((service) => {
        const flag = flags.find((item) => String(item.key) === service.key);
        return {
          ...service,
          flag: flag || { key: service.key, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true }
        };
      }),
    [flags, enableRegulatorMode]
  );

  const commerceRows = useMemo(() => {
    const masterFlag =
      flags.find((item) => String(item.key) === COMMERCE_ENABLED_KEY) || {
        key: COMMERCE_ENABLED_KEY,
        enabled: true,
        disabledBehavior: 'BLOCK_REQUEST',
        queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK',
        isDefault: true
      };
    const commerceEnabled = Boolean(masterFlag.enabled);
    return COMMERCE_SURFACE_FLAGS.map((surface) => {
      const flag =
        flags.find((item) => String(item.key) === surface.key) || {
          key: surface.key,
          enabled: surface.defaultEnabled ?? true,
          disabledBehavior: 'BLOCK_REQUEST',
          queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK',
          isDefault: true
        };
      const isChild = surface.key !== COMMERCE_ENABLED_KEY && surface.inheritsCommerceEnabled !== false;
      return {
        ...surface,
        flag,
        effectiveEnabled: isChild ? commerceEnabled && Boolean(flag.enabled) : Boolean(flag.enabled),
        parentDisabled: isChild && !commerceEnabled
      };
    });
  }, [flags]);

  const marketplaceProductTypeRows = useMemo(
    () =>
      MARKETPLACE_PRODUCT_TYPE_FLAGS.map((productType) => {
        const flag =
          flags.find((item) => String(item.key) === productType.key) || {
            key: productType.key,
            enabled: true,
            disabledBehavior: 'BLOCK_REQUEST',
            queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK',
            isDefault: true
          };
        return { ...productType, flag };
      }),
    [flags]
  );

  const accountVerificationRequirementRows = useMemo(
    () =>
      ACCOUNT_VERIFICATION_REQUIREMENT_FLAGS.map((requirement) => {
        const flag = flags.find((item) => String(item.key) === requirement.key);
        return {
          ...requirement,
          flag: flag || {
            key: requirement.key,
            enabled: false,
            disabledBehavior: 'BLOCK_REQUEST',
            queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK',
            disabledMessageEn: requirement.disabledMessageEn || '',
            disabledMessageFr: requirement.disabledMessageFr || '',
            isDefault: true
          }
        };
      }),
    [flags]
  );

  const cryptoCollectionGateFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === CRYPTO_COLLECTION_GATE_KEY),
    [flags]
  );

  const cryptoCollectionPublicEndpointsFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === CRYPTO_COLLECTION_PUBLIC_ENDPOINTS_KEY),
    [flags]
  );

  const notificationPermissionWelcomeFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === NOTIFICATION_PERMISSION_WELCOME_KEY),
    [flags]
  );

  const cryptoSpreadGlobalFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === CRYPTO_SPREAD_GLOBAL_KEY),
    [flags]
  );
  const trustedDeviceGlobalFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === TRUSTED_DEVICE_GLOBAL_KEY),
    [flags]
  );
  const trustedDeviceAndroidFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === TRUSTED_DEVICE_ANDROID_KEY),
    [flags]
  );
  const trustedDeviceIosFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === TRUSTED_DEVICE_IOS_KEY),
    [flags]
  );
  const trustedDeviceWebFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === TRUSTED_DEVICE_WEB_KEY),
    [flags]
  );
  const transactionAuthGlobalFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === TRANSACTION_AUTH_GLOBAL_KEY),
    [flags]
  );
  const transactionAuthAndroidFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === TRANSACTION_AUTH_ANDROID_KEY),
    [flags]
  );
  const transactionAuthIosFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === TRANSACTION_AUTH_IOS_KEY),
    [flags]
  );
  const appOpenAuthGlobalFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === APP_OPEN_AUTH_GLOBAL_KEY),
    [flags]
  );
  const appOpenAuthAndroidFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === APP_OPEN_AUTH_ANDROID_KEY),
    [flags]
  );
  const appOpenAuthIosFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === APP_OPEN_AUTH_IOS_KEY),
    [flags]
  );

  const interTransferFlag = useMemo(
    () => flags.find((flag) => String(flag.key) === INTER_TRANSFER_FLAG_KEY),
    [flags]
  );

  const cryptoSpreadActionFlags = useMemo(
    () =>
      flags
        .filter((flag) => isCryptoSpreadActionKey(flag.key))
        .sort((a, b) => actionFromCryptoSpreadKey(a.key).localeCompare(actionFromCryptoSpreadKey(b.key))),
    [flags]
  );

  const otherFlags = useMemo(
    () =>
      flags.filter(
        (flag) =>
          !isHiddenFeatureFlag(flag.key) &&
          flag.key !== REGULATOR_MODE_KEY &&
          String(flag.key) !== CRYPTO_COLLECTION_GATE_KEY &&
          String(flag.key) !== CRYPTO_COLLECTION_PUBLIC_ENDPOINTS_KEY &&
          String(flag.key) !== NOTIFICATION_PERMISSION_WELCOME_KEY &&
          String(flag.key) !== CRYPTO_SPREAD_GLOBAL_KEY &&
          String(flag.key) !== INTER_TRANSFER_FLAG_KEY &&
          String(flag.key) !== TRUSTED_DEVICE_GLOBAL_KEY &&
          String(flag.key) !== TRUSTED_DEVICE_ANDROID_KEY &&
          String(flag.key) !== TRUSTED_DEVICE_IOS_KEY &&
          String(flag.key) !== TRUSTED_DEVICE_WEB_KEY &&
          String(flag.key) !== TRANSACTION_AUTH_GLOBAL_KEY &&
          String(flag.key) !== TRANSACTION_AUTH_ANDROID_KEY &&
          String(flag.key) !== TRANSACTION_AUTH_IOS_KEY &&
          String(flag.key) !== APP_OPEN_AUTH_GLOBAL_KEY &&
          String(flag.key) !== APP_OPEN_AUTH_ANDROID_KEY &&
          String(flag.key) !== APP_OPEN_AUTH_IOS_KEY &&
          String(flag.key) !== BUSINESS_API_LIVE_PAYMENTS_KEY &&
          String(flag.key) !== BILL_RECEIPT_DOCUMENT_FLAG_KEY &&
          !isCrossBorderPolicyKey(flag.key) &&
          String(flag.key) !== 'business_tools.reseller.visible' &&
          !COMMERCE_SURFACE_KEYS.has(String(flag.key)) &&
          !MARKETPLACE_PRODUCT_TYPE_KEYS.has(String(flag.key)) &&
          !CUSTOMER_APP_SERVICE_KEYS.has(String(flag.key)) &&
          !isSavingsRelatedKey(flag.key) &&
          !isCryptoSpreadActionKey(flag.key)
      ),
    [flags]
  );

  const savingsFlags = useMemo(
    () =>
      flags
        .filter((flag) => !isHiddenFeatureFlag(flag.key))
        .filter((flag) => !isActionLimitKey(flag.key))
        .filter((flag) => !CUSTOMER_APP_SERVICE_KEYS.has(String(flag.key)))
        .filter((flag) => isSavingsRelatedKey(flag.key))
        .sort((a, b) => String(a.key || '').localeCompare(String(b.key || ''))),
    [flags]
  );

  const actionLimitFlags = useMemo(
    () =>
      flags
        .filter((flag) => String(flag.key) !== CRYPTO_COLLECTION_GATE_KEY)
        .filter((flag) => String(flag.key) !== CRYPTO_COLLECTION_PUBLIC_ENDPOINTS_KEY)
        .filter((flag) => isActionLimitKey(flag.key))
        .sort((a, b) => actionFromLimitKey(a.key).localeCompare(actionFromLimitKey(b.key))),
    [flags]
  );

  const groupedFlags = useMemo(() => {
    const groups = new Map();
    otherFlags
      .filter((flag) => !isActionLimitKey(flag.key))
      .forEach((flag) => {
        const rawKey = String(flag.key || '');
        const groupKey = rawKey.includes('.') ? rawKey.split('.')[0] : 'modules';
        if (HIDDEN_FEATURE_FLAG_GROUP_KEYS.has(groupKey)) return;
        const list = groups.get(groupKey) || [];
        list.push(flag);
        groups.set(groupKey, list);
      });
    const sortedGroups = Array.from(groups.entries()).sort(([a], [b]) => {
      if (a === 'modules') return -1;
      if (b === 'modules') return 1;
      return a.localeCompare(b);
    });
    if (!groups.has('airtime')) {
      sortedGroups.push(['airtime', []]);
      sortedGroups.sort(([a], [b]) => {
        if (a === 'modules') return -1;
        if (b === 'modules') return 1;
        return a.localeCompare(b);
      });
    }
    return sortedGroups.map(([groupKey, list]) => ({
      key: groupKey,
      label: groupKey === 'modules' ? 'Module flags' : formatKeyPart(groupKey),
      flags: list.sort((a, b) => String(a.key || '').localeCompare(String(b.key || '')))
    }));
  }, [otherFlags]);

  const formatResolvedLabel = (key) => {
    const raw = String(key || '');
    if (SAVINGS_OPERATION_FLAGS[raw]) return say(...SAVINGS_OPERATION_FLAGS[raw].label);
    const cryptoProductMatch = raw.match(/^crypto\.product\.([^.]+)\.(collection|payout)\.enabled$/);
    if (cryptoProductMatch) {
      const [, cryptoProductId, flow] = cryptoProductMatch;
      const productName = cryptoProductNamesById[String(cryptoProductId)] || `#${cryptoProductId}`;
      return `Crypto Product · ${productName} · ${formatKeyPart(flow)} · Enabled`;
    }
    return formatLabel(raw);
  };

  const formatResolvedDisplayLabel = (key) => (isActionLimitKey(key) ? formatActionLabel(key) : formatResolvedLabel(key));

  const syncFlagInState = (key, payload) => {
    if (key === REGULATOR_MODE_KEY) void refreshAdminProfile();
    setFlags((prev) => {
      const nextFlag = {
        key,
        ...(key === REGULATOR_MODE_KEY ? { isDefault: false } : {}),
        enabled: Boolean(payload?.enabled),
        disabledBehavior: normalizeDisabledBehavior(payload?.disabledBehavior),
        queuedProviderWorkMode: normalizeQueuedProviderWorkMode(payload?.queuedProviderWorkMode, key),
        clientPresentation: Boolean(payload?.enabled)
          ? ENABLED_CLIENT_PRESENTATION
          : normalizeClientPresentation(payload?.clientPresentation, DISABLED_CLIENT_PRESENTATION_FALLBACK),
        disabledMessageEn: payload?.disabledMessageEn ?? '',
        disabledMessageFr: payload?.disabledMessageFr ?? ''
      };
      const exists = prev.some((flag) => flag.key === key);
      if (exists) {
        return prev.map((flag) => (flag.key === key ? { ...flag, ...nextFlag } : flag));
      }
      return [nextFlag, ...prev];
    });
  };

  const loadFlagDetail = async (key, fallbackFlag = null) => {
    try {
      const res = await api.featureFlags.get(key);
      return {
        key,
        enabled: Boolean(res?.enabled),
        disabledBehavior: normalizeDisabledBehavior(res?.disabledBehavior),
        queuedProviderWorkMode: normalizeQueuedProviderWorkMode(res?.queuedProviderWorkMode, key),
        clientPresentation: Boolean(res?.enabled)
          ? ENABLED_CLIENT_PRESENTATION
          : normalizeClientPresentation(res?.clientPresentation, DISABLED_CLIENT_PRESENTATION_FALLBACK),
        disabledMessageEn: res?.disabledMessageEn ?? '',
        disabledMessageFr: res?.disabledMessageFr ?? ''
      };
    } catch (err) {
      if (err?.status === 404) {
        return {
          key,
          enabled: Boolean(fallbackFlag?.enabled),
          disabledBehavior: normalizeDisabledBehavior(fallbackFlag?.disabledBehavior),
          queuedProviderWorkMode: normalizeQueuedProviderWorkMode(fallbackFlag?.queuedProviderWorkMode, key),
          clientPresentation: Boolean(fallbackFlag?.enabled)
            ? ENABLED_CLIENT_PRESENTATION
            : normalizeClientPresentation(fallbackFlag?.clientPresentation, DISABLED_CLIENT_PRESENTATION_FALLBACK),
          disabledMessageEn: fallbackFlag?.disabledMessageEn ?? '',
          disabledMessageFr: fallbackFlag?.disabledMessageFr ?? ''
        };
      }
      throw err;
    }
  };

  const loadFlags = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.featureFlags.list();
      const list = (Array.isArray(res) ? res : []).map((flag) => ({
        ...flag,
        disabledBehavior: normalizeDisabledBehavior(flag?.disabledBehavior),
        queuedProviderWorkMode: normalizeQueuedProviderWorkMode(flag?.queuedProviderWorkMode, flag?.key),
        clientPresentation: Boolean(flag?.enabled)
          ? ENABLED_CLIENT_PRESENTATION
          : normalizeClientPresentation(flag?.clientPresentation, DISABLED_CLIENT_PRESENTATION_FALLBACK)
      }));
      const hasCryptoCollectionGate = list.some((flag) => String(flag?.key) === CRYPTO_COLLECTION_GATE_KEY);
      const hasPublicEndpointsFlag = list.some((flag) => String(flag?.key) === CRYPTO_COLLECTION_PUBLIC_ENDPOINTS_KEY);
      const hasNotificationPermissionWelcomeFlag = list.some((flag) => String(flag?.key) === NOTIFICATION_PERMISSION_WELCOME_KEY);
      const hasCryptoSpreadGlobal = list.some((flag) => String(flag?.key) === CRYPTO_SPREAD_GLOBAL_KEY);
      const hasInterTransferFlag = list.some((flag) => String(flag?.key) === INTER_TRANSFER_FLAG_KEY);
      const hasTrustedGlobalFlag = list.some((flag) => String(flag?.key) === TRUSTED_DEVICE_GLOBAL_KEY);
      const hasTrustedAndroidFlag = list.some((flag) => String(flag?.key) === TRUSTED_DEVICE_ANDROID_KEY);
      const hasTrustedIosFlag = list.some((flag) => String(flag?.key) === TRUSTED_DEVICE_IOS_KEY);
      const hasTrustedWebFlag = list.some((flag) => String(flag?.key) === TRUSTED_DEVICE_WEB_KEY);
      const hasTransactionAuthGlobalFlag = list.some((flag) => String(flag?.key) === TRANSACTION_AUTH_GLOBAL_KEY);
      const hasTransactionAuthAndroidFlag = list.some((flag) => String(flag?.key) === TRANSACTION_AUTH_ANDROID_KEY);
      const hasTransactionAuthIosFlag = list.some((flag) => String(flag?.key) === TRANSACTION_AUTH_IOS_KEY);
      const hasCustomerServiceEnabledFlag = list.some((flag) => String(flag?.key) === CUSTOMER_SERVICE_ENABLED_KEY);
      const hasBusinessToolsPerToolFlag = list.some((flag) => String(flag?.key) === BUSINESS_TOOLS_PER_TOOL_KEY);
      const defaults = [];
      if (!list.some((flag) => flag.key === REGULATOR_MODE_KEY)) defaults.push({ key: REGULATOR_MODE_KEY, enabled: false, isDefault: true });
      COMMERCE_SURFACE_FLAGS.forEach((surface) => {
        const exists = list.some((flag) => String(flag?.key) === surface.key);
        if (!exists) defaults.push({ key: surface.key, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      });
      CUSTOMER_APP_SERVICE_FLAGS.forEach((service) => {
        const exists = list.some((flag) => String(flag?.key) === service.key);
        if (!exists) defaults.push({ key: service.key, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      });
      if (!hasCryptoCollectionGate) defaults.push({ key: CRYPTO_COLLECTION_GATE_KEY, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasPublicEndpointsFlag) defaults.push({ key: CRYPTO_COLLECTION_PUBLIC_ENDPOINTS_KEY, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasNotificationPermissionWelcomeFlag) defaults.push({ key: NOTIFICATION_PERMISSION_WELCOME_KEY, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasCryptoSpreadGlobal) defaults.push({ key: CRYPTO_SPREAD_GLOBAL_KEY, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasInterTransferFlag) defaults.push({ key: INTER_TRANSFER_FLAG_KEY, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasTrustedGlobalFlag) defaults.push({ key: TRUSTED_DEVICE_GLOBAL_KEY, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasTrustedAndroidFlag) defaults.push({ key: TRUSTED_DEVICE_ANDROID_KEY, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasTrustedIosFlag) defaults.push({ key: TRUSTED_DEVICE_IOS_KEY, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasTrustedWebFlag) defaults.push({ key: TRUSTED_DEVICE_WEB_KEY, enabled: false, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasTransactionAuthGlobalFlag) defaults.push({ key: TRANSACTION_AUTH_GLOBAL_KEY, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasTransactionAuthAndroidFlag) defaults.push({ key: TRANSACTION_AUTH_ANDROID_KEY, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasTransactionAuthIosFlag) defaults.push({ key: TRANSACTION_AUTH_IOS_KEY, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasCustomerServiceEnabledFlag) defaults.push({ key: CUSTOMER_SERVICE_ENABLED_KEY, enabled: true, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      if (!hasBusinessToolsPerToolFlag) defaults.push({ key: BUSINESS_TOOLS_PER_TOOL_KEY, enabled: false, disabledBehavior: 'BLOCK_REQUEST', queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK', isDefault: true });
      ACCOUNT_VERIFICATION_REQUIREMENT_FLAGS.forEach((requirement) => {
        const exists = list.some((flag) => String(flag?.key) === requirement.key);
        if (!exists) {
          defaults.push({
            key: requirement.key,
            enabled: false,
            disabledBehavior: 'BLOCK_REQUEST',
            queuedProviderWorkMode: 'HOLD_ALL_PROVIDER_WORK',
            disabledMessageEn: requirement.disabledMessageEn || '',
            disabledMessageFr: requirement.disabledMessageFr || '',
            isDefault: true
          });
        }
      });
      setFlags([...defaults, ...list]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFlags();
  }, []);

  useEffect(() => {
    const loadCryptoProductNames = async () => {
      try {
        const res = await api.cryptoProducts.list(new URLSearchParams({ page: '0', size: '500' }));
        const list = Array.isArray(res) ? res : res?.content || [];
        const next = {};
        list.forEach((item) => {
          if (item?.id === null || item?.id === undefined) return;
          next[String(item.id)] = item?.displayName || item?.currency || String(item.id);
        });
        setCryptoProductNamesById(next);
      } catch {
        setCryptoProductNamesById({});
      }
    };
    loadCryptoProductNames();
  }, []);

  useEffect(() => {
    if (!info && !error) return;
    if (editDialog?.key === REGULATOR_MODE_KEY || overrideDialog?.key === REGULATOR_MODE_KEY) return;
    const t = setTimeout(() => {
      setInfo(null);
      setError(null);
    }, 3000);
    return () => clearTimeout(t);
  }, [info, error, editDialog?.key, overrideDialog?.key]);

  const handleToggle = async (key, fallbackFlag = null) => {
    if (key === REGULATOR_MODE_KEY && !canManageRegulatorMode) return;
    if (!key || savingKey === key) return;
    const current = flags.find((flag) => flag.key === key) || fallbackFlag;
    const nextEnabled = !current?.enabled;
    if (!nextEnabled) {
      setConfirm({ key, fallbackFlag: current || fallbackFlag });
      return;
    }
    setSavingKey(key);
    setError(null);
    setInfo(null);
    try {
      const detail = await loadFlagDetail(key, current);
      const payload = {
        enabled: nextEnabled,
        disabledBehavior: detail.disabledBehavior ?? 'BLOCK_REQUEST',
        queuedProviderWorkMode: normalizeQueuedProviderWorkMode(detail.queuedProviderWorkMode, key),
        clientPresentation: ENABLED_CLIENT_PRESENTATION,
        disabledMessageEn: detail.disabledMessageEn ?? '',
        disabledMessageFr: detail.disabledMessageFr ?? ''
      };
      const res = await api.featureFlags.update(key, payload);
      syncFlagInState(key, {
        enabled: Boolean(res?.enabled),
        disabledBehavior: res?.disabledBehavior ?? payload.disabledBehavior,
        queuedProviderWorkMode: res?.queuedProviderWorkMode ?? payload.queuedProviderWorkMode,
        clientPresentation: res?.clientPresentation ?? payload.clientPresentation,
        disabledMessageEn: res?.disabledMessageEn ?? payload.disabledMessageEn,
        disabledMessageFr: res?.disabledMessageFr ?? payload.disabledMessageFr
      });
      setInfo(`${formatResolvedDisplayLabel(key)} ${res?.enabled ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingKey('');
    }
  };

  const handleConfirmDisable = async () => {
    if (!confirm?.key) return;
    const key = confirm.key;
    if (key === REGULATOR_MODE_KEY && !canManageRegulatorMode) return;
    const current = flags.find((flag) => flag.key === key) || confirm.fallbackFlag;
    if (!current?.enabled) {
      setConfirm(null);
      return;
    }
    setSavingKey(key);
    setError(null);
    setInfo(null);
    try {
      const detail = await loadFlagDetail(key, current);
      const payload = {
        enabled: false,
        disabledBehavior: detail.disabledBehavior ?? 'BLOCK_REQUEST',
        queuedProviderWorkMode: normalizeQueuedProviderWorkMode(detail.queuedProviderWorkMode, key),
        clientPresentation: normalizeClientPresentation(detail.clientPresentation, DISABLED_CLIENT_PRESENTATION_FALLBACK),
        disabledMessageEn: detail.disabledMessageEn ?? '',
        disabledMessageFr: detail.disabledMessageFr ?? ''
      };
      const res = await api.featureFlags.update(key, payload);
      syncFlagInState(key, {
        enabled: Boolean(res?.enabled),
        disabledBehavior: res?.disabledBehavior ?? payload.disabledBehavior,
        queuedProviderWorkMode: res?.queuedProviderWorkMode ?? payload.queuedProviderWorkMode,
        clientPresentation: res?.clientPresentation ?? payload.clientPresentation,
        disabledMessageEn: res?.disabledMessageEn ?? payload.disabledMessageEn,
        disabledMessageFr: res?.disabledMessageFr ?? payload.disabledMessageFr
      });
      setInfo(`${formatResolvedDisplayLabel(key)} disabled.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingKey('');
      setConfirm(null);
    }
  };

  const handleDeleteFlag = async () => {
    if (!deleteConfirm?.key) return;
    const key = deleteConfirm.key;
    if (key === REGULATOR_MODE_KEY && !canManageRegulatorMode) return;
    setSavingKey(key);
    setError(null);
    setInfo(null);
    try {
      await api.featureFlags.remove(key);
      await loadFlags();
      setInfo(`${formatResolvedDisplayLabel(key)} reset to default.`);
    } catch (err) {
      setError(err.message || 'Failed to delete feature flag');
    } finally {
      setSavingKey('');
      setDeleteConfirm(null);
    }
  };

  const handleCreateFlag = async () => {
    const key = draftKey.trim();
    if (isCrossBorderPolicyKey(key)) {
      setError('Use Allow international transactions above to manage the general policy, actions and overrides.');
      return;
    }
    if (key === REGULATOR_MODE_KEY && !canManageRegulatorMode) {
      setError('Permission denied. Only administrators can change Review mode.');
      return;
    }
    if (key === BUSINESS_API_LIVE_PAYMENTS_KEY) {
      setError('Use the Default for live API payments control above to manage this flag.');
      return;
    }
    if (!key) {
      setError('Enter a feature flag key.');
      return;
    }
    if (savingKey) return;
    setSavingKey(key);
    setError(null);
    setInfo(null);
    try {
      const payload = {
        enabled: draftEnabled,
        disabledBehavior: draftDisabledBehavior,
        queuedProviderWorkMode: normalizeQueuedProviderWorkMode(draftQueuedProviderWorkMode, key),
        clientPresentation: draftEnabled ? ENABLED_CLIENT_PRESENTATION : normalizeClientPresentation(draftClientPresentation, DISABLED_CLIENT_PRESENTATION_FALLBACK),
        disabledMessageEn: draftDisabledMessageEn,
        disabledMessageFr: draftDisabledMessageFr
      };
      const res = await api.featureFlags.update(key, payload);
      syncFlagInState(key, {
        enabled: Boolean(res?.enabled),
        disabledBehavior: res?.disabledBehavior ?? payload.disabledBehavior,
        queuedProviderWorkMode: res?.queuedProviderWorkMode ?? payload.queuedProviderWorkMode,
        clientPresentation: res?.clientPresentation ?? payload.clientPresentation,
        disabledMessageEn: res?.disabledMessageEn ?? payload.disabledMessageEn,
        disabledMessageFr: res?.disabledMessageFr ?? payload.disabledMessageFr
      });
      setInfo(`${formatResolvedDisplayLabel(key)} ${res?.enabled ? 'enabled' : 'disabled'}.`);
      setDraftKey('');
      setDraftEnabled(true);
      setDraftDisabledBehavior('BLOCK_REQUEST');
      setDraftQueuedProviderWorkMode('HOLD_ALL_PROVIDER_WORK');
      setDraftClientPresentation(DISABLED_CLIENT_PRESENTATION_FALLBACK);
      setDraftDisabledMessageEn('');
      setDraftDisabledMessageFr('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingKey('');
    }
  };

  const handleSaveCryptoSpreadAction = async () => {
    const action = normalizeActionToken(spreadActionDraft);
    if (!action) {
      setError('Enter an action, for example fund_card.');
      return;
    }
    const key = `${CRYPTO_SPREAD_ACTION_PREFIX}${action}`;
    if (savingKey) return;
    setSavingKey(key);
    setError(null);
    setInfo(null);
    try {
      const res = await api.featureFlags.update(key, { enabled: spreadActionEnabled });
      setFlags((prev) => {
        const exists = prev.some((flag) => flag.key === key);
        if (exists) {
          return prev.map((flag) => (flag.key === key ? { ...flag, enabled: Boolean(res?.enabled) } : flag));
        }
        return [{ key, enabled: Boolean(res?.enabled) }, ...prev];
      });
      setInfo(`${formatCryptoSpreadActionLabel(key)} spread ${res?.enabled ? 'enabled' : 'disabled'}.`);
      setSpreadActionDraft('');
      setSpreadActionEnabled(true);
    } catch (err) {
      setError(err?.message || 'Failed to save crypto spread action flag.');
    } finally {
      setSavingKey('');
    }
  };

  const handleSaveIbanOverride = async () => {
    const accountId = ibanOverrideAccountId.trim();
    const currencyCode = ibanOverrideCurrencyCode;
    const key = ibanOverrideKey;
    if (!accountId || !currencyCode || !key || ibanOverrideSaving) return;
    setIbanOverrideSaving(true);
    setError(null);
    setInfo(null);
    try {
      await api.featureFlags.upsertOverride(key, accountId, { enabled: ibanOverrideEnabled });
      setIbanOverrideAccountId('');
      setInfo(`${selectedIbanOverrideType.label} override saved for account ${accountId} in ${currencyCode}: ${ibanOverrideEnabled ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setError(err?.message || 'Failed to save IBAN override.');
    } finally {
      setIbanOverrideSaving(false);
    }
  };

  const handleDeleteIbanOverride = async () => {
    const accountId = ibanOverrideAccountId.trim();
    const currencyCode = ibanOverrideCurrencyCode;
    const key = ibanOverrideKey;
    if (!accountId || !currencyCode || !key || ibanOverrideSaving) return;
    setIbanOverrideSaving(true);
    setError(null);
    setInfo(null);
    try {
      await api.featureFlags.removeOverride(key, accountId);
      setIbanOverrideAccountId('');
      setInfo(`${selectedIbanOverrideType.label} override removed for account ${accountId} in ${currencyCode}. Currency/default behavior applies again.`);
    } catch (err) {
      setError(err?.message || 'Failed to remove IBAN override.');
    } finally {
      setIbanOverrideSaving(false);
    }
  };

  const openEditDialog = async (flag) => {
    if (!flag?.key) return;
    if (flag.key === REGULATOR_MODE_KEY && !canManageRegulatorMode) return;
    setEditDialog({ key: flag.key });
    setEditLoading(true);
    setError(null);
    setInfo(null);
    try {
      const detail = await loadFlagDetail(flag.key, flag);
      setEditDialog({ key: flag.key, originalEnabled: Boolean(detail.enabled) });
      setEditDraftEnabled(Boolean(detail.enabled));
      setEditDraftDisabledBehavior(detail.disabledBehavior ?? 'BLOCK_REQUEST');
      setEditDraftQueuedProviderWorkMode(normalizeQueuedProviderWorkMode(detail.queuedProviderWorkMode, flag.key));
      setEditDraftClientPresentation(
        Boolean(detail.enabled)
          ? DISABLED_CLIENT_PRESENTATION_FALLBACK
          : normalizeClientPresentation(detail.clientPresentation, DISABLED_CLIENT_PRESENTATION_FALLBACK)
      );
      setEditDraftDisabledMessageEn(detail.disabledMessageEn ?? '');
      setEditDraftDisabledMessageFr(detail.disabledMessageFr ?? '');
    } catch (err) {
      setEditDialog(null);
      await showFlagError(err, 'Failed to load feature flag details.', flag.key);
    } finally {
      setEditLoading(false);
    }
  };

  const handleSaveEditDialog = async () => {
    const key = editDialog?.key;
    if (key === REGULATOR_MODE_KEY && !canManageRegulatorMode) return;
    if (!key || savingKey === key) return;
    if (key === BUSINESS_TOOLS_ENFORCEMENT_KEY && editDraftEnabled && !editDialog?.originalEnabled) {
      const confirmed = window.confirm(
        'Enable Business Tools enforcement? Confirm pricing is configured, migration and failures are reviewed, customer clients are released, and pilot overrides were validated. This does not grant access or enable purchases.'
      );
      if (!confirmed) return;
    }
    if (key === BUSINESS_TOOLS_PER_TOOL_KEY && editDraftEnabled && !editDialog?.originalEnabled) {
      const confirmed = window.confirm('Enable per-tool Business Tools pricing? Confirm compatible customer clients are deployed and pilot account overrides were reviewed. This does not change access enforcement or disable the bundle offer.');
      if (!confirmed) return;
    }
    const payload = {
      enabled: Boolean(editDraftEnabled),
      disabledBehavior: editDraftDisabledBehavior,
      queuedProviderWorkMode: normalizeQueuedProviderWorkMode(editDraftQueuedProviderWorkMode, key),
      clientPresentation: editDraftEnabled ? ENABLED_CLIENT_PRESENTATION : normalizeClientPresentation(editDraftClientPresentation, DISABLED_CLIENT_PRESENTATION_FALLBACK),
      disabledMessageEn: editDraftDisabledMessageEn,
      disabledMessageFr: editDraftDisabledMessageFr
    };
    setSavingKey(key);
    setError(null);
    setInfo(null);
    try {
      const res = await api.featureFlags.update(key, payload);
      syncFlagInState(key, {
        enabled: Boolean(res?.enabled),
        disabledBehavior: res?.disabledBehavior ?? payload.disabledBehavior,
        queuedProviderWorkMode: res?.queuedProviderWorkMode ?? payload.queuedProviderWorkMode,
        clientPresentation: res?.clientPresentation ?? payload.clientPresentation,
        disabledMessageEn: res?.disabledMessageEn ?? payload.disabledMessageEn,
        disabledMessageFr: res?.disabledMessageFr ?? payload.disabledMessageFr
      });
      setInfo(`${formatResolvedDisplayLabel(key)} saved.`);
      setEditDialog(null);
    } catch (err) {
      await showFlagError(err, 'Failed to save feature flag.', key);
    } finally {
      setSavingKey('');
    }
  };

  const openOverridesDialog = async (key) => {
    if (!key) return;
    setOverrideDialog({ key });
    setOverrideAccountId('');
    setOverrideEnabled(true);
    setOverrideClientPresentation(DISABLED_CLIENT_PRESENTATION_FALLBACK);
    setOverrideEmail('');
    setOverrideEmailEnabled(true);
    setOverrideEmailClientPresentation(DISABLED_CLIENT_PRESENTATION_FALLBACK);
    setOverrideWebPolicy('INHERIT');
    setOverrideEmailWebPolicy('INHERIT');
    setOverrideCountryCode('');
    setOverrideCountryEnabled(true);
    setOverrideCountryClientPresentation(DISABLED_CLIENT_PRESENTATION_FALLBACK);
    setOverrides([]);
    setOverridesLoading(true);
    setError(null);
    setInfo(null);
    try {
      const list = await loadOverrideEntries(key);
      setOverrides(list);
    } catch (err) {
      await showFlagError(err, 'Failed to load overrides', key);
    } finally {
      setOverridesLoading(false);
    }
  };

  const handleSaveOverride = async (forcedEnabled) => {
    const key = overrideDialog?.key;
    const accountId = overrideAccountId.trim();
    if (!key || !accountId || overridesSaving || !canEditOverrides) return;
    const enabled = typeof forcedEnabled === 'boolean' ? forcedEnabled : overrideEnabled;
    if (key === BUSINESS_TOOLS_ENFORCEMENT_KEY && enabled) {
      const confirmed = window.confirm(
        `Enable Business Tools enforcement for pilot account ${accountId}? This override does not grant paid access or enable plan purchases.`
      );
      if (!confirmed) return;
    }
    if (key === BUSINESS_TOOLS_PER_TOOL_KEY && enabled) {
      const confirmed = window.confirm(`Enable per-tool pricing for pilot account ${accountId}? Existing bundle access remains valid and enforcement is unchanged.`);
      if (!confirmed) return;
    }
    setOverridesSaving(true);
    setError(null);
    setInfo(null);
    try {
      await api.featureFlags.upsertOverride(key, accountId, {
        enabled,
        clientPresentation: enabled ? ENABLED_CLIENT_PRESENTATION : normalizeClientPresentation(overrideClientPresentation, DISABLED_CLIENT_PRESENTATION_FALLBACK)
      });
      const list = await loadOverrideEntries(key);
      setOverrides(list);
      setOverrideAccountId('');
      setOverrideEnabled(true);
      setOverrideClientPresentation(DISABLED_CLIENT_PRESENTATION_FALLBACK);
      if (key === CRYPTO_COLLECTION_GATE_KEY) {
        setInfo(`Override set for account ${accountId}: ${enabled ? 'gate enforced (verified only)' : 'crypto collection allowed'}.`);
      } else {
        setInfo(`Override set for account ${accountId}: ${enabled ? 'forced ON' : 'forced OFF'}.`);
      }
    } catch (err) {
      await showFlagError(err, 'Failed to save override', key);
    } finally {
      setOverridesSaving(false);
    }
  };

  const handleSaveCountryOverride = async (forcedEnabled) => {
    const key = overrideDialog?.key;
    const countryCode = overrideCountryCode.trim().toUpperCase();
    if (!key || !countryCode || overridesSaving) return;
    const enabled = typeof forcedEnabled === 'boolean' ? forcedEnabled : overrideCountryEnabled;
    setOverridesSaving(true);
    setError(null);
    setInfo(null);
    try {
      await api.featureFlags.upsertCountryOverride(key, countryCode, {
        enabled,
        clientPresentation: enabled ? ENABLED_CLIENT_PRESENTATION : normalizeClientPresentation(overrideCountryClientPresentation, DISABLED_CLIENT_PRESENTATION_FALLBACK)
      });
      const list = await loadOverrideEntries(key);
      setOverrides(list);
      setOverrideCountryCode('');
      setOverrideCountryEnabled(true);
      setOverrideCountryClientPresentation(DISABLED_CLIENT_PRESENTATION_FALLBACK);
      setInfo(`Country override set for ${countryCode}: ${enabled ? 'forced ON' : 'forced OFF'}.`);
    } catch (err) {
      setError(err?.message || 'Failed to save country override');
    } finally {
      setOverridesSaving(false);
    }
  };

  const handleSaveOverrideByEmail = async (forcedEnabled) => {
    const key = overrideDialog?.key;
    const email = overrideEmail.trim();
    if (!key || !email || overridesSaving || !canEditOverrides) return;
    const enabled = typeof forcedEnabled === 'boolean' ? forcedEnabled : overrideEmailEnabled;
    setOverridesSaving(true);
    setError(null);
    setInfo(null);
    try {
      await api.featureFlags.upsertOverrideByEmail(key, email, {
        enabled,
        clientPresentation: enabled ? ENABLED_CLIENT_PRESENTATION : normalizeClientPresentation(overrideEmailClientPresentation, DISABLED_CLIENT_PRESENTATION_FALLBACK)
      });
      const list = await loadOverrideEntries(key);
      setOverrides(list);
      setOverrideEmail('');
      setOverrideEmailEnabled(true);
      setOverrideEmailClientPresentation(DISABLED_CLIENT_PRESENTATION_FALLBACK);
      if (key === CRYPTO_COLLECTION_GATE_KEY) {
        setInfo(`Override set for ${email}: ${enabled ? 'gate enforced (verified only)' : 'crypto collection allowed'}.`);
      } else {
        setInfo(`Override set for ${email}: ${enabled ? 'forced ON' : 'forced OFF'}.`);
      }
    } catch (err) {
      await showFlagError(err, getOverrideErrorMessage(err, 'Failed to save override'), key);
    } finally {
      setOverridesSaving(false);
    }
  };

  const handleSaveWebPortalPolicy = async (targetType) => {
    const key = overrideDialog?.key;
    if (key !== TRUSTED_DEVICE_WEB_KEY || overridesSaving) return;
    const byEmail = targetType === 'email';
    const target = (byEmail ? overrideEmail : overrideAccountId).trim();
    const policy = byEmail ? overrideEmailWebPolicy : overrideWebPolicy;
    if (!target) return;
    setOverridesSaving(true);
    setError(null);
    setInfo(null);
    try {
      if (policy === 'INHERIT') {
        if (byEmail) await api.featureFlags.removeOverrideByEmail(key, target);
        else await api.featureFlags.removeOverride(key, target);
      } else {
        const payload = { enabled: policy === 'REQUIRE' };
        if (byEmail) await api.featureFlags.upsertOverrideByEmail(key, target, payload);
        else await api.featureFlags.upsertOverride(key, target, payload);
      }
      setOverrides(await loadOverrideEntries(key));
      if (byEmail) {
        setOverrideEmail('');
        setOverrideEmailWebPolicy('INHERIT');
      } else {
        setOverrideAccountId('');
        setOverrideWebPolicy('INHERIT');
      }
      const resultLabel = policy === 'INHERIT' ? 'inherits the global policy' : policy === 'REQUIRE' ? 'requires device approval' : 'bypasses device approval';
      setInfo(`${byEmail ? target : `Account ${target}`} now ${resultLabel}.`);
    } catch (err) {
      setError(getOverrideErrorMessage(err, 'Failed to update web portal device policy'));
    } finally {
      setOverridesSaving(false);
    }
  };

  const handleDeleteOverrideByEmail = async () => {
    const key = overrideDialog?.key;
    const email = overrideEmail.trim();
    if (!key || !email || overridesSaving || !canEditOverrides) return;
    setOverridesSaving(true);
    setError(null);
    setInfo(null);
    try {
      await api.featureFlags.removeOverrideByEmail(key, email);
      const list = await loadOverrideEntries(key);
      setOverrides(list);
      setOverrideEmail('');
      setInfo(`Override removed for ${email}.${key === REGULATOR_MODE_KEY ? ' This account follows the global setting again.' : ''}`);
    } catch (err) {
      await showFlagError(err, getOverrideErrorMessage(err, 'Failed to remove override'), key);
    } finally {
      setOverridesSaving(false);
    }
  };

  const handleDeleteOverride = async (entry) => {
    const key = overrideDialog?.key;
    const accountId = entry?.accountId || '';
    const email = entry?.email || '';
    const countryCode = entry?.countryCode || '';
    if (!key || (!accountId && !email && !countryCode) || overridesSaving || !canEditOverrides) return;
    setOverridesSaving(true);
    setError(null);
    setInfo(null);
    try {
      if (countryCode) {
        await api.featureFlags.removeCountryOverride(key, countryCode);
        setInfo(`Override removed for country ${countryCode}.`);
      } else if (accountId) {
        await api.featureFlags.removeOverride(key, accountId);
        setInfo(`Override removed for account ${accountId}.${key === REGULATOR_MODE_KEY ? ' This account follows the global setting again.' : ''}`);
      } else {
        await api.featureFlags.removeOverrideByEmail(key, email);
        setInfo(`Override removed for ${email}.`);
      }
      setOverrides((prev) => prev.filter((row) => row.id !== entry.id));
    } catch (err) {
      await showFlagError(err, 'Failed to remove override', key);
    } finally {
      setOverridesSaving(false);
    }
  };

  const renderCustomerMessagePreview = (flag) => {
    const english = String(flag.disabledMessageEn || '').trim(), french = String(flag.disabledMessageFr || '').trim();
    const fallback = say('Default unavailable message', 'Message d’indisponibilité par défaut');
    return <div data-testid={`customer-message-${flag.key}`} style={{ display: 'grid', gap: '.3rem', fontSize: '13px', color: 'var(--muted)' }}>
      <strong>{say('Customer message', 'Message client')}</strong>
      <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>EN: {english || french || fallback}</div>
      <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>FR: {french || english || fallback}</div>
      <small>{say('Used when this flag blocks access. A missing translation uses the other language.', 'Utilisé lorsque ce réglage bloque l’accès. Une traduction absente utilise l’autre langue.')}</small>
    </div>;
  };

  const renderFlag = (flag) => {
    const label = formatResolvedLabel(flag.key);
    const warning = WARNINGS[flag.key];
    const editable = flag.key !== REGULATOR_MODE_KEY || canManageRegulatorMode;
    return <div key={flag.key} className={styles.flagRow} data-testid={flag.key === REGULATOR_MODE_KEY ? 'regulator-mode-flag' : undefined}>
      <div className={styles.flagMain}>
        <div className={styles.flagIdentity}><strong>{label}</strong><code>{flag.key}</code></div>
        <div className={styles.flagActions}>
          {editable && <button type="button" className="btn-neutral btn-sm" aria-label={hasCustomerMessage(flag.key) ? `${say('Edit customer message for', 'Modifier le message client pour')} ${label}` : undefined} onClick={() => openEditDialog(flag)} disabled={savingKey === flag.key}>{hasCustomerMessage(flag.key) ? say('Customer message', 'Message client') : say('Edit', 'Modifier')}</button>}
          <button type="button" className="btn-neutral btn-sm" onClick={() => openOverridesDialog(flag.key)} disabled={savingKey === flag.key}>{t('featureFlags.overrides')}</button>
          {editable && <RegulatorField field={flag}><label className={styles.flagSwitch}><input type="checkbox" role="switch" aria-label={flag.key === REGULATOR_MODE_KEY ? 'Review mode global setting' : `${say('Enable', 'Activer')} ${label}`} checked={Boolean(flag.enabled)} onChange={() => handleToggle(flag.key)} disabled={loading || savingKey === flag.key} />{flag.enabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}</label></RegulatorField>}
        </div>
      </div>
      {flag.key === REGULATOR_MODE_KEY ? <div style={{ display: 'grid', gap: '.35rem', fontSize: '13px', color: 'var(--muted)' }}>
        <strong data-testid="regulator-mode-global-status">Global setting: {flag.enabled ? 'Enabled' : 'Disabled'}{flag.isDefault ? ' (default)' : ''}</strong><div>{warning}</div><div>{REGULATOR_MODE_HELP}</div>
        <div>Allow up to 30 seconds for other processes to refresh their caches, then refresh account data in the client.</div>
        {!canManageRegulatorMode && <div>Read only. An administrator can change Review mode.</div>}
      </div> : <details className={styles.flagDetails}><summary>{say('Behavior and reset', 'Comportement et réinitialisation')}</summary><div><FeatureFlagMeta flag={flag} /><button type="button" className="btn-neutral btn-sm" onClick={() => setDeleteConfirm({ key: flag.key })} disabled={savingKey === flag.key}>{t('featureFlags.delete')}</button></div></details>}
      {hasCustomerMessage(flag.key) && !flag.enabled && renderCustomerMessagePreview(flag)}
      {flag.key !== REGULATOR_MODE_KEY && !flag.enabled && warning && <div style={{ color: 'var(--text)', borderLeft: '3px solid var(--warning)', paddingLeft: '.6rem', fontSize: '13px' }}>{warning}</div>}
      {flag.key === CUSTOMER_SERVICE_ENABLED_KEY && <div style={{ color: 'var(--muted)', fontSize: '12px', display: 'grid', gap: '.25rem' }}>
        <div>Default is enabled when the flag is missing or null.</div><div>Account overrides can hide the customer service FAB for specific users.</div><div>The audience policy is an additional condition, including for accounts with an enabled override.</div><Link href="/dashboard/customer-service-visibility-policy">Manage customer service audience</Link>
        <SupportBrandingControl />
      </div>}
    </div>;
  };

  const renderCryptoSpreadSection = () => {
    if (!cryptoSpreadGlobalFlag) return null;
    return (
      <NonRegulatorContent><div className="card" style={{ maxWidth: '720px', display: 'grid', gap: '0.75rem', borderColor: '#0ea5e9' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontWeight: 800 }}>Crypto spread</div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{CRYPTO_SPREAD_GLOBAL_KEY}</div>
          </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => openEditDialog(cryptoSpreadGlobalFlag)}
                disabled={savingKey === CRYPTO_SPREAD_GLOBAL_KEY}
                style={{
                  border: `1px solid var(--border)`,
                  background: 'var(--surface)',
                  padding: '0.45rem 0.7rem',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  color: 'var(--text)'
                }}
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => openOverridesDialog(CRYPTO_SPREAD_GLOBAL_KEY)}
              disabled={savingKey === CRYPTO_SPREAD_GLOBAL_KEY}
              style={{
                border: `1px solid var(--border)`,
                background: 'var(--surface)',
                padding: '0.45rem 0.7rem',
                borderRadius: '10px',
                cursor: 'pointer',
                color: 'var(--text)'
              }}
            >
              {t('featureFlags.overrides')}
            </button>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
              <input
                type="checkbox"
                checked={Boolean(cryptoSpreadGlobalFlag.enabled)}
                onChange={() => handleToggle(CRYPTO_SPREAD_GLOBAL_KEY)}
                disabled={loading || savingKey === CRYPTO_SPREAD_GLOBAL_KEY}
              />
              {cryptoSpreadGlobalFlag.enabled ? t('featureFlags.enabledGlobally') : t('featureFlags.disabledGlobally')}
            </label>
          </div>
        </div>
        <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
          {t('featureFlags.cryptoSpreadResolution')}
        </div>

        <div className="card" style={{ display: 'grid', gap: '0.65rem' }}>
          <div style={{ fontWeight: 700 }}>{t('featureFlags.createOrUpdateActionKey')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: '0.65rem', alignItems: 'end' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="spreadActionDraft">{t('featureFlags.actionLowercaseEnum')}</label>
              <input
                id="spreadActionDraft"
                placeholder="fund_card"
                value={spreadActionDraft}
                onChange={(e) => setSpreadActionDraft(e.target.value)}
              />
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
              <input type="checkbox" checked={spreadActionEnabled} onChange={(e) => setSpreadActionEnabled(e.target.checked)} />
              {spreadActionEnabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}
            </label>
            <button
              type="button"
              onClick={handleSaveCryptoSpreadAction}
              disabled={savingKey === `${CRYPTO_SPREAD_ACTION_PREFIX}${normalizeActionToken(spreadActionDraft)}`}
              style={{
                border: `1px solid var(--border)`,
                background: 'var(--surface)',
                padding: '0.65rem 0.85rem',
                borderRadius: '10px',
                cursor: 'pointer',
                color: 'var(--text)',
                fontWeight: 600
              }}
            >
              {t('featureFlags.saveAction')}
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gap: '0.7rem' }}>
          <div style={{ fontWeight: 700 }}>{t('featureFlags.actionSpreadFlags')}</div>
          {cryptoSpreadActionFlags.length === 0 && <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{t('featureFlags.noActionKeys')}</div>}
          {cryptoSpreadActionFlags.map((flag) => (
            <div key={flag.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.6rem 0.7rem' }}>
              <div>
                <div style={{ fontWeight: 700 }}>{formatCryptoSpreadActionLabel(flag.key)}</div>
                <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{flag.key}</div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => openEditDialog(flag)}
                  disabled={savingKey === flag.key}
                  style={{
                    border: `1px solid var(--border)`,
                    background: 'var(--surface)',
                    padding: '0.45rem 0.7rem',
                    borderRadius: '10px',
                    cursor: 'pointer',
                    color: 'var(--text)'
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => openOverridesDialog(flag.key)}
                  disabled={savingKey === flag.key}
                  style={{
                    border: `1px solid var(--border)`,
                    background: 'var(--surface)',
                    padding: '0.45rem 0.7rem',
                    borderRadius: '10px',
                    cursor: 'pointer',
                    color: 'var(--text)'
                  }}
                >
                  Overrides
                </button>
                <RegulatorField field={flag}><label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                  <input type="checkbox" checked={Boolean(flag.enabled)} onChange={() => handleToggle(flag.key)} disabled={loading || savingKey === flag.key} />
                  {flag.enabled ? 'Enabled' : 'Disabled'}
                </label></RegulatorField>
                <button
                  type="button"
                  onClick={() => setDeleteConfirm({ key: flag.key })}
                  disabled={savingKey === flag.key}
                  style={{
                    border: `1px solid var(--border)`,
                    background: 'var(--surface)',
                    padding: '0.45rem 0.7rem',
                    borderRadius: '10px',
                    cursor: 'pointer',
                    color: 'var(--text)'
                  }}
                >
                  {t('featureFlags.reset')}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div></NonRegulatorContent>
    );
  };

  return (
    <main className={styles.page}>
      <header className={styles.heading}><div><h1>{t('featureFlags.title')}</h1><p>{say('Find a setting, review its scope, and manage its availability.', 'Trouvez un réglage, vérifiez sa portée et gérez sa disponibilité.')}</p></div><div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}><Link className="btn-neutral" href="/dashboard/service-visibility-policies">{enableRegulatorMode === false ? say('Service audiences · withdrawals and repayments only', 'Public des services · retraits et remboursements uniquement') : say('Service audiences', 'Public des services')}</Link><button type="button" className="btn-neutral" disabled={loading || Boolean(savingKey)} onClick={loadFlags}>{say('Refresh settings', 'Actualiser les réglages')}</button></div></header>
      <div className={styles.toolbar}>
        <label className={styles.search}>{say('Find a setting', 'Rechercher un réglage')}<input type="search" aria-label={say('Search feature flags', 'Rechercher des fonctionnalités')} value={settingsQuery} onChange={event => setSettingsQuery(event.target.value)} placeholder={say('Search by name or flag key…', 'Rechercher par nom ou clé…')} /></label>
        {settingsQuery && <button className="btn-neutral btn-sm" type="button" onClick={() => setSettingsQuery('')}>{say('Clear search', 'Effacer la recherche')}</button>}
        <span className={styles.resultCount} role="status">{loading ? say('Loading settings…', 'Chargement des réglages…') : `${flags.filter(flag => !isHiddenFeatureFlag(flag.key) && matchesFeatureFlagView(flag, flagView, formatResolvedDisplayLabel(flag.key))).length} ${say('flags', 'fonctionnalités')}`}</span>
      </div>

      {error && (
        <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>
          {error}
        </div>
      )}
      {info && (
        <div className="card" style={{ color: '#15803d', fontWeight: 700 }}>
          {info}
        </div>
      )}

      <div className={styles.workspace}>
        <nav className={styles.navigation} aria-label={say('Settings categories', 'Catégories de réglages')}>
          {FEATURE_FLAG_AREAS.map(area => <button key={area.key} type="button" aria-pressed={settingsArea === area.key} onClick={() => setSettingsArea(area.key)}>{fr ? area.fr : area.en}<small>{flags.filter(flag => !isHiddenFeatureFlag(flag.key) && (area.key === 'all' || featureFlagArea(flag.key) === area.key)).length}</small></button>)}
        </nav>
        <div className={styles.content}>
      {settingsQuery.trim() && !flags.some(flag => !isHiddenFeatureFlag(flag.key) && matchesFeatureFlagView(flag, flagView, formatResolvedDisplayLabel(flag.key))) && <div className={styles.empty} role="status">{say('No saved flags match this search in the selected area. Clear the search or choose another area.', 'Aucune fonctionnalité enregistrée ne correspond dans cette catégorie. Effacez la recherche ou choisissez une autre catégorie.')}</div>}
      <CollapsibleSection view={flagView} category="general" searchTerms={[REGULATOR_MODE_KEY]} title="Review mode" subtitle="Global presentation setting and customer overrides">
        {loading ? <div role="status">Loading Review mode…</div> : regulatorModeFlag
          ? renderFlag(regulatorModeFlag)
          : <div role="alert">Review mode settings are unavailable. Refresh the feature flags to retry.</div>}
      </CollapsibleSection>

      <CollapsibleSection view={flagView} category="payments" title={say('Receipt documents', 'Documents de reçu')} searchTerms={[BILL_RECEIPT_DOCUMENT_FLAG_KEY]}><BillReceiptDocumentsPanel /></CollapsibleSection>
      <CollapsibleSection view={flagView} category="payments" title={say('International transactions', 'Transactions internationales')} searchTerms={['international permissions by action', 'allowed international destinations', 'destinations internationales autorisées', 'transactions.cross_border', 'pay_request', 'request_payment', 'convert_fiat', 'commerce_checkout_payment', ...flags.filter(flag => isCrossBorderPolicyKey(flag.key)).map(flag => flag.key)]}><InternationalTransactionsSettings /></CollapsibleSection>

      <div id="business-api-settings"><CollapsibleSection view={flagView} category="api" searchTerms={[BUSINESS_API_LIVE_PAYMENTS_KEY, "mobile money countries"]} title="API settings" subtitle="LIVE payment default and Mobile Money country availability">
        <BusinessApiLivePaymentsPanel />
        <BusinessApiMobileMoneyCountriesPanel />
      </CollapsibleSection></div>

      <div id="reseller-card-visibility"><CollapsibleSection view={flagView} category="commerce" searchTerms={["business_tools.reseller.visible"]} title="Reseller card visibility" subtitle="Business Tools card · global default and account overrides"><CardVisibilityPanel /></CollapsibleSection></div>

      <CollapsibleSection view={flagView} category="advanced" title={t('featureFlags.createUpdate')}>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1.2fr auto', gap: '0.65rem', alignItems: 'end' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="flagKey">{t('featureFlags.key')}</label>
            <input id="flagKey" placeholder="trusted_device_enforcement" value={draftKey} onChange={(e) => setDraftKey(e.target.value)} />
          </div>
          {isCrossBorderPolicyKey(draftKey) ? <a href="#cross-border-transactions">Manage international transactions above</a> : <>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
            <input type="checkbox" checked={draftEnabled} onChange={(e) => setDraftEnabled(e.target.checked)} />
            {draftEnabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="draftDisabledBehavior">Disabled behavior</label>
            <PresentationSelect id="draftDisabledBehavior" value={draftDisabledBehavior} onChange={(e) => setDraftDisabledBehavior(e.target.value)}>
              {DISABLED_BEHAVIOR_OPTIONS.map((option) => (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </PresentationSelect>
          </div>
          {!draftEnabled ? (
            <ClientPresentationSelect
              id="draftClientPresentation"
              value={draftClientPresentation}
              onChange={setDraftClientPresentation}
            />
          ) : null}
          {draftDisabledBehavior === 'ACCEPT_AND_QUEUE' && isCardOrderingFeatureFlag(draftKey.trim()) ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="draftQueuedProviderWorkMode">Queued provider work</label>
              <PresentationSelect id="draftQueuedProviderWorkMode" value={draftQueuedProviderWorkMode} onChange={(e) => setDraftQueuedProviderWorkMode(e.target.value)}>
                {QUEUED_PROVIDER_WORK_MODE_OPTIONS.map((option) => (
                  <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </PresentationSelect>
            </div>
          ) : null}
          <button
            type="button"
            onClick={handleCreateFlag}
            disabled={loading || savingKey === draftKey.trim()}
            style={{
              border: `1px solid var(--border)`,
              background: 'var(--surface)',
              padding: '0.65rem 0.85rem',
              borderRadius: '10px',
              cursor: 'pointer',
              color: 'var(--text)',
              fontWeight: 600
            }}
          >
            {t('featureFlags.save')}
          </button>
          </>}
        </div>
        {!isCrossBorderPolicyKey(draftKey) &&
        <div style={{ display: 'grid', gap: '0.65rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="draftDisabledMessageEn">Disabled message (English)</label>
            <textarea
              id="draftDisabledMessageEn"
              rows={3}
              value={draftDisabledMessageEn}
              onChange={(e) => setDraftDisabledMessageEn(e.target.value)}
              placeholder={getDisabledMessagePlaceholder(draftKey.trim())}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="draftDisabledMessageFr">Disabled message (French)</label>
            <textarea
              id="draftDisabledMessageFr"
              rows={3}
              value={draftDisabledMessageFr}
              onChange={(e) => setDraftDisabledMessageFr(e.target.value)}
              placeholder={getDisabledMessagePlaceholder(draftKey.trim())}
            />
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
            {getDisabledMessageHelp(draftKey.trim())}
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
            {isOutboxDispatchKey(draftKey.trim())
              ? 'Outbox dispatch flags pause worker/provider submission when disabled. They do not block the original transaction creation by themselves.'
              : 'Block request rejects disabled user requests. Accept and queue allows the request to continue so provider work can be queued for later dispatch.'}
          </div>
          {draftDisabledBehavior === 'ACCEPT_AND_QUEUE' && (
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              Queued provider work mode:{' '}
              {isCardOrderingFeatureFlag(draftKey.trim())
                ? formatQueuedProviderWorkMode(draftQueuedProviderWorkMode, draftKey.trim())
                : 'Hold all provider work'}
            </div>
          )}
        </div>}
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <NonRegulatorContent><button
            type="button"
            onClick={() => {
              setDraftKey(AVEC_LOAN_REQUEST_REASON_KEY);
              setDraftEnabled(true);
              setDraftDisabledBehavior('BLOCK_REQUEST');
              setDraftQueuedProviderWorkMode('HOLD_ALL_PROVIDER_WORK');
              setDraftClientPresentation(DISABLED_CLIENT_PRESENTATION_FALLBACK);
              setDraftDisabledMessageEn('');
              setDraftDisabledMessageFr('');
            }}
            style={{
              border: '1px solid rgba(22, 163, 74, 0.28)',
              background: 'rgba(22, 163, 74, 0.08)',
              color: '#166534',
              padding: '0.45rem 0.7rem',
              borderRadius: '10px',
              cursor: 'pointer',
              fontWeight: 700
            }}
          >
            Use AVEC loan reason flag
          </button></NonRegulatorContent>
          <button
            type="button"
            onClick={() => {
              setDraftKey(CUSTOMER_SERVICE_ENABLED_KEY);
              setDraftEnabled(true);
              setDraftDisabledBehavior('BLOCK_REQUEST');
              setDraftQueuedProviderWorkMode('HOLD_ALL_PROVIDER_WORK');
              setDraftClientPresentation(DISABLED_CLIENT_PRESENTATION_FALLBACK);
              setDraftDisabledMessageEn('');
              setDraftDisabledMessageFr('');
            }}
            style={{
              border: '1px solid rgba(14, 165, 233, 0.28)',
              background: 'rgba(14, 165, 233, 0.08)',
              color: '#0369a1',
              padding: '0.45rem 0.7rem',
              borderRadius: '10px',
              cursor: 'pointer',
              fontWeight: 700
            }}
          >
            Use customer service flag
          </button>
        </div>
        <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
          Supported keys: {SUPPORTED_KEYS.filter((key) => enableRegulatorMode === false || !isRegulatorRestrictedService(key)).join(', ')}
        </div>
      </CollapsibleSection>

      <CollapsibleSection view={flagView}
        category="commerce" searchTerms={COMMERCE_SURFACE_FLAGS.map(item => item.key)} title="Commerce"
        subtitle="Commerce flags default to enabled when no database row exists. If Commerce is off, Storefront, Marketplace, and POS are effectively off."
        borderColor="#0f766e"
      >
        <div style={{ display: 'grid', gap: '0.7rem' }}>
          {commerceRows.map(({ key, label, description, flag, effectiveEnabled, parentDisabled }) => (
            <div key={key} style={{ display: 'grid', gap: '0.5rem', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 800 }}>{label}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{description}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{key}</div>
                  <FeatureFlagMeta flag={flag} />
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      border: `1px solid ${effectiveEnabled ? 'rgba(22, 163, 74, 0.28)' : 'rgba(220, 38, 38, 0.28)'}`,
                      background: effectiveEnabled ? 'rgba(22, 163, 74, 0.08)' : 'rgba(220, 38, 38, 0.08)',
                      color: effectiveEnabled ? '#166534' : '#991b1b',
                      padding: '0.35rem 0.55rem',
                      borderRadius: '999px',
                      fontSize: '12px',
                      fontWeight: 800
                    }}
                  >
                    {effectiveEnabled ? 'Effective ON' : 'Effective OFF'}
                  </span>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => openEditDialog(flag)} disabled={savingKey === key}>
                    Messages
                  </button>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => openOverridesDialog(key)} disabled={savingKey === key}>
                    Overrides
                  </button>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                    <input type="checkbox" checked={Boolean(flag.enabled)} onChange={() => handleToggle(key, flag)} disabled={loading || savingKey === key} />
                    {flag.enabled ? 'Enabled globally' : 'Disabled globally'}
                  </label>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => setDeleteConfirm({ key })} disabled={savingKey === key}>
                    Reset
                  </button>
                </div>
              </div>
              {parentDisabled ? (
                <div style={{ color: '#b45309', fontWeight: 700, fontSize: '13px' }}>
                  commerce.enabled is disabled, so this surface is treated as off even though its own flag is {flag.enabled ? 'enabled' : 'disabled'}.
                </div>
              ) : null}
              {!flag.enabled ? (
                <div style={{ display: 'grid', gap: '0.25rem', color: 'var(--muted)', fontSize: '13px' }}>
                  <div>EN: {flag.disabledMessageEn || 'Default unavailable message'}</div>
                  <div>FR: {flag.disabledMessageFr || 'Default unavailable message'}</div>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </CollapsibleSection>

      <CollapsibleSection view={flagView}
        category="commerce" searchTerms={MARKETPLACE_PRODUCT_TYPE_FLAGS.map(item => item.key)} title="Marketplace product types"
        subtitle="Gates marketplace visibility and checkout by product type. Storefront, public store pages, and POS are not affected."
        borderColor="#0f766e"
      >
        <div style={{ display: 'grid', gap: '0.7rem' }}>
          {marketplaceProductTypeRows.map(({ key, label, description, flag }) => (
            <div key={key} style={{ display: 'grid', gap: '0.5rem', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 800 }}>{label}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{description}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{key}</div>
                  <FeatureFlagMeta flag={flag} />
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      border: `1px solid ${flag.enabled ? 'rgba(22, 163, 74, 0.28)' : 'rgba(220, 38, 38, 0.28)'}`,
                      background: flag.enabled ? 'rgba(22, 163, 74, 0.08)' : 'rgba(220, 38, 38, 0.08)',
                      color: flag.enabled ? '#166534' : '#991b1b',
                      padding: '0.35rem 0.55rem',
                      borderRadius: '999px',
                      fontSize: '12px',
                      fontWeight: 800
                    }}
                  >
                    {flag.enabled ? 'Allowed in marketplace' : 'Blocked in marketplace'}
                  </span>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => openEditDialog(flag)} disabled={savingKey === key}>
                    Messages
                  </button>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                    <input type="checkbox" checked={Boolean(flag.enabled)} onChange={() => handleToggle(key, flag)} disabled={loading || savingKey === key} />
                    {flag.enabled ? 'Enabled globally' : 'Disabled globally'}
                  </label>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => setDeleteConfirm({ key })} disabled={savingKey === key}>
                    Reset
                  </button>
                </div>
              </div>
              {!flag.enabled ? (
                <div style={{ display: 'grid', gap: '0.25rem', color: 'var(--muted)', fontSize: '13px' }}>
                  <div>Marketplace lists/search/store marketplace pages hide this product type.</div>
                  <div>Marketplace checkout rejects this product type while disabled.</div>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </CollapsibleSection>

      <CollapsibleSection view={flagView}
        category={['general', 'savings', 'crypto']} searchTerms={CUSTOMER_APP_SERVICE_FLAGS.map(item => item.key)} title="Customer App Services"
        subtitle="Services are available by default unless disabled globally, by country, or by account."
        borderColor="#16a34a"
      >
        <div style={{ display: 'grid', gap: '0.7rem' }}>
          {customerAppServiceRows.filter(({ label, flag }) => matchesFeatureFlagView(flag, flagView, label)).map(({ key, label, flag }) => (
            <div key={key} style={{ display: 'grid', gap: '0.5rem', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 800 }}>{label}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{key}</div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button type="button" className="btn-neutral btn-sm" aria-label={hasCustomerMessage(key) ? `${say('Edit customer message for', 'Modifier le message client pour')} ${label}` : undefined} onClick={() => openEditDialog(flag)} disabled={savingKey === key}>
                    {hasCustomerMessage(key) ? say('Customer message', 'Message client') : 'Messages'}
                  </button>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => openOverridesDialog(key)} disabled={savingKey === key}>
                    Overrides
                  </button>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                    <input type="checkbox" checked={Boolean(flag.enabled)} onChange={() => handleToggle(key)} disabled={loading || savingKey === key} />
                    {flag.enabled ? 'Enabled globally' : 'Disabled globally'}
                  </label>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => setDeleteConfirm({ key })} disabled={savingKey === key}>
                    Reset
                  </button>
                </div>
              </div>
              {!flag.enabled ? renderCustomerMessagePreview(flag) : null}
            </div>
          ))}
        </div>
      </CollapsibleSection>

      <CollapsibleSection view={flagView}
        category="security" searchTerms={ACCOUNT_VERIFICATION_REQUIREMENT_FLAGS.map(item => item.key)} title="Account verification requirements"
        subtitle="Force verification checks globally, by country, or for one account."
        borderColor="#7c3aed"
      >
        <div style={{ display: 'grid', gap: '0.7rem' }}>
          {accountVerificationRequirementRows.map(({ key, label, description, flag }) => (
            <div key={key} style={{ display: 'grid', gap: '0.5rem', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 800 }}>{label}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{description}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{key}</div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => openEditDialog(flag)} disabled={savingKey === key}>
                    Messages
                  </button>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => openOverridesDialog(key)} disabled={savingKey === key}>
                    Overrides
                  </button>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                    <input type="checkbox" checked={Boolean(flag.enabled)} onChange={() => handleToggle(key)} disabled={loading || savingKey === key} />
                    {flag.enabled ? 'Required globally' : 'Not required globally'}
                  </label>
                  <button type="button" className="btn-neutral btn-sm" onClick={() => setDeleteConfirm({ key })} disabled={savingKey === key}>
                    Reset
                  </button>
                </div>
              </div>
              {flag.enabled ? (
                <div style={{ display: 'grid', gap: '0.25rem', color: 'var(--muted)', fontSize: '13px' }}>
                  <div>EN: {flag.disabledMessageEn || 'Default required message'}</div>
                  <div>FR: {flag.disabledMessageFr || 'Default required message'}</div>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </CollapsibleSection>

      <CollapsibleSection view={flagView}
        category="payments" title="IBAN account overrides"
        subtitle="Account-level overrides win over the currency product defaults. Delete an override to return to the global currency behavior."
        borderColor="#0ea5e9"
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.65rem', alignItems: 'end' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="ibanOverrideAccountId">Account ID</label>
            <input
              id="ibanOverrideAccountId"
              placeholder="12345"
              value={ibanOverrideAccountId}
              onChange={(e) => setIbanOverrideAccountId(e.target.value)}
              disabled={ibanOverrideSaving}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="ibanOverrideCurrency">Currency</label>
            <input
              id="ibanOverrideCurrency"
              list="ibanOverrideCurrencyOptions"
              placeholder="USD"
              value={ibanOverrideCurrency}
              onChange={(e) => setIbanOverrideCurrency(e.target.value.toUpperCase())}
              disabled={ibanOverrideSaving}
              maxLength={8}
            />
            <datalist id="ibanOverrideCurrencyOptions">
              {IBAN_CURRENCY_OPTIONS.map((currency) => (
                <option key={currency} value={currency} />
              ))}
            </datalist>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
            <input type="checkbox" checked={ibanOverrideEnabled} onChange={(e) => setIbanOverrideEnabled(e.target.checked)} disabled={ibanOverrideSaving} />
            {ibanOverrideEnabled ? 'Enabled' : 'Disabled'}
          </label>
        </div>
        <div style={{ display: 'grid', gap: '0.5rem' }}>
          {IBAN_OVERRIDE_TYPES.map((option) => (
            <label key={option.prefix} style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '0.5rem', alignItems: 'start' }}>
              <input
                type="radio"
                name="ibanOverridePrefix"
                checked={ibanOverridePrefix === option.prefix}
                onChange={() => setIbanOverridePrefix(option.prefix)}
                disabled={ibanOverrideSaving}
                style={{ marginTop: '0.2rem' }}
              />
              <span style={{ display: 'grid', gap: '0.15rem' }}>
                <span style={{ fontWeight: 700 }}>{option.label}</span>
                <span style={{ color: 'var(--muted)', fontSize: '12px' }}>{option.help}</span>
              </span>
            </label>
          ))}
        </div>
        <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
          Key preview: <code>{ibanOverrideKey || `${ibanOverridePrefix}.{CURRENCY}`}</code>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleSaveIbanOverride}
            disabled={!ibanOverrideAccountId.trim() || !ibanOverrideCurrencyCode || ibanOverrideSaving}
            style={{
              border: `1px solid var(--border)`,
              background: 'var(--surface)',
              padding: '0.65rem 0.85rem',
              borderRadius: '10px',
              cursor: 'pointer',
              color: 'var(--text)',
              fontWeight: 600
            }}
          >
            Save IBAN override
          </button>
          <button
            type="button"
            onClick={handleDeleteIbanOverride}
            disabled={!ibanOverrideAccountId.trim() || !ibanOverrideCurrencyCode || ibanOverrideSaving}
            style={{
              border: '1px solid rgba(220, 38, 38, 0.28)',
              background: 'rgba(220, 38, 38, 0.08)',
              color: '#991b1b',
              padding: '0.65rem 0.85rem',
              borderRadius: '10px',
              cursor: 'pointer',
              fontWeight: 700
            }}
          >
            Delete override
          </button>
        </div>
      </CollapsibleSection>

      {cryptoCollectionGateFlag && (
        <NonRegulatorContent><CollapsibleSection view={flagView}
          category="crypto" title={t('featureFlags.cryptoVerifiedTitle')}
          subtitle={CRYPTO_COLLECTION_GATE_KEY}
          borderColor="#f59e0b"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => openEditDialog(cryptoCollectionGateFlag)}
              disabled={savingKey === CRYPTO_COLLECTION_GATE_KEY}
              style={{
                border: `1px solid var(--border)`,
                background: 'var(--surface)',
                padding: '0.45rem 0.7rem',
                borderRadius: '10px',
                cursor: 'pointer',
                color: 'var(--text)'
              }}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => openOverridesDialog(CRYPTO_COLLECTION_GATE_KEY)}
              disabled={savingKey === CRYPTO_COLLECTION_GATE_KEY}
              style={{
                border: `1px solid var(--border)`,
                background: 'var(--surface)',
                padding: '0.45rem 0.7rem',
                borderRadius: '10px',
                cursor: 'pointer',
                color: 'var(--text)'
              }}
            >
              {t('featureFlags.overrides')}
            </button>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
              <input
                type="checkbox"
                checked={Boolean(cryptoCollectionGateFlag.enabled)}
                onChange={() => handleToggle(CRYPTO_COLLECTION_GATE_KEY)}
                disabled={loading || savingKey === CRYPTO_COLLECTION_GATE_KEY}
              />
              {cryptoCollectionGateFlag.enabled ? `ON · ${t('featureFlags.enabled')}` : `OFF · ${t('featureFlags.disabled')}`}
            </label>
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            {t('featureFlags.cryptoVerifiedHelp', { statuses: CRYPTO_COLLECTION_GATE_KYC_STATUSES.join(' or ') })}
          </div>
          <div style={{ display: 'grid', gap: '0.25rem', color: 'var(--muted)', fontSize: '13px' }}>
            <div>`enabled=true` globally enforces the gate for everyone by default.</div>
            <div>Override `enabled=false` for an account/email to allow collection while global gate is ON.</div>
            <div>Override `enabled=true` for an account/email to enforce the gate for that target.</div>
          </div>
        </CollapsibleSection></NonRegulatorContent>
      )}

      {cryptoCollectionPublicEndpointsFlag && (
        <NonRegulatorContent><CollapsibleSection view={flagView}
          category="crypto" title={t('featureFlags.cryptoPublicTitle')}
          subtitle={CRYPTO_COLLECTION_PUBLIC_ENDPOINTS_KEY}
          borderColor="#0284c7"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => openEditDialog(cryptoCollectionPublicEndpointsFlag)}
              disabled={savingKey === CRYPTO_COLLECTION_PUBLIC_ENDPOINTS_KEY}
              style={{
                border: `1px solid var(--border)`,
                background: 'var(--surface)',
                padding: '0.45rem 0.7rem',
                borderRadius: '10px',
                cursor: 'pointer',
                color: 'var(--text)'
              }}
            >
              Edit
            </button>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
              <input
                type="checkbox"
                checked={Boolean(cryptoCollectionPublicEndpointsFlag.enabled)}
                onChange={() => handleToggle(CRYPTO_COLLECTION_PUBLIC_ENDPOINTS_KEY)}
                disabled={loading || savingKey === CRYPTO_COLLECTION_PUBLIC_ENDPOINTS_KEY}
              />
              {cryptoCollectionPublicEndpointsFlag.enabled ? t('featureFlags.publicLinksBypassGate') : t('featureFlags.publicLinksEnforceGate')}
            </label>
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            {t('featureFlags.cryptoPublicHelp')}
          </div>
        </CollapsibleSection></NonRegulatorContent>
      )}

      {notificationPermissionWelcomeFlag && (
        <CollapsibleSection view={flagView}
          title="Request notification permission on Welcome screen"
          subtitle={NOTIFICATION_PERMISSION_WELCOME_KEY}
          borderColor="#2563eb"
        >
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            When enabled, the app asks for notification permission before signup/login on the Welcome screen.
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            When disabled, the app skips the early prompt and asks later after the user is authenticated.
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
              <input
                type="checkbox"
                checked={Boolean(notificationPermissionWelcomeFlag.enabled)}
                onChange={() => handleToggle(NOTIFICATION_PERMISSION_WELCOME_KEY)}
                disabled={loading || savingKey === NOTIFICATION_PERMISSION_WELCOME_KEY}
              />
              {notificationPermissionWelcomeFlag.enabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}
            </label>
          </div>
        </CollapsibleSection>
      )}

      {interTransferFlag && (
        <NonRegulatorContent><CollapsibleSection view={flagView}
          category="payments" title={t('featureFlags.internalTransferTitle')}
          subtitle={INTER_TRANSFER_FLAG_KEY}
          borderColor="#14b8a6"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => openEditDialog(interTransferFlag)}
                disabled={savingKey === INTER_TRANSFER_FLAG_KEY}
                style={{
                  border: `1px solid var(--border)`,
                  background: 'var(--surface)',
                  padding: '0.45rem 0.7rem',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  color: 'var(--text)'
                }}
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => openOverridesDialog(INTER_TRANSFER_FLAG_KEY)}
                disabled={savingKey === INTER_TRANSFER_FLAG_KEY}
                style={{
                  border: `1px solid var(--border)`,
                  background: 'var(--surface)',
                  padding: '0.45rem 0.7rem',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  color: 'var(--text)'
                }}
              >
                {t('featureFlags.overrides')}
              </button>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
                <input
                  type="checkbox"
                  checked={Boolean(interTransferFlag.enabled)}
                  onChange={() => handleToggle(INTER_TRANSFER_FLAG_KEY)}
                  disabled={loading || savingKey === INTER_TRANSFER_FLAG_KEY}
                />
                {interTransferFlag.enabled ? t('featureFlags.transfersAllowed') : t('featureFlags.transfersBlocked')}
              </label>
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            {t('featureFlags.internalTransferHelp')}
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
            {t('featureFlags.internalTransferOverridesHelp')}
          </div>
        </CollapsibleSection></NonRegulatorContent>
      )}

      {transactionAuthGlobalFlag && transactionAuthAndroidFlag && transactionAuthIosFlag && (
        <CollapsibleSection view={flagView} category="security" searchTerms={[TRANSACTION_AUTH_GLOBAL_KEY, TRANSACTION_AUTH_ANDROID_KEY, TRANSACTION_AUTH_IOS_KEY]} title={t('featureFlags.payoutAuthTitle')} borderColor="#f97316">
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            {t('featureFlags.payoutAuthHelp')}
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            {t('featureFlags.globalOffIgnored')}
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            {t('featureFlags.platformOffBypass')}
          </div>

          <div style={{ display: 'grid', gap: '0.5rem' }}>
            {[
              { key: TRANSACTION_AUTH_GLOBAL_KEY, label: t('featureFlags.globalEnforcement'), flag: transactionAuthGlobalFlag },
              { key: TRANSACTION_AUTH_ANDROID_KEY, label: t('featureFlags.androidEnforcement'), flag: transactionAuthAndroidFlag },
              { key: TRANSACTION_AUTH_IOS_KEY, label: t('featureFlags.iosEnforcement'), flag: transactionAuthIosFlag }
            ].map((item) => (
              <div
                key={item.key}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '1rem',
                  flexWrap: 'wrap',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0.55rem 0.7rem'
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{item.label}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{item.key}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => openEditDialog(item.flag)}
                    disabled={savingKey === item.key}
                    style={{
                      border: `1px solid var(--border)`,
                      background: 'var(--surface)',
                      padding: '0.45rem 0.7rem',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      color: 'var(--text)'
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => openOverridesDialog(item.key)}
                    disabled={savingKey === item.key}
                    style={{
                      border: `1px solid var(--border)`,
                      background: 'var(--surface)',
                      padding: '0.45rem 0.7rem',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      color: 'var(--text)'
                    }}
                  >
                    {t('featureFlags.overrides')}
                  </button>
                  <RegulatorField field={item}><label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(item.flag?.enabled)}
                      onChange={() => handleToggle(item.key)}
                      disabled={loading || savingKey === item.key}
                    />
                    {item.flag?.enabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}
                  </label></RegulatorField>
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gap: '0.25rem', color: 'var(--muted)', fontSize: '12px' }}>
            <div>{t('featureFlags.androidIssue')}</div>
            <div>{t('featureFlags.fullOutage')}</div>
            <div>{t('featureFlags.platformOverridesHelp')}</div>
            <div>{t('featureFlags.recoveryHelp')}</div>
          </div>
        </CollapsibleSection>
      )}

      {appOpenAuthGlobalFlag && appOpenAuthAndroidFlag && appOpenAuthIosFlag && (
        <CollapsibleSection view={flagView} category="security" searchTerms={[APP_OPEN_AUTH_GLOBAL_KEY, APP_OPEN_AUTH_ANDROID_KEY, APP_OPEN_AUTH_IOS_KEY]} title={t('featureFlags.appOpenTitle')} borderColor="#0ea5e9">
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            {t('featureFlags.appOpenHelp')}
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            {t('featureFlags.independentFromPayoutAuth')}
          </div>

          <div style={{ display: 'grid', gap: '0.5rem' }}>
            {[
              { key: APP_OPEN_AUTH_GLOBAL_KEY, label: t('featureFlags.globalEnforcement'), flag: appOpenAuthGlobalFlag },
              { key: APP_OPEN_AUTH_ANDROID_KEY, label: t('featureFlags.androidEnforcement'), flag: appOpenAuthAndroidFlag },
              { key: APP_OPEN_AUTH_IOS_KEY, label: t('featureFlags.iosEnforcement'), flag: appOpenAuthIosFlag }
            ].map((item) => (
              <div
                key={item.key}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '1rem',
                  flexWrap: 'wrap',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0.55rem 0.7rem'
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{item.label}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{item.key}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => openEditDialog(item.flag)}
                    disabled={savingKey === item.key}
                    style={{
                      border: `1px solid var(--border)`,
                      background: 'var(--surface)',
                      padding: '0.45rem 0.7rem',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      color: 'var(--text)'
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => openOverridesDialog(item.key)}
                    disabled={savingKey === item.key}
                    style={{
                      border: `1px solid var(--border)`,
                      background: 'var(--surface)',
                      padding: '0.45rem 0.7rem',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      color: 'var(--text)'
                    }}
                  >
                    {t('featureFlags.overrides')}
                  </button>
                  <RegulatorField field={item}><label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(item.flag?.enabled)}
                      onChange={() => handleToggle(item.key)}
                      disabled={loading || savingKey === item.key}
                    />
                    {item.flag?.enabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}
                  </label></RegulatorField>
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gap: '0.25rem', color: 'var(--muted)', fontSize: '12px' }}>
            <div>{t('featureFlags.appOpenGlobalOff')}</div>
            <div>{t('featureFlags.appOpenExample')}</div>
            <div>{t('featureFlags.appOpenOverrides')}</div>
            <div>{t('featureFlags.appOpenRollout')}</div>
          </div>
        </CollapsibleSection>
      )}

      {trustedDeviceGlobalFlag && trustedDeviceAndroidFlag && trustedDeviceIosFlag && trustedDeviceWebFlag && (
        <CollapsibleSection view={flagView} category="security" searchTerms={[TRUSTED_DEVICE_GLOBAL_KEY, TRUSTED_DEVICE_ANDROID_KEY, TRUSTED_DEVICE_IOS_KEY, TRUSTED_DEVICE_WEB_KEY]} title={t('featureFlags.trustedDeviceTitle')} borderColor="#f59e0b">
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            {t('featureFlags.globalOffIgnored')}
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            {t('featureFlags.platformOffBypass')}
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
            Web portal approval is independent from the legacy account setting and mobile flags. Its missing-global default is bypass; explicit account overrides win whether they require or bypass approval.
          </div>

          <div style={{ display: 'grid', gap: '0.5rem' }}>
            {[
              { key: TRUSTED_DEVICE_GLOBAL_KEY, label: t('featureFlags.globalEnforcement'), flag: trustedDeviceGlobalFlag },
              { key: TRUSTED_DEVICE_ANDROID_KEY, label: t('featureFlags.androidEnforcement'), flag: trustedDeviceAndroidFlag },
              { key: TRUSTED_DEVICE_IOS_KEY, label: t('featureFlags.iosEnforcement'), flag: trustedDeviceIosFlag },
              { key: TRUSTED_DEVICE_WEB_KEY, label: 'Web portal device approval', flag: trustedDeviceWebFlag }
            ].map((item) => (
              <div
                key={item.key}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '1rem',
                  flexWrap: 'wrap',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0.55rem 0.7rem'
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{item.label}</div>
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{item.key}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {item.key !== TRUSTED_DEVICE_WEB_KEY ? <button
                    type="button"
                    onClick={() => openEditDialog(item.flag)}
                    disabled={savingKey === item.key}
                    style={{
                      border: `1px solid var(--border)`,
                      background: 'var(--surface)',
                      padding: '0.45rem 0.7rem',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      color: 'var(--text)'
                    }}
                  >
                    Edit
                  </button> : null}
                  <button
                    type="button"
                    onClick={() => openOverridesDialog(item.key)}
                    disabled={savingKey === item.key}
                    style={{
                      border: `1px solid var(--border)`,
                      background: 'var(--surface)',
                      padding: '0.45rem 0.7rem',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      color: 'var(--text)'
                    }}
                  >
                    {t('featureFlags.overrides')}
                  </button>
                  <RegulatorField field={item}><label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(item.flag?.enabled)}
                      onChange={() => handleToggle(item.key)}
                      disabled={loading || savingKey === item.key}
                    />
                    {item.key === TRUSTED_DEVICE_WEB_KEY ? (item.flag?.enabled ? 'Required globally' : 'Bypassed globally') : item.flag?.enabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}
                  </label></RegulatorField>
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gap: '0.25rem', color: 'var(--muted)', fontSize: '12px' }}>
            <div>{t('featureFlags.androidIssue')}</div>
            <div>{t('featureFlags.fullOutage')}</div>
            <div>{t('featureFlags.platformOverridesHelp')}</div>
            <div>{t('featureFlags.recoveryHelp')}</div>
          </div>
        </CollapsibleSection>
      )}

      {!loading && savingsFlags.length > 0 && (
        <NonRegulatorContent><CollapsibleSection view={flagView}
          category="savings" searchTerms={savingsFlags.map(item => `${item.key} ${formatResolvedLabel(item.key)}`)} title={t('featureFlags.savings')}
          subtitle={t('featureFlags.savingsDescription')}
          count={`${savingsFlags.filter(flag => matchesFeatureFlagView(flag, flagView, formatResolvedLabel(flag.key))).length} flags`}
          borderColor="#16a34a"
        >
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {savingsFlags.filter(flag => matchesFeatureFlagView(flag, flagView, formatResolvedLabel(flag.key))).map((flag) => {
              const label = formatResolvedLabel(flag.key);
              return (
                <div key={flag.key} style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{label}</div>
                      <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{flag.key}</div>
                      <FeatureFlagMeta flag={flag} />
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => openEditDialog(flag)}
                        aria-label={hasCustomerMessage(flag.key) ? `${say('Edit customer message for', 'Modifier le message client pour')} ${label}` : undefined}
                        disabled={savingKey === flag.key}
                        style={{
                          border: `1px solid var(--border)`,
                          background: 'var(--surface)',
                          padding: '0.45rem 0.7rem',
                          borderRadius: '10px',
                          cursor: 'pointer',
                          color: 'var(--text)'
                        }}
                      >
                        {hasCustomerMessage(flag.key) ? say('Customer message', 'Message client') : 'Edit'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openOverridesDialog(flag.key)}
                        disabled={savingKey === flag.key}
                        style={{
                          border: `1px solid var(--border)`,
                          background: 'var(--surface)',
                          padding: '0.45rem 0.7rem',
                          borderRadius: '10px',
                          cursor: 'pointer',
                          color: 'var(--text)'
                        }}
                      >
                        {t('featureFlags.overrides')}
                      </button>
                      <RegulatorField field={flag}><label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          aria-label={label}
                          checked={Boolean(flag.enabled)}
                          onChange={() => handleToggle(flag.key)}
                          disabled={loading || savingKey === flag.key}
                        />
                        {flag.enabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}
                      </label></RegulatorField>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirm({ key: flag.key })}
                        disabled={savingKey === flag.key}
                        style={{
                          border: `1px solid var(--border)`,
                          background: 'var(--surface)',
                          padding: '0.45rem 0.7rem',
                          borderRadius: '10px',
                          cursor: 'pointer',
                          color: 'var(--text)'
                        }}
                      >
                        {t('featureFlags.delete')}
                      </button>
                    </div>
                  </div>
                  {hasCustomerMessage(flag.key) && !flag.enabled && renderCustomerMessagePreview(flag)}
                  {SAVINGS_OPERATION_FLAGS[flag.key] && (
                    <div style={{ display: 'grid', gap: '0.25rem', color: 'var(--muted)', fontSize: '12px' }}>
                      <div>{say(...SAVINGS_OPERATION_FLAGS[flag.key].description)}</div>
                      <div>{say('Savings access and the service operation mode still apply. The default is enabled.', 'L’accès à l’épargne et le mode de fonctionnement du service restent applicables. Activé par défaut.')}</div>
                    </div>
                  )}
                  {flag.key === SAVINGS_ENABLED_KEY && (
                    <div style={{ display: 'grid', gap: '0.25rem', color: 'var(--muted)', fontSize: '12px' }}>
                      <div>{t('featureFlags.savingsResolution')}</div>
                      <div>{SAVINGS_DISABLED_MESSAGE_HELP}</div>
                    </div>
                  )}
                  {flag.key === AVEC_LOAN_REQUEST_REASON_KEY && (
                    <div style={{ display: 'grid', gap: '0.25rem', color: 'var(--muted)', fontSize: '12px' }}>
                      <div>Default is enabled when the flag is missing or null.</div>
                      <div>When disabled, the client app hides the AVEC loan request reason field and does not send notes.</div>
                      <div>{t('featureFlags.savingsResolution')}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CollapsibleSection></NonRegulatorContent>
      )}

      <div style={{ display: 'grid', gap: '0.85rem', minWidth: 0 }}>
        {loading && <div className="card">{t('featureFlags.loading')}</div>}
        {!loading && groupedFlags.length === 0 && <div className="card">{t('featureFlags.none')}</div>}
        {groupedFlags.map((group) => (
          <Fragment key={group.key}>
            <CollapsibleSection view={flagView} hidden={group.key !== 'airtime' && !group.flags.some(flag => matchesFeatureFlagView(flag, flagView, formatResolvedLabel(flag.key)))} category={group.flags.length ? [...new Set(group.flags.map(flag => featureFlagArea(flag.key)))] : featureFlagArea(group.key + ".")} searchTerms={group.flags.map(flag => `${flag.key} ${formatResolvedLabel(flag.key)}`)} title={group.label} count={group.key === 'airtime' ? `${group.flags.filter(flag => matchesFeatureFlagView(flag, flagView, formatResolvedLabel(flag.key))).length} flags · operator overrides` : `${group.flags.filter(flag => matchesFeatureFlagView(flag, flagView, formatResolvedLabel(flag.key))).length} flags`}>
              <div className={styles.flagList}>
                {group.key === 'airtime' && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '1rem',
                      border: '1px solid var(--border)',
                      borderRadius: '10px',
                      padding: '0.65rem 0.75rem',
                      flexWrap: 'wrap'
                    }}
                  >
                    <div style={{ display: 'grid', gap: '0.2rem' }}>
                      <div style={{ fontWeight: 700 }}>{t('featureFlags.airtimeOperatorOverrides')}</div>
                      <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                        {t('featureFlags.airtimeOperatorOverridesHelp')}
                      </div>
                    </div>
                    <Link
                      href="/dashboard/airtime-operator-feature-flag-overrides"
                      style={{
                        border: `1px solid var(--border)`,
                        background: 'var(--surface)',
                        padding: '0.45rem 0.7rem',
                        borderRadius: '10px',
                        cursor: 'pointer',
                        color: 'var(--text)',
                        textDecoration: 'none',
                        fontWeight: 600
                      }}
                    >
                      {t('featureFlags.manageOperatorOverrides')}
                    </Link>
                  </div>
                )}
                {group.flags.filter(flag => matchesFeatureFlagView(flag, flagView, formatResolvedLabel(flag.key))).map(renderFlag)}
              </div>
            </CollapsibleSection>
            {SHOW_CRYPTO_SPREAD_SECTION && group.key === 'crypto' && renderCryptoSpreadSection()}
          </Fragment>
        ))}

        {!loading && actionLimitFlags.length > 0 && (
          <CollapsibleSection view={flagView} category="security" searchTerms={actionLimitFlags.map(item => item.key)} title="Action Limit Settings" count={`${actionLimitFlags.length} actions`}>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{ACTION_LIMIT_EXPLANATION}</div>
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              {actionLimitFlags.map((flag) => (
                <div key={flag.key} style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{formatActionLabel(flag.key)}</div>
                      <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{flag.key}</div>
                      <FeatureFlagMeta flag={flag} />
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => openEditDialog(flag)}
                        disabled={savingKey === flag.key}
                        style={{
                          border: `1px solid var(--border)`,
                          background: 'var(--surface)',
                          padding: '0.45rem 0.7rem',
                          borderRadius: '10px',
                          cursor: 'pointer',
                          color: 'var(--text)'
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openOverridesDialog(flag.key)}
                        disabled={savingKey === flag.key}
                        style={{
                          border: `1px solid var(--border)`,
                          background: 'var(--surface)',
                          padding: '0.45rem 0.7rem',
                          borderRadius: '10px',
                          cursor: 'pointer',
                          color: 'var(--text)'
                        }}
                      >
                        {t('featureFlags.overrides')}
                      </button>
                      <RegulatorField field={flag}><label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                        <input type="checkbox" checked={Boolean(flag.enabled)} onChange={() => handleToggle(flag.key)} disabled={loading || savingKey === flag.key} />
                        {flag.enabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}
                      </label></RegulatorField>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirm({ key: flag.key })}
                        disabled={savingKey === flag.key}
                        style={{
                          border: `1px solid var(--border)`,
                          background: 'var(--surface)',
                          padding: '0.45rem 0.7rem',
                          borderRadius: '10px',
                          cursor: 'pointer',
                          color: 'var(--text)'
                        }}
                      >
                        {t('featureFlags.reset')}
                      </button>
                    </div>
                  </div>
                  {!flag.enabled && <div style={{ color: '#b45309', fontWeight: 600 }}>{ACTION_LIMIT_WARNING}</div>}
                </div>
              ))}
            </div>
          </CollapsibleSection>
        )}
      </div>

        </div>
      </div>

      {confirm && canPresentFlag(confirm.key) && (
        <div className="modal-backdrop">
          <div className="modal-surface" style={{ width: 'min(520px, 92vw)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '0.25rem', borderBottom: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 800 }}>{t('featureFlags.disableFlagTitle')}</div>
              <button type="button" onClick={() => setConfirm(null)} style={{ border: 'none', background: 'transparent', fontSize: '18px', cursor: 'pointer', color: 'var(--text)' }}>
                ×
              </button>
            </div>
            <div style={{ color: 'var(--muted)' }}>
              {t('featureFlags.disableConfirmHelp', { label: formatResolvedDisplayLabel(confirm.key) })}
            </div>
            {isActionLimitKey(confirm.key) && <div style={{ color: '#b45309', fontWeight: 600 }}>{ACTION_LIMIT_WARNING}</div>}
            <div className="modal-actions">
              <button
                type="button"
                onClick={() => setConfirm(null)}
                style={{ border: `1px solid var(--border)`, background: 'var(--surface)', padding: '0.6rem 0.85rem', borderRadius: '10px', cursor: 'pointer' }}
              >
                {t('featureFlags.cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmDisable}
                style={{ border: `1px solid #b91c1c`, background: '#b91c1c', color: '#fff', padding: '0.6rem 0.85rem', borderRadius: '10px', cursor: 'pointer' }}
              >
                {t('featureFlags.disable')}
              </button>
            </div>
          </div>
        </div>
      )}

      {editDialog && canPresentFlag(editDialog.key) && (
        <div className="modal-backdrop">
          <div role="dialog" aria-modal="true" aria-label={editDialog.key === REGULATOR_MODE_KEY ? 'Review mode global setting' : 'Edit feature flag'} className="modal-surface" style={{ width: 'min(760px, 96vw)', display: 'grid', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '0.25rem', borderBottom: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 800 }}>Edit feature flag</div>
              <button
                type="button"
                onClick={() => {
                  if (savingKey === editDialog.key) return;
                  setEditDialog(null);
                }}
                style={{ border: 'none', background: 'transparent', fontSize: '18px', cursor: 'pointer', color: 'var(--text)' }}
              >
                ×
              </button>
            </div>
            {error ? <div role="alert" className="alert alert-error">{error}</div> : null}
            {editLoading ? (
              <div style={{ color: 'var(--muted)' }}>Loading feature flag details…</div>
            ) : (
              <>
                <div style={{ color: 'var(--muted)' }}>
                  Feature: <strong>{editDialog.key}</strong>
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
                  <input
                    type="checkbox"
                    aria-label={editDialog.key === REGULATOR_MODE_KEY ? 'Enable Review mode globally' : undefined}
                    style={editDialog.key === REGULATOR_MODE_KEY ? { width: 'auto' } : undefined}
                    checked={editDraftEnabled}
                    onChange={(e) => setEditDraftEnabled(e.target.checked)}
                    disabled={savingKey === editDialog.key}
                  />
                  {editDraftEnabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}
                </label>
                {editDialog.key === REGULATOR_MODE_KEY ? <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{REGULATOR_MODE_HELP} The default is disabled. This flag supplies the client presentation signal; compatible clients define which services to hide.</div> : <>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  Messages are stored independently from the toggle and are used only when the feature is disabled.
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <label htmlFor="editDisabledBehavior">Disabled behavior</label>
                  <PresentationSelect
                    id="editDisabledBehavior"
                    value={editDraftDisabledBehavior}
                    onChange={(e) => setEditDraftDisabledBehavior(e.target.value)}
                    disabled={savingKey === editDialog.key}
                  >
                    {DISABLED_BEHAVIOR_OPTIONS.map((option) => (
                      <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </PresentationSelect>
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                    {isOutboxDispatchKey(editDialog.key)
                      ? 'Outbox dispatch flags pause worker/provider submission when disabled. Queued jobs stay pending and retry later.'
                      : 'Block request rejects disabled user requests. Accept and queue lets the request continue for later provider dispatch.'}
                  </div>
                </div>
                {editDraftDisabledBehavior === 'ACCEPT_AND_QUEUE' && isCardOrderingFeatureFlag(editDialog.key) ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <label htmlFor="editQueuedProviderWorkMode">Queued provider work</label>
                    <PresentationSelect
                      id="editQueuedProviderWorkMode"
                      value={editDraftQueuedProviderWorkMode}
                      onChange={(e) => setEditDraftQueuedProviderWorkMode(e.target.value)}
                      disabled={savingKey === editDialog.key}
                    >
                      {QUEUED_PROVIDER_WORK_MODE_OPTIONS.map((option) => (
                        <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </PresentationSelect>
                    <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                      Allows cardholder creation/verification to continue while actual card ordering remains queued.
                    </div>
                  </div>
                ) : null}
                {editDraftDisabledBehavior === 'ACCEPT_AND_QUEUE' && !isCardOrderingFeatureFlag(editDialog.key) ? (
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                    Queued provider work mode: Hold all provider work.
                  </div>
                ) : null}
                {!editDraftEnabled ? (
                  <ClientPresentationSelect
                    id="editClientPresentation"
                    value={editDraftClientPresentation}
                    onChange={setEditDraftClientPresentation}
                    disabled={savingKey === editDialog.key}
                  />
                ) : null}
                <div style={{ display: 'grid', gap: '0.65rem' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <label htmlFor="editDisabledMessageEn">Disabled message (English)</label>
                    <textarea
                      id="editDisabledMessageEn"
                      maxLength={1000}
                      rows={4}
                      value={editDraftDisabledMessageEn}
                      onChange={(e) => setEditDraftDisabledMessageEn(e.target.value)}
                      disabled={savingKey === editDialog.key}
                      placeholder={getDisabledMessagePlaceholder(editDialog.key)}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <label htmlFor="editDisabledMessageFr">Disabled message (French)</label>
                    <textarea
                      id="editDisabledMessageFr"
                      maxLength={1000}
                      rows={4}
                      value={editDraftDisabledMessageFr}
                      onChange={(e) => setEditDraftDisabledMessageFr(e.target.value)}
                      disabled={savingKey === editDialog.key}
                      placeholder={getDisabledMessagePlaceholder(editDialog.key)}
                    />
                  </div>
                  <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                    {getDisabledMessageHelp(editDialog.key)}
                  </div>
                </div>
                </>}
                <div className="modal-actions">
                  <button
                    type="button"
                    onClick={() => setEditDialog(null)}
                    disabled={savingKey === editDialog.key}
                    style={{ border: `1px solid var(--border)`, background: 'var(--surface)', padding: '0.6rem 0.85rem', borderRadius: '10px', cursor: 'pointer' }}
                  >
                    {t('featureFlags.cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEditDialog}
                    disabled={savingKey === editDialog.key}
                    style={{ border: `1px solid var(--border)`, background: 'var(--surface)', padding: '0.6rem 0.85rem', borderRadius: '10px', cursor: 'pointer', fontWeight: 600 }}
                  >
                    {savingKey === editDialog.key ? t('common.refreshing') : t('featureFlags.save')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {overrideDialog && canPresentFlag(overrideDialog.key) && (
        <div className="modal-backdrop">
          <div role="dialog" aria-modal="true" aria-label={overrideDialog.key === REGULATOR_MODE_KEY ? 'Review mode overrides' : 'Feature flag overrides'} className="modal-surface" style={{ width: 'min(920px, 96vw)', display: 'grid', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '0.25rem', borderBottom: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 800 }}>{overrideDialog.key === REGULATOR_MODE_KEY ? 'Review mode overrides' : overrideDialog.key === CRYPTO_COLLECTION_GATE_KEY ? t('featureFlags.cryptoVerifiedTitle') : overrideDialog.key === TRUSTED_DEVICE_WEB_KEY ? 'Web portal device approval overrides' : t('featureFlags.overrideModal')}</div>
              <button
                type="button"
                disabled={overridesSaving}
                aria-label="Close overrides"
                onClick={() => setOverrideDialog(null)}
                style={{ border: 'none', background: 'transparent', fontSize: '18px', cursor: 'pointer', color: 'var(--text)' }}
              >
                ×
              </button>
            </div>

            {overrideDialog.key === REGULATOR_MODE_KEY && error ? <div role="alert" className="alert alert-error">{error}</div> : null}
            {overrideDialog.key === REGULATOR_MODE_KEY && info ? <div role="status" className="alert alert-success">{info}</div> : null}
            <div style={{ color: 'var(--muted)' }}>
              Feature: <strong>{overrideDialog.key}</strong>.
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              {overrideDialog.key === REGULATOR_MODE_KEY ? (
                <>{REGULATOR_MODE_HELP}</>
              ) : overrideDialog.key === TRUSTED_DEVICE_WEB_KEY ? (
                <>An explicit account choice wins over the global setting. Require and Bypass are both stored overrides; Inherit global removes the override. Country overrides do not apply.</>
              ) : overrideDialog.key === SAVINGS_ENABLED_KEY ? (
                <>{t('featureFlags.savingsResolution')}</>
              ) : overrideDialog.key === CRYPTO_COLLECTION_GATE_KEY ? (
                t('featureFlags.overridesPrecedence')
              ) : (
                <>{t('featureFlags.overridesPrecedence')}</>
              )}
            </div>
            {overrideDialog.key === REGULATOR_MODE_KEY ? <div style={{ display: 'grid', gap: '0.35rem', color: 'var(--muted)', fontSize: '13px' }}>
              <div>Email and account ID update the same stored override. Email matching is case insensitive and applies to an existing account only; it does not create an account or target future signups.</div>
              <div>For a pilot, keep the global setting off and enable overrides for selected accounts. For a broad rollout, enable it globally and set disabled overrides for exemptions.</div>
              <div>Allow up to 30 seconds for caches to refresh, then refresh account data in the client. Backend payment authorization and service eligibility are unchanged.</div>
            </div> : null}
            {overrideDialog.key === CRYPTO_COLLECTION_GATE_KEY && (
              <div style={{ display: 'grid', gap: '0.25rem', color: '#b45309', fontWeight: 600 }}>
                <NonRegulatorContent><div>{t('featureFlags.overrideEnabledFalseHelp')}</div></NonRegulatorContent>
                <div>{t('featureFlags.overrideEnabledTrueHelp')}</div>
              </div>
            )}
            {supportsCountryOverrides(overrideDialog.key) && (
              <div style={{ display: 'grid', gap: '0.25rem', color: 'var(--muted)', fontSize: '13px' }}>
                <NonRegulatorContent><div>{t('featureFlags.countryOverridesHelp')}</div></NonRegulatorContent>
                <div>{t('featureFlags.accountOverridesStillWin')}</div>
              </div>
            )}

            {supportsCountryOverrides(overrideDialog.key) && (
              <div className="card" style={{ display: 'grid', gap: '0.65rem' }}>
                <div style={{ fontWeight: 700 }}>{t('featureFlags.overrideByCountry')}</div>
                <div style={{ display: 'grid', gap: '0.5rem' }}>
                  <label htmlFor="overrideCountryCode">{t('featureFlags.countryCode')}</label>
                  <CountrySelect required emptyLabel="Select country"
                    id="overrideCountryCode"
                    value={overrideCountryCode}
                    onChange={(e) => setOverrideCountryCode(e.target.value.toUpperCase())}
                    disabled={overridesSaving}
                    style={{ width: '100%' }}
                  />
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                  <input type="checkbox" checked={overrideCountryEnabled} onChange={(e) => setOverrideCountryEnabled(e.target.checked)} disabled={overridesSaving} />
                  {overrideCountryEnabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}
                </label>
                {!overrideCountryEnabled ? (
                  <ClientPresentationSelect
                    id="overrideCountryClientPresentation"
                    value={overrideCountryClientPresentation}
                    onChange={setOverrideCountryClientPresentation}
                    disabled={overridesSaving}
                  />
                ) : null}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => handleSaveCountryOverride()}
                    disabled={!overrideCountryCode.trim() || overridesSaving}
                    style={{
                      border: `1px solid var(--border)`,
                      background: 'var(--surface)',
                      padding: '0.6rem 0.85rem',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      color: 'var(--text)'
                    }}
                  >
                    {overridesSaving ? t('common.refreshing') : t('featureFlags.saveCountryOverride')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveCountryOverride(false)}
                    disabled={!overrideCountryCode.trim() || overridesSaving}
                    style={{
                      border: `1px solid #b91c1c`,
                      background: '#fff',
                      color: '#b91c1c',
                      padding: '0.6rem 0.85rem',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      fontWeight: 700
                    }}
                  >
                    {t('featureFlags.disableForCountry')}
                  </button>
                </div>
              </div>
            )}

            {canEditOverrides ? <>
            <div className="card" style={{ display: 'grid', gap: '0.65rem' }}>
              <div style={{ fontWeight: 700 }}>{t('featureFlags.overrideByAccount')}</div>
              <div style={{ display: 'grid', gap: '0.5rem' }}>
                <label htmlFor="overrideAccountId">{t('featureFlags.accountId')}</label>
                <input
                  id="overrideAccountId"
                  placeholder="123"
                  value={overrideAccountId}
                  onChange={(e) => setOverrideAccountId(e.target.value)}
                  disabled={overridesSaving}
                  style={{ width: '100%' }}
                />
              </div>
              {overrideDialog.key === TRUSTED_DEVICE_WEB_KEY ? <>
                <label style={{ display: 'grid', gap: '0.25rem' }}><span>Portal device policy</span><PresentationSelect value={overrideWebPolicy} onChange={(e) => setOverrideWebPolicy(e.target.value)} disabled={overridesSaving}><option value="INHERIT">Inherit global</option><option value="REQUIRE">Require device approval</option><option value="BYPASS">Bypass device approval</option></PresentationSelect></label>
                <button type="button" className="btn-primary" onClick={() => void handleSaveWebPortalPolicy('account')} disabled={!overrideAccountId.trim() || overridesSaving}>{overridesSaving ? 'Saving…' : 'Apply account policy'}</button>
              </> : <>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                  <input type="checkbox" aria-label={overrideDialog.key === REGULATOR_MODE_KEY ? 'Review mode for account' : undefined} style={overrideDialog.key === REGULATOR_MODE_KEY ? { width: 'auto' } : undefined} checked={overrideEnabled} onChange={(e) => setOverrideEnabled(e.target.checked)} disabled={overridesSaving} />
                  {overrideDialog.key === CRYPTO_COLLECTION_GATE_KEY ? (overrideEnabled ? 'Enforce gate (verified only)' : 'Allow crypto collection') : overrideEnabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}
                </label>
                {!overrideEnabled && overrideDialog.key !== REGULATOR_MODE_KEY ? <ClientPresentationSelect id="overrideClientPresentation" value={overrideClientPresentation} onChange={setOverrideClientPresentation} disabled={overridesSaving} /> : null}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button type="button" onClick={handleSaveOverride} disabled={!overrideAccountId.trim() || overridesSaving} style={{ border: `1px solid var(--border)`, background: 'var(--surface)', padding: '0.6rem 0.85rem', borderRadius: '10px', cursor: 'pointer', color: 'var(--text)' }}>{t('featureFlags.saveAccountOverride')}</button>
                  <button type="button" onClick={() => handleSaveOverride(false)} disabled={!overrideAccountId.trim() || overridesSaving} style={{ border: `1px solid #b91c1c`, background: '#fff', color: '#b91c1c', padding: '0.6rem 0.85rem', borderRadius: '10px', cursor: 'pointer', fontWeight: 700 }}>{overrideDialog.key === CRYPTO_COLLECTION_GATE_KEY ? t('featureFlags.allowCryptoCollectionForUser') : overrideDialog.key === REGULATOR_MODE_KEY ? 'Disable for account' : t('featureFlags.blockAccount')}</button>
                </div>
              </>}
            </div>

            <div className="card" style={{ display: 'grid', gap: '0.65rem' }}>
              <div style={{ fontWeight: 700 }}>{t('featureFlags.overrideByEmail')}</div>
              <div style={{ display: 'grid', gap: '0.5rem' }}>
                <label htmlFor="overrideEmail">{t('featureFlags.email')}</label>
                <input
                  id="overrideEmail"
                  placeholder="qa@example.com"
                  value={overrideEmail}
                  onChange={(e) => setOverrideEmail(e.target.value)}
                  disabled={overridesSaving}
                  style={{ width: '100%' }}
                />
              </div>
              {overrideDialog.key === TRUSTED_DEVICE_WEB_KEY ? <>
                <label style={{ display: 'grid', gap: '0.25rem' }}><span>Portal device policy</span><PresentationSelect value={overrideEmailWebPolicy} onChange={(e) => setOverrideEmailWebPolicy(e.target.value)} disabled={overridesSaving}><option value="INHERIT">Inherit global</option><option value="REQUIRE">Require device approval</option><option value="BYPASS">Bypass device approval</option></PresentationSelect></label>
                <button type="button" className="btn-primary" onClick={() => void handleSaveWebPortalPolicy('email')} disabled={!overrideEmail.trim() || overridesSaving}>{overridesSaving ? 'Saving…' : 'Apply email policy'}</button>
              </> : <>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                  <input type="checkbox" aria-label={overrideDialog.key === REGULATOR_MODE_KEY ? 'Review mode for email' : undefined} style={overrideDialog.key === REGULATOR_MODE_KEY ? { width: 'auto' } : undefined} checked={overrideEmailEnabled} onChange={(e) => setOverrideEmailEnabled(e.target.checked)} disabled={overridesSaving} />
                  {overrideDialog.key === CRYPTO_COLLECTION_GATE_KEY ? (overrideEmailEnabled ? 'Enforce gate (verified only)' : 'Allow crypto collection') : overrideEmailEnabled ? t('featureFlags.enabled') : t('featureFlags.disabled')}
                </label>
                {!overrideEmailEnabled && overrideDialog.key !== REGULATOR_MODE_KEY ? <ClientPresentationSelect id="overrideEmailClientPresentation" value={overrideEmailClientPresentation} onChange={setOverrideEmailClientPresentation} disabled={overridesSaving} /> : null}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button type="button" onClick={handleSaveOverrideByEmail} disabled={!overrideEmail.trim() || overridesSaving} style={{ border: `1px solid var(--border)`, background: 'var(--surface)', padding: '0.6rem 0.85rem', borderRadius: '10px', cursor: 'pointer', color: 'var(--text)' }}>{t('featureFlags.saveEmailOverride')}</button>
                  <button type="button" onClick={() => handleSaveOverrideByEmail(false)} disabled={!overrideEmail.trim() || overridesSaving} style={{ border: `1px solid #b91c1c`, background: '#fff', color: '#b91c1c', padding: '0.6rem 0.85rem', borderRadius: '10px', cursor: 'pointer', fontWeight: 700 }}>{overrideDialog.key === CRYPTO_COLLECTION_GATE_KEY ? t('featureFlags.allowCryptoCollectionForUser') : overrideDialog.key === REGULATOR_MODE_KEY ? 'Disable for email' : t('featureFlags.blockEmail')}</button>
                  <button type="button" onClick={handleDeleteOverrideByEmail} disabled={!overrideEmail.trim() || overridesSaving} style={{ border: `1px solid #b91c1c`, background: '#fff', color: '#b91c1c', padding: '0.6rem 0.85rem', borderRadius: '10px', cursor: 'pointer' }}>{t('featureFlags.deleteEmailOverride')}</button>
                </div>
              </>}
            </div>

            </> : <div>Read only. An administrator can set or delete account overrides.</div>}

            <div className="card" style={{ display: 'grid', gap: '0.65rem' }}>
              <div style={{ fontWeight: 700 }}>{t('featureFlags.currentOverrides')}</div>
              {overridesLoading && <div style={{ color: 'var(--muted)' }}>{t('featureFlags.loadingOverrides')}</div>}
              {!overridesLoading && overrides.length === 0 && <div style={{ color: 'var(--muted)' }}>{overrideDialog.key === REGULATOR_MODE_KEY ? 'No explicit overrides. All accounts follow the global setting.' : t('featureFlags.noOverrides')}</div>}
              {!overridesLoading &&
                overrides.map((entry) => (
                  <div
                    key={entry.id}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', overflowWrap: 'anywhere', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.55rem 0.65rem' }}
                  >
                    <div>
                      <div style={{ fontWeight: 700 }}>
                        {entry.displayName || entry.displayEmail ? `${entry.displayName || entry.displayEmail}` : entry.targetLabel}
                      </div>
                      {entry.targetType === 'account' && (entry.displayEmail || entry.username || entry.accountReference || entry.accountId) ? (
                        <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                          {[entry.displayEmail, entry.username ? `@${entry.username}` : '', entry.accountReference, entry.accountId ? `Account ${entry.accountId}` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      ) : null}
                      <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                        {overrideDialog.key === CRYPTO_COLLECTION_GATE_KEY ? (entry.enabled ? t('featureFlags.overrideGateEnforced') : t('featureFlags.overrideAllowCollection')) : overrideDialog.key === TRUSTED_DEVICE_WEB_KEY ? (entry.enabled ? 'Require device approval' : 'Bypass device approval') : entry.enabled ? t('featureFlags.forcedOn') : t('featureFlags.forcedOff')}
                      </div>
                      {!entry.enabled && overrideDialog.key !== TRUSTED_DEVICE_WEB_KEY && overrideDialog.key !== REGULATOR_MODE_KEY ? (
                        <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                          Presentation: {formatClientPresentation(entry.clientPresentation)}
                        </div>
                      ) : null}
                    </div>
                    {canEditOverrides ? <button
                      type="button"
                      onClick={() => handleDeleteOverride(entry)}
                      disabled={overridesSaving}
                      style={{
                        border: `1px solid #b91c1c`,
                        background: '#fff',
                        color: '#b91c1c',
                        padding: '0.45rem 0.7rem',
                        borderRadius: '10px',
                        cursor: 'pointer'
                      }}
                    >
                      {t('featureFlags.delete')}
                    </button> : null}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {deleteConfirm && canPresentFlag(deleteConfirm.key) && (
        <div className="modal-backdrop">
          <div className="modal-surface" style={{ width: 'min(520px, 92vw)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '0.25rem', borderBottom: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 800 }}>Delete feature flag?</div>
              <button type="button" onClick={() => setDeleteConfirm(null)} style={{ border: 'none', background: 'transparent', fontSize: '18px', cursor: 'pointer', color: 'var(--text)' }}>
                ×
              </button>
            </div>
            <div style={{ color: 'var(--muted)' }}>
              Deleting <strong>{formatResolvedDisplayLabel(deleteConfirm.key)}</strong> resets it to the default behavior.
            </div>
            <div className="modal-actions">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                style={{ border: `1px solid var(--border)`, background: 'var(--surface)', padding: '0.6rem 0.85rem', borderRadius: '10px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteFlag}
                style={{ border: `1px solid #b91c1c`, background: '#b91c1c', color: '#fff', padding: '0.6rem 0.85rem', borderRadius: '10px', cursor: 'pointer' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
  const loadOverrideEntries = async (key) => {
  const [accountRes, countryRes] = await Promise.all([
      api.featureFlags.listOverrides(key),
      (key === REGULATOR_MODE_KEY ? Promise.resolve([]) : api.featureFlags.listCountryOverrides(key)).catch((err) => {
        if (err?.status === 404) return [];
        throw err;
      })
    ]);
    const normalized = [
      ...(Array.isArray(accountRes) ? accountRes : []).map(normalizeOverride),
      ...(Array.isArray(countryRes) ? countryRes : []).map(normalizeCountryOverride)
    ].filter(Boolean);
    const enriched = await Promise.all(normalized.map(withOverrideIdentity));
    return enriched
      .filter(Boolean)
      .sort((a, b) => a.targetLabel.localeCompare(b.targetLabel));
  };
