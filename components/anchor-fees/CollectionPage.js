'use client';

import { useCallback, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { anchorFeeAccess } from '@/lib/anchor-fee-collection';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import Settings from './Settings';
import Rules from './Rules';
import Charges from './Charges';
import ManualCharge from './ManualCharge';
import MaintenanceBatches from './MaintenanceBatches';
import { useFeeText } from './Common';
import styles from './anchor-fees.module.css';

export default function CollectionPage() {
  const { adminProfile, initialized } = useAuth(), { text } = useFeeText();
  if (!anchorFeeAccess(adminProfile)) return <div className="card">{!initialized && !adminProfile ? text('loading') : text('denied')}</div>;
  return <CollectionWorkspace key={adminProfile.id} />;
}
export function CollectionWorkspace() {
  const { text } = useFeeText(), [settings, setSettings] = useState(null), [rules, setRules] = useState(null), [refreshVersion, setRefreshVersion] = useState(0);
  const onChargesChanged = useCallback(() => setRefreshVersion(value => value + 1), []);
  return <div className={styles.page}>
    <header className={styles.header}><div><span className={styles.eyebrow}>ANCHOR · USD</span><h1>{text('title')}</h1><p>{text('subtitle')}</p></div><Link href="/dashboard/cards/card-providers" className="btn-neutral">← {text('back')}</Link></header>
    <nav className={styles.sections} aria-label={text('title')}><a href="#collection-settings">{text('settings')}</a><a href="#fee-rules">{text('rules')}</a><a href="#fee-charges">{text('charges')}</a></nav>
    <Settings rules={rules} onSettings={setSettings} /><Rules settings={settings} onRules={setRules} onChargesChanged={onChargesChanged} /><Charges rules={rules || []} settings={settings} refreshVersion={refreshVersion}><MaintenanceBatches settings={settings} rules={rules || []} onChargesChanged={onChargesChanged} /><ManualCharge embedded settings={settings} onChargesChanged={onChargesChanged} /></Charges>
  </div>;
}
