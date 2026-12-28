'use client';

import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { verificationPermissions } from '@/lib/business-verification';

export function BusinessVerificationLink({ businessId }) {
  const { session, adminProfile } = useAuth();
  const { t } = useLocale();
  if (!verificationPermissions(session, adminProfile).review) return null;

  const query = businessId == null ? '' : `?businessId=${encodeURIComponent(businessId)}`;
  return (
    <Link href={`/dashboard/businesses/verification${query}`} className="btn-neutral">
      {t('layout.nav.paymentApiVerification')}
    </Link>
  );
}
