'use client';

import DateTimeFilter from '@/components/DateTimeFilter';
import { dateFilterMillis, assertDateFilterRange } from '@/lib/date-filters';

import { CountrySelect } from '@/components/CountrySelect';

import { regulatorVisibleFields } from '@/lib/regulator-presentation';

import { useAuth } from '@/contexts/AuthContext';

import { useEffect, useMemo, useState } from 'react';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { DataTable } from '@/components/DataTable';

const statusFilterOptions = ['PENDING', 'APPROVED', 'REJECTED', 'FAILED', 'PROVISIONALLY_APPROVED', 'ADDITIONAL_VERIFICATION_NEEDED', 'EXPIRED'];
const statusDecisionOptions = ['APPROVE', 'REJECT', 'EXPIRE'];
const statusToDecision = {
  APPROVED: 'APPROVE',
  REJECTED: 'REJECT',
  FAILED: 'REJECT',
  EXPIRED: 'EXPIRE'
};

const emptyFilters = {
  status: '',
  level: '',
  country: '',
  accountRef: '',
  accountId: '',
  emailOrUsername: '',
  internalRef: '',
  externalRef: '',
  idNumber: '',
  startDate: '',
  endDate: ''
};

const emptyStatusDraft = {
  status: '',
  comments: ''
};

const emptyLevelDraft = {
  level: ''
};

const emptyEditDraft = {
  externalReference: '',
  idNumber: '',
  firstName: '',
  lastName: '',
  otherNames: '',
  fullName: '',
  dob: '',
  countryCode: '',
  city: '',
  address: '',
  postalCode: '',
  houseNo: '',
  gender: '',
  lastJobReference: '',
  docType: '',
  providerComments: '',
  status: '',
  level: '',
  issuedAt: '',
  expiresAt: '',
  docFront: '',
  docBack: '',
  selfie: ''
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

const StatusBadge = ({ value }) => {
  if (!value) return '—';
  const val = String(value).toUpperCase();
  const tone =
    val === 'APPROVED'
      ? { bg: '#ECFDF3', fg: '#15803D' }
      : val === 'PENDING'
        ? { bg: '#EFF6FF', fg: '#1D4ED8' }
        : val === 'REJECTED' || val === 'FAILED' || val === 'EXPIRED'
          ? { bg: '#FEF2F2', fg: '#B91C1C' }
          : val === 'ADDITIONAL_VERIFICATION_NEEDED'
            ? { bg: '#FFF7ED', fg: '#C2410C' }
            : val === 'PROVISIONALLY_APPROVED'
              ? { bg: '#F5F3FF', fg: '#6D28D9' }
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

const normalizeKyc = (item) => {
  if (!item) return item;
  const names = [item.firstName, item.otherNames, item.lastName].filter(Boolean).join(' ').trim();
  const userDisplay = item.fullName || names || item.username || item.email;
  return {
    ...item,
    country: item.countryName || item.country || item.countryCode,
    accountRef: item.accountRef || item.accountReference,
    emailOrUsername: item.emailOrUsername || userDisplay,
    internalRef: item.internalRef || item.internalReference,
    externalRef: item.externalRef || item.externalReference
  };
};

export default function KycsPage() {
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [pageMeta, setPageMeta] = useState({ totalElements: null, totalPages: null });
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [showDetail, setShowDetail] = useState(false);
  const [selected, setSelected] = useState(null);
  const [statusEditRow, setStatusEditRow] = useState(null);
  const [levelEditRow, setLevelEditRow] = useState(null);
  const [statusDraft, setStatusDraft] = useState(emptyStatusDraft);
  const [levelDraft, setLevelDraft] = useState(emptyLevelDraft);
  const [levelOptions, setLevelOptions] = useState([]);
  const [smileAction, setSmileAction] = useState(null);
  const [confirmSmileDelete, setConfirmSmileDelete] = useState(null);
  const [showEdit, setShowEdit] = useState(false);
  const [editDraft, setEditDraft] = useState(emptyEditDraft);
  const [editLoading, setEditLoading] = useState(false);
  const [docTypeOptions, setDocTypeOptions] = useState([]);
  const [docTypeOptionsLoading, setDocTypeOptionsLoading] = useState(false);
  const [uploadFiles, setUploadFiles] = useState({ docFront: null, docBack: null, selfie: null });
  const [uploadLoading, setUploadLoading] = useState(false);
  const [amlLoading, setAmlLoading] = useState(false);
  const [amlResult, setAmlResult] = useState(null);
  const [amlError, setAmlError] = useState(null);
  const [syncNamesLoading, setSyncNamesLoading] = useState(false);
  const [syncSmileImagesLoading, setSyncSmileImagesLoading] = useState(false);
  const [smileFraudPolicyLoading, setSmileFraudPolicyLoading] = useState(false);
  const [smileFraudPolicySaving, setSmileFraudPolicySaving] = useState(false);
  const [smileFraudPolicy, setSmileFraudPolicy] = useState({
    enabled: false,
    noFaceMatchEnabled: false,
    spoofDetectedEnabled: false,
    potentialFraudAttemptEnabled: false,
    rejectedStatus: 'PENDING'
  });
  const [zoomedDocument, setZoomedDocument] = useState(null);
  const [documentZoomScale, setDocumentZoomScale] = useState(1);
  const [documentRotation, setDocumentRotation] = useState(0);
  const router = useRouter();

  const formatDate = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const formatDateTime = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  };

  const toDateInputValue = (value) => {
    if (!value) return '';
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toISOString().slice(0, 10);
  };

  const toUtcIsoDateTime = (value) => {
    const text = String(value || '').trim();
    if (!text) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text}T00:00:00Z`;
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) return text;
    return parsed.toISOString();
  };

  const fetchRows = async () => {
    setLoading(true);
    setError(null);
    try {
      assertDateFilterRange(appliedFilters.startDate, appliedFilters.endDate);
      const params = new URLSearchParams({ page: String(page), size: String(size) });
      Object.entries(appliedFilters).forEach(([key, value]) => {
        if (value === '' || value === null || value === undefined) return;
        if (['level', 'accountId'].includes(key)) {
          const num = Number(value);
          if (!Number.isNaN(num)) params.set(key, String(num));
        } else if (['startDate', 'endDate'].includes(key)) {
          const ts = dateFilterMillis(value, { boundary: /(?:endDate|toDate|Before)$/.test(key) ? 'end' : 'start' });
          if (!Number.isNaN(ts)) params.set(key, String(ts));
        } else {
          params.set(key, String(value));
        }
      });
      const res = await api.kycs.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      const normalized = (list || []).map((item) => normalizeKyc(item));
      setRows(normalized);
      setPageMeta({
        totalElements: typeof res?.totalElements === 'number' ? res.totalElements : null,
        totalPages: typeof res?.totalPages === 'number' ? res.totalPages : null
      });
    } catch (err) {
      setError(err.message);
      setPageMeta({ totalElements: null, totalPages: null });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRows();
  }, [page, size, appliedFilters]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const fetchLevels = async () => {
      try {
        const res = await api.kycCaps.list(new URLSearchParams({ page: '0', size: '100' }));
        const list = Array.isArray(res) ? res : res?.content || [];
        setLevelOptions(list);
      } catch {
        // ignore silently
      }
    };
    fetchLevels();
  }, []);

  const loadSmileFraudPolicy = async () => {
    setSmileFraudPolicyLoading(true);
    setError(null);
    try {
      const res = await api.smileIdFraudBlacklistPolicy.get();
      setSmileFraudPolicy({
        enabled: Boolean(res?.enabled),
        noFaceMatchEnabled: Boolean(res?.noFaceMatchEnabled),
        spoofDetectedEnabled: Boolean(res?.spoofDetectedEnabled),
        potentialFraudAttemptEnabled: Boolean(res?.potentialFraudAttemptEnabled),
        rejectedStatus: ['PENDING', 'REJECTED'].includes(res?.rejectedStatus) ? res.rejectedStatus : 'PENDING'
      });
    } catch (err) {
      setError(err?.message || 'Failed to load SmileID fraud blacklist policy');
    } finally {
      setSmileFraudPolicyLoading(false);
    }
  };

  useEffect(() => {
    loadSmileFraudPolicy();
  }, []);

  const activeFilterChips = useMemo(() => {
    const chips = [];
    const add = (label, key) => chips.push({ label, key });
    Object.entries(appliedFilters).forEach(([key, value]) => {
      if (value === '' || value === null || value === undefined) return;
      switch (key) {
        case 'status':
          add(`Status: ${value}`, key);
          break;
        case 'level':
          add(`Level: ${value}`, key);
          break;
        case 'country':
          add(`Country: ${value}`, key);
          break;
        case 'accountRef':
          add(`Account ref: ${value}`, key);
          break;
        case 'accountId':
          add(`Account ID: ${value}`, key);
          break;
        case 'emailOrUsername':
          add(`Email/Username: ${value}`, key);
          break;
        case 'internalRef':
          add(`Internal ref: ${value}`, key);
          break;
        case 'externalRef':
          add(`External ref: ${value}`, key);
          break;
        case 'idNumber':
          add(`ID number: ${value}`, key);
          break;
        case 'startDate':
          add(`From: ${value}`, key);
          break;
        case 'endDate':
          add(`To: ${value}`, key);
          break;
        default:
          break;
      }
    });
    return chips;
  }, [appliedFilters]);

  const canGoPrevious = page > 0;
  const canGoNext = pageMeta.totalPages === null ? rows.length === size && rows.length > 0 : page + 1 < pageMeta.totalPages;
  const zoomInDocument = () => setDocumentZoomScale((prev) => Math.min(prev + 0.5, 3));
  const zoomOutDocument = () => setDocumentZoomScale((prev) => Math.max(prev - 0.5, 1));
  const resetDocumentView = () => {
    setDocumentZoomScale(1);
    setDocumentRotation(0);
  };
  const rotateDocumentLeft = () => setDocumentRotation((prev) => prev - 90);
  const rotateDocumentRight = () => setDocumentRotation((prev) => prev + 90);
  const openDocumentPreview = (label, url) => {
    if (!url) return;
    setZoomedDocument({ label, url });
    setDocumentZoomScale(1);
    setDocumentRotation(0);
  };
  const closeDocumentPreview = () => {
    setZoomedDocument(null);
    setDocumentZoomScale(1);
    setDocumentRotation(0);
  };

  const openKycAccount = async (row) => {
    const directAccountId = row?.accountId ?? row?.account?.id;
    if (directAccountId !== null && directAccountId !== undefined && String(directAccountId).trim() !== '') {
      router.push(`/dashboard/accounts/accounts/${encodeURIComponent(String(directAccountId).trim())}`);
      return;
    }
    const accountReference = String(row?.accountRef || row?.accountReference || '').trim();
    if (!accountReference) return;
    try {
      const params = new URLSearchParams({ page: '0', size: '1', accountReference });
      const res = await api.accounts.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      const match = list?.[0];
      const resolvedAccountId = match?.accountId ?? match?.id;
      if (resolvedAccountId === null || resolvedAccountId === undefined || String(resolvedAccountId).trim() === '') return;
      router.push(`/dashboard/accounts/accounts/${encodeURIComponent(String(resolvedAccountId).trim())}`);
    } catch {
      // ignore resolution failures silently
    }
  };

  const columns = [
    { key: 'id', label: 'ID' },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge value={row.status} />
    },
    { key: 'level', label: 'Level' },
    { key: 'country', label: 'Country' },
    {
      key: 'accountRef',
      label: 'Account ref',
      render: (row) => {
        const accountReference = row.accountRef || row.accountReference || '—';
        const hasAccountLink = Boolean(
          (row?.accountId !== null && row?.accountId !== undefined && String(row.accountId).trim() !== '') ||
            String(row?.accountRef || row?.accountReference || '').trim()
        );
        if (!hasAccountLink) return accountReference;
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <span>{accountReference}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openKycAccount(row);
              }}
              aria-label={`Open account ${accountReference}`}
              title={`Open account ${accountReference}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '24px',
                height: '24px',
                borderRadius: '999px',
                border: '1px solid var(--border)',
                background: 'transparent',
                color: 'var(--text)',
                cursor: 'pointer'
              }}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21a8 8 0 1 0-16 0" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </button>
          </span>
        );
      }
    },
    {
      key: 'emailOrUsername',
      label: 'User',
      render: (row) => row.emailOrUsername || '—'
    },
    {
      key: 'updatedAt',
      label: 'Updated',
      render: (row) => formatDateTime(row.updatedAt)
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => openDetail(row)} className="btn-neutral">
            View
          </button>
          <button
            type="button"
            onClick={() => {
              setStatusEditRow(row);
              const mappedDecision = statusToDecision[row?.status] || '';
              setStatusDraft({
                ...emptyStatusDraft,
                status: mappedDecision,
                comments: row?.comments || ''
              });
            }}
            className="btn-primary"
            style={{ background: 'linear-gradient(90deg, #10B981, #047857)', border: 'none' }}
          >
            Update status
          </button>
          <button
            type="button"
            onClick={() => {
              setLevelEditRow(row);
              setLevelDraft({
                ...emptyLevelDraft,
                level: row?.level ?? ''
              });
            }}
            className="btn-neutral"
          >
            Change level
          </button>
        </div>
      )
    }
  ];

  const openDetail = (row) => {
    setSelected(normalizeKyc(row));
    setShowDetail(true);
    setInfo(null);
    setError(null);
    setAmlResult(null);
    setAmlError(null);
  };

  const openEdit = (row) => {
    const source = normalizeKyc(row || {});
    setSelected(source);
    const sourceDocType = String(source.docType ?? source.documentType ?? source.idType ?? '').trim().toUpperCase();
    setEditDraft({
      externalReference: source.externalReference ?? source.externalRef ?? '',
      idNumber: source.idNumber ?? '',
      firstName: source.firstName ?? '',
      lastName: source.lastName ?? '',
      otherNames: source.otherNames ?? '',
      fullName: source.fullName ?? '',
      dob: toDateInputValue(source.dob),
      countryCode: source.countryCode ?? '',
      city: source.city ?? '',
      address: source.address ?? '',
      postalCode: source.postalCode ?? '',
      houseNo: source.houseNo ?? '',
      gender: source.gender ?? '',
      lastJobReference: source.lastJobReference ?? '',
      docType: sourceDocType,
      providerComments: source.providerComments ?? '',
      status: source.status ?? '',
      level: source.level ?? '',
      issuedAt: toDateInputValue(source.issuedAt),
      expiresAt: toDateInputValue(source.expiresAt),
      docFront: source.docFront ?? '',
      docBack: source.docBack ?? '',
      selfie: source.selfie ?? ''
    });
    setShowEdit(true);
    setInfo(null);
    setError(null);
    loadDocTypeOptions(source.countryCode, sourceDocType);
  };

  const loadDocTypeOptions = async (countryCodeValue, currentDocType = '') => {
    setDocTypeOptionsLoading(true);
    try {
      const params = new URLSearchParams({ active: 'true' });
      const countryCode = String(countryCodeValue || '').trim().toUpperCase();
      if (countryCode) params.set('countryCode', countryCode);
      const res = await api.kycDocumentTypes.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      const codes = Array.from(new Set(
        (list || [])
          .map((item) => String(item?.code || item?.documentType || item?.idType || '').trim().toUpperCase())
          .filter(Boolean)
      ));
      const normalizedCurrent = String(currentDocType || '').trim().toUpperCase();
      setDocTypeOptions(normalizedCurrent && !codes.includes(normalizedCurrent) ? [normalizedCurrent, ...codes] : codes);
    } catch {
      const normalizedCurrent = String(currentDocType || '').trim().toUpperCase();
      setDocTypeOptions(normalizedCurrent ? [normalizedCurrent] : []);
    } finally {
      setDocTypeOptionsLoading(false);
    }
  };

  const handleSmileOpen = (row) => {
    if (!row?.id) return;
    router.push(`/dashboard/kycs/${row.id}/smileid`);
  };

  const handleStatusUpdate = async () => {
    if (!statusEditRow?.id || !statusDraft.status) return;
    setError(null);
    setInfo(null);
    try {
      const statusPayload = { status: statusDraft.status };
      if (statusDraft.comments) statusPayload.comments = statusDraft.comments;
      await api.kycs.updateStatus(statusEditRow.id, statusPayload);
      setInfo(`KYC ${statusEditRow.id} status → ${statusDraft.status}`);
      setStatusEditRow(null);
      setStatusDraft(emptyStatusDraft);
      fetchRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleLevelUpdate = async () => {
    if (!levelEditRow?.id || levelDraft.level === '') return;
    setError(null);
    setInfo(null);
    try {
      await api.kycs.updateLevel(levelEditRow.id, { level: Number(levelDraft.level) });
      setInfo(`KYC ${levelEditRow.id} level → ${levelDraft.level}`);
      setLevelEditRow(null);
      setLevelDraft(emptyLevelDraft);
      fetchRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSmileReenroll = async (row) => {
    if (!row?.id) return;
    setError(null);
    setInfo(null);
    setSmileAction('reenroll');
    try {
      const res = await api.kycs.smileIdReenroll(row.id);
      setInfo(res?.message || `SmileID user ${res?.user_id || ''} re-enrollment enabled.`);
    } catch (err) {
      setError(err.message || 'Failed to allow SmileID re-enrollment.');
    } finally {
      setSmileAction(null);
    }
  };

  const handleSmileDelete = async () => {
    if (!confirmSmileDelete?.id) return;
    setError(null);
    setInfo(null);
    setSmileAction('delete');
    try {
      const res = await api.kycs.smileIdDelete(confirmSmileDelete.id);
      setInfo(res?.message || `SmileID user ${res?.user_id || ''} deleted.`);
      setConfirmSmileDelete(null);
    } catch (err) {
      setError(err.message || 'Failed to delete SmileID user.');
    } finally {
      setSmileAction(null);
    }
  };

  const handleSyncUserNames = async (row) => {
    const source = row || selected;
    if (!source?.id) return;
    setError(null);
    setInfo(null);
    setSyncNamesLoading(true);
    try {
      const res = await api.kycs.syncUserNames(source.id);
      const normalized = normalizeKyc(res || {});
      setSelected(normalized || null);
      setRows((prev) => prev.map((item) => (item.id === source.id ? normalized : item)));
      setInfo(`User names synced from KYC ${source.id}.`);
    } catch (err) {
      setError(err.message || 'Failed to sync user names.');
    } finally {
      setSyncNamesLoading(false);
    }
  };

  const handleSyncSmileIdImages = async (row) => {
    const source = row || selected;
    if (!source?.id) return;
    setError(null);
    setInfo(null);
    setSyncSmileImagesLoading(true);
    try {
      const res = await api.kycs.syncSmileIdImages(source.id);
      const normalized = normalizeKyc(res || {});
      setSelected(normalized || null);
      setRows((prev) => prev.map((item) => (item.id === source.id ? normalized : item)));
      setInfo(`SmileID images synced for KYC ${source.id}.`);
    } catch (err) {
      setError(err.message || 'Failed to sync SmileID images.');
    } finally {
      setSyncSmileImagesLoading(false);
    }
  };

  const runAmlCheck = async (row) => {
    const source = row || selected;
    if (!source) return;
    setAmlLoading(true);
    setAmlError(null);
    setAmlResult(null);
    try {
      let accountId = source?.accountId ?? source?.account?.id;
      if (accountId === null || accountId === undefined || String(accountId).trim() === '') {
        const accountReference = String(source?.accountRef || source?.accountReference || '').trim();
        if (!accountReference) throw new Error('No account reference found on this KYC profile.');
        const params = new URLSearchParams({ page: '0', size: '1', accountReference });
        const res = await api.accounts.list(params);
        const list = Array.isArray(res) ? res : res?.content || [];
        const match = list?.[0];
        accountId = match?.accountId ?? match?.id;
      }
      if (accountId === null || accountId === undefined || String(accountId).trim() === '') {
        throw new Error('Could not resolve account ID for AML check.');
      }
      const res = await api.accounts.checkAml(accountId);
      setAmlResult({
        blackListed: Boolean(res?.blackListed),
        message: res?.message || '',
        checkedAt: Date.now()
      });
    } catch (err) {
      let message = err?.message || 'Failed to run AML check.';
      if (err?.status === 400) {
        message = `${message} KYC must include dob, countryCode, fullName, and externalReference.`;
      } else if (err?.status === 404) {
        message = `${message} Account or KYC not found.`;
      }
      setAmlError(message);
    } finally {
      setAmlLoading(false);
    }
  };

  const handleEditSubmit = async () => {
    if (!selected?.id) return;
    setError(null);
    setInfo(null);
    setEditLoading(true);
    try {
      const payload = {};
      Object.entries(editDraft).forEach(([key, value]) => {
        if (value === '' || value === null || value === undefined) return;
        if (key === 'level') {
          const num = Number(value);
          if (!Number.isNaN(num)) payload.level = num;
          return;
        }
        if (key === 'dob' || key === 'issuedAt' || key === 'expiresAt') {
          const isoValue = toUtcIsoDateTime(value);
          if (isoValue) payload[key] = isoValue;
          return;
        }
        if (key === 'docType') {
          const normalizedDocType = String(value || '').trim().toUpperCase();
          if (normalizedDocType) {
            payload.docType = normalizedDocType;
            payload.documentType = normalizedDocType;
            payload.idType = normalizedDocType;
          }
          return;
        }
        payload[key] = value;
      });
      const res = await api.kycs.update(selected.id, payload);
      const normalized = normalizeKyc(res || {});
      setSelected(normalized || null);
      setRows((prev) => prev.map((row) => (row.id === selected.id ? normalized : row)));
      setInfo(`Updated KYC ${selected.id}.`);
      setShowEdit(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setEditLoading(false);
    }
  };

  const handleUploadBackup = async () => {
    if (!selected?.id) return;
    const hasFiles = uploadFiles.docFront || uploadFiles.docBack || uploadFiles.selfie;
    if (!hasFiles) {
      setError('Select at least one file to upload.');
      return;
    }
    setError(null);
    setInfo(null);
    setUploadLoading(true);
    try {
      const res = await api.kycs.uploadBackupDocuments(selected.id, uploadFiles);
      const normalized = normalizeKyc(res || {});
      setSelected(normalized || null);
      setRows((prev) => prev.map((row) => (row.id === selected.id ? normalized : row)));
      setInfo(`Uploaded backup documents for KYC ${selected.id}.`);
      setUploadFiles({ docFront: null, docBack: null, selfie: null });
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadLoading(false);
    }
  };

  const saveSmileFraudPolicy = async () => {
    setSmileFraudPolicySaving(true);
    setError(null);
    setInfo(null);
    try {
      await api.smileIdFraudBlacklistPolicy.update({
        enabled: Boolean(smileFraudPolicy.enabled),
        noFaceMatchEnabled: Boolean(smileFraudPolicy.noFaceMatchEnabled),
        spoofDetectedEnabled: Boolean(smileFraudPolicy.spoofDetectedEnabled),
        potentialFraudAttemptEnabled: Boolean(smileFraudPolicy.potentialFraudAttemptEnabled),
        rejectedStatus: ['PENDING', 'REJECTED'].includes(smileFraudPolicy.rejectedStatus) ? smileFraudPolicy.rejectedStatus : 'PENDING'
      });
      setInfo('SmileID fraud blacklist policy updated.');
      await loadSmileFraudPolicy();
    } catch (err) {
      setError(err?.message || 'Failed to save SmileID fraud blacklist policy');
    } finally {
      setSmileFraudPolicySaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ fontWeight: 800, fontSize: '20px' }}>KYCs</div>
          <div style={{ color: 'var(--muted)' }}>Filter, review, and decide KYCs with full context.</div>
        </div>
        <Link href="/dashboard" style={{ padding: '0.55rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border)', textDecoration: 'none', color: 'var(--text)' }}>
          ← Dashboard
        </Link>
      </div>

      <details className="card">
        <summary style={{ cursor: 'pointer', fontWeight: 800 }}>SmileID Fraud Blacklist Policy</summary>
        <div style={{ display: 'grid', gap: '0.75rem', marginTop: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              When enabled, SmileID fraud callbacks can automatically blacklist accounts based on the selected fraud reasons.
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
              When disabled, SmileID callbacks will still update KYC status, but they will not auto-blacklist accounts.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-start' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={loadSmileFraudPolicy} disabled={smileFraudPolicyLoading || smileFraudPolicySaving}>
              {smileFraudPolicyLoading ? 'Refreshing…' : 'Refresh'}
            </button>
            <button type="button" className="btn-primary btn-sm" onClick={saveSmileFraudPolicy} disabled={smileFraudPolicyLoading || smileFraudPolicySaving}>
              {smileFraudPolicySaving ? 'Saving…' : 'Save'}
            </button>
          </div>

          <div style={{ display: 'grid', gap: '0.6rem', padding: '0.75rem', border: '1px solid var(--border)', borderRadius: '12px' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700, justifyContent: 'flex-start', width: 'fit-content' }}>
              <span>Enable SmileID auto-blacklisting</span>
              <input
                type="checkbox"
                checked={smileFraudPolicy.enabled}
                onChange={(e) => setSmileFraudPolicy((prev) => ({ ...prev, enabled: e.target.checked }))}
                disabled={smileFraudPolicyLoading || smileFraudPolicySaving}
                style={{ margin: 0 }}
              />
            </label>

            <div style={{ display: 'grid', gap: '0.5rem', paddingLeft: '0.2rem', opacity: smileFraudPolicy.enabled ? 1 : 0.65, justifyItems: 'start' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', justifyContent: 'flex-start', width: 'fit-content' }}>
                <span>Blacklist on No Face Match</span>
                <input
                  type="checkbox"
                  checked={smileFraudPolicy.noFaceMatchEnabled}
                  onChange={(e) => setSmileFraudPolicy((prev) => ({ ...prev, noFaceMatchEnabled: e.target.checked }))}
                  disabled={!smileFraudPolicy.enabled || smileFraudPolicyLoading || smileFraudPolicySaving}
                  style={{ margin: 0 }}
                />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', justifyContent: 'flex-start', width: 'fit-content' }}>
                <span>Blacklist on Spoof Detected</span>
                <input
                  type="checkbox"
                  checked={smileFraudPolicy.spoofDetectedEnabled}
                  onChange={(e) => setSmileFraudPolicy((prev) => ({ ...prev, spoofDetectedEnabled: e.target.checked }))}
                  disabled={!smileFraudPolicy.enabled || smileFraudPolicyLoading || smileFraudPolicySaving}
                  style={{ margin: 0 }}
                />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', justifyContent: 'flex-start', width: 'fit-content' }}>
                <span>Blacklist on Potential Fraud Attempt</span>
                <input
                  type="checkbox"
                  checked={smileFraudPolicy.potentialFraudAttemptEnabled}
                  onChange={(e) => setSmileFraudPolicy((prev) => ({ ...prev, potentialFraudAttemptEnabled: e.target.checked }))}
                  disabled={!smileFraudPolicy.enabled || smileFraudPolicyLoading || smileFraudPolicySaving}
                  style={{ margin: 0 }}
                />
              </label>
            </div>

            <div style={{ display: 'grid', gap: '0.25rem', maxWidth: '360px' }}>
              <label htmlFor="smileRejectedStatus" style={{ fontWeight: 700 }}>SmileID rejected result handling</label>
              <select
                id="smileRejectedStatus"
                value={smileFraudPolicy.rejectedStatus || 'PENDING'}
                onChange={(e) => setSmileFraudPolicy((prev) => ({ ...prev, rejectedStatus: e.target.value }))}
                disabled={smileFraudPolicyLoading || smileFraudPolicySaving}
              >
                <option value="PENDING">Keep pending - require support review</option>
                <option value="REJECTED">Mark rejected - allow user retry</option>
              </select>
              <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                Pending keeps rejected SmileID jobs blocked for support review. Rejected lets the client offer retry.
              </div>
            </div>
          </div>
        </div>
      </details>

      <div className="card" style={{ display: 'grid', gap: '0.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ fontWeight: 700 }}>Filters</div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn-neutral btn-sm" onClick={() => setShowFilters((prev) => !prev)}>
              {showFilters ? 'Hide filters' : 'Show filters'}
            </button>
            <button type="button" onClick={fetchRows} disabled={loading} className="btn-neutral btn-sm">
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>
        {showFilters && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="status">Status</label>
            <select id="status" value={filters.status} onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}>
              <option value="">All</option>
              {statusFilterOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="level">Level</label>
            <input id="level" type="number" min={0} max={5} value={filters.level} onChange={(e) => setFilters((p) => ({ ...p, level: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="country">Country</label>
            <CountrySelect emptyLabel="Any country" id="country" value={filters.country} onChange={(e) => setFilters((p) => ({ ...p, country: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="accountRef">Account ref</label>
            <input id="accountRef" value={filters.accountRef} onChange={(e) => setFilters((p) => ({ ...p, accountRef: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="accountId">Account ID</label>
            <input id="accountId" type="number" min={0} value={filters.accountId} onChange={(e) => setFilters((p) => ({ ...p, accountId: e.target.value }))} />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="emailOrUsername">Email or username</label>
            <input id="emailOrUsername" value={filters.emailOrUsername} onChange={(e) => setFilters((p) => ({ ...p, emailOrUsername: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="internalRef">Internal ref</label>
            <input id="internalRef" value={filters.internalRef} onChange={(e) => setFilters((p) => ({ ...p, internalRef: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="externalRef">External ref</label>
            <input id="externalRef" value={filters.externalRef} onChange={(e) => setFilters((p) => ({ ...p, externalRef: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="idNumber">ID number</label>
            <input id="idNumber" value={filters.idNumber} onChange={(e) => setFilters((p) => ({ ...p, idNumber: e.target.value }))} />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="startDate">Updated from</label>
            <DateTimeFilter max={filters.endDate || undefined} boundary="start" id="startDate" value={filters.startDate} onChange={(e) => setFilters((p) => ({ ...p, startDate: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="endDate">Updated to</label>
            <DateTimeFilter min={filters.startDate || undefined} boundary="end" id="endDate" value={filters.endDate} onChange={(e) => setFilters((p) => ({ ...p, endDate: e.target.value }))} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.5rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="page">Page</label>
              <input id="page" type="number" min={0} value={page} onChange={(e) => setPage(Number(e.target.value))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="size">Size</label>
              <input id="size" type="number" min={1} value={size} onChange={(e) => setSize(Number(e.target.value))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label>Navigate</label>
              <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                <button type="button" className="btn-neutral" disabled={loading || !canGoPrevious} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                  ←
                </button>
                <button type="button" className="btn-neutral" disabled={loading || !canGoNext} onClick={() => setPage((p) => p + 1)}>
                  →
                </button>
                <span style={{ color: 'var(--muted)', fontSize: '13px' }}>Page {page + 1}</span>
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => {
              setPage(0);
              setAppliedFilters(filters);
            }}
            disabled={loading}
            className="btn-primary"
          >
            {loading ? 'Applying…' : 'Apply filters'}
          </button>
          <button
            type="button"
            onClick={() => {
              setFilters(emptyFilters);
              setAppliedFilters(emptyFilters);
              setPage(0);
            }}
            disabled={loading}
            className="btn-neutral"
          >
            Reset
          </button>
          <span style={{ color: 'var(--muted)', fontSize: '13px' }}>Only applied filters are sent to the API.</span>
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

      <DataTable
        columns={columns}
        rows={rows}
        page={page}
        pageSize={size}
        totalPages={pageMeta.totalPages}
        totalElements={pageMeta.totalElements}
        onPageChange={setPage}
        canPrev={canGoPrevious}
        canNext={canGoNext}
        emptyLabel="No KYCs found"
        showAccountQuickNav={false}
      />

      {showDetail && (
        <Modal title={`KYC ${selected?.id}`} onClose={() => setShowDetail(false)}>
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => handleSmileOpen(selected)} className="btn-neutral">
              SmileID
            </button>
            <button type="button" onClick={() => openEdit(selected)} className="btn-primary">
              Edit KYC
            </button>
            <button
              type="button"
              onClick={() => handleSmileReenroll(selected)}
              className="btn-neutral"
              disabled={smileAction !== null}
            >
              {smileAction === 'reenroll' ? 'Allowing…' : 'Allow re-enrollment'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmSmileDelete(selected)}
              className="btn-primary"
              disabled={smileAction !== null || syncNamesLoading || syncSmileImagesLoading}
              style={{ background: 'linear-gradient(90deg, #F97316, #DC2626)', border: 'none' }}
            >
              Delete SmileID user
            </button>
            <button type="button" onClick={() => handleSyncUserNames(selected)} className="btn-neutral" disabled={syncNamesLoading}>
              {syncNamesLoading ? 'Syncing names…' : 'Sync user names'}
            </button>
            <button type="button" onClick={() => handleSyncSmileIdImages(selected)} className="btn-neutral" disabled={syncSmileImagesLoading}>
              {syncSmileImagesLoading ? 'Syncing images…' : 'Sync SmileID images'}
            </button>
            <button type="button" onClick={() => runAmlCheck(selected)} className="btn-neutral" disabled={amlLoading}>
              {amlLoading ? 'Running AML…' : 'Run AML check'}
            </button>
          </div>
          {(amlError || amlResult) && (
            <div
              className="card"
              style={{
                marginBottom: '0.75rem',
                border: amlError ? '1px solid #fecaca' : amlResult?.blackListed ? '1px solid #fecaca' : '1px solid #bbf7d0',
                background: amlError ? '#fef2f2' : amlResult?.blackListed ? '#fef2f2' : '#f0fdf4'
              }}
            >
              {amlError ? (
                <div style={{ color: '#991b1b', fontWeight: 700 }}>{amlError}</div>
              ) : (
                <div style={{ display: 'grid', gap: '0.35rem' }}>
                  <div style={{ fontWeight: 800, color: amlResult?.blackListed ? '#991b1b' : '#166534' }}>
                    AML result: {amlResult?.blackListed ? 'BLACKLISTED' : 'CLEAR'}
                  </div>
                  <div style={{ color: 'var(--text)' }}>{amlResult?.message || 'No provider message.'}</div>
                  {amlResult?.checkedAt ? (
                    <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                      Checked: {new Date(amlResult.checkedAt).toLocaleString()}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          )}
          <DetailGrid
            rows={[
              { label: 'ID', value: selected?.id },
              { label: 'Status', value: selected?.status },
              { label: 'Level', value: selected?.level },
              { label: 'Country', value: selected?.country },
              { label: 'Account ref', value: selected?.accountRef || selected?.accountReference },
              { label: 'User', value: selected?.fullName || [selected?.firstName, selected?.otherNames, selected?.lastName].filter(Boolean).join(' ') || selected?.username || selected?.email },
              { label: 'Internal ref', value: selected?.internalRef || selected?.internalReference },
              { label: 'External ref', value: selected?.externalRef || selected?.externalReference },
              { label: 'Last job reference', value: selected?.lastJobReference },
              { label: 'ID number', value: selected?.idNumber },
              { label: 'DOB', value: formatDate(selected?.dob) },
              { label: 'Issued at', value: formatDateTime(selected?.issuedAt) },
              { label: 'Expires at', value: formatDateTime(selected?.expiresAt) }
            ]}
          />
          <div style={{ marginTop: '0.75rem' }}>
            <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>Documents</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.6rem' }}>
              {[
                { key: 'docFront', label: 'Doc front', value: selected?.docFront },
                { key: 'docBack', label: 'Doc back', value: selected?.docBack },
                { key: 'userSelfie', label: 'Selfie', value: selected?.userSelfie || selected?.selfie }
              ].map((item) => (
                <div key={item.key} style={{ border: `1px solid var(--border)`, borderRadius: '10px', padding: '0.5rem', display: 'grid', gap: '0.35rem' }}>
                  <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{item.label}</div>
                  {item.value ? (
                    <>
                      <img
                        src={item.value}
                        alt={item.label}
                        onClick={() => openDocumentPreview(item.label, item.value)}
                        style={{ width: '100%', height: '160px', objectFit: 'cover', borderRadius: '8px', cursor: 'zoom-in' }}
                      />
                      <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Click to zoom and rotate</div>
                    </>
                  ) : (
                    <div style={{ color: 'var(--muted)', fontSize: '12px' }}>No image</div>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div style={{ marginTop: '0.75rem', borderTop: '1px dashed var(--border)', paddingTop: '0.75rem' }}>
            <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>Upload backup documents</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.6rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="docFront">Doc front</label>
                <input id="docFront" type="file" accept="image/*" onChange={(e) => setUploadFiles((p) => ({ ...p, docFront: e.target.files?.[0] || null }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="docBack">Doc back</label>
                <input id="docBack" type="file" accept="image/*" onChange={(e) => setUploadFiles((p) => ({ ...p, docBack: e.target.files?.[0] || null }))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="selfie">Selfie</label>
                <input id="selfie" type="file" accept="image/*" onChange={(e) => setUploadFiles((p) => ({ ...p, selfie: e.target.files?.[0] || null }))} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.6rem' }}>
              <button type="button" onClick={handleUploadBackup} className="btn-primary" disabled={uploadLoading}>
                {uploadLoading ? 'Uploading…' : 'Upload documents'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confirmSmileDelete && (
        <Modal title="Delete SmileID user" onClose={() => setConfirmSmileDelete(null)}>
          <div style={{ color: 'var(--muted)', marginBottom: '0.75rem' }}>
            This permanently deletes the SmileID user and cannot be undone. Continue?
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setConfirmSmileDelete(null)} className="btn-neutral" disabled={smileAction === 'delete'}>
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSmileDelete}
              className="btn-primary"
              disabled={smileAction === 'delete'}
              style={{ background: 'linear-gradient(90deg, #F97316, #DC2626)', border: 'none' }}
            >
              {smileAction === 'delete' ? 'Deleting…' : 'Delete user'}
            </button>
          </div>
        </Modal>
      )}

      {zoomedDocument && (
        <Modal title={zoomedDocument.label} onClose={closeDocumentPreview}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Use controls to zoom and rotate.</div>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn-neutral btn-sm" onClick={zoomOutDocument} disabled={documentZoomScale <= 1}>
                Zoom out
              </button>
              <button type="button" className="btn-neutral btn-sm" onClick={resetDocumentView} disabled={documentZoomScale === 1 && documentRotation % 360 === 0}>
                Reset
              </button>
              <button type="button" className="btn-neutral btn-sm" onClick={zoomInDocument} disabled={documentZoomScale >= 3}>
                Zoom in
              </button>
              <button type="button" className="btn-neutral btn-sm" onClick={rotateDocumentLeft}>
                Rotate left
              </button>
              <button type="button" className="btn-neutral btn-sm" onClick={rotateDocumentRight}>
                Rotate right
              </button>
            </div>
          </div>
          <div
            style={{
              marginTop: '0.75rem',
              width: '100%',
              maxHeight: '75vh',
              overflow: 'auto',
              border: '1px solid var(--border)',
              borderRadius: '10px',
              padding: '0.75rem',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              background: '#fff'
            }}
          >
            <img
              src={zoomedDocument.url}
              alt={`${zoomedDocument.label} preview`}
              style={{
                maxWidth: '100%',
                maxHeight: '68vh',
                objectFit: 'contain',
                transform: `scale(${documentZoomScale}) rotate(${documentRotation}deg)`,
                transformOrigin: 'center center'
              }}
            />
          </div>
        </Modal>
      )}

      {statusEditRow && (
        <Modal title={`Update KYC status ${statusEditRow.id}`} onClose={() => setStatusEditRow(null)}>
          <div style={{ color: 'var(--muted)', marginBottom: '0.75rem' }}>
            Update the KYC status (and optional comments).
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.65rem', marginBottom: '0.75rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="decisionSelect">Status</label>
              <select
                id="decisionSelect"
                value={statusDraft.status}
                onChange={(e) => setStatusDraft((p) => ({ ...p, status: e.target.value }))}
              >
                <option value="">Select</option>
                {statusDecisionOptions.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <label htmlFor="decisionComments">Comments (optional)</label>
            <textarea
              id="decisionComments"
              rows={3}
              value={statusDraft.comments}
              onChange={(e) => setStatusDraft((p) => ({ ...p, comments: e.target.value }))}
              placeholder="Add a brief note about the status change"
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setStatusEditRow(null)} className="btn-neutral">
              Cancel
            </button>
            <button type="button" onClick={handleStatusUpdate} className="btn-primary">
              Submit
            </button>
          </div>
        </Modal>
      )}

      {levelEditRow && (
        <Modal title={`Change KYC level ${levelEditRow.id}`} onClose={() => setLevelEditRow(null)}>
          <div style={{ color: 'var(--muted)', marginBottom: '0.75rem' }}>
            Update the KYC level only.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.65rem', marginBottom: '0.75rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="decisionLevel">Level</label>
              <select id="decisionLevel" value={levelDraft.level} onChange={(e) => setLevelDraft((p) => ({ ...p, level: e.target.value }))}>
                <option value="">Select level</option>
                {(levelOptions.length ? levelOptions : Array.from({ length: 8 }, (_, idx) => ({ level: idx, levelDescription: '' }))).map((opt) => (
                  <option key={opt.level} value={opt.level}>
                    {opt.level} {opt.levelDescription ? `- ${opt.levelDescription}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setLevelEditRow(null)} className="btn-neutral">
              Cancel
            </button>
            <button type="button" onClick={handleLevelUpdate} className="btn-primary">
              Submit
            </button>
          </div>
        </Modal>
      )}

      {showEdit && (
        <Modal title={`Edit KYC ${selected?.id}`} onClose={() => setShowEdit(false)}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editExternalReference">External reference</label>
              <input id="editExternalReference" value={editDraft.externalReference} onChange={(e) => setEditDraft((p) => ({ ...p, externalReference: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editIdNumber">ID number</label>
              <input id="editIdNumber" value={editDraft.idNumber} onChange={(e) => setEditDraft((p) => ({ ...p, idNumber: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editFirstName">First name</label>
              <input id="editFirstName" value={editDraft.firstName} onChange={(e) => setEditDraft((p) => ({ ...p, firstName: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editLastName">Last name</label>
              <input id="editLastName" value={editDraft.lastName} onChange={(e) => setEditDraft((p) => ({ ...p, lastName: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editOtherNames">Other names</label>
              <input id="editOtherNames" value={editDraft.otherNames} onChange={(e) => setEditDraft((p) => ({ ...p, otherNames: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editFullName">Full name</label>
              <input id="editFullName" value={editDraft.fullName} onChange={(e) => setEditDraft((p) => ({ ...p, fullName: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editDob">DOB</label>
              <input id="editDob" type="date" value={editDraft.dob} onChange={(e) => setEditDraft((p) => ({ ...p, dob: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editCountryCode">Country code</label>
              <input
                id="editCountryCode"
                value={editDraft.countryCode}
                onChange={(e) => setEditDraft((p) => ({ ...p, countryCode: e.target.value.toUpperCase() }))}
                onBlur={(e) => loadDocTypeOptions(e.target.value, editDraft.docType)}
                placeholder="UG"
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editCity">City</label>
              <input id="editCity" value={editDraft.city} onChange={(e) => setEditDraft((p) => ({ ...p, city: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editAddress">Address</label>
              <input id="editAddress" value={editDraft.address} onChange={(e) => setEditDraft((p) => ({ ...p, address: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editPostalCode">Postal code</label>
              <input id="editPostalCode" value={editDraft.postalCode} onChange={(e) => setEditDraft((p) => ({ ...p, postalCode: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editHouseNo">House no</label>
              <input id="editHouseNo" value={editDraft.houseNo} onChange={(e) => setEditDraft((p) => ({ ...p, houseNo: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editGender">Gender</label>
              <input id="editGender" value={editDraft.gender} onChange={(e) => setEditDraft((p) => ({ ...p, gender: e.target.value }))} placeholder="M/F" />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editLastJobReference">Last job reference</label>
              <input id="editLastJobReference" value={editDraft.lastJobReference} onChange={(e) => setEditDraft((p) => ({ ...p, lastJobReference: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editDocType">Doc type</label>
              <select id="editDocType" value={editDraft.docType} onChange={(e) => setEditDraft((p) => ({ ...p, docType: e.target.value }))} disabled={docTypeOptionsLoading}>
                <option value="">{docTypeOptionsLoading ? 'Loading document types...' : 'Select doc type'}</option>
                {docTypeOptions.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              {!docTypeOptionsLoading && docTypeOptions.length === 0 ? (
                <div style={{ color: 'var(--muted)', fontSize: '12px' }}>No document types returned for this country.</div>
              ) : null}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editProviderComments">Provider comments</label>
              <input id="editProviderComments" value={editDraft.providerComments} onChange={(e) => setEditDraft((p) => ({ ...p, providerComments: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editStatus">Status</label>
              <input id="editStatus" value={editDraft.status} onChange={(e) => setEditDraft((p) => ({ ...p, status: e.target.value }))} placeholder="APPROVED" />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editLevel">Level</label>
              <input id="editLevel" type="number" value={editDraft.level} onChange={(e) => setEditDraft((p) => ({ ...p, level: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editIssuedAt">Issued at</label>
              <input id="editIssuedAt" type="date" value={editDraft.issuedAt} onChange={(e) => setEditDraft((p) => ({ ...p, issuedAt: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editExpiresAt">Expires at</label>
              <input id="editExpiresAt" type="date" value={editDraft.expiresAt} onChange={(e) => setEditDraft((p) => ({ ...p, expiresAt: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editDocFront">Doc front URL</label>
              <input id="editDocFront" value={editDraft.docFront} onChange={(e) => setEditDraft((p) => ({ ...p, docFront: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editDocBack">Doc back URL</label>
              <input id="editDocBack" value={editDraft.docBack} onChange={(e) => setEditDraft((p) => ({ ...p, docBack: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="editSelfie">Selfie URL</label>
              <input id="editSelfie" value={editDraft.selfie} onChange={(e) => setEditDraft((p) => ({ ...p, selfie: e.target.value }))} />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.75rem' }}>
            <button type="button" onClick={() => setShowEdit(false)} className="btn-neutral" disabled={editLoading}>
              Cancel
            </button>
            <button type="button" onClick={handleEditSubmit} className="btn-primary" disabled={editLoading}>
              {editLoading ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </Modal>
      )}

    </div>
  );
}
