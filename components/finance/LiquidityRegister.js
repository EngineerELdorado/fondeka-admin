'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { dashboardAccess } from '@/lib/dashboard-access.mjs';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { ContentModal } from '@/components/ContentModal';
import { DataTable } from '@/components/DataTable';
import { FINANCE_KINDS, checkedReviewLiquidity, reviewLiquidityPage, emptyLiquiditySource, financeCurrency, financeOptions, financePage, liquidityCategoryRequest, liquidityImportRequest, liquiditySourceRequest, localFinanceDate } from '@/lib/finance-registers';
import { CategorySelect, CurrencyField, Evidence, ReadStatus, WriteStatus, categoryName, timestamp, useFinanceRead, useFinanceText, useFinanceWrite } from './RegisterCommon';
import styles from './registers.module.css';

export default function LiquidityRegister() {
  const auth = useAuth(), text = useFinanceText();
  const { id, write: canWrite } = dashboardAccess(auth);
  const actor = id === null ? null : String(id);
  return actor ? auth.enableRegulatorMode === true ? <ReviewLiquidityWorkspace key={`${actor}:review`} actor={actor} /> : <LiquidityWorkspace key={actor + "/" + canWrite} actor={actor} canWrite={canWrite} /> : <p role="alert">{text('Admin access is required.', 'Un accès administrateur est nécessaire.')}</p>;
}
const customerFundsSource = row => row.reference === 'REGISTRY-V1-26' && row.kind === 'LIABILITY';
const calculatedCustomerFunds = row => customerFundsSource(row) && row.calculatedBalance?.key === 'CUSTOMER_FUNDS';
const emptyCategory = () => ({ nameEn: '', nameFr: '', active: true, displayOrder: '0' });
function LiquidityIcon({ type }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{type === 'available' ? <><path d="M4 6h14a2 2 0 0 1 2 2v10H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12" /><path d="M20 10h-5a2 2 0 0 0 0 4h5" /><path d="M16 12h.01" /></> : type === 'inTransit' ? <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> : type === 'receivables' ? <><path d="M16 3h5v5M21 3l-7 7M8 21H3v-5M3 21l7-7" /><path d="M3 10V7a4 4 0 0 1 4-4h3m11 11v3a4 4 0 0 1-4 4h-3" /></> : type === 'check' ? <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></> : <><circle cx="12" cy="12" r="9" /><path d="M12 7v6m0 4h.01" /></>}</svg>;
}
export function LiquidityWorkspace({ canWrite, actor }) {
  const text = useFinanceText(), fr = text(false, true);
  const names = { AVAILABLE: text('Available balances', 'Soldes disponibles'), IN_TRANSIT: text('Incoming settlements', 'Règlements à recevoir'), RECEIVABLE: text('Receivables', 'Créances'), LIABILITY: text('Liability record (reference only)', 'Écriture de passif (référence uniquement)') };
  const [tab, setTab] = useState('sources'), [revision, setRevision] = useState(0), [page, setPage] = useState(0);
  const [draft, setDraft] = useState({ currency: '', categoryId: '', search: '', includeInactive: false }), [filters, setFilters] = useState({ includeInactive: false }), [filterError, setFilterError] = useState('');
  const [form, setForm] = useState(null), [category, setCategory] = useState(null), [archived, setArchived] = useState(false), [selected, setSelected] = useState(null);
  const [historyId, setHistoryId] = useState(null), [historyPage, setHistoryPage] = useState(0);
  const [importForm, setImportForm] = useState({ currency: '', effectiveDate: '', confirmBalances: false });
  const write = useFinanceWrite(canWrite ? actor : null, 'liquidity', () => { setForm(null); setCategory(null); setSelected(null); setHistoryId(null); setImportForm({ currency: '', effectiveDate: '', confirmBalances: false }); setPage(0); setRevision(value => value + 1); });
  const loadOverview = useCallback(async signal => {
    const result = await api.liquidity.overview({ signal });
    if (!result?.capturedAt || !Array.isArray(result.sources) || !Array.isArray(result.totals) || result.recoveringLoans?.key !== 'ARCHIVED_LOANS' || result.recoveringLoans.editable !== false) throw new Error('The liquidity overview could not be read.');
    if (result.customerFunds?.key !== 'CUSTOMER_FUNDS' || result.customerFunds.currency !== 'USD' || typeof result.customerFunds.amount !== 'string' || result.customerFunds.editable !== false) throw new Error('Current customer funds could not be confirmed. Refresh after updating the backend.');
    return result;
  }, []);
  const overview = useFinanceRead(actor, `overview:${revision}`, loadOverview);
  const loadCategories = useCallback(signal => financeOptions(api.liquidity.categories, signal), []);
  const options = useFinanceRead(actor, `categories:${revision}`, loadCategories);
  const query = useMemo(() => ({ ...filters, page, size: 20 }), [filters, page]);
  const loadSources = useCallback(async signal => financePage(await api.liquidity.sources(query, { signal })), [query]);
  const sources = useFinanceRead(actor, JSON.stringify(['sources', query, revision]), loadSources, tab === 'sources');
  const loadSource = useCallback(async signal => {
    const row = await api.liquidity.getSource(selected.id, { signal });
    if (row?.id !== selected.id || !Number.isSafeInteger(row.version) || !row.revisionId || !FINANCE_KINDS.includes(row.kind)) throw new Error('The source could not be confirmed. Reload before editing.');
    return row;
  }, [selected]);
  const detail = useFinanceRead(actor, JSON.stringify(selected), loadSource, Boolean(selected));
  useEffect(() => {
    if (selected?.mode === 'edit' && detail.data && !customerFundsSource(detail.data) && !form) setForm({ ...emptyLiquiditySource(), ...detail.data, categoryId: detail.data.categoryId ?? '', amount: detail.data.amount ?? '', expectedVersion: detail.data.version, effectiveDate: localFinanceDate(), note: detail.data.note || '', reason: '' });
  }, [selected, detail.data, form]);
  const loadHistory = useCallback(async signal => financePage(await api.liquidity.history(historyId, { page: historyPage, size: 20 }, { signal })), [historyId, historyPage]);
  const history = useFinanceRead(actor, JSON.stringify(['history', historyId, historyPage, revision]), loadHistory, Boolean(historyId));
  const loadTemplate = useCallback(async signal => {
    const value = await api.liquidity.template({ signal });
    if (value?.version !== 'LIQUIDITY_REGISTRY_V1' || !Array.isArray(value.sources) || value.sources.length !== 26) throw new Error('The starter registry could not be read.');
    return value;
  }, []);
  const template = useFinanceRead(actor, 'template', loadTemplate, tab === 'import');
  const categories = options.data || [], balance = value => value == null ? text('Unknown', 'Inconnu') : value;
  const duplicateStarter = template.data && overview.data?.sources.some(source => template.data.sources.some(row => row.reference === source.reference));
  const openSource = (id, mode) => { setForm(null); setSelected(previous => ({ id, mode, nonce: (previous?.nonce || 0) + 1 })); };
  const openHistory = id => { setHistoryId(id); setHistoryPage(0); };
  const classification = row => calculatedCustomerFunds(row) ? text('Customer funds (calculated)', 'Fonds des clients (calculés)') : names[row.kind] || row.kind;
  const sourceFacts = row => [
    [text('Source', 'Source'), row.name], [text('Reference', 'Référence'), row.reference],
    [text('Classification', 'Classification'), classification(row)], [text('Balance', 'Solde'), `${balance(row.amount)} ${row.currency}`],
    ...(calculatedCustomerFunds(row) ? [
      [text('Calculated at', 'Calculé le'), timestamp(row.calculatedBalance.calculatedAt)],
      [text('Historical recorded balance', 'Solde historique enregistré'), `${balance(row.calculatedBalance.recordedAmount)} ${row.currency}`]
    ] : []),
    [text('Category', 'Catégorie'), categoryName(row, fr)],
    [calculatedCustomerFunds(row) ? text('Historical balance date', 'Date du solde historique') : text('Effective date', 'Date d’effet'), row.effectiveDate],
    [text('Recorded at', 'Enregistré le'), timestamp(row.recordedAt)], [text('Recorded by', 'Enregistré par'), row.recordedByAdminId],
    [text('Status', 'Statut'), row.active ? text('Active', 'Active') : text('Archived', 'Archivée')],
    [text('Notes', 'Notes'), row.note], [text('Reason', 'Motif'), row.reason],
    [text('Current version', 'Version courante'), row.version], [text('Displayed revision', 'Révision affichée'), row.revisionVersion]
  ];
  const columns = [
    { key: 'name', label: text('Source', 'Source'), priority: 0, render: row => <span className={styles.identity}><strong>{row.name}</strong><small>{row.reference}</small></span> },
    { key: 'kind', label: text('Classification', 'Classification'), priority: 1, render: classification },
    { key: 'amount', label: text('Balance', 'Solde'), priority: 1, render: row => <span className={styles.identity}>{balance(row.amount)} {row.currency}{calculatedCustomerFunds(row) && <small>{text('Live customer funds', 'Fonds actuels des clients')}</small>}</span> },
    { key: 'category', label: text('Category', 'Catégorie'), render: row => categoryName(row, fr) },
    { key: 'effectiveDate', label: text('Effective / calculated', 'Date d’effet / de calcul'), priority: 1, render: row => calculatedCustomerFunds(row) ? timestamp(row.calculatedBalance.calculatedAt) : row.effectiveDate },
    { key: 'recordedAt', label: text('Recorded', 'Enregistré'), render: row => calculatedCustomerFunds(row) ? text('Calculated automatically', 'Calculé automatiquement') : <span className={styles.identity}>{timestamp(row.recordedAt)}<small>{text('Admin', 'Admin')} {row.recordedByAdminId}</small></span> },
    { key: 'active', label: text('Status', 'Statut'), render: row => row.active ? text('Active', 'Active') : text('Archived', 'Archivée') },
    { key: 'actions', label: text('Actions', 'Actions'), render: row => <div className={styles.actions}><button type="button" className="btn-neutral btn-sm" onClick={() => openSource(row.id, 'view')}>{text('Details', 'Détails')}</button>{canWrite && !customerFundsSource(row) && <button type="button" className="btn-neutral btn-sm" disabled={write.frozen} onClick={() => openSource(row.id, 'edit')}>{text('Record balance', 'Relever le solde')}</button>}<button type="button" className="btn-neutral btn-sm" onClick={() => openHistory(row.id)}>{text('History', 'Historique')}</button>{canWrite && row.active && !customerFundsSource(row) && <button type="button" className="btn-danger btn-sm" disabled={write.frozen} onClick={() => openSource(row.id, 'delete')}>{text('Delete', 'Supprimer')}</button>}</div> }
  ];
  function apply(event) {
    event.preventDefault();
    try { const next = { includeInactive: draft.includeInactive }; if (draft.currency) next.currency = financeCurrency(draft.currency); if (draft.categoryId) next.categoryId = Number(draft.categoryId); if (draft.search.trim()) next.search = draft.search.trim(); setFilters(next); setPage(0); setFilterError(''); }
    catch (failure) { setFilterError(failure.message); }
  }
  function saveSource(event) { event.preventDefault(); try { write.save(form.id ? 'updateSource' : 'createSource', liquiditySourceRequest(form, Boolean(form.id)), form.id); } catch (failure) { write.setError(failure.message); } }
  function saveCategory(event) { event.preventDefault(); try { write.save(category.id ? 'updateCategory' : 'createCategory', liquidityCategoryRequest(category, Boolean(category.id)), category.id); } catch (failure) { write.setError(failure.message); } }
  function importRegistry(event) { event.preventDefault(); try { if (!overview.data || !template.data || duplicateStarter) throw new Error('Reload the register and review existing starter references before importing.'); write.save('importRegistry', liquidityImportRequest({ ...importForm, templateVersion: template.data.version })); } catch (failure) { write.setError(failure.message); } }
  const change = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  return <main className={styles.page}>
    <header className={styles.header}><div><h1>{text('Liquidity', 'Liquidités')}</h1><p>{text('Reconciled balances, incoming settlements, receivables and liabilities.', 'Soldes rapprochés, règlements attendus, créances et passifs.')}</p></div><div className={styles.actions}><button type="button" className="btn-neutral" onClick={() => setRevision(value => value + 1)}>{text('Refresh register', 'Actualiser le registre')}</button>{canWrite && <button type="button" className="btn-primary" disabled={write.frozen} onClick={() => { setSelected(null); setForm(emptyLiquiditySource()); }}>{text('Add source', 'Ajouter une source')}</button>}</div></header>
    {canWrite ? <WriteStatus write={write} /> : <small>{text('Read only', 'Lecture seule')}</small>}<ReadStatus resource={overview} />
    {overview.data && <><div className={styles.overviewGrid}>{overview.data.totals.map(total => <section key={total.currency} className={styles.liquiditySummary} aria-label={`${total.currency} ${text('liquidity position', 'position de liquidité')}`}>
      <div className={styles.currencyHeader}><h2>{total.currency}</h2><span className={`${styles.coverageBadge} ${total.complete ? styles.coverageComplete : styles.coverageMissing}`}><LiquidityIcon type={total.complete ? 'check' : 'warning'} />{total.complete ? text('Complete', 'Complet') : text('Missing balances', 'Soldes manquants')}</span></div>
      <div className={styles.liquidityMetrics}>{[
        ['available', text('Available', 'Disponible'), text('Ready to use', 'Fonds utilisables')],
        ['inTransit', text('Incoming settlements', 'Règlements attendus'), text('Expected, not yet available', 'Attendus, pas encore disponibles')],
        ['receivables', text('Receivables', 'Créances'), text('Amounts still to recover', 'Montants restant à recouvrer')]
      ].map(([key, label, hint]) => <div className={`${styles.balanceMetric} ${styles[key]} ${total[key] == null ? styles.unknownBalance : ''}`} key={key}>
        <div className={styles.metricLabel}><span className={styles.metricIcon}><LiquidityIcon type={key} /></span><span>{label}</span></div>
        <strong className={styles.balanceAmount}>{balance(total[key])} <small>{total.currency}</small></strong><span className={styles.metricHint}>{hint}</span>
      </div>)}
        <div className={`${styles.balanceMetric} ${styles.assetTotal} ${total.totalAssets == null ? styles.unknownBalance : ''}`}><span className={styles.metricLabel}>{text('Total assets', 'Total des actifs')}</span><strong className={styles.balanceAmount}>{balance(total.totalAssets)} <small>{total.currency}</small></strong><span className={styles.metricHint}>{text('Available + settlements + receivables', 'Disponible + règlements + créances')}</span></div>
        <div className={`${styles.balanceMetric} ${styles.liabilityTotal} ${total.liabilities == null ? styles.unknownBalance : ''}`}><span className={styles.metricLabel}>{text('Liabilities', 'Passifs')}</span><strong className={styles.balanceAmount}>{balance(total.liabilities)} <small>{total.currency}</small></strong><span className={styles.metricHint}>{text('Customer funds', 'Fonds des clients')}</span></div>
        <div className={`${styles.balanceMetric} ${styles.netPosition} ${total.netPosition == null ? styles.netUnknown : String(total.netPosition).startsWith('-') ? styles.netNegative : ''}`}><span className={styles.metricLabel}>{text('Net position', 'Position nette')}</span><strong className={styles.balanceAmount}>{balance(total.netPosition)} <small>{total.currency}</small></strong><span className={styles.metricHint}>{text('Total assets − liabilities', 'Total des actifs − passifs')}</span></div>
      </div>
      {!total.complete && <small className={styles.missingNote}>{total.unknownBalanceCount} {text('unknown amounts; affected totals remain unavailable.', 'montants inconnus ; les totaux concernés restent indisponibles.')}</small>}
    </section>)}</div>
      <small className={styles.muted}>{text('All active sources · captured', 'Toutes les sources actives · relevé du')} {timestamp(overview.data.capturedAt)}. {text('Filters below do not change these register-wide totals. Settlements and receivables are separate from available cash.', 'Les filtres ci-dessous ne modifient pas ces totaux globaux. Les règlements et créances sont distincts des fonds disponibles.')}</small>
    </>}
    <nav className={styles.tabs} aria-label={text('Liquidity views', 'Vues des liquidités')}>{[['sources', text('Sources', 'Sources')], ['categories', text('Categories', 'Catégories')], ['import', text('Starter registry', 'Registre initial')]].filter(([value]) => canWrite || value !== 'import').map(([value, label]) => <button key={value} type="button" className={tab === value ? 'btn-primary' : 'btn-neutral'} aria-pressed={tab === value} onClick={() => setTab(value)}>{label}</button>)}</nav>
    <ReadStatus resource={options} />
    {tab === 'sources' && <><details className="filter-section"><summary>{text('Filters', 'Filtres')}</summary><form onSubmit={apply} className="filter-section__body"><div className={styles.fields}><CurrencyField required={false} value={draft.currency} onChange={currency => setDraft({ ...draft, currency })} /><CategorySelect label={text('Category filter', 'Filtrer par catégorie')} emptyLabel={text('All categories', 'Toutes les catégories')} categories={categories} value={draft.categoryId} onChange={categoryId => setDraft({ ...draft, categoryId })} /><label>{text('Search sources', 'Rechercher des sources')}<input maxLength={200} value={draft.search} onChange={event => setDraft({ ...draft, search: event.target.value })} /></label><label className={styles.check}><input type="checkbox" checked={draft.includeInactive} onChange={event => setDraft({ ...draft, includeInactive: event.target.checked })} />{text('Include inactive sources', 'Inclure les sources inactives')}</label></div>{filterError && <p role="alert">{filterError}</p>}<button className="btn-primary">{text('Apply filters', 'Appliquer les filtres')}</button></form></details><ReadStatus resource={sources} />{sources.data && <DataTable columns={columns} rows={sources.data.content} page={sources.data.page.number} pageSize={sources.data.page.size} totalElements={sources.data.page.totalElements} totalPages={sources.data.page.totalPages} onPageChange={setPage} canPrev={page > 0} canNext={page + 1 < sources.data.page.totalPages} showIndex={false} showAccountQuickNav={false} emptyLabel={text('No sources match these filters.', 'Aucune source ne correspond aux filtres.')} />}</>}
    {tab === 'categories' && <section className={styles.panel}><div className={styles.header}><h2>{text('Liquidity categories', 'Catégories de liquidités')}</h2>{canWrite && <button type="button" className="btn-primary" disabled={write.frozen} onClick={() => setCategory(emptyCategory())}>{text('Add category', 'Ajouter une catégorie')}</button>}</div><details className="filter-section"><summary>{text('Filters', 'Filtres')}</summary><div className="filter-section__body"><label><input type="checkbox" checked={archived} onChange={event => setArchived(event.target.checked)} /> {text('Include archived categories', 'Inclure les catégories archivées')}</label></div></details>{options.data && <DataTable rows={categories.filter(row => archived || row.active)} columns={[{ key: 'nameEn', label: text('English name', 'Nom anglais'), priority: 0 }, { key: 'nameFr', label: text('French name', 'Nom français') }, { key: 'displayOrder', label: text('Order', 'Ordre') }, { key: 'active', label: text('Status', 'Statut'), render: row => row.active ? text('Active', 'Active') : text('Archived', 'Archivée') }, { key: 'actions', label: text('Actions', 'Actions'), render: row => <button type="button" className="btn-neutral btn-sm" disabled={write.frozen} onClick={() => setCategory({ ...row, nameFr: row.nameFr || '' })}>{text('Edit', 'Modifier')}</button> }].filter(column => canWrite || column.key !== 'actions')} showIndex={false} showAccountQuickNav={false} emptyLabel={text('No categories.', 'Aucune catégorie.')} />}</section>}
    {canWrite && tab === 'import' && <section className={styles.panel}><h2>{text('Review starter registry', 'Vérifier le registre initial')}</h2><p className={styles.muted}>{text('Import only when the starter references are absent. Confirm the valuation currency and balance date; names containing CDF do not establish the units. Recovering loans are calculated separately.', 'Importez uniquement si les références initiales sont absentes. Confirmez la devise de valorisation et la date ; les noms contenant CDF ne précisent pas les unités. Les prêts en recouvrement sont calculés séparément.')}</p><ReadStatus resource={template} />{duplicateStarter && <p role="alert">{text('Starter references already exist. Update their balances through Sources instead of importing them again.', 'Des références initiales existent déjà. Mettez leurs soldes à jour dans Sources au lieu de les réimporter.')}</p>}{template.data && <><DataTable rows={template.data.sources} columns={[{ key: 'reference', label: text('Reference', 'Référence'), priority: 0 }, { key: 'name', label: text('Source', 'Source'), priority: 1 }, { key: 'referenceAmount', label: text('Starter figure (currency unassigned)', 'Montant initial (devise non attribuée)'), priority: 1 }, { key: 'kind', label: text('Classification', 'Classification'), render: row => names[row.kind] }]} showIndex={false} showAccountQuickNav={false} pageSize={30} />
      <form className={styles.form} onSubmit={importRegistry}><div className={styles.fields}><CurrencyField value={importForm.currency} disabled={write.frozen || duplicateStarter} onChange={currency => setImportForm({ ...importForm, currency, confirmBalances: false })} /><label>{text('Confirmed balance date', 'Date du solde confirmée')}<input type="date" required min="2000-01-01" max={localFinanceDate()} disabled={write.frozen || duplicateStarter} value={importForm.effectiveDate} onChange={event => setImportForm({ ...importForm, effectiveDate: event.target.value, confirmBalances: false })} /></label><label className={`${styles.check} ${styles.wide}`}><input type="checkbox" checked={importForm.confirmBalances} disabled={write.frozen || duplicateStarter} onChange={event => setImportForm({ ...importForm, confirmBalances: event.target.checked })} />{text('I confirm all 26 balances use this currency and apply from this date.', 'Je confirme que les 26 soldes utilisent cette devise et s’appliquent à cette date.')}</label></div><WriteStatus write={write} /><button className="btn-primary" disabled={write.frozen || !overview.data || duplicateStarter || !importForm.currency || !importForm.effectiveDate || !importForm.confirmBalances}>{text('Import reviewed registry', 'Importer le registre vérifié')}</button></form></>}</section>}
    {selected && (selected.mode === 'view' || selected.mode === 'edit' && !form) && <ContentModal title={text('Source details', 'Détails de la source')} onClose={() => setSelected(null)}><ReadStatus resource={detail} />{detail.data && <Evidence rows={sourceFacts(detail.data)} />}</ContentModal>}
    {canWrite && selected?.mode === 'delete' && <ContentModal title={text('Delete liquidity source', 'Supprimer la source de liquidité')} onClose={() => !write.busy && setSelected(null)}><ReadStatus resource={detail} />{detail.data && <>
      <p>{text('Remove', 'Supprimer')} « {detail.data.name} » {text('from the liquidity table?', 'du tableau des liquidités ?')}</p>
      <p>{text('It will no longer be included in liquidity totals. Its history will be kept.', 'Cette source ne sera plus incluse dans les totaux de liquidité. Son historique sera conservé.')}</p>
      {detail.data.kind === 'IN_TRANSIT' && <p>{text('For a received settlement, update the bank balance first.', 'Pour un règlement reçu, mettez d’abord à jour le solde de la banque.')}</p>}
      {!detail.data.active && <p>{text('This source has already been removed.', 'Cette source a déjà été supprimée.')}</p>}
      <WriteStatus write={write} /><button type="button" className="btn-danger" disabled={write.frozen || !detail.data.active} onClick={() => write.save('deleteSource', { expectedVersion: detail.data.version }, detail.data.id)}>{text('Confirm deletion', 'Confirmer la suppression')}</button>
    </>}</ContentModal>}
    {canWrite && form && <ContentModal title={form.id ? text('Record a balance revision', 'Relever un nouveau solde') : text('Add liquidity source', 'Ajouter une source de liquidité')} onClose={() => { setForm(null); setSelected(null); }}><form className={styles.form} onSubmit={saveSource}><div className={styles.fields}>
      <label>{text('Source name', 'Nom de la source')}<input aria-label={text('Source name', 'Nom de la source')} required maxLength={200} disabled={write.frozen} value={form.name} onChange={event => change('name', event.target.value)} /></label>
      <label>{text('Reference (automatic if blank)', 'Référence (automatique si vide)')}<input maxLength={100} disabled={write.frozen || Boolean(form.id)} value={form.reference} onChange={event => change('reference', event.target.value)} /></label>
      <CurrencyField value={form.currency} disabled={write.frozen || Boolean(form.id)} onChange={value => change('currency', value)} />
      <label>{text('Classification', 'Classification')}<select aria-label={text('Classification', 'Classification')} disabled={write.frozen} value={form.kind} onChange={event => change('kind', event.target.value)}>{FINANCE_KINDS.map(kind => <option key={kind} value={kind}>{names[kind]}</option>)}</select></label>
      <CategorySelect activeOnly categories={categories} value={form.categoryId} disabled={write.frozen} onChange={value => change('categoryId', value)} />
      <label>{text('Balance (blank if unknown)', 'Solde (vide si inconnu)')}<input aria-label={text('Balance', 'Solde')} inputMode="decimal" disabled={write.frozen} value={form.amount} onChange={event => change('amount', event.target.value)} /></label>
      <label>{text('Effective date', 'Date d’effet')}<input aria-label={text('Effective date', 'Date d’effet')} type="date" min="2000-01-01" max={localFinanceDate()} required disabled={write.frozen} value={form.effectiveDate} onChange={event => change('effectiveDate', event.target.value)} /></label>
      <label className={styles.check}><input type="checkbox" disabled={write.frozen} checked={form.active} onChange={event => change('active', event.target.checked)} />{form.kind === 'LIABILITY' ? text('Active reference record', 'Écriture de référence active') : text('Active source (included in totals)', 'Source active (incluse dans les totaux)')}</label>
      <label className={styles.wide}>{text('Notes / valuation evidence', 'Notes / justificatif de valorisation')}<textarea maxLength={4000} disabled={write.frozen} value={form.note} onChange={event => change('note', event.target.value)} /></label>
      {form.id && <label className={styles.wide}>{text('Revision reason', 'Motif de la révision')}<textarea aria-label={text('Revision reason', 'Motif de la révision')} required maxLength={1000} disabled={write.frozen} value={form.reason} onChange={event => change('reason', event.target.value)} /></label>}
    </div><small className={styles.muted}>{form.kind === 'LIABILITY' ? text('Customer funds are calculated from dashboard balances. Manual liability records are kept for reference and do not change totals.', 'Les fonds des clients sont calculés à partir des soldes du tableau de bord. Les écritures manuelles de passif sont conservées pour référence et ne modifient pas les totaux.') : text('Blank means unknown; 0 means a confirmed zero. Only available balances may be negative. Updating a balance does not record an expense.', 'Vide signifie inconnu ; 0 signifie un zéro confirmé. Seuls les soldes disponibles peuvent être négatifs. Un relevé de solde n’enregistre pas une dépense.')}{form.id && ` ${text('Backdated observations do not replace a later effective balance. Uncheck Active to archive.', 'Un relevé antidaté ne remplace pas un solde à date d’effet ultérieure. Décochez Active pour archiver.')}`}</small><WriteStatus write={write} /><button className="btn-primary" disabled={write.frozen}>{text('Save balance', 'Enregistrer le solde')}</button></form></ContentModal>}
    {canWrite && category && <ContentModal title={text('Liquidity category', 'Catégorie de liquidités')} onClose={() => setCategory(null)}><form className={styles.form} onSubmit={saveCategory}><div className={styles.fields}>{[['nameEn', text('English name', 'Nom anglais')], ['nameFr', text('French name (optional)', 'Nom français (facultatif)')]].map(([key, label]) => <label key={key}>{label}<input aria-label={label} required={key === 'nameEn'} maxLength={200} disabled={write.frozen} value={category[key]} onChange={event => setCategory({ ...category, [key]: event.target.value })} /></label>)}<label>{text('Display order', 'Ordre d’affichage')}<input type="number" min="0" max="1000000" step="1" disabled={write.frozen} value={category.displayOrder} onChange={event => setCategory({ ...category, displayOrder: event.target.value })} /></label><label className={styles.check}><input type="checkbox" checked={category.active} disabled={write.frozen} onChange={event => setCategory({ ...category, active: event.target.checked })} />{text('Active category', 'Catégorie active')}</label></div><WriteStatus write={write} /><button className="btn-primary" disabled={write.frozen}>{text('Save category', 'Enregistrer la catégorie')}</button></form></ContentModal>}
    {historyId && <ContentModal title={text('Balance history', 'Historique des soldes')} width="min(1000px, 95vw)" onClose={() => setHistoryId(null)}><ReadStatus resource={history} />{history.data && <><p className={styles.muted}>{text('Newest recording first. The current balance follows effective dates, not recording order.', 'Derniers enregistrements en premier. Le solde courant dépend des dates d’effet, et non de l’ordre de saisie.')}</p>{history.data.content.map(row => <details key={row.revisionId}><summary>{row.effectiveDate} · {balance(row.amount)} {row.currency} · {timestamp(row.recordedAt)}</summary><Evidence rows={sourceFacts(row)} /></details>)}<div className={styles.actions}><button type="button" className="btn-neutral" disabled={historyPage === 0} onClick={() => setHistoryPage(value => value - 1)}>{text('Previous', 'Précédent')}</button><span>{history.data.page.number + 1} / {Math.max(1, history.data.page.totalPages)}</span><button type="button" className="btn-neutral" disabled={historyPage + 1 >= history.data.page.totalPages} onClick={() => setHistoryPage(value => value + 1)}>{text('Next', 'Suivant')}</button></div></>}</ContentModal>}
  </main>;
}


export function ReviewLiquidityWorkspace({ actor }) {
  const text = useFinanceText();
  const [draft, setDraft] = useState({ currency: '', search: '', includeInactive: false });
  const [filters, setFilters] = useState(draft), [page, setPage] = useState(0);
  const load = useCallback(async signal => checkedReviewLiquidity(await api.liquidity.reviewOverview({ signal })), []);
  const overview = useFinanceRead(actor, 'review-overview', load);
  const data = overview.data;
  const rows = useMemo(() => reviewLiquidityPage(data?.sources || [], filters, page), [data, filters, page]);
  const currencies = [...new Set((data?.sources || []).map(row => row.currency))].sort();
  const columns = [
    { key: 'name', label: text('Source', 'Source'), priority: 0, render: row => <span className={styles.identity}><strong>{row.name}</strong><small>{row.reference}</small></span> },
    { key: 'kind', label: text('Classification', 'Classification'), render: row => ({ AVAILABLE: text('Available balances', 'Soldes disponibles'), IN_TRANSIT: text('Incoming settlements', 'Règlements attendus'), RECEIVABLE: text('Receivables', 'Créances') }[row.kind]) },
    { key: 'amount', label: text('Amount', 'Montant'), priority: 1, render: row => `${row.amount ?? text('Unknown', 'Inconnu')} ${row.currency}` },
    { key: 'effectiveDate', label: text('Effective date', 'Date d’effet'), priority: 1 },
    { key: 'active', label: text('Status', 'Statut'), render: row => row.active ? text('Active', 'Active') : text('Archived', 'Archivée') }
  ];
  return <main className={styles.page}>
    <header className={styles.header}><div><h1>{text('Liquidity', 'Liquidités')}</h1><p>{text('Review view · sources shown only', 'Vue de vérification · sources affichées uniquement')}</p></div><button type="button" className="btn-neutral" onClick={overview.reload}>{text('Refresh register', 'Actualiser le registre')}</button></header>
    <ReadStatus resource={overview} />
    {data && <>
      <div className={styles.overviewGrid}>{data.totals.map(total => <section key={total.currency} className={styles.liquiditySummary} aria-label={`${total.currency} ${text('shown sources', 'sources affichées')}`}>
        <div className={styles.currencyHeader}><h2>{total.currency}</h2><span className={`${styles.coverageBadge} ${total.complete ? styles.coverageComplete : styles.coverageMissing}`}>{total.complete ? text('Complete', 'Complet') : text('Partial totals', 'Totaux partiels')}</span></div>
        <div className={`${styles.liquidityMetrics} ${styles.liquidityReviewMetrics}`}>{[
          ['available', text('Available', 'Disponible')], ['inTransit', text('Incoming settlements', 'Règlements attendus')], ['receivables', text('Receivables', 'Créances')], ['totalAssets', text('Total assets', 'Total des actifs')], ['netPosition', text('Net position · shown sources', 'Position nette · sources affichées')]
        ].map(([key, label]) => <div key={key} className={`${styles.balanceMetric} ${styles[key === 'totalAssets' ? 'assetTotal' : key]}`}><span className={styles.metricLabel}>{label}</span><strong className={styles.balanceAmount}>{total[key]} <small>{total.currency}</small></strong></div>)}</div>
        {!total.complete && <small className={styles.missingNote}>{total.unknownBalanceCount} {text('unavailable balances; totals include known amounts only.', 'soldes indisponibles ; les totaux incluent uniquement les montants connus.')}</small>}
      </section>)}</div>
      <small className={styles.muted}>{text('Totals cover active sources included in this view. The filters below narrow the list only. Captured', 'Les totaux couvrent les sources actives incluses dans cette vue. Les filtres ci-dessous réduisent uniquement la liste. Relevé du')} {timestamp(data.capturedAt)}.</small>
      <details className="filter-section"><summary>{text('Filters', 'Filtres')}</summary><form className="filter-section__body" onSubmit={event => { event.preventDefault(); setFilters({ ...draft }); setPage(0); }}><div className={styles.fields}>
        <label>{text('Currency', 'Devise')}<select aria-label={text('Currency', 'Devise')} value={draft.currency} onChange={event => setDraft(current => ({ ...current, currency: event.target.value }))}><option value="">{text('All currencies', 'Toutes les devises')}</option>{currencies.map(currency => <option key={currency} value={currency}>{currency}</option>)}</select></label>
        <label>{text('Search sources', 'Rechercher des sources')}<input aria-label={text('Search sources', 'Rechercher des sources')} maxLength={200} value={draft.search} onChange={event => setDraft(current => ({ ...current, search: event.target.value }))} /></label>
        <label className={styles.check}><input type="checkbox" checked={draft.includeInactive} onChange={event => setDraft(current => ({ ...current, includeInactive: event.target.checked }))} />{text('Include inactive sources', 'Inclure les sources inactives')}</label>
      </div><button className="btn-primary">{text('Apply filters', 'Appliquer les filtres')}</button></form></details>
      <DataTable columns={columns} rows={rows.content} page={rows.page.number} pageSize={rows.page.size} totalElements={rows.page.totalElements} totalPages={rows.page.totalPages} onPageChange={setPage} canPrev={rows.page.number > 0} canNext={rows.page.number + 1 < rows.page.totalPages} showIndex={false} showAccountQuickNav={false} emptyLabel={text('No sources match these filters.', 'Aucune source ne correspond aux filtres.')} />
    </>}
  </main>;
}
