import { weekRanges } from '@/lib/growth-diagnostics';
import { cohortWindows, percent, audienceExamples } from '@/lib/growth';
import { useGrowth, Table } from './shared';
import { GrowthInfo } from './GrowthInfo';
import s from './growth.module.css';
import { MonthlyChart, Rankings, ActivityChange } from './GrowthCharts';

function Trends({ data, historyLength, metric: key, setMetric }) {
  const { t, n, month } = useGrowth();
  const metrics = {
    active: t('Active accounts', 'Comptes actifs'),
    signups: t('Signups', 'Inscriptions'),
    repeat_active: t('Active on 2+ days', 'Actifs au moins 2 jours'),
    retained: t('Also active last month', 'Également actifs le mois précédent'),
    completed: t('Completed operations', 'Opérations réussies')
  };
  const complete = data.filter((row) => !row.partial);
  const partialMonths = data.filter((row) => row.partial);

  const partial = historyLength ? t('Month to date', 'Mois en cours') : t('Partial month', 'Mois partiel');
  const title = t('Monthly trends', 'Tendances mensuelles');
  return (
    <section className={s.card}>
      <div className={s.between}>
        <h2>{title}</h2>
        <div className={s.row}>
          <label className={s.period}>
            <select
              className={s.inline}
              aria-label={t('Trend metric', 'Indicateur')}
              value={key}
              onChange={(e) => setMetric(e.target.value)}
            >
              {Object.entries(metrics).map(([k, name]) => (
                <option key={k} value={k}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {historyLength}
        </div>
      </div>
      {partialMonths.map((current) => (
        <div key={current.month} className={s.mtd}>
          <span>
            {month(current.month)} · {partial}
          </span>
          <strong>
            {n(current[key])} {metrics[key].toLowerCase()}
          </strong>
        </div>
      ))}
      {complete.length > 0 && <MonthlyChart key={key} data={complete} metric={key} title={metrics[key]} />}
      <details>
        <summary>{t('All monthly metrics', 'Tous les indicateurs mensuels')}</summary>
        <Table
          caption={title}
          headers={[t('Month', 'Mois'), ...Object.values(metrics)]}
          rows={data.map((row) => [
            month(row.month) + (row.partial ? ' · ' + partial : ''),
            ...Object.keys(metrics).map((k) => n(row[k]))
          ])}
        />
      </details>
    </section>
  );
}

export function Overview({
  report,
  filtered,
  historyLength,
  trendMetric,
  setTrendMetric,
  catalog,
  onSelect,
  seeIdeas,
  filter
}) {
  const { t, n, rate, label, date, locale } = useGrowth();
  const { totals: a, stages, monthly, asOf, ideas = [] } = report;
  const dates = report.period && weekRanges(null, locale, report.period);
  const delta = a.net_active_change;
  const count = n(Math.abs(delta));
  const difference =
    delta === 0
      ? t('No change', 'Aucune variation')
      : delta > 0
        ? t(count + ' more', count + ' de plus')
        : t(count + ' fewer', count + ' de moins');
  const dateAgo = (days) =>
    new Date(Date.parse(asOf) - days * 86400000).toLocaleDateString(locale, {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC'
    });
  const changes = [
    [t('First successful transaction', 'Première transaction réussie'), a.first_success, '+'],
    [t('Returned after a gap', 'De retour après une pause'), a.returned, '+'],
    [t('Became inactive', 'Devenus inactifs'), a.lapsed, '−']
  ];
  const ratios = [
    [t('Retained', 'Fidélisés'), a.retained, a.previous_active, t('previously active', 'actifs précédemment'), 'RETAINED'],
    [
      t('7-day activation', 'Activation en 7 jours'),
      a.activated_7d,
      a.matured,
      t('eligible signups', 'inscrits éligibles'),
      'ACTIVATION_7D'
    ]
  ];
  const share = percent(a.repeat, a.active);
  const attention = ideas.slice(0, 4);
  const largestGroup = Math.max(1, ...attention.map((idea) => idea.accounts));
  return (
    <div className={s.stack}>
      <section className={s.kpis} aria-label={dates?.latest || t('Last 30 days', '30 derniers jours')}>
        <div className={s.primaryKpi}>
          <div>
            <h2>
              {t('Repeat activity', 'Activité récurrente')}
              <GrowthInfo period={report.period} term="REPEAT" label={t('Repeat activity', 'Activité récurrente')} />
            </h2>
            <strong>{n(a.repeat)}</strong>
            <small>{t('Active on 2+ days', 'Actifs au moins 2 jours')}</small>
          </div>
          <div className={s.ring} style={{ '--share': (share ?? 0) + '%' }}>
            <span>{rate(a.repeat, a.active)}</span>
          </div>
          <small>
            {n(a.repeat)} {t('of', 'sur')} {n(a.active)} {t('active accounts', 'comptes actifs')}
          </small>
        </div>
        <div>
          <h2>
            {filtered
              ? t('Active accounts in this group', 'Comptes actifs de ce groupe')
              : t('Active accounts', 'Comptes actifs')}
            <GrowthInfo period={report.period} term="ACTIVE" label={t('Active accounts', 'Comptes actifs')} />
          </h2>
          <strong>{n(a.active)}</strong>
          <small>
            {a.accounts > 0
              ? t(
                  rate(a.active, a.accounts) + ' of ' + n(a.accounts) + ' accounts',
                  rate(a.active, a.accounts) + ' des ' + n(a.accounts) + ' comptes'
                )
              : t('No accounts match', 'Aucun résultat')}
          </small>
          <span className={s.delta} data-negative={delta < 0}>
            {delta > 0 ? '↗ ' : delta < 0 ? '↘ ' : ''}
            {difference}
            {a.previous_active > 0 && delta !== 0 ? ' (' + rate(Math.abs(delta), a.previous_active) + ')' : ''}
          </span>
        </div>
        {ratios.map(([title, value, base, caption, term]) => (
          <div key={title}>
            <h2>
              {title}
              <GrowthInfo period={report.period} term={term} label={title} />
            </h2>
            <strong>{rate(value, base)}</strong>
            <small>
              {base > 0 ? (
                <>
                  {n(value)} {t('of', 'sur')} {n(base)} {caption}
                </>
              ) : (
                t('No eligible accounts', 'Aucun compte éligible')
              )}
            </small>
            <div className={s.track}>
              <i style={{ width: (percent(value, base) ?? 0) + '%' }} />
            </div>
          </div>
        ))}
      </section>
      <div className={dates ? s.stack : s.split}>
        <Trends data={monthly} historyLength={historyLength} metric={trendMetric} setMetric={setTrendMetric} />
        {!dates && (
          <section className={s.card}>
            <div className={s.between}>
              <h2>{t('Campaign ideas', 'Idées de campagne')}</h2>
              <button className={s.link} onClick={seeIdeas}>
                {t('See all', 'Tout voir')} →
              </button>
            </div>
            {ideas.length > 0 ? (
              <div className={s.alertList}>
                {attention.map((idea) => (
                  <div className={s.alertItem} key={idea.code}>
                    <div>
                      <button
                        className={s.ideaLink}
                        type="button"
                        onClick={() => onSelect(idea.filterSignal)}
                        disabled={!canPreview(idea, catalog, filter)}
                      >
                        {label(idea.filterSignal)}
                      </button>
                      <GrowthInfo term={idea.filterSignal} label={label(idea.filterSignal)} />
                    </div>
                    <b>{n(idea.accounts)}</b>
                    <span aria-hidden>→</span>
                    <span className={s.track}>
                      <i style={{ width: (percent(idea.accounts, largestGroup) ?? 0) + '%' }} />
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className={s.empty}>{t('No suggestions for this group', 'Aucune suggestion pour ce groupe')}</p>
            )}
            {ideas.length > 0 && (
              <small>{t('Accounts may appear in several groups.', 'Un compte peut appartenir à plusieurs groupes.')}</small>
            )}
          </section>
        )}
      </div>
      <div className={s.equal}>
        <section className={s.card}>
          <div className={s.between}>
            <h2>{t('Change in active accounts', 'Évolution des comptes actifs')}</h2>
            <b className={s.delta} data-negative={delta < 0}>
              {delta > 0 ? '+' : ''}
              {n(delta)}
            </b>
          </div>
          <ActivityChange totals={a} />
          <details>
            <summary>{t('Counts and dates', 'Comptes et dates')}</summary>
            <div className={s.comparison}>
              <div>
                <span>
                  {dates ? (
                    <>
                      {t('Previous period', 'Période précédente')} · {dates.prior}
                    </>
                  ) : (
                    <>
                      {t('Previous 30 days', '30 jours précédents')} · {dateAgo(60)} – {dateAgo(30)}
                    </>
                  )}
                </span>
                <strong>{n(a.previous_active)}</strong>
              </div>
              {changes.map(([name, value, sign]) => (
                <div key={name}>
                  <span>{name}</span>
                  <b data-negative={sign === '−' && value > 0}>
                    {value > 0 ? sign : ''}
                    {n(value)}
                  </b>
                </div>
              ))}
              <div>
                <b>
                  {dates ? (
                    <>
                      {t('Selected dates', 'Période choisie')} · {dates.latest}
                    </>
                  ) : (
                    <>
                      {t('Last 30 days', '30 derniers jours')} · {dateAgo(30)} – {dateAgo(0)}
                    </>
                  )}
                </b>
                <strong>{n(a.active)}</strong>
              </div>
            </div>
          </details>
          {Number.isFinite(a.signup) && (
            <small>
              {t('New registrations', 'Inscriptions')} · {n(a.signup)}
            </small>
          )}
        </section>
        <section className={s.card}>
          <h2>
            {t('Last successful transaction', 'Dernière transaction réussie')}
            {dates && <small>{t('Current status', 'Situation actuelle')}</small>}
          </h2>
          <div className={s.stages}>
            {stages.map((row) => (
              <div key={row.stage}>
                <span>
                  {label(row.stage)}
                  <GrowthInfo term={row.stage} label={label(row.stage)} />
                </span>
                <div className={s.track}>
                  <i style={{ width: (percent(row.accounts, a.accounts) ?? 0) + '%' }} />
                </div>
                <b>{n(row.accounts)}</b>
              </div>
            ))}
          </div>
          {!stages.length && <p>{t('No matching accounts.', 'Aucun compte correspondant.')}</p>}
        </section>
      </div>
      <details className={s.card}>
        <summary>{t('How to read these numbers', 'Interpréter ces chiffres')}</summary>
        {dates ? (
          <p>
            {t(
              'Activity uses transaction creation dates. Activation follows signups in this range for seven full days, even after the end date.',
              'L’activité utilise la date de création des transactions. L’activation suit les inscrits de la période pendant sept jours complets, même après la date de fin.'
            )}
          </p>
        ) : (
          <>
            <p>
              {t(
                'Active accounts completed a product transaction in the last 30 days. Repeat activity requires two different UTC dates. Retained accounts were active in both 30-day periods.',
                'Les comptes actifs ont réussi une transaction sur 30 jours. L’activité récurrente exige deux dates UTC distinctes. Les comptes fidélisés étaient actifs sur les deux périodes.'
              )}
            </p>
            <p>
              {t(
                'Activation counts first successes within a week for accounts registered 7 to 37 days ago. Transactions use creation time and current status. Merchant automation can count. Admin transactions are excluded.',
                'L’activation compte les premières réussites en une semaine des inscrits depuis 7 à 37 jours. Les transactions utilisent la date de création et le statut actuel. Les automatismes marchands peuvent compter. Les opérations administratives sont exclues.'
              )}
            </p>
          </>
        )}
        <small>{date(asOf)}</small>
      </details>
    </div>
  );
}

export function Retention({ cohorts }) {
  const { t, month, n, rate } = useGrowth();
  const headers = [
    t('Signups', 'Inscriptions'),
    t('First 7 days', '7 premiers jours'),
    t('Days 30–59', 'Jours 30–59'),
    t('Days 60–89', 'Jours 60–89')
  ];
  return (
    <section className={s.card}>
      <div>
        <h2>{t('Retention by signup month', 'Fidélisation par mois d’inscription')}</h2>
        <p>
          {t(
            'Darker means more activity. Blank cells need more time.',
            'Plus la couleur est intense, plus la part active est élevée. Les cases vides manquent de recul.'
          )}
        </p>
      </div>
      {cohorts.length ? (
        <table className={s.heat}>
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cohorts.map((row) => (
              <tr key={row.cohort}>
                <th scope="row">
                  {month(row.cohort)}
                  <small>{n(row.signups)}</small>
                </th>
                {cohortWindows.map(([top, bottom]) => {
                  const pct = percent(row[top], row[bottom]);
                  return pct == null ? (
                    <td key={top} />
                  ) : (
                    <td key={top} style={{ '--density': 6 + pct * 0.53 + '%' }}>
                      <b>{rate(row[top], row[bottom])}</b>
                      <small>
                        {n(row[top])} / {n(row[bottom])}
                      </small>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>{t('No signup cohorts.', 'Aucune cohorte.')}</p>
      )}
    </section>
  );
}

export function Products({ report, showMarkets, setShowMarkets }) {
  const { t, n, locale, action } = useGrowth();
  const usd = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', currencyDisplay: 'code' });
  const dates = report.period && weekRanges(null, locale, report.period);
  const product = t('Product', 'Produit'),
    country = t('Market', 'Marché');
  return (
    <section className={s.card}>
      <div className={s.between}>
        <h2>
          {showMarkets ? t('Activity by country', 'Activité par pays') : t('Product use', 'Utilisation des produits')} ·{' '}
          {dates?.latest || t('Last 30 days', '30 derniers jours')}
        </h2>
        <div className={s.segment}>
          <button aria-pressed={!showMarkets} onClick={() => setShowMarkets(false)}>
            {t('Products', 'Produits')}
          </button>
          <button aria-pressed={showMarkets} onClick={() => setShowMarkets(true)}>
            {t('Markets', 'Marchés')}
          </button>
        </div>
      </div>
      {showMarkets ? (
        <Rankings
          key="markets"
          labels={[t('Active', 'Actifs'), t('Active on 2+ days', 'Actifs au moins 2 jours')]}
          rows={report.markets.map((row) => ({
            label: row.country || t('Unknown', 'Inconnu'),
            values: [row.active, row.repeat_active]
          }))}
        />
      ) : (
        <Rankings
          key="products"
          labels={
            dates
              ? [dates.latest, dates.prior]
              : [t('Users now', 'Utilisateurs actuels'), t('Previous 30 days', '30 jours précédents')]
          }
          rows={report.products.map((row) => ({ label: action(row.action), values: [row.users, row.previous_users] }))}
        />
      )}
      <details key={showMarkets ? 'countries' : 'items'} open={!(showMarkets ? report.markets : report.products).length}>
        <summary>
          {showMarkets
            ? t('All market metrics', 'Tous les indicateurs par marché')
            : t('All product metrics and USD volumes', 'Tous les indicateurs et volumes en USD')}
        </summary>
        {showMarkets ? (
          <Table
            caption={country}
            headers={[
              country,
              t('Accounts', 'Comptes'),
              t('Active', 'Actifs'),
              t('Active on 2+ days', 'Actifs au moins 2 jours'),
              t('Became inactive', 'Devenus inactifs')
            ]}
            rows={report.markets.map((row) => [
              row.country || t('Unknown', 'Inconnu'),
              n(row.accounts),
              n(row.active),
              n(row.repeat_active),
              n(row.lapsed)
            ])}
          />
        ) : (
          <>
            <p>
              {t(
                'Keep volumes separate. A deposit and a purchase can use the same funds.',
                'Gardez les volumes séparés. Un dépôt et un achat peuvent utiliser les mêmes fonds.'
              )}
            </p>
            <Table
              caption={product}
              headers={[
                product,
                report.period ? t('Users', 'Utilisateurs') : t('Users now', 'Utilisateurs actuels'),
                dates?.prior || t('Previous 30 days', '30 jours précédents'),
                t('Both periods', 'Les deux périodes'),
                t('Became inactive', 'Devenus inactifs'),
                t('Successful transactions', 'Transactions réussies'),
                t('Failed transactions', 'Transactions échouées'),
                t('Recorded volume', 'Volume enregistré')
              ]}
              rows={report.products.map((r) => [
                action(r.action),
                ...['users', 'previous_users', 'retained', 'lapsed', 'completed', 'failed'].map((k) => n(r[k])),
                <span key="usd">
                  {r.principal_usd == null ? '—' : usd.format(r.principal_usd)}
                  <small>
                    {n(r.missing_usd)} {t('missing USD', 'sans montant USD')}
                  </small>
                </span>
              ])}
            />
            <small>
              {t(
                'Revenue is measured separately. Volume uses the positive historical USD amount, then the USD reference, then the original USD principal. Missing amounts are excluded.',
                'Le chiffre d’affaires est mesuré séparément. Le volume utilise le montant historique positif en USD, puis la référence USD, puis le principal initial en USD. Les montants inconnus sont exclus.'
              )}
            </small>
          </>
        )}
      </details>
    </section>
  );
}

function canPreview(idea, catalog, filter) {
  return (
    catalog?.signals.includes(idea.filterSignal) &&
    !filter?.excludeSignals?.includes(idea.filterSignal) &&
    (catalog.filters?.includes('signals') ?? true)
  );
}

export function Opportunities({ ideas, onSelect, catalog, filter, onExample, total }) {
  const { t, n, label, rate } = useGrowth();
  const examples = audienceExamples(catalog, t);
  return (
    <div className={s.stack}>
      <section className={s.card}>
        <div className={s.between}>
          <h2>{t('Campaign ideas', 'Idées de campagne')}</h2>
          <small>{t('Groups can overlap', 'Les groupes peuvent se chevaucher')}</small>
        </div>
        {!ideas.length && <p>{t('No suggestions for this selection.', 'Aucune suggestion pour cette sélection.')}</p>}
        {ideas.map((idea) => {
          const disabled = !canPreview(idea, catalog, filter);
          return (
            <article className={s.opportunity} key={idea.code}>
              <div>
                <h3>
                  {label(idea.filterSignal)}
                  <GrowthInfo term={idea.filterSignal} label={label(idea.filterSignal)} />
                </h3>
                <div className={s.row}>
                  <strong>{n(idea.accounts)}</strong>
                  <small>{rate(idea.accounts, total)}</small>
                </div>
                <div className={s.track}>
                  <i style={{ width: Math.min(100, percent(idea.accounts, total) ?? 0) + '%' }} />
                </div>
              </div>
              <div>
                <b>{idea.investigation}</b>
                <small>
                  {t('Measure', 'Mesure')} · {idea.measure}
                </small>
              </div>
              <div className={s.row}>
                <button className="btn-neutral btn-sm" disabled={disabled} onClick={() => onSelect(idea.filterSignal, true)}>
                  {t('Investigate', 'Examiner')}
                </button>
                <button className={s.link} disabled={disabled} onClick={() => onSelect(idea.filterSignal)}>
                  {t('Preview audience', 'Voir l’audience')} →
                </button>
              </div>
              {filter.excludeSignals?.includes(idea.filterSignal) && (
                <small>{t('Excluded by your filters', 'Exclu par vos filtres')}</small>
              )}
            </article>
          );
        })}
      </section>
      {examples.length > 0 && (
        <section className={s.card}>
          <div className={s.between}>
            <h2>{t('Start from a goal', 'Partir d’un objectif')}</h2>
            <small>{t('Edit an example before applying', 'Modifiez un exemple avant de l’appliquer')}</small>
          </div>
          <div className={s.examples}>
            {examples.map((example) => (
              <button type="button" className={s.choice} key={example.id} onClick={() => onExample(example)}>
                <b>
                  {example.title} <span aria-hidden>→</span>
                </b>
                <small>{example.description}</small>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
