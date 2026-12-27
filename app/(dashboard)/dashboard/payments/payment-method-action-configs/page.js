'use client';

import { useCatalogCodes } from '@/lib/use-catalog-codes';
import { CRYPTO_ASSETS } from '@/lib/crypto-catalog';
import { TRANSACTION_ACTIONS, transactionActionOption } from '@/lib/transaction-actions';
import { CatalogSelect } from '@/components/CatalogSelect';

import { PresentationSelect, NonRegulatorContent, PresentationLink as Link, RegulatorField } from '@/components/RegulatorPresentation';

import { regulatorVisibleFields, isRegulatorRestrictedRecord } from '@/lib/regulator-presentation';

import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { DataTable } from '@/components/DataTable';

const paymentMethodTypeOptions = ['MOBILE_MONEY', 'CRYPTO', 'BALANCE', 'CREDIT', 'AIRTIME', 'BANK'];

const fallbackPaymentMethodNameOptions = [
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

const emptyState = {
  accountId: '',
  action: '',
  countryCode: '',
  includeTypes: [],
  excludeTypes: [],
  includeNames: [],
  excludeNames: [],
  showCountrySelectorForCollection: '',
  showCountrySelectorForPayout: '',
  allowLocalMobileMoneyForUsdWallet: '',
  allowAdditionalFiatWallets: '',
  active: true,
  rank: 0
};

const normalizeList = (list) => (Array.isArray(list) && list.length ? list : null);
const nullableBoolean = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return null;
};

const toPayload = (state) => ({
  accountId: state.accountId === '' ? null : Number(state.accountId),
  action: state.action || null,
  countryCode: state.countryCode ? state.countryCode.toUpperCase() : null,
  includeTypes: normalizeList(state.includeTypes),
  excludeTypes: normalizeList(state.excludeTypes),
  includeNames: normalizeList(state.includeNames),
  excludeNames: normalizeList(state.excludeNames),
  showCountrySelectorForCollection: nullableBoolean(state.showCountrySelectorForCollection),
  showCountrySelectorForPayout: nullableBoolean(state.showCountrySelectorForPayout),
  allowLocalMobileMoneyForUsdWallet: nullableBoolean(state.allowLocalMobileMoneyForUsdWallet),
  allowAdditionalFiatWallets: nullableBoolean(state.allowAdditionalFiatWallets),
  active: Boolean(state.active),
  rank: state.rank === '' ? 0 : Number(state.rank)
});

const toDraftFromRow = (row) => ({
  accountId: row.accountId === null || row.accountId === undefined || Number(row.accountId) <= 0 ? '' : String(row.accountId),
  action: row.action ?? '',
  countryCode: row.countryCode ?? '',
  includeTypes: Array.isArray(row.includeTypes) ? row.includeTypes : [],
  excludeTypes: Array.isArray(row.excludeTypes) ? row.excludeTypes : [],
  includeNames: Array.isArray(row.includeNames) ? row.includeNames : [],
  excludeNames: Array.isArray(row.excludeNames) ? row.excludeNames : [],
  showCountrySelectorForCollection:
    row.showCountrySelectorForCollection === null || row.showCountrySelectorForCollection === undefined ? '' : String(Boolean(row.showCountrySelectorForCollection)),
  showCountrySelectorForPayout:
    row.showCountrySelectorForPayout === null || row.showCountrySelectorForPayout === undefined ? '' : String(Boolean(row.showCountrySelectorForPayout)),
  allowLocalMobileMoneyForUsdWallet:
    row.allowLocalMobileMoneyForUsdWallet === null || row.allowLocalMobileMoneyForUsdWallet === undefined ? '' : String(Boolean(row.allowLocalMobileMoneyForUsdWallet)),
  allowAdditionalFiatWallets:
    row.allowAdditionalFiatWallets === null || row.allowAdditionalFiatWallets === undefined ? '' : String(Boolean(row.allowAdditionalFiatWallets)),
  active: Boolean(row.active),
  rank: row.rank ?? 0
});

const toUpdatePayloadFromRow = (row, overrides = {}) => {
  const merged = { ...toDraftFromRow(row), ...overrides };
  return toPayload(merged);
};

const resolveScope = (row) => {
  if (row.action && row.countryCode) return 'Action + Country';
  if (row.action) return 'Action only';
  if (row.countryCode) return 'Country only';
  return 'Global';
};
const resolveOwnerLabel = (row) => (row.accountId ? `Account #${row.accountId}` : 'Global default');

const formatList = (list) => (Array.isArray(list) && list.length ? list.join(', ') : '—');
const formatTriState = (value, unsetLabel = 'Backend default') => {
  if (value === null || value === undefined || value === '') return unsetLabel;
  return value ? 'Force show' : 'Force hide';
};
const formatAllowLocalMobileMoney = (value) => {
  if (value === null || value === undefined || value === '') return 'Default: enabled';
  return value ? 'Enabled' : 'Disabled';
};
const formatAdditionalFiatWallets = (value) => {
  if (value === null || value === undefined || value === '') return 'Automatic';
  return value ? 'Enabled' : 'Disabled';
};

const Modal = ({ title, onClose, children }) => (
  <div className="modal-backdrop">
    <div className="modal-surface">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontWeight: 800 }}>{title}</div>
        <button
          type="button"
          onClick={onClose}
          style={{ border: 'none', background: 'transparent', fontSize: '18px', cursor: 'pointer', color: 'var(--text)' }}
        >
          ×
        </button>
      </div>
      {children}
    </div>
  </div>
);

const DetailGrid = ({ rows }) => { const { enableRegulatorMode } = useAuth(); return (<div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.6rem' }}>
    {regulatorVisibleFields(rows, enableRegulatorMode).map((row) => (
      <div
        key={row.label}
        style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', padding: '0.6rem', border: `1px solid var(--border)`, borderRadius: '10px' }}
      >
        <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{row.label}</div>
        <div style={{ fontWeight: 700 }}>{row.value ?? '—'}</div>
      </div>
    ))}
  </div>); };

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

export default function PaymentMethodActionConfigsPage() {
  const { locale } = useLocale();
  const { enableRegulatorMode } = useAuth();
  const [rows, setRows] = useState([]);
  const [revision, setRevision] = useState(0);
  const refreshRows = () => setRevision((value) => value + 1);
  const [accounts, setAccounts] = useState([]);
  const [viewMode, setViewMode] = useState('global');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [arrangeBy, setArrangeBy] = useState('rank');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [draft, setDraft] = useState(emptyState);
  const { options: paymentMethodNameOptions } = useCatalogCodes('paymentMethods', 'name', [...fallbackPaymentMethodNameOptions, ...CRYPTO_ASSETS], [draft.includeNames, draft.excludeNames]);
  const [selected, setSelected] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [filters, setFilters] = useState({ action: '', countryCode: '', active: '' });
  const [appliedFilters, setAppliedFilters] = useState({ action: '', countryCode: '', active: '' });
  const { options: actionCodes } = useCatalogCodes('transactionActions', 'action', TRANSACTION_ACTIONS, [
    draft.action, filters.action, appliedFilters.action, rows.map((row) => row.action)
  ]);
  const actionOptions = actionCodes.map((code) => transactionActionOption(code, locale));
  const allActions = locale === 'fr' ? 'Toutes les actions' : 'All actions';

  const typeConflicts = useMemo(
    () => draft.includeTypes.filter((type) => draft.excludeTypes.includes(type)),
    [draft.includeTypes, draft.excludeTypes]
  );
  const nameConflicts = useMemo(
    () => draft.includeNames.filter((name) => draft.excludeNames.includes(name)),
    [draft.includeNames, draft.excludeNames]
  );
  const countryCodeValid = useMemo(
    () => !draft.countryCode || /^[A-Z]{2,4}$/.test(draft.countryCode),
    [draft.countryCode]
  );

  const canSave = typeConflicts.length === 0 && nameConflicts.length === 0 && countryCodeValid;

  // The server only filters by account. Scope and filter the full set before paginating.
  useEffect(() => {
    let current = true;
    setError(null);
    setRows([]);
    if (viewMode === 'account' && !selectedAccountId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const params = new URLSearchParams();
    if (viewMode === 'account') params.set('accountId', selectedAccountId);
    api.paymentMethodActionConfigs.listAll(params).then((list) => {
      if (!current) return;
      setRows(list.filter((row) => {
        if (enableRegulatorMode !== false && isRegulatorRestrictedRecord(row)) return false;
        return viewMode === 'global' ? row.accountId == null : Number(row.accountId) === Number(selectedAccountId);
      }));
    }).catch((err) => {
      if (current) setError(err.message);
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [viewMode, selectedAccountId, revision, enableRegulatorMode]);

  useEffect(() => {
    const loadAccounts = async () => {
      try {
        const res = await api.accounts.list(new URLSearchParams({ page: '0', size: '200' }));
        const list = Array.isArray(res) ? res : res?.content || [];
        setAccounts(list || []);
      } catch {
        // soft fail for account selector
      }
    };
    loadAccounts();
  }, []);

  const columns = [
    { key: 'id', label: 'ID' },
    { key: 'action', label: 'Action', priority: 1, width: '15rem', render: (row) => row.action
      ? <span title={row.action}>{transactionActionOption(row.action, locale).name}</span>
      : allActions },
    { key: 'countryCode', label: 'Country', priority: 1, width: '6rem', render: (row) => row.countryCode || '—' },
    { key: 'rank', label: 'Rank', priority: 2 },
    { key: 'active', label: 'Active' },
    { key: 'owner', label: 'Owner', priority: 3, render: (row) => resolveOwnerLabel(row) },
    { key: 'scope', label: 'Scope', render: (row) => resolveScope(row) },
    { key: 'includeTypes', label: 'Include Types', render: (row) => formatList(row.includeTypes) },
    { key: 'excludeTypes', label: 'Exclude Types', render: (row) => formatList(row.excludeTypes) },
    { key: 'showCountrySelectorForCollection', label: 'Collection country selector', render: (row) => formatTriState(row.showCountrySelectorForCollection) },
    { key: 'showCountrySelectorForPayout', label: 'Payout country selector', render: (row) => formatTriState(row.showCountrySelectorForPayout) },
    { key: 'allowLocalMobileMoneyForUsdWallet', label: 'Local MM for USD wallet', render: (row) => formatAllowLocalMobileMoney(row.allowLocalMobileMoneyForUsdWallet) },
    { key: 'allowAdditionalFiatWallets', label: 'Additional fiat wallets', render: (row) => formatAdditionalFiatWallets(row.allowAdditionalFiatWallets) },
    { key: 'includeNames', label: 'Include Names', render: (row) => formatList(row.includeNames) },
    { key: 'excludeNames', label: 'Exclude Names', render: (row) => formatList(row.excludeNames) },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => openDetail(row)} className="btn-neutral">View</button>
          <button type="button" onClick={() => openEdit(row)} className="btn-neutral">Edit</button>
          <button type="button" onClick={() => handleQuickRank(row, 1)} className="btn-neutral">+1</button>
          <button type="button" onClick={() => handleQuickRank(row, -1)} className="btn-neutral">-1</button>
          <button type="button" onClick={() => setConfirmDelete(row)} className="btn-danger">Delete</button>
        </div>
      )
    }
  ];

  const sortedRows = useMemo(() => {
    const { action, countryCode, active } = appliedFilters;
    const arr = rows.filter((row) =>
      (!action || row.action === action) &&
      (!countryCode || row.countryCode === countryCode) &&
      (active === '' || String(row.active) === active)
    );
    if (arrangeBy === 'action') {
      const name = (row) => row.action ? transactionActionOption(row.action, locale).name : '';
      arr.sort((a, b) => name(a).localeCompare(name(b), locale));
    } else if (arrangeBy === 'country') {
      arr.sort((a, b) => (a.countryCode || '').localeCompare(b.countryCode || ''));
    } else if (arrangeBy === 'scope') {
      arr.sort((a, b) => resolveScope(a).localeCompare(resolveScope(b)));
    } else if (arrangeBy === 'active') {
      arr.sort((a, b) => Number(b.active) - Number(a.active));
    } else {
      arr.sort((a, b) => Number(b.rank || 0) - Number(a.rank || 0));
    }
    return arr;
  }, [rows, arrangeBy, appliedFilters, locale]);
  const pageSize = Math.max(1, Math.floor(size));
  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);

  const openCreate = () => {
    setDraft({
      ...emptyState,
      accountId: viewMode === 'account' ? selectedAccountId : ''
    });
    setShowCreate(true);
    setInfo(null);
    setError(null);
  };

  const openEdit = (row) => {
    setSelected(row);
    setDraft(toDraftFromRow(row));
    setShowEdit(true);
    setInfo(null);
    setError(null);
  };

  const openDetail = (row) => {
    setSelected(row);
    setShowDetail(true);
    setInfo(null);
    setError(null);
  };

  const confirmScope = () => {
    if (!draft.action) {
      const ok = window.confirm('This rule is global for all actions. Continue?');
      if (!ok) return false;
    }
    if (draft.includeTypes.length || draft.includeNames.length) {
      const ok = window.confirm('Include lists will restrict allowed payment methods. Continue?');
      if (!ok) return false;
    }
    return true;
  };

  const handleCreate = async () => {
    if (!canSave) return;
    if (viewMode === 'account' && !selectedAccountId) {
      setError('Select an account before creating an account override.');
      return;
    }
    if (!confirmScope()) return;
    setError(null);
    setInfo(null);
    try {
      const payload = toPayload({
        ...draft,
        accountId: viewMode === 'account' ? selectedAccountId : draft.accountId
      });
      await api.paymentMethodActionConfigs.create(payload);
      setInfo('Created payment method action config.');
      setShowCreate(false);
      refreshRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUpdate = async () => {
    if (!selected?.id || !canSave) return;
    if (viewMode === 'account' && !selectedAccountId) {
      setError('Select an account before updating an account override.');
      return;
    }
    if (!confirmScope()) return;
    setError(null);
    setInfo(null);
    try {
      const payload = toPayload({
        ...draft,
        accountId: viewMode === 'account' ? selectedAccountId : draft.accountId
      });
      await api.paymentMethodActionConfigs.update(selected.id, payload);
      setInfo(`Updated action config ${selected.id}.`);
      setShowEdit(false);
      refreshRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleQuickRank = async (row, delta) => {
    if (!row?.id) return;
    setError(null);
    setInfo(null);
    try {
      const nextRank = Number(row.rank || 0) + delta;
      await api.paymentMethodActionConfigs.update(row.id, toUpdatePayloadFromRow(row, { rank: nextRank }));
      setInfo(`Updated rank for ${row.id} to ${nextRank}.`);
      refreshRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete?.id) return;
    const id = confirmDelete.id;
    setError(null);
    setInfo(null);
    try {
      await api.paymentMethodActionConfigs.remove(id);
      setInfo(`Deleted action config ${id}.`);
      setConfirmDelete(null);
      refreshRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const renderActionSelect = (id, value, setValues, emptyLabel) => (
    <CatalogSelect
      id={id}
      kind="action"
      records={actionOptions}
      value={value}
      onChange={(event) => {
        const action = event.target.value;
        setValues((previous) => ({ ...previous, action }));
      }}
    >
      <option value="">{emptyLabel}</option>
      {actionOptions.map((option) => (
        <option key={option.value} value={option.value}>{option.name}</option>
      ))}
    </CatalogSelect>
  );

  const renderForm = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
        {viewMode === 'account'
          ? `Rule target: Account #${selectedAccountId || draft.accountId || '—'} (custom override)`
          : 'Rule target: Global default'}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <label htmlFor="action">Action</label>
          {renderActionSelect('action', draft.action, setDraft, locale === 'fr' ? 'Global (toutes les actions)' : 'Global (all actions)')}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <label htmlFor="countryCode">Country Code</label>
          <input
            id="countryCode"
            placeholder="CD"
            value={draft.countryCode}
            onChange={(e) => setDraft((p) => ({ ...p, countryCode: e.target.value.toUpperCase() }))}
          />
          <div style={{ fontSize: '12px', color: countryCodeValid ? 'var(--muted)' : 'var(--danger)' }}>
            {countryCodeValid ? 'Optional. 2-4 uppercase letters.' : 'Invalid country code.'}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <label htmlFor="rank">Rank</label>
          <input id="rank" type="number" value={draft.rank} onChange={(e) => setDraft((p) => ({ ...p, rank: e.target.value }))} />
          <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Higher rank is evaluated first.</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <input id="active" type="checkbox" checked={draft.active} onChange={(e) => setDraft((p) => ({ ...p, active: e.target.checked }))} />
          <label htmlFor="active">Active</label>
        </div>
      </div>

      <MultiSelect
        label="Include Types"
        options={paymentMethodTypeOptions}
        values={draft.includeTypes}
        onChange={(values) => setDraft((p) => ({ ...p, includeTypes: values }))}
        helperText={draft.includeTypes.length ? 'Only these types will be allowed.' : 'Leave empty for no type restriction.'}
      />
      <MultiSelect
        label="Exclude Types"
        options={paymentMethodTypeOptions}
        values={draft.excludeTypes}
        onChange={(values) => setDraft((p) => ({ ...p, excludeTypes: values }))}
        helperText="Excluded types are always removed."
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '0.75rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <label htmlFor="showCountrySelectorForCollection">Show country selector for collection</label>
          <PresentationSelect
            id="showCountrySelectorForCollection"
            value={draft.showCountrySelectorForCollection}
            onChange={(e) => setDraft((p) => ({ ...p, showCountrySelectorForCollection: e.target.value }))}
          >
            <option value="">Unset - backend default (hide)</option>
            <option value="true">Force show</option>
            <option value="false">Force hide</option>
          </PresentationSelect>
          <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Unset sends null and lets broader/default rules apply.</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <label htmlFor="showCountrySelectorForPayout">Show country selector for payout</label>
          <PresentationSelect
            id="showCountrySelectorForPayout"
            value={draft.showCountrySelectorForPayout}
            onChange={(e) => setDraft((p) => ({ ...p, showCountrySelectorForPayout: e.target.value }))}
          >
            <option value="">Unset - backend default (show)</option>
            <option value="true">Force show</option>
            <option value="false">Force hide</option>
          </PresentationSelect>
          <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Unset sends null and lets broader/default rules apply.</div>
        </div>
        <NonRegulatorContent><div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <label htmlFor="allowLocalMobileMoneyForUsdWallet">Allow local mobile money for USD wallet</label>
          <PresentationSelect
            id="allowLocalMobileMoneyForUsdWallet"
            value={draft.allowLocalMobileMoneyForUsdWallet}
            onChange={(e) => setDraft((p) => ({ ...p, allowLocalMobileMoneyForUsdWallet: e.target.value }))}
          >
            <option value="">Default - enabled</option>
            <option value="true">Enabled</option>
            <option value="false">Disabled</option>
          </PresentationSelect>
          <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
            Applies to USD wallet FUND_WALLET and WITHDRAW_FROM_WALLET mobile money lookups. Disabled hides local mobile money when USD rails exist.
          </div>
        </div></NonRegulatorContent>
        <NonRegulatorContent><div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <label htmlFor="allowAdditionalFiatWallets">Allow additional fiat wallets</label>
          <PresentationSelect
            id="allowAdditionalFiatWallets"
            value={draft.allowAdditionalFiatWallets}
            onChange={(e) => setDraft((p) => ({ ...p, allowAdditionalFiatWallets: e.target.value }))}
          >
            <option value="">Automatic - backend behavior</option>
            <option value="true">Enabled</option>
            <option value="false">Disabled</option>
          </PresentationSelect>
          <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
            Enabled lets clients show expanded fiat wallet balance methods. Disabled restricts clients to the active/default wallet balance method.
          </div>
        </div></NonRegulatorContent>
      </div>
      {typeConflicts.length ? (
        <div style={{ color: 'var(--danger)', fontSize: '12px' }}>
          Include/exclude types conflict: {typeConflicts.join(', ')}
        </div>
      ) : null}

      <MultiSelect
        label="Include Names"
        options={paymentMethodNameOptions}
        values={draft.includeNames}
        onChange={(values) => setDraft((p) => ({ ...p, includeNames: values }))}
        helperText={draft.includeNames.length ? 'Only these names will be allowed.' : 'Leave empty for no name restriction.'}
      />
      <MultiSelect
        label="Exclude Names"
        options={paymentMethodNameOptions}
        values={draft.excludeNames}
        onChange={(values) => setDraft((p) => ({ ...p, excludeNames: values }))}
        helperText="Excluded names are always removed."
      />
      {nameConflicts.length ? (
        <div style={{ color: 'var(--danger)', fontSize: '12px' }}>
          Include/exclude names conflict: {nameConflicts.join(', ')}
        </div>
      ) : null}
    </div>
  );

  const applyFilters = () => {
    setAppliedFilters({
      action: filters.action,
      countryCode: filters.countryCode ? filters.countryCode.toUpperCase() : '',
      active: filters.active
    });
    setPage(0);
  };

  const resetFilters = () => {
    const cleared = { action: '', countryCode: '', active: '' };
    setFilters(cleared);
    setAppliedFilters(cleared);
    setPage(0);
  };

  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (appliedFilters.action) chips.push({ key: 'action', label: `Action: ${transactionActionOption(appliedFilters.action, locale).name}` });
    if (appliedFilters.countryCode) chips.push({ key: 'countryCode', label: `Country: ${appliedFilters.countryCode}` });
    if (appliedFilters.active !== '') chips.push({ key: 'active', label: `Active: ${appliedFilters.active === 'true' ? 'Yes' : 'No'}` });
    return chips;
  }, [appliedFilters, locale]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ fontWeight: 800, fontSize: '20px' }}>Payment Method Action Configs</div>
          <div style={{ color: 'var(--muted)' }}>Control which payment methods are available per action and country.</div>
        </div>
        <Link href="/dashboard/payments" style={{ padding: '0.55rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border)', textDecoration: 'none', color: 'var(--text)' }}>
          ← Payments hub
        </Link>
      </div>

      <div className="card" style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            className={viewMode === 'global' ? 'btn-primary' : 'btn-neutral'}
            onClick={() => {
              setViewMode('global');
              setPage(0);
            }}
          >
            Global Rules
          </button>
          <button
            type="button"
            className={viewMode === 'account' ? 'btn-primary' : 'btn-neutral'}
            onClick={() => {
              setViewMode('account');
              setPage(0);
            }}
          >
            Account Overrides
          </button>
        </div>
        <div>
          <label htmlFor="page">Page</label>
          <input id="page" type="number" min={0} max={totalPages - 1} value={currentPage} onChange={(e) => setPage(Math.max(0, Math.floor(Number(e.target.value))))} />
        </div>
        <div>
          <label htmlFor="size">Size</label>
          <input id="size" type="number" min={1} value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0); }} />
        </div>
        <div>
          <label htmlFor="arrangeBy">Arrange by</label>
          <PresentationSelect id="arrangeBy" value={arrangeBy} onChange={(e) => setArrangeBy(e.target.value)}>
            <option value="rank">Rank</option>
            <option value="action">Action</option>
            <option value="country">Country</option>
            <option value="scope">Scope</option>
            <option value="active">Active</option>
          </PresentationSelect>
        </div>
        <button type="button" className="btn-neutral" onClick={refreshRows} disabled={loading || (viewMode === 'account' && !selectedAccountId)}>Refresh</button>
        <button type="button" className="btn-primary" onClick={openCreate} disabled={viewMode === 'account' && !selectedAccountId}>Add rule</button>
      </div>

      {viewMode === 'account' ? (
        <div className="card" style={{ display: 'grid', gap: '0.75rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '0.75rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="selectedAccountId">Account</label>
              <PresentationSelect
                id="selectedAccountId"
                value={selectedAccountId}
                onChange={(e) => {
                  setSelectedAccountId(e.target.value);
                  setPage(0);
                }}
              >
                <option value="">Select account</option>
                {accounts.map((account) => (
                  <option data-regulator-restricted={isRegulatorRestrictedRecord(account)} key={account.id || account.accountId} value={account.id || account.accountId}>
                    #{account.id || account.accountId}
                    {account.username ? ` - ${account.username}` : account.fullName ? ` - ${account.fullName}` : ''}
                  </option>
                ))}
              </PresentationSelect>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="selectedAccountIdManual">Or Account ID (manual)</label>
              <input
                id="selectedAccountIdManual"
                type="number"
                min={1}
                value={selectedAccountId}
                onChange={(e) => {
                  setSelectedAccountId(e.target.value);
                  setPage(0);
                }}
                placeholder="123"
              />
            </div>
          </div>
          {selectedAccountId ? loading || error ? null : (
            <div
              style={{
                border: '1px solid var(--border)',
                borderRadius: '10px',
                padding: '0.75rem',
                background: rows.length ? '#ecfdf3' : '#eff6ff',
                color: rows.length ? '#166534' : '#1d4ed8',
                fontWeight: 700
              }}
            >
              {rows.length ? 'Custom rules active for this account' : 'Using global defaults'}
            </div>
          ) : (
            <div style={{ color: 'var(--muted)' }}>Select an account to view or manage overrides.</div>
          )}
        </div>
      ) : (
        <div className="card" style={{ color: 'var(--muted)' }}>
          Showing global defaults (`accountId = null`).
        </div>
      )}

      <div className="card">
        <details className="filter-section"><summary>Filters</summary>
          <div className="filter-section__body" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="filterAction">Action</label>
            {renderActionSelect('filterAction', filters.action, setFilters, allActions)}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="filterCountry">Country Code</label>
            <input
              id="filterCountry"
              placeholder="CD"
              value={filters.countryCode}
              onChange={(e) => setFilters((p) => ({ ...p, countryCode: e.target.value.toUpperCase() }))}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="filterActive">Active</label>
            <PresentationSelect
              id="filterActive"
              value={filters.active}
              onChange={(e) => setFilters((p) => ({ ...p, active: e.target.value }))}
            >
              <option value="">All</option>
              <option value="true">Yes</option>
              <option value="false">No</option>
            </PresentationSelect>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.5rem' }}>
            <button type="button" className="btn-neutral" onClick={applyFilters}>Apply</button>
            <button type="button" className="btn-neutral" onClick={resetFilters}>Reset</button>
          </div>
        </div>
        {activeFilterChips.length ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {activeFilterChips.map((chip) => (
              <span
                key={chip.key}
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
                {chip.label}
              </span>
            ))}
          </div>
        ) : null}

          </div>
        </details>
      </div>

      {error ? <div className="card" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>{error}</div> : null}
      {info ? <div className="card" style={{ borderColor: 'var(--success)', color: 'var(--success)' }}>{info}</div> : null}

      <DataTable
        columns={columns}
        rows={sortedRows.slice(currentPage * pageSize, (currentPage + 1) * pageSize)}
        page={currentPage} pageSize={pageSize} onPageChange={setPage}
        totalPages={totalPages} totalElements={sortedRows.length} canNext={currentPage + 1 < totalPages}
        emptyLabel={loading ? 'Loading action configs…' : viewMode === 'account' && !selectedAccountId ? 'Select an account to view overrides' : 'No action configs found'}
      />

      {showCreate ? (
        <Modal title="Add action config" onClose={() => setShowCreate(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
            {renderForm()}
            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
              <button type="button" className="btn-neutral" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="button" className="btn-primary" onClick={handleCreate} disabled={!canSave}>Save</button>
            </div>
          </div>
        </Modal>
      ) : null}

      {showEdit ? (
        <Modal title={`Edit action config ${selected?.id}`} onClose={() => setShowEdit(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
            {renderForm()}
            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
              <button type="button" className="btn-neutral" onClick={() => setShowEdit(false)}>Cancel</button>
              <button type="button" className="btn-primary" onClick={handleUpdate} disabled={!canSave}>Save changes</button>
            </div>
          </div>
        </Modal>
      ) : null}

      {showDetail ? (
        <Modal title={`Action config ${selected?.id}`} onClose={() => setShowDetail(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
            <DetailGrid
              rows={[
                { label: 'Owner', value: resolveOwnerLabel(selected || {}) },
                { label: 'Scope', value: resolveScope(selected || {}) },
                { label: 'Action', value: selected?.action || '—' },
                { label: 'Country', value: selected?.countryCode || '—' },
                { label: 'Include Types', value: formatList(selected?.includeTypes) },
                { label: 'Exclude Types', value: formatList(selected?.excludeTypes) },
                { label: 'Collection country selector', value: formatTriState(selected?.showCountrySelectorForCollection) },
                { label: 'Payout country selector', value: formatTriState(selected?.showCountrySelectorForPayout) },
                { label: 'Local mobile money for USD wallet', value: formatAllowLocalMobileMoney(selected?.allowLocalMobileMoneyForUsdWallet) },
                { label: 'Additional fiat wallets', value: formatAdditionalFiatWallets(selected?.allowAdditionalFiatWallets) },
                { label: 'Include Names', value: formatList(selected?.includeNames) },
                { label: 'Exclude Names', value: formatList(selected?.excludeNames) },
                { label: 'Rank', value: selected?.rank ?? '—' },
                { label: 'Active', value: selected?.active ? 'Yes' : 'No' }
              ]}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn-neutral" onClick={() => setShowDetail(false)}>Close</button>
            </div>
          </div>
        </Modal>
      ) : null}

      {confirmDelete ? (
        <Modal title="Delete action config" onClose={() => setConfirmDelete(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
            <div>
              Delete action config <strong>{confirmDelete.id}</strong>? This cannot be undone.
            </div>
            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
              <button type="button" className="btn-neutral" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button type="button" className="btn-danger" onClick={handleDelete}>Delete</button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
