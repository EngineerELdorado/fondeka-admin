'use client';

import { useCallback, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { growthAccess, withSignal, intentStore, reportMonths } from '@/lib/growth';
import { commerceTabKey } from '@/lib/commerce-review';
import { useGrowth, useRead, growth, ReadState, FilterSummary, downloadCsv } from './shared';
import { Filters } from './Filters';
import { Overview, Retention, Products, Opportunities } from './Reports';
import { Audience } from './Audience';
import { useReadiness } from './Readiness';
import { UserExport } from './UserExport';
import { Campaigns } from './Campaigns';
import s from './growth.module.css';

function Workspace({ actor }) {
  const { t, date, n } = useGrowth();
  const catalog = useRead(growth.catalog);
  const [filter, setFilter] = useState({});
  const [months, setMonths] = useState(6);
  const [trendMetric, setTrendMetric] = useState('active');
  const [showMarkets, setShowMarkets] = useState(false);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState(null);
  const [view, setView] = useState('overview');
  const [exporting, setExporting] = useState(false);
  const [csvError, setCsvError] = useState(false);
  const [intent] = useState(() => intentStore());
  const load = useCallback((signal) => growth.report(filter, months, signal), [filter, months]);
  const query = useRead(load);
  const report = query.data;
  const filtered = Object.keys(filter).length > 0;
  const users = view === 'users';
  const audience = view === 'audience' || view === 'draft' || users;
  const readiness = useReadiness(audience || view === 'campaigns');
  const userExportAvailable =
    catalog.data?.modes?.includes('USER_CSV') &&
    catalog.data.exportFields?.length > 0 &&
    Array.isArray(catalog.data.defaultExportFields);
  function openExport() {
    setView('users');
  }
  function created(id) {
    setSelected(id);
    setView('campaigns');
  }
  const campaign = view === 'campaigns';
  const tabs = {
    overview: t('Overview', 'Vue d’ensemble'),
    retention: t('Retention', 'Fidélisation'),
    products: t('Products & markets', 'Produits et marchés'),
    ideas: t('Opportunities', 'Opportunités'),
    campaigns: t('Campaigns', 'Campagnes')
  };
  const descriptions = {
    overview: t(
      'See how account activity changed over the last 30 days.',
      'Suivez l’évolution de l’activité des comptes sur les 30 derniers jours.'
    ),
    retention: t(
      'See how often new accounts use Fondeka after signing up.',
      'Suivez l’activité des nouveaux comptes après leur inscription.'
    ),
    products: t('Compare activity across products and countries.', 'Comparez l’activité par produit et par pays.'),
    ideas: t(
      'Find groups that may need help and preview who you could reach.',
      'Repérez les groupes qui pourraient avoir besoin d’aide et vérifiez qui vous pouvez joindre.'
    )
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
      downloadCsv(await growth.reportCsv(filter, months), 'growth-report.csv');
    } catch {
      setCsvError(true);
    } finally {
      setExporting(false);
    }
  }
  return (
    <div className={s.workspace}>
      <header className={s.between}>
        <div>
          <h1>{t('Growth', 'Croissance')}</h1>
          {descriptions[view] && <p>{descriptions[view]}</p>}
          {!campaign && !audience && report && (
            <small>
              {n(report.totals.accounts)} {t('accounts in this report', 'comptes dans ce rapport')} · {date(report.asOf)}
            </small>
          )}
        </div>
        {!campaign && !audience && (
          <div className={s.row}>
            <button
              type="button"
              className="btn-neutral"
              onClick={() => {
                query.retry();
                catalog.retry();
                readiness.check();
                setCsvError(false);
              }}
            >
              {t('Refresh', 'Actualiser')}
            </button>
            <button type="button" className="btn-neutral" disabled={!report || exporting} onClick={exportReport}>
              {exporting ? t('Preparing…', 'Préparation…') : t('Report CSV', 'Rapport CSV')}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={!catalog.data || !report}
              onClick={() => setView('audience')}
            >
              {t('Preview audience', 'Voir l’audience')}
            </button>
          </div>
        )}
      </header>
      <nav className={s.tabs} aria-label={t('Growth views', 'Vues de croissance')} role="tablist">
        {Object.entries(tabs).map(([key, title]) => {
          const current = (audience ? 'campaigns' : view) === key;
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
              {key === 'ideas' && report?.ideas.length > 0 && <span>{report.ideas.length}</span>}
            </button>
          );
        })}
      </nav>
      <div className={s.stack} role="tabpanel" aria-labelledby={'growth-' + (audience ? 'campaigns' : view)} id="growth-panel">
        {catalog.error && !audience && (
          <div className={s.between}>
            <p>{t('Audience settings unavailable.', 'Réglages d’audience indisponibles.')}</p>
            <ReadState query={catalog} />
          </div>
        )}
        {!campaign && !audience && (
          <>
            <div className={s.between}>
              <div className={s.row}>
                <button className="btn-neutral btn-sm" disabled={!catalog.data} onClick={() => setEditing(true)}>
                  {t('Filters', 'Filtres')}
                  {filtered ? ' · ' + Object.keys(filter).length : ''}
                </button>
                <FilterSummary filter={filter} />
                {filtered && (
                  <button className={s.link} onClick={() => apply({})}>
                    {t('Clear all', 'Tout effacer')}
                  </button>
                )}
              </div>
              {userExportAvailable && view === 'overview' && (
                <button type="button" className="btn-neutral btn-sm" onClick={openExport}>
                  {t('Export users', 'Exporter les utilisateurs')}
                </button>
              )}
              {view === 'retention' && <HistoryLength months={months} setMonths={setMonths} />}
            </div>
            {filtered && ['overview', 'retention'].includes(view) && (
              <p className={s.note}>
                {t(
                  'History follows the accounts matching today’s filters. Clear filters for company-wide trends.',
                  'L’historique suit les comptes correspondant aux filtres actuels. Effacez-les pour voir les tendances globales.'
                )}
              </p>
            )}
            {csvError && (
              <p role="alert">{t('Could not download the report. Try again.', 'Téléchargement impossible. Réessayez.')}</p>
            )}
          </>
        )}
        {campaign ? (
          <Campaigns
            {...{ actor, intent, selected, setSelected, readiness }}
            openExport={userExportAvailable ? openExport : null}
            catalog={catalog.data}
            refreshCatalog={catalog.retry}
            create={() => setView('draft')}
          />
        ) : users && userExportAvailable ? (
          <UserExport
            {...{ filter, apply, intent, query, readiness }}
            catalog={catalog.data}
            editFilter={() => setEditing(true)}
            back={() => setView('campaigns')}
            onCreated={created}
          />
        ) : audience ? (
          <Audience
            {...{ filter, intent, readiness }}
            query={query}
            settings={catalog}
            startWriting={view === 'draft'}
            apply={apply}
            editFilter={() => setEditing(true)}
            back={() => setView('campaigns')}
            onCreated={created}
          />
        ) : !report ? (
          <div className={s.card}>
            <ReadState query={query} />
          </div>
        ) : view === 'overview' ? (
          <Overview
            report={report}
            filtered={filtered}
            trendMetric={trendMetric}
            setTrendMetric={setTrendMetric}
            historyLength={<HistoryLength months={months} setMonths={setMonths} />}
          />
        ) : view === 'retention' ? (
          <Retention cohorts={report.cohorts} />
        ) : view === 'products' ? (
          <Products report={report} showMarkets={showMarkets} setShowMarkets={setShowMarkets} />
        ) : view === 'ideas' ? (
          <Opportunities
            ideas={report.ideas}
            catalog={catalog.data}
            onSelect={(signal) => {
              apply(withSignal(filter, signal));
              setView('audience');
            }}
          />
        ) : null}
      </div>
      {editing && catalog.data && (
        <Filters
          {...{ filter, apply }}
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
      {t('History', 'Historique')}
      <select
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
  if (!actor.read) return <p role="alert">{t('Administrator access required.', 'Accès administrateur requis.')}</p>;
  return <Workspace key={actor.id} actor={actor} />;
}
