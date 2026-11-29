'use client';

import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { useAuth } from '@/contexts/AuthContext';
import { osmoseAccess } from '@/lib/osmose';

const sections = [
  { href: '/dashboard/bills/osmose', title: 'OSMOSE · Canal+', blurb: 'Rwanda and DR Congo credentials, automation, account exceptions and catalogue translations.', superAdminOnly: true },
  { href: '/dashboard/bills/umeme-infrastructure', title: 'Umeme infrastructure', blurb: 'Gradual SOCODEE and VIRUNGA rollout, with product and account exceptions.' },
  { href: '/dashboard/bills/products', title: 'Bill Products', blurb: 'Catalog of billable products (code, name, rank, active).' },
  { href: '/dashboard/bills/manual-tv', title: 'Manual TV fulfillment', blurb: 'Review collected TV payments and record staff activation or reconciliation.' },
  { href: '/dashboard/bills/providers', title: 'Bill Providers', blurb: 'Manage bill providers and ranking.' },
  { href: '/dashboard/bills/utility-catalog', title: 'Utility Bill Catalog', blurb: 'Explore cached Zendit utility catalog items.' },
  { href: '/dashboard/bills/utility-catalog-sync', title: 'Utility Bill Catalog Sync', blurb: 'Monitor cache freshness and enqueue manual utility catalog syncs.' },
  { href: '/dashboard/bills/cegaweb-profiles', title: 'CegaWeb Profiles', blurb: 'Manage Canal+ credentials per country.' },
  { href: '/dashboard/bills/product-providers', title: 'Product ↔ Provider', blurb: 'Map bill products to providers with rank/active.' },
  { href: '/dashboard/bills/offers', title: 'Product/Provider Offers', blurb: 'Offers per product/provider mapping.' },
  { href: '/dashboard/bills/options', title: 'Product/Provider Options', blurb: 'Options tied to product/provider.' },
  { href: '/dashboard/bills/offer-options', title: 'Offer ↔ Option', blurb: 'Join offers to options.' }
];

export default function BillsHubPage() {
  const { session } = useAuth();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <div style={{ fontSize: '20px', fontWeight: 800 }}>Bills</div>
        <div style={{ color: 'var(--muted)' }}>Friendly UIs for bill catalog and mappings.</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '1rem' }}>
        {sections.filter(item => !item.superAdminOnly || osmoseAccess(session)).map((item) => (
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
