'use client';

import Link from 'next/link';
import { StatCard } from '@/components/StatCard';
import ResponsiveTable from '@/components/ResponsiveTable';
import { useLocale } from '@/contexts/LocaleContext';
import { regulatorDashboardTables } from '@/lib/regulator-dashboard';

export function RegulatorOverview({ metrics, dashboardData, periodLabel, loading, refreshing = false, error, onRefresh, filterControls, filterPanel, headerActions = null }) {
  const { locale } = useLocale();
  const fr = String(locale).startsWith('fr');
  const text = fr ? {
    services: 'Répartition par service', actions: 'Opérations', billProducts: 'Produits de facturation', billProviders: 'Fournisseurs de factures',
    service: 'Service', action: 'Opération', product: 'Produit', provider: 'Fournisseur', count: 'Transactions', volume: 'Volume', providerFees: 'Frais fournisseur', revenue: 'Revenu', netRevenue: 'Revenu net',
    scope: 'Transactions via les moyens de paiement de RD Congo. Montants en USD.', loading: 'Chargement des données…', refresh: 'Actualiser', empty: 'Aucune activité pour les services affichés.', unavailable: 'Données indisponibles. Actualisez pour réessayer.'
  } : {
    services: 'Service mix', actions: 'Actions', billProducts: 'Bill products', billProviders: 'Bill providers',
    service: 'Service', action: 'Action', product: 'Product', provider: 'Provider', count: 'Transactions', volume: 'Volume', providerFees: 'Provider fees', revenue: 'Revenue', netRevenue: 'Net revenue',
    scope: 'Transactions using DR Congo payment methods. Amounts in USD.', loading: 'Loading activity…', refresh: 'Refresh', empty: 'No activity for the services shown.', unavailable: 'Data unavailable. Refresh to try again.'
  };
  const format = (value, currency = false) => value === null ? '—' : new Intl.NumberFormat(fr ? 'fr' : 'en-US', currency ? { style: 'currency', currency: 'USD' } : {}).format(value);
  const label = (value, kind) => ['billProducts', 'billProviders'].includes(kind) ? value : ({
    BUSINESS_API: fr ? 'Transactions API' : 'Api transactions', BUSINESS_TOOLS: fr ? 'Activations Business' : 'Business activations',
    E_SIM: 'eSIM', BILL_PAYMENTS: fr ? 'Paiements de factures' : 'Bill payments', AIRTIME_AND_DATA: fr ? 'Crédit téléphonique et données' : 'Airtime & data',
    CARD: fr ? 'Cartes' : 'Cards', PAYMENT_REQUEST: fr ? 'Demandes de paiement' : 'Payment requests'
  }[value] || value.toLowerCase().split('_').map(part => part[0]?.toUpperCase() + part.slice(1)).join(' '));
  const tables = regulatorDashboardTables(loading || error ? null : dashboardData);
  const links = [
    ['Accounts', '/dashboard/accounts/accounts'], ['KYC reviews', '/dashboard/kycs'],
    ['Cards', '/dashboard/cards'], ['Bill payments', '/dashboard/bills']
  ];
  return <div style={{ display: 'grid', gap: '1rem' }}>
    <div className="card" style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}><div><h1 style={{ margin: 0, fontSize: '1.4rem' }}>Dashboard</h1>{periodLabel && <p style={{ margin: '.35rem 0 0', color: 'var(--muted)', fontSize: 'var(--font-small)' }}>{periodLabel}</p>}</div><div className="dashboard-overview-actions">{filterControls}{headerActions}<button type="button" className="btn-neutral dashboard-refresh-button" disabled={loading || refreshing} aria-busy={Boolean(loading || refreshing)} onClick={onRefresh}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.2-5.6" /><path d="M20 5v6h-6" /></svg>{text.refresh}</button></div></div>
    {filterPanel}
    {error ? <div className="card" role="alert">{error}</div> : null}
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '1rem' }}>
      {[['New accounts', 'newAccounts'], ['Active accounts', 'activeAccounts'], ['KYC approved', 'kycApproved'], ['Cards issued', 'cardsIssued'], ['Card transactions', 'cardTransactions']].map(([title, key]) => <StatCard key={key} title={title} value={metrics?.[key] ?? '—'} />)}
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '1rem' }}>{links.map(([title, href]) => <Link key={href} href={href} className="card" style={{ textDecoration: 'none', color: 'var(--text)', fontWeight: 700 }}>{title}</Link>)}</div>
    <p style={{ margin: 0, color: 'var(--muted)', fontSize: 'var(--font-small)' }}>{text.scope}</p>
    <div className="dashboard-tables-grid">{tables.map(table => <section key={table.key} className="card" aria-labelledby={`review-${table.key}`} style={{ display: 'grid', gap: '.75rem' }}>
      <h2 id={`review-${table.key}`} style={{ margin: 0, fontSize: '1rem', fontWeight: 750 }}>{text[table.key]}</h2>
      <ResponsiveTable aria-label={text[table.key]} className="data-table dashboard-summary-table">
        <thead><tr>{[text[{ services: 'service', actions: 'action', billProducts: 'product', billProviders: 'provider' }[table.key]], text.count, text.volume, text.providerFees, text.revenue, text.netRevenue].map((heading, index) => <th scope="col" key={heading} style={{ textAlign: index ? 'right' : 'left', padding: '.6rem' }}>{heading}</th>)}</tr></thead>
        <tbody>{table.rows.length ? table.rows.map(row => <tr key={row.key}>
          <td style={{ padding: '.6rem', fontWeight: 600 }}>{label(row.label, table.key)}</td>
          {['count', 'volume', 'providerFees', 'revenue', 'netRevenue'].map(key => <td key={key} style={{ padding: '.6rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{format(row[key], key !== 'count')}</td>)}
        </tr>) : <tr><td colSpan={6} style={{ padding: '1rem .6rem', color: 'var(--muted)' }}>{loading ? text.loading : error ? text.unavailable : text.empty}</td></tr>}</tbody>
      </ResponsiveTable>
    </section>)}</div>
  </div>;
}
