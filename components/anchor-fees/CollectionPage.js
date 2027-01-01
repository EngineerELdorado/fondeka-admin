'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { anchorFeeAccess } from '@/lib/anchor-fee-collection';
import { feeTasks, feeTaskAnchors, feeTaskFromLocation } from '@/lib/anchor-fee-navigation';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import Settings from './Settings';
import Rules from './Rules';
import Charges from './Charges';
import ManualCharge from './ManualCharge';
import MaintenanceBatches from './MaintenanceBatches';
import PaymentTools from './PaymentTools';
import { useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export default function CollectionPage() {
  const { adminProfile, initialized } = useAuth(), { text } = useFeeText();
  if (!anchorFeeAccess(adminProfile)) return <div className="card">{!initialized && !adminProfile ? text('loading') : text('denied')}</div>;
  return <CollectionWorkspace key={adminProfile.id} />;
}
export function CollectionWorkspace() {
  const { text } = useFeeText(), [settings, setSettings] = useState(null), [rules, setRules] = useState(null), [refreshVersion, setRefreshVersion] = useState(0);
  const [active, setActive] = useState('monthly'), [manualAttention, setManualAttention] = useState(false), [batchAttention, setBatchAttention] = useState(false);
  const [settingsStatus, setSettingsStatus] = useState('loading');
  const [coverageVersion, setCoverageVersion] = useState(0);
  const reloadAfterCoverage = useCallback(() => {
    setSettings(null);
    setCoverageVersion(version => version + 1);
  }, []);
  const tabRefs = useRef({});
  const onChargesChanged = useCallback(() => setRefreshVersion(value => value + 1), []);
  const navigate = useCallback(task => {
    setActive(task);
    tabRefs.current[task]?.focus({ preventScroll: true });
    if (typeof window !== 'undefined') window.history?.replaceState(null, '', `${window.location?.pathname || '/dashboard/cards/anchor-fees'}${window.location?.search || ''}#${feeTaskAnchors[task]}`);
  }, []);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setActive(feeTaskFromLocation(window.location?.search, window.location?.hash));
    sync();window.addEventListener?.('hashchange', sync);
    return () => window.removeEventListener?.('hashchange', sync);
  }, []);
  const changeTab = (event, index) => {
    const next = event.key === 'ArrowRight' ? (index + 1) % feeTasks.length : event.key === 'ArrowLeft' ? (index + feeTasks.length - 1) % feeTasks.length : event.key === 'Home' ? 0 : event.key === 'End' ? feeTasks.length - 1 : null;
    if (next == null) return;
    event.preventDefault();navigate(feeTasks[next]);tabRefs.current[feeTasks[next]]?.focus();
  };
  const unread = settingsStatus === 'error' ? 'settingsUnavailable' : 'loading';
  return <div className={styles.page}>
    <header className={styles.header}><div><h1>{text('workspaceTitle')}</h1><p>{text('workspaceHelp')}</p></div><div className={styles.actions}><Link href="/dashboard/cards/fee-recoveries" className="btn-neutral btn-sm">{text('recoverUnpaidFees')}</Link><Link href="/dashboard/cards/fee-protection" className="btn-neutral btn-sm">{text('riskTitle')}</Link><Link href="/dashboard/cards/card-providers" className="btn-neutral btn-sm">← {text('back')}</Link></div></header>
    <div className={styles.savedStatus} aria-label={text('savedStatus')}>
      <div><span>{text('collectionState')}</span><strong>{text(!settings ? unread : settings.enabled ? 'on' : 'off')}</strong></div>
      <div><span>{text('monthlyCollection')}</span><strong>{text(!settings ? unread : settings.maintenanceMode === 'MANUAL' ? 'monthlyReviewMode' : settings.maintenanceMode === 'AUTOMATIC' ? 'monthlyAutomaticMode' : 'notSet')}</strong></div>
      <div><span>{text('savedPurchaseTiming')}</span><strong>{text(!settings ? unread : settings.purchaseFeeTiming ? `timing${settings.purchaseFeeTiming}` : 'settingsUnavailable')}</strong></div>
      <div><span>{text('revenueDestination')}</span><strong>{text(!settings ? unread : settings.revenueAccountId ? 'accountAdded' : 'accountNeeded')}</strong></div>
    </div>
    {settings && (!settings.revenueAccountId || rules && !rules.some(rule => rule.enabled)) && ['monthly', 'single'].includes(active) ? <div className={styles.nextStep}><div><strong>{text(!settings.revenueAccountId ? 'setupFirst' : 'chooseFeeTypes')}</strong><p>{text(!settings.revenueAccountId ? 'setupFirstHelp' : 'chooseFeeTypesHelp')}</p></div><button type="button" className="btn-neutral btn-sm" onClick={() => navigate('setup')}>{text('openSetup')}</button></div> : null}
    {manualAttention && active !== 'single' ? <div className={styles.nextStep}><span>{text('resumeCardFee')}</span><button type="button" className="btn-neutral btn-sm" onClick={() => navigate('single')}>{text('taskSingle')}</button></div> : null}
    {batchAttention && active !== 'monthly' ? <div className={styles.nextStep}><span>{text('resumeMonthlyFee')}</span><button type="button" className="btn-neutral btn-sm" onClick={() => navigate('monthly')}>{text('taskMonthly')}</button></div> : null}
    <div className={styles.taskTabs} role="tablist" aria-label={text('feeTasks')}>{feeTasks.map((task, index) => <button key={task} ref={element => { tabRefs.current[task] = element; }} id={`fee-task-${task}`} type="button" role="tab" aria-selected={active === task} aria-controls={`fee-panel-${task}`} tabIndex={active === task ? 0 : -1} onClick={() => navigate(task)} onKeyDown={event => changeTab(event, index)}>{text(`task${task[0].toUpperCase()}${task.slice(1)}`)}</button>)}</div>
    <div id="fee-panel-monthly" className={styles.taskPanel} role="tabpanel" aria-labelledby="fee-task-monthly" hidden={active !== 'monthly'}><MaintenanceBatches onCoverageSaved={reloadAfterCoverage} visible={active === 'monthly'} settings={settings} rules={rules || []} onChargesChanged={onChargesChanged} onAttention={setBatchAttention} /></div>
    <div id="fee-panel-single" className={styles.taskPanel} role="tabpanel" aria-labelledby="fee-task-single" hidden={active !== 'single'}><ManualCharge settings={settings} onChargesChanged={onChargesChanged} onAttention={setManualAttention} /></div>
    <div id="fee-panel-payments" className={styles.taskPanel} role="tabpanel" aria-labelledby="fee-task-payments" hidden={active !== 'payments'}><PaymentTools visible={active === 'payments'} onChargesChanged={onChargesChanged} onViewCharges={() => navigate('history')} /></div>
    <div id="fee-panel-history" className={styles.taskPanel} role="tabpanel" aria-labelledby="fee-task-history" hidden={active !== 'history'}><Charges rules={rules || []} settings={settings} refreshVersion={refreshVersion} /></div>
    <div id="fee-panel-setup" className={styles.taskPanel} role="tabpanel" aria-labelledby="fee-task-setup" hidden={active !== 'setup'}><Settings coverageVersion={coverageVersion} rules={rules} onSettings={setSettings} onStatus={setSettingsStatus} onMonthlyFees={() => navigate('monthly')} /><Rules settings={settings} onRules={setRules} onChargesChanged={onChargesChanged} /></div>
  </div>;
}
