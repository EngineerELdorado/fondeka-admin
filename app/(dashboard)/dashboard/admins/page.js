'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { DataTable } from '@/components/DataTable';
import { useAuth } from '@/contexts/AuthContext';

const emptyState = { firstName: '', lastName: '', email: '', phoneNumber: '', role: '', reportAccess: null };
const ROLE_OPTIONS = [
  { value: 'SUPER_ADMIN', label: 'Super Admin', description: 'Full access' },
  { value: 'ADMIN', label: 'Admin', description: 'Standard read/write admin access' },
  { value: 'ASSISTANT', label: 'Assistant', description: 'Read-only access' },
  { value: 'STAFF', label: 'Staff', description: 'Stored role, limited by current backend rules' }
];

const formatRoleLabel = (value) => ROLE_OPTIONS.find((item) => item.value === value)?.label || value || '—';

const toPayload = (state, includeReportAccess = true) => ({
  firstName: state.firstName,
  lastName: state.lastName,
  email: state.email,
  phoneNumber: state.phoneNumber,
  role: state.role,
  ...(includeReportAccess && state.reportAccess ? { reportAccess: state.reportAccess } : {})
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

const DetailGrid = ({ rows }) => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.6rem' }}>
    {rows.map((row) => (
      <div key={row.label} style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', padding: '0.6rem', border: `1px solid var(--border)`, borderRadius: '10px' }}>
        <div style={{ fontSize: '12px', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{row.label}</div>
        <div style={{ fontWeight: 700 }}>{row.value ?? '—'}</div>
      </div>
    ))}
  </div>
);

export default function AdminsPage() {
  const { session, refreshAdminProfile } = useAuth();
  const access = session?.tokens?.accessToken?.payload || {};
  const id = session?.tokens?.idToken?.payload || {};
  const groups = [access['cognito:groups'], access.groups, id['cognito:groups'], id.groups].flatMap((value) => Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []).map((value) => String(value).trim().toUpperCase());
  const canManageRegulatorMode = groups.includes('SUPER_ADMIN');
  const [modeTarget, setModeTarget] = useState(null);
  const [modeChoice, setModeChoice] = useState('inherit');
  const [modeSaving, setModeSaving] = useState(false);
  const [modeError, setModeError] = useState(null);
  const [rows, setRows] = useState([]);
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
  const [reportProducts, setReportProducts] = useState([]);
  const [reportProductsError, setReportProductsError] = useState(null);
  const [saving, setSaving] = useState(false);
  const writeLock = useRef(false);
  useEffect(() => {
    if (!canManageRegulatorMode || !(showCreate || showEdit) || !draft.reportAccess?.restricted) return;
    let cancelled = false;
    (async () => {
      try {
        const products = await api.partnerReports.products();
        if (!Array.isArray(products)) throw new Error('Bill products could not be loaded.');
        if (!cancelled) { setReportProducts(products); setReportProductsError(null); }
      } catch (error) { if (!cancelled) setReportProductsError(error.message); }
    })();
    return () => { cancelled = true; };
  }, [canManageRegulatorMode, showCreate, showEdit, draft.reportAccess?.restricted]);
  const setReportAccess = (patch) => setDraft(previous => ({ ...previous, reportAccess: {
    restricted: false, billProductIds: [], permissions: ['TRANSACTIONS', 'SALES_SUMMARY'], version: null,
    ...previous.reportAccess, ...patch
  } }));
  const reportDraftError = () => {
    if (!draft.reportAccess?.restricted) return null;
    if (!['ADMIN', 'ASSISTANT'].includes(draft.role)) return 'Choose Admin or Assistant for restricted report access.';
    if (!draft.reportAccess.billProductIds?.length || !draft.reportAccess.permissions?.length) return 'Select at least one bill product and one report.';
    return null;
  };

  const fetchRows = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('size', String(size));
      const res = await api.admins.list(params);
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
  }, [page, size]); // eslint-disable-line react-hooks/exhaustive-deps

  const columns = useMemo(() => [
    { key: 'id', label: 'ID' },
    { key: 'firstName', label: 'First name' },
    { key: 'lastName', label: 'Last name' },
    { key: 'email', label: 'Email' },
    { key: 'phoneNumber', label: 'Phone' },
    { key: 'role', label: 'Role', render: (row) => formatRoleLabel(row.role) },
    { key: 'reportAccess', label: 'Report access', render: row => row.reportAccess?.restricted ? `Restricted (${row.reportAccess.billProductIds.length} products)` : 'Standard role access' },
    { key: 'enableRegulatorMode', label: 'Review mode', render: (row) => typeof row.enableRegulatorMode === 'boolean' ? `${row.enableRegulatorMode ? 'Enabled' : 'Disabled'} (${row.regulatorModeOverride == null ? 'global' : 'override'})` : 'Unavailable' },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => openDetail(row)} className="btn-neutral">View</button>
          <button type="button" onClick={() => openEdit(row)} className="btn-neutral">Edit</button>
          {canManageRegulatorMode && <button type="button" onClick={() => openRegulatorMode(row)} disabled={typeof row.enableRegulatorMode !== 'boolean'} className="btn-neutral">Review mode</button>}
          <button type="button" onClick={() => setConfirmDelete(row)} className="btn-danger">Delete</button>
        </div>
      )
    }
  ], [canManageRegulatorMode]);

  const openRegulatorMode = (row) => {
    setModeTarget(row || { email: '' });
    setModeChoice(row?.regulatorModeOverride == null ? 'inherit' : row.regulatorModeOverride ? 'enabled' : 'disabled');
    setModeError(null);
  };

  const saveRegulatorMode = async () => {
    if (!canManageRegulatorMode || !modeTarget || modeSaving) return;
    setModeSaving(true);
    setModeError(null);
    try {
      let updated = null;
      if (modeTarget.id != null) {
        if (modeChoice === 'inherit') await api.admins.resetRegulatorMode(modeTarget.id);
        else updated = await api.admins.setRegulatorMode(modeTarget.id, modeChoice === 'enabled');
      } else {
        if (modeChoice === 'inherit') await api.admins.resetRegulatorModeByEmail(modeTarget.email);
        else updated = await api.admins.setRegulatorModeByEmail(modeTarget.email, modeChoice === 'enabled');
      }
      if (updated?.id != null && typeof updated.enableRegulatorMode === 'boolean') {
        setRows((previous) => previous.map((row) => String(row.id) === String(updated.id) ? updated : row));
        setSelected((previous) => String(previous?.id) === String(updated.id) ? updated : previous);
      } else {
        setRows((previous) => previous.map((row) => (modeTarget.id != null ? String(row.id) === String(modeTarget.id) : row.email?.trim().toLowerCase() === modeTarget.email.trim().toLowerCase()) ? { ...row, enableRegulatorMode: undefined } : row));
      }
      setModeTarget(null);
      setInfo('Admin Review mode saved.');
      await Promise.all([fetchRows(), refreshAdminProfile()]);
    } catch (err) {
      setModeError(err.message || 'Unable to save admin Review mode.');
    } finally {
      setModeSaving(false);
    }
  };

  const openCreate = () => {
    setDraft(emptyState);
    setShowCreate(true);
    setInfo(null);
    setError(null);
  };

  const openEdit = (row) => {
    setSelected(row);
    setDraft({
      firstName: row.firstName ?? '',
      lastName: row.lastName ?? '',
      email: row.email ?? '',
      phoneNumber: row.phoneNumber ?? '',
      role: row.role ?? '',
      reportAccess: row.reportAccess ? { ...row.reportAccess } : null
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
    if (writeLock.current) return;
    if (reportDraftError()) { setError(reportDraftError()); return; }
    writeLock.current = true; setSaving(true);
    setError(null);
    setInfo(null);
    try {
      await api.admins.create(toPayload(draft, canManageRegulatorMode));
      setInfo('Created admin.');
      setShowCreate(false);
      fetchRows();
    } catch (err) {
      setError(err.message);
    } finally { writeLock.current = false; setSaving(false); }
  };

  const handleUpdate = async () => {
    if (writeLock.current || !selected?.id) return;
    if (reportDraftError()) { setError(reportDraftError()); return; }
    writeLock.current = true; setSaving(true);
    setError(null);
    setInfo(null);
    try {
      const accessChanged = JSON.stringify(draft.reportAccess) !== JSON.stringify(selected.reportAccess ?? null);
      await api.admins.update(selected.id, toPayload(draft, canManageRegulatorMode && accessChanged));
      setInfo(`Updated admin ${selected.id}.`);
      setShowEdit(false);
      fetchRows();
      void refreshAdminProfile?.();
    } catch (err) {
      setError(err.message);
    } finally { writeLock.current = false; setSaving(false); }
  };

  const reloadSelectedAdmin = async () => {
    if (!selected?.id || writeLock.current) return;
    writeLock.current = true; setSaving(true);
    try { openEdit(await api.admins.get(selected.id)); }
    catch (error) { setError(error.message); }
    finally { writeLock.current = false; setSaving(false); }
  };

  const handleDelete = async () => {
    if (!confirmDelete?.id) return;
    const id = confirmDelete.id;
    setError(null);
    setInfo(null);
    try {
      await api.admins.remove(id);
      setInfo(`Deleted admin ${id}.`);
      setConfirmDelete(null);
      fetchRows();
    } catch (err) {
      setError(err.message);
    }
  };

  const renderForm = () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="firstName">First name</label>
        <input id="firstName" value={draft.firstName} onChange={(e) => setDraft((p) => ({ ...p, firstName: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="lastName">Last name</label>
        <input id="lastName" value={draft.lastName} onChange={(e) => setDraft((p) => ({ ...p, lastName: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" value={draft.email} onChange={(e) => setDraft((p) => ({ ...p, email: e.target.value }))} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="phoneNumber">Phone number</label>
        <input id="phoneNumber" value={draft.phoneNumber} onChange={(e) => setDraft((p) => ({ ...p, phoneNumber: e.target.value }))} placeholder="+243..." />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        <label htmlFor="role">Role</label>
        <select id="role" value={draft.role} onChange={(e) => setDraft((p) => ({ ...p, role: e.target.value }))}>
          <option value="">Select role</option>
          {ROLE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
          {draft.reportAccess?.restricted ? 'Read-only access to the selected reports and bill products.' : ROLE_OPTIONS.find((option) => option.value === draft.role)?.description || 'Choose the admin access level.'}
        </div>
      </div>
      {canManageRegulatorMode && <fieldset style={{ gridColumn: '1 / -1', display: 'grid', gap: '0.75rem', padding: '1rem' }}>
        <legend>Report access</legend>
        <label><input type="checkbox" style={{ width: 'auto', marginRight: '.5rem' }} aria-label="Limit admin to selected reports" checked={Boolean(draft.reportAccess?.restricted)} onChange={event => setReportAccess({ restricted: event.target.checked })} /> Limit this admin to selected reports and bill products</label>
        {draft.reportAccess?.restricted && <>
          <p>Access is read-only. Internal Fondeka fees, costs and net revenue are hidden. Other admin pages and actions are blocked.</p>
          <div style={{ display: 'flex', gap: '1rem' }}>{['TRANSACTIONS', 'SALES_SUMMARY'].map(permission => <label key={permission}>
            <input type="checkbox" style={{ width: 'auto', marginRight: '.5rem' }} aria-label={permission === 'TRANSACTIONS' ? 'Allow transactions' : 'Allow sales summaries'} checked={draft.reportAccess.permissions.includes(permission)} onChange={event => setReportAccess({ permissions: event.target.checked ? [...draft.reportAccess.permissions, permission] : draft.reportAccess.permissions.filter(value => value !== permission) })} />
            {permission === 'TRANSACTIONS' ? 'Transactions' : 'Sales summaries'}
          </label>)}</div>
          <strong>Allowed bill products</strong>
          {reportProductsError && <p role="alert">{reportProductsError}</p>}
          {!reportProducts.length && !reportProductsError && <p role="status">Loading bill products…</p>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.5rem', maxHeight: '16rem', overflowY: 'auto' }}>{reportProducts.map(product => <label key={product.id}>
            <input type="checkbox" style={{ width: 'auto', marginRight: '.5rem' }} aria-label={`Allow ${product.displayName}`} checked={draft.reportAccess.billProductIds.includes(product.id)} onChange={event => setReportAccess({ billProductIds: event.target.checked ? [...draft.reportAccess.billProductIds, product.id] : draft.reportAccess.billProductIds.filter(id => id !== product.id) })} /> {product.displayName}
          </label>)}</div>
        </>}
      </fieldset>}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ fontWeight: 800, fontSize: '20px' }}>Admins</div>
          <div style={{ color: 'var(--muted)' }}>Manage admin users (name, email, role).</div>
        </div>
        <Link href="/dashboard" style={{ padding: '0.55rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border)', textDecoration: 'none', color: 'var(--text)' }}>
          ← Dashboard
        </Link>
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
        <button type="button" onClick={fetchRows} disabled={loading} className="btn-primary">
          {loading ? 'Loading…' : 'Refresh'}
        </button>
        <button type="button" onClick={openCreate} className="btn-success">
          Add admin
        </button>
        {canManageRegulatorMode && <button type="button" onClick={() => openRegulatorMode(null)} className="btn-neutral">Review mode by email</button>}
      </div>

      {error && <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>{error}</div>}
      {info && <div className="card" style={{ color: '#15803d', fontWeight: 700 }}>{info}</div>}

      <DataTable columns={columns} rows={rows} page={page} pageSize={size} onPageChange={setPage} emptyLabel="No admins found" />

      {modeTarget && (
        <Modal title="Admin Review mode" onClose={() => { if (!modeSaving) setModeTarget(null); }}>
          {modeError && <div role="alert" className="alert alert-error">{modeError}</div>}
          {modeTarget.id != null ? <div>{modeTarget.email || `Admin ${modeTarget.id}`}</div> : (
            <label style={{ display: 'grid', gap: '0.35rem' }}>Admin email
              <input type="email" value={modeTarget.email} disabled={modeSaving} onChange={(event) => setModeTarget({ email: event.target.value })} />
            </label>
          )}
          <label style={{ display: 'grid', gap: '0.35rem' }}>Review mode for this admin
            <select aria-label="Review mode for this admin" value={modeChoice} onChange={(event) => setModeChoice(event.target.value)} disabled={modeSaving}>
              <option value="inherit">Follow global setting</option>
              <option value="enabled">Enable</option>
              <option value="disabled">Disable</option>
            </select>
          </label>
          <div style={{ color: 'var(--muted)' }}>Enable and Disable override the global setting for this admin. Follow global setting removes the override.</div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setModeTarget(null)} disabled={modeSaving} className="btn-neutral">Cancel</button>
            <button type="button" onClick={saveRegulatorMode} disabled={modeSaving || (modeTarget.id == null ? !modeTarget.email.trim() : modeChoice === (modeTarget.regulatorModeOverride == null ? 'inherit' : modeTarget.regulatorModeOverride ? 'enabled' : 'disabled'))} className="btn-primary">{modeSaving ? 'Saving…' : 'Save Review mode'}</button>
          </div>
        </Modal>
      )}

      {showCreate && (
        <Modal title="Add admin" onClose={() => !saving && setShowCreate(false)}>
          <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0 }}>{renderForm()}</fieldset>
          {error && <div role="alert" style={{ color: 'var(--danger)' }}>{error}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setShowCreate(false)} className="btn-neutral" disabled={saving}>Cancel</button>
            <button type="button" onClick={handleCreate} className="btn-success" disabled={saving}>{saving ? 'Creating…' : 'Create'}</button>
          </div>
        </Modal>
      )}

      {showEdit && (
        <Modal title={`Edit admin ${selected?.id}`} onClose={() => !saving && setShowEdit(false)}>
          <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0 }}>{renderForm()}</fieldset>
          {error && <div role="alert" style={{ color: 'var(--danger)' }}>{error} <button type="button" className="btn-neutral" disabled={saving} onClick={reloadSelectedAdmin}>Reload saved admin</button></div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" onClick={() => setShowEdit(false)} className="btn-neutral" disabled={saving}>Cancel</button>
            <button type="button" onClick={handleUpdate} className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </Modal>
      )}

      {showDetail && (
        <Modal title={`Details ${selected?.id}`} onClose={() => setShowDetail(false)}>
          <DetailGrid
            rows={[
              { label: 'ID', value: selected?.id },
              { label: 'First name', value: selected?.firstName },
              { label: 'Last name', value: selected?.lastName },
              { label: 'Email', value: selected?.email },
              { label: 'Phone', value: selected?.phoneNumber },
              { label: 'Role', value: formatRoleLabel(selected?.role) }
            ]}
          />
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Confirm delete" onClose={() => setConfirmDelete(null)}>
          <div style={{ color: 'var(--muted)' }}>
            Delete admin <strong>{confirmDelete.email || confirmDelete.id}</strong>? This cannot be undone.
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
