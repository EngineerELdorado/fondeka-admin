'use client';

import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { canEditCardMessages } from '@/lib/card-status-messages';
import { anchorFeeAccess } from '@/lib/anchor-fee-collection';

const sections = [
  { href: '/dashboard/cards/card-products', title: 'Card Products', blurb: 'Brands, logo, rank and activation.' },
  { href: '/dashboard/cards/card-providers', title: 'Card Providers', blurb: 'Issuing providers and active state.' },
  { href: '/dashboard/cards/product-providers', title: 'Product ↔ Provider', blurb: 'Map products to providers with pricing.' },
  { href: '/dashboard/cards/card-holders', title: 'Card Holders', blurb: 'Manage holders tied to accounts.' },
  { href: '/dashboard/cards/cards', title: 'Cards', blurb: 'Issue and control individual cards.' },
  { href: '/dashboard/cards/card-activities', title: 'Card Activities', blurb: 'Track deposits/withdrawals on cards.' },
  { href: '/dashboard/cards/card-purchase-intents', title: 'Card Purchase Intents', blurb: 'Purchase intents linked to transactions.' },
  { href: '/dashboard/cards/card-policy-config', title: 'Card Policy Config', blurb: 'Control customer card details flow, infrastructure and provider readiness.' },
  { href: '/dashboard/cards/card-holder-country-policies', title: 'Card Holder Country Policies', blurb: 'Allow or block card-holder creation by country.' },
  { href: '/dashboard/card-order-retries', title: 'Card Order Retries', blurb: 'Monitor and manage card order retry attempts.' }
];

export default function CardsHubPage() {
  const { adminProfile } = useAuth(), { t } = useLocale();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <div style={{ fontSize: '20px', fontWeight: 800 }}>Cards</div>
        <div style={{ color: 'var(--muted)' }}>Choose a cards area to manage with focused UIs.</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '1rem' }}>
        {[...sections.slice(0, 2),
          ...(canEditCardMessages(adminProfile) ? [{
            href: '/dashboard/cards/status-explanations',
            title: t('layout.nav.cardStatusMessages'),
            blurb: t('cardStatusMessages.description')
          }] : []),
          ...(anchorFeeAccess(adminProfile) ? [{ href: '/dashboard/cards/anchor-fees', title: t('anchorFees.title'), blurb: t('anchorFees.subtitle') }, { href: '/dashboard/cards/fee-protection', title: t('anchorFees.riskTitle'), blurb: t('anchorFees.riskHelp') }] : []), ...sections.slice(2)].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
              textDecoration: 'none',
              color: 'var(--text)'
            }}
          >
            <div style={{ fontWeight: 800 }}>{item.title}</div>
            <div style={{ color: 'var(--muted)' }}>{item.blurb}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
