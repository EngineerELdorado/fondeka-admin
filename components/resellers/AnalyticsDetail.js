'use client';

import { useCallback, useMemo, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import { ContentModal } from '@/components/ContentModal';
import { DataTable } from '@/components/DataTable';
import { useAuth } from '@/contexts/AuthContext';
import { canOpenCustomerRecords } from '@/lib/dashboard-access.mjs';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { api } from '@/lib/api';
import { analyticsDecimal, analyticsSingleFilters, readAnalyticsResult } from '@/lib/reseller-analytics';
import { resellerDate, resellerLabel } from '@/lib/resellers';
import { BehaviorFacts, Facts } from './Common';
import { AnalyticsStatus, MetricCards, PeriodStamp, useAnalyticsResource } from './AnalyticsCommon';
import AnalyticsTable from './AnalyticsTables';
import styles from './analytics.module.css';

export default function AnalyticsDetail({ accountId, filters, options, onClose, onManage }) {
  const openRecords = canOpenCustomerRecords(useAuth());
  const { locale } = useLocale();
  const [tab, setTab] = useState('activities'), [revision, setRevision] = useState(0), [behavior, setBehavior] = useState(null);
  const singleFilters = useMemo(() => analyticsSingleFilters(filters), [filters]);
  const load = useCallback(async signal => {
    const result = readAnalyticsResult(await api.resellers.analytics.detail(accountId, singleFilters, signal), 'detail');
    if (String(result.data.reseller.accountId) !== String(accountId)) throw new Error('The returned profile belongs to another account. Refresh to retry.');
    return result;
  }, [accountId, singleFilters]);
  const resource = useAnalyticsResource(JSON.stringify(['detail', accountId, singleFilters, revision]), load);
  const detail = resource.data?.data, reseller = detail?.reseller;
  const number = value => analyticsDecimal(value, locale);
  const simpleTable = (rows, columns, emptyLabel) => <DataTable rows={rows} columns={columns} showIndex={false} showAccountQuickNav={false} pageSize={10} emptyLabel={emptyLabel} />;
  return <ContentModal title={reseller ? `${reseller.displayName || 'Reseller'} · ${reseller.accountReference || `Account ${accountId}`}` : `Reseller account ${accountId}`} onClose={onClose} width="min(1320px, 96vw)">
    <div className={styles.details}>
      <div className={styles.toolbar}>{openRecords && <Link href={`/dashboard/accounts/accounts/${accountId}`}>Open customer account ↗</Link>}<div className={styles.rankings}>
        <button type="button" className="btn-neutral btn-sm" disabled={resource.loading} onClick={() => setRevision(value => value + 1)}>Refresh reseller</button>
        {onManage && <button type="button" className="btn-neutral btn-sm" onClick={() => onManage(accountId)}>Enrollment & account settings</button>}
      </div></div>
      <AnalyticsStatus resource={resource} />
      {detail && <>
        <Facts rows={[
          ['Country', reseller.countryName ? `${reseller.countryName} (${reseller.countryCode})` : reseller.countryCode], ['Enrollment', resellerLabel(reseller.enrollmentState)],
          ['Email', reseller.email], ['Phone', reseller.phone], ['KYC', reseller.kycStatus ? resellerLabel(reseller.kycStatus) : 'Unknown'], ['Blacklisted', reseller.blacklisted ? 'Yes' : 'No'],
          ['Enrolled at', resellerDate(reseller.enrolledAt)], ['Enabled since', resellerDate(reseller.enabledSince)], ['Current invitees', reseller.currentInviteeCount]
        ]} />
        <MetricCards metrics={reseller.metrics} />
        <PeriodStamp result={resource.data} label="Profile captured" />
        <small className={styles.muted}>The selected dates and purchase filters apply here. Directory profile filters and metric thresholds do not restrict this reseller’s detail.</small>
        <nav className={styles.tabs} aria-label="Reseller analytics detail views">{[['activities', 'Activities'], ['breakdown', 'Product & monthly breakdowns'], ['invitees', 'Invitees'], ['points', 'Current points & eligibility'], ['settings', 'Account rules & behavior']].map(([value, label]) => <button key={value} type="button" aria-pressed={tab === value} className={tab === value ? 'btn-primary btn-sm' : 'btn-neutral btn-sm'} onClick={() => setTab(value)}>{label}</button>)}</nav>
        {['activities', 'breakdown', 'invitees'].includes(tab) && <AnalyticsTable key={`${accountId}:${tab}:${JSON.stringify(singleFilters)}`} kind={tab} accountId={accountId} filters={singleFilters} options={options} revision={revision} />}
        {tab === 'points' && <>
          <h3>Current points by currency</h3><small className={styles.muted}>Current balances and eligibility are independent of the selected reporting period. Held points are already excluded from available balances. Different currencies are never added together.</small>
          <Facts rows={[
            ['Currently enrolled', detail.currentPointsAndEligibility.reseller ? 'Yes' : 'No'], ['Earning enabled', detail.currentPointsAndEligibility.earningEnabled ? 'Yes' : 'No'], ['Self-enrollment suspended', reseller.selfEnrollmentSuspended ? 'Yes' : 'No']
          ]} />
          {simpleTable(detail.currentPointsAndEligibility.pointsByCurrency, [
            { key: 'currency', label: 'Currency', priority: 0 }, ...[['available', 'Available'], ['held', 'Held'], ['deficit', 'Deficit'], ['lifetimeEarned', 'Lifetime earned'], ['redeemed', 'Redeemed'], ['reversed', 'Reversed']].map(([key, label]) => ({ key, label, render: row => number(row[key]) }))
          ], 'No current reseller points.')}
          <h3>Effective product eligibility</h3>
          {simpleTable(detail.currentPointsAndEligibility.billProducts, [
            { key: 'billProductCode', label: 'Bill product', priority: 0, render: row => row.billProductCode || `Product ${row.billProductId}` },
            { key: 'eligible', label: 'Invitee reward path', render: row => row.eligible ? 'Eligible' : 'Not eligible' },
            { key: 'ownPurchaseEligible', label: 'Own purchase', render: row => row.ownPurchaseEligible ? 'Eligible' : 'Not eligible' },
            { key: 'percentage', label: 'Rate / basis', render: row => row.percentage == null ? '—' : `${number(row.percentage)}% · ${resellerLabel(row.basis)}` },
            { key: 'source', label: 'Effective source' }, { key: 'maxPoints', label: 'Cap', render: row => row.maxPoints == null ? 'No cap' : number(row.maxPoints) },
            { key: 'actions', label: 'Actions', render: row => <button type="button" className="btn-neutral btn-sm" onClick={() => setBehavior(row.behavior || {})}>Effective behavior</button> }
          ], 'No effective products.')}
        </>}
        {tab === 'settings' && <>
          <h3>Current enrollment</h3><Facts rows={[
            ['Enrollment version', detail.enrollment?.version], ['Admin notes', detail.enrollment?.notes], ['Removed', detail.enrollment?.removed],
            ['Self-enrolled at', resellerDate(reseller.selfEnrolledAt)], ['Current inviter', reseller.inviterAccountId], ['Upstream earnings blocked', detail.enrollment?.upstreamEarningsBlocked]
          ]} />
          <h3>Account commission rules</h3><small className={styles.muted}>These are account-specific settings. The effective product view also resolves inherited global rules.</small>
          {simpleTable(detail.commissionRules, [
            { key: 'billProductCode', label: 'Product / service', priority: 0, render: row => row.billProductCode || resellerLabel(row.service) },
            { key: 'percentage', label: 'Rate', render: row => `${number(row.percentage)}%` }, { key: 'basis', label: 'Basis', render: row => resellerLabel(row.basis) },
            { key: 'enabled', label: 'Enabled', render: row => row.enabled ? 'Yes' : 'No' }, { key: 'maxPoints', label: 'Cap', render: row => row.maxPoints == null ? 'No cap' : number(row.maxPoints) }, { key: 'notes', label: 'Notes' }
          ], 'No account commission overrides; global rules may apply.')}
          <h3>Account behavior overrides</h3>
          {simpleTable(detail.behaviorPolicies, [
            { key: 'scope', label: 'Scope', priority: 0, render: row => row.billProductId ? `Product ${row.billProductId}` : row.service ? resellerLabel(row.service) : 'Account default' },
            { key: 'notes', label: 'Notes' }, { key: 'actions', label: 'Actions', render: row => <button type="button" className="btn-neutral btn-sm" onClick={() => setBehavior(row)}>View behavior</button> }
          ], 'No account behavior overrides; inherited settings apply.')}
        </>}
      </>}
      <small className={styles.muted}>Analytics is read only. Rewards, enrollment and reconciliation use their existing management actions.</small>
    </div>
    {behavior && <ContentModal title="Reseller reward behavior" onClose={() => setBehavior(null)}><BehaviorFacts values={behavior} /></ContentModal>}
  </ContentModal>;
}
