import { useCallback, useState } from 'react';
import { CatalogSelect } from '@/components/CatalogSelect';
import { api } from '@/lib/api';
import { transactionActionOption } from '@/lib/transaction-actions';
import { useAdminResource } from '@/lib/use-admin-resource';
import { blocked, optionLabel, products, productRule, targetingLabels, targetingSummary } from '@/lib/service-notices';
import s from './notices.module.css';

function Choices({ t, name, values, records, kind = 'product', countries, onChange, disabled }) {
  const title = t(...targetingLabels[name]);
  const ids = name.endsWith('Ids');
  const options = (records || []).map(item => {
    if (typeof item !== 'string') return item;
    if (name==='transactionActions') return { id:item, ...transactionActionOption(item,t('en','fr')) };
    return { id:item, value:item, name:optionLabel(item,t) };
  });
  return <div className={s.field}>
    <span>{title}</span>
    <CatalogSelect aria-label={title} multiple kind={kind} records={options} countries={countries}
      hideCountryFilter={!countries} disabled={disabled} value={(values || []).map(String)}
      onChange={event => onChange(Array.from(event.target.selectedOptions, opt => ids ? Number(opt.value) : opt.value))}>
      <option value="">{name === 'transactionStatuses' ? t('Completed by default','Réussies par défaut') : t('No restriction','Aucune restriction')}</option>
      {options.map(item => <option key={item.id} value={String(item.id)}>
        {item.displayName || item.name || '#'+item.id}
      </option>)}
    </CatalogSelect>
  </div>;
}

export function ProductRule({ t, rule, options, change, remove, busy }) {
  const { product, exclude, statuses = [] } = rule;
  const available = options.products[product] || [];
  const tool = product === 'API' || product === 'POS';
  const matches = list => list.length === statuses.length && list.every(v => statuses.includes(v));
  const select = (label,list) => <button type="button" className="btn-neutral btn-sm"
    aria-pressed={matches(list)} onClick={() => change({ statuses:list })}>{label}</button>;
  const toggle = state => {
    const specific = statuses.filter(v => available.includes(v));
    change({ statuses: specific.includes(state) ? specific.filter(v => v!==state) : [...specific,state] });
  };
  return <div className={s.rule}>
    <div className={s.between}>
      <strong>{t(...products[product])}</strong>
      <button type="button" className="btn-neutral btn-sm" onClick={remove}>{t('Remove filter','Retirer le filtre')}</button>
    </div>
    {product !== 'BILL_PAYMENT' &&
      <label>{t('Select accounts','Sélectionner les comptes')}
        <select value={exclude?'without':'with'} onChange={e => change({exclude:e.target.value==='without'})}>
          <option value="with">{t('With at least one match','Avec au moins une correspondance')}</option>
          <option value="without">{t('With no matching record','Sans aucune correspondance')}</option>
        </select>
      </label>}
    {exclude && <small>{t(
      'Accounts with no matching record qualify, including accounts that have never had this product.',
      'Les comptes sans correspondance sont retenus, y compris ceux qui n’ont jamais eu ce produit.'
    )}</small>}
    {available.length>0 && <>
      <div className={s.shortcuts}>
        {tool && select(t('Current access','Accès en cours'),['CURRENT'])}
        {select(t('Any status','Tous les statuts'),['ANY'])}
        {product==='CARD' && <>
          {select(t('Active only','Actives uniquement'),['ACTIVE'])}
          {select(t('Blocked','Bloquées'),blocked)}
          {select(t('Active and blocked','Actives et bloquées'),['ACTIVE',...blocked])}
        </>}
      </div>
      {tool && <small>{t('Current access includes qualifying bundles and purchases. Status choices below use recorded tool or bundle grants, including expired and revoked grants.',
        'L’accès en cours inclut les offres groupées et achats éligibles. Les statuts ci-dessous portent sur les droits enregistrés pour l’outil ou le forfait, y compris les droits expirés ou révoqués.')}</small>}
      <div className={s.checks} role="group" aria-label={t('Product statuses','Statuts du produit')}>
        {available.map(state => <label key={state} className={s.check}>
          <input type="checkbox" checked={statuses.includes(state)} onChange={()=>toggle(state)} />
          {optionLabel(state,t)}
        </label>)}
      </div>
      {!statuses.length && <small role="alert">{t('Choose at least one status.','Choisissez au moins un statut.')}</small>}
    </>}
    {product==='CARD' && <>
      {matches(['ANY']) && <small className={s.alert}>{t(
        'Any status includes terminated cards and failed card requests.',
        'Tous les statuts incluent les cartes résiliées et les demandes de carte ayant échoué.'
      )}</small>}
      <div className={s.grid}>{['cardProductIds','cardProviderIds'].map(name =>
        <Choices key={name} {...{t,name}} records={options[name]} values={rule[name]} disabled={busy}
          onChange={values=>change({[name]:values})} />)}</div>
      <small>{t('Status, product, provider and card inactivity must match the same card. An account with several matches receives one notice.',
        'Le statut, le produit, le prestataire et l’inactivité doivent concerner la même carte. Un compte avec plusieurs cartes correspondantes reçoit un seul avis.')}</small>
    </>}
    {product==='STORE' && <small>{t('Deleted stores are excluded.', 'Les boutiques supprimées sont exclues.')}</small>}
    {product==='BILL_PAYMENT' && <small>{t('TV, water, electricity or internet bills. Choose the bill product and payment status in Transaction details below.',
      'Factures de télévision, d’eau, d’électricité ou d’internet. Choisissez le produit et le statut dans Détails des opérations ci-dessous.')}</small>}
  </div>;
}

const transactionCatalogs = {
  billProductIds: 'billProducts', paymentMethodIds: 'paymentMethods', paymentProviderIds: 'paymentProviders'
};
const emptyCatalogs = async () => ({});
async function catalogs() {
  const entries = await Promise.all(Object.entries({ countries:'countries', ...transactionCatalogs })
    .map(async ([name,resource]) => [name, await api[resource].options()]));
  return Object.fromEntries(entries);
}

// Resolve only the saved IDs. A missing catalog entry must still be visible by ID.
export function useReviewCatalogs(filter) {
  const load = useCallback(async signal => {
    const sources = Object.entries(transactionCatalogs)
      .filter(([name]) => filter.criteria?.[name]?.length)
      .map(async ([name,resource]) => ({ [name]: await api[resource].options() }));
    if (filter.products?.some(rule => rule.cardProductIds?.length || rule.cardProviderIds?.length)) {
      sources.push(api.serviceNotices.audienceOptions(signal));
    }
    const results = await Promise.allSettled(sources);
    return Object.assign({}, ...results.map(result => result.value));
  }, [filter]);
  return useAdminResource(filter, load).data;
}

function TransactionCatalogs({ t, criteria, set, busy, query }) {
  const {data, loading, error, reload} = query;
  if (loading) return <small>{t('Loading products…','Chargement des produits…')}</small>;
  if (error) return <div role="alert">{error} <button type="button" className="btn-neutral" onClick={reload}>{t('Retry','Réessayer')}</button></div>;
  return <div className={s.grid}>
    {Object.keys(transactionCatalogs).map(name=>
      <Choices key={name} {...{t,name}} records={data[name]} values={criteria[name]} countries={data.countries}
        kind={name==='billProductIds'?'bill-product':'payment-method'} disabled={busy} onChange={values=>set(name,values)}/>)}
  </div>;
}

const transactionFields = ['transactionServices','transactionActions','transactionStatuses'];
const counts = ['minCompletedTransactions','maxCompletedTransactions','minCompletedTransactionTotalUsd',
  'maxCompletedTransactionTotalUsd','minTransactionsThisMonth','maxTransactionsThisMonth','lastTransactionOlderThanDays'];

export default function Targeting({ t, form, update, busy }) {
  const {data:options,loading,error,reload} = useAdminResource('notice-targeting',api.serviceNotices.audienceOptions);
  const rules = form.products;
  const criteria = form.criteria;
  const [showCatalogs, setShowCatalogs] = useState(() => Object.keys(transactionCatalogs).some(key=>criteria[key]?.length));
  const query = useAdminResource(['notice-catalogs',showCatalogs],showCatalogs ? catalogs : emptyCatalogs);
  const set = (name,value) => update({criteria:{...criteria,[name]:value}});
  const summary = targetingSummary(form,t,{...options,...query.data});
  const selected = !!summary.length && <div className={s.push}><strong>{t('Selected filters','Critères sélectionnés')}</strong>
    <ul className={s.filters}>{summary.map(item => <li key={item}>{item}</li>)}</ul>
  </div>;
  const has = product => rules.some(r=>r.product===product);
  if (loading) return <>{selected}<small>{t('Loading audience choices…','Chargement des critères…')}</small></>;
  if (error || !options?.products) return <>{selected}<div className={s.alert} role="alert">
    {error || t('Product and transaction filters are unavailable.', 'Les filtres de produits et d’opérations sont indisponibles.')}
    {' '}<button type="button" className="btn-neutral" onClick={reload}>{t('Retry','Réessayer')}</button>
  </div></>;
  return <div className={s.stack}>
    <div className={s.grid}>
      <Choices t={t} name="kycStatuses" records={options.kycStatuses} values={criteria.kycStatuses}
        disabled={busy} onChange={values=>set('kycStatuses',values)}/>
      <label>{t(...targetingLabels.deviceLanguages)}
        <input placeholder="fr, en" value={String(criteria.deviceLanguages || '')} onChange={e=>set('deviceLanguages',e.target.value)}/>
        <small>{t('Matches recorded device preferences. Delivery uses the saved language.',
          'Filtre les préférences des appareils. L’envoi utilise la langue enregistrée.')}</small>
      </label>
    </div>
    <label>{t('Add a product or service','Ajouter un produit ou service')}
      <select value="" onChange={e => { if(e.target.value) update({products:[...rules,productRule(e.target.value)]}); }}>
        <option value="">{t('Choose a product to filter by…','Choisir un produit à filtrer…')}</option>
        {Object.keys(products).filter(name=>options.products[name] && !has(name)).map(name=>
          <option key={name} value={name}>{t(...products[name])}</option>)}
      </select>
    </label>
    <small>{t('Accounts must match every product filter. Within one field, any selected value matches.',
      'Les comptes doivent satisfaire chaque filtre de produit. Dans un même champ, une seule valeur sélectionnée suffit.')}</small>
    {rules.map((rule,i) => <ProductRule key={rule.product} {...{t,rule,options,busy}}
      remove={()=>update({products:rules.filter((_,idx)=>idx!==i)})}
      change={patch=>update({products:rules.map((item,idx)=>idx===i?{...item,...patch}:item)})}/>)}
    <details className={s.rule} onToggle={e=>{ if(e.currentTarget.open) setShowCatalogs(true); }}>
      <summary>{t('Transaction details','Détails des opérations')}</summary>
      <small>{t('Service, operation, status, bill product, payment method and provider must match one transaction. If you leave status empty, only completed transactions match these filters.',
        'Le service, l’opération, le statut, le produit, le moyen de paiement et le prestataire doivent concerner une même transaction. Sans statut, ces filtres ciblent les opérations réussies.')}</small>
      <div className={s.grid}>{transactionFields.map(name=>
        <Choices key={name} {...{t,name}} records={name==='transactionActions' && has('BILL_PAYMENT')?options.billActions:options[name]}
          values={criteria[name]} disabled={busy} kind="action" onChange={values=>set(name,values)}/>)}</div>
      {showCatalogs && <TransactionCatalogs {...{t,criteria,set,busy,query}}/>}
    </details>
    <details className={s.rule}>
      <summary>{t('Transaction counts, amounts and inactivity','Nombre, montant et ancienneté des opérations')}</summary>
      <small>{t('Lifetime totals in USD use completed transactions matching the selected services, operations, products and payment routes. Counts cover the whole account. Monthly counts use UTC and include all statuses. Inactivity includes accounts with no transactions.',
        'Les montants cumulés en USD portent sur les opérations réussies pour les services, opérations, produits et moyens sélectionnés. Les nombres couvrent tout le compte. Le décompte mensuel en UTC inclut tous les statuts. L’inactivité inclut les comptes sans opération.')}</small>
      <div className={s.grid}>{counts.map(name=>
        <label key={name}>{t(...targetingLabels[name])}
          <input type="number" step={name.endsWith('Usd')?'any':'1'} min={name==='lastTransactionOlderThanDays'?1:0}
            max={name==='lastTransactionOlderThanDays'?36500:undefined}
            value={criteria[name]??''} onChange={e=>set(name,e.target.value)}/>
        </label>)}</div>
    </details>
    {selected}
  </div>;
}
