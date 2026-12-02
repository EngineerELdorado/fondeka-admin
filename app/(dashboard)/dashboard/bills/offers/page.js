'use client';


import { CatalogSelect } from '@/components/CatalogSelect';
import { regulatorVisibleFields } from '@/lib/regulator-presentation';

import { useAuth } from '@/contexts/AuthContext';

import { useEffect, useMemo, useState } from 'react';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { api } from '@/lib/api';
import { DataTable } from '@/components/DataTable';
import { BILL_SECONDARY_NAME_FIELDS, billSecondaryNameDraft, billSecondaryNamePayload } from '@/lib/bill-catalog-secondary-names';

const emptyState = {
  billProductBillProviderId: '',
  name: '',
  externalReference: '',
  displayName: '',
  ...billSecondaryNameDraft(),
  price: '',
  currency: '',
  ourPriceInUsd: '',
  promotionEnabled: false,
  promotionExtraAmountUsd: '',
  promotionTargetOfferId: '',
  active: true
};

const isActive = (row) => row?.active !== false;

const ActiveBadge = ({ active }) => (
  <span style={{
    display: 'inline-flex',
    alignItems: 'center',
    padding: '0.2rem 0.55rem',
    borderRadius: '999px',
    border: `1px solid ${active ? '#BBF7D0' : '#E5E7EB'}`,
    background: active ? '#ECFDF3' : '#F3F4F6',
    color: active ? '#166534' : '#6B7280',
    fontSize: '12px',
    fontWeight: 800
  }}>
    {active ? 'Active' : 'Inactive'}
  </span>
);

const DetailGrid = ({ rows }) => { const { enableRegulatorMode } = useAuth(); return (<div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.6rem' }}>
    {regulatorVisibleFields(rows, enableRegulatorMode).map((row) => (
      <div key={row.label} style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', padding: '0.6rem', border: `1px solid var(--border)`, borderRadius: '10px' }}>
        <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{row.label}</div>
        <div style={{ fontWeight: 700, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{row.value ?? '—'}</div>
      </div>
    ))}
  </div>); };

const toPayload = (state, original) => ({
  billProductBillProviderId: Number(state.billProductBillProviderId) || 0,
  name: state.name,
  externalReference: state.externalReference,
  displayName: state.displayName,
  ...billSecondaryNamePayload(state, original),
  price: state.price === '' ? null : Number(state.price),
  currency: state.currency,
  ourPriceInUsd: state.ourPriceInUsd === '' ? null : Number(state.ourPriceInUsd),
  promotionEnabled: Boolean(state.promotionEnabled),
  promotionExtraAmountUsd: state.promotionExtraAmountUsd === '' ? null : Number(state.promotionExtraAmountUsd),
  promotionTargetOfferId: state.promotionTargetOfferId === '' ? null : Number(state.promotionTargetOfferId),
  active: Boolean(state.active)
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

export default function BillOffersPage() {
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [mappings, setMappings] = useState([]);
  const [allOffers, setAllOffers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [draft, setDraft] = useState(emptyState);
  const [selected, setSelected] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all');

  const fetchRows = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('size', String(size));
      if (activeFilter !== 'all') params.set('active', activeFilter);
      const res = await api.billProductBillProviderOffers.list(params);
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
  }, [page, size, activeFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const loadMappings = async () => {
      try {
        const [mappingRes, offerRes] = await Promise.all([
          api.billProductBillProviders.options(new URLSearchParams({ page: '0', size: '200' })),
          api.billProductBillProviderOffers.list(new URLSearchParams({ page: '0', size: '500' }))
        ]);
        const mappingList = Array.isArray(mappingRes) ? mappingRes : mappingRes?.content || [];
        const offerList = Array.isArray(offerRes) ? offerRes : offerRes?.content || [];
        setMappings(mappingList || []);
        setAllOffers(offerList || []);
      } catch {
        // ignore option loading failure silently
      }
    };
    loadMappings();
  }, []);

  const promotionTargetOffers = useMemo(
    () =>
      allOffers.filter((offer) => {
        if (String(offer?.billProductBillProviderId) !== String(draft.billProductBillProviderId)) return false;
        if (selected?.id && Number(offer?.id) === Number(selected.id)) return false;
        return true;
      }),
    [allOffers, draft.billProductBillProviderId, selected?.id]
  );

  const columns = [
    { key: 'id', label: 'ID' },
    {
      key: 'active',
      label: 'Active',
      render: (row) => (
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700 }}>
          <input type="checkbox" checked={isActive(row)} onChange={() => toggleActive(row)} />
          <ActiveBadge active={isActive(row)} />
        </label>
      )
    },
    { key: 'name', label: 'Name' },
    { key: 'displayName', label: 'Display' },
    { key: 'price', label: 'Price', render: (row) => `${row.price ?? ''} ${row.currency ?? ''}`.trim() },
    { key: 'ourPriceInUsd', label: 'Our price (USD)', render: (row) => (row.ourPriceInUsd ? `${row.ourPriceInUsd} $` : '—') },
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
  ];

  const openCreate = () => {
    setDraft(emptyState);
    setShowCreate(true);
    setInfo(null);
    setError(null);
  };

  const openEdit = (row) => {
    setSelected(row);
    setDraft({
      billProductBillProviderId: row.billProductBillProviderId ?? '',
      name: row.name ?? '',
      externalReference: row.externalReference ?? '',
      displayName: row.displayName ?? '',
      ...billSecondaryNameDraft(row),
      price: row.price ?? '',
      currency: row.currency ?? '',
      ourPriceInUsd: row.ourPriceInUsd ?? '',
      promotionEnabled: Boolean(row.promotionEnabled),
      promotionExtraAmountUsd: row.promotionExtraAmountUsd ?? '',
      promotionTargetOfferId: row.promotionTargetOfferId ?? '',
      active: isActive(row)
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

  async function toggleActive(row) {
    if (!row?.id) return;
    const nextActive = !isActive(row);
    setError(null);
    setInfo(null);
    try {
      await api.billProductBillProviderOffers.update(row.id, { ...toPayload(row, row), active: nextActive });
      setInfo(`${nextActive ? 'Activated' : 'Deactivated'} offer ${row.id}.`);
      setSelected((prev) => (Number(prev?.id) === Number(row.id) ? { ...prev, active: nextActive } : prev));
      fetchRows();
    } catch (err) {
      setError(err.message);
    }
  }

  const handleCreate = async () => {
    setError(null);
    setInfo(null);
    if (draft.promotionEnabled) {
      const extraAmount = Number(draft.promotionExtraAmountUsd);
      const targetOfferId = Number(draft.promotionTargetOfferId);
      if (!Number.isFinite(extraAmount) || extraAmount <= 0) {
        setError('Extra amount to charge (USD) must be greater than 0 when promotion is enabled.');
        return;
      }
      if (!Number.isFinite(targetOfferId) || targetOfferId <= 0) {
        setError('Promoted upgrade offer is required when promotion is enabled.');
        return;
      }
    }
    try {
      await api.billProductBillProviderOffers.create(toPayload(draft));
      setInfo('Created offer.');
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
    if (draft.promotionEnabled) {
      const extraAmount = Number(draft.promotionExtraAmountUsd);
      const targetOfferId = Number(draft.promotionTargetOfferId);
      if (!Number.isFinite(extraAmount) || extraAmount <= 0) {
        setError('Extra amount to charge (USD) must be greater than 0 when promotion is enabled.');
        return;
      }
      if (!Number.isFinite(targetOfferId) || targetOfferId <= 0) {
        setError('Promoted upgrade offer is required when promotion is enabled.');
        return;
      }
      if (Number(targetOfferId) === Number(selected.id)) {
        setError('Promoted upgrade offer cannot be the same offer.');
        return;
      }
    }
    try {
      await api.billProductBillProviderOffers.update(selected.id, toPayload(draft, selected));
      setInfo(`Updated offer ${selected.id}.`);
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
      await api.billProductBillProviderOffers.remove(id);
      setInfo(`Deleted offer ${id}.`);
      setConfirmDelete(null);
      fetchRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const renderForm = () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="billProductBillProviderId">Product/Provider</label>
        <CatalogSelect kind="bill-route" records={mappings}
          id="billProductBillProviderId"
          value={draft.billProductBillProviderId}
          onChange={(e) => setDraft((p) => ({ ...p, billProductBillProviderId: e.target.value }))}
        >
          <option value="">Select mapping</option>
          {mappings.map((m) => (
            <option key={m.id} value={m.id}>
              {(m.billProductName || 'Product')} / {(m.billProviderName || 'Provider')} {m.id ? `(#${m.id})` : ''}
            </option>
          ))}
        </CatalogSelect>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="name">Name</label>
        <input id="name" value={draft.name} onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="externalReference">External reference</label>
        <input id="externalReference" value={draft.externalReference} onChange={(e) => setDraft((p) => ({ ...p, externalReference: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="displayName">Display name</label>
        <input id="displayName" value={draft.displayName} onChange={(e) => setDraft((p) => ({ ...p, displayName: e.target.value }))} />
      </div>
      {BILL_SECONDARY_NAME_FIELDS.map(([key, label]) => <div key={key} style={{ display: 'grid', gap: '.25rem', minWidth: 0 }}>
        <label htmlFor={key}>{label}</label>
        <textarea id={key} rows={2} value={draft[key]} onChange={(event) => setDraft((previous) => ({ ...previous, [key]: event.target.value }))} />
      </div>)}
      <small style={{ gridColumn: '1 / -1', color: 'var(--muted)' }}>Short customer-facing copy in plain text. If one language is blank, customers use the other configured translation. Leave both blank to show no secondary name.</small>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="price">Price</label>
        <input id="price" type="number" value={draft.price} onChange={(e) => setDraft((p) => ({ ...p, price: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="currency">Currency</label>
        <input id="currency" value={draft.currency} onChange={(e) => setDraft((p) => ({ ...p, currency: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="ourPriceInUsd">Our price (USD)</label>
        <input id="ourPriceInUsd" type="number" value={draft.ourPriceInUsd} onChange={(e) => setDraft((p) => ({ ...p, ourPriceInUsd: e.target.value }))} />
      </div>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
        <input type="checkbox" checked={Boolean(draft.active)} onChange={(e) => setDraft((p) => ({ ...p, active: e.target.checked }))} />
        Active
      </label>
      <div style={{ gridColumn: '1 / -1', display: 'grid', gap: '0.75rem', padding: '0.9rem', border: '1px solid var(--border)', borderRadius: '12px', background: 'color-mix(in srgb, var(--surface) 96%, var(--accent-soft) 4%)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ fontWeight: 700 }}>Promotion</div>
          <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
            When enabled, the customer pays an extra amount and receives the selected upgrade offer.
          </div>
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
          <input
            type="checkbox"
            checked={Boolean(draft.promotionEnabled)}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                promotionEnabled: e.target.checked,
                promotionExtraAmountUsd: e.target.checked ? p.promotionExtraAmountUsd : '',
                promotionTargetOfferId: e.target.checked ? p.promotionTargetOfferId : ''
              }))
            }
          />
          Promotion enabled
        </label>
        {draft.promotionEnabled ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="promotionExtraAmountUsd">Extra amount to charge (USD)</label>
              <input
                id="promotionExtraAmountUsd"
                type="number"
                min="0.01"
                step="0.01"
                value={draft.promotionExtraAmountUsd}
                onChange={(e) => setDraft((p) => ({ ...p, promotionExtraAmountUsd: e.target.value }))}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label htmlFor="promotionTargetOfferId">Promoted upgrade offer</label>
              <select
                id="promotionTargetOfferId"
                value={draft.promotionTargetOfferId}
                onChange={(e) => setDraft((p) => ({ ...p, promotionTargetOfferId: e.target.value }))}
              >
                <option value="">Select target offer</option>
                {promotionTargetOffers.map((offer) => (
                  <option key={offer.id} value={offer.id}>
                    {(offer.displayName || offer.name || `Offer #${offer.id}`)} {offer.price ? `• ${offer.price} ${offer.currency || ''}`.trim() : ''}
                  </option>
                ))}
              </select>
              <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
                Only offers from the same provider mapping can be selected.
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ fontWeight: 800, fontSize: '20px' }}>Product/Provider Offers</div>
          <div style={{ color: 'var(--muted)' }}>Manage offers per product-provider mapping.</div>
        </div>
        <Link href="/dashboard/bills" style={{ padding: '0.55rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border)', textDecoration: 'none', color: 'var(--text)' }}>
          ← Bills hub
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
          <label htmlFor="activeFilter">Active</label>
          <select id="activeFilter" value={activeFilter} onChange={(e) => { setActiveFilter(e.target.value); setPage(0); }}>
            <option value="all">All</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </div>
        <button type="button" onClick={fetchRows} disabled={loading} className="btn-primary">
          {loading ? 'Loading…' : 'Refresh'}
        </button>


          </div>
        </details>
        <div className="filter-section__actions"><button type="button" onClick={openCreate} className="btn-success">
          Add offer
        </button></div>
      </div>

      {error && <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>{error}</div>}
      {info && <div className="card" style={{ color: '#15803d', fontWeight: 700 }}>{info}</div>}

      <DataTable columns={columns} rows={rows} page={page} pageSize={size} onPageChange={setPage} emptyLabel="No offers found" rowStyle={(row) => (isActive(row) ? {} : { opacity: 0.62, background: '#F9FAFB' })} />

      {showCreate && (
        <Modal title="Add offer" onClose={() => setShowCreate(false)}>
          {error ? <div className="alert alert-error" role="alert">{error}</div> : null}
          {renderForm()}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setShowCreate(false)} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>
              Cancel
            </button>
            <button type="button" onClick={handleCreate} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: '#22c55e', color: '#fff' }}>
              Create
            </button>
          </div>
        </Modal>
      )}

      {showEdit && (
        <Modal title={`Edit offer ${selected?.id}`} onClose={() => setShowEdit(false)}>
          {error ? <div className="alert alert-error" role="alert">{error}</div> : null}
          {renderForm()}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setShowEdit(false)} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>
              Cancel
            </button>
            <button type="button" onClick={handleUpdate} style={{ padding: '0.65rem 0.95rem', borderRadius: '10px', border: '1px solid var(--border)', background: '#f97316', color: '#fff' }}>
              Save
            </button>
          </div>
        </Modal>
      )}

      {showDetail && (
        <Modal title={`Details ${selected?.id}`} onClose={() => setShowDetail(false)}>
          <DetailGrid
            rows={[
              { label: 'ID', value: selected?.id },
              {
                label: 'Active',
                value: (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                    <input type="checkbox" checked={isActive(selected)} onChange={() => toggleActive(selected)} />
                    <ActiveBadge active={isActive(selected)} />
                  </label>
                )
              },
              { label: 'Name', value: selected?.name },
              { label: 'Display', value: selected?.displayName },
              { label: 'Secondary name (English)', value: selected?.subDisplayNameEn || '—' },
              { label: 'Secondary name (French)', value: selected?.subDisplayNameFr || '—' },
              { label: 'Prod/Prov ID', value: selected?.billProductBillProviderId },
              { label: 'Price', value: `${selected?.price ?? ''} ${selected?.currency ?? ''}`.trim() },
              { label: 'Our price (USD)', value: selected?.ourPriceInUsd ? `${selected.ourPriceInUsd} $` : '—' },
              { label: 'Promotion enabled', value: selected?.promotionEnabled ? 'Yes' : 'No' },
              { label: 'Extra amount (USD)', value: selected?.promotionExtraAmountUsd ? `${selected.promotionExtraAmountUsd} $` : '—' },
              { label: 'Promoted target offer', value: selected?.promotionTargetOfferDisplayName || selected?.promotionTargetOfferId || '—' },
              { label: 'External ref', value: selected?.externalReference },
              { label: 'Created', value: selected?.createdAt },
              { label: 'Updated', value: selected?.updatedAt }
            ]}
          />
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Confirm delete" onClose={() => setConfirmDelete(null)}>
          <div style={{ color: 'var(--muted)' }}>
            Delete offer <strong>{confirmDelete.displayName || confirmDelete.name || confirmDelete.id}</strong>? This cannot be undone.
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
