'use client';

import ResponsiveTable from '@/components/ResponsiveTable';

import { CatalogSelect } from '@/components/CatalogSelect';
import { RegulatorRecord, PresentationLink as Link, RegulatorField } from '@/components/RegulatorPresentation';

import { regulatorVisibleFields } from '@/lib/regulator-presentation';

import { useAuth } from '@/contexts/AuthContext';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { DataTable } from '@/components/DataTable';
import RegidesoProvinceSelect from '@/components/regideso/ProvinceSelect';
import { regidesoAdminAccess } from '@/lib/regideso';
import { emptyMappingFilters, filterBillProductMappings, mappingFilterCount, mappingFilterOptions } from '@/lib/bill-product-provider-filters';

const giftCardKeys = ['SPOTIFY', 'APP_STORE', 'GOOGLE_PLAY', 'NETFLIX', 'APPLE', 'AIRBNB', 'UBER'];

const emptyState = {
  billProductId: '',
  billProviderId: '',
  providerCurrency: 'USD',
  regidesoProvince: '',
  rank: '',
  active: true,
  commissionPercentage: '',
  kwhPerUsd: '',
  cegawebProfileKey: '',
  zenditBrand: '',
  zenditCountry: '',
  zenditSubType: '',
  reloadlyBillerId: '',
  reloadlyServiceType: '',
  reloadlyDenominationType: '',
  reloadlyRequiresInvoice: false
};

const emptyZenditSearch = {
  brand: '',
  country: '',
  subType: ''
};

const emptyCegawebCatalogRefresh = {
  subscriberNumber: '',
  subscriptionNumber: '',
  duration: '30J',
  distributor: '',
  user: '',
  updateLabels: true,
  updatePrices: true,
  replaceOfferOptionLinks: true
};

const cegawebCatalogRefreshDefaults = [
  { matcher: 'DRC', subscriberNumber: '23900411173034', subscriptionNumber: '1' },
  { matcher: 'CONGO', subscriberNumber: '23900411173034', subscriptionNumber: '1' },
  { matcher: 'RWANDA', subscriberNumber: '35385357', subscriptionNumber: '1' }
];

const normalizeProviderLabel = (provider) => String(provider?.name || provider?.displayName || '').toUpperCase();
const isReloadlyUtilitiesProviderLabel = (label) => label.includes('RELOADLY') && label.includes('UTIL');
const isReloadlyGiftCardProviderLabel = (label) => label.includes('RELOADLY') && !label.includes('UTIL');
const isZenditProviderLabel = (label) => label.includes('ZENDIT');
const isCegawebProviderLabel = (label) => label.includes('CGAWEB') || label.includes('CEGAWEB');
const isCanalProductLabel = (label) => label.includes('CANAL');

const toNumberOrNull = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isNaN(parsed) ? null : parsed;
};

const toPayload = (state) => ({
  billProductId: Number(state.billProductId) || 0,
  billProviderId: Number(state.billProviderId) || 0,
  providerCurrency: String(state.providerCurrency || 'USD').trim().toUpperCase(),
  regidesoProvince: String(state.regidesoProvince || '').trim().toUpperCase() || null,
  rank: state.rank === '' ? null : Number(state.rank),
  commissionPercentage: state.commissionPercentage === '' ? null : Number(state.commissionPercentage),
  kwhPerUsd: state.kwhPerUsd === '' ? null : Number(state.kwhPerUsd),
  active: Boolean(state.active),
  cegawebProfileKey: state.cegawebProfileKey ? String(state.cegawebProfileKey) : null,
  zenditBrand: state.zenditBrand ? String(state.zenditBrand) : null,
  zenditCountry: state.zenditCountry ? String(state.zenditCountry) : null,
  zenditSubType: state.zenditSubType ? String(state.zenditSubType) : null,
  reloadlyBillerId: toNumberOrNull(state.reloadlyBillerId),
  reloadlyServiceType: state.reloadlyServiceType ? String(state.reloadlyServiceType) : null,
  reloadlyDenominationType: state.reloadlyDenominationType ? String(state.reloadlyDenominationType) : null,
  reloadlyRequiresInvoice: state.reloadlyBillerId === '' ? null : Boolean(state.reloadlyRequiresInvoice)
});

const DetailGrid = ({ rows }) => { const { enableRegulatorMode } = useAuth(); return (<div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.6rem' }}>
    {regulatorVisibleFields(rows, enableRegulatorMode).map((row) => (
      <div key={row.label} style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', padding: '0.6rem', border: `1px solid var(--border)`, borderRadius: '10px' }}>
        <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{row.label}</div>
        <div style={{ fontWeight: 700 }}>{row.value ?? '—'}</div>
      </div>
    ))}
  </div>); };

const firstArray = (source, keys) => {
  if (!source || typeof source !== 'object') return [];
  for (const key of keys) {
    if (Array.isArray(source[key])) return source[key];
  }
  return [];
};

const formatNullable = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  return String(value);
};

const formatWarning = (warning) => {
  if (warning === null || warning === undefined || warning === '') return '—';
  if (typeof warning === 'string') return warning;
  return warning.message || warning.detail || warning.code || JSON.stringify(warning);
};

const statusStyle = (status) => {
  const value = String(status || '').toUpperCase();
  if (value === 'NEW') return { background: '#ecfdf3', color: '#166534', border: '#bbf7d0' };
  if (value === 'UPDATED') return { background: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' };
  if (value === 'MISSING_IN_PROVIDER' || value === 'REMOVED') return { background: '#fff7ed', color: '#9a3412', border: '#fed7aa' };
  return { background: '#f8fafc', color: '#475569', border: '#e2e8f0' };
};

const isCegawebCatalogCandidate = (row) => {
  const providerLabel = normalizeProviderLabel({ name: row?.billProviderName, displayName: row?.billProviderDisplayName });
  const productLabel = String(`${row?.billProductName || ''} ${row?.billProductCode || ''}`).toUpperCase();
  return isCegawebProviderLabel(providerLabel) || Boolean(row?.cegawebProfileKey) || isCanalProductLabel(productLabel);
};

const isReloadlyUtilitiesMapping = (row) =>
  isReloadlyUtilitiesProviderLabel(
    normalizeProviderLabel({
      name: row?.billProviderName || row?.providerName,
      displayName: row?.billProviderDisplayName || row?.providerDisplayName
    })
  );

const buildCegawebCatalogRefreshDraft = (row) => {
  const searchable = String([
    row?.billProductName,
    row?.billProductCode,
    row?.billProductDisplayName,
    row?.cegawebProfileKey
  ].filter(Boolean).join(' ')).toUpperCase();
  const match = cegawebCatalogRefreshDefaults.find((item) => searchable.includes(item.matcher));
  return {
    ...emptyCegawebCatalogRefresh,
    ...(match
      ? {
          subscriberNumber: match.subscriberNumber,
          subscriptionNumber: match.subscriptionNumber
        }
      : {})
  };
};

export default function BillProductProvidersPage() {
  const { adminProfile } = useAuth();
  const canManageRegideso = regidesoAdminAccess(adminProfile);
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [filters, setFilters] = useState(emptyMappingFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyMappingFilters);
  const [showFilters, setShowFilters] = useState(false);
  const listSequence = useRef(0), mounted = useRef(false);
  const [products, setProducts] = useState([]);
  const [providers, setProviders] = useState([]);
  const [cegawebProfiles, setCegawebProfiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);

  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [draft, setDraft] = useState(emptyState);
  const [selected, setSelected] = useState(null);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const [seedingGiftCards, setSeedingGiftCards] = useState(false);
  const [zenditSearch, setZenditSearch] = useState(emptyZenditSearch);
  const [zenditGroupedBillers, setZenditGroupedBillers] = useState([]);
  const [zenditGroupedBillersLoading, setZenditGroupedBillersLoading] = useState(false);
  const [selectedZenditBiller, setSelectedZenditBiller] = useState(null);
  const [showCegawebCatalogRefresh, setShowCegawebCatalogRefresh] = useState(false);
  const [cegawebCatalogDraft, setCegawebCatalogDraft] = useState(emptyCegawebCatalogRefresh);
  const [cegawebCatalogPreview, setCegawebCatalogPreview] = useState(null);
  const [cegawebCatalogPreviewRequest, setCegawebCatalogPreviewRequest] = useState(null);
  const [cegawebCatalogLoading, setCegawebCatalogLoading] = useState(false);
  const [cegawebCatalogApplying, setCegawebCatalogApplying] = useState(false);
  const [cegawebCatalogError, setCegawebCatalogError] = useState(null);
  const [cegawebCatalogWarningsAcknowledged, setCegawebCatalogWarningsAcknowledged] = useState(false);

  const fetchRows = useCallback(async () => {
    const sequence = ++listSequence.current;
    setLoading(true);
    setError(null);
    try {
      const list = await api.billProductBillProviders.listAll();
      if (!Array.isArray(list)) throw new Error('The mapping catalogue could not be read. Refresh to try again.');
      if (mounted.current && sequence === listSequence.current) setRows(list);
    } catch (err) {
      if (mounted.current && sequence === listSequence.current) { setError(err.message); setRows([]); }
    } finally {
      if (mounted.current && sequence === listSequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    fetchRows();
    return () => { mounted.current = false; };
  }, [fetchRows]);

  const filteredRows = useMemo(() => filterBillProductMappings(rows, appliedFilters, products, providers), [rows, appliedFilters, products, providers]);
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / size));
  const currentPage = Math.min(page, totalPages - 1);
  const pageRows = filteredRows.slice(currentPage * size, (currentPage + 1) * size);
  const activeAppliedFilterCount = mappingFilterCount(appliedFilters);
  const filterProducts = useMemo(() => mappingFilterOptions(products, rows, 'product'), [products, rows]);
  const filterProviders = useMemo(() => mappingFilterOptions(providers, rows, 'provider'), [providers, rows]);
  const filterCurrencies = useMemo(() => [...new Set(rows.map(row => String(row.providerCurrency || 'USD').toUpperCase()))].sort(), [rows]);

  useEffect(() => {
    const loadOptions = async () => {
      try {
        const results = await Promise.allSettled([
          api.billProducts.options(new URLSearchParams({ page: '0', size: '200' })),
          api.billProviders.options(),
          api.cegawebProfiles.list(new URLSearchParams({ page: '0', size: '200' }))
        ]);
        [setProducts, setProviders, setCegawebProfiles].forEach((setOptions, index) => {
          const result = results[index];
          if (result.status === 'fulfilled') setOptions(Array.isArray(result.value) ? result.value : result.value?.content || []);
        });
      } catch {
        // silent fail for option loading
      }
    };
    loadOptions();
  }, []);

  const selectedProduct = products.find((p) => String(p.id) === String(draft.billProductId));
  const selectedProvider = providers.find((p) => String(p.id) === String(draft.billProviderId));
  const selectedProductName = String(selectedProduct?.name || '').toUpperCase();
  const selectedProductCode = String(selectedProduct?.code || '').toUpperCase();
  const selectedProviderName = normalizeProviderLabel(selectedProvider || (String(selected?.billProviderId) === String(draft.billProviderId) ? { name: selected?.billProviderName } : null));
  const regidesoSelected = selectedProviderName === 'REGIDESO';
  const reloadlyGiftCardProductSelected = giftCardKeys.includes(selectedProductName) || giftCardKeys.includes(selectedProductCode);
  const reloadlyUtilitiesProviderSelected = isReloadlyUtilitiesProviderLabel(selectedProviderName);
  const zenditProviderSelected = isZenditProviderLabel(selectedProviderName);
  const reloadlyProvider = providers.find((provider) => isReloadlyGiftCardProviderLabel(normalizeProviderLabel(provider)));
  const zenditProvider = providers.find((provider) => isZenditProviderLabel(normalizeProviderLabel(provider)));
  const availableProviders = providers.filter((provider) => !isReloadlyUtilitiesProviderLabel(normalizeProviderLabel(provider))
    && (canManageRegideso || normalizeProviderLabel(provider) !== 'REGIDESO'));

  const columns = useMemo(() => [
    { key: 'id', label: 'ID' },
    { key: 'billProductName', label: 'Product' },
    {
      key: 'billProviderName',
      label: 'Provider',
      render: (row) => (
        <div style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{row.billProviderName || '—'}</span>
          {row.regidesoProvince && <small style={{ color: 'var(--muted)' }}>· {row.regidesoProvince}</small>}
          {isReloadlyUtilitiesMapping(row) && (
            <span style={{ padding: '0.18rem 0.5rem', borderRadius: '999px', border: '1px solid #fed7aa', background: '#fff7ed', color: '#9a3412', fontSize: '12px', fontWeight: 800 }}>
              Retired
            </span>
          )}
        </div>
      )
    },
    {
      key: 'providerCurrency',
      label: 'Provider currency',
      render: (row) => row.providerCurrency || 'USD'
    },
    {
      key: 'zenditBrand',
      label: 'Zendit Group',
      render: (row) => {
        if (!row?.zenditBrand) return '—';
        return `${row.zenditBrand}${row?.zenditCountry ? ` (${row.zenditCountry})` : ''}${row?.zenditSubType ? ` • ${row.zenditSubType}` : ''}`;
      }
    },
    {
      key: 'reloadlyBillerId',
      label: 'Reloadly Utility',
      render: (row) => {
        if (!row?.reloadlyBillerId) return '—';
        return `${row.reloadlyBillerId} • ${row.reloadlyServiceType || '—'} • ${row.reloadlyDenominationType || '—'}${isReloadlyUtilitiesMapping(row) ? ' • retired' : ''}`;
      }
    },
    { key: 'cegawebProfileKey', label: 'CegaWeb profile' },
    { key: 'rank', label: 'Rank' },
    {
      key: 'commissionPercentage',
      label: 'Commission (%)',
      render: (row) => (row.commissionPercentage === null || row.commissionPercentage === undefined ? '—' : row.commissionPercentage)
    },
    {
      key: 'kwhPerUsd',
      label: 'kWh/USD',
      render: (row) => (row.kwhPerUsd === null || row.kwhPerUsd === undefined ? '—' : row.kwhPerUsd)
    },
    { key: 'active', label: 'Active' },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => openDetail(row)} className="btn-neutral">View</button>
          {isCegawebCatalogCandidate(row) && (
            <button type="button" onClick={() => openCegawebCatalogRefresh(row)} className="btn-neutral">Refresh CGAWEB catalog</button>
          )}
          {!isReloadlyUtilitiesMapping(row) && (canManageRegideso || normalizeProviderLabel({ name: row.billProviderName }) !== 'REGIDESO') && (
            <>
              <button type="button" onClick={() => openEdit(row)} className="btn-neutral">Edit</button>
              <button type="button" onClick={() => setConfirmDelete(row)} className="btn-danger">Delete</button>
            </>
          )}
        </div>
      )
    }
  ], [canManageRegideso]);

  const resetZenditState = () => {
    setZenditSearch(emptyZenditSearch);
    setZenditGroupedBillers([]);
    setSelectedZenditBiller(null);
  };

  const closeCreate = () => {
    if (saveLock.current) return;
    setShowCreate(false);
    setDraft(emptyState);
    resetZenditState();
  };

  const closeEdit = () => {
    if (saveLock.current) return;
    setShowEdit(false);
    setDraft(emptyState);
    setSelected(null);
    resetZenditState();
  };

  const openCreate = () => {
    setDraft(emptyState);
    setShowCreate(true);
    setInfo(null);
    setError(null);
    resetZenditState();
  };

  const openEdit = (row) => {
    setSelected(row);
    setDraft({
      billProductId: row.billProductId ?? '',
      billProviderId: row.billProviderId ?? '',
      providerCurrency: row.providerCurrency || 'USD',
      regidesoProvince: row.regidesoProvince ?? '',
      rank: row.rank ?? '',
      commissionPercentage: row.commissionPercentage ?? '',
      kwhPerUsd: row.kwhPerUsd ?? '',
      active: Boolean(row.active),
      cegawebProfileKey: row.cegawebProfileKey ?? '',
      zenditBrand: row.zenditBrand ?? '',
      zenditCountry: row.zenditCountry ?? '',
      zenditSubType: row.zenditSubType ?? '',
      reloadlyBillerId: row.reloadlyBillerId ?? '',
      reloadlyServiceType: row.reloadlyServiceType ?? '',
      reloadlyDenominationType: row.reloadlyDenominationType ?? '',
      reloadlyRequiresInvoice: Boolean(row.reloadlyRequiresInvoice)
    });
    setShowEdit(true);
    setInfo(null);
    setError(null);
    setZenditSearch(emptyZenditSearch);
    setZenditGroupedBillers([]);
    setSelectedZenditBiller(
      row.zenditBrand
        ? {
            brand: row.zenditBrand,
            country: row.zenditCountry || '',
            subType: row.zenditSubType || '',
            displayName: row.zenditCountry ? `${row.zenditBrand} (${row.zenditCountry})` : row.zenditBrand,
            setupHint: row.zenditSetupHint || ''
          }
        : null
    );
  };

  const openDetail = (row) => {
    setSelected(row);
    setShowDetail(true);
    setInfo(null);
    setError(null);
  };

  const openCegawebCatalogRefresh = (row) => {
    setSelected(row);
    setCegawebCatalogDraft(buildCegawebCatalogRefreshDraft(row));
    setCegawebCatalogPreview(null);
    setCegawebCatalogPreviewRequest(null);
    setCegawebCatalogError(null);
    setCegawebCatalogWarningsAcknowledged(false);
    setInfo(null);
    setError(null);
    setShowCegawebCatalogRefresh(true);
  };

  const closeCegawebCatalogRefresh = () => {
    setShowCegawebCatalogRefresh(false);
    setCegawebCatalogDraft(emptyCegawebCatalogRefresh);
    setCegawebCatalogPreview(null);
    setCegawebCatalogPreviewRequest(null);
    setCegawebCatalogError(null);
    setCegawebCatalogWarningsAcknowledged(false);
    setCegawebCatalogLoading(false);
    setCegawebCatalogApplying(false);
  };

  const buildCegawebCatalogPayload = () => {
    const subscriberNumber = Number(cegawebCatalogDraft.subscriberNumber);
    const subscriptionNumber = Number(cegawebCatalogDraft.subscriptionNumber);
    if (!Number.isFinite(subscriberNumber) || subscriberNumber <= 0) {
      throw new Error('Enter a valid subscriber number.');
    }
    if (!Number.isFinite(subscriptionNumber) || subscriptionNumber <= 0) {
      throw new Error('Enter a valid subscription number.');
    }
    const payload = {
      subscriberNumber,
      subscriptionNumber,
      updateLabels: Boolean(cegawebCatalogDraft.updateLabels),
      updatePrices: Boolean(cegawebCatalogDraft.updatePrices),
      replaceOfferOptionLinks: Boolean(cegawebCatalogDraft.replaceOfferOptionLinks)
    };
    const duration = String(cegawebCatalogDraft.duration || '').trim();
    const distributor = String(cegawebCatalogDraft.distributor || '').trim();
    const user = String(cegawebCatalogDraft.user || '').trim();
    if (duration) payload.duration = duration;
    if (distributor) payload.distributor = distributor;
    if (user) payload.user = user;
    return payload;
  };

  const handleCegawebCatalogPreview = async () => {
    if (!selected?.id) return;
    setCegawebCatalogError(null);
    setCegawebCatalogPreview(null);
    setCegawebCatalogPreviewRequest(null);
    setCegawebCatalogWarningsAcknowledged(false);
    setCegawebCatalogLoading(true);
    try {
      const payload = buildCegawebCatalogPayload();
      const res = await api.billProductBillProviders.previewCegawebCatalog(selected.id, payload);
      setCegawebCatalogPreview(res);
      setCegawebCatalogPreviewRequest(payload);
      setCegawebCatalogWarningsAcknowledged(false);
    } catch (err) {
      setCegawebCatalogError(err.message || 'Failed to preview CGAWEB catalog changes.');
    } finally {
      setCegawebCatalogLoading(false);
    }
  };

  const handleCegawebCatalogSync = async () => {
    if (!selected?.id || !cegawebCatalogPreviewRequest) return;
    setCegawebCatalogError(null);
    setCegawebCatalogApplying(true);
    try {
      const res = await api.billProductBillProviders.syncCegawebCatalog(selected.id, cegawebCatalogPreviewRequest);
      setCegawebCatalogPreview(res);
      setInfo(`Applied CGAWEB catalog update for mapping ${selected.id}.`);
      await fetchRows();
    } catch (err) {
      setCegawebCatalogError(err.message || 'Failed to apply CGAWEB catalog update.');
    } finally {
      setCegawebCatalogApplying(false);
    }
  };

  const validateDraft = () => {
    if (!draft.billProductId) return 'Select a bill product.';
    if (!draft.billProviderId) return 'Select a bill provider.';
    if (regidesoSelected) {
      if (!canManageRegideso) return 'Only unrestricted Admin and Super Admin users can configure REGIDESO.';
      if (selectedProductCode !== 'REGIDESO' && !(showEdit && !selectedProductCode && String(draft.billProductId) === String(selected?.billProductId))) return 'Select the REGIDESO bill product.';
      if (!/^[A-Z0-9_-]{2,16}$/.test(draft.regidesoProvince)) return 'Select a REGIDESO province.';
      if (!['CDF', 'USD'].includes(draft.providerCurrency)) return 'Choose CDF or USD as the invoice payment currency.';
    }
    if (zenditProviderSelected) {
      if (!draft.zenditBrand || !draft.zenditCountry || !draft.zenditSubType) {
        return 'Select a grouped Zendit biller before saving a ZENDIT mapping.';
      }
    }
    if (reloadlyUtilitiesProviderSelected) return 'Reloadly Utilities bill payments are retired. Choose another provider.';
    return null;
  };

  const handleCreate = async () => {
    if (saveLock.current) return;
    const validationError = validateDraft();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setInfo(null);
    saveLock.current = true; setSaving(true);
    try {
      await api.billProductBillProviders.create(toPayload(draft));
      setInfo('Created mapping.');
      saveLock.current = false;
      closeCreate();
      fetchRows();
    } catch (err) {
      setError(err.message);
    } finally { saveLock.current = false; setSaving(false); }
  };

  const handleUpdate = async () => {
    if (saveLock.current || !selected?.id) return;
    const validationError = validateDraft();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setInfo(null);
    saveLock.current = true; setSaving(true);
    try {
      await api.billProductBillProviders.update(selected.id, toPayload(draft));
      setInfo(`Updated mapping ${selected.id}.`);
      saveLock.current = false;
      closeEdit();
      fetchRows();
    } catch (err) {
      setError(err.message);
    } finally { saveLock.current = false; setSaving(false); }
  };

  const handleDelete = async () => {
    if (!confirmDelete?.id) return;
    const id = confirmDelete.id;
    setError(null);
    setInfo(null);
    try {
      await api.billProductBillProviders.remove(id);
      setInfo(`Deleted mapping ${id}.`);
      setConfirmDelete(null);
      fetchRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const searchZenditGroupedBillers = async () => {
    setZenditGroupedBillersLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      Object.entries(zenditSearch).forEach(([key, value]) => {
        if (value !== '' && value !== null && value !== undefined) {
          params.set(key, String(value));
        }
      });
      const res = await api.billProductBillProviders.searchZenditGroupedBillers(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      setZenditGroupedBillers(list || []);
    } catch (err) {
      setZenditGroupedBillers([]);
      setError(err.message || 'Failed to search grouped Zendit billers');
    } finally {
      setZenditGroupedBillersLoading(false);
    }
  };

  const handleSelectZenditBiller = (biller) => {
    setSelectedZenditBiller(biller);
    setDraft((prev) => ({
      ...prev,
      billProviderId: zenditProvider ? String(zenditProvider.id) : prev.billProviderId,
      zenditBrand: biller?.brand || '',
      zenditCountry: biller?.country || '',
      zenditSubType: biller?.subType || ''
    }));
    setInfo(`Selected grouped Zendit biller ${biller?.displayName || biller?.brand}. Map it once as a single bill product.`);
  };

  const handleSeedGiftCards = async () => {
    setError(null);
    setInfo(null);
    setSeedingGiftCards(true);
    try {
      const provider = providers.find((p) => isReloadlyGiftCardProviderLabel(normalizeProviderLabel(p)));
      if (!provider) {
        throw new Error('RELOADLY bill provider is missing. Create/enable RELOADLY provider first.');
      }

      const targets = [
        { name: 'NETFLIX', displayName: 'Netflix' },
        { name: 'SPOTIFY', displayName: 'Spotify' },
        { name: 'APP_STORE', displayName: 'Apple' },
        { name: 'GOOGLE_PLAY', displayName: 'Google Play' },
        { name: 'AIRBNB', displayName: 'Airbnb' },
        { name: 'UBER', displayName: 'Uber' }
      ];

      let createdProducts = 0;
      let createdMappings = 0;

      for (const target of targets) {
        let product = products.find(
          (p) => String(p?.name || '').toUpperCase() === target.name || String(p?.code || '').toUpperCase() === target.name
        );
        if (!product) {
          const productType = ['AIRBNB', 'UBER'].includes(target.name) ? 'TRAVELLING' : 'ENTERTAINMENT';
          const created = await api.billProducts.create({
            name: target.name,
            code: target.name,
            displayName: target.displayName,
            type: productType,
            giftCard: true,
            logoUrl: null,
            countryIds: [],
            rank: null,
            active: true,
            available: true
          });
          product = created;
          createdProducts += 1;
        }

        const existingMapping = rows.find(
          (row) => String(row.billProductId) === String(product?.id) && String(row.billProviderId) === String(provider.id)
        );
        if (!existingMapping) {
          try {
            await api.billProductBillProviders.create({
              billProductId: Number(product?.id),
              billProviderId: Number(provider.id),
              providerCurrency: 'USD',
              rank: null,
              commissionPercentage: null,
              kwhPerUsd: null,
              active: true,
              cegawebProfileKey: null
            });
            createdMappings += 1;
          } catch (mappingErr) {
            const msg = String(mappingErr?.message || '');
            if (!msg.toLowerCase().includes('already') && !msg.toLowerCase().includes('exists') && !msg.toLowerCase().includes('duplicate')) {
              throw mappingErr;
            }
          }
        }
      }

      setInfo(`Gift-card seed complete: ${createdProducts} product(s) created, ${createdMappings} mapping(s) created. NETFLIX, SPOTIFY, APP_STORE, GOOGLE_PLAY, AIRBNB, and UBER are ready on RELOADLY.`);
      await fetchRows();
      const [prodRes, provRes] = await Promise.all([
        api.billProducts.options(new URLSearchParams({ page: '0', size: '200' })),
        api.billProviders.list(new URLSearchParams({ page: '0', size: '200' }))
      ]);
      setProducts(Array.isArray(prodRes) ? prodRes : prodRes?.content || []);
      setProviders(Array.isArray(provRes) ? provRes : provRes?.content || []);
    } catch (err) {
      setError(err.message || 'Failed to seed gift-card mappings');
    } finally {
      setSeedingGiftCards(false);
    }
  };

  const renderZenditGroupedSearch = () => (
    <>
      <div style={{ gridColumn: '1 / -1', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.8rem', display: 'grid', gap: '0.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ fontWeight: 700 }}>Search grouped Zendit biller</div>
          <button type="button" className="btn-neutral btn-sm" onClick={searchZenditGroupedBillers} disabled={zenditGroupedBillersLoading}>
            {zenditGroupedBillersLoading ? 'Searching…' : 'Search grouped billers'}
          </button>
        </div>
        <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
          Select a grouped Zendit biller result and map it once. Fixed amounts and open-amount variants will be handled automatically under the same bill product.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="zenditBrandSearch">Brand</label>
            <input id="zenditBrandSearch" value={zenditSearch.brand} onChange={(e) => setZenditSearch((prev) => ({ ...prev, brand: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="zenditCountrySearch">Country</label>
            <input id="zenditCountrySearch" value={zenditSearch.country} onChange={(e) => setZenditSearch((prev) => ({ ...prev, country: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="zenditSubTypeSearch">Subtype</label>
            <input id="zenditSubTypeSearch" value={zenditSearch.subType} onChange={(e) => setZenditSearch((prev) => ({ ...prev, subType: e.target.value }))} />
          </div>
        </div>
        {zenditGroupedBillers.length > 0 && (
          <div style={{ display: 'grid', gap: '0.5rem', maxHeight: '260px', overflowY: 'auto' }}>
            {zenditGroupedBillers.map((biller, index) => {
              const key = `${biller?.brand || 'brand'}-${biller?.country || 'country'}-${biller?.subType || 'subtype'}-${index}`;
              const isSelected = selectedZenditBiller?.brand === biller?.brand
                && selectedZenditBiller?.country === biller?.country
                && selectedZenditBiller?.subType === biller?.subType;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectZenditBiller(biller)}
                  style={{
                    display: 'grid',
                    gap: '0.25rem',
                    textAlign: 'left',
                    padding: '0.7rem',
                    borderRadius: '10px',
                    border: `1px solid ${isSelected ? '#60a5fa' : 'var(--border)'}`,
                    background: isSelected ? '#eff6ff' : 'var(--surface)',
                    color: 'var(--text)',
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ fontWeight: 700 }}>{biller.displayName || `${biller.brand || 'Brand'}${biller.country ? ` (${biller.country})` : ''}`}</div>
                  <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                    {[biller.summary, biller.setupHint || 'Map this once as one bill product'].filter(Boolean).join(' • ')}
                  </div>
                </button>
              );
            })}
          </div>
        )}
        {zenditGroupedBillers.length === 0 && !zenditGroupedBillersLoading && (
          <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Search by brand, country, or subtype. Each result represents one grouped Zendit biller setup.</div>
        )}
      </div>

      <div style={{ gridColumn: '1 / -1', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.8rem', display: 'grid', gap: '0.75rem' }}>
        <div style={{ fontWeight: 700 }}>Grouped Zendit biller preview</div>
        <DetailGrid
          rows={[
            { label: 'Display', value: selectedZenditBiller?.displayName || '—' },
            { label: 'Brand', value: draft.zenditBrand || '—' },
            { label: 'Country', value: draft.zenditCountry || '—' },
            { label: 'Subtype', value: draft.zenditSubType || '—' },
            { label: 'Offer summary', value: selectedZenditBiller?.summary || '—' },
            { label: 'Setup hint', value: selectedZenditBiller?.setupHint || 'Map it once as one bill product.' }
          ]}
        />
        <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
          Do not create one bill product per Zendit offer variant. The backend keeps fixed amounts and open-range variants under this single mapped product.
        </div>
      </div>
    </>
  );

  const renderForm = () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="billProductId">Bill Product</label>
        <CatalogSelect kind="bill-product" records={products} id="billProductId" value={draft.billProductId} onChange={(e) => setDraft((prev) => ({ ...prev, billProductId: e.target.value }))}>
          <option value="">Select product</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.displayName || p.name || p.id}
            </option>
          ))}
        </CatalogSelect>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="billProviderId">Bill Provider</label>
        <select
          id="billProviderId"
          value={draft.billProviderId}
          onChange={(e) => {
            const nextProviderId = e.target.value;
            const nextProvider = providers.find((prov) => String(prov.id) === String(nextProviderId));
            const nextLabel = normalizeProviderLabel(nextProvider);
            setDraft((prev) => ({
              ...prev,
              billProviderId: nextProviderId,
              reloadlyBillerId: '',
              reloadlyServiceType: '',
              reloadlyDenominationType: '',
              reloadlyRequiresInvoice: false
            }));
            if (!isZenditProviderLabel(nextLabel)) {
              setDraft((prev) => ({ ...prev, zenditBrand: '', zenditCountry: '', zenditSubType: '' }));
              resetZenditState();
            }
          }}
        >
          <option value="">Select provider</option>
          {availableProviders.map((prov) => (
            <option key={prov.id} value={prov.id}>
              {prov.name || prov.displayName || prov.id}
            </option>
          ))}
        </select>
        {reloadlyGiftCardProductSelected && (
          <div
            style={{
              marginTop: '0.35rem',
              padding: '0.45rem 0.6rem',
              borderRadius: '8px',
              fontSize: '12px',
              background: isReloadlyGiftCardProviderLabel(selectedProviderName) ? '#ecfdf3' : '#fff7ed',
              color: isReloadlyGiftCardProviderLabel(selectedProviderName) ? '#166534' : '#9a3412',
              border: `1px solid ${isReloadlyGiftCardProviderLabel(selectedProviderName) ? '#bbf7d0' : '#fed7aa'}`
            }}
          >
            This gift card product uses the Reloadly gift-card flow. Select provider <strong>RELOADLY</strong>.
            {!isReloadlyGiftCardProviderLabel(selectedProviderName) && reloadlyProvider && (
              <button
                type="button"
                className="btn-neutral"
                onClick={() => setDraft((prev) => ({ ...prev, billProviderId: String(reloadlyProvider.id) }))}
                style={{ marginLeft: '0.5rem', padding: '0.25rem 0.5rem', fontSize: '12px' }}
              >
                Use RELOADLY
              </button>
            )}
          </div>
        )}
        {zenditProviderSelected && (
          <div style={{ marginTop: '0.35rem', padding: '0.45rem 0.6rem', borderRadius: '8px', fontSize: '12px', background: '#f8fafc', color: '#0f172a', border: '1px solid #cbd5e1' }}>
            Zendit utilities are grouped billers. Map one user-facing bill product once, then let the backend handle the underlying fixed and open variants.
          </div>
        )}
      </div>
      {!regidesoSelected && <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="cegawebProfileKey">CegaWeb profile</label>
        <select id="cegawebProfileKey" value={draft.cegawebProfileKey} onChange={(e) => setDraft((prev) => ({ ...prev, cegawebProfileKey: e.target.value }))}>
          <option value="">Inherit provider</option>
          {cegawebProfiles.map((profile) => (
            <option key={profile.id ?? profile.profileKey} value={profile.profileKey}>
              {profile.profileKey}
            </option>
          ))}
        </select>
      </div>}
      {regidesoSelected && canManageRegideso && <RegidesoProvinceSelect key={`${selected?.id || 'new'}:${draft.billProviderId}`} value={draft.regidesoProvince} onChange={value => setDraft(previous => ({ ...previous, regidesoProvince: value }))} disabled={saving} />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="providerCurrency">{regidesoSelected ? 'Invoice payment currency' : 'Provider currency'}</label>
        {regidesoSelected ? <select id="providerCurrency" value={draft.providerCurrency} required onChange={event => setDraft(previous => ({ ...previous, providerCurrency: event.target.value }))}>
          {!['CDF', 'USD'].includes(draft.providerCurrency) && <option value={draft.providerCurrency}>{draft.providerCurrency || 'Select currency'}</option>}
          <option value="CDF">CDF</option><option value="USD">USD</option>
        </select> : <input
          id="providerCurrency"
          value={draft.providerCurrency}
          onChange={(e) => setDraft((prev) => ({ ...prev, providerCurrency: e.target.value.toUpperCase() }))}
          placeholder="USD"
          maxLength={3}
        />}
        <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{regidesoSelected ? 'Currency paid to REGIDESO, separate from the customer wallet. USD requires a provider-supplied USD invoice balance.' : 'Currency submitted to the bill provider. Old records default to USD.'}</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="rank">Rank</label>
        <input id="rank" type="number" value={draft.rank} onChange={(e) => setDraft((prev) => ({ ...prev, rank: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="commissionPercentage">Commission (%)</label>
        <input id="commissionPercentage" type="number" step="0.01" value={draft.commissionPercentage} onChange={(e) => setDraft((prev) => ({ ...prev, commissionPercentage: e.target.value }))} />
      </div>
      {!regidesoSelected && <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="kwhPerUsd">kWh per USD</label>
        <input id="kwhPerUsd" type="number" step="0.0001" value={draft.kwhPerUsd} onChange={(e) => setDraft((prev) => ({ ...prev, kwhPerUsd: e.target.value }))} />
      </div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <input id="active" type="checkbox" checked={draft.active} onChange={(e) => setDraft((prev) => ({ ...prev, active: e.target.checked }))} />
        <label htmlFor="active">Active</label>
      </div>
      {zenditProviderSelected && renderZenditGroupedSearch()}
    </div>
  );

  const renderDiffStatus = (status) => {
    const style = statusStyle(status);
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', padding: '0.2rem 0.5rem', borderRadius: '999px', fontSize: '12px', fontWeight: 800, background: style.background, color: style.color, border: `1px solid ${style.border}`, whiteSpace: 'nowrap' }}>
        {status || 'UNCHANGED'}
      </span>
    );
  };

  const renderCatalogDiffTable = (title, items, columns) => (
    <div style={{ display: 'grid', gap: '0.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 800 }}>{title}</div>
        <span style={{ color: 'var(--muted)', fontSize: '12px', fontWeight: 700 }}>{items.length} row(s)</span>
      </div>
      <div className="table-scroll" style={{ border: '1px solid var(--border)', borderRadius: '10px', padding: 0 }}>
        <ResponsiveTable className="data-table" style={{ minWidth: '920px', width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {columns.map((col) => (
                <RegulatorField field={col} key={col.key}><th key={col.key} style={{ textAlign: 'left', padding: '0.65rem', borderBottom: '1px solid var(--border)', color: 'var(--muted)', fontSize: '12px' }}>{col.label}</th></RegulatorField>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={columns.length} style={{ padding: '0.9rem', color: 'var(--muted)', textAlign: 'center' }}>No differences returned.</td>
              </tr>
            )}
            {items.map((item, index) => (
              <RegulatorRecord record={item} key={`${title}-${item?.externalReference || item?.offerExternalReference || item?.optionExternalReference || index}`}><tr key={`${title}-${item?.externalReference || item?.offerExternalReference || item?.optionExternalReference || index}`} style={{ borderBottom: '1px solid var(--border)' }}>
                {columns.map((col) => (
                  <td key={col.key} style={{ padding: '0.65rem', verticalAlign: 'top', fontSize: '13px' }}>
                    {col.render ? col.render(item) : formatNullable(item?.[col.key])}
                  </td>
                ))}
              </tr></RegulatorRecord>
            ))}
          </tbody>
        </ResponsiveTable>
      </div>
    </div>
  );

  const renderCegawebCatalogPreview = () => {
    if (!cegawebCatalogPreview) return null;
    const offers = firstArray(cegawebCatalogPreview, ['offers', 'offerDiffs', 'offerChanges', 'offerResults']);
    const options = firstArray(cegawebCatalogPreview, ['options', 'optionDiffs', 'optionChanges', 'optionResults']);
    const links = firstArray(cegawebCatalogPreview, ['offerOptionRelationships', 'offerOptionLinks', 'offerOptions', 'links', 'offerOptionDiffs']);
    const warnings = firstArray(cegawebCatalogPreview, ['warnings']);
    const hasWarnings = warnings.length > 0;
    const canSync = Boolean(cegawebCatalogPreviewRequest) && !cegawebCatalogLoading && !cegawebCatalogApplying && (!hasWarnings || cegawebCatalogWarningsAcknowledged);
    const amountColumns = [
      { key: 'status', label: 'Status', render: (item) => renderDiffStatus(item?.status) },
      { key: 'externalReference', label: 'External ref' },
      { key: 'currentLabel', label: 'Current label' },
      { key: 'providerLabel', label: 'Provider label' },
      { key: 'currentPrice', label: 'Current price' },
      { key: 'providerPrice', label: 'Provider price' },
      { key: 'currentCurrency', label: 'Current currency' },
      { key: 'providerCurrency', label: 'Provider currency' },
      { key: 'computedOurPriceInUsd', label: 'Our price USD' }
    ];
    const linkColumns = [
      { key: 'status', label: 'Status', render: (item) => renderDiffStatus(item?.status) },
      { key: 'offerExternalReference', label: 'Offer ref', render: (item) => formatNullable(item?.offerExternalReference ?? item?.offerReference ?? item?.offerCode ?? item?.offerExternalRef) },
      { key: 'optionExternalReference', label: 'Option ref', render: (item) => formatNullable(item?.optionExternalReference ?? item?.optionReference ?? item?.optionCode ?? item?.optionExternalRef) },
      { key: 'offerLabel', label: 'Offer label', render: (item) => formatNullable(item?.offerLabel ?? item?.providerOfferLabel ?? item?.currentOfferLabel) },
      { key: 'optionLabel', label: 'Option label', render: (item) => formatNullable(item?.optionLabel ?? item?.providerOptionLabel ?? item?.currentOptionLabel) }
    ];

    return (
      <div style={{ display: 'grid', gap: '0.85rem' }}>
        <DetailGrid
          rows={[
            { label: 'Dry run', value: cegawebCatalogPreview.dryRun === false ? 'No' : 'Yes' },
            { label: 'Fetched at', value: cegawebCatalogPreview.fetchedAt || '—' },
            { label: 'Bill product code', value: cegawebCatalogPreview.billProductCode || '—' },
            { label: 'Provider', value: cegawebCatalogPreview.billProviderName || '—' },
            { label: 'Profile key', value: cegawebCatalogPreview.profileKey || selected?.cegawebProfileKey || '—' },
            { label: 'Warnings', value: warnings.length }
          ]}
        />

        {hasWarnings && (
          <div style={{ border: '1px solid #fed7aa', background: '#fff7ed', color: '#9a3412', borderRadius: '10px', padding: '0.75rem', display: 'grid', gap: '0.5rem' }}>
            <div style={{ fontWeight: 800 }}>Warnings</div>
            <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
              {warnings.map((warning, index) => (
                <li key={`warning-${index}`}>{formatWarning(warning)}</li>
              ))}
            </ul>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#9a3412', margin: 0 }}>
              <input
                type="checkbox"
                checked={cegawebCatalogWarningsAcknowledged}
                onChange={(e) => setCegawebCatalogWarningsAcknowledged(e.target.checked)}
                style={{ width: 'auto' }}
              />
              I reviewed these warnings
            </label>
          </div>
        )}

        {renderCatalogDiffTable('Offers', offers, amountColumns)}
        {renderCatalogDiffTable('Options', options, amountColumns)}
        {renderCatalogDiffTable('Offer-option relationships', links, linkColumns)}

        <div style={{ border: '1px solid #fed7aa', background: '#fff7ed', color: '#9a3412', borderRadius: '10px', padding: '0.75rem', fontSize: '13px' }}>
          MISSING_IN_PROVIDER offers are not deleted automatically. Review them manually because deleting an offer can affect historical reporting.
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={handleCegawebCatalogPreview} className="btn-neutral" disabled={cegawebCatalogLoading || cegawebCatalogApplying}>
            {cegawebCatalogLoading ? 'Previewing…' : 'Preview again'}
          </button>
          <button type="button" onClick={handleCegawebCatalogSync} className="btn-success" disabled={!canSync}>
            {cegawebCatalogApplying ? 'Applying…' : 'Apply catalog update'}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ fontWeight: 800, fontSize: '20px' }}>Bill Product ↔ Provider</div>
          <div style={{ color: '#6b7280' }}>Manage mapping with rank, active flag, and provider-specific metadata.</div>
        </div>
        <Link href="/dashboard/bills" style={{ padding: '0.55rem 0.9rem', borderRadius: '10px', border: '1px solid #e5e7eb', textDecoration: 'none', color: '#0f172a' }}>
          ← Bills hub
        </Link>
      </div>

      <div className="card" style={{ display: 'grid', gap: '0.85rem' }}>
        <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginRight: 'auto' }}>
            <div style={{ fontWeight: 800 }}>Filters</div>
            {activeAppliedFilterCount > 0 && <span style={{ padding: '0.18rem 0.5rem', borderRadius: '999px', border: '1px solid var(--border)', color: 'var(--muted)', fontSize: '12px', fontWeight: 800 }}>{activeAppliedFilterCount} applied</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <label htmlFor="page" style={{ margin: 0, fontSize: '13px' }}>Page</label>
            <input id="page" type="number" min={0} max={totalPages - 1} value={currentPage} onChange={(e) => setPage(Math.min(totalPages - 1, Math.max(0, Math.trunc(Number(e.target.value)) || 0)))} style={{ width: '4.5rem', padding: '0.4rem 0.55rem' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <label htmlFor="size" style={{ margin: 0, fontSize: '13px' }}>Size</label>
            <input id="size" type="number" min={1} max={200} value={size} onChange={(e) => { setSize(Math.min(200, Math.max(1, Math.trunc(Number(e.target.value)) || 1))); setPage(0); }} style={{ width: '4.5rem', padding: '0.4rem 0.55rem' }} />
          </div>
          <button type="button" onClick={fetchRows} disabled={loading} className="btn-primary btn-sm">{loading ? 'Loading…' : 'Refresh'}</button>
          <button type="button" onClick={openCreate} className="btn-success btn-sm">Add mapping</button>
          <button type="button" onClick={handleSeedGiftCards} className="btn-neutral btn-sm" disabled={seedingGiftCards}>{seedingGiftCards ? 'Seeding gift cards…' : 'Seed Gift Card Mappings'}</button>
          <button type="button" className="btn-neutral btn-sm" aria-expanded={showFilters} aria-controls="mapping-filters" onClick={() => setShowFilters(value => !value)}>{showFilters ? 'Hide filters' : 'Show filters'}</button>
        </div>
        <div style={{ color: 'var(--muted)', fontSize: '13px' }}>Filter mappings by product, provider, active state and provider currency.</div>
        {showFilters && <form id="mapping-filters" onSubmit={event => { event.preventDefault(); setPage(0); setAppliedFilters({ ...filters, q: filters.q.trim() }); }} style={{ display: 'grid', gap: '0.85rem' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="submit" className="btn-primary" disabled={loading}>Apply filters</button>
            <button type="button" className="btn-neutral" disabled={loading} onClick={() => { setFilters(emptyMappingFilters); setAppliedFilters(emptyMappingFilters); setPage(0); }}>Reset</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: '0.75rem' }}>
            <div><label htmlFor="mapping-search">Search</label><input id="mapping-search" value={filters.q} maxLength={200} placeholder="Name, code, ID, province or metadata" onChange={event => setFilters(value => ({ ...value, q: event.target.value }))} /></div>
            <div><label htmlFor="mapping-product">Product</label><CatalogSelect id="mapping-product" aria-label="Filter by bill product" kind="bill-product" records={filterProducts} value={filters.billProductId} onChange={event => setFilters(value => ({ ...value, billProductId: event.target.value }))}>
              <option value="">All products</option>{filterProducts.map(product => <option key={product.id} value={String(product.id)}>{product.displayName || product.name || `#${product.id}`}</option>)}
            </CatalogSelect></div>
            <div><label htmlFor="mapping-provider">Provider</label><CatalogSelect id="mapping-provider" aria-label="Filter by bill provider" kind="bill-provider" records={filterProviders} value={filters.billProviderId} onChange={event => setFilters(value => ({ ...value, billProviderId: event.target.value }))}>
              <option value="">All providers</option>{filterProviders.map(provider => <option key={provider.id} value={String(provider.id)}>{provider.displayName || provider.name || `#${provider.id}`}</option>)}
            </CatalogSelect></div>
            <div><label htmlFor="mapping-active">Active</label><select id="mapping-active" value={filters.active} onChange={event => setFilters(value => ({ ...value, active: event.target.value }))}><option value="">All states</option><option value="true">Active</option><option value="false">Inactive</option></select></div>
            <div><label htmlFor="mapping-currency">Provider currency</label><select id="mapping-currency" value={filters.providerCurrency} onChange={event => setFilters(value => ({ ...value, providerCurrency: event.target.value }))}><option value="">All currencies</option>{filterCurrencies.map(currency => <option key={currency} value={currency}>{currency}</option>)}</select></div>
          </div>
        </form>}
      </div>

      <div className="card" style={{ color: '#9a3412', fontSize: '13px', borderColor: '#fed7aa', background: '#fff7ed' }}>
        Reloadly Utilities bill payments are retired. Existing mappings remain visible for history, but they are read-only and cannot be selected for new or edited bill product mappings. Reloadly gift cards remain available through provider <strong>RELOADLY</strong>.
      </div>

      <div className="card" style={{ color: 'var(--muted)', fontSize: '13px' }}>
        Zendit utilities should be mapped as grouped billers, not one product per catalog row. Pick one grouped Zendit result by brand, country, and subtype, then save one <strong>Bill Product ↔ ZENDIT</strong> mapping. Fixed amounts and open-range variants stay underneath that one product.
      </div>

      {error && <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>{error}</div>}
      {info && <div className="card" style={{ color: '#15803d', fontWeight: 700 }}>{info}</div>}

      <DataTable columns={columns} rows={pageRows} page={currentPage} pageSize={size} totalPages={totalPages} totalElements={filteredRows.length} onPageChange={setPage} emptyLabel={loading ? 'Loading mappings…' : error ? 'Mappings could not be loaded' : 'No mappings found'} />

      {showCreate && (
        <div className="modal-backdrop">
          <div className="modal-surface" style={{ gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 700 }}>Add mapping</div>
              <button type="button" onClick={closeCreate} style={{ border: 'none', background: 'transparent', fontSize: '18px', cursor: 'pointer', color: 'var(--text)' }}>×</button>
            </div>
            <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0 }}>{renderForm()}</fieldset>
            {error && <div role="alert" style={{ color: 'var(--danger)' }}>{error}</div>}
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button type="button" onClick={closeCreate} disabled={saving} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>
                Cancel
              </button>
              <button type="button" onClick={handleCreate} disabled={saving} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: '#22c55e', color: '#fff' }}>
                {saving ? 'Creating…' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showEdit && (
        <div className="modal-backdrop">
          <div className="modal-surface" style={{ gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 700 }}>Edit mapping {selected?.id}</div>
              <button type="button" onClick={closeEdit} style={{ border: 'none', background: 'transparent', fontSize: '18px', cursor: 'pointer', color: 'var(--text)' }}>×</button>
            </div>
            <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0 }}>{renderForm()}</fieldset>
            {error && <div role="alert" style={{ color: 'var(--danger)' }}>{error}</div>}
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button type="button" onClick={closeEdit} disabled={saving} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>
                Cancel
              </button>
              <button type="button" onClick={handleUpdate} disabled={saving} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: '#f97316', color: '#fff' }}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDetail && (
        <div className="modal-backdrop">
          <div className="modal-surface" style={{ gap: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 700 }}>Details {selected?.id}</div>
              <button type="button" onClick={() => setShowDetail(false)} style={{ border: 'none', background: 'transparent', fontSize: '18px', cursor: 'pointer', color: 'var(--text)' }}>×</button>
            </div>
            <DetailGrid
              rows={[
                { label: 'ID', value: selected?.id },
                { label: 'Product', value: selected?.billProductName || selected?.billProductId },
                { label: 'Provider', value: selected?.billProviderName || selected?.billProviderId },
                { label: 'Provider currency', value: selected?.providerCurrency || 'USD' },
                ...(selected?.regidesoProvince ? [{ label: 'REGIDESO province', value: selected.regidesoProvince }] : []),
                { label: 'Zendit brand', value: selected?.zenditBrand ?? '—' },
                { label: 'Zendit country', value: selected?.zenditCountry ?? '—' },
                { label: 'Zendit subtype', value: selected?.zenditSubType ?? '—' },
                { label: 'Reloadly biller ID', value: selected?.reloadlyBillerId ?? '—' },
                { label: 'Reloadly service type', value: selected?.reloadlyServiceType ?? '—' },
                { label: 'Reloadly denomination', value: selected?.reloadlyDenominationType ?? '—' },
                { label: 'Reloadly requires invoice', value: selected?.reloadlyRequiresInvoice === null || selected?.reloadlyRequiresInvoice === undefined ? '—' : selected?.reloadlyRequiresInvoice ? 'Yes' : 'No' },
                { label: 'CegaWeb profile', value: selected?.cegawebProfileKey || '—' },
                { label: 'Rank', value: selected?.rank },
                { label: 'Commission (%)', value: selected?.commissionPercentage ?? '—' },
                { label: 'kWh per USD', value: selected?.kwhPerUsd ?? '—' },
                { label: 'Active', value: selected?.active ? 'Yes' : 'No' },
                { label: 'Created at', value: selected?.createdAt },
                { label: 'Updated at', value: selected?.updatedAt }
              ]}
            />
          </div>
        </div>
      )}

      {showCegawebCatalogRefresh && (
        <div className="modal-backdrop">
          <div className="modal-surface" style={{ gap: '0.85rem', width: 'min(1180px, 96vw)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ display: 'grid', gap: '0.2rem' }}>
                <div style={{ fontWeight: 800 }}>Refresh catalog from CGAWEB</div>
                <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
                  {selected?.billProductName || selected?.billProductId} → {selected?.billProviderName || selected?.billProviderId} · Mapping #{selected?.id}
                </div>
              </div>
              <button type="button" onClick={closeCegawebCatalogRefresh} style={{ border: 'none', background: 'transparent', fontSize: '18px', cursor: 'pointer', color: 'var(--text)' }}>×</button>
            </div>

            <div style={{ border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1d4ed8', borderRadius: '10px', padding: '0.75rem', fontSize: '13px', fontWeight: 700 }}>
              Run Preview first. Apply uses the exact same request body from the latest successful preview.
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cegawebCatalogSubscriberNumber">Subscriber number</label>
                <input
                  id="cegawebCatalogSubscriberNumber"
                  type="number"
                  min="1"
                  value={cegawebCatalogDraft.subscriberNumber}
                  onChange={(e) => setCegawebCatalogDraft((prev) => ({ ...prev, subscriberNumber: e.target.value }))}
                  placeholder="35385357"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cegawebCatalogSubscriptionNumber">Subscription number</label>
                <input
                  id="cegawebCatalogSubscriptionNumber"
                  type="number"
                  min="1"
                  value={cegawebCatalogDraft.subscriptionNumber}
                  onChange={(e) => setCegawebCatalogDraft((prev) => ({ ...prev, subscriptionNumber: e.target.value }))}
                  placeholder="1"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cegawebCatalogDuration">Duration</label>
                <input
                  id="cegawebCatalogDuration"
                  value={cegawebCatalogDraft.duration}
                  onChange={(e) => setCegawebCatalogDraft((prev) => ({ ...prev, duration: e.target.value }))}
                  placeholder="30J"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cegawebCatalogDistributor">Distributor override</label>
                <input
                  id="cegawebCatalogDistributor"
                  value={cegawebCatalogDraft.distributor}
                  onChange={(e) => setCegawebCatalogDraft((prev) => ({ ...prev, distributor: e.target.value }))}
                  placeholder="Configured default"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label htmlFor="cegawebCatalogUser">User override</label>
                <input
                  id="cegawebCatalogUser"
                  value={cegawebCatalogDraft.user}
                  onChange={(e) => setCegawebCatalogDraft((prev) => ({ ...prev, user: e.target.value }))}
                  placeholder="Configured default"
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap' }}>
              {[
                ['updateLabels', 'Update labels'],
                ['updatePrices', 'Update prices'],
                ['replaceOfferOptionLinks', 'Replace offer-option links']
              ].map(([key, label]) => (
                <RegulatorField field={key} key={key}><label key={key} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text)', margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(cegawebCatalogDraft[key])}
                    onChange={(e) => setCegawebCatalogDraft((prev) => ({ ...prev, [key]: e.target.checked }))}
                    style={{ width: 'auto' }}
                  />
                  {label}
                </label></RegulatorField>
              ))}
            </div>

            {cegawebCatalogError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{cegawebCatalogError}</div>}

            {!cegawebCatalogPreview && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" onClick={closeCegawebCatalogRefresh} className="btn-neutral" disabled={cegawebCatalogLoading || cegawebCatalogApplying}>
                  Cancel
                </button>
                <button type="button" onClick={handleCegawebCatalogPreview} className="btn-primary" disabled={cegawebCatalogLoading || cegawebCatalogApplying}>
                  {cegawebCatalogLoading ? 'Previewing…' : 'Preview catalog changes'}
                </button>
              </div>
            )}

            {renderCegawebCatalogPreview()}
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="modal-backdrop">
          <div className="modal-surface" style={{ gap: '0.6rem' }}>
            <div style={{ fontWeight: 800 }}>Confirm delete</div>
            <div style={{ color: 'var(--muted)' }}>
              Delete mapping for <strong>{confirmDelete.billProductName || confirmDelete.billProductId}</strong> → <strong>{confirmDelete.billProviderName || confirmDelete.billProviderId}</strong>? This cannot be undone.
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" onClick={() => setConfirmDelete(null)} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>
                Cancel
              </button>
              <button type="button" onClick={handleDelete} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: '#b91c1c', color: '#fff' }}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
