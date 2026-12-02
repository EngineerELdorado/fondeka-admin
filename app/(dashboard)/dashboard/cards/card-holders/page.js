'use client';

import { PresentationSelect, NonRegulatorContent, PresentationLink as Link } from '@/components/RegulatorPresentation';

import { regulatorVisibleFields, isRegulatorRestrictedRecord } from '@/lib/regulator-presentation';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { DataTable } from '@/components/DataTable';
import { useAuth } from '@/contexts/AuthContext';

const emptyState = { internalReference: '', externalReference: '', accountId: '', verified: false, metaData: '' };
const emptyFilters = { accountReference: '', email: '', phoneNumber: '' };
const cardStatusOptions = ['IN_PREPARATION', 'ACTIVE', 'FAILED', 'BLOCKED_BY_USER', 'BLOCKED_BY_ADMIN', 'BLOCKED_BY_PROVIDER'];
const emptyReconcileDraft = {
  internalReference: '',
  name: '',
  externalReference: '',
  status: 'ACTIVE',
  last4: '',
  issued: true,
  cardProductCardProviderId: ''
};
const emptyIssueDraft = {
  accountMode: 'id',
  accountId: '',
  accountReference: '',
  accountEmail: '',
  fiatWalletId: '',
  cardProductId: '',
  cardProductCardProviderId: '',
  chargeAccount: false,
  internalFeeAmount: '',
  commissionAmount: '',
  grossAmount: ''
};

const toPayload = (state) => ({
  internalReference: state.internalReference,
  externalReference: state.externalReference || null,
  accountId: Number(state.accountId) || 0,
  verified: Boolean(state.verified),
  metaData: state.metaData || null
});

const Modal = ({ title, onClose, children }) => (
  <div className="modal-backdrop">
    <div className="modal-surface">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontWeight: 800 }}>{title}</div>
        <button type="button" onClick={onClose} style={{ border: 'none', background: 'transparent', fontSize: '18px', cursor: 'pointer', color: 'var(--text)' }}>×</button>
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

const normalizeProviderName = (value) => String(value || '').trim().toUpperCase();

const providerProfileName = (profile) =>
  normalizeProviderName(profile?.cardProviderName || profile?.providerName || profile?.cardProvider?.cardProviderName || profile?.cardProvider?.name);

const getProviderProfiles = (holder) => {
  const profiles = holder?.providerProfiles || holder?.cardHolderProviderProfiles || holder?.cardProviderProfiles;
  return Array.isArray(profiles) ? profiles : [];
};

const providerValue = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  return String(value);
};

const formatEnum = (value) => {
  const text = String(value || '').trim();
  if (!text) return '—';
  return text
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
};

const providerBool = (value) => {
  if (value === null || value === undefined) return '—';
  return value ? 'Yes' : 'No';
};

const buildProviderProfileRows = (holder) => {
  const profiles = getProviderProfiles(holder);
  return profiles.map((profile) => {
    const providerId = profile?.cardProviderId ?? profile?.providerId;
    const provider = providerProfileName(profile) || providerValue(providerId);
    return {
      provider,
      cardProviderId: providerId,
      id: profile?.id,
      reference: providerValue(profile?.externalReference),
      status: providerValue(profile?.status),
      verified: providerBool(profile?.verified)
    };
  });
};

const ProviderProfilesPanel = ({ holder, canReset = false, onResetProvider, resetLoading = false }) => {
  const profileRows = buildProviderProfileRows(holder);

  return (
    <div style={{ display: 'grid', gap: '0.65rem', marginTop: '0.75rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontWeight: 800 }}>Provider profiles</div>
          <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
            Provider references are isolated. Do not copy BridgeCard references into SUDO profiles, or SUDO references into BridgeCard profiles.
          </div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '0.65rem' }}>
        {profileRows.map((profile) => (
          <div key={profile.id || `${profile.provider}-${profile.cardProviderId}`} style={{ border: `1px solid var(--border)`, borderRadius: '12px', padding: '0.75rem', display: 'grid', gap: '0.45rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
              <div style={{ fontWeight: 800 }}>{profile.provider}</div>
              <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <span style={{ fontSize: '12px', color: '#15803d', fontWeight: 700 }}>
                  Profile found
                </span>
                {canReset && profile.cardProviderId !== null && profile.cardProviderId !== undefined && (
                  <button
                    type="button"
                    className="btn-danger btn-sm"
                    onClick={() => onResetProvider(profile)}
                    disabled={resetLoading}
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
            <div style={{ display: 'grid', gap: '0.25rem', fontSize: '12px', color: 'var(--muted)' }}>
              <div>Provider ID: <span style={{ color: 'var(--text)', fontWeight: 700 }}>{providerValue(profile.cardProviderId)}</span></div>
              <div>Reference: <span style={{ color: 'var(--text)', fontWeight: 700 }}>{profile.reference}</span></div>
              <div>Status: <span style={{ color: 'var(--text)', fontWeight: 700 }}>{profile.status}</span></div>
              <div>Verified: <span style={{ color: 'var(--text)', fontWeight: 700 }}>{profile.verified}</span></div>
            </div>
          </div>
        ))}
      </div>
      {!getProviderProfiles(holder).length && (
        <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
          No provider-specific profiles returned. Legacy/common holder data is shown above.
        </div>
      )}
    </div>
  );
};

const providerProfilesSummary = (holder) => {
  const profiles = getProviderProfiles(holder);
  if (!profiles.length) return '—';
  return profiles
    .map((profile) => {
      const providerId = profile?.cardProviderId ?? profile?.providerId ?? '—';
      const name = providerProfileName(profile) || `Provider ${providerId}`;
      const verified = profile?.verified === null || profile?.verified === undefined ? null : profile.verified ? 'verified' : 'unverified';
      const status = providerValue(profile?.status);
      return [name, verified, status !== '—' ? status : null].filter(Boolean).join(' • ');
    })
    .join(', ');
};

const mappingOptionLabel = (mapping) => {
  const product =
    mapping?.cardBrandName ||
    mapping?.cardProductName ||
    mapping?.productName ||
    mapping?.cardProduct?.cardBrandName ||
    mapping?.cardProduct?.name ||
    `Product #${mapping?.cardProductId ?? '—'}`;
  const provider =
    mapping?.cardProviderName ||
    mapping?.providerName ||
    mapping?.cardProvider?.cardProviderName ||
    mapping?.cardProvider?.name ||
    `Provider #${mapping?.cardProviderId ?? '—'}`;
  const currency = mapping?.currency ? ` • ${mapping.currency}` : '';
  return `${product} → ${provider}${currency} (#${mapping?.id ?? '—'})`;
};

const normalizeFiatWallets = (res) => {
  if (Array.isArray(res)) return res;
  return res?.content || res?.wallets || res?.fiatWallets || [];
};

const fiatWalletIdOf = (wallet) => wallet?.fiatWalletId ?? wallet?.walletId ?? wallet?.id;

const fiatWalletLabel = (wallet) => {
  const id = fiatWalletIdOf(wallet);
  const currency = wallet?.currency || wallet?.walletCurrency || wallet?.fiatCurrency;
  const balance = wallet?.availableBalance ?? wallet?.balance ?? wallet?.currentBalance;
  const name = wallet?.name || wallet?.displayName || wallet?.label || (id ? `Wallet #${id}` : 'Wallet');
  return [name, currency, balance !== null && balance !== undefined ? balance : null].filter(Boolean).join(' • ');
};

export default function CardHoldersPage() {
  const { session } = useAuth();
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [filters, setFilters] = useState(emptyFilters);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [draft, setDraft] = useState(emptyState);
  const [selected, setSelected] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [confirmProviderReset, setConfirmProviderReset] = useState(null);
  const [resetLoading, setResetLoading] = useState(false);
  const [showReconcile, setShowReconcile] = useState(false);
  const [showIssue, setShowIssue] = useState(false);
  const [reconcileDraft, setReconcileDraft] = useState(emptyReconcileDraft);
  const [issueDraft, setIssueDraft] = useState(emptyIssueDraft);
  const [reconcileLoading, setReconcileLoading] = useState(false);
  const [issueLoading, setIssueLoading] = useState(false);
  const [mappingOptions, setMappingOptions] = useState([]);
  const [mappingLoading, setMappingLoading] = useState(false);
  const [issueFiatWallets, setIssueFiatWallets] = useState([]);
  const [issueFiatWalletsLoading, setIssueFiatWalletsLoading] = useState(false);
  const [issueFiatWalletsError, setIssueFiatWalletsError] = useState(null);

  const isSuperAdmin = useMemo(() => {
    const payload = session?.tokens?.idToken?.payload || session?.tokens?.accessToken?.payload;
    const role = payload?.role || payload?.['custom:role'];
    if (role && String(role).toUpperCase() === 'SUPER_ADMIN') return true;
    const groups = payload?.['cognito:groups'] || payload?.groups;
    if (Array.isArray(groups)) {
      return groups.some((group) => String(group).toUpperCase() === 'SUPER_ADMIN');
    }
    if (typeof groups === 'string') {
      return groups.split(',').some((group) => String(group).trim().toUpperCase() === 'SUPER_ADMIN');
    }
    return false;
  }, [session]);

  const fetchRows = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('size', String(size));
      Object.entries(filters).forEach(([key, value]) => {
        if (value === '' || value === null || value === undefined) return;
        params.set(key, String(value));
      });
      const res = await api.cardHolders.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      setRows(list || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRows();
  }, [page, size, filters]); // eslint-disable-line react-hooks/exhaustive-deps

  const columns = useMemo(() => [
    { key: 'id', label: 'ID' },
    { key: 'internalReference', label: 'Internal ref' },
    { key: 'userName', label: 'User name' },
    { key: 'userEmail', label: 'User email' },
    { key: 'accountId', label: 'Account ID' },
    { key: 'providerProfiles', label: 'Provider state', render: (row) => providerProfilesSummary(row) },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => openDetail(row)} className="btn-neutral">View</button>
          <button type="button" onClick={() => openEdit(row)} className="btn-neutral">Edit</button>
          <button type="button" onClick={() => setConfirmDelete(row)} className="btn-danger">Delete</button>
        </div>
      )
    }
  ], []);

  const openCreate = () => {
    setDraft(emptyState);
    setShowCreate(true);
    setInfo(null);
    setError(null);
  };

  const openEdit = (row) => {
    setSelected(row);
    setDraft({
      internalReference: row.internalReference ?? '',
      externalReference: row.externalReference ?? '',
      accountId: row.accountId ?? '',
      verified: Boolean(row.verified),
      metaData: row.metaData ?? ''
    });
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

  const loadCardProductProviderMappings = async () => {
    setMappingLoading(true);
    try {
      const res = await api.cardProductCardProviders.list(new URLSearchParams({ page: '0', size: '200' }));
      const list = Array.isArray(res) ? res : res?.content || [];
      setMappingOptions(list || []);
    } catch {
      setMappingOptions([]);
    } finally {
      setMappingLoading(false);
    }
  };

  const loadIssueFiatWallets = async (accountId) => {
    const normalizedAccountId = Number(accountId);
    if (!Number.isInteger(normalizedAccountId) || normalizedAccountId <= 0) {
      setIssueFiatWallets([]);
      setIssueFiatWalletsError(null);
      return;
    }
    setIssueFiatWalletsLoading(true);
    setIssueFiatWalletsError(null);
    try {
      const res = await api.accounts.getFiatWallets(normalizedAccountId);
      setIssueFiatWallets(normalizeFiatWallets(res));
    } catch (err) {
      setIssueFiatWallets([]);
      setIssueFiatWalletsError(err?.message || 'Failed to load fiat wallets.');
    } finally {
      setIssueFiatWalletsLoading(false);
    }
  };

  useEffect(() => {
    if (!showIssue || issueDraft.accountMode !== 'id') {
      setIssueFiatWallets([]);
      setIssueFiatWalletsError(null);
      setIssueDraft((prev) => (prev.fiatWalletId ? { ...prev, fiatWalletId: '' } : prev));
      return;
    }
    const accountId = Number(issueDraft.accountId);
    if (!Number.isInteger(accountId) || accountId <= 0) {
      setIssueFiatWallets([]);
      setIssueFiatWalletsError(null);
      setIssueDraft((prev) => (prev.fiatWalletId ? { ...prev, fiatWalletId: '' } : prev));
      return;
    }
    loadIssueFiatWallets(accountId);
  }, [showIssue, issueDraft.accountMode, issueDraft.accountId]); // eslint-disable-line react-hooks/exhaustive-deps

  const openReconcile = async (row) => {
    if (!row?.id) return;
    const nextName = String(row?.userName || '').trim();
    const nextInternalRef = String(row?.internalReference || '').trim();
    setReconcileDraft({
      ...emptyReconcileDraft,
      internalReference: nextInternalRef ? `${nextInternalRef}-CARD` : '',
      name: nextName ? `${nextName} Card` : ''
    });
    setShowReconcile(true);
    await loadCardProductProviderMappings();
  };

  const openIssue = async (row) => {
    if (!row?.id) return;
    setIssueDraft({
      ...emptyIssueDraft,
      accountMode: row.accountId ? 'id' : row.accountReference ? 'reference' : row.userEmail ? 'email' : 'id',
      accountId: row.accountId ? String(row.accountId) : '',
      accountReference: row.accountReference || '',
      accountEmail: row.userEmail || ''
    });
    setShowIssue(true);
    await loadCardProductProviderMappings();
  };

  const handleCreate = async () => {
    setError(null);
    setInfo(null);
    try {
      await api.cardHolders.create(toPayload(draft));
      setInfo('Created card holder.');
      setShowCreate(false);
      fetchRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUpdate = async () => {
    if (!selected?.id) return;
    setError(null);
    setInfo(null);
    try {
      await api.cardHolders.update(selected.id, toPayload(draft));
      setInfo(`Updated card holder ${selected.id}.`);
      setShowEdit(false);
      fetchRows();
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
      await api.cardHolders.remove(id);
      setInfo(`Deleted card holder ${id}.`);
      setConfirmDelete(null);
      fetchRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleProviderReset = async () => {
    if (!selected?.id || confirmProviderReset?.cardProviderId === null || confirmProviderReset?.cardProviderId === undefined) return;
    const holderId = selected.id;
    const providerId = confirmProviderReset.cardProviderId;
    setError(null);
    setInfo(null);
    setResetLoading(true);
    try {
      const res = await api.cardHolders.resetProvider(holderId, providerId);
      if (res) {
        setSelected(res);
        setRows((prev) => prev.map((row) => (row.id === holderId ? res : row)));
      }
      setInfo(`Reset ${confirmProviderReset.provider || `provider ${providerId}`} profile for card holder ${holderId}.`);
      setConfirmProviderReset(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setResetLoading(false);
    }
  };

  const handleReconcile = async () => {
    if (!selected?.id) return;
    const internalReference = String(reconcileDraft.internalReference || '').trim();
    const name = String(reconcileDraft.name || '').trim();
    const status = String(reconcileDraft.status || '').trim();
    const cardProductCardProviderId = Number(reconcileDraft.cardProductCardProviderId);
    if (!internalReference) {
      setError('Internal reference is required.');
      return;
    }
    if (!name) {
      setError('Card name is required.');
      return;
    }
    if (!status) {
      setError('Status is required.');
      return;
    }
    if (!Number.isInteger(cardProductCardProviderId) || cardProductCardProviderId <= 0) {
      setError('Select a valid product/provider mapping.');
      return;
    }
    setError(null);
    setInfo(null);
    setReconcileLoading(true);
    try {
      const payload = {
        internalReference,
        name,
        externalReference: String(reconcileDraft.externalReference || '').trim() || null,
        status,
        last4: String(reconcileDraft.last4 || '').trim() || null,
        cardHolderId: Number(selected.id),
        issued: Boolean(reconcileDraft.issued),
        cardProductCardProviderId
      };
      const res = await api.cards.reconcile(payload);
      setShowReconcile(false);
      const statusDetails = [
        res?.status ? `Status: ${res.status}` : null,
        res?.previousStatus ? `Previous: ${res.previousStatus}` : null,
        res?.blockReason ? `Reason: ${formatEnum(res.blockReason)}` : null
      ].filter(Boolean);
      setInfo(`Card reconciled locally (ID: ${res?.id ?? 'new'}).${statusDetails.length ? ` ${statusDetails.join(' • ')}.` : ''}`);
    } catch (err) {
      setError(err?.message || 'Failed to reconcile card.');
    } finally {
      setReconcileLoading(false);
    }
  };

  const validateIssueDraft = (state) => {
    const mode = String(state.accountMode || 'id');
    if (mode === 'id') {
      if (!Number.isInteger(Number(state.accountId)) || Number(state.accountId) <= 0) return 'Account ID is required.';
    } else if (mode === 'reference') {
      if (!String(state.accountReference || '').trim()) return 'Account reference is required.';
    } else if (mode === 'email') {
      const email = String(state.accountEmail || '').trim();
      if (!email) return 'Account email is required.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Account email format is invalid.';
    }
    if (!Number.isInteger(Number(state.cardProductId)) || Number(state.cardProductId) <= 0) return 'Card product id is required.';
    if (state.fiatWalletId !== '' && (!Number.isInteger(Number(state.fiatWalletId)) || Number(state.fiatWalletId) <= 0)) {
      return 'Fiat wallet selection is invalid.';
    }
    const optionalMoneyFields = [
      { key: 'internalFeeAmount', value: state.internalFeeAmount },
      { key: 'commissionAmount', value: state.commissionAmount },
      { key: 'grossAmount', value: state.grossAmount }
    ];
    for (const field of optionalMoneyFields) {
      if (field.value === '' || field.value === null || field.value === undefined) continue;
      if (!Number.isFinite(Number(field.value)) || Number(field.value) < 0) {
        return `${field.key} must be a non-negative number.`;
      }
    }
    return null;
  };

  const toIssuePayload = (state) => {
    const payload = {
      cardProductId: Number(state.cardProductId),
      chargeAccount: Boolean(state.chargeAccount)
    };
    if (Number.isInteger(Number(state.cardProductCardProviderId)) && Number(state.cardProductCardProviderId) > 0) {
      payload.cardProductCardProviderId = Number(state.cardProductCardProviderId);
    }
    if (state.accountMode === 'id') payload.accountId = Number(state.accountId);
    if (Number.isInteger(Number(state.fiatWalletId)) && Number(state.fiatWalletId) > 0) {
      payload.fiatWalletId = Number(state.fiatWalletId);
    }
    if (state.accountMode === 'reference') payload.accountReference = String(state.accountReference).trim();
    if (state.accountMode === 'email') payload.accountEmail = String(state.accountEmail).trim();
    if (state.internalFeeAmount !== '') payload.internalFeeAmount = Number(state.internalFeeAmount);
    if (state.commissionAmount !== '') payload.commissionAmount = Number(state.commissionAmount);
    if (state.grossAmount !== '') payload.grossAmount = Number(state.grossAmount);
    return payload;
  };

  const handleIssue = async () => {
    const validationError = validateIssueDraft(issueDraft);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setInfo(null);
    setIssueLoading(true);
    try {
      const res = await api.cards.issue(toIssuePayload(issueDraft));
      const txId = res?.transactionId || res?.id || null;
      setShowIssue(false);
      setInfo(txId ? `Card issuance submitted. Transaction ID: ${txId}.` : 'Card issuance submitted.');
    } catch (err) {
      setError(err?.message || 'Failed to issue card.');
    } finally {
      setIssueLoading(false);
    }
  };

  const renderForm = () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="internalReference">Internal reference</label>
        <input id="internalReference" value={draft.internalReference} onChange={(e) => setDraft((p) => ({ ...p, internalReference: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="externalReference">Legacy BridgeCard reference</label>
        <input id="externalReference" value={draft.externalReference} onChange={(e) => setDraft((p) => ({ ...p, externalReference: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="accountId">Account ID</label>
        <input id="accountId" type="number" value={draft.accountId} onChange={(e) => setDraft((p) => ({ ...p, accountId: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="metaData">Metadata</label>
        <input id="metaData" value={draft.metaData} onChange={(e) => setDraft((p) => ({ ...p, metaData: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <input id="verified" type="checkbox" checked={draft.verified} onChange={(e) => setDraft((p) => ({ ...p, verified: e.target.checked }))} />
        <label htmlFor="verified">Legacy/common verified</label>
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ fontWeight: 800, fontSize: '20px' }}>Card Holders</div>
          <div style={{ color: 'var(--muted)' }}>Manage card holders tied to accounts.</div>
        </div>
        <Link href="/dashboard/cards" style={{ padding: '0.55rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border)', textDecoration: 'none', color: 'var(--text)' }}>
          ← Cards hub
        </Link>
      </div>

      <div className="card">
        <details className="filter-section"><summary>Filters</summary>
          <div className="filter-section__body" style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <div>
          <label htmlFor="page">Page</label>
          <input id="page" type="number" min={0} value={page} onChange={(e) => setPage(Number(e.target.value))} />
        </div>
        <div>
          <label htmlFor="size">Size</label>
          <input id="size" type="number" min={1} value={size} onChange={(e) => setSize(Number(e.target.value))} />
        </div>
        <div>
          <label htmlFor="accountReference">Account reference</label>
          <input
            id="accountReference"
            value={filters.accountReference}
            onChange={(e) => setFilters((p) => ({ ...p, accountReference: e.target.value }))}
            placeholder="ACC-123"
          />
        </div>
        <div>
          <label htmlFor="email">Email</label>
          <input
            id="email"
            value={filters.email}
            onChange={(e) => setFilters((p) => ({ ...p, email: e.target.value }))}
            placeholder="john@example.com"
          />
        </div>
        <div>
          <label htmlFor="phoneNumber">Phone number</label>
          <input
            id="phoneNumber"
            value={filters.phoneNumber}
            onChange={(e) => setFilters((p) => ({ ...p, phoneNumber: e.target.value }))}
            placeholder="+243"
          />
        </div>
        <button type="button" onClick={fetchRows} disabled={loading} className="btn-primary">
          {loading ? 'Loading…' : 'Refresh'}
        </button>
        <button
          type="button"
          onClick={() => {
            setFilters(emptyFilters);
            setPage(0);
          }}
          disabled={loading}
          className="btn-neutral"
        >
          Clear filters
        </button>


          </div>
        </details>
        <div className="filter-section__actions"><button type="button" onClick={openCreate} className="btn-success">
          Add card holder
        </button></div>
      </div>

      {error && <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>{error}</div>}
      {info && <div className="card" style={{ color: '#15803d', fontWeight: 700 }}>{info}</div>}

      <DataTable columns={columns} rows={rows} page={page} pageSize={size} onPageChange={setPage} emptyLabel="No card holders found" />

      {showCreate && (
        <Modal title="Add card holder" onClose={() => setShowCreate(false)}>
          {renderForm()}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setShowCreate(false)} className="btn-neutral">Cancel</button>
            <button type="button" onClick={handleCreate} className="btn-success">Create</button>
          </div>
        </Modal>
      )}

      {showEdit && (
        <Modal title={`Edit card holder ${selected?.id}`} onClose={() => setShowEdit(false)}>
          {renderForm()}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setShowEdit(false)} className="btn-neutral">Cancel</button>
            <button type="button" onClick={handleUpdate} className="btn-primary">Save</button>
          </div>
        </Modal>
      )}

      {showDetail && (
        <Modal title={`Details ${selected?.id}`} onClose={() => setShowDetail(false)}>
          <DetailGrid
            rows={[
              { label: 'ID', value: selected?.id },
              { label: 'Account ID', value: selected?.accountId },
              { label: 'User name', value: selected?.userName },
              { label: 'User email', value: selected?.userEmail }
            ]}
          />
          <ProviderProfilesPanel
            holder={selected}
            canReset={isSuperAdmin}
            onResetProvider={setConfirmProviderReset}
            resetLoading={resetLoading}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.75rem' }}>
            <button type="button" onClick={() => openIssue(selected)} className="btn-success">
              Issue card
            </button>
            <button type="button" onClick={() => openReconcile(selected)} className="btn-primary">
              Reconcile card
            </button>
          </div>
        </Modal>
      )}

      {showReconcile && (
        <Modal title={`Reconcile card for holder ${selected?.id}`} onClose={() => (!reconcileLoading ? setShowReconcile(false) : null)}>
          <div style={{ color: 'var(--muted)', marginBottom: '0.75rem' }}>
            Restore a provider-side card in local DB without creating it again at provider.
          </div>
          <DetailGrid
            rows={[
              { label: 'Card holder ID', value: selected?.id },
              { label: 'Holder internal ref', value: selected?.internalReference || '—' },
              { label: 'Holder user', value: selected?.userName || selected?.userEmail || '—' }
            ]}
          />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem', marginTop: '0.75rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="reconcileInternalReference">Internal reference *</label>
              <input
                id="reconcileInternalReference"
                value={reconcileDraft.internalReference}
                onChange={(e) => setReconcileDraft((p) => ({ ...p, internalReference: e.target.value }))}
                placeholder="CARD-LOCAL-001"
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="reconcileName">Card name *</label>
              <input
                id="reconcileName"
                value={reconcileDraft.name}
                onChange={(e) => setReconcileDraft((p) => ({ ...p, name: e.target.value }))}
                placeholder="Virtual Dollar Card"
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="reconcileExternalReference">Provider card ID (external ref)</label>
              <input
                id="reconcileExternalReference"
                value={reconcileDraft.externalReference}
                onChange={(e) => setReconcileDraft((p) => ({ ...p, externalReference: e.target.value }))}
                placeholder="bridge_card_id_if_known"
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="reconcileLast4">Last 4</label>
              <input
                id="reconcileLast4"
                maxLength={4}
                value={reconcileDraft.last4}
                onChange={(e) => setReconcileDraft((p) => ({ ...p, last4: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                placeholder="1234"
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="reconcileStatus">Status *</label>
              <PresentationSelect id="reconcileStatus" value={reconcileDraft.status} onChange={(e) => setReconcileDraft((p) => ({ ...p, status: e.target.value }))}>
                {cardStatusOptions.map((status) => (
                  <option data-regulator-restricted={isRegulatorRestrictedRecord(status)} key={status} value={status}>
                    {status}
                  </option>
                ))}
              </PresentationSelect>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="reconcileMapping">Product/provider mapping *</label>
              <PresentationSelect
                id="reconcileMapping"
                value={reconcileDraft.cardProductCardProviderId}
                onChange={(e) => setReconcileDraft((p) => ({ ...p, cardProductCardProviderId: e.target.value }))}
                disabled={mappingLoading}
              >
                <option value="">{mappingLoading ? 'Loading mappings…' : 'Select mapping'}</option>
                {mappingOptions.map((mapping) => (
                  <option data-regulator-restricted={isRegulatorRestrictedRecord(mapping)} key={mapping.id} value={mapping.id}>
                    {mappingOptionLabel(mapping)}
                  </option>
                ))}
              </PresentationSelect>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input
                id="reconcileIssued"
                type="checkbox"
                checked={reconcileDraft.issued}
                onChange={(e) => setReconcileDraft((p) => ({ ...p, issued: e.target.checked }))}
              />
              <label htmlFor="reconcileIssued">Issued</label>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.75rem' }}>
            <button type="button" onClick={() => setShowReconcile(false)} className="btn-neutral" disabled={reconcileLoading}>
              Cancel
            </button>
            <button type="button" onClick={handleReconcile} className="btn-primary" disabled={reconcileLoading}>
              {reconcileLoading ? 'Reconciling…' : 'Reconcile card'}
            </button>
          </div>
        </Modal>
      )}

      {showIssue && (
        <Modal title={`Issue card for holder ${selected?.id}`} onClose={() => (!issueLoading ? setShowIssue(false) : null)}>
          <div style={{ color: 'var(--muted)', marginBottom: '0.75rem' }}>
            Uses normal card-order flow.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="issueAccountMode">Account selector</label>
              <PresentationSelect id="issueAccountMode" value={issueDraft.accountMode} onChange={(e) => setIssueDraft((p) => ({ ...p, accountMode: e.target.value }))}>
                <option value="id">Account ID</option>
                <option value="reference">Account reference</option>
                <option value="email">Account email</option>
              </PresentationSelect>
            </div>
            {issueDraft.accountMode === 'id' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="issueAccountId">Account ID</label>
                <input id="issueAccountId" type="number" min={1} value={issueDraft.accountId} onChange={(e) => setIssueDraft((p) => ({ ...p, accountId: e.target.value }))} />
              </div>
            )}
            {issueDraft.accountMode === 'id' && (
              <NonRegulatorContent><div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="issueFiatWalletId">Fiat wallet (optional)</label>
                <PresentationSelect
                  id="issueFiatWalletId"
                  value={issueDraft.fiatWalletId}
                  onChange={(e) => setIssueDraft((p) => ({ ...p, fiatWalletId: e.target.value }))}
                  disabled={issueFiatWalletsLoading || !Number.isInteger(Number(issueDraft.accountId)) || Number(issueDraft.accountId) <= 0}
                >
                  <option value="">{issueFiatWalletsLoading ? 'Loading wallets…' : 'Use default wallet'}</option>
                  {issueFiatWallets.map((wallet) => {
                    const walletId = fiatWalletIdOf(wallet);
                    if (!walletId) return null;
                    return (
                      <option data-regulator-restricted={isRegulatorRestrictedRecord(wallet)} key={walletId} value={walletId}>
                        {fiatWalletLabel(wallet)}
                      </option>
                    );
                  })}
                </PresentationSelect>
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                  Used when charging the account balance for card issuance.
                </div>
                {issueFiatWalletsError && (
                  <div style={{ color: 'var(--danger)', fontSize: '12px' }}>{issueFiatWalletsError}</div>
                )}
              </div></NonRegulatorContent>
            )}
            {issueDraft.accountMode === 'reference' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="issueAccountReference">Account reference</label>
                <input id="issueAccountReference" value={issueDraft.accountReference} onChange={(e) => setIssueDraft((p) => ({ ...p, accountReference: e.target.value }))} />
              </div>
            )}
            {issueDraft.accountMode === 'email' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="issueAccountEmail">Account email</label>
                <input id="issueAccountEmail" type="email" value={issueDraft.accountEmail} onChange={(e) => setIssueDraft((p) => ({ ...p, accountEmail: e.target.value }))} />
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="issueMapping">Product/provider mapping (optional)</label>
              <PresentationSelect
                id="issueMapping"
                value={issueDraft.cardProductCardProviderId}
                onChange={(e) => {
                  const mappingId = e.target.value;
                  const mapping = mappingOptions.find((item) => String(item.id) === String(mappingId));
                  setIssueDraft((p) => ({
                    ...p,
                    cardProductCardProviderId: mappingId,
                    cardProductId: mapping?.cardProductId ? String(mapping.cardProductId) : p.cardProductId
                  }));
                }}
                disabled={mappingLoading}
              >
                <option value="">{mappingLoading ? 'Loading mappings…' : 'Select mapping'}</option>
                {mappingOptions.map((mapping) => (
                  <option data-regulator-restricted={isRegulatorRestrictedRecord(mapping)} key={mapping.id} value={mapping.id}>
                    {mappingOptionLabel(mapping)}
                  </option>
                ))}
              </PresentationSelect>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="issueCardProductId">Card product ID</label>
              <input id="issueCardProductId" type="number" min={1} value={issueDraft.cardProductId} onChange={(e) => setIssueDraft((p) => ({ ...p, cardProductId: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input id="issueChargeAccount" type="checkbox" checked={issueDraft.chargeAccount} onChange={(e) => setIssueDraft((p) => ({ ...p, chargeAccount: e.target.checked }))} />
              <label htmlFor="issueChargeAccount">Charge account balance</label>
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              If enabled, user is charged from FONDEKA balance. If disabled, admin-sponsored issuance.
            </div>
            <div style={{ gridColumn: '1 / -1', borderTop: '1px solid var(--border)', paddingTop: '0.6rem', color: 'var(--muted)', fontSize: '13px' }}>
              Optional transaction financial overrides (BUY_CARD)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="issueInternalFeeAmount">Internal fee amount (optional)</label>
                <input
                  id="issueInternalFeeAmount"
                  type="number"
                  min={0}
                  step="0.01"
                  value={issueDraft.internalFeeAmount}
                  onChange={(e) => setIssueDraft((p) => ({ ...p, internalFeeAmount: e.target.value }))}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="issueCommissionAmount">Commission amount (optional)</label>
                <input
                  id="issueCommissionAmount"
                  type="number"
                  min={0}
                  step="0.01"
                  value={issueDraft.commissionAmount}
                  onChange={(e) => setIssueDraft((p) => ({ ...p, commissionAmount: e.target.value }))}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="issueGrossAmount">Gross amount (optional)</label>
                <input
                  id="issueGrossAmount"
                  type="number"
                  min={0}
                  step="0.01"
                  value={issueDraft.grossAmount}
                  onChange={(e) => setIssueDraft((p) => ({ ...p, grossAmount: e.target.value }))}
                />
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.75rem' }}>
            <button type="button" onClick={() => setShowIssue(false)} className="btn-neutral" disabled={issueLoading}>
              Cancel
            </button>
            <button type="button" onClick={handleIssue} className="btn-primary" disabled={issueLoading}>
              {issueLoading ? 'Issuing…' : 'Issue card'}
            </button>
          </div>
        </Modal>
      )}

      {confirmProviderReset && (
        <Modal title={`Reset ${confirmProviderReset.provider || 'provider'} profile`} onClose={() => (!resetLoading ? setConfirmProviderReset(null) : null)}>
          <div style={{ color: 'var(--muted)' }}>
            Reset only the {confirmProviderReset.provider || `provider ${confirmProviderReset.cardProviderId}`} profile for card holder <strong>{selected?.internalReference || selected?.id}</strong>?
            {' '}This clears the provider reference, verification, status, linked transaction, and metadata.
            {normalizeProviderName(confirmProviderReset.provider) === 'BRIDGECARD'
              ? ' BridgeCard also clears the legacy holder reference and verified fields.'
              : ''}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setConfirmProviderReset(null)} className="btn-neutral" disabled={resetLoading}>
              Cancel
            </button>
            <button type="button" onClick={handleProviderReset} className="btn-danger" disabled={resetLoading}>
              {resetLoading ? 'Resetting…' : 'Reset provider profile'}
            </button>
          </div>
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Confirm delete" onClose={() => setConfirmDelete(null)}>
          <div style={{ color: 'var(--muted)' }}>
            Delete card holder <strong>{confirmDelete.internalReference || confirmDelete.id}</strong>? This cannot be undone.
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setConfirmDelete(null)} className="btn-neutral">Cancel</button>
            <button type="button" onClick={handleDelete} className="btn-danger">Delete</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
