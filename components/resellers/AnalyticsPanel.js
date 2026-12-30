'use client';

import { useCallback, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { dashboardAccess } from '@/lib/dashboard-access.mjs';
import { analyticsDefaults, analyticsFilters, analyticsRanking, ANALYTICS_RANKINGS, readAnalyticsOptions, readAnalyticsResult } from '@/lib/reseller-analytics';
import { Card, Alert } from './Common';
import { AnalyticsStatus, MetricCards, PeriodStamp, useAnalyticsResource } from './AnalyticsCommon';
import AnalyticsFilters from './AnalyticsFilters';
import AnalyticsTable from './AnalyticsTables';
import AnalyticsDetail from './AnalyticsDetail';
import styles from './analytics.module.css';

export default function ResellerAnalyticsPanel({ onManage }) {
  const auth = useAuth(), { session } = auth, { read: canRead } = dashboardAccess(auth);
  const subject = session?.tokens?.accessToken?.payload?.sub || session?.tokens?.idToken?.payload?.sub || '';
  const load = useCallback(async signal => readAnalyticsOptions(await api.resellers.analytics.options(signal)), []);
  const resource = useAnalyticsResource('options', load, canRead);
  if (!canRead) return <Alert>Permission denied. Staff access is required for reseller analytics.</Alert>;
  return <div className={styles.workspace}><AnalyticsStatus resource={resource} />{resource.data && <AnalyticsWorkspace key={subject} options={resource.data} onManage={onManage} />}</div>;
}

export function AnalyticsWorkspace({ options, onManage }) {
  const [draft, setDraft] = useState(() => analyticsDefaults(options));
  const [filters, setFilters] = useState(() => analyticsFilters(analyticsDefaults(options)));
  const [order, setOrder] = useState({ sortBy: 'SALES_COUNT', direction: 'DESC' }), [ranking, setRanking] = useState('sales');
  const [tab, setTab] = useState('directory'), [revision, setRevision] = useState(0), [error, setError] = useState(''), [selected, setSelected] = useState(null);
  const loadSummary = useCallback(async signal => readAnalyticsResult(await api.resellers.analytics.summary(filters, signal), 'summary'), [filters]);
  const summary = useAnalyticsResource(JSON.stringify(['summary', filters, revision]), loadSummary);
  let dirty = true;
  try { dirty = JSON.stringify(analyticsFilters(draft)) !== JSON.stringify(filters); } catch { /* Invalid drafts stay unapplied. */ }
  const apply = () => {
    try { setFilters(analyticsFilters(draft)); setRanking(''); setSelected(null); setError(''); }
    catch (err) { setError(err.message); }
  };
  const reset = () => { const next = analyticsDefaults(options); setDraft(next); setFilters(analyticsFilters(next)); setOrder({ sortBy: 'SALES_COUNT', direction: 'DESC' }); setRanking('sales'); setSelected(null); setError(''); };
  const rank = key => {
    const next = analyticsRanking(key, filters);
    setFilters(next.filters); setDraft(previous => ({ ...previous, activity: next.filters.activity })); setOrder({ sortBy: next.sortBy, direction: next.direction }); setRanking(key); setTab('directory');
  };
  return <div className={styles.workspace}>
    <div className={styles.toolbar}><div><h2 style={{ margin: 0 }}>Reseller performance</h2><p className={styles.stamp}>Captured sales and Fondeka revenue, including resellers with no matching activity.</p></div><button type="button" className="btn-neutral" disabled={summary.loading} onClick={() => setRevision(value => value + 1)}>Refresh analytics</button></div>
    <AnalyticsFilters draft={draft} setDraft={setDraft} options={options} onApply={apply} onReset={reset} error={error} dirty={dirty} />
    <AnalyticsStatus resource={summary} />
    {summary.data && <><MetricCards metrics={summary.data.data.metrics} resellerCount={summary.data.data.resellerCount} /><PeriodStamp result={summary.data} label="Summary captured" /></>}
    <Card>
      <nav className={styles.tabs} aria-label="Reseller analytics views">{[['directory', 'Directory & rankings'], ['activities', 'All activities'], ['breakdown', 'Overall breakdown']].map(([value, label]) => <button key={value} type="button" aria-pressed={tab === value} className={tab === value ? 'btn-primary btn-sm' : 'btn-neutral btn-sm'} onClick={() => setTab(value)}>{label}</button>)}</nav>
      {tab === 'directory' && <div className={styles.rankings} aria-label="Ranking presets">{ANALYTICS_RANKINGS.map(([key, label]) => <button key={key} type="button" aria-pressed={ranking === key} className={ranking === key ? 'btn-primary btn-sm' : 'btn-neutral btn-sm'} onClick={() => rank(key)}>{label}</button>)}</div>}
      <AnalyticsTable key={`${tab}:${JSON.stringify(filters)}:${tab === 'directory' ? JSON.stringify(order) : ''}`} kind={tab} filters={filters} options={options} revision={revision} onOpenReseller={setSelected} {...(tab === 'directory' ? { order, onOrder: next => { setOrder(next); setRanking(''); } } : {})} />
      <small className={styles.muted}>Cards cover the complete filtered directory. Each read has its own snapshot; a later table read may include newer activity. These metrics do not measure a reseller’s retail markup or profit.</small>
    </Card>
    <details className="card"><summary style={{ cursor: 'pointer' }}>Accounting & attribution basis</summary><p className={styles.muted}>Recognized sales are completed, unrefunded reseller-program purchases. Net revenue is platform revenue less captured referral and reseller costs; company expenses are separate. USD uses captured transaction values, without today’s exchange rates. Historical sales follow captured routing, with legacy reward snapshots as a fallback.</p></details>
    {selected != null && <AnalyticsDetail key={`${selected}:${JSON.stringify(filters)}`} accountId={selected} filters={filters} options={options} onClose={() => setSelected(null)} onManage={onManage && (accountId => { setSelected(null); onManage(accountId); })} />}
  </div>;
}
