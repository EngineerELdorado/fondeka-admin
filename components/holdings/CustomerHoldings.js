'use client';

import { useCallback, useState } from 'react';
import { useAdminResource as useRead } from '@/lib/use-admin-resource';
import CustomerEmailCampaignDialog from './CustomerEmailCampaigns';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { canOpenCustomerRecords, dashboardAccess } from '@/lib/dashboard-access.mjs';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import { holdingAmount, holdingKinds, holdingsPage, positiveAmount } from '@/lib/customer-holdings';
import { DataTable } from '@/components/DataTable';
import { ContentModal } from '@/components/ContentModal';
import styles from './holdings.module.css';

const useText = () => { const { locale } = useLocale(); return (en, fr) => locale?.startsWith('fr') ? fr : en; };
const when = value => value ? new Date(value).toLocaleString() : '—';
const humanize = key => String(key).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
function ReadState({ resource }) {
  const text = useText();
  return <>{resource.loading && <p role="status">{text('Loading…', 'Chargement…')}</p>}{resource.error && <div role="alert" className="alert alert-error">{resource.error} <button type="button" className="btn-neutral" onClick={resource.reload}>{text('Retry', 'Réessayer')}</button></div>}</>;
}
function Facts({ value }) {
  const text = useText();
  return <dl className={styles.facts}>{Object.entries(value).filter(([, item]) => item == null || typeof item !== 'object').map(([key, item]) => <div key={key}><dt>{humanize(key)}</dt><dd>{item == null || item === '' ? '—' : typeof item === 'boolean' ? item ? text('Yes', 'Oui') : text('No', 'Non') : String(item)}</dd></div>)}</dl>;
}
function Balances({ values }) {
  const text = useText();
  return values?.length ? <div className={styles.balances}>{values.map(row => <span className={styles.balance} key={row.currency}><strong className={styles.amount}>{holdingAmount(row.amount, row.currency)}</strong>{positiveAmount(row.pendingAmount) && <small>{text('Pending withdrawal', 'Retrait en attente')}: {holdingAmount(row.pendingAmount, row.currency)}</small>}</span>)}</div> : <span className={styles.emptyBalance}>—</span>;
}
function PagedTable({ resource, columns, onPageChange, emptyLabel, rowStyle }) {
  return <div className={styles.tableScope}><ReadState resource={resource} />{resource.data && <DataTable columns={columns} rows={resource.data.content} page={resource.data.page.number} pageSize={resource.data.page.size} totalElements={resource.data.page.totalElements} totalPages={resource.data.page.totalPages} onPageChange={onPageChange} showIndex={false} showAccountQuickNav={false} emptyLabel={emptyLabel} rowStyle={rowStyle} />}</div>;
}

export default function CustomerHoldingsPage() {
  const auth = useAuth(), { enableRegulatorMode } = auth, text = useText();
  const { read, write, id } = dashboardAccess(auth);
  if (enableRegulatorMode === true) return <p>{text('Customer savings and crypto details are unavailable in Review mode.', 'Les détails des épargnes et cryptos des clients sont indisponibles en mode revue.')}</p>;
  if (!read) return <p role="alert">{text('Administrator access is required.', 'Un accès administrateur est nécessaire.')}</p>;
  return <CustomerHoldingsWorkspace key={`${id}-${write}`} />;
}

export function CustomerHoldingsWorkspace() {
  const { write: canWrite } = dashboardAccess(useAuth());
  const text = useText();
  const [draft, setDraft] = useState({ kind: 'ALL', search: '' }), [filters, setFilters] = useState({ kind: 'ALL', search: '' });
  const [sort, setSort] = useState('HOLDINGS_DESC');
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(0), [selected, setSelected] = useState(null), [exporting, setExporting] = useState(false), [exportError, setExportError] = useState(''), [checkedIds, setCheckedIds] = useState([]), [campaignDialog, setCampaignDialog] = useState(null);
  const load = useCallback(async signal => holdingsPage(await api.customerHoldings.list({ ...filters, sort, page, size: 20 }, { signal })), [filters, sort, page]);
  const resource = useRead(JSON.stringify([filters, sort, page]), load);
  const labels = { SAVINGS: text('All savings (personal and groups)', 'Toutes les épargnes (personnelles et groupes)'), ALL: text('All current holdings', 'Tous les avoirs actuels'), PERSONAL_SAVINGS: text('Personal savings', 'Épargnes personnelles'), GROUP_SAVINGS: text('Group savings', 'Épargnes de groupe'), CRYPTO: text('Crypto', 'Cryptos') };
  const filterCount = Number(filters.kind !== 'ALL') + Number(Boolean(filters.search));
  const resetFilters = () => { setDraft({ kind: 'ALL', search: '' });setFilters({ kind: 'ALL', search: '' });setPage(0);setCheckedIds([]); };
  const columns = [
    canWrite && { key: 'selected', label: <span className="sr-only">{text('Select customers', 'Sélectionner des clients')}</span>, width: '2.5rem', minWidth: '2.5rem', priority: 0, render: row => <input className={styles.checkbox} type="checkbox" aria-label={`${text('Select', 'Sélectionner')} ${row.name}`} checked={checkedIds.includes(row.accountId)} onChange={event => setCheckedIds(ids => event.target.checked ? [...new Set([...ids, row.accountId])] : ids.filter(id => id !== row.accountId))} /> },
    { key: 'name', label: text('Customer', 'Client'), width: '12rem', minWidth: '11rem', priority: 0, render: row => <div className={styles.identity}><strong>{row.name}</strong><small>{row.accountReference} · #{row.accountId}</small><small>{row.countryName || '—'}</small></div> },
    { key: 'contacts', label: text('Contact', 'Contact'), width: '12rem', minWidth: '12rem', priority: 2, render: row => <div className={styles.contacts}>{row.email ? <a href={`mailto:${row.email}`}>{row.email}</a> : <span className={styles.emptyBalance}>{text('No email', 'Aucun email')}</span>}{row.phone ? <a href={`tel:${row.phone}`}>{row.phone}</a> : <span className={styles.emptyBalance}>{text('No phone', 'Aucun téléphone')}</span>}</div> },
    { key: 'estimatedHoldingsUsd', label: text('Estimated holdings (USD)', 'Avoirs estimés (USD)'), width: '9rem', minWidth: '8rem', priority: 1, render: row => row.estimatedHoldingsUsd != null ? <strong className={styles.estimatedAmount}>{holdingAmount(row.estimatedHoldingsUsd, 'USD')}</strong> : <span className={styles.valuationNote}>{row.personalSavingCount + row.cryptoWalletCount > 0 ? text('Value unavailable', 'Valeur indisponible') : text('Group funds separate', 'Fonds du groupe séparés')}</span> },
    { key: 'savingsBalances', label: labels.PERSONAL_SAVINGS, width: '9rem', minWidth: '9rem', priority: 1, render: row => <Balances values={row.savingsBalances} /> },
    { key: 'activeGroupMembershipCount', label: text('Active groups', 'Groupes actifs'), width: '5.5rem', priority: 2, render: row => <span className={styles.groupCount}>{row.activeGroupMembershipCount ?? '—'}</span> },
    { key: 'cryptoBalances', label: labels.CRYPTO, width: '14rem', minWidth: '14rem', priority: 1, render: row => <Balances values={row.cryptoBalances} /> },
    { key: 'actions', label: text('Details', 'Détails'), width: '7rem', priority: 0, render: row => <button type="button" className={`btn-neutral ${styles.viewButton}`} onClick={() => setSelected(row.accountId)}>{text('View customer', 'Voir le client')}</button> }
  ].filter(Boolean);
  async function exportContacts() {
    if (!canWrite || exporting) return;
    setExporting(true);setExportError('');
    try {
      const blob = await api.customerHoldings.exportContacts({ ...filters, sort });
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url;link.download = 'customer-holdings-contacts.csv';document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
    } catch (error) { setExportError(error.message || text('Unable to export contacts.', 'Impossible d’exporter les contacts.')); }
    finally { setExporting(false); }
  }
  return <main className={styles.page}>
    <header className={styles.header}><div><h1>{text('Customers with savings or crypto', 'Clients avec épargne ou cryptos')}</h1><p>{text('Current savings balances, active group memberships and positive crypto balances. Each customer appears once.', 'Soldes actuels des épargnes, adhésions actives aux groupes et soldes cryptos positifs. Chaque client apparaît une seule fois.')}</p></div><button type="button" className="btn-neutral" disabled={resource.loading} onClick={resource.reload}>{text('Refresh', 'Actualiser')}</button></header>
    {exportError && <p role="alert" className="alert alert-error">{exportError}</p>}
    <section className={styles.directory} aria-label={text('Customer directory', 'Répertoire des clients')}>
    <div className={styles.toolbar}>
      <div className={styles.filterActions}><button type="button" className="btn-neutral" aria-expanded={showFilters} aria-controls="customer-holdings-filters" onClick={() => setShowFilters(value => !value)}>{showFilters ? text('Hide filters', 'Masquer les filtres') : text('Show filters', 'Afficher les filtres')}{filterCount > 0 && <span className={styles.filterCount}>{filterCount}</span>}</button>{checkedIds.length > 0 && <span role="status" className={styles.selectionCount}>{checkedIds.length} {text('selected', 'sélectionnés')}</span>}</div>
      {canWrite && <div className={styles.directoryActions}><button type="button" className="btn-neutral" onClick={() => setCampaignDialog({ audience: null })}>{text('Campaign history', 'Historique des campagnes')}</button><button type="button" className="btn-neutral" disabled={exporting || resource.loading || Boolean(resource.error)} onClick={exportContacts}>{exporting ? text('Exporting…', 'Export en cours…') : text('Export contacts (CSV)', 'Exporter les contacts (CSV)')}</button><button type="button" className="btn-primary" disabled={resource.loading || Boolean(resource.error) || !resource.data?.page.totalElements} onClick={() => setCampaignDialog({ audience: { ...filters, accountIds: checkedIds } })}>{checkedIds.length ? `${text('Email selected', 'Écrire à la sélection')} (${checkedIds.length})` : text('Email customers', 'Écrire aux clients')}</button></div>}
    </div>
    {showFilters && <form id="customer-holdings-filters" className={styles.filters} onSubmit={event => { event.preventDefault();setFilters({ kind: draft.kind, search: draft.search.trim() });setPage(0);setCheckedIds([]); }}>
      <label>{text('Holdings', 'Avoirs')}<select aria-label={text('Holdings', 'Avoirs')} value={draft.kind} onChange={event => setDraft(value => ({ ...value, kind: event.target.value }))}>{holdingKinds.map(key => <option key={key} value={key}>{labels[key]}</option>)}</select></label>
      <label>{text('Search customers', 'Rechercher des clients')}<input type="search" aria-label={text('Search customers', 'Rechercher des clients')} maxLength={200} value={draft.search} onChange={event => setDraft(value => ({ ...value, search: event.target.value }))} placeholder={text('Name, email, phone, account ID or reference', 'Nom, email, téléphone, identifiant ou référence du compte')} /></label>
      <div className={styles.filterButtons}><button className="btn-primary">{text('Apply filters', 'Appliquer les filtres')}</button><button type="button" className="btn-neutral" onClick={resetFilters}>{text('Reset', 'Réinitialiser')}</button></div>
    </form>}
    <div className={styles.directoryContext}>
      <div className={styles.appliedFilters}>{filterCount > 0 ? <><span>{labels[filters.kind]}{filters.search && <> · <q>{filters.search}</q></>}</span><button type="button" className="btn-neutral btn-sm" onClick={resetFilters}>{text('Clear filters', 'Effacer les filtres')}</button></> : <span>{labels.ALL}</span>}{checkedIds.length > 0 && <button type="button" className="btn-neutral btn-sm" onClick={() => setCheckedIds([])}>{text('Clear selected customers', 'Effacer la sélection des clients')}</button>}</div>
      <label className={styles.orderField}>{text('Order by', 'Trier par')}<select aria-label={text('Order by', 'Trier par')} value={sort} onChange={event => { setSort(event.target.value);setPage(0); }}>{[['HOLDINGS_DESC', text('Biggest holdings first', 'Avoirs les plus élevés en premier')], ['HOLDINGS_ASC', text('Smallest holdings first', 'Avoirs les plus faibles en premier')], ['NAME_ASC', text('Customer name (A–Z)', 'Nom du client (A–Z)')]].map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    </div>
    <PagedTable resource={resource} columns={columns} onPageChange={setPage} rowStyle={row => checkedIds.includes(row.accountId) ? { background: 'var(--accent-soft)' } : undefined} emptyLabel={text('No customers match these current holdings.', 'Aucun client ne correspond à ces avoirs actuels.')} />
    <details className={styles.balanceNote}><summary>{text('About these balances', 'À propos de ces soldes')}</summary><p>{text('Ordering uses estimated USD value of personal savings and crypto. Missing values appear last. Native balances and pending withdrawals remain separate; group funds belong to the group.', 'Le tri utilise la valeur estimée en USD des épargnes personnelles et cryptos. Les valeurs indisponibles sont placées à la fin. Les soldes natifs et retraits en attente restent séparés ; les fonds des groupes appartiennent au groupe.')}</p></details>
    </section>
    {canWrite && campaignDialog && <CustomerEmailCampaignDialog audience={campaignDialog.audience} onClose={() => setCampaignDialog(null)} />}
    {selected != null && <CustomerHoldingsDetail key={selected} accountId={selected} onEmail={canWrite && (id => { setSelected(null);setCampaignDialog({ audience: { kind: 'ALL', accountIds: [id] } }); })} onClose={() => setSelected(null)} />}
  </main>;
}

export function CustomerHoldingsDetail({ accountId, onClose, onEmail }) {
  const openRecords = canOpenCustomerRecords(useAuth());
  const text = useText();
  const [section, setSection] = useState(null), [record, setRecord] = useState(null);
  const load = useCallback(async signal => { const result = await api.customerHoldings.get(accountId, { signal }); if (result?.accountId !== accountId) throw new Error('The customer could not be confirmed. Refresh to retry.'); return result; }, [accountId]);
  const customer = useRead(accountId, load);
  const currentSection = section || (customer.data?.personalSavingCount > 0 ? 'savings' : customer.data?.activeGroupMembershipCount > 0 ? 'groups' : 'crypto');
  return <ContentModal title={text('Customer holdings', 'Avoirs du client')} width="min(1200px, 96vw)" onClose={onClose} closeLabel={text('Close', 'Fermer')}>
    {record ? <HoldingRecord key={`${record.kind}:${record.position.id}`} record={record} onBack={() => setRecord(null)} /> : <>
      <ReadState resource={customer} />
      {customer.data && <><div className={styles.customerHeader}><div><h3>{customer.data.name}</h3><p>{customer.data.accountReference} · #{customer.data.accountId}</p></div><div className={styles.directoryActions}>{openRecords && <Link className="btn-neutral" href={`/dashboard/accounts/accounts/${accountId}`}>{text('Full account details', 'Détails complets du compte')}</Link>}{onEmail && <button type="button" className="btn-primary" onClick={() => onEmail(accountId)}>{text('Email this customer', 'Envoyer un email à ce client')}</button>}</div></div>
        <dl className={styles.customerFacts}>
          <div><dt>{text('Email', 'Email')}</dt><dd>{customer.data.email ? <a href={`mailto:${customer.data.email}`}>{customer.data.email}</a> : '—'}</dd></div>
          <div><dt>{text('Phone', 'Téléphone')}</dt><dd>{customer.data.phone ? <a href={`tel:${customer.data.phone}`}>{customer.data.phone}</a> : '—'}</dd></div>
          <div><dt>{text('Country', 'Pays')}</dt><dd>{customer.data.countryName || '—'}</dd></div>
          <div><dt>{text('Customer since', 'Client depuis')}</dt><dd>{when(customer.data.createdAt)}</dd></div>
        </dl>
        <div className={`${styles.summary} ${styles.holdingSummary}`}><div><strong>{text('Personal savings', 'Épargnes personnelles')} · {customer.data.personalSavingCount}</strong><Balances values={customer.data.savingsBalances} /></div><div><strong>{text('Active group memberships', 'Adhésions actives aux groupes')}</strong><span className={styles.membershipTotal}>{customer.data.activeGroupMembershipCount}</span></div><div><strong>{text('Crypto wallets with funds', 'Portefeuilles cryptos approvisionnés')} · {customer.data.cryptoWalletCount}</strong><Balances values={customer.data.cryptoBalances} /></div></div>
        <nav className={styles.detailTabs} aria-label={text('Customer holdings sections', 'Sections des avoirs du client')}>{[['savings', text('Personal savings', 'Épargnes personnelles')], ['groups', text('Group memberships', 'Adhésions aux groupes')], ['crypto', text('Crypto wallets', 'Portefeuilles cryptos')]].map(([key, label]) => <button type="button" key={key} aria-pressed={currentSection === key} onClick={() => setSection(key)}>{label}</button>)}</nav>
        <HoldingPositions key={currentSection} accountId={accountId} section={currentSection} onRecord={setRecord} />
      </>}
    </>}
  </ContentModal>;
}

export function HoldingPositions({ accountId, section, onRecord }) {
  const openRecords = canOpenCustomerRecords(useAuth());
  const text = useText(), [page, setPage] = useState(0);
  const load = useCallback(async signal => holdingsPage(await api.customerHoldings[section](accountId, { page, size: 20 }, { signal })), [accountId, section, page]);
  const resource = useRead(JSON.stringify([accountId, section, page]), load);
  const columns = section === 'savings' ? [
    { key: 'name', label: text('Saving', 'Épargne'), priority: 0, render: row => <div className={styles.identity}><strong>{row.name}</strong><small>{row.reference}</small><small>{row.product}</small>{row.deletedAt && <small>{text('Archived record with remaining funds', 'Écriture archivée avec des fonds restants')}</small>}</div> },
    { key: 'status', label: text('Status', 'Statut') },
    { key: 'principalBalance', label: text('Principal', 'Capital'), render: row => holdingAmount(row.principalBalance, row.currency) },
    { key: 'pendingWithdrawalAmount', label: text('Pending withdrawal', 'Retrait en attente'), render: row => holdingAmount(row.pendingWithdrawalAmount, row.currency) },
    { key: 'endsAt', label: text('Maturity', 'Échéance'), render: row => when(row.endsAt) },
    { key: 'actions', label: text('Details', 'Détails'), render: row => <button type="button" className="btn-neutral" onClick={() => onRecord({ kind: 'savings', position: row })}>{text('Details and activity', 'Détails et activités')}</button> }
  ] : section === 'groups' ? [
    { key: 'name', label: text('Group', 'Groupe'), priority: 0, render: row => <div className={styles.identity}><strong>{row.name}</strong><small>{row.reference} · {row.type}</small></div> },
    { key: 'role', label: text('Member role', 'Rôle du membre') }, { key: 'groupStatus', label: text('Group status', 'Statut du groupe') },
    { key: 'contributionAmount', label: text('Contribution', 'Cotisation'), render: row => `${holdingAmount(row.contributionAmount, row.currency)} · ${row.frequency}` },
    { key: 'joinedAt', label: text('Joined', 'Adhésion'), render: row => when(row.joinedAt) },
    ...(openRecords ? [{ key: 'actions', label: text('Details', 'Détails'), render: row => <Link className="btn-neutral" href={`/dashboard/savings/groups/${row.groupId}`}>{text('Full group details', 'Détails complets du groupe')}</Link> }] : [])
  ] : [
    { key: 'productName', label: text('Asset', 'Actif'), priority: 0, render: row => <div className={styles.identity}><strong>{row.productName || row.currency || text('Unknown asset', 'Actif inconnu')}</strong><small>{row.productNetworkName} · #{row.id}</small></div> },
    { key: 'networkName', label: text('Network', 'Réseau') },
    { key: 'balance', label: text('Balance', 'Solde'), render: row => holdingAmount(row.balance, row.currency) },
    { key: 'updatedAt', label: text('Updated', 'Mis à jour'), render: row => when(row.updatedAt) },
    { key: 'actions', label: text('Details', 'Détails'), render: row => <button type="button" className="btn-neutral" onClick={() => onRecord({ kind: 'crypto', position: row })}>{text('Details and activity', 'Détails et activités')}</button> }
  ];
  return <PagedTable resource={resource} columns={columns} onPageChange={setPage} emptyLabel={text('No current positions in this section.', 'Aucun avoir actuel dans cette section.')} />;
}

export function HoldingRecord({ record, onBack }) {
  const text = useText(), [page, setPage] = useState(0), { kind, position } = record;
  const load = useCallback(async signal => {
    const result = await api.customerHoldings[kind === 'savings' ? 'savingDetails' : 'cryptoDetails'](position.id, { signal });
    if (result?.id !== position.id) throw new Error('The selected holding could not be confirmed. Refresh to retry.');
    return kind === 'savings' ? { ...result, principalBalance: position.principalBalance } : { ...result, balance: position.balance, currency: position.currency };
  }, [kind, position]);
  const activityLoad = useCallback(async signal => holdingsPage(await api.customerHoldings[kind === 'savings' ? 'savingActivities' : 'cryptoActivities'](position.id, { page, size: 20 }, { signal })), [kind, position.id, page]);
  const detail = useRead(JSON.stringify([kind, position.id]), load), activity = useRead(JSON.stringify([kind, position.id, page]), activityLoad);
  const columns = [
    { key: 'activityType', label: text('Activity', 'Activité') }, { key: 'status', label: text('Status', 'Statut') },
    { key: 'amount', label: kind === 'crypto' ? text('Change', 'Variation') : text('Recorded amount', 'Montant enregistré'), render: row => kind === 'crypto' ? holdingAmount(row.delta, row.currency || position.currency) : String(row.amount ?? '—') },
    { key: 'transactionReference', label: text('Transaction', 'Transaction'), render: row => row.transactionReference || row.transactionInternalReference || row.internalReference || row.transactionId || '—' },
    { key: 'createdAt', label: text('Recorded', 'Enregistré le'), render: row => when(row.createdAt) },
    { key: 'details', label: text('Details', 'Détails'), render: row => <details><summary>{text('All activity details', 'Tous les détails de l’activité')}</summary><Facts value={row} /></details> }
  ];
  return <section className={styles.page}><button type="button" className="btn-neutral" onClick={onBack}>{text('Back to customer holdings', 'Retour aux avoirs du client')}</button><h3>{position.name || position.productName || position.currency}</h3><ReadState resource={detail} />{detail.data && <Facts value={detail.data} />}<h3>{text('Activity history', 'Historique des activités')}</h3><PagedTable resource={activity} columns={columns} onPageChange={setPage} emptyLabel={text('No activity recorded.', 'Aucune activité enregistrée.')} /></section>;
}
