import { cohortWindows, percent } from '@/lib/growth';
import { useGrowth, Table } from './shared';
import s from './growth.module.css';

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
  const current = data.find((row) => row.partial);
  const max = Math.max(1, ...complete.map((row) => Number(row[key])));
  const partial = t('Month to date', 'Mois en cours');
  const title = t('Monthly trends', 'Tendances mensuelles');
  return (
    <section className={s.card}>
      <div className={s.between}>
        <h2>{title}</h2>
        {historyLength}
      </div>
      <label className={s.period}>
        {t('Show', 'Afficher')}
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
      {current && (
        <div className={s.mtd}>
          <span>
            {month(current.month)} · {partial}
          </span>
          <strong>
            {n(current[key])} {metrics[key].toLowerCase()}
          </strong>
        </div>
      )}
      {complete.length > 0 && (
        <div className={s.chart} role="list" aria-label={metrics[key]}>
          {complete.map((row) => (
            <div key={row.month} role="listitem" className={s.column}>
              <strong>{n(row[key])}</strong>
              <div>
                <span style={{ height: (100 * row[key]) / max + '%' }} />
              </div>
              <span>{month(row.month)}</span>
            </div>
          ))}
        </div>
      )}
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

export function Overview({ report, filtered, historyLength, trendMetric, setTrendMetric }) {
  const { t, n, rate, label, date, locale } = useGrowth();
  const { totals: a, stages, monthly, asOf } = report;
  const delta = a.net_active_change;
  const count = n(Math.abs(delta));
  const difference =
    delta === 0
      ? t('No change', 'Aucune variation')
      : delta > 0
        ? t(`${count} more`, `${count} de plus`)
        : t(`${count} fewer`, `${count} de moins`);
  const dateAgo = (days) =>
    new Date(Date.parse(asOf) - days * 86400000).toLocaleDateString(locale, {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC'
    });
  const changes = [
    [t('First successful transaction', 'Première transaction réussie'), a.first_success, '+'],
    [t('Returned after 30+ days away', 'De retour après au moins 30 jours'), a.returned, '+'],
    [t('Became inactive', 'Devenus inactifs'), a.lapsed, '−']
  ];
  const metrics = [
    [
      t('Active in both periods', 'Actifs sur les deux périodes'),
      a.retained,
      a.previous_active,
      t('previously active accounts stayed active', 'comptes actifs précédemment le sont restés')
    ],
    [
      t('Active on multiple days', 'Actifs plusieurs jours'),
      a.repeat,
      a.active,
      t('active accounts used Fondeka on at least two days', 'comptes actifs ont utilisé Fondeka au moins deux jours')
    ],
    [
      t('First success within 7 days', 'Première réussite en 7 jours'),
      a.activated_7d,
      a.matured,
      t(
        'eligible new accounts completed a transaction in their first week',
        'nouveaux comptes éligibles ont réussi une transaction la première semaine'
      )
    ]
  ];
  return (
    <div className={s.stack}>
      <section className={s.card}>
        <div className={s.summary}>
          <div>
            <h2>
              {filtered
                ? t('Active accounts in this group', 'Comptes actifs de ce groupe')
                : t('Active accounts', 'Comptes actifs')}
            </h2>
            <p>
              {t(
                'At least one successful transaction in the last 30 days.',
                'Au moins une transaction réussie sur les 30 derniers jours.'
              )}
            </p>
            <div className={s.headline}>
              <strong>{n(a.active)}</strong>
              <span data-negative={delta < 0}>
                {difference}
                {a.previous_active > 0 && delta !== 0 ? ' (' + rate(Math.abs(delta), a.previous_active) + ')' : ''}
              </span>
            </div>
            <small>
              {a.accounts > 0
                ? t(
                    `${rate(a.active, a.accounts)} of ${n(a.accounts)} accounts`,
                    `${rate(a.active, a.accounts)} des ${n(a.accounts)} comptes`
                  )
                : t('No accounts match this selection.', 'Aucun compte ne correspond à la sélection.')}
            </small>
          </div>
          <div className={s.comparison}>
            <div className={s.between}>
              <h3>{t('What changed?', 'Qu’est-ce qui a changé ?')}</h3>
            </div>
            <div className={s.between}>
              <span>
                {t('Previous 30 days', '30 jours précédents')} · {dateAgo(60)} – {dateAgo(30)}
              </span>
              <strong>{n(a.previous_active)}</strong>
            </div>
            {changes.map(([name, value, sign]) => (
              <div key={name} className={s.between}>
                <span>{name}</span>
                <b data-negative={sign === '−' && value > 0}>
                  {value > 0 ? sign : ''}
                  {n(value)}
                </b>
              </div>
            ))}
            <div className={s.between}>
              <b>
                {t('Last 30 days', '30 derniers jours')} · {dateAgo(30)} – {dateAgo(0)}
              </b>
              <strong>{n(a.active)}</strong>
            </div>
          </div>
        </div>
        <div className={s.insights}>
          {metrics.map(([title, value, base, detail]) => (
            <div key={title}>
              <b>{title}</b>
              <strong>{rate(value, base)}</strong>
              <small>
                {base > 0 ? (
                  <>
                    {n(value)} {t('of', 'sur')} {n(base)} {detail}.
                  </>
                ) : (
                  t('No eligible accounts yet.', 'Aucun compte éligible pour le moment.')
                )}
              </small>
            </div>
          ))}
        </div>
      </section>
      <div className={s.split}>
        <Trends data={monthly} historyLength={historyLength} metric={trendMetric} setMetric={setTrendMetric} />
        <section className={s.card}>
          <h2>{t('Last successful transaction', 'Dernière transaction réussie')}</h2>
          {stages.map((row) => (
            <div key={row.stage} className={s.stage}>
              <div className={s.between}>
                <span>{label(row.stage)}</span>
                <b>{n(row.accounts)}</b>
              </div>
              <meter min={0} max={Math.max(1, a.accounts)} value={row.accounts} aria-label={label(row.stage)} />
            </div>
          ))}
          {!stages.length && <p>{t('No matching accounts.', 'Aucun compte correspondant.')}</p>}
        </section>
      </div>
      <details className={s.card}>
        <summary>{t('How to read these numbers', 'Interpréter ces chiffres')}</summary>
        <p>
          {t(
            'The two 30-day periods meet at the same UTC time. Returning accounts had a successful transaction before the previous period, none during it and at least one in the last 30 days. Accounts that became inactive had a success only in the previous period.',
            'Les deux périodes de 30 jours se rejoignent à la même heure UTC. Les comptes de retour avaient déjà réussi une transaction avant la période précédente, aucune pendant celle-ci et au moins une ces 30 derniers jours. Les comptes devenus inactifs ont réussi une transaction sur la période précédente uniquement.'
          )}
        </p>
        <p>
          {t(
            'Repeat use requires two UTC dates. Seven-day activation covers signups 7 to 37 days before the cutoff with a full week to convert. The partial month is still in progress.',
            'La récurrence exige deux dates UTC. L’activation à sept jours couvre les inscriptions datant de 7 à 37 jours avec une semaine complète de recul. Le mois partiel est encore en cours.'
          )}
        </p>
        <p>
          {t(
            'Counts use current completion status and creation time, excluding admin operations. Reversals can revise history. One person can have several accounts. Automated activity and merchant calls can count without a login.',
            'Les opérations sont comptées selon leur état actuel et leur date de création, hors opérations administratives. Les annulations peuvent modifier l’historique. Une personne peut avoir plusieurs comptes. Les automatismes et appels marchands peuvent compter sans connexion.'
          )}
        </p>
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
            'Read across each signup month. Darker cells mean a larger share completed a transaction. Each fraction includes only accounts old enough to finish that period. Blank cells need more time.',
            'Lisez chaque ligne de gauche à droite. Plus la couleur est intense, plus la part de comptes ayant réussi une transaction est élevée. Seuls les comptes assez anciens sont comptés. Une case vide indique un recul insuffisant.'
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
  const product = t('Product', 'Produit'),
    country = t('Market', 'Marché');
  return (
    <section className={s.card}>
      <div className={s.between}>
        <h2>
          {showMarkets ? t('Activity by country', 'Activité par pays') : t('Product use', 'Utilisation des produits')} ·{' '}
          {t('Last 30 days', '30 derniers jours')}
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
              'Compare users with the previous 30 days. Each product shows the value of its transactions. Adding these amounts can count the same money twice, for example when a deposit pays for airtime.',
              'Comparez les utilisateurs aux 30 jours précédents. Chaque produit indique le montant de ses transactions. Les additionner risque de compter deux fois le même argent, par exemple si un dépôt sert à acheter du crédit.'
            )}
          </p>
          <Table
            caption={product}
            headers={[
              product,
              t('Users now', 'Utilisateurs actuels'),
              t('Previous 30 days', '30 jours précédents'),
              t('Both periods', 'Les deux périodes'),
              t('Became inactive', 'Devenus inactifs'),
              t('Completed', 'Réussites'),
              t('Failed', 'Échecs'),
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
    </section>
  );
}

export function Opportunities({ ideas, onSelect, catalog }) {
  const { t, n, label } = useGrowth();
  return (
    <section className={s.card}>
      <div>
        <h2>{t('Opportunities', 'Opportunités')}</h2>
        <p>
          {t(
            'These patterns suggest what to investigate. They cannot establish a cause. Preview narrows the current audience without contacting anyone.',
            'Ces tendances suggèrent des pistes à étudier sans établir de cause. L’aperçu affine l’audience actuelle sans contacter personne.'
          )}
        </p>
      </div>
      {!ideas.length && (
        <p className={s.empty}>{t('No suggestions for this selection.', 'Aucune suggestion pour cette sélection.')}</p>
      )}
      {ideas.map((idea) => (
        <article key={idea.code} className={s.opportunity}>
          <div>
            <strong>{n(idea.accounts)}</strong>
            <small>{label(idea.filterSignal)}</small>
          </div>
          <div>
            <h3>{idea.investigation}</h3>
            <p>
              {t('Measure', 'Mesure')} · {idea.measure}
            </p>
          </div>
          <button
            className="btn-neutral"
            disabled={!catalog?.signals.includes(idea.filterSignal)}
            onClick={() => onSelect(idea.filterSignal)}
          >
            {t('Preview audience', 'Voir l’audience')} →
          </button>
        </article>
      ))}
    </section>
  );
}
