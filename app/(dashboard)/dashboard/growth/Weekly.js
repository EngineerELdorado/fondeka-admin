import { useState } from 'react';
import { GrowthInfo } from './GrowthInfo';
import { ReportFacts } from './ReportFacts';
import {
  recoveryComplete,
  attemptTotals,
  narrowRows,
  reasons,
  routeFields,
  routeValue,
  situations,
  weekRanges
} from '@/lib/growth-diagnostics';
import { useGrowth, Table } from './shared';
import { Bar, Evidence, Rate, RouteName, useEvidence } from './Evidence';
import s from './growth.module.css';
import d from './diagnostics.module.css';
import { ChartIcon, ChartTitle, Measure } from './GrowthCharts';
import c from './charts.module.css';

function WeeklyMetrics({ routes, complete, filterReason }) {
  const { t, n } = useGrowth();
  const { title, ratio, fraction } = useEvidence();
  const a = attemptTotals(routes);
  const breakdown = reasons.filter((key) => a[key] > 0).sort((aKey, bKey) => a[bKey] - a[aKey]);
  const missing = reasons.some((key) => a[key] == null);
  const current = t('Current period', 'Période étudiée');
  const previous = t('Prior period', 'Période précédente');
  return (
    <div className={c.decisions}>
      <section className={s.card}>
        <div className={s.between}>
          <ChartTitle kind="attempts">{t('First transaction attempts', 'Premières tentatives de transaction')}</ChartTitle>
          <small>
            {n(a.attempts)} {t('attempts', 'essais')}
          </small>
        </div>
        <div className={c.pairs}>
          <div className={c.keys}>
            <span>{current}</span>
            <span>{previous}</span>
          </div>
          {[
            [t('Failed transactions', 'Transactions échouées'), a.failed, a.prior_failed, 'coral'],
            [t('Successful transactions', 'Transactions réussies'), a.completed, a.prior_completed, 'sea']
          ].map(([label, latest, prior, tone]) => (
            <div className={c.pair} key={tone}>
              <b>{label}</b>
              {[
                [latest, a.attempts, tone, current],
                [prior, a.prior_attempts, 'slate', previous]
              ].map(([value, total, color, period]) => (
                <div key={color}>
                  <Measure value={value} total={total} tone={color} />
                  <span>
                    <span className={c.sr}>{period} </span>
                    {fraction(value, total)}
                  </span>
                  <strong>{ratio(value, total)}</strong>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className={c.followup}>
          <div>
            <small>
              {t('Pending transactions', 'Transactions en attente')}
              <GrowthInfo term="pending" label={t('Pending first attempts', 'Premiers essais en attente')} />
            </small>
            <b>{n(a.pending)}</b> · {ratio(a.pending, a.attempts)}
          </div>
          <div>
            <small>
              {t('Successful transaction within 7 days of failure', 'Transaction réussie sous 7 jours après un échec')}
              <GrowthInfo term="recovery" label={t('Success after failure', 'Réussite après un échec')} />
            </small>
            <b>{fraction(a.prior_recovered_7d, a.prior_failed)}</b> ·{' '}
            {complete ? ratio(a.prior_recovered_7d, a.prior_failed) : t('Still observing', 'Observation en cours')}
            <small>
              {t('Prior failures', 'Échecs précédents')} · {n(a.prior_recovery_unknown)} {t('unknown', 'inconnus')}
            </small>
          </div>
        </div>
      </section>
      <section className={s.card}>
        <div className={s.between}>
          <ChartTitle kind="reasons">{t('Failure reasons', 'Motifs d’échec')}</ChartTitle>
          <small>
            {n(a.failed)} {t('failures', 'échecs')}
          </small>
        </div>
        {breakdown.length > 0 && (
          <div className={c.reasonList}>
            {breakdown.map((key) => (
              <a
                key={key}
                href="#weekly-routes"
                onClick={() => filterReason(key)}
                aria-label={t('Show routes', 'Voir les circuits') + ' · ' + title(key) + ' · ' + n(a[key])}
              >
                <span>{title(key)}</span>
                <Measure value={a[key]} total={a[breakdown[0]]} tone={key === 'unclassified' ? 'slate' : 'coral'} />
                <b>{n(a[key])}</b>
                <ChartIcon kind="arrow" />
              </a>
            ))}
          </div>
        )}
        {missing ? (
          <small>{t('Some reason counts are unavailable.', 'Certains motifs ne sont pas disponibles.')}</small>
        ) : (
          !breakdown.length && (
            <p className={s.empty}>
              {a.failed
                ? t('No reasons recorded.', 'Aucun motif enregistré.')
                : t('No failed first attempts.', 'Aucun premier essai échoué.')}
            </p>
          )
        )}
        {breakdown.length > 0 && (
          <small>
            {t('Choose a reason to filter routes.', 'Filtrez les circuits par motif.')}
            <GrowthInfo term="failureReasons" label={t('Failure reasons', 'Motifs d’échec')} />
          </small>
        )}
      </section>
    </div>
  );
}

function AccountHistory({ data }) {
  const { t, n } = useGrowth();
  const { title } = useEvidence();
  return (
    <section className={s.card}>
      <div className={s.between}>
        <h2>{t('Account history', 'Historique des comptes')}</h2>
        <small>{t('Lifetime', 'Depuis l’inscription')}</small>
      </div>
      <div className={d.history}>
        {situations.map((key) => (
          <div key={key}>
            <span>
              {title(key)}
              <GrowthInfo term={key} label={title(key)} />
            </span>
            <Bar
              value={data[key]}
              total={data.accounts}
              tone={key === 'unresolved_before_success' ? 'pending' : key === 'failed_without_success' ? 'failed' : null}
            />
            <b>{n(data[key])}</b>
          </div>
        ))}
      </div>
      <div className={d.separate}>
        <div className={s.between}>
          <b>{title('previously_regular_now_inactive')}</b>
          <b>{n(data.previously_regular_now_inactive)}</b>
        </div>
        <small>
          {t(
            'Also counted above · 4+ successes to none over two 30-day periods.',
            'Déjà comptés · De 4 réussites ou plus à zéro sur deux périodes de 30 jours.'
          )}
        </small>
      </div>
      <small>
        {n(data.successes)} {t('successful transactions', 'transactions réussies')} · {n(data.undated_successes)}{' '}
        {t('undated', 'sans date fiable')}
      </small>
    </section>
  );
}

function PageControls({ offset, setOffset, size, total }) {
  const { t, n } = useGrowth();
  if (total <= size) return null;
  return (
    <div className={s.between}>
      <small>
        {n(offset + 1)}–{n(Math.min(offset + size, total))} / {n(total)}
      </small>
      <div className={s.row}>
        <button type="button" className="btn-neutral btn-sm" disabled={!offset} onClick={() => setOffset(offset - size)}>
          {t('Previous', 'Précédent')}
        </button>
        <button
          type="button"
          className="btn-neutral btn-sm"
          disabled={offset + size >= total}
          onClick={() => setOffset(offset + size)}
        >
          {t('Next', 'Suivant')}
        </button>
      </div>
    </div>
  );
}

function LocalFilters({ rows, values, change, habit }) {
  const { t } = useGrowth();
  const { title, field } = useEvidence();
  const fields = habit ? routeFields.slice(0, 3) : [...routeFields, 'reason'];
  const count = Object.values(values).filter(Boolean).length;
  return (
    <details className={d.localFilters}>
      <summary>
        {habit ? t('Filter products', 'Filtrer les produits') : t('Filter routes', 'Filtrer les circuits')}
        {count > 0 && <span className={s.tally}>{count}</span>}
      </summary>
      <div className={s.fields}>
        {fields.map((key) => {
          const options = key === 'reason' ? reasons : [...new Set(rows.map((row) => routeValue(row[key])))].sort();
          return (
            <label key={key}>
              {title(key)}
              <select value={values[key] || ''} onChange={(event) => change({ ...values, [key]: event.target.value })}>
                <option value="">{t('All', 'Tous')}</option>
                {options.map((code) => (
                  <option key={code} value={code}>
                    {key === 'reason' ? title(code) : field(key, code)}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
      {count > 0 && (
        <button className={s.link} type="button" onClick={() => change({})}>
          {t('Clear selection', 'Effacer la sélection')}
        </button>
      )}
    </details>
  );
}

function RouteList({ routes, inspect, values, change, offset, setOffset }) {
  const { t, n } = useGrowth();
  const { title } = useEvidence();
  const size = 4;
  const rows = narrowRows(routes, values).sort((a, b) => b.failed - a.failed || b.attempts - a.attempts);
  return (
    <section id="weekly-routes" tabIndex={-1} className={s.card}>
      <div className={s.between}>
        <h2>{t('First attempts by route', 'Premiers essais par circuit')}</h2>
        <small>
          {n(rows.length)} {rows.length === 1 ? t('route', 'circuit') : t('routes', 'circuits')}
        </small>
      </div>
      {values.reason && (
        <div>
          <button
            className="btn-neutral btn-sm"
            onClick={() => {
              change({ ...values, reason: '' });
              setOffset(0);
            }}
          >
            {title(values.reason)} ×
          </button>
        </div>
      )}
      <LocalFilters
        rows={routes}
        values={values}
        change={(next) => {
          change(next);
          setOffset(0);
        }}
      />
      {rows.length ? (
        <div className={d.routes}>
          <div className={d.routeLabels}>
            <small>{t('Product & operator', 'Produit et opérateur')}</small>
            <small>{t('Failed transactions', 'Transactions échouées')}</small>
            <small>{t('Prior failures', 'Échecs précédents')}</small>
            <small>{t('Pending transactions', 'Transactions en attente')}</small>
          </div>
          {rows.slice(offset, offset + size).map((row, i) => {
            const reason =
              values.reason ||
              reasons.reduce((best, key) => (row[key] > 0 && (!best || row[key] > row[best]) ? key : best), null);
            return (
              <button className={d.route} type="button" key={i} onClick={() => inspect({ type: 'route', row })}>
                <div>
                  <RouteName row={row} />
                  {reason && (
                    <small className={d.reason}>
                      {title(reason)} · {n(row[reason])}
                    </small>
                  )}
                </div>
                <div>
                  <small>{t('Failed transactions', 'Transactions échouées')}</small>
                  <Rate value={row.failed} base={row.attempts} tone="failed" />
                </div>
                <div>
                  <small>{t('Prior failures', 'Échecs précédents')}</small>
                  <Rate value={row.prior_failed} base={row.prior_attempts} />
                </div>
                <div>
                  <small>{t('Pending transactions', 'Transactions en attente')}</small>
                  <b>{n(row.pending)}</b>
                </div>
                <span aria-hidden="true">→</span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className={s.empty}>{t('No matching routes.', 'Aucun circuit correspondant.')}</p>
      )}
      <PageControls {...{ offset, setOffset, size, total: rows.length }} />
    </section>
  );
}

function Queue({ items, inspect, period }) {
  const { t, n } = useGrowth();
  const { title, field } = useEvidence();
  const [owner, setOwner] = useState('');
  const [offset, setOffset] = useState(0);
  const owners = [...new Set(items.map((item) => item.owner))];
  const size = 4;
  const rows = items.filter((item) => !owner || item.owner === owner);
  // A large number of route issues should not bury the open support cases.
  const supportIndex = rows.findIndex((item) => item.kind === 'UNRESOLVED_BEFORE_SUCCESS');
  if (supportIndex >= size) rows.splice(1, 0, rows.splice(supportIndex, 1)[0]);
  return (
    <section className={s.card} id="weekly-actions">
      <div className={s.between}>
        <div>
          <h2>
            {period
              ? t('What should we investigate?', 'Que faut-il examiner ?')
              : t('What should we do this week?', 'Que faire cette semaine ?')}
          </h2>
          <small>
            {t(
              'Suggested owners · Counts overlap · No assignments or contact lists',
              'Responsables suggérés · Groupes non exclusifs · Aucune affectation ni liste de contacts'
            )}
          </small>
        </div>
        <select
          aria-label={t('Owner', 'Responsable')}
          className={s.inline}
          value={owner}
          onChange={(e) => {
            setOwner(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">{t('All teams', 'Toutes les équipes')}</option>
          {owners.map((code) => (
            <option key={code} value={code}>
              {title(code)}
            </option>
          ))}
        </select>
      </div>
      {!rows.length && <p>{t('No suggested actions for this group.', 'Aucune action suggérée pour ce groupe.')}</p>}
      {rows.slice(offset, offset + size).map((item, i) => {
        const row = item.evidence;
        const type = item.kind === 'PRODUCT_OVERDUE' ? 'habit' : typeof row === 'object' && row ? 'route' : 'situation';
        return (
          <article className={d.queue} key={i}>
            <div>
              <span className={d.team}>{title(item.owner)}</span>
              <b>
                {n(item.affectedAccounts)} {t('accounts', 'comptes')}
              </b>
              <small>
                {title(item.kind)}
                {type === 'situation' && <GrowthInfo term={item.kind.toLowerCase()} label={title(item.kind)} />}
              </small>
            </div>
            <div>
              {type !== 'situation' && (
                <b>
                  {field('action', row.action)} · {field('country', row.country)} ·{' '}
                  {type === 'habit'
                    ? field('biller', row.biller)
                    : field('operator', row.operator) + ' / ' + field('payment_provider', row.payment_provider)}
                </b>
              )}
              <div>{item.nextStep}</div>
              <details>
                <summary>{t('Uncertainty', 'Incertitude')}</summary>
                <small>{item.unknown}</small>
              </details>
            </div>
            <button className={s.link} type="button" onClick={() => inspect({ type, row, item })}>
              {t('View evidence', 'Voir les données')} →
            </button>
          </article>
        );
      })}
      <PageControls {...{ offset, setOffset, size, total: rows.length }} />
    </section>
  );
}

function Habits({ habits, inspect }) {
  const { t, n } = useGrowth();
  const [values, setValues] = useState({});
  const [offset, setOffset] = useState(0);
  const size = 6;
  const rows = narrowRows(habits, values).sort((a, b) => b.overdue - a.overdue);
  return (
    <section className={s.card} id="weekly-habits">
      <div>
        <h2>{t('Which products need attention?', 'Quels produits surveiller ?')}</h2>
        <small>
          {t(
            'A product can be overdue while the account is active elsewhere.',
            'Un client peut tarder à revenir sur un produit tout en restant actif ailleurs.'
          )}
        </small>
      </div>
      <LocalFilters
        rows={habits}
        values={values}
        habit
        change={(next) => {
          setValues(next);
          setOffset(0);
        }}
      />
      <Table
        caption={t('Product habits', 'Habitudes par produit')}
        headers={[
          t('Product', 'Produit'),
          t('Window (days)', 'Délai (jours)'),
          t('Median gap (days)', 'Médiane (jours)'),
          t('Returned by end', 'De retour à temps'),
          t('Overdue', 'En retard'),
          t('Of those, active elsewhere', 'Dont actifs ailleurs'),
          t('Details', 'Détails')
        ]}
        rows={rows.slice(offset, offset + size).map((row) => [
          <RouteName key="name" row={row} habit />,
          n(row.from_day) + '–' + n(row.through_day),
          n(row.observed_median_gap_days, 1),
          <Rate key="returned" value={row.returned_by_end} base={row.mature} />,
          n(row.overdue),
          n(row.overdue_active_elsewhere),
          <button type="button" key="details" className={s.link} onClick={() => inspect({ type: 'habit', row })}>
            {t('Details', 'Détails')} →
          </button>
        ])}
      />
      <PageControls {...{ offset, setOffset, size, total: rows.length }} />
    </section>
  );
}

export function Weekly({ data, filtered }) {
  const { t, n, locale } = useGrowth();
  const [selection, inspect] = useState(null);
  const [filters, setFilters] = useState({});
  const [offset, setOffset] = useState(0);
  function filterReason(reason) {
    setFilters((current) => ({ ...current, reason }));
    setOffset(0);
  }
  const { latest, prior, boundary } = weekRanges(data.weekEndExclusive, locale, data.period);
  const complete = recoveryComplete(data.period, data.asOf);
  return (
    <div className={d.weekly}>
      <div className={s.between}>
        <div>
          <h2>{t('Where are customers getting stuck?', 'Où les clients rencontrent-ils des difficultés ?')}</h2>
          <small>
            {n(data.situations.accounts)} {filtered ? t('selected accounts', 'comptes sélectionnés') : t('accounts', 'comptes')}{' '}
            · {latest} {t('vs', 'contre')} {prior} UTC
          </small>
        </div>
        <div className={s.row}>
          <a href="#weekly-actions">
            {data.period ? t('Actions', 'Actions') : t('Weekly actions', 'Actions')} · {n(data.queue.length)} ↓
          </a>
          <a href="#weekly-habits">{t('Product habits', 'Habitudes')} ↓</a>
        </div>
      </div>
      <WeeklyMetrics routes={data.firstAttempts} complete={complete} filterReason={filterReason} />
      <div className={d.investigation}>
        <RouteList
          offset={offset}
          setOffset={setOffset}
          routes={data.firstAttempts}
          inspect={inspect}
          values={filters}
          change={setFilters}
        />
        <AccountHistory data={data.situations} />
      </div>
      <details className={s.card}>
        <summary>
          {data.period ? (
            t('History up to, excluding', 'Historique avant le')
          ) : (
            <>
              {t('How to read this week', 'Comprendre cette semaine')} · {t('Before Monday', 'Avant le lundi')}
            </>
          )}{' '}
          <time dateTime={data.weekEndExclusive}>{boundary} UTC</time>
        </summary>
        <ReportFacts
          asOf={data.asOf}
          basis={
            data.timing === 'ATTEMPT_CREATED_AND_COMPLETED_RECEIPT_UTC'
              ? t('Attempt creation and receipt time (UTC)', 'Création de la tentative et date du reçu (UTC)')
              : t('Unknown', 'Inconnue')
          }
          days={7}
          observation={
            data.period
              ? complete
                ? t('Prior period complete', 'Période précédente complète')
                : t('Still observing', 'Observation en cours')
              : t(
                  'Recovery · Prior week complete, latest still observing',
                  'Reprise · Semaine précédente complète, dernière en cours'
                )
          }
        />

        <p>
          {t(
            'Each account contributes its first recorded attempt per product. Retries and abandoned forms are excluded. Pending comes before failed in account history. Recovery tracks the same product on any route for 168 hours.',
            'Chaque compte contribue sa première tentative enregistrée par produit. Les nouveaux essais et les formulaires abandonnés sont exclus. Un dossier ouvert prime sur un échec. La reprise est suivie sur tous les circuits du produit pendant 168 heures.'
          )}
        </p>
        <p>
          {data.timing === 'ATTEMPT_CREATED_AND_COMPLETED_RECEIPT_UTC'
            ? t(
                'Filters select accounts before their full history is examined. Company reports and filters use creation time. First attempts use creation time and successful payments use observed receipt dates in UTC. Edited receipts can change timing.',
                'Les filtres sélectionnent les comptes avant analyse de leur historique. Les rapports d’entreprise, les filtres et les tentatives utilisent la date de création. Les paiements réussis utilisent les dates UTC des reçus, qui peuvent changer.'
              )
            : t(
                'Check the timing method before comparing with the company report.',
                'Vérifiez la méthode de datation avant de comparer au rapport de l’entreprise.'
              )}
        </p>
        <p>
          {t(
            'Prior regulars had at least four dated successes in the previous 30 days, none in the last 30 and no undated successes.',
            'Les anciens habitués ont au moins quatre réussites datées sur les 30 jours précédents, aucune sur les 30 derniers et aucune réussite non datée.'
          )}
        </p>
      </details>
      <Queue items={data.queue} inspect={inspect} period={data.period} />
      <Habits habits={data.habits} inspect={inspect} />
      {selection && (
        <Evidence
          selection={selection}
          period={data.period}
          complete={complete}
          weekEnd={data.weekEndExclusive}
          close={() => inspect(null)}
        />
      )}
    </div>
  );
}
