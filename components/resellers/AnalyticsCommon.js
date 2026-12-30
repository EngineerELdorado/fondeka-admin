'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { resellerDate } from '@/lib/resellers';
import { dashboardAccess } from '@/lib/dashboard-access.mjs';
import { analyticsUsd } from '@/lib/reseller-analytics';
import styles from './analytics.module.css';

// Every result stays tied to its exact filters and signed-in admin. A late read
// cannot place another account or period's financial data into the current view.
export function useAnalyticsResource(key, load, enabled = true) {
  const auth = useAuth(), { session } = auth, { read: canRead, id } = dashboardAccess(auth);
  const subject = session?.tokens?.accessToken?.payload?.sub || session?.tokens?.idToken?.payload?.sub || '';
  const [revision, setRevision] = useState(0), [state, setState] = useState(null);
  const identity = JSON.stringify([subject, id, key, revision]);
  useEffect(() => {
    if (!enabled || !canRead) return undefined;
    let active = true; const controller = new AbortController();
    setState({ identity, loading: true });
    Promise.resolve().then(() => active ? load(controller.signal) : undefined).then(data => { if (active) setState({ identity, data, loading: false }); })
      .catch(error => { if (active) setState({ identity, loading: false, error: `${error?.status === 404 ? 'Reseller analytics is unavailable or this enrollment no longer exists. ' : error?.status === 403 ? 'Permission denied. ' : ''}${error?.message || 'Unable to load analytics. Refresh to retry.'}` }); });
    return () => { active = false; controller.abort(); };
  }, [identity, load, enabled, canRead]);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  const current = enabled && canRead && state?.identity === identity;
  return { data: current ? state.data : null, loading: enabled && canRead && (!current || Boolean(state.loading)), error: current ? state.error : '', reload };
}
export function AnalyticsStatus({ resource }) {
  return <>{resource.loading && <div role="status">Loading analytics…</div>}{resource.error && <div className="alert alert-error" role="alert">{resource.error} <button type="button" className="btn-neutral btn-sm" onClick={resource.reload}>Retry analytics</button></div>}</>;
}
export function MetricCards({ metrics, resellerCount }) {
  const { locale } = useLocale();
  if (!metrics) return null;
  const count = value => Number.isInteger(value) ? new Intl.NumberFormat(locale || 'en').format(value) : 'Unavailable';
  return <><div className={styles.cards}>
    {resellerCount != null && <div className={styles.metric}><span>Resellers</span><strong>{count(resellerCount)}</strong></div>}
    <div className={styles.metric}><span>Successful sales</span><strong>{count(metrics.salesCount)}</strong><small className={styles.muted}>{count(metrics.ownSalesCount)} own · {count(metrics.inviteeSalesCount)} invitee</small></div>
    <div className={styles.metric}><span>Sale volume</span><strong>{analyticsUsd(metrics.usd?.volume, locale)}</strong>{metrics.usd?.volume == null && metrics.usd?.knownVolume != null && <small className={styles.muted}>Known portion: {analyticsUsd(metrics.usd.knownVolume, locale)}</small>}</div>
    <div className={styles.metric} title="Captured reseller commission for recognized sales in this period. Current available points are shown separately."><span>Reseller commission</span><strong>{analyticsUsd(metrics.usd?.resellerCost, locale)}</strong></div>
    <div className={`${styles.metric} ${styles.revenue}`}><span>Fondeka net revenue</span><strong>{analyticsUsd(metrics.usd?.netRevenue, locale)}</strong></div>
    {resellerCount == null && <div className={styles.metric}><span>Buyers / products</span><strong>{count(metrics.buyerCount)} / {count(metrics.productCount)}</strong></div>}
  </div>
    {metrics.usd?.missingConversionCount > 0 && <p className={styles.notice}>{count(metrics.usd.missingConversionCount)} sales have incomplete captured USD values. Unavailable totals are not zero.</p>}
    {metrics.rewardSyncPendingCount > 0 && <p className={styles.notice}>{count(metrics.rewardSyncPendingCount)} {metrics.rewardSyncPendingCount === 1 ? 'transaction awaits' : 'transactions await'} reward synchronization. Recorded incentive costs and net revenue may change after the worker runs.</p>}
  </>;
}
export function PeriodStamp({ result, label = 'Captured' }) {
  if (!result) return null;
  const period = result.period;
  return <p className={styles.stamp}>{period.allTime ? 'All history through ' + period.to : `${period.from} → ${period.to}`} · {period.timeZone} · {label}: {resellerDate(result.snapshotAt)}</p>;
}
