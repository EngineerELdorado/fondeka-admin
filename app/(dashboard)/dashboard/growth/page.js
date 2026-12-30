'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { growthAccess, withSignal, withoutCriterion, intentStore, reportMonths, hasAppReturn } from '@/lib/growth';
import { commerceTabKey } from '@/lib/commerce-review';
import { useGrowth, useRead, growth, ReadState, FilterSummary, downloadCsv } from './shared';
import { Filters } from './Filters';
import { Overview, Retention, Products, Opportunities } from './Reports';
import { AppReturn } from './AppReturn';
import { Audience } from './Audience';
import { WeeklyDecisions } from './WeeklyDecisions';
import { Weekly } from './Weekly';
import { Journeys } from './Journeys';
import { ReportFacts } from './ReportFacts';
import { BillPilot } from './BillPilot';
import { ReportDates } from './ReportDates';
import { checkPeriod, isWeeklyReport } from '@/lib/growth-diagnostics';
import { FollowUps } from './FollowUps';
import { useReadiness } from './Readiness';
import { UserExport } from './UserExport';
import { Automation } from './Automation';
import { Campaigns } from './Campaigns';
import s from './growth.module.css';
import c from './charts.module.css';
import { ChartIcon } from './GrowthCharts';

function Workspace({ actor }) {
  const { t, n } = useGrowth();
  const catalog = useRead(growth.catalog);
  const [filter, setFilter] = useState({});
  const [months, setMonths] = useState(6);
  const [trendMetric, setTrendMetric] = useState('repeat_active');
  const [showMarkets, setShowMarkets] = useState(false);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState(null);
  const [view, setView] = useState('weekly');
  useEffect(() => {
    const ref = new URLSearchParams(window?.location?.search || '').get('campaign');
    if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(ref || '')) {
      setSelected(ref); setView('campaigns');
    }
  }, []);
  const [decisionRevision, refreshDecisions] = useState(0);
  const followUps = view === 'followUps' && actor.review;
  const automation = view === 'automation' && actor.review;
  const returning = view === 'appReturn' && hasAppReturn(catalog.data);
  const weekly = view === 'weekly';
  const experiment = view === 'experiment';
  const journeys = view === 'journeys';
  const [exporting, setExporting] = useState(false);
  const [csvError, setCsvError] = useState(false);
  const [intent] = useState(() => intentStore());
  const [range, setRange] = useState(null);
  const datedView = ['weekly', 'overview', 'products', 'retention', 'journeys', 'experiment'].includes(view);
  const period = datedView ? range : null;
  const load = useCallback(
    async (signal) => checkPeriod(await growth.report(filter, months, signal, period), period),
    [filter, months, period]
  );
  const query = useRead(automation || followUps || returning ? null : load);
  const report = query.data;
  const loadWeekly = useCallback(
    async (signal) => {
      const data = checkPeriod(await growth.opportunities(filter, signal, period), period);
      if (!isWeeklyReport(data)) throw Error('Invalid weekly report');
      return data;
    },
    [filter, period]
  );
  const diagnostics = useRead(weekly ? loadWeekly : null);
  const overview = view === 'overview' || (weekly && !!diagnostics.error);
  const company = !weekly || !!diagnostics.error;
  const filtered = Object.keys(filter).length > 0;
  const users = view === 'users';
  const audience = view === 'audience' || view === 'draft' || users;
  const readiness = useReadiness(automation || returning || audience || experiment || view === 'campaigns');
  const userExportAvailable =
    catalog.data?.modes?.includes('USER_CSV') &&
    catalog.data.exportFields?.length > 0 &&
    Array.isArray(catalog.data.defaultExportFields);
  const [exportPreferences, setExportPreferences] = useState(null);
  function openExport(preferences = null) {
    setExportPreferences(preferences);
    setView('users');
  }
  function investigate() {
    setShowMarkets(false);
    setView('products');
  }
  function selectIdea(signal, inspect = false) {
    apply(withSignal(filter, signal));
    if (inspect) investigate();
    else setView('audience');
  }
  const activeTab = users || view === 'draft' ? 'campaigns' : view;
  const tabsRef = useRef(null);
  useEffect(() => {
    const strip = tabsRef.current;
    const active = strip.querySelector('[aria-selected=true]');
    function centerTab() {
      if (active && strip.scrollWidth > strip.clientWidth) {
        strip.scrollLeft = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
      }
    }
    centerTab();
    window.addEventListener('resize', centerTab);
    return () => window.removeEventListener('resize', centerTab);
  }, [activeTab]);
  function created(id) {
    setSelected(id);
    setView('campaigns');
  }
  const campaign = view === 'campaigns';
  const tabs = {
    weekly: range ? t('Review', 'Bilan') : t('This week', 'Semaine'),
    journeys: t('Journeys', 'Parcours'),
    overview: t('Overview', 'Vue d’ensemble'),
    retention: t('Retention', 'Fidélisation'),
    products: t('Products & markets', 'Produits et marchés'),
    experiment: t('Experiments', 'Tests'),
    ideas: t('Campaign ideas', 'Idées de campagne'),
    audience: t('Audience', 'Audience'),
    ...(hasAppReturn(catalog.data) && { appReturn: t('App return', 'Retour dans l’appli') }),
    campaigns: t('Campaigns', 'Campagnes'),
    ...(actor.review && { followUps: t('Follow-ups', 'Relances') }),
    ...(actor.review && { automation: t('Automation', 'Automatisation') })
  };
  function apply(next) {
    setEditing(false);
    setFilter(next);
    setCsvError(false);
  }
  async function exportReport() {
    if (exporting || !report) return;
    setExporting(true);
    setCsvError(false);
    try {
      const csv = await growth.reportCsv(filter, months, period);
      if (period) {
        const metadata = await csv.slice(0, 512).text();
        for (const key of ['from', 'through'])
          if (!metadata.includes('"period","UTC","' + key + '","' + period[key] + '"')) throw Error('Missing report dates');
      }
      downloadCsv(csv, period ? 'growth-' + period.from + '-' + period.through + '.csv' : 'growth-report.csv');
    } catch {
      setCsvError(true);
    } finally {
      setExporting(false);
    }
  }
  const showReports = !returning && !automation && !followUps && !campaign && !audience && !experiment && !journeys;
  return (
    <div className={s.workspace + ' ' + c.palette}>
      <header className={s.between}>
        <div className={s.pageTitle}>
          <h1>{t('Growth Analysis', 'Analyse de la croissance')}</h1>
        </div>
        {(showReports || datedView) && (
          <div className={s.row}>
            {datedView && (
              <ReportDates
                period={period}
                apply={(next) => {
                  setRange(next);
                  setCsvError(false);
                }}
              />
            )}
            {showReports && (
              <>
                <button
                  type="button"
                  className="btn-neutral btn-sm"
                  aria-label={t('Refresh', 'Actualiser')}
                  title={t('Refresh', 'Actualiser')}
                  onClick={() => {
                    if (weekly) {
                      diagnostics.retry();
                      refreshDecisions((version) => version + 1);
                    }
                    query.retry();
                    catalog.retry();
                    readiness.check();
                    setCsvError(false);
                  }}
                >
                  <svg
                    aria-hidden="true"
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20 5v6h-6M20 11a8 8 0 1 0-2 7" />
                  </svg>
                </button>
                {company && (
                  <button type="button" className="btn-neutral btn-sm" disabled={!report || exporting} onClick={exportReport}>
                    {exporting ? t('Preparing…', 'Préparation…') : t('Report CSV', 'Rapport CSV')}
                  </button>
                )}
                <button type="button" className="btn-primary btn-sm" onClick={() => setEditing(true)} disabled={!catalog.data}>
                  <svg
                    aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  >
                    <path d="M3 7h3m6 0h9M3 17h9m6 0h3" />
                    <circle cx="9" cy="7" r="3" />
                    <circle cx="15" cy="17" r="3" />
                  </svg>
                  {t('Filters', 'Filtres')}
                  {filtered ? ' · ' + Object.keys(filter).length : ''}
                </button>
              </>
            )}
          </div>
        )}
      </header>
      <div className={s.navigation}>
        <nav ref={tabsRef} className={s.tabs} aria-label={t('Growth views', 'Vues de croissance')} role="tablist">
          {Object.entries(tabs).map(([key, title]) => {
            const current = activeTab === key;
            return (
              <button
                type="button"
                role="tab"
                id={'growth-' + key}
                key={key}
                aria-selected={current}
                tabIndex={current ? 0 : -1}
                aria-controls="growth-panel"
                onClick={() => setView(key)}
                onKeyDown={(e) => commerceTabKey(e, Object.keys(tabs), key, setView)}
              >
                {title}
                {!period && key === 'ideas' && report?.ideas.length > 0 && <span>{report.ideas.length}</span>}
              </button>
            );
          })}
        </nav>
        <div className={s.viewMenu}>
          <ChartIcon kind="down" />
          <select
            aria-label={t('All Growth views', 'Toutes les vues de croissance')}
            value={activeTab}
            onChange={(e) => setView(e.target.value)}
          >
            {Object.entries(tabs).map(([key, title]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className={s.stack} role="tabpanel" aria-labelledby={'growth-' + activeTab} id="growth-panel">
        {weekly && <WeeklyDecisions key={decisionRevision} filter={filter} period={period} />}
        {weekly && diagnostics.error && (
          <div role="status" className={s.note}>
            <div className={s.between}>
              <strong>
                {t(
                  'Weekly diagnostics unavailable. Showing the company report.',
                  'Diagnostic hebdomadaire indisponible. Voici le rapport de l’entreprise.'
                )}
              </strong>
              <button type="button" onClick={diagnostics.retry} className="btn-neutral btn-sm">
                {t('Retry diagnostics', 'Réessayer le diagnostic')}
              </button>
            </div>
          </div>
        )}
        {catalog.error && !automation && !followUps && !audience && !experiment && !journeys && (
          <div className={s.between}>
            <p>{t('Audience settings unavailable.', 'Réglages d’audience indisponibles.')}</p>
            <ReadState query={catalog} />
          </div>
        )}
        {showReports && (company || filtered) && (
          <>
            <div className={s.between}>
              <div className={s.row}>
                {!filtered && report ? (
                  <span className={s.context}>
                    <b>
                      {n(report.totals.accounts)} {t('accounts', 'comptes')}
                    </b>{' '}
                    ·{' '}
                    {period
                      ? t('Selected dates', 'Période choisie')
                      : overview
                        ? t('Last 30 days', '30 derniers jours')
                        : t('All accounts', 'Tous les comptes')}
                  </span>
                ) : (
                  filtered && (
                    <>
                      <FilterSummary filter={filter} remove={(key) => apply(withoutCriterion(filter, key))} />
                      <button className={s.link} onClick={() => apply({})}>
                        {t('Clear all', 'Tout effacer')}
                      </button>
                    </>
                  )
                )}
              </div>
              <div className={s.row}>
                {view === 'retention' && !period && <HistoryLength months={months} setMonths={setMonths} />}
                {userExportAvailable && overview && (
                  <button type="button" className={s.link} onClick={() => openExport()}>
                    {t('Export users', 'Exporter les utilisateurs')}
                  </button>
                )}
                {company && view !== 'ideas' && (
                  <button
                    type="button"
                    className="btn-neutral btn-sm"
                    disabled={!catalog.data || !report}
                    onClick={() => setView('audience')}
                  >
                    {period
                      ? t('Preview current audience', 'Voir l’audience actuelle')
                      : t('Preview audience', 'Voir l’audience')}{' '}
                    →
                  </button>
                )}
              </div>
            </div>
            {filtered && (overview || view === 'retention') && (
              <small>
                {t(
                  'Trends follow this group. Clear filters for company totals.',
                  'Les tendances suivent ce groupe. Effacez les filtres pour voir tous les comptes.'
                )}
              </small>
            )}
            {csvError && (
              <p role="alert">{t('Could not download the report. Try again.', 'Téléchargement impossible. Réessayez.')}</p>
            )}
          </>
        )}
        {showReports && company && report && (
          <ReportFacts
            asOf={report.asOf}
            start={period?.from}
            end={period?.through}
            basis={t('Transaction creation time', 'Création des transactions')}
            observation={
              view === 'retention'
                ? t('Only complete windows shown', 'Périodes complètes uniquement')
                : overview && report.monthly?.some((row) => row.partial)
                  ? period
                    ? t('Partial month included', 'Mois partiel inclus')
                    : t('Current month in progress', 'Mois en cours')
                  : t('Snapshot at cutoff', 'Situation à la date indiquée')
            }
          />
        )}
        {returning ? (
          <AppReturn catalog={catalog.data} readiness={readiness} intent={intent} onCreated={created} />
        ) : followUps ? (
          <FollowUps intent={intent} catalog={catalog} />
        ) : automation ? (
          <Automation intent={intent} catalog={catalog.data} health={readiness} />
        ) : journeys ? (
          <Journeys range={period} catalog={catalog.data} markets={report?.markets} showReport={() => setView('overview')} />
        ) : weekly && !company ? (
          diagnostics.data ? (
            <Weekly data={diagnostics.data} filtered={filtered} />
          ) : (
            <div className={s.card} role="status">
              <h2>{t('Where are customers getting stuck?', 'Où les clients rencontrent-ils des difficultés ?')}</h2>
              <p>{t('Loading the weekly review…', 'Chargement du bilan hebdomadaire…')}</p>
            </div>
          )
        ) : experiment ? (
          <BillPilot
            period={period}
            catalog={catalog.data}
            markets={report?.markets}
            readiness={readiness}
            showReport={() => setView('overview')}
          />
        ) : campaign ? (
          <Campaigns
            {...{ actor, intent, selected, setSelected, readiness }}
            openAutomation={() => {
              setSelected(null);
              setView('automation');
            }}
            openExport={userExportAvailable ? () => openExport() : null}
            catalog={catalog.data}
            refreshCatalog={catalog.retry}
            create={() => setView('draft')}
          />
        ) : users && userExportAvailable ? (
          <UserExport
            {...{ filter, apply, intent, query, readiness }}
            preferences={exportPreferences}
            catalog={catalog.data}
            editFilter={() => setEditing(true)}
            back={() => setView('campaigns')}
            onCreated={created}
          />
        ) : audience ? (
          <Audience
            {...{ filter, intent, readiness, investigate }}
            openExport={userExportAvailable ? openExport : null}
            query={query}
            settings={catalog}
            writing={view === 'draft'}
            write={() => setView('draft')}
            apply={apply}
            editFilter={() => setEditing(true)}
            back={() => setView('campaigns')}
            onCreated={created}
          />
        ) : !report ? (
          <div className={s.card}>
            <ReadState query={query} />
          </div>
        ) : overview ? (
          <Overview
            report={report}
            filtered={filtered}
            filter={filter}
            catalog={catalog.data}
            onSelect={selectIdea}
            seeIdeas={() => setView('ideas')}
            trendMetric={trendMetric}
            setTrendMetric={setTrendMetric}
            historyLength={!period && <HistoryLength months={months} setMonths={setMonths} />}
          />
        ) : view === 'retention' ? (
          <Retention cohorts={report.cohorts} />
        ) : view === 'products' ? (
          <Products report={report} showMarkets={showMarkets} setShowMarkets={setShowMarkets} />
        ) : view === 'ideas' ? (
          <Opportunities
            ideas={report.ideas}
            catalog={catalog.data}
            filter={filter}
            total={report.totals.accounts}
            onSelect={selectIdea}
            onExample={setEditing}
          />
        ) : null}
      </div>
      {editing && catalog.data && (
        <Filters
          filter={editing.filter ?? filter}
          example={editing.description}
          apply={(next) => {
            apply(next);
            if (editing.filter) setView('audience');
          }}
          catalog={catalog.data}
          markets={report?.markets || []}
          close={() => setEditing(false)}
        />
      )}
    </div>
  );
}

function HistoryLength({ months, setMonths }) {
  const { t } = useGrowth();
  return (
    <label className={s.period}>
      <select
        aria-label={t('History', 'Historique')}
        className={s.inline}
        value={months}
        onChange={(event) => {
          const value = Number(event.target.value);
          if (reportMonths(value)) setMonths(value);
        }}
      >
        {Array.from({ length: 24 }, (_, i) => (
          <option key={i} value={i + 1}>
            {i + 1} {t(i ? 'months' : 'month', 'mois')}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function GrowthPage() {
  const { session, adminProfile } = useAuth();
  const { t } = useGrowth();
  const actor = growthAccess(session, adminProfile);
  if (!actor.read) return <p role="alert">{t('Super Admin access required.', 'Accès réservé aux super administrateurs.')}</p>;
  return <Workspace key={actor.id} actor={actor} />;
}
