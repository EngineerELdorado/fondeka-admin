'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatFeeAmount } from '@/lib/anchor-fee-collection';
import { allocationCsv, coverageHeader, coveragePolicy, prepareStatement, statementBody, validateCoverage, validCoverageMonth } from '@/lib/anchor-maintenance-coverage';
import { PresentationLink as Link } from '@/components/RegulatorPresentation';
import { Field, Notice, useFeeText } from './Common';
import styles from './anchor-fees.module.css';

const groups = {
  ACTIVE: ['Active', 'Active'], USER_FROZEN: ['Frozen by customer', 'Bloquée par le client'],
  FEE_ARREARS: ['Unpaid fees', 'Frais impayés'], OVERDUE_LOAN: ['Overdue loan', 'Crédit en retard'],
  MIGRATION: ['Migration', 'Migration'], CLOSED: ['Closed', 'Clôturée'], UNISSUED: ['Unissued', 'Non émise'],
  REVIEW: ['Other restriction', 'Autre restriction'], UNMATCHED: ['Unmatched', 'Sans correspondance']
};
const outcomes = {
  CHECK_CARD: ['Verify before debit', 'À vérifier avant prélèvement'], CHECK_RECOVERY: ['Verify for repayment only', 'À vérifier pour règlement séparé'],
  UNMATCHED: groups.UNMATCHED, ABSORBED: ['Absorbed', 'Pris en charge'], OUTSTANDING: ['Outstanding', 'À régler'],
  COLLECTED: ['Collected', 'Encaissé'], CANCELED_REVIEW: ['Canceled · review cost', 'Annulé · coût à vérifier']
};
const groupLabel = (group, t) => groups[group] ? t(...groups[group]) : group || '—';
const totalGroups = [
  [['confirmedCostMinor', 'Billed by Anchor', 'Facturé par Anchor'], ['unallocatedMinor', 'Unallocated', 'Non ventilé'],
    ['reviewMinor', 'Awaiting review or assessment', 'À vérifier ou à facturer'], ['absorbedMinor', 'Absorbed by Fondeka', 'À la charge de Fondeka']],
  [['assessedMinor', 'Customer fees assessed', 'Frais facturés aux clients'], ['outstandingMinor', 'Outstanding', 'Reste à percevoir']],
  [['collectedMinor', 'Confirmed collections', 'Encaissements confirmés'], ['recoveredCostMinor', 'Cost recovered', 'Coût récupéré'],
    ['realizedRevenueMinor', 'Realized revenue', 'Revenu réalisé']]
];
const errors = {
  statement: ['Check the reference and the total in USD cents.', 'Vérifiez la référence et le total en centimes USD.'],
  header: ['Use the exact CSV header and at most 10,000 rows.', 'Utilisez l’en-tête CSV indiqué et 10 000 lignes maximum.'],
  row: ['Invalid card ID, amount or absorbed flag.', 'Identifiant, montant ou indicateur de prise en charge invalide.'],
  issued: ['Check the original issue time in UTC.', 'Vérifiez la date d’émission initiale en UTC.'],
  duplicate: ['This issuer or local card already has a row for this month.', 'Cette carte figure déjà dans la ventilation de ce mois.'],
  changed: ['Check the reference and select the saved statement to edit an existing debit. Assessed statements are locked.', 'Vérifiez la référence et sélectionnez le relevé existant pour le modifier. Les relevés déjà facturés sont verrouillés.'],
  balance: ['Card costs must equal the statement total.', 'Le coût des cartes doit correspondre au total du relevé.'],
  confirm: ['Confirm the posted debit first.', 'Confirmez le débit effectif.']
};

function PolicyEditor({ product, t, money, save }) {
  const [policy, setPolicy] = useState(product.policy);
  const edit = changes => setPolicy(old => ({ ...old, ...changes }));
  const switches = { active: 'ACTIVE', userFrozen: 'USER_FROZEN', feeArrears: 'FEE_ARREARS', overdueLoan: 'OVERDUE_LOAN' };
  const priced = product.costMinor != null && product.feeMinor != null;
  return <form className={styles.pricePreview} onSubmit={event => {
    event.preventDefault();
    if (window.confirm(t('Apply these rules to all future assessments, including new previews for past months? This invalidates existing previews.', 'Appliquer ces règles aux prochaines facturations, y compris les nouveaux aperçus des mois passés ? Les aperçus existants seront invalidés.'))) save(product.id, coveragePolicy(policy));
  }}>
    <strong>{product.name} #{product.id}</strong>
    <div className={styles.actions}>
      <span>Anchor {money(product.costMinor)} + Fondeka {money(product.feeMinor)}</span>
      {priced ? <strong>= {money(BigInt(product.costMinor) + BigInt(product.feeMinor))}</strong> :
        <span className={styles.badge} data-tone="warning">{t('Price incomplete', 'Tarif incomplet')}</span>}
      <Link className={styles.link} href="/dashboard/cards/product-providers">{t('Manage prices', 'Gérer les tarifs')} ↗</Link>
    </div>
    <div className={styles.formGrid}>
      <Field label={t('Minimum age at the UTC cutoff', 'Ancienneté minimale à la date limite UTC')}>
        <select value={policy.ageMode} onChange={e => edit({ ageMode: e.target.value, minimumDays: e.target.value === 'DAYS' ? 30 : 0 })}>
          <option value="ONE_MONTH">{t('One full calendar month from issue', 'Un mois révolu depuis l’émission')}</option>
          <option value="SKIP_ISSUE_MONTH">{t('Skip the issue month', 'Exclure le mois d’émission')}</option>
          <option value="DAYS">{t('Number of days', 'Nombre de jours')}</option>
          <option value="NONE">{t('No minimum age', 'Aucune ancienneté minimale')}</option>
        </select>
      </Field>
      {policy.ageMode === 'DAYS' && <Field label={t('Days', 'Jours')}><input required type="number" min="1" max="3650" value={policy.minimumDays || ''} onChange={e => edit({ minimumDays: Number(e.target.value) })} /></Field>}
    </div>
    <div className={styles.actions}>{Object.entries(switches).map(([field, group]) => <label key={field}>
      <input type="checkbox" checked={policy[field]} onChange={e => edit({ [field]: e.target.checked })} /> {t(...groups[group])}
    </label>)}</div>
    <div><button type="submit" className="btn-neutral btn-sm" disabled={JSON.stringify(policy) === JSON.stringify(product.policy)}>{t('Save coverage', 'Enregistrer les règles')}</button></div>
  </form>;
}

export function StatementEditor({ month, report, save, t, money }) {
  const [form, set] = useState({ reference: '', total: '', billingType: 'ITEMIZED', csv: '', confirmed: false, previous: null });
  const [problem, fail] = useState(''), [review, setReview] = useState(null);
  const edit = changes => {
    setReview(null);
    fail('');
    set(old => ({ ...old, confirmed: false, ...changes }));
  };
  const { statements } = report;
  function submit(event) {
    event.preventDefault();
    fail('');
    try {
      if (review) {
        if (form.confirmed) {
          const body = statementBody(form, month, report);
          edit({});
          save(body);
        }
        return;
      }
      const { lines, totalMinor } = prepareStatement(form, month, report);
      setReview({
        totalMinor,
        rows: lines.length,
        absorbed: lines.reduce((sum, line) => sum + (line.absorbed ? line.costMinor : 0), 0),
        missing: lines.filter(line => !line.absorbed && (!line.cardId || !line.originalIssueAt)).length
      });
    } catch (error) {
      fail(t(...(errors[error.code] || errors.statement)) + (error.row ? ' #' + error.row : ''));
    }
  }
  return <form className={styles.editor} onSubmit={submit}>
    <p className={styles.hint}>{t('Use a posted USD maintenance debit to Fondeka. Exclude issuance fees and any amount Anchor already took from the customer.', 'Utilisez un débit de maintenance en USD effectivement imputé à Fondeka. Excluez les frais d’émission et toute somme déjà prélevée sur le client.')}</p>
    <div className={styles.formGrid}>
      <Field label={t('Statement', 'Relevé')}>
        <select value={form.previous?.reference || ''} onChange={e => {
          const previous = statements.find(s => s.reference === e.target.value);
          edit({ previous, reference: previous?.reference || '', total: previous ? String(previous.totalMinor) : '', billingType: previous?.billingType || 'ITEMIZED', csv: previous ? allocationCsv(report, previous.reference) : '' });
        }}>
          <option value="">{t('New debit', 'Nouveau débit')}</option>
          {statements.map(s => <option key={s.reference} value={s.reference} disabled={s.locked}>{s.reference} · {money(s.totalMinor)} · {s.lines} {t('rows', 'lignes')} {s.locked ? t('(locked)', '(verrouillé)') : ''}</option>)}
        </select>
      </Field>
      <Field label={t('Issuer debit reference', 'Référence du débit Anchor')}><input required maxLength={128} readOnly={!!form.previous} value={form.reference} onChange={e => edit({ reference: e.target.value })} /></Field>
      <Field label={t('Total in USD cents', 'Total en centimes USD')} hint={/^\d+$/.test(form.total) ? money(form.total) : null}><input required inputMode="numeric" readOnly={!!form.previous} value={form.total} onChange={e => edit({ total: e.target.value })} /></Field>
      <Field label={t('Billing type', 'Type de facturation')}>
        <select value={form.billingType} onChange={e => edit({ billingType: e.target.value })}>
          <option value="ITEMIZED">{t('Per card', 'Par carte')}</option>
          <option value="CONSOLIDATED">{t('Consolidated', 'Débit global')}</option>
        </select>
      </Field>
    </div>
    <p className={styles.hint}>{t('Paste the complete allocation, including the header. Leave an unknown local ID or issue date empty for review. Use true to absorb a cost. A consolidated total alone stays unallocated.', 'Collez la ventilation complète avec l’en-tête. Laissez vide tout identifiant local ou date d’émission inconnu pour examen. Utilisez true pour prendre un coût en charge. Un total global seul reste non ventilé.')}</p>
    <Field label={t('Allocation CSV · UTC · USD cents', 'Ventilation CSV · UTC · centimes USD')} hint={coverageHeader}>
      <textarea rows={5} spellCheck={false} wrap="off" required={form.billingType === 'ITEMIZED'} placeholder={coverageHeader + '\nissuer-id,123,100,2026-03-05T14:00:00Z,false'} value={form.csv} onChange={e => edit({ csv: e.target.value })} />
    </Field>
    <small className={styles.hint}>{t('Up to 10,000 rows. Never paste card numbers, CVVs, names or contact details.', '10 000 lignes maximum. Ne collez jamais de numéros de carte, de CVV, de noms ou de coordonnées.')}</small>
    <Notice error>{problem}</Notice>
    {review ? <div className={styles.inquiry}>
      <strong className={styles.code}>{month} UTC · {form.reference} · {money(review.totalMinor)}</strong>
      <dl className={styles.priceTotals}>
        <div><dt>{t('Card rows', 'Lignes de carte')}</dt><dd>{review.rows}</dd></div>
        <div><dt>{t('Missing ID or issue date', 'Identifiant ou date manquants')}</dt><dd>{review.missing}</dd></div>
        <div><dt>{t('Absorbed by Fondeka', 'À la charge de Fondeka')}</dt><dd>{money(review.absorbed)}</dd></div>
      </dl>
      {!review.rows && <strong>{t('This entire debit will remain unallocated.', 'Ce débit restera entièrement non ventilé.')}</strong>}
      {form.previous && <strong>{t('This replaces every saved row for this debit.', 'Toutes les lignes enregistrées de ce débit seront remplacées.')}</strong>}
      <p className={styles.hint}>{t('Saving invalidates existing previews. Automatic mode can assess eligible fees at month-end.', 'Les aperçus existants seront invalidés. En mode automatique, les frais admissibles pourront être facturés en fin de mois.')}</p>
      <label className={styles.switchRow}><input type="checkbox" required checked={form.confirmed} onChange={e => set({ ...form, confirmed: e.target.checked })} />
        {t('I verified the posted debit, billing month and supplied card details against issuer records.', 'J’ai vérifié le débit, le mois et les données de carte fournies sur les justificatifs du fournisseur.')}</label>
      <button className="btn-primary" disabled={!form.confirmed} type="submit">{form.previous ? t('Replace full allocation', 'Remplacer toute la ventilation') : t('Record statement', 'Enregistrer le relevé')}</button>
    </div> : <div><button className="btn-neutral" type="submit">{t('Review statement', 'Vérifier le relevé')}</button></div>}
  </form>;
}

function Grid({ headers, rows }) {
  return <div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr>{headers.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{rows.map((row,i) => <tr key={i}>{row.map((v,j) => <td key={j}>{v}</td>)}</tr>)}</tbody>
  </table></div>;
}

function Reconciliation({ data, t, text, money }) {
  const [filter, setFilter] = useState(''), [reference, setReference] = useState(''), [page, setPage] = useState(0);
  const label = value => outcomes[value] ? t(...outcomes[value]) : text('batchReason_' + value);
  const lines = data.lines.filter(l => (!filter || l.outcome === filter) && (!reference || l.statement === reference));
  const rows = lines.slice(page * 50, (page + 1) * 50);
  return <details className={styles.advanced}>
    <summary className={styles.riskSummary}>{t('Statements and card costs', 'Relevés et coûts par carte')} · {data.statements.length}</summary>
    <div className={styles.editor}>
      <Grid headers={[t('Reference', 'Référence'), t('Type', 'Type'), t('Rows', 'Lignes'), t('Total', 'Total'), t('Status', 'État')]}
        rows={data.statements.map(s => [s.reference, s.billingType === 'ITEMIZED' ? t('Per card','Par carte') : t('Consolidated','Global'), s.lines, money(s.totalMinor),
          s.locked ? t('Assessed · locked','Facturé · verrouillé') : s.lines ? t('Allocated','Ventilé') : t('Unallocated','Non ventilé')])} />
      <div className={styles.actions}>
        <select aria-label={t('Statement reference', 'Référence du relevé')} value={reference} onChange={e => { setReference(e.target.value); setPage(0); }}>
          <option value="">{t('All statements','Tous les relevés')}</option>
          {data.statements.map(s => <option key={s.reference} value={s.reference}>{s.reference}</option>)}
        </select>
        <select aria-label={t('Outcome','Résultat')} value={filter} onChange={e => { setFilter(e.target.value); setPage(0); }}>
          <option value="">{t('All costs','Tous les coûts')}</option>
          {[...new Set(data.lines.map(l => l.outcome))].map(code => <option key={code} value={code}>{label(code)}</option>)}
        </select>
        <span>{lines.length ? `${page * 50 + 1}–${page * 50 + rows.length} / ` : ''}{lines.length} {t('rows', 'lignes')}</span>
        <button type="button" className="btn-neutral btn-sm" disabled={!page} onClick={() => setPage(page-1)}>{t('Previous','Précédent')}</button>
        <button type="button" className="btn-neutral btn-sm" disabled={(page+1)*50 >= lines.length} onClick={() => setPage(page+1)}>{t('Next','Suivant')}</button>
      </div>
      <Grid headers={[t('Card / Anchor ID','Carte / ID Anchor'), t('Reference','Référence'), t('Issued · UTC','Émission · UTC'), t('Group','Groupe'),
        t('Outcome','Résultat'), 'Anchor', t('Assessed','Facturé'), t('Collected','Encaissé'), t('Revenue','Revenu')]}
        rows={rows.map(l => [(l.cardId ? '#'+l.cardId+' · ' : '') + l.nativeCardId, l.statement, l.originalIssueAt || '—', groupLabel(l.group, t),
          label(l.outcome), money(l.costMinor), money(l.assessedMinor), money(l.collectedMinor), money(l.revenueMinor)])} />
    </div>
  </details>;
}

export default function MaintenanceCoverage({ month, settings, visible = true, readOnly, onSaved, onWriting }) {
  const { text, locale } = useFeeText();
  const t = (en, fr) => locale?.startsWith('fr') ? fr : en;
  const money = n => formatFeeAmount(n, locale, true);
  const [data, show] = useState(null), [busy, setBusy] = useState(true), [problem, fail] = useState(null);
  const [revision, refresh] = useState(0), [result, mark] = useState(null);
  const active = useRef(false), lock = useRef(false);
  const valid = validCoverageMonth(month);
  useEffect(() => {
    if (!valid || !visible) return;
    let cancelled = false;
    active.current = true;
    setBusy(true); fail(null);
    api.anchorMaintenanceCoverage.report(month).then(value => {
      if (!cancelled) show(validateCoverage(value,month));
    }).catch(() => { if (!cancelled) { show(null); fail('read'); } })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; active.current = false; };
  }, [month,valid,revision,visible]);
  if (!valid) return null;
  async function write(action) {
    if (busy || readOnly || lock.current || !settings || problem || !visible) return;
    lock.current = true; setBusy(true); onWriting(true); fail(null); mark(null);
    try {
      await action();
      if (active.current) mark('saved');
    } catch (error) {
      if (active.current) mark(error.status === 409 ? 'conflict' : 'write');
    } finally {
      // Both writes invalidate the settings version, including when a successful response was lost.
      if (active.current) { onSaved(); refresh(n => n + 1); }
      lock.current = false;
      onWriting(false);
    }
  }
  async function savePolicy(id, policy) {
    const saved = coveragePolicy(await api.anchorMaintenanceCoverage.save(id, policy));
    if (saved.version <= policy.version || Object.keys(policy).some(key => key !== 'version' && policy[key] !== saved[key])) throw new Error();
  }
  async function recordStatement(body) {
    const report = validateCoverage(await api.anchorMaintenanceCoverage.record(month, body), month);
    const saved = report.statements.find(s => s.reference === body.reference);
    if (!saved || saved.version !== body.version + 1 || saved.billingType !== body.billingType
        || saved.totalMinor !== body.totalMinor || saved.lines !== body.lines.length) throw new Error();
  }
  return <div className={`${styles.section} ${styles.coverage}`} aria-busy={busy}>
    <div className={styles.sectionHead}><div>
      <h3>{t('Monthly reconciliation','Rapprochement mensuel')} · {month} UTC</h3>
      <p>{t('These totals cover all statements for the month. Frozen cards stay frozen and any fee is payable separately.', 'Ces totaux couvrent tous les relevés du mois. Les cartes bloquées le restent et les frais sont à régler séparément.')}</p>
    </div>
      <button type="button" className="btn-neutral btn-sm" disabled={busy} onClick={() => refresh(n => n+1)}>{t('Refresh totals','Actualiser les totaux')}</button>
    </div>
    <Notice error>{problem === 'read' ? t('Coverage unavailable. Try refreshing.', 'Données indisponibles. Actualisez les totaux.') : null}</Notice>
    <Notice error>{result === 'conflict' ? t('Save rejected. Check the latest statement, product rules and card mappings before trying again.', 'Enregistrement refusé. Vérifiez le relevé, les règles produit et les correspondances de cartes avant de réessayer.') :
      result === 'write' ? t('Save unconfirmed. Check the saved records before trying again.', 'Enregistrement non confirmé. Vérifiez les données enregistrées avant de réessayer.') : null}</Notice>
    <Notice>{result === 'saved' ? t('Saved. Prepare a new preview before approval.', 'Enregistré. Créez un nouvel aperçu avant approbation.') : null}</Notice>
    {busy && <span role="status">{text('loading')}</span>}
    {data && <>
      <div className={styles.coverageTotals}>{totalGroups.map(fields =>
        <dl key={fields[0][0]}>{fields.map(([field, en, fr]) =>
          <div key={field}>
            <dt>{t(en, fr)}</dt><dd>{money(data.totals[field])}</dd>
            {field === 'assessedMinor' && data.totals.assessedMinor > 0 && <dd className={styles.coverageProgress}>
              <span>{t('Collected', 'Encaissé')} · {new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(data.totals.collectedMinor / data.totals.assessedMinor)}</span>
              <progress max={data.totals.assessedMinor} value={data.totals.collectedMinor} aria-label={t('Customer fees collected', 'Frais clients encaissés')} />
            </dd>}
          </div>)}</dl>)}</div>
      {!data.statements.length && <p className={styles.hint}>{t('No statement recorded. Record the verified Anchor debit and allocate its costs before assessing maintenance.', 'Aucun relevé enregistré. Enregistrez le débit Anchor vérifié et ventilez les coûts avant de facturer la maintenance.')}</p>}
      {!!data.totals.unallocatedMinor && <p className={styles.hint}>{t('Unallocated costs cannot be charged. Select the saved debit and provide the complete allocation.', 'Les coûts non ventilés ne peuvent pas être facturés. Sélectionnez le débit enregistré et fournissez la ventilation complète.')}</p>}
      <details className={styles.advanced}>
        <summary className={styles.riskSummary}>{t('Current cards and missing evidence', 'Cartes actuelles et justificatifs manquants')}</summary>
        <p className={styles.hint}>{t('Card status is current, even for past months. A matched cost still needs identity and status checks before collection.', 'Le statut des cartes est actuel, même pour les mois passés. Le prélèvement exige encore la vérification de l’identité et du statut de chaque carte.')}</p>
        <Grid headers={[t('Product','Produit'),t('Group','Groupe'),t('Cards','Cartes'),t('Mapped costs','Coûts associés'),t('No cost matched','Sans coût associé'),t('Issue date unverified','Émission non vérifiée')]}
          rows={data.inventory.map(i => [(data.products.find(p => p.id === i.productId)?.name || '') + ' #' + i.productId, groupLabel(i.group, t), i.cards, i.withEvidence, i.cards - i.withEvidence, i.unverifiedIssueDate])} />
      </details>
      {!!data.statements.length && <Reconciliation key={revision} data={data} t={t} text={text} money={money} />}
      {settings?.enabled && settings.maintenanceMode === 'AUTOMATIC' && month === new Date().toISOString().slice(0,7) &&
        <p className={styles.hint}>{t('Automatic collection is on. A verified allocation may trigger assessment on the last UTC day of this month.', 'Le prélèvement automatique est actif. Une ventilation vérifiée peut déclencher une facturation le dernier jour du mois en UTC.')}</p>}
      {readOnly ? <small className={styles.hint}>{t('Return to preview preparation to change coverage or record another statement.', 'Revenez à la préparation de l’aperçu pour modifier les règles ou enregistrer un relevé.')}</small> :
      <fieldset className={styles.fieldset} disabled={!settings || busy || !!problem}>
        <details className={styles.advanced}>
          <summary className={styles.riskSummary}>{t('Product rules for all months','Règles par produit pour tous les mois')}</summary>
          <p className={styles.hint}>{t('Age runs from verified issuance to month-end or now, whichever comes first. Closed or unissued cards are excluded. Migration and other restrictions require review.', 'L’ancienneté court de l’émission vérifiée à la fin du mois ou à maintenant si le mois est en cours. Les cartes clôturées ou non émises sont exclues. Les migrations et autres restrictions nécessitent un examen.')}</p>
          <div className={styles.editor}>{data.products.map(p => <PolicyEditor key={p.id + '/' + p.policy.version} product={p} t={t} money={money}
            save={(id,policy) => write(() => savePolicy(id,policy))} />)}</div>
        </details>
        <details className={styles.advanced}>
          <summary className={styles.riskSummary}>{t('Record an Anchor statement','Enregistrer un relevé Anchor')}</summary>
          <StatementEditor key={data.statements.map(s => s.reference + ':' + s.version + ':' + s.locked).join('|')} month={month} report={data} t={t} money={money}
            save={body => write(() => recordStatement(body))} />
        </details>
      </fieldset>}
    </>}
  </div>;
}
