'use client';

import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { osmoseAccess } from '@/lib/osmose';
import OsmoseSettings from '@/components/osmose/Settings';

export default function OsmosePage() {
  const { session } = useAuth(), { locale } = useLocale();
  if (!osmoseAccess(session)) return <div className="card" role="alert">{String(locale).startsWith('fr') ? 'Seuls les super administrateurs peuvent consulter et gérer OSMOSE.' : 'Only super administrators can view and manage OSMOSE.'}</div>;
  return <OsmoseSettings key={session?.tokens?.accessToken?.payload?.sub || session?.tokens?.idToken?.payload?.sub || 'admin'} />;
}
