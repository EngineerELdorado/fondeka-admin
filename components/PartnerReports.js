'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { reportAccessReady } from '@/lib/admin-report-access';

const today = () => new Date().toISOString().slice(0, 10);
const initial = () => ({ startDate: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), endDate: today(), timezone: 'UTC', billProductId: '', status: '', reference: '' });
const amount = value => value == null ? '—' : String(value).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
const statuses = ['NONE', 'INITIATED', 'SUBMITTED', 'PROCESSING', 'FUNDED', 'EXECUTING', 'COMPLETED', 'FAILED', 'CANCELED', 'MANUAL_INTERVENTION_REQUIRED', 'UNKNOWN'];

export default function PartnerReports({ kind = 'summary' }) {
  const { adminProfile, refreshAdminProfile, refreshSession } = useAuth();
  const { locale } = useLocale();
  const tr = (en, fr) => String(locale).startsWith('fr') ? fr : en;
  const permission = kind === 'summary' ? 'SALES_SUMMARY' : 'TRANSACTIONS';
  const allowed = reportAccessReady(adminProfile) && (!adminProfile.reportAccess.restricted || adminProfile.reportAccess.permissions.includes(permission));
  const [draft, setDraft] = useState(initial);
  const [filters, setFilters] = useState(initial);
  const [page, setPage] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const scope = JSON.stringify([adminProfile?.id, adminProfile?.reportAccess]);
  const productAllowed = value => !value || !adminProfile?.reportAccess?.restricted || adminProfile.reportAccess.billProductIds.includes(Number(value));
  const currentFilters = { ...filters, billProductId: productAllowed(filters.billProductId) ? filters.billProductId : '' };
  const requestKey = JSON.stringify([scope, kind, currentFilters, page, reload]);
  const data = snapshot?.key === requestKey ? snapshot.report : null;
  const products = snapshot?.scope === scope ? snapshot.products : [];
  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    setLoading(true); setError(null);
    (async () => {
      try {
        const query = new URLSearchParams(Object.entries(currentFilters).filter(([, value]) => value !== ''));
        if (kind === 'transactions') { query.set('page', String(page)); query.set('size', '20'); }
        else query.delete('reference');
        const [catalog, report] = await Promise.all([api.partnerReports.products(), kind === 'summary' ? api.partnerReports.summary(query) : api.partnerReports.transactions(query)]);
        if (!Array.isArray(catalog) || !report || !Array.isArray(kind === 'summary' ? report.sales : report.content)) throw new Error(tr('The report could not be loaded.', 'Le rapport n’a pas pu être chargé.'));
        const assigned = adminProfile.reportAccess;
        if (assigned.restricted && (catalog.some(product => !assigned.billProductIds.includes(product.id))
          || (kind === 'summary' ? report.sales : report.content).some(row => !assigned.billProductIds.includes(row.billProductId)))) throw new Error(tr('The report does not match your assigned products. Refresh your access.', 'Le rapport ne correspond pas aux produits qui vous sont attribués. Actualisez vos autorisations.'));
        if (kind === 'transactions' && (!['page', 'size', 'totalElements', 'totalPages'].every(key => Number.isSafeInteger(report[key]) && report[key] >= 0)
          || report.size < 1 || report.content.length > report.size || report.totalElements < report.content.length)) throw new Error(tr('The transaction page could not be read.', 'La page des transactions n’a pas pu être lue.'));
        if (!cancelled) setSnapshot({ key: requestKey, scope, products: catalog, report });
      } catch (error) {
        if (!cancelled) {
          setError(error.message);
          if (error.status === 403) void refreshAdminProfile?.();
          if (error.status === 401) void refreshSession?.(true);
        }
      }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  // requestKey binds the response to the identity, grants, filters and page that requested it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, requestKey]);
  if (!allowed) return <div role="alert" className="card">{tr('This report is not included in your access.', 'Ce rapport n’est pas inclus dans vos autorisations.')}</div>;
  const rows = kind === 'summary' ? data?.sales : data?.content;
  const field = (name, value) => setDraft(previous => ({ ...previous, [name]: value }));
  const applyFilters = event => {
    event.preventDefault();
    const timezone = draft.timezone.trim();
    try { if (!timezone) throw new Error(); new Intl.DateTimeFormat('en', { timeZone: timezone }).format(); }
    catch { setError(tr('Enter a valid IANA timezone, such as Africa/Kinshasa.', 'Saisissez un fuseau horaire IANA valide, comme Africa/Kinshasa.')); return; }
    setPage(0); setFilters({ ...draft, timezone, billProductId: productAllowed(draft.billProductId) ? draft.billProductId : '' });
  };
  const th = text => <th style={{ textAlign: 'left', whiteSpace: 'nowrap', padding: '0.7rem' }}>{text}</th>;
  const td = (value, key) => <td key={key} style={{ padding: '0.7rem', borderTop: '1px solid var(--border)' }}>{value ?? '—'}</td>;
  return <section style={{ display: 'grid', gap: '1rem' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}><div><h1>{kind === 'summary' ? tr('Sales summaries', 'Rapports de ventes') : tr('Transactions', 'Transactions')}</h1>
      <p>{tr('Read-only reports for your assigned bill products.', 'Rapports en lecture seule pour les produits de facturation qui vous sont attribués.')}</p>
    </div><button type="button" className="btn-neutral" disabled={loading} onClick={() => setReload(value => value + 1)}>{tr('Refresh', 'Actualiser')}</button></div>
    <p style={{ margin: 0, color: 'var(--muted)' }}>{currentFilters.startDate} → {currentFilters.endDate} · {currentFilters.timezone}</p>
    <details className="card"><summary style={{ cursor: 'pointer', fontWeight: 700 }}>{tr('Filters', 'Filtres')}</summary>
    <form style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.8rem', alignItems: 'end', marginTop: '1rem' }} onSubmit={applyFilters}>
      <label>{tr('From', 'Du')}<input aria-label="Start date" type="date" value={draft.startDate} onChange={event => field('startDate', event.target.value)} required /></label>
      <label>{tr('To', 'Au')}<input aria-label="End date" type="date" value={draft.endDate} onChange={event => field('endDate', event.target.value)} required /></label>
      <label>{tr('Timezone', 'Fuseau horaire')}<input aria-label="Timezone" list="partner-report-timezones" value={draft.timezone} maxLength={100} onChange={event => field('timezone', event.target.value)} required />
        <datalist id="partner-report-timezones"><option value="UTC" /><option value="Africa/Kinshasa" /><option value="Africa/Lubumbashi" /></datalist>
      </label>
      <label>{tr('Bill product', 'Produit')}<select aria-label="Bill product" value={productAllowed(draft.billProductId) ? draft.billProductId : ''} onChange={event => field('billProductId', event.target.value)}>
        <option value="">{tr('All assigned products', 'Tous les produits attribués')}</option>{products.map(product => <option key={product.id} value={product.id}>{product.displayName}</option>)}
      </select></label>
      <label>{tr('Status', 'Statut')}<select aria-label="Status" value={draft.status} onChange={event => field('status', event.target.value)}><option value="">{tr('All', 'Tous')}</option>{statuses.map(status => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}</select></label>
      {kind === 'transactions' && <label>{tr('Transaction, account or invoice reference', 'Référence de transaction, de compte ou de facture')}<input aria-label="Reference" value={draft.reference} maxLength={100} onChange={event => field('reference', event.target.value)} /></label>}
      <button className="btn-primary" disabled={loading}>{tr('Apply', 'Appliquer')}</button>
    </form>
    </details>
    {error && <div role="alert" className="card">{error}</div>}
    {loading && <div role="status">{tr('Loading…', 'Chargement…')}</div>}
    {!loading && rows && <div className="card" style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>{kind === 'summary' ? <>{th(tr('Product', 'Produit'))}{th(tr('Currency', 'Devise'))}{th(tr('Transactions', 'Transactions'))}{th(tr('Successful sales', 'Ventes réussies'))}{th(tr('Pending', 'En cours'))}{th(tr('Failed', 'Échecs'))}{th(tr('Canceled', 'Annulées'))}{th(tr('Refunded', 'Remboursées'))}{th(tr('Sales amount', 'Montant des ventes'))}</> : <>{th(tr('Reference', 'Référence'))}{th(tr('Created', 'Création'))}{th(tr('Updated', 'Mise à jour'))}{th(tr('Product', 'Produit'))}{th(tr('Account', 'Compte'))}{th(tr('Invoice', 'Facture'))}{th(tr('Status', 'Statut'))}{th(tr('Refunded', 'Remboursée'))}{th(tr('Amount', 'Montant'))}{th(tr('Currency', 'Devise'))}{th(tr('Provider reference', 'Référence du prestataire'))}</>}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={kind === 'summary' ? `${row.billProductId}-${row.currency}` : row.id}>
        {(kind === 'summary' ? [row.billProductName, row.currency, row.transactions, row.completed, row.pending, row.failed, row.canceled, row.refunded, amount(row.salesAmount)]
          : [row.reference, row.createdAt ? new Date(row.createdAt).toLocaleString(locale, { timeZone: filters.timezone }) : null, row.updatedAt ? new Date(row.updatedAt).toLocaleString(locale, { timeZone: filters.timezone }) : null, row.billProductName, row.accountNumber, row.invoiceId,
            row.status?.replaceAll('_', ' '), row.refunded ? tr('Yes', 'Oui') : tr('No', 'Non'), amount(row.amount), row.currency, row.operatorReference]).map(td)}
      </tr>)}</tbody>
    </table>{!rows.length && <p style={{ padding: '1rem' }}>{tr('No transactions for these filters.', 'Aucune transaction pour ces filtres.')}</p>}</div>}
    {kind === 'summary' && data && <p style={{ color: 'var(--muted)' }}>{tr('Sales include completed, non-refunded bill-payment amounts. Fees are excluded. Currencies are reported separately.', 'Les ventes comprennent les montants des paiements de factures terminés et non remboursés, hors frais. Chaque devise est présentée séparément.')}</p>}
    {kind === 'transactions' && data && <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
      <button type="button" className="btn-neutral" disabled={!page || loading} onClick={() => setPage(value => value - 1)}>{tr('Previous', 'Précédent')}</button>
      <span>{page + 1} / {Math.max(1, data.totalPages)} · {data.totalElements} {tr('transactions', 'transactions')}</span>
      <button type="button" className="btn-neutral" disabled={page + 1 >= data.totalPages || loading} onClick={() => setPage(value => value + 1)}>{tr('Next', 'Suivant')}</button>
    </div>}
  </section>;
}
