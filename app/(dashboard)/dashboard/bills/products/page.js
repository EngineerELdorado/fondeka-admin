'use client';

import { CountrySelect } from '@/components/CountrySelect';

import { PresentationSelect, NonRegulatorContent, PresentationLink as Link } from '@/components/RegulatorPresentation';

import { regulatorVisibleFields, isRegulatorRestrictedRecord } from '@/lib/regulator-presentation';

import { useAuth } from '@/contexts/AuthContext';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { DataTable } from '@/components/DataTable';
import TableText from '@/components/TableCell';
import { TV_FLOWS, tvSubscriptionFlowPayload } from '@/lib/manual-tv';
import BillProductApiAvailability, { supportsBillProductApi, useBillProductApiAvailability } from '@/components/bills/BillProductApiAvailability';

const emptyState = {
  name: '',
  code: '',
  displayName: '',
  description: '',
  descriptionEn: '',
  descriptionFr: '',
  type: '',
  tvSubscriptionFlow: 'SUBSCRIPTION_LOOKUP',
  giftCard: false,
  giftCardUsageType: '',
  returnAsCardProduct: false,
  cardProductBackgroundImageUrl: '',
  cardProductMinAppVersion: '',
  logoUrl: '',
  rank: '',
  countryIds: [],
  active: true,
  available: true,
  paymentsEligibleForLoanEligibility: true
};

const emptyFilters = {
  q: '',
  countryId: '',
  countryCode: '',
  includeGlobal: '',
  providerId: '',
  mappingId: '',
  providerName: '',
  providerQuery: '',
  providerActive: '',
  billProviderActive: '',
  hasProvider: '',
  minProviderRank: '',
  maxProviderRank: '',
  providerCurrency: '',
  cegawebProfileKey: '',
  reloadlyBillerId: '',
  reloadlyServiceType: '',
  reloadlyDenominationType: '',
  reloadlyRequiresInvoice: '',
  zenditOfferId: '',
  zenditOfferName: '',
  zenditPriceType: '',
  zenditBrand: '',
  zenditCountry: '',
  zenditSubType: '',
  type: '',
  name: '',
  code: '',
  active: '',
  available: '',
  giftCard: '',
  giftCardUsageType: '',
  returnAsCardProduct: '',
  paymentsEligibleForLoanEligibility: '',
  minRank: '',
  maxRank: '',
  hasCountries: '',
  hasLogo: '',
  hasDescription: '',
  hasCardProductBackgroundImage: '',
  hasCardProductMinAppVersion: ''
};

const typeOptions = ['TELEVISION', 'ELECTRICITY', 'INTERNET', 'WATER', 'STREAMING', 'ENTERTAINMENT', 'TRAVELLING', 'AIRTIME', 'DATA', 'BUNDLES', 'OTHERS'];
const giftCardUsageTypeOptions = ['UNIQUE_USAGE', 'MULTIPLE_USAGE'];
const nameOptions = ['CANAL_PLUS', 'CANAL_BOX', 'STARLINK', 'LIQUID', 'SOCODEE', 'VIRUNGA', 'SNEL', 'DSTV', 'STARTIMES', 'REGIDESO', 'NETFLIX', 'SPOTIFY', 'APP_STORE', 'APPLE', 'GOOGLE_PLAY', 'AIRBNB', 'UBER', 'AIRTIME', 'DATA', 'BUNDLES'];
const codeOptions = [
  'CANAL_PLUS_RWANDA',
  'CANAL_PLUS_DRC',
  'CANAL_PLUS_BURUNDI',
  'CANAL_BOX',
  'STARLINK',
  'SOCODEE',
  'VIRUNGA',
  'SNEL',
  'SNEL_KINSHASA',
  'SNEL_GOMA',
  'SNEL_BUKAVU',
  'LIQUID',
  'DSTV',
  'STARTIMES',
  'REGIDESO',
  'NETFLIX',
  'SPOTIFY',
  'APP_STORE',
  'APPLE',
  'GOOGLE_PLAY',
  'AIRBNB',
  'UBER',
  'AIRTIME',
  'DATA',
  'BUNDLES'
];

const booleanFilterOptions = [
  { value: '', label: 'Any' },
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' }
];

const filterGroups = [
  {
    title: 'Filters',
    fields: [
      { key: 'q', label: 'Search', placeholder: 'sbee, Netflix, code...' },
      { key: 'countryCode', label: 'Country', type: 'country' },
      { key: 'type', label: 'Type', options: ['', ...typeOptions] },
      { key: 'includeGlobal', label: 'Include global', type: 'boolean' },
      { key: 'active', label: 'Active', type: 'boolean' },
      { key: 'available', label: 'Available', type: 'boolean' },
      { key: 'giftCardUsageType', label: 'Gift card usage', options: ['', ...giftCardUsageTypeOptions] },
      { key: 'returnAsCardProduct', label: 'Card product', type: 'boolean' }
    ]
  }
];

const countActiveFilters = (source) =>
  Object.values(source || {}).filter((value) => String(value || '').trim() !== '').length;

const toPayload = (state) => ({
  name: state.name,
  code: state.code,
  displayName: state.displayName,
  description: state.description || null,
  descriptionEn: state.descriptionEn || null,
  descriptionFr: state.descriptionFr || null,
  type: state.type,
  ...tvSubscriptionFlowPayload(state),
  giftCard: Boolean(state.giftCard),
  giftCardUsageType: state.giftCard && state.giftCardUsageType ? state.giftCardUsageType : null,
  returnAsCardProduct: Boolean(state.giftCard && state.returnAsCardProduct),
  cardProductBackgroundImageUrl: state.giftCard && state.cardProductBackgroundImageUrl ? state.cardProductBackgroundImageUrl : null,
  cardProductMinAppVersion: state.giftCard && state.returnAsCardProduct && state.cardProductMinAppVersion ? state.cardProductMinAppVersion : null,
  logoUrl: state.logoUrl || null,
  countryIds: Array.isArray(state.countryIds) ? state.countryIds.map((id) => Number(id)).filter((n) => !Number.isNaN(n)) : [],
  rank: state.rank === '' ? null : Number(state.rank),
  active: Boolean(state.active),
  available: Boolean(state.available),
  paymentsEligibleForLoanEligibility: Boolean(state.paymentsEligibleForLoanEligibility)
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

export default function BillProductsPage() {
  const apiAvailability = useBillProductApiAvailability();
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [formError, setFormError] = useState(null);
  const [formSaving, setFormSaving] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [draft, setDraft] = useState(emptyState);
  const [selected, setSelected] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [countries, setCountries] = useState([]);
  const [countriesLoading, setCountriesLoading] = useState(false);
  const [countriesError, setCountriesError] = useState(null);
  const [countriesRevision, setCountriesRevision] = useState(0);
  const [filterFeedback, setFilterFeedback] = useState('');

  const fetchRows = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('size', String(size));
      const activeFilterCount = countActiveFilters(appliedFilters);
      Object.entries(appliedFilters).forEach(([key, value]) => {
        const trimmed = String(value || '').trim();
        if (trimmed) params.set(key, trimmed);
      });
      const res = await api.billProducts.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      setRows(list || []);
      setFilterFeedback(
        activeFilterCount > 0
          ? `${activeFilterCount} filter${activeFilterCount === 1 ? '' : 's'} applied. Loaded ${(list || []).length} visible row${(list || []).length === 1 ? '' : 's'}.`
          : ''
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRows();
  }, [page, size, appliedFilters]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const loadCountries = async () => {
      setCountriesError(null);
      setCountriesLoading(true);
      try {
        const res = await api.countries.options();
        const list = Array.isArray(res) ? res : res?.content || [];
        setCountries(list || []);
      } catch (err) {
        setCountries([]);
        setCountriesError(err.message || 'Failed to load countries');
      }
      setCountriesLoading(false);
    };
    loadCountries();
  }, [countriesRevision]);

  const columns = useMemo(() => [
    {
      key: 'displayName',
      label: 'Display',
      render: (row) => (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <TableText value={row.displayName} label="Bill product" />
          {row.available === false && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                borderRadius: '999px',
                border: '1px solid #f8d5a2',
                background: '#fff7ed',
                color: '#9a3412',
                padding: '0.18rem 0.55rem',
                fontWeight: 700,
                fontSize: '12px'
              }}
            >
              Unavailable
            </span>
          )}
        </div>
      )
    },
    { key: 'type', label: 'Type', render: (row) => row.type === 'TELEVISION' ? `TV · ${row.tvSubscriptionFlow === 'MANUAL_SELECTION' ? 'Manual' : 'Lookup'}` : row.type },
    {
      key: 'giftCard',
      label: 'Gift card',
      render: (row) => (row.giftCard ? 'Yes' : 'No')
    },
    {
      key: 'returnAsCardProduct',
      label: 'Card product',
      render: (row) => (row.giftCard && row.returnAsCardProduct ? 'Yes' : 'No')
    },
    {
      key: 'giftCardUsageType',
      label: 'Usage',
      render: (row) => (row.giftCard ? (row.giftCardUsageType || '—') : '—')
    },
    {
      key: 'cardProductMinAppVersion',
      label: 'Min app',
      render: (row) => (row.giftCard && row.returnAsCardProduct ? (row.cardProductMinAppVersion || '—') : '—')
    },
    {
      key: 'country',
      label: 'Countries',
      render: (row) => {
        const names = row.countryNames || row.countryName || [];
        const codes = row.countryCodes || row.countryCode || [];
        const ids = row.countryIds || row.countryId || [];
        const list = Array.isArray(names) && names.length > 0
          ? names
          : Array.isArray(codes) && codes.length > 0
            ? codes
            : Array.isArray(ids) && ids.length > 0
              ? ids
              : [];
        if (list.length === 0) return 'Global';
        return list.join(', ');
      }
    },
    { key: 'rank', label: 'Rank' },
    { key: 'active', label: 'Active' },
    { key: 'apiAvailability', label: 'API opt-in', render: row => <BillProductApiAvailability product={row} settings={apiAvailability} /> },
    {
      key: 'available',
      label: 'Available',
      render: (row) => (row.available === false ? 'No' : 'Yes')
    },
    {
      key: 'paymentsEligibleForLoanEligibility',
      label: 'Loan eligibility',
      render: (row) => (row.paymentsEligibleForLoanEligibility !== false ? 'Counts' : 'Excluded')
    },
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
  ], [apiAvailability]);

  const openCreate = () => {
    setDraft(emptyState);
    setShowCreate(true);
    setInfo(null);
    setError(null);
    setFormError(null);
  };

  const openEdit = (row) => {
    if (supportsBillProductApi(row)) void apiAvailability.readCode(row.code);
    setSelected(row);
    setDraft({
      name: row.name ?? '',
      code: row.code ?? '',
      displayName: row.displayName ?? '',
      description: row.description ?? '',
      descriptionEn: row.descriptionEn ?? row.description_en ?? '',
      descriptionFr: row.descriptionFr ?? row.description_fr ?? '',
      type: row.type ?? '',
      tvSubscriptionFlow: row.tvSubscriptionFlow ?? 'SUBSCRIPTION_LOOKUP',
      giftCard: Boolean(row.giftCard),
      giftCardUsageType: row.giftCardUsageType ?? '',
      returnAsCardProduct: Boolean(row.returnAsCardProduct),
      cardProductBackgroundImageUrl: row.cardProductBackgroundImageUrl ?? '',
      cardProductMinAppVersion: row.cardProductMinAppVersion ?? '',
      logoUrl: row.logoUrl ?? '',
      countryIds: row.countryIds || [],
      rank: row.rank ?? '',
      active: Boolean(row.active),
      available: row.available !== false,
      paymentsEligibleForLoanEligibility: row.paymentsEligibleForLoanEligibility !== false
    });
    setShowEdit(true);
    setInfo(null);
    setError(null);
    setFormError(null);
  };

  const closeCreate = () => {
    setShowCreate(false);
    setDraft(emptyState);
    setFormError(null);
  };

  const closeEdit = () => {
    setShowEdit(false);
    setDraft(emptyState);
    setSelected(null);
    setFormError(null);
  };

  const openDetail = (row) => {
    if (supportsBillProductApi(row)) void apiAvailability.readCode(row.code);
    setSelected(row);
    setShowDetail(true);
    setInfo(null);
    setError(null);
  };

  const handleCreate = async () => {
    setError(null);
    setInfo(null);
    setFormError(null);
    setFormSaving(true);
    try {
      await api.billProducts.create(toPayload(draft));
      setInfo('Created bill product.');
      setShowCreate(false);
      fetchRows();
    } catch (err) {
      setFormError(err?.message || 'Failed to create bill product');
    } finally {
      setFormSaving(false);
    }
  };

  const handleUpdate = async () => {
    if (!selected?.id) return;
    setError(null);
    setInfo(null);
    setFormError(null);
    setFormSaving(true);
    try {
      await api.billProducts.update(selected.id, toPayload(draft));
      setInfo(`Updated bill product ${selected.id}.`);
      setShowEdit(false);
      fetchRows();
    } catch (err) {
      setFormError(err?.message || 'Failed to update bill product');
    } finally {
      setFormSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete?.id) return;
    const id = confirmDelete.id;
    setError(null);
    setInfo(null);
    try {
      await api.billProducts.remove(id);
      setInfo(`Deleted bill product ${id}.`);
      setConfirmDelete(null);
      fetchRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const renderFilterField = (field) => {
    const value = filters[field.key] || '';
    const inputId = `bill-product-filter-${field.key}`;
    const update = (nextValue) => setFilters((prev) => ({ ...prev, [field.key]: nextValue }));
    if (field.type === 'country') {
      return (
        <div key={field.key} style={{ display: 'grid', gap: '0.25rem' }}>
          <label htmlFor={inputId}>{field.label}</label>
          <CountrySelect records={countries} id={inputId} value={value} onChange={(e) => update(e.target.value)} disabled={countriesLoading}>
            <option value="">Any</option>
            {countries.map((country) => {
              const code = country?.alpha2Code || country?.alpha3Code || country?.isoCode || country?.code || country?.countryCode || '';
              const name = country?.name || country?.displayName || code;
              if (!code) return null;
              return (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(country)} key={country?.id || code} value={code}>
                  {name} ({code})
                </option>
              );
            })}
          </CountrySelect>
          {countriesError && <div style={{ color: '#b91c1c', fontSize: '12px', fontWeight: 700 }}>{countriesError}</div>}
        </div>
      );
    }
    if (field.type === 'boolean') {
      return (
        <div key={field.key} style={{ display: 'grid', gap: '0.25rem' }}>
          <label htmlFor={inputId}>{field.label}</label>
          <PresentationSelect id={inputId} value={value} onChange={(e) => update(e.target.value)}>
            {booleanFilterOptions.map((option) => (
              <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option.value || 'any'} value={option.value}>
                {option.label}
              </option>
            ))}
          </PresentationSelect>
        </div>
      );
    }
    if (Array.isArray(field.options)) {
      return (
        <div key={field.key} style={{ display: 'grid', gap: '0.25rem' }}>
          <label htmlFor={inputId}>{field.label}</label>
          <PresentationSelect id={inputId} value={value} onChange={(e) => update(e.target.value)}>
            {field.options.map((option) => (
              <option data-regulator-restricted={isRegulatorRestrictedRecord(option)} key={option || 'any'} value={option}>
                {option || 'Any'}
              </option>
            ))}
          </PresentationSelect>
        </div>
      );
    }
    return (
      <div key={field.key} style={{ display: 'grid', gap: '0.25rem' }}>
        <label htmlFor={inputId}>{field.label}</label>
        <input id={inputId} value={value} onChange={(e) => update(e.target.value)} placeholder={field.placeholder || ''} />
      </div>
    );
  };

  const allFilterFields = filterGroups.flatMap((group) => group.fields);
  const activeAppliedFilterCount = countActiveFilters(appliedFilters);

  const renderForm = () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="name">Name</label>
        <PresentationSelect
          id="name"
          value={draft.name}
          onChange={(e) => {
            const nextName = e.target.value;
            const autoGiftCard = ['NETFLIX', 'SPOTIFY', 'APP_STORE', 'GOOGLE_PLAY', 'APPLE', 'AIRBNB', 'UBER'].includes(nextName);
            const autoType = ['AIRBNB', 'UBER'].includes(nextName) ? 'TRAVELLING' : 'ENTERTAINMENT';
            setDraft((p) => ({
              ...p,
              name: nextName,
              giftCard: autoGiftCard ? true : p.giftCard,
              type: autoGiftCard && !p.type ? autoType : p.type
            }));
          }}
        >
          <option value="">Select name</option>
          {nameOptions.map((opt) => (
            <option data-regulator-restricted={isRegulatorRestrictedRecord(opt)} key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </PresentationSelect>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="code">Code</label>
        <PresentationSelect
          id="code"
          value={draft.code}
          onChange={(e) => {
            const nextCode = e.target.value;
            const autoGiftCard = ['NETFLIX', 'SPOTIFY', 'APP_STORE', 'GOOGLE_PLAY', 'APPLE', 'AIRBNB', 'UBER'].includes(nextCode);
            const autoType = ['AIRBNB', 'UBER'].includes(nextCode) ? 'TRAVELLING' : 'ENTERTAINMENT';
            setDraft((p) => ({
              ...p,
              code: nextCode,
              giftCard: autoGiftCard ? true : p.giftCard,
              type: autoGiftCard && !p.type ? autoType : p.type
            }));
          }}
        >
          <option value="">Select code</option>
          {codeOptions.map((opt) => (
            <option data-regulator-restricted={isRegulatorRestrictedRecord(opt)} key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </PresentationSelect>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="displayName">Display name</label>
        <input id="displayName" value={draft.displayName} onChange={(e) => setDraft((p) => ({ ...p, displayName: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="description">Description (fallback)</label>
        <textarea
          id="description"
          value={draft.description}
          onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
          rows={2}
          placeholder="Generic fallback description"
        />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="descriptionEn">Description (EN)</label>
        <textarea
          id="descriptionEn"
          value={draft.descriptionEn}
          onChange={(e) => setDraft((p) => ({ ...p, descriptionEn: e.target.value }))}
          rows={2}
          placeholder="English description"
        />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="descriptionFr">Description (FR)</label>
        <textarea
          id="descriptionFr"
          value={draft.descriptionFr}
          onChange={(e) => setDraft((p) => ({ ...p, descriptionFr: e.target.value }))}
          rows={2}
          placeholder="Description française"
        />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="type">Type</label>
        <PresentationSelect id="type" value={draft.type} onChange={(e) => setDraft((p) => ({ ...p, type: e.target.value, tvSubscriptionFlow: e.target.value === 'TELEVISION' ? p.tvSubscriptionFlow : 'SUBSCRIPTION_LOOKUP' }))}>
          <option value="">Select type</option>
          {typeOptions.map((opt) => (
            <option data-regulator-restricted={isRegulatorRestrictedRecord(opt)} key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </PresentationSelect>
      </div>
      {draft.type === 'TELEVISION' ? <div style={{ display: 'grid', gap: '.35rem', gridColumn: '1 / -1' }}>
        <label htmlFor="tvSubscriptionFlow">TV subscription flow</label>
        <PresentationSelect id="tvSubscriptionFlow" disabled={formSaving} value={draft.tvSubscriptionFlow} onChange={(event) => setDraft((previous) => ({ ...previous, tvSubscriptionFlow: event.target.value }))}>
          {!Object.hasOwn(TV_FLOWS, draft.tvSubscriptionFlow) ? <option value={draft.tvSubscriptionFlow} disabled>Unsupported flow: {draft.tvSubscriptionFlow}</option> : null}
          {Object.entries(TV_FLOWS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </PresentationSelect>
        <small style={{ color: 'var(--muted)' }}>{draft.tvSubscriptionFlow === 'MANUAL_SELECTION' ? 'Customers select stored offers and options. Verified collection moves the payment to manual intervention and notifies staff. Staff must activate the selection before confirming fulfillment.' : 'Look up the current subscription for renewal, change and reactivation.'}</small>
        <details><summary>Catalogue and rollout</summary><p>Configure Congo and Rwanda on their own product records. Manual selection requires active offers, options and associations with real external codes, all priced in the same provider currency. A free option must be stored explicitly at zero. Accepted manual payments keep their fulfillment flow after a setting change.</p><div style={{ display: 'flex', flexWrap: 'wrap', gap: '.75rem' }}><Link href="/dashboard/bills/offers">Offers</Link><Link href="/dashboard/bills/options">Options</Link><Link href="/dashboard/bills/offer-options">Associations</Link><Link href="/dashboard/bills/manual-tv">Manual TV queue</Link></div><p>Deploy the manual TV backend and migration before enabling this mode.</p></details>
      </div> : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <input
          id="giftCard"
          type="checkbox"
          checked={draft.giftCard}
          onChange={(e) => setDraft((p) => ({
            ...p,
            giftCard: e.target.checked,
            giftCardUsageType: e.target.checked ? p.giftCardUsageType : '',
            returnAsCardProduct: e.target.checked ? p.returnAsCardProduct : false,
            cardProductBackgroundImageUrl: e.target.checked ? p.cardProductBackgroundImageUrl : '',
            cardProductMinAppVersion: e.target.checked ? p.cardProductMinAppVersion : ''
          }))}
        />
        <label htmlFor="giftCard">Gift card product</label>
      </div>
      {draft.giftCard && (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="giftCardUsageType">Gift card usage type</label>
            <PresentationSelect
              id="giftCardUsageType"
              value={draft.giftCardUsageType}
              onChange={(e) => setDraft((p) => ({ ...p, giftCardUsageType: e.target.value }))}
            >
              <option value="">Unset</option>
              {giftCardUsageTypeOptions.map((opt) => (
                <option data-regulator-restricted={isRegulatorRestrictedRecord(opt)} key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </PresentationSelect>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <input
              id="returnAsCardProduct"
              type="checkbox"
              checked={draft.returnAsCardProduct}
              onChange={(e) => setDraft((p) => ({
                ...p,
                returnAsCardProduct: e.target.checked,
                cardProductMinAppVersion: e.target.checked ? p.cardProductMinAppVersion : ''
              }))}
            />
            <label htmlFor="returnAsCardProduct">Show as card product</label>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label htmlFor="cardProductBackgroundImageUrl">Card product background image URL</label>
            <input
              id="cardProductBackgroundImageUrl"
              value={draft.cardProductBackgroundImageUrl}
              onChange={(e) => setDraft((p) => ({ ...p, cardProductBackgroundImageUrl: e.target.value }))}
              placeholder="https://..."
            />
          </div>
          {draft.returnAsCardProduct && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="cardProductMinAppVersion">Card product minimum app version</label>
              <input
                id="cardProductMinAppVersion"
                value={draft.cardProductMinAppVersion}
                onChange={(e) => setDraft((p) => ({ ...p, cardProductMinAppVersion: e.target.value }))}
                placeholder="2.5.0"
              />
            </div>
          )}
        </>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', position: 'relative' }}>
        <label htmlFor="countryIds">Countries (optional)</label>
        <CountrySelect id="countryIds" aria-label="Product countries" records={countries} multiple value={draft.countryIds.map(String)} loading={countriesLoading} disabled={formSaving} onChange={(event) => setDraft((previous) => ({ ...previous, countryIds: Array.from(event.target.selectedOptions, (option) => option.value) }))}>
          <option value="">Global (no countries selected)</option>
          {countries.map((country) => <option key={country.id} value={country.id} data-regulator-restricted={isRegulatorRestrictedRecord(country)}>{country.name} ({country.alpha2Code})</option>)}
        </CountrySelect>
        {countriesError ? <div role="alert">{countriesError} <button type="button" className="btn-neutral btn-sm" onClick={() => setCountriesRevision((value) => value + 1)}>Retry countries</button></div> : null}
        <div style={{ color: 'var(--muted)', fontSize: '12px' }}>Leave empty for a global product.</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="logoUrl">Logo URL (optional)</label>
        <input
          id="logoUrl"
          value={draft.logoUrl}

          onChange={(e) => setDraft((p) => ({ ...p, logoUrl: e.target.value }))}
          placeholder="https://..."
        />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="rank">Rank</label>
        <input id="rank" type="number" value={draft.rank}  onChange={(e) => setDraft((p) => ({ ...p, rank: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <input id="active" type="checkbox" checked={draft.active} onChange={(e) => setDraft((p) => ({ ...p, active: e.target.checked }))} />
        <label htmlFor="active">Active</label>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <input id="available" type="checkbox" checked={draft.available} onChange={(e) => setDraft((p) => ({ ...p, available: e.target.checked }))} />
        <label
          htmlFor="available"
          title="Use when provider is temporarily down. Purchases will be blocked."
          style={{ margin: 0, cursor: 'help' }}
        >
          Available
        </label>
      </div>
      <div style={{ gridColumn: '1 / -1', display: 'grid', gap: '0.35rem', padding: '0.8rem', border: '1px solid var(--border)', borderRadius: '12px', background: 'color-mix(in srgb, var(--surface) 96%, var(--accent-soft) 4%)' }}>
        <NonRegulatorContent><label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
          <input
            id="paymentsEligibleForLoanEligibility"
            type="checkbox"
            checked={draft.paymentsEligibleForLoanEligibility}
            onChange={(e) => setDraft((p) => ({ ...p, paymentsEligibleForLoanEligibility: e.target.checked }))}
          />
          <span>Payments count toward loan eligibility</span>
        </label></NonRegulatorContent>
        <NonRegulatorContent><div style={{ color: 'var(--muted)', fontSize: '12px' }}>
          If enabled, new bill-payment transactions for this product can contribute to customer loan eligibility.
        </div></NonRegulatorContent>
        <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
          Turning this off affects future payments only. It does not change past transactions.
        </div>
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ fontWeight: 800, fontSize: '20px' }}>Bill Products</div>
          <div style={{ color: 'var(--muted)' }}>Manage products and their Business API opt-in.</div>
        </div>
        <Link href="/dashboard/bills" style={{ padding: '0.55rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border)', textDecoration: 'none', color: 'var(--text)' }}>
          ← Bills hub
        </Link>
      </div>

      <div className="card" style={{ display: 'grid', gap: '0.85rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div style={{ fontWeight: 800 }}>Filters</div>
              {activeAppliedFilterCount > 0 && (
                <span style={{ padding: '0.18rem 0.5rem', borderRadius: '999px', border: '1px solid var(--border)', color: 'var(--muted)', fontSize: '12px', fontWeight: 800 }}>
                  {activeAppliedFilterCount} applied
                </span>
              )}
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>
              Filter bill products by product, provider mapping, country, catalog metadata, and presence fields.
            </div>
            {filterFeedback && <div style={{ color: '#15803d', fontSize: '13px', fontWeight: 700 }}>{filterFeedback}</div>}
          </div>
          <button type="button" className="btn-neutral btn-sm" onClick={() => setShowFilters((prev) => !prev)}>
            {showFilters ? 'Hide filters' : 'Show filters'}
          </button>
        </div>
        {showFilters && (
          <>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setPage(0);
                  setAppliedFilters(filters);
                }}
                disabled={loading}
              >
                {loading ? 'Applying…' : 'Apply filters'}
              </button>
              <button
                type="button"
                className="btn-neutral"
                onClick={() => {
                  setFilters(emptyFilters);
                  setAppliedFilters(emptyFilters);
                  setFilterFeedback('');
                  setPage(0);
                }}
                disabled={loading}
              >
                Reset
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: '0.75rem' }}>
              {allFilterFields.map(renderFilterField)}
            </div>
          </>
        )}
      </div>

      <div className="card" style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <div>
          <label htmlFor="page">Page</label>
          <input id="page" type="number" min={0} value={page} onChange={(e) => setPage(Number(e.target.value))} />
        </div>
        <div>
          <label htmlFor="size">Size</label>
          <input id="size" type="number" min={1} value={size} onChange={(e) => setSize(Number(e.target.value))} />
        </div>
        <button
          type="button"
          onClick={fetchRows}
          disabled={loading}
          style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--accent)', color: '#fff' }}
        >
          {loading ? 'Loading…' : 'Refresh'}
        </button>
        <button type="button" className="btn-neutral" disabled={Boolean(apiAvailability.busy)} onClick={() => void apiAvailability.refresh()}>Refresh API settings</button>
        <button
          type="button"
          onClick={openCreate}
          style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: '#22c55e', color: '#fff' }}
        >
          Add product
        </button>
      </div>

      {error && <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>{error}</div>}
      {info && <div className="card" style={{ color: '#15803d', fontWeight: 700 }}>{info}</div>}
      {apiAvailability.error && <div className="alert alert-error" role="alert">API settings: {apiAvailability.error} Product management remains available.</div>}

      <small style={{ color: 'var(--muted)' }}>API opt-in is the global product setting. Account overrides, category rollout and product activation still apply.</small>

      <DataTable columns={columns} rows={rows} page={page} pageSize={size} onPageChange={setPage} emptyLabel="No bill products found" />

      {showCreate && (
        <Modal title="Add bill product" onClose={closeCreate}>
          {renderForm()}
          {formError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{formError}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={closeCreate} disabled={formSaving} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>
              Cancel
            </button>
            <button type="button" onClick={handleCreate} disabled={formSaving} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: '#22c55e', color: '#fff' }}>
              {formSaving ? 'Creating…' : 'Create'}
            </button>
          </div>
        </Modal>
      )}

      {showEdit && (
        <Modal title={`Edit bill product ${selected?.id}`} onClose={closeEdit}>
          {renderForm()}
          {supportsBillProductApi(selected) && <BillProductApiAvailability product={selected} settings={apiAvailability} detailed disabled={draft.code !== selected.code || draft.type !== selected.type || draft.giftCard !== Boolean(selected.giftCard)} />}
          {formError && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{formError}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={closeEdit} disabled={formSaving} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>
              Cancel
            </button>
            <button type="button" onClick={handleUpdate} disabled={formSaving} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: '#f97316', color: '#fff' }}>
              {formSaving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </Modal>
      )}

      {showDetail && (
        <Modal title={`Details ${selected?.id}`} onClose={() => setShowDetail(false)}>
          {supportsBillProductApi(selected) && <BillProductApiAvailability product={selected} settings={apiAvailability} detailed />}
          <DetailGrid
            rows={[
              { label: 'ID', value: selected?.id },
              { label: 'Code', value: selected?.code },
              { label: 'Name', value: selected?.name },
              { label: 'Display', value: selected?.displayName },
              { label: 'Description (fallback)', value: selected?.description || '—' },
              { label: 'Description (EN)', value: selected?.descriptionEn || selected?.description_en || '—' },
              { label: 'Description (FR)', value: selected?.descriptionFr || selected?.description_fr || '—' },
              { label: 'Type', value: selected?.type },
              ...(selected?.type === 'TELEVISION' ? [{ label: 'TV subscription flow', value: TV_FLOWS[selected?.tvSubscriptionFlow ?? 'SUBSCRIPTION_LOOKUP'] || selected?.tvSubscriptionFlow }] : []),
              { label: 'Gift card', value: selected?.giftCard ? 'Yes' : 'No' },
              { label: 'Gift card usage type', value: selected?.giftCardUsageType || '—' },
              { label: 'Show as card product', value: selected?.giftCard && selected?.returnAsCardProduct ? 'Yes' : 'No' },
              { label: 'Card product background image URL', value: selected?.cardProductBackgroundImageUrl || '—' },
              { label: 'Card product minimum app version', value: selected?.cardProductMinAppVersion || '—' },
              {
                label: 'Countries',
                value:
                  (selected?.countryNames && selected.countryNames.join(', ')) ||
                  (selected?.countryCodes && selected.countryCodes.join(', ')) ||
                  (selected?.countryIds && selected.countryIds.join(', ')) ||
                  'Global'
              },
              { label: 'Rank', value: selected?.rank },
              { label: 'Active', value: selected?.active ? 'Yes' : 'No' },
              { label: 'Available', value: selected?.available !== false ? 'Yes' : 'No' },
              {
                label: 'Payments count toward loan eligibility',
                value: selected?.paymentsEligibleForLoanEligibility !== false ? 'Yes' : 'No'
              },
              { label: 'Created', value: selected?.createdAt },
              { label: 'Updated', value: selected?.updatedAt }
            ]}
          />
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Confirm delete" onClose={() => setConfirmDelete(null)}>
          <div style={{ color: 'var(--muted)' }}>
            Delete bill product <strong>{confirmDelete.displayName || confirmDelete.name || confirmDelete.id}</strong>? This cannot be undone.
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setConfirmDelete(null)} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>
              Cancel
            </button>
            <button type="button" onClick={handleDelete} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: '#b91c1c', color: '#fff' }}>
              Delete
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
