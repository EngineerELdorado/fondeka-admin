'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { DataTable } from '@/components/DataTable';
import { useLocale } from '@/contexts/LocaleContext';
import {
  AdminModal,
  SavingsPageHeader,
  SavingsSubnav,
  SectionCard,
  StatusBadge,
  TypeBadge,
  formatCount,
  formatDate,
  formatLocalAndReferenceMoney,
  pickFirst
} from '@/components/SavingsAdmin';
import { api } from '@/lib/api';

const emptyFilters = {
  reference: '',
  status: '',
  type: '',
  createdByAccountId: '',
  memberAccountId: '',
  email: '',
  deletedState: ''
};

const getGroupId = (row) => pickFirst(row?.id, row?.groupSavingId);
const getGroupReference = (row) => pickFirst(row?.reference, row?.internalReference);
const getGroupName = (row) => pickFirst(row?.name, row?.groupName);
const getGroupType = (row) => String(pickFirst(row?.type, row?.groupType, 'UNKNOWN')).toUpperCase();
const getGroupStatus = (row) => pickFirst(row?.status, row?.groupStatus, 'UNKNOWN');
const getCreatorAccount = (row) => pickFirst(row?.createdByAccountId, row?.creatorAccountId, row?.creator?.accountId);
const getTreasuryBalance = (row) => pickFirst(row?.treasuryBalance, row?.currentTreasuryBalance);
const getUsdTreasuryBalance = (row) => pickFirst(row?.usdTreasuryBalance, row?.usdCurrentTreasuryBalance);
const getCurrentRoundNumber = (row) => pickFirst(row?.currentRoundNumber, row?.roundNumber);
const getDeletedAt = (row) => pickFirst(row?.deletedAt);
const isDeletedGroup = (row) => Boolean(getDeletedAt(row));

export default function GroupSavingsPage() {
  const { t } = useLocale();
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(0);
  const [size] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [savingAction, setSavingAction] = useState('');
  const [confirmRestore, setConfirmRestore] = useState(null);

  const loadGroups = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), size: String(size) });
      Object.entries(appliedFilters).forEach(([key, value]) => {
        if (key === 'deletedState') {
          if (value === 'active') params.set('deleted', 'false');
          if (value === 'deleted') params.set('deleted', 'true');
          return;
        }
        if (String(value || '').trim()) params.set(key, String(value).trim());
      });
      const res = await api.groupSavings.list(params);
      const list = Array.isArray(res) ? res : res?.content || [];
      setRows(list);
      setTotalPages(Math.max(1, Number(res?.totalPages) || 1));
      setTotalElements(Number(res?.totalElements) || list.length);
    } catch (err) {
      setError(err?.message || 'Failed to load group savings');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGroups();
  }, [page, size, appliedFilters]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!error && !info) return;
    const timer = setTimeout(() => {
      setError(null);
      setInfo(null);
    }, 3500);
    return () => clearTimeout(timer);
  }, [error, info]);

  const handleRestore = async (group) => {
    const groupId = getGroupId(group);
    if (!groupId) return;
    setSavingAction(`restore-${groupId}`);
    setError(null);
    setInfo(null);
    try {
      const restored = await api.groupSavings.restore(groupId);
      setRows((prev) => {
        if (appliedFilters.deletedState === 'deleted') {
          return prev.filter((row) => String(getGroupId(row)) !== String(groupId));
        }
        return prev.map((row) => (String(getGroupId(row)) === String(groupId) ? { ...row, ...restored } : row));
      });
      setInfo('Group restored');
    } catch (err) {
      if (err?.status === 400) setError('This group is not deleted.');
      else if (err?.status === 404) setError('Group not found.');
      else setError('Could not restore group. Please refresh and try again.');
    } finally {
      setSavingAction('');
      setConfirmRestore(null);
    }
  };

  const visibleCounts = useMemo(() => {
    const likelemba = rows.filter((row) => getGroupType(row) === 'LIKELEMBA').length;
    const avec = rows.filter((row) => getGroupType(row) === 'AVEC').length;
    return { likelemba, avec };
  }, [rows]);

  const columns = useMemo(
    () => [
      {
        key: 'reference',
        label: t('savings.groups.group'),
        render: (row) => (
          <div style={{ display: 'grid', gap: '0.2rem' }}>
            <div style={{ fontWeight: 700 }}>{getGroupReference(row) || `Group ${getGroupId(row)}`}</div>
            <div style={{ color: 'var(--muted)', fontSize: '12px' }}>{getGroupName(row) || '—'}</div>
            {isDeletedGroup(row) ? <div style={{ color: '#991b1b', fontSize: '12px' }}>Deleted on {formatDate(getDeletedAt(row))}</div> : null}
          </div>
        )
      },
      { key: 'type', label: t('savings.groups.type'), render: (row) => <TypeBadge value={getGroupType(row)} /> },
      {
        key: 'status',
        label: t('common.status'),
        render: (row) => (
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            <StatusBadge value={getGroupStatus(row)} />
            {isDeletedGroup(row) ? <StatusBadge value="DELETED" /> : null}
          </div>
        )
      },
      { key: 'creator', label: t('savings.groups.creatorAccount'), render: (row) => getCreatorAccount(row) || '—' },
      { key: 'activeMembers', label: t('savings.groups.activeMembers'), render: (row) => formatCount(pickFirst(row?.activeMemberCount, row?.memberCount)) },
      {
        key: 'cycle',
        label: t('savings.groups.currentRoundCycle'),
        render: (row) => {
          const round = getCurrentRoundNumber(row);
          const cycle = pickFirst(row?.currentCycleNumber, row?.cycleNumber);
          if ((round === null || round === undefined || round === '') && (cycle === null || cycle === undefined || cycle === '')) return '—';
          return t('savings.groups.roundCycleValue', { round: formatCount(round), cycle: formatCount(cycle) });
        }
      },
      { key: 'pending', label: t('savings.groups.pendingContributions'), render: (row) => formatCount(row?.pendingContributionCount) },
      { key: 'paid', label: t('savings.groups.paidContributions'), render: (row) => formatCount(row?.paidContributionCount) },
      { key: 'overdue', label: t('savings.groups.overdueContributions'), render: (row) => formatCount(row?.overdueContributionCount) },
      { key: 'treasuryBalance', label: t('savings.groups.treasuryBalance'), render: (row) => (getGroupType(row) === 'AVEC' ? formatLocalAndReferenceMoney(getTreasuryBalance(row), row?.currency, getUsdTreasuryBalance(row), row?.referenceCurrency) : '—') },
      { key: 'createdAt', label: t('savings.groups.created'), render: (row) => formatDate(pickFirst(row?.createdAt, row?.createdDate)) },
      {
        key: 'actions',
        label: t('savings.groups.actions'),
        render: (row) => (
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <Link href={`/dashboard/savings/groups/${encodeURIComponent(getGroupId(row))}`} className="btn-neutral" style={{ textDecoration: 'none' }}>
              {t('savings.groups.open')}
            </Link>
            {isDeletedGroup(row) ? (
              <button type="button" className="btn-primary" disabled={savingAction === `restore-${getGroupId(row)}`} onClick={() => setConfirmRestore(row)}>
                {savingAction === `restore-${getGroupId(row)}` ? 'Restoring…' : 'Restore'}
              </button>
            ) : null}
          </div>
        )
      }
    ],
    [savingAction, t]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <SavingsSubnav />
      <SavingsPageHeader
        title={t('savings.groups.title')}
        description={t('savings.groups.description')}
        actions={
          <button type="button" className="btn-primary" onClick={loadGroups} disabled={loading || Boolean(savingAction)}>
            {loading ? t('common.refreshing') : t('common.refresh')}
          </button>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.75rem' }}>
        <button type="button" className="card" onClick={() => { setFilters((prev) => ({ ...prev, type: 'LIKELEMBA' })); setAppliedFilters((prev) => ({ ...prev, type: 'LIKELEMBA' })); setPage(0); }} style={{ textAlign: 'left', cursor: 'pointer' }}>
          <div style={{ display: 'grid', gap: '0.35rem' }}>
            <TypeBadge value="LIKELEMBA" />
            <div style={{ fontWeight: 800 }}>{t('savings.groups.visibleGroups', { count: visibleCounts.likelemba })}</div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{t('savings.groups.likelembaBlurb')}</div>
          </div>
        </button>
        <button type="button" className="card" onClick={() => { setFilters((prev) => ({ ...prev, type: 'AVEC' })); setAppliedFilters((prev) => ({ ...prev, type: 'AVEC' })); setPage(0); }} style={{ textAlign: 'left', cursor: 'pointer' }}>
          <div style={{ display: 'grid', gap: '0.35rem' }}>
            <TypeBadge value="AVEC" />
            <div style={{ fontWeight: 800 }}>{t('savings.groups.visibleGroups', { count: visibleCounts.avec })}</div>
            <div style={{ color: 'var(--muted)', fontSize: '13px' }}>{t('savings.groups.avecBlurb')}</div>
          </div>
        </button>
      </div>

      <SectionCard collapsible title={t('savings.groups.searchTitle')} description={t('savings.groups.searchDescription')}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem' }}>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <label htmlFor="group-reference">{t('savings.groups.reference')}</label>
            <input id="group-reference" value={filters.reference} onChange={(e) => setFilters((prev) => ({ ...prev, reference: e.target.value }))} />
          </div>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <label htmlFor="group-status">{t('common.status')}</label>
            <input id="group-status" value={filters.status} onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))} />
          </div>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <label htmlFor="group-type">{t('savings.groups.type')}</label>
            <select id="group-type" value={filters.type} onChange={(e) => setFilters((prev) => ({ ...prev, type: e.target.value }))}>
              <option value="">{t('common.all')}</option>
              <option value="LIKELEMBA">LIKELEMBA</option>
              <option value="AVEC">AVEC</option>
            </select>
          </div>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <label htmlFor="group-creator">{t('savings.groups.creatorAccountId')}</label>
            <input id="group-creator" value={filters.createdByAccountId} onChange={(e) => setFilters((prev) => ({ ...prev, createdByAccountId: e.target.value }))} />
          </div>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <label htmlFor="group-member">{t('savings.groups.memberAccountId')}</label>
            <input id="group-member" value={filters.memberAccountId} onChange={(e) => setFilters((prev) => ({ ...prev, memberAccountId: e.target.value }))} />
          </div>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <label htmlFor="group-email">Creator/member email</label>
            <input id="group-email" type="email" value={filters.email} onChange={(e) => setFilters((prev) => ({ ...prev, email: e.target.value }))} placeholder="member@example.com" />
          </div>
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            <label htmlFor="group-deleted">Deleted state</label>
            <select id="group-deleted" value={filters.deletedState} onChange={(e) => setFilters((prev) => ({ ...prev, deletedState: e.target.value }))}>
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="deleted">Deleted</option>
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn-primary" onClick={() => { setPage(0); setAppliedFilters(filters); }} disabled={loading}>
            {loading ? t('common.refreshing') : t('savings.groups.search')}
          </button>
          <button type="button" className="btn-neutral" onClick={() => { setFilters(emptyFilters); setAppliedFilters(emptyFilters); setPage(0); }}>
            {t('savings.groups.reset')}
          </button>
        </div>
      </SectionCard>

      {error ? <div className="card" style={{ color: '#b91c1c', fontWeight: 700 }}>{error}</div> : null}
      {info ? <div className="card" style={{ color: '#15803d', fontWeight: 700 }}>{info}</div> : null}

      <DataTable
        columns={columns}
        rows={rows}
        page={page}
        pageSize={size}
        totalPages={totalPages}
        totalElements={totalElements}
        canPrev={page > 0}
        canNext={page + 1 < totalPages}
        onPageChange={setPage}
        emptyLabel={t('savings.groups.noGroups')}
      />

      {confirmRestore ? (
        <AdminModal title="Restore group?" onClose={() => setConfirmRestore(null)} width={560}>
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ color: 'var(--muted)' }}>This will make the soft-deleted group visible again.</div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="btn-neutral" onClick={() => setConfirmRestore(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => handleRestore(confirmRestore)}
                disabled={savingAction === `restore-${getGroupId(confirmRestore)}`}
              >
                {savingAction === `restore-${getGroupId(confirmRestore)}` ? 'Restoring…' : 'Restore'}
              </button>
            </div>
          </div>
        </AdminModal>
      ) : null}
    </div>
  );
}
