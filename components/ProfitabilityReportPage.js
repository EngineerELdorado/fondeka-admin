'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';
import { api } from '@/lib/api';
import MonthPicker from '@/components/MonthPicker';
import { checkedReport, checkedAnalysis, clearReportRecovery, formatMoney, previousReportMonth, readReportIntent, reportDownload, reportPollDelay, reportRequest, reportStorageKey, terminalReport } from '@/lib/profitability-reports';
import Link from 'next/link';
import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import styles from './ProfitabilityReport.module.css';

const initialForm = (locale) => ({ mode: 'month', month: previousReportMonth(), date: '', year: String(new Date().getUTCFullYear() - 1), from: '', to: '', language: locale === 'fr' ? 'fr' : 'en', timeZone: 'UTC', format: 'PDF', comparisonMode: 'PREVIOUS_PERIOD', includeDetails: false, expenseFxRates: [] });

export default function ProfitabilityReportPage() {
  const { adminProfile } = useAuth();
  const { locale } = useLocale();
  const canExport = ['ADMIN', 'SUPER_ADMIN'].includes(adminProfile?.role);
  const actor = canExport && adminProfile?.id != null ? String(adminProfile.id) : null;
  const identity = useRef(actor); identity.current = actor;
  const controller = useRef(null), intentRef = useRef(null), priorActor = useRef(null), readCount = useRef(0);
  const open = true;
  const [storedIntent, setIntent] = useState(null);
  const [storedJob, setJob] = useState(null);
  const [storedAnalysis, setAnalysis] = useState(null);
  const intent = storedIntent?.actor === actor ? storedIntent : null;
  const job = intent ? storedJob : null;
  const analysis = intent && job?.id === storedAnalysis?.documentId ? storedAnalysis : null;
  const [error, setError] = useState('');
  const [operation, setOperation] = useState(null);
  const busy = operation !== null;
  const [reads, setReads] = useState(0);
  const [autoPaused, setAutoPaused] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [readyActor, setReadyActor] = useState(null);
  const storageReady = Boolean(actor && readyActor === actor);
  const [visible, setVisible] = useState(true);
  const [now, setNow] = useState(Date.now);
  const [form, setForm] = useState(() => initialForm(locale));
  const fr = locale === 'fr';
  const text = (en, french) => fr ? french : en;
  const states = fr ? { QUEUED: 'En attente', PROCESSING: 'Génération en cours', COMPLETED: 'Rapport prêt', FAILED: 'Échec de génération', EXPIRED: 'Rapport expiré' }
    : { QUEUED: 'Queued', PROCESSING: 'Generating report', COMPLETED: 'Report ready', FAILED: 'Generation failed', EXPIRED: 'Report expired' };
  useEffect(() => {
    controller.current?.abort(); controller.current = null; intentRef.current = null; readCount.current = 0;
    setIntent(null); setJob(null); setAnalysis(null); setError(''); setOperation(null); setReads(0); setAutoPaused(false); setRejected(false); setReadyActor(null);
    if (priorActor.current && priorActor.current !== actor) {
      try { clearReportRecovery(sessionStorage); } catch {}
    }
    priorActor.current = actor;
    if (!actor) return;
    setForm(initialForm(locale));
    try {
      clearReportRecovery(sessionStorage, actor);
      const key = reportStorageKey(actor), restored = readReportIntent(sessionStorage.getItem(key), actor);
      if (restored) sessionStorage.setItem(key, JSON.stringify(restored));
      else sessionStorage.removeItem(key);
      intentRef.current = restored; setIntent(restored); setReadyActor(actor);
    } catch { setError(text('Browser session storage is unavailable. Enable it to recover interrupted exports.', 'Le stockage de session est indisponible. Activez-le pour reprendre un export interrompu.')); }
    return () => controller.current?.abort();
    // PDF language is independent of the UI language once an export is reviewed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actor]);
  useEffect(() => {
    const changed = () => { setVisible(!document.hidden); setNow(Date.now()); };
    changed(); document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, []);
  useEffect(() => {
    if (!job) return;
    const deadline = Math.min(...[job.downloadUrlExpiresAt, job.expiresAt].map(Date.parse).filter(value => Number.isFinite(value) && value > Date.now()));
    if (!Number.isFinite(deadline) || deadline <= Date.now()) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(2147483647, deadline - Date.now() + 1));
    return () => clearTimeout(timer);
  }, [job, now]);
  const persist = (next, owner) => {
    const clean = readReportIntent(JSON.stringify(next), owner);
    if (!clean) throw new Error('This report request could not be saved for recovery.');
    sessionStorage.setItem(reportStorageKey(owner), JSON.stringify(clean)); intentRef.current = clean; setIntent(clean);
  };
  const applyForm = (field) => (e) => setForm((value) => ({ ...value, [field]: e.target.value }));
  async function submit(event) {
    event?.preventDefault(); if (!actor || identity.current !== actor || controller.current || !storageReady) return;
    let next = intentRef.current;
    if (next?.jobId) return;
    try { if (!next) next = { actor, key: crypto.randomUUID(), request: reportRequest(form), jobId: null }; }
    catch (failure) { setError(failure.message); return; }
    const owner = actor, abort = new AbortController(); controller.current = abort;
    setError(''); setRejected(false); setOperation('submit');
    try {
      persist(next, owner); // Persist exact criteria/key before the first POST.
      const result = checkedReport(await api.profitabilityReports.create(next.request, next.key, { signal: abort.signal }), null, next.request);
      if (identity.current !== owner || abort.signal.aborted) return;
      persist({ ...next, jobId: result.id }, owner); setJob(result); setReads(0); readCount.current = 0; setAutoPaused(false);
      if (result.status === 'COMPLETED') {
        const data = checkedAnalysis(await api.profitabilityReports.analysis(result.id, { signal: abort.signal }), result);
        if (identity.current === owner && !abort.signal.aborted) setAnalysis(data);
      }
    } catch (failure) {
      if (identity.current !== owner || abort.signal.aborted) return;
      setError(failure.message || text('The submission was not confirmed. Retry this same request.', 'La demande n’est pas confirmée. Réessayez cette même demande.'));
      setRejected([400, 403, 404, 422].includes(failure.status) || failure.status === 409 && failure.data?.errorCode === 'IDEMPOTENCY_CONFLICT');
    } finally { if (controller.current === abort) { controller.current = null; if (identity.current === owner && !abort.signal.aborted) setOperation(null); } }
  }
  async function check(manual = false) {
    const next = intentRef.current;
    if (!next?.jobId || !actor || identity.current !== actor || next.actor !== actor || !storageReady || controller.current) return;
    if (!manual && (document.hidden || autoPaused || readCount.current >= 12)) return;
    const owner = actor, abort = new AbortController(); controller.current = abort;
    setOperation('check'); setError('');
    const count = ++readCount.current; setReads(count); if (count >= 12) setAutoPaused(true);
    try {
      const result = checkedReport(await api.profitabilityReports.get(next.jobId, { signal: abort.signal }), next.jobId, next.request);
      if (identity.current !== owner || abort.signal.aborted) return;
      setJob(result);
      if (result.status === 'COMPLETED') {
        const data = checkedAnalysis(await api.profitabilityReports.analysis(result.id, { signal: abort.signal }), result);
        if (identity.current === owner && !abort.signal.aborted) setAnalysis(data);
      }
    } catch (failure) {
      if (identity.current === owner && !abort.signal.aborted) { setAutoPaused(true); setError(failure.message || text('Progress could not be checked.', 'Impossible de vérifier l’avancement.')); }
    } finally { if (controller.current === abort) { controller.current = null; if (identity.current === owner && !abort.signal.aborted) setOperation(null); } }
  }
  const expired = job && Date.parse(job.expiresAt) <= now;
  const reportReady = job?.status === 'COMPLETED' && !expired;
  useEffect(() => {
    if (!open || !visible || !storageReady || !intent?.jobId || busy || error || autoPaused || expired || (terminalReport(job) && (job.status !== 'COMPLETED' || job.downloadUrl && analysis)) || reads >= 12) return;
    const timer = setTimeout(() => check(), reportPollDelay(reads)); return () => clearTimeout(timer);
    // Dependencies cancel obsolete timers; the operation ref also prevents overlapping reads/submits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, visible, storageReady, actor, intent, job, busy, error, autoPaused, expired, reads, analysis]);
  const reset = (reuse = false, fillRates = false) => {
    const prior = intentRef.current?.request;
    const gaps = [...(analysis?.current?.missingFxRates || []), ...(analysis?.previous?.missingFxRates || [])];
    if (controller.current) return;
    try { sessionStorage.removeItem(reportStorageKey(actor)); }
    catch { setError(text('The previous request could not be cleared. Try again before starting a new report.', 'Impossible d’effacer la demande précédente. Réessayez avant de créer un rapport.')); return; }
    intentRef.current = null; readCount.current = 0; setIntent(null); setJob(null); setAnalysis(null); setError(''); setReads(0); setAutoPaused(false); setRejected(false); setForm(reuse && prior ? { ...initialForm(locale), ...prior, mode: prior.month ? 'month' : 'range', month: prior.month || '', from: prior.from || '', to: prior.to || '', expenseFxRates: [...prior.expenseFxRates, ...gaps.filter((g, index, list) => fillRates && !prior.expenseFxRates.some(r => r.month === g.month && r.currency === g.currency) && list.findIndex(x => x.month === g.month && x.currency === g.currency) === index).map(g => ({ month: g.month, currency: g.currency, usdPerUnit: '', source: '' }))] } : initialForm(locale));
  };
  const download = reportDownload(job, now);
  const updateRate = (index, field, value) => setForm(f => ({ ...f, expenseFxRates: f.expenseFxRates.map((row, i) => i === index ? { ...row, [field]: value } : row) }));
  if (!canExport) return <p role="alert">{text('Admin access is required.', 'Un accès administrateur est nécessaire.')}</p>;
  return <main className={styles.page}>
    <header className={styles.heading}>
      <div><span className={styles.eyebrow}>FONDEKA · {text('COMPANY HEALTH', 'SANTÉ FINANCIÈRE')}</span><h1>{text('Revenue vs company expenses', 'Revenus et dépenses de l’entreprise')}</h1></div>
      {intent && <div className={styles.actions} role="group" aria-label={text('Report actions', 'Actions du rapport')}>
        {download && <a className="btn-primary" href={download} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{text('Download ', 'Télécharger ')}{job.format}</a>}
        {intent.jobId ? <button className="btn-neutral" disabled={busy} onClick={() => check(true)}>{job?.status === 'COMPLETED' ? text('Refresh download', 'Actualiser le lien') : text('Check progress', 'Vérifier l’avancement')}</button> : <button className="btn-neutral" disabled={busy} onClick={submit}>{text('Retry this submission', 'Réessayer cette demande')}</button>}
        {(terminalReport(job) || expired || rejected) && <button className="btn-neutral" disabled={busy} onClick={() => reset(true)}>{text('New report', 'Nouveau rapport')}</button>}
      </div>}
    </header>
    {!intent && <form className={`card ${styles.form}`} onSubmit={submit}>
      <h2 className={styles.formTitle}>{text('Report settings', 'Paramètres du rapport')}</h2>
      <fieldset className={styles.fieldGroup}>
        <legend>{text('Reporting period', 'Période du rapport')}</legend>
        <div className={styles.periodGrid}>
        <label className={`${styles.field} ${form.mode === 'range' ? styles.fullRow : ''}`}>{text('Period', 'Période')}<select value={form.mode} onChange={applyForm('mode')}>
          <option value="month">{text('Choose a month', 'Choisir un mois')}</option><option value="date">{text('Choose a date', 'Choisir une date')}</option><option value="year">{text('Choose a year', 'Choisir une année')}</option>
          <option value="thisMonth">{text('This month', 'Ce mois')}</option><option value="lastMonth">{text('Last month', 'Mois précédent')}</option><option value="thisYear">{text('This year to date', 'Cette année à ce jour')}</option><option value="lastYear">{text('Last year', 'Année précédente')}</option><option value="range">{text('Custom date range', 'Plage de dates personnalisée')}</option>
        </select></label>
        {form.mode === 'month' && <div className={styles.monthField}><MonthPicker label={text('Reporting month', 'Mois du rapport')} locale={locale} value={form.month} onChange={month => setForm(v => ({ ...v, month }))} /></div>}
        {form.mode === 'date' && <label className={styles.field}>{text('Date', 'Date')}<input type="date" min="2000-01-01" required value={form.date} onChange={applyForm('date')} /></label>}
        {form.mode === 'year' && <label className={styles.field}>{text('Year', 'Année')}<input type="number" min="2000" max="9999" required value={form.year} onChange={applyForm('year')} /></label>}
        {form.mode === 'range' && <><label className={styles.field}>{text('From (inclusive)', 'Du (inclus)')}<input type="date" min="2000-01-01" required value={form.from} onChange={applyForm('from')} /></label><label className={styles.field}>{text('To (inclusive)', 'Au (inclus)')}<input type="date" min="2000-01-01" required value={form.to} onChange={applyForm('to')} /></label></>}
        </div>
        <div className={styles.formGrid}>
          <label className={styles.field}>{text('Compare with', 'Comparer avec')}<select value={form.comparisonMode} onChange={applyForm('comparisonMode')}><option value="PREVIOUS_PERIOD">{text('Previous period', 'Période précédente')}</option><option value="PREVIOUS_YEAR">{text('Same dates last year', 'Mêmes dates l’année précédente')}</option></select></label>
          <label className={styles.field}>{text('Reporting timezone', 'Fuseau horaire')}<input required maxLength={80} list="profitability-zones" value={form.timeZone} onChange={applyForm('timeZone')} /><datalist id="profitability-zones"><option value="UTC" /><option value="Africa/Kinshasa" /><option value="Africa/Lubumbashi" /><option value="Europe/Luxembourg" /></datalist></label>
        </div>
      </fieldset>
      <fieldset className={`${styles.fieldGroup} ${styles.exportFields}`}>
        <legend>{text('Export settings', 'Paramètres d’export')}</legend>
        <div className={styles.formGrid}>
          <label className={styles.field}>{text('Report language', 'Langue du rapport')}<select value={form.language} onChange={applyForm('language')}><option value="en">English</option><option value="fr">Français</option></select></label>
          <label className={styles.field}>{text('Export format', 'Format d’export')}<select value={form.format} onChange={applyForm('format')}><option value="PDF">PDF</option><option value="CSV">CSV</option></select></label>
        </div>
      <label className={styles.check}><input type="checkbox" checked={form.includeDetails} onChange={event => setForm(f => ({ ...f, includeDetails: event.target.checked }))} />{text('Include original expense amounts and conversion evidence', 'Inclure les montants d’origine et les justificatifs de conversion')}</label>
      </fieldset>
      <details className={styles.fx}><summary>{text('Historical conversion rates for non-USD expenses', 'Taux historiques des dépenses non libellées en USD')}</summary>
        <p>{text('Enter USD per one unit of the expense currency for each relevant month, including comparison months. No current market rate is substituted. Missing rates are disclosed in the report.', 'Indiquez les USD par unité de la devise pour chaque mois concerné, y compris les mois de comparaison. Aucun taux actuel n’est substitué. Les taux manquants sont signalés dans le rapport.')}</p>
        {form.expenseFxRates.map((row, index) => <div key={index} className={styles.rateRow}>
          <label className={styles.field}>{text('Month', 'Mois')}<input type="month" required value={row.month} onChange={e => updateRate(index, 'month', e.target.value)} /></label>
          <label className={styles.field}>{text('Currency', 'Devise')}<input maxLength={3} required value={row.currency} onChange={e => updateRate(index, 'currency', e.target.value.toUpperCase())} /></label>
          <label className={styles.field}>USD / {text('unit', 'unité')}<input inputMode="decimal" required value={row.usdPerUnit} placeholder="0.0004" onChange={e => updateRate(index, 'usdPerUnit', e.target.value)} /></label>
          <label className={`${styles.field} ${styles.rateSource}`}>{text('Historical source / note', 'Source historique / note')}<input maxLength={160} value={row.source || ''} onChange={e => updateRate(index, 'source', e.target.value)} /></label>
          <button type="button" className="btn-neutral btn-sm" onClick={() => setForm(f => ({ ...f, expenseFxRates: f.expenseFxRates.filter((_, i) => i !== index) }))}>{text('Remove', 'Retirer')}</button>
        </div>)}
        <button type="button" className="btn-neutral" onClick={() => setForm(f => ({ ...f, expenseFxRates: [...f.expenseFxRates, { month: f.month || previousReportMonth(), currency: '', usdPerUnit: '', source: '' }] }))}>{text('Add a historical rate', 'Ajouter un taux historique')}</button>
      </details>
      <div className={styles.formFooter}><button className="btn-primary" disabled={busy || !storageReady}>{text('Generate company health report', 'Générer le rapport de santé financière')}</button></div>
    </form>}
    {intent && !reportReady && <section className={`card ${styles.progress}`} aria-live="polite">
      <div className={styles.progressHeading}><strong>{job ? states[expired ? 'EXPIRED' : job.status] : text('Submission awaiting confirmation', 'Confirmation de la demande en attente')}</strong><p>{job ? `${job.fromDate} → ${job.toDate}` : intent.request.month || `${intent.request.from} → ${intent.request.to}`}</p></div>
      <details className={styles.reportDetails}><summary>{text('Report details', 'Détails du rapport')}</summary><dl className={styles.metadataGrid}>
        {job?.id && <div><dt>{text('Report reference', 'Référence du rapport')}</dt><dd>{job.id}</dd></div>}
        <div><dt>{text('Currency', 'Devise')}</dt><dd>USD</dd></div>
        <div><dt>{text('Language', 'Langue')}</dt><dd>{intent.request.language.toUpperCase()}</dd></div>
        <div><dt>{text('Format', 'Format')}</dt><dd>{intent.request.format}</dd></div>
        <div><dt>{text('Timezone', 'Fuseau horaire')}</dt><dd>{intent.request.timeZone}</dd></div>
      </dl></details>
      {busy && <small>{operation === 'submit' ? text('Submitting…', 'Envoi…') : text('Checking report…', 'Vérification du rapport…')}</small>}
      {!terminalReport(job) && <small>{text('You may leave this page and return to check progress. Reloading does not create another report.', 'Vous pouvez quitter cette page puis revenir suivre l’avancement. Un rechargement ne crée pas un autre rapport.')}</small>}
      {autoPaused && !terminalReport(job) && <small>{text('Automatic checks paused after an error or 12 reads. Check progress manually to continue.', 'Vérifications automatiques en pause après une erreur ou 12 lectures. Cliquez sur Vérifier pour continuer.')}</small>}
      {job?.errorMessage && <p role="alert">{job.errorMessage}</p>}
    </section>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {analysis && !expired && <>
      <ProfitabilityAnalysis analysis={analysis} locale={locale} />
      {[...analysis.current.missingFxRates, ...analysis.previous.missingFxRates].length > 0 && <button className="btn-neutral" disabled={busy} onClick={() => reset(true, true)}>{text('Prepare a new report with the missing conversion rates', 'Préparer un nouveau rapport avec les taux manquants')}</button>}
    </>}
    <details className={styles.basis}><summary>{text('Calculation details', 'Détails du calcul')}</summary><p>{text('Net transaction revenue − recorded company actuals = operating result. Provider fees and referral/reseller rewards already reflected in net revenue are not deducted again.', 'Revenus nets des transactions − dépenses réalisées de l’entreprise = résultat d’exploitation. Les frais des prestataires et les récompenses déjà reflétés dans les revenus nets ne sont pas déduits à nouveau.')}</p></details>
  </main>;
}

export function ProfitabilityAnalysis({ analysis, locale = 'en' }) {
  const text = (en, fr) => locale === 'fr' ? fr : en, money = value => formatMoney(value, locale), current = analysis.current, previous = analysis.previous, totals = current.totals;
  const percent = value => value == null ? '-' : `${money(value)} %`;
  const healthLabels = { PROFITABLE: text('Profitable on recorded data', 'Bénéficiaire sur les données renseignées'), LOSS: text('Operating loss', 'Perte d’exploitation'), BREAK_EVEN: text('Break-even', 'À l’équilibre'), INCOMPLETE: text('Profitability not confirmed', 'Rentabilité non confirmée'), PROVISIONAL: text('Provisional result', 'Résultat provisoire') };
  const provisional = totals.health === 'PROVISIONAL', incomplete = !totals.actualsComplete;
  const chart = current.months.map(month => ({ month: month.month, netRevenue: Number(month.netRevenue), expenses: month.actualExpenses == null ? null : Number(month.actualExpenses) }));
  const rows = [
    [text('Net revenue', 'Revenus nets'), totals.netRevenue, previous.totals.netRevenue, analysis.comparison.netRevenueDelta],
    [text('Company expenses', 'Dépenses de l’entreprise'), totals.actualExpenses, previous.totals.actualExpenses, analysis.comparison.expenseDelta],
    [text('Operating result', 'Résultat d’exploitation'), totals.operatingResult, previous.totals.operatingResult, analysis.comparison.operatingResultDelta]
  ];
  return <section className={styles.analysis} aria-label={text('Company profitability analysis', 'Analyse de rentabilité de l’entreprise')}>
    <div className={styles.kpis}>
      <Kpi series="revenue" label={text('Net revenue', 'Revenus nets')} value={money(totals.netRevenue)} detail={text('After transaction costs and rewards', 'Après les coûts des transactions et récompenses')} />
      <Kpi series="expenses" label={text('Company expenses', 'Dépenses de l’entreprise')} value={money(totals.actualExpenses)} detail={incomplete ? `${text('Known converted amounts: ', 'Montants connus convertis : ')}${money(totals.knownExpenses)}` : text('Recorded actual amounts, not the budget', 'Montants réalisés renseignés, hors budget')} />
      <Kpi label={provisional ? text('Provisional result', 'Résultat provisoire') : text('Operating result', 'Résultat d’exploitation')} value={money(totals.operatingResult)} negative={totals.operatingResult?.startsWith('-')} detail={text('Net revenue less company expenses', 'Revenus nets moins dépenses de l’entreprise')} />
    </div>
    <div className={`card ${styles.chart}`}><h2>{text('Monthly direction', 'Évolution mensuelle')}</h2><p className={styles.muted}>{text('Revenue uses selected dates within each month. Missing expense amounts appear as gaps.', 'Les revenus suivent les dates choisies dans chaque mois. Les dépenses manquantes apparaissent sous forme de lacunes.')}</p>
      <div className={styles.chartCanvas}><ResponsiveContainer width="100%" height="100%"><BarChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" /><YAxis width={72} /><Tooltip formatter={value => money(Number(value).toFixed(2))} /><Legend /><ReferenceLine y={0} stroke="#66776b" /><Bar dataKey="netRevenue" name={text('Net revenue', 'Revenus nets')} fill="var(--revenue-chart-color)" isAnimationActive={false} /><Bar dataKey="expenses" name={text('Company expenses', 'Dépenses de l’entreprise')} fill="var(--expense-chart-color)" stroke="var(--expense-chart-border)" isAnimationActive={false} /></BarChart></ResponsiveContainer></div>
    </div>
    <div className={`card ${styles.tableCard}`}><h2>{text('Monthly performance', 'Performance mensuelle')}</h2><div className={styles.tableScroll}><table><thead><tr><th>{text('Month', 'Mois')}</th><th>{text('Net revenue', 'Revenus nets')}</th><th>{text('Company expenses', 'Dépenses')}</th><th>{text('Result', 'Résultat')}</th><th>{text('Data status', 'État des données')}</th></tr></thead><tbody>{current.months.map(month => <tr key={month.month}><th>{month.month}</th><td>{money(month.netRevenue)}</td><td>{money(month.actualExpenses)}</td><td className={month.operatingResult?.startsWith('-') ? styles.negative : ''}>{money(month.operatingResult)}</td><td>{healthLabels[month.health]}</td></tr>)}</tbody><tfoot><tr><th>{text('Total', 'Total')}</th><td>{money(totals.netRevenue)}</td><td>{money(totals.actualExpenses)}</td><td>{money(totals.operatingResult)}</td><td>{healthLabels[totals.health]}</td></tr></tfoot></table></div></div>
    <div className={`card ${styles.tableCard}`}><h2>{text('Comparison period', 'Période de comparaison')}</h2><p>{previous.fromDate} → {previous.toDate} · {analysis.period.comparisonMode === 'PREVIOUS_YEAR' ? text('Previous year', 'Année précédente') : text('Preceding period', 'Période précédente')}</p>
      {!analysis.comparison.comparable && <p className={styles.muted}>{text('Cost and profit changes are withheld when periods are partial or expense data is incomplete. Exact-date revenue changes may still be available.', 'Les variations de coûts et de bénéfice sont omises pour les périodes partielles ou les dépenses incomplètes. Les variations de revenus sur dates exactes peuvent rester disponibles.')}</p>}
      <div className={styles.tableScroll}><table><thead><tr><th>{text('Metric', 'Indicateur')}</th><th>{text('Selected period', 'Période choisie')}</th><th>{text('Comparison', 'Comparaison')}</th><th>{text('Change', 'Variation')}</th></tr></thead><tbody>{rows.map(row => <tr key={row[0]}><th>{row[0]}</th>{row.slice(1).map((value, i) => <td key={i}>{money(value)}</td>)}</tr>)}</tbody></table></div>
    </div>
    <div className={styles.breakdowns}>
      <div className={`card ${styles.tableCard}`}><h2>{text('Service contributions', 'Contributions par service')}</h2><p className={styles.muted}>{text('Net revenue before company overhead; shares use positive contributions.', 'Revenus nets avant les frais généraux ; les parts portent sur les contributions positives.')}</p><div className={styles.tableScroll}><table><thead><tr><th>{text('Service', 'Service')}</th><th>USD</th><th>{text('Share +', 'Part +')}</th></tr></thead><tbody>{current.services.map(service => <tr key={service.service}><th>{service.label}</th><td className={service.netRevenue.startsWith('-') ? styles.negative : ''}>{money(service.netRevenue)}</td><td>{percent(service.positiveContributionSharePercent)}</td></tr>)}</tbody></table></div></div>
      <div className={`card ${styles.tableCard}`}><h2>{text('Expense categories', 'Catégories de dépenses')}</h2><div className={styles.tableScroll}><table><thead><tr><th>{text('Category', 'Catégorie')}</th><th>{text('Actual', 'Réalisé')}</th><th>{text('Plan', 'Budget')}</th></tr></thead><tbody>{current.expenses.map(item => <tr key={item.expenseItemId}><th>{item.label}{!item.actualsComplete && <small> · {text('partial', 'partiel')}</small>}</th><td>{money(item.actual)}</td><td>{money(item.planned)}</td></tr>)}</tbody></table></div></div>
    </div>
    {[current, previous].map((section, index) => <DataCoverage key={index} section={section} text={text} label={index ? text('Comparison data coverage', 'Couverture des données de comparaison') : text('Selected period data coverage', 'Couverture des données de la période')} />)}
    <p className={styles.muted}>{text('A management report based on recorded amounts, not a cash balance or tax calculation. Generate a new report after correcting records; existing snapshots remain unchanged.', 'Un rapport de gestion sur les montants renseignés, et non un solde de trésorerie ou un calcul d’impôt. Générez un nouveau rapport après correction des données ; les instantanés existants restent inchangés.')}</p>
  </section>;
}
function Kpi({ label, value, detail, negative, series }) { return <article className={`card ${styles.kpi}`} data-series={series}><span>{label}</span><strong className={negative ? styles.negative : ''}>{value}</strong><small>{detail}</small></article>; }
function DataCoverage({ section, label, text }) {
  const unfilled = section.months.filter(month => month.missingActualEntries > 0);
  if (!section.missingMonths.length && !section.missingFxRates.length && !unfilled.length) return null;
  return <section className={`card ${styles.coverage}`}><h2>{label}</h2>
    {!!section.missingMonths.length && <p>{text('Months not entered: ', 'Mois non renseignés : ')}{section.missingMonths.join(', ')}</p>}
    {unfilled.map(month => <p key={month.month}>{month.month}: {month.missingActualEntries} {text('unfilled actual amounts', 'montants réalisés non renseignés')}</p>)}
    {!!section.missingFxRates.length && <div className={styles.tableScroll}><table><thead><tr><th>{text('Month', 'Mois')}</th><th>{text('Currency', 'Devise')}</th><th>{text('Missing conversion affects', 'Conversion manquante pour')}</th></tr></thead><tbody>{section.missingFxRates.map(rate => <tr key={`${rate.month}:${rate.currency}`}><td>{rate.month}</td><td>{rate.currency}</td><td>{rate.neededForActuals ? text('Actual expenses', 'Dépenses réalisées') : text('Budget only', 'Budget uniquement')}</td></tr>)}</tbody></table></div>}
    <Link href="/dashboard/expenses">{text('Review recorded company expenses →', 'Vérifier les dépenses de l’entreprise →')}</Link>
  </section>;
}
