'use client';

import { useCallback, useMemo, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import { useAuth } from '@/contexts/AuthContext';
import { canOpenCustomerRecords } from '@/lib/dashboard-access.mjs';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { DataTable } from '@/components/DataTable';
import { ContentModal } from '@/components/ContentModal';
import TransactionStatusBadge from '@/components/TransactionStatusBadge';
import { api } from '@/lib/api';
import { resellerDate, resellerLabel } from '@/lib/resellers';
import { analyticsDecimal, analyticsPageQuery, analyticsUsd, ANALYTICS_SORTS, readAnalyticsResult } from '@/lib/reseller-analytics';
import { Facts, Field } from './Common';
import { AnalyticsStatus, PeriodStamp, useAnalyticsResource } from './AnalyticsCommon';
import styles from './analytics.module.css';

export function ActivityDetails({ row, onClose }) {
  const openRecords = canOpenCustomerRecords(useAuth());
  return <ContentModal title={`Purchase · ${row.transactionReference || row.transactionId}`} onClose={onClose} width="min(1000px, 95vw)"><div className={styles.workspace}>
    {openRecords && <Link href={`/dashboard/transactions?transactionId=${row.transactionId}`}>Open protected transaction / timeline ↗</Link>}
    <h3>Purchase</h3><Facts rows={[
      ['Buyer', [row.buyerName, row.buyerReference, row.buyerCountryCode].filter(Boolean).join(' · ')], ['Buyer account ID', row.buyerAccountId], ['Reseller account ID', row.resellerAccountId],
      ['Transaction status', row.status], ['Recognized sale', row.sale ? 'Yes' : 'No'], ['Created', resellerDate(row.createdAt)], ['Refunded', resellerDate(row.refundedAt)],
      ['Product / provider', [row.billProductName, row.billProviderName].filter(Boolean).join(' · ')], ['Service / action', `${row.service} · ${row.action}`],
      ['Payment method', [row.paymentMethodName, row.paymentMethodType].filter(Boolean).join(' · ')], ['Principal', `${analyticsDecimal(row.amount)} ${row.currency || ''}`], ['Gross amount', `${analyticsDecimal(row.grossAmount)} ${row.currency || ''}`],
      ['USD volume', analyticsUsd(row.volumeUsd)], ['Platform revenue', analyticsUsd(row.platformRevenueUsd)], ['Reseller commission', analyticsUsd(row.resellerCostUsd)], ['Fondeka net revenue', analyticsUsd(row.netRevenueUsd)]
    ]} />
    <h3>Captured attribution & reward</h3><Facts rows={[
      ['Origin', row.origin ? resellerLabel(row.origin) : 'Not captured'], ['Attribution source', row.attributionSource], ['Reward mode', row.rewardMode], ['Decision reason', row.decisionReason], ['Canceled by enrollment', row.cancelledByEnrollment ? 'Yes' : 'No'],
      ['Reward ID / state', [row.rewardId, row.rewardStatus].filter(value => value != null).join(' · ')], ['Reward points', row.rewardPoints == null ? 'No reward record' : `${analyticsDecimal(row.rewardPoints)} ${row.rewardCurrency || ''}`],
      ['Redeemed points', row.redeemedPoints == null ? '—' : `${analyticsDecimal(row.redeemedPoints)} ${row.rewardCurrency || ''}`], ['Rule ID / source', [row.ruleId, row.ruleSource].filter(value => value != null).join(' · ')], ['Reward percentage', row.rewardPercentage == null ? '—' : `${analyticsDecimal(row.rewardPercentage)}%`]
    ]} />
  </div></ContentModal>;
}

export default function AnalyticsTable({ kind, filters, options, accountId = null, revision = 0, order, onOrder, onOpenReseller }) {
  const { locale } = useLocale();
  const openRecords = canOpenCustomerRecords(useAuth());
  const [page, setPage] = useState(0), [size, setSize] = useState(Math.min(20, options.maximumPageSize));
  const [localOrder, setLocalOrder] = useState({ sortBy: kind === 'activities' ? 'CREATED_AT' : kind === 'breakdown' ? 'VOLUME_USD' : 'SALES_COUNT', direction: 'DESC' });
  const [groupBy, setGroupBy] = useState('PRODUCT'), [activity, setActivity] = useState(null);
  const selectedOrder = order || localOrder;
  const changeOrder = next => { setPage(0); if (onOrder) onOrder(next); else setLocalOrder(next); };
  const query = useMemo(() => analyticsPageQuery(filters, kind, { page, size, ...selectedOrder, groupBy }, options), [filters, kind, page, size, selectedOrder, groupBy, options]);
  const load = useCallback(async signal => {
    const data = kind === 'directory' ? await api.resellers.analytics.directory(query, signal) : await api.resellers.analytics[kind](accountId, query, signal);
    return readAnalyticsResult(data, 'page');
  }, [kind, query, accountId]);
  const resource = useAnalyticsResource(JSON.stringify([kind, accountId, query, revision]), load);
  const count = value => value == null ? 'Unavailable' : new Intl.NumberFormat(locale || 'en').format(value);
  const money = value => analyticsUsd(value, locale);
  const identity = row => <span className={styles.identity}><strong>{row.displayName || `Account ${row.accountId}`}</strong><small>{row.accountReference || `Account ${row.accountId}`}</small>{row.email && <small>{row.email}</small>}{row.phone && <small>{row.phone}</small>}<small>{row.metrics?.lastActivityAt ? `Last active: ${resellerDate(row.metrics.lastActivityAt)}` : 'No matching activity'}</small></span>;
  const country = row => row.countryName ? `${row.countryName} (${row.countryCode})` : row.countryCode || '—';
  const metricColumns = [
    { key: 'salesCount', label: 'Successful sales', priority: 1, render: row => count(row.metrics?.salesCount) },
    { key: 'volume', label: 'Volume (USD)', priority: 1, render: row => money(row.metrics?.usd?.volume) },
    { key: 'resellerCommission', label: 'Reseller commission', priority: 1, render: row => money(row.metrics?.usd?.resellerCost) },
    { key: 'netRevenue', label: 'Fondeka net revenue', priority: 1, render: row => <span>{money(row.metrics?.usd?.netRevenue)}{row.metrics?.rewardSyncPendingCount > 0 && <small className={styles.muted}> · {row.metrics.rewardSyncPendingCount} pending reward sync</small>}</span> },
    { key: 'ownSales', label: 'Own / invitee sales', render: row => `${count(row.metrics?.ownSalesCount)} / ${count(row.metrics?.inviteeSalesCount)}` },
    { key: 'lastActivityAt', label: 'Last activity', render: row => resellerDate(row.metrics?.lastActivityAt) }
  ];
  const columns = kind === 'directory' ? [
    { key: 'account', label: 'Reseller', priority: 0, render: identity }, { key: 'country', label: 'Country', render: country },
    { key: 'status', label: 'Enrollment', priority: 1, render: row => resellerLabel(row.enrollmentState) }, ...metricColumns,
    { key: 'actions', label: 'Actions', render: row => <button type="button" className="btn-neutral btn-sm" onClick={() => onOpenReseller(row.accountId)}>View reseller</button> }
  ] : kind === 'breakdown' ? [
    { key: 'name', label: resellerLabel(groupBy), priority: 0, render: row => row.label || row.key || 'Unspecified' }, ...metricColumns,
    { key: 'buyerCount', label: 'Distinct buyers', render: row => count(row.metrics?.buyerCount) }, { key: 'productCount', label: 'Distinct products', render: row => count(row.metrics?.productCount) }
  ] : kind === 'invitees' ? [
    { key: 'account', label: 'Invitee / buyer', priority: 0, render: identity }, { key: 'country', label: 'Country', render: country },
    { key: 'relationship', label: 'Relationship', render: row => resellerLabel(row.relationship) }, { key: 'boundAt', label: 'Current binding', render: row => resellerDate(row.boundAt) },
    { key: 'attributionSource', label: 'Attribution source' }, { key: 'currentlyReseller', label: 'Currently reseller', render: row => row.currentlyReseller ? 'Yes' : 'No' }, ...metricColumns,
    ...(openRecords ? [{ key: 'actions', label: 'Actions', render: row => <Link className="btn-neutral btn-sm" href={`/dashboard/accounts/accounts/${row.accountId}`}>Open account</Link> }] : [])
  ] : [
    { key: 'reference', label: 'Transaction', priority: 0, render: row => <span className={styles.identity}>{openRecords ? <Link href={`/dashboard/transactions?transactionId=${row.transactionId}`}>{row.transactionReference || `Transaction ${row.transactionId}`}</Link> : row.transactionReference || `Transaction ${row.transactionId}`}<small>{resellerDate(row.createdAt)}</small></span> },
    { key: 'buyer', label: 'Buyer', render: row => <span className={styles.identity}><strong>{row.buyerName || `Account ${row.buyerAccountId}`}</strong><small>{[row.buyerReference, row.buyerCountryCode].filter(Boolean).join(' · ')}</small></span> },
    { key: 'product', label: 'Product / payment', render: row => <span className={styles.identity}><strong>{row.billProductName || (row.action ? resellerLabel(row.action) : 'Unspecified')}</strong><small>{[row.billProviderName, row.paymentMethodName].filter(Boolean).join(' · ')}</small></span> },
    { key: 'status', label: 'Status', priority: 1, render: row => <span><TransactionStatusBadge value={row.status} />{row.refundedAt && <small> · Refunded</small>}</span> },
    { key: 'origin', label: 'Captured origin', render: row => row.origin ? resellerLabel(row.origin) : 'Not captured' },
    { key: 'amount', label: 'Native principal', render: row => `${analyticsDecimal(row.amount, locale)} ${row.currency || ''}` },
    { key: 'volumeUsd', label: 'Volume (USD)', render: row => money(row.volumeUsd) }, { key: 'resellerCommission', label: 'Reseller commission', priority: 1, render: row => money(row.resellerCostUsd) }, { key: 'netRevenueUsd', label: 'Fondeka net revenue', render: row => money(row.netRevenueUsd) },
    { key: 'reward', label: 'Captured reward', render: row => row.rewardId == null ? 'No reward record' : `${analyticsDecimal(row.rewardPoints, locale)} ${row.rewardCurrency || ''} · ${resellerLabel(row.rewardStatus)}` },
    { key: 'actions', label: 'Actions', render: row => <button type="button" className="btn-neutral btn-sm" onClick={() => setActivity(row)}>Inspect purchase</button> }
  ];
  return <div className={styles.workspace}>
    <details className="filter-section"><summary>Table options</summary><div className="filter-section__body"><div className={styles.tableControls}><div className={styles.rankings}>
      {kind === 'breakdown' && <Field label="Group by"><select aria-label="Group by" value={groupBy} onChange={event => { setGroupBy(event.target.value); setPage(0); }}>{options.groupBy.map(value => <option key={value} value={value}>{resellerLabel(value)}</option>)}</select></Field>}
      <Field label="Sort by"><select aria-label="Sort by" value={selectedOrder.sortBy} onChange={event => changeOrder({ ...selectedOrder, sortBy: event.target.value })}>{ANALYTICS_SORTS[kind].filter(value => options.ordering.includes(value)).map(value => <option key={value} value={value}>{value === 'REWARD_COST_USD' ? 'Reseller commission (USD)' : resellerLabel(value)}</option>)}</select></Field>
      <Field label="Direction"><select aria-label="Direction" value={selectedOrder.direction} onChange={event => changeOrder({ ...selectedOrder, direction: event.target.value })}><option value="DESC">Highest / newest first</option><option value="ASC">Lowest / oldest first</option></select></Field>
      <Field label="Rows per page"><select aria-label="Rows per page" value={size} onChange={event => { setSize(Number(event.target.value)); setPage(0); }}>{[20, 25, 50, 100].filter(value => value <= options.maximumPageSize).map(value => <option key={value} value={value}>{value}</option>)}</select></Field>
    </div><button type="button" className="btn-neutral btn-sm" disabled={resource.loading} onClick={resource.reload}>Refresh table</button></div></div></details>
    {kind === 'activities' && ['AMOUNT', 'REWARD_POINTS'].includes(selectedOrder.sortBy) && <p className={styles.notice}>This ordering compares native numbers. Filter a single transaction currency before comparing financial magnitude; reward points retain their own reward currency.</p>}
    {kind === 'breakdown' && <small className={styles.muted}>Each group has its own totals. Distinct buyer and product counts overlap across groups.</small>}
    <AnalyticsStatus resource={resource} />
    {resource.data && <><PeriodStamp result={resource.data} label="Table captured" /><DataTable rows={resource.data.data.content} columns={columns} page={resource.data.data.number} pageSize={resource.data.data.size} totalElements={resource.data.data.totalElements} totalPages={resource.data.data.totalPages} onPageChange={setPage} canPrev={page > 0} canNext={page < 100000 && page + 1 < resource.data.data.totalPages} showIndex={false} showAccountQuickNav={false} emptyLabel={kind === 'directory' ? 'No resellers match these filters. Zero-activity resellers remain included unless filtered out.' : 'No matching records for this period and these filters.'} /></>}
    {activity && <ActivityDetails row={activity} onClose={() => setActivity(null)} />}
  </div>;
}
