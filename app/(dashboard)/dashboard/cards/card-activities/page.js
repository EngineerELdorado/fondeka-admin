'use client';

import { regulatorVisibleFields } from '@/lib/regulator-presentation';

import { useAuth } from '@/contexts/AuthContext';

import { useEffect, useMemo, useRef, useState } from 'react';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { api } from '@/lib/api';
import { DataTable } from '@/components/DataTable';
import { cardMoney } from '@/lib/card-fee-reporting';
import { TransactionLink, useFeeText } from '@/components/anchor-fees/Common';
import { CardFeeAccountingStatus } from '@/components/anchor-fees/TransactionFees';

const emptyState = { cardId: '', activityType: '', transactionId: '' };

const toPayload = (state) => ({
  cardId: Number(state.cardId) || 0,
  activityType: state.activityType,
  transactionId: Number(state.transactionId) || 0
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

const cardProviderLabel = (row) => {
  const name = row?.cardProviderName || row?.providerName || row?.cardProvider?.cardProviderName || row?.cardProvider?.name;
  const id = row?.cardProviderId ?? row?.providerId ?? row?.cardProvider?.id;
  if (name && id !== null && id !== undefined && String(id).trim() !== '') return `${name} (#${id})`;
  if (name) return name;
  if (id !== null && id !== undefined && String(id).trim() !== '') return `Provider #${id}`;
  return '—';
};

export default function CardActivitiesPage() {
  const { text, locale } = useFeeText();
  const [rows, setRows] = useState([]);
  const [pageMeta, setPageMeta] = useState({ totalPages: null, totalElements: null });
  const listRequest = useRef(0);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [draft, setDraft] = useState(emptyState);
  const [selected, setSelected] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const fetchRows = async () => {
    const request = ++listRequest.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('size', String(size));
      const res = await api.cardActivities.list(params);
      if (request !== listRequest.current) return;
      const list = Array.isArray(res) ? res : res?.content || [];
      setRows(list || []);
      const metadata = res?.page || res;
      setPageMeta({ totalPages: Number.isFinite(metadata?.totalPages) ? metadata.totalPages : null, totalElements: Number.isFinite(metadata?.totalElements) ? metadata.totalElements : null });
    } catch (err) {
      if (request !== listRequest.current) return;
      setRows([]); setPageMeta({ totalPages: null, totalElements: null });
      setError(err.message);
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchRows();
    return () => { listRequest.current++; };
  }, [page, size]); // eslint-disable-line react-hooks/exhaustive-deps

  const columns = useMemo(() => [
    { key: 'id', label: 'ID' },
    { key: 'cardId', label: 'Card ID' },
    { key: 'cardProviderName', label: 'Provider', render: (row) => cardProviderLabel(row) },
    { key: 'activityType', label: 'Type' },
    { key: 'action', label: text('reportAction'), priority: 1, render: row => row.action === 'CARD_SERVICE_FEE' ? text('reportFeeAction') : row.action?.replace(/_/g, ' ') || '—' },
    { key: 'status', label: text('reportStatus'), priority: 0, render: row => <CardFeeAccountingStatus status={row.status} /> },
    { key: 'amount', label: text('reportAmount'), priority: 0, render: row => cardMoney(row.amount, row.currency, locale) },
    { key: 'transactionId', label: text('reportTransaction'), priority: 1, render: row => <TransactionLink id={row.transactionId} label={row.transactionId ? `#${row.transactionId}` : '—'} /> },
    { key: 'originTransactionId', label: text('reportOriginal'), render: row => row.originTransactionId ? <TransactionLink id={row.originTransactionId} label={`#${row.originTransactionId}`} /> : '—' },
    { key: 'note', label: text('reportNote') },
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
  ], [text, locale]);

  const openCreate = () => {
    setDraft(emptyState);
    setShowCreate(true);
    setInfo(null);
    setError(null);
  };

  const openEdit = (row) => {
    setSelected(row);
    setDraft({
      cardId: row.cardId ?? '',
      activityType: row.activityType ?? '',
      transactionId: row.transactionId ?? ''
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

  const handleCreate = async () => {
    setError(null);
    setInfo(null);
    try {
      await api.cardActivities.create(toPayload(draft));
      setInfo('Created card activity.');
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
      await api.cardActivities.update(selected.id, toPayload(draft));
      setInfo(`Updated activity ${selected.id}.`);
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
      await api.cardActivities.remove(id);
      setInfo(`Deleted activity ${id}.`);
      setConfirmDelete(null);
      fetchRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const renderForm = () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="cardId">Card ID</label>
        <input id="cardId" type="number" value={draft.cardId} onChange={(e) => setDraft((p) => ({ ...p, cardId: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="activityType">Activity type</label>
        <input id="activityType" value={draft.activityType} onChange={(e) => setDraft((p) => ({ ...p, activityType: e.target.value }))} placeholder="DEPOSIT or WITHDRAWAL" />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="transactionId">Transaction ID</label>
        <input id="transactionId" type="number" value={draft.transactionId} onChange={(e) => setDraft((p) => ({ ...p, transactionId: e.target.value }))} />
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ fontWeight: 800, fontSize: '20px' }}>{text('reportActivityTitle')}</div>
          <div style={{ color: 'var(--muted)' }}>{text('reportActivityHelp')}</div>
        </div>
        <Link href="/dashboard/cards" style={{ padding: '0.55rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border)', textDecoration: 'none', color: 'var(--text)' }}>
          ← Cards hub
        </Link>
      </div>

      <div className="card" style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <div>
          <label htmlFor="page">Page</label>
          <input id="page" type="number" min={0} value={page} onChange={(e) => setPage(Math.max(0, Math.trunc(Number(e.target.value) || 0)))} />
        </div>
        <div>
          <label htmlFor="size">Size</label>
          <input id="size" type="number" min={1} max={200} value={size} onChange={(e) => { setSize(Math.max(1, Math.min(200, Math.trunc(Number(e.target.value) || 20)))); setPage(0); }} />
        </div>
        <button type="button" onClick={fetchRows} disabled={loading} className="btn-primary">
          {loading ? 'Loading…' : 'Refresh'}
        </button>
        <button type="button" onClick={openCreate} className="btn-success">
          Add activity
        </button>
      </div>

      {error && <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>{error}</div>}
      {info && <div className="card" style={{ color: '#15803d', fontWeight: 700 }}>{info}</div>}

      <DataTable columns={columns} rows={rows} page={page} pageSize={size} totalPages={pageMeta.totalPages} totalElements={pageMeta.totalElements} onPageChange={setPage} emptyLabel="No card activities found" />

      {showCreate && (
        <Modal title="Add card activity" onClose={() => setShowCreate(false)}>
          {renderForm()}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setShowCreate(false)} className="btn-neutral">Cancel</button>
            <button type="button" onClick={handleCreate} className="btn-success">Create</button>
          </div>
        </Modal>
      )}

      {showEdit && (
        <Modal title={`Edit activity ${selected?.id}`} onClose={() => setShowEdit(false)}>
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
              { label: 'Card ID', value: selected?.cardId },
              { label: 'Provider', value: cardProviderLabel(selected) },
              { label: 'Card provider ID', value: selected?.cardProviderId ?? selected?.providerId },
              { label: 'Activity type', value: selected?.activityType },
              { label: text('reportTransaction'), value: <TransactionLink id={selected?.transactionId} label={selected?.transactionId ? `#${selected.transactionId}` : '—'} /> },
              { label: text('reportOriginal'), value: selected?.originTransactionId ? <TransactionLink id={selected.originTransactionId} label={`#${selected.originTransactionId}`} /> : '—' },
              { label: text('reportAction'), value: selected?.action === 'CARD_SERVICE_FEE' ? text('reportFeeAction') : selected?.action },
              { label: text('reportStatus'), value: <CardFeeAccountingStatus status={selected?.status} /> },
              { label: text('reportAmount'), value: cardMoney(selected?.amount, selected?.currency, locale) },
              { label: text('reportNote'), value: selected?.note }
            ]}
          />
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Confirm delete" onClose={() => setConfirmDelete(null)}>
          <div style={{ color: 'var(--muted)' }}>
            Delete activity <strong>{confirmDelete.id}</strong>? This cannot be undone.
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
