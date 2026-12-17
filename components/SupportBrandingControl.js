'use client';

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { visibilityPermissions } from '@/lib/customer-service-visibility';
import SupportBrandingSettings from './SupportBrandingSettings';

export default function SupportBrandingControl() {
  const { session } = useAuth();
  const { locale } = useLocale();
  const permissions = visibilityPermissions(session);
  const [open, setOpen] = useState(false);
  if (!permissions.canRead) return null;
  const identity = session?.tokens?.idToken?.payload?.sub || session?.tokens?.accessToken?.payload?.sub || '';
  return <div id="customer-service-messenger-labels">
    <button type="button" className="btn-neutral btn-sm" onClick={() => setOpen(true)}>{String(locale).startsWith('fr') ? 'Libellés du chat' : 'Messenger labels'}</button>
    {open && <SupportBrandingSettings key={`${identity}:${permissions.canWrite}`} canWrite={permissions.canWrite} locale={locale} onClose={() => setOpen(false)} />}
  </div>;
}
