'use client';

import { createContext, useContext } from 'react';
import { useLocale } from '@/contexts/LocaleContext';

export const DashboardNavigationContext = createContext(null);

export function DashboardMenuButton({ className = '', children, onNavigate, label }) {
  const navigation = useContext(DashboardNavigationContext);
  const { t } = useLocale();
  if (!navigation) return null;
  return <button type="button" className={`dashboard-menu-toggle ${className}`} onClick={() => { onNavigate?.(); navigation.toggleMenu(); }} aria-label={label || t('layout.toggleMenu')} title={label || t('layout.toggleMenu')} aria-haspopup="dialog" aria-expanded={navigation.menuOpen} aria-controls="dashboard-nav">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
    {children}
  </button>;
}
