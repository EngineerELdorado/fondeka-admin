'use client';

import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { supportPermissions } from '@/lib/support.mjs';
import { SupportBadge, useSupportAlerts } from './SupportAlerts';
import styles from './SupportAlerts.module.css';

export default function SupportInboxShortcut() {
  const { session, adminProfile } = useAuth();
  const { locale } = useLocale();
  const { unreadLabel } = useSupportAlerts();
  if (!supportPermissions(session, adminProfile).canRead) return null;
  const french = locale === 'fr';
  const title = french ? 'Ouvrir le service client dans un nouvel onglet' : 'Open Support in a new tab';
  const label = unreadLabel ? `${title} · ${unreadLabel}` : title;
  return <Link href="/dashboard/support" target="_blank" rel="noopener noreferrer" prefetch={false}
    className={`btn-neutral btn-sm ${styles.shortcut}`} title={label} aria-label={label}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" /></svg>
    <span>{french ? 'Service client' : 'Support'}</span>
    <SupportBadge />
    <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4h9v9M16 4 4 16" /></svg>
  </Link>;
}
