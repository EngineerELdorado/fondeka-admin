import { checkPeriod } from '@/lib/growth-diagnostics';
import { useState, useCallback, useMemo } from 'react';
import { cohortBounds, isJourneyReport, journeyParams, windowState, shiftDay } from '@/lib/growth-journeys';
import { useGrowth, useRead, growth } from './shared';
import { ReportPickers } from './ReportPickers';
import { ReportFacts } from './ReportFacts';
import { Funding, Signups, Timing } from './JourneyCharts';
import { VersionCoverage } from './VersionCoverage';
import s from './growth.module.css';
import j from './journeys.module.css';

const requests = {
  funding: growth.fundingJourney,
  signups: growth.signupJourney,
  versions: growth.signupVersions,
  backtest: growth.billReminderBacktest
};

export function useJourney(kind, params) {
  const load = useCallback(
    async (signal) => {
      const report = await requests[kind](params, signal);
      if (!isJourneyReport(kind, report)) throw Error('Invalid journey data');
      return checkPeriod(report, params.period);
    },
    [kind, params]
  );
  return useRead(params ? load : null);
}

export function JourneyFacts({ report, params, kind, rows = report?.rows, week }) {
  const { t } = useGrowth();
  const bases = {
    FIRST_WALLET_FUNDING_ATTEMPT_AND_COMPLETED_RECEIPT_UTC: t(
      'First funding record and estimated completion from receipts (UTC)',
      'Première recharge et réussite estimée à partir du reçu (UTC)'
    ),
    SIGNUP_SERVER_OBSERVATION_AND_COMPLETED_RECEIPT_UTC: t(
      'Signup, server-recorded steps and estimated completion from receipts (UTC)',
      'Inscription, étapes observées par le serveur et réussite estimée à partir du reçu (UTC)'
    ),
    SIGNUP_FIRST_ACCOUNT_RESPONSE_AND_COMPLETED_RECEIPT_UTC: t(
      'Signup, first account response, app steps and estimated receipt dates (UTC)',
      'Inscription, première réponse du compte, étapes et dates estimées des reçus (UTC)'
    ),
    RECONSTRUCTED_COMPLETED_RECEIPT_DAYS_UTC: t(
      'Payment days reconstructed from receipts (UTC)',
      'Jours de paiement reconstitués à partir des reçus (UTC)'
    )
  };
  const state = {
    complete: t('Yes', 'Oui'),
    mixed: t('Some still observing', 'Certaines en cours'),
    observing: t('Still observing', 'Observation en cours'),
    empty: report ? t('No cohorts', 'Aucune cohorte') : '—'
  };
  const backtest = kind === 'backtest';
  let dates = !report
    ? {}
    : backtest
      ? { start: report.rows[0]?.anchor_from, end: report.rows[0]?.anchor_before, exclusive: true }
      : cohortBounds(report.asOf, params.weeks);
  if (report?.period && !backtest) dates = { start: report.period.from, end: report.period.through };
  if (week && week !== 'complete') {
    dates = { start: week, end: shiftDay(week, 6) };
  } else if (week === 'complete') {
    const weeks = rows.map((row) => row.week_start).sort();
    dates = weeks.length ? { start: weeks[0], end: shiftDay(weeks.at(-1), 6) } : {};
  }
  if (report?.period && dates.start && !backtest) {
    if (dates.start < report.period.from) dates.start = report.period.from;
    if (dates.end > report.period.through) dates.end = report.period.through;
  }
  return (
    <ReportFacts
      asOf={report?.asOf}
      basis={report ? bases[report.timeBasis] || t('Unknown', 'Inconnue') : '—'}
      days={report?.observationDays}
      observation={state[windowState(rows)]}
      {...dates}
    />
  );
}

function JourneyCard({ kind, catalog, markets, showReport, range, period, setPeriod }) {
  const { t } = useGrowth();
  const backtest = kind === 'backtest';
  const [values, setValues] = useState({ country: '', ...period, biller: '' });
  const [selection, setParams] = useState(backtest ? null : period);
  const lastAnchor = shiftDay(new Date().toISOString(), -61);
  const tooRecent = backtest && range?.through > lastAnchor;
  const params = useMemo(
    () => (selection && !tooRecent ? { ...selection, period: range } : null),
    [selection, range, tooRecent]
  );
  const [error, setError] = useState('');
  const { data, error: unavailable, retry } = useJourney(kind, params);
  const busy = params && !data && !unavailable;
  const facts = (rows, week) => <JourneyFacts {...{ kind, params, rows, week }} report={data} />;
  function change(patch) {
    setValues({ ...values, ...patch });
    setError('');
    setParams(null);
  }
  function apply(event) {
    event.preventDefault();
    if (busy || tooRecent) return;
    try {
      const next = journeyParams(kind, values, t);
      setParams(next);
      if (!backtest) setPeriod(next);
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <section className={s.card}>
      <form className={j.form} onSubmit={apply}>
        <ReportPickers
          country={values.country}
          biller={backtest ? values.biller : undefined}
          {...{ catalog, markets, change }}
        />
        {!backtest && !range && (
          <label>
            {t('Cohort period', 'Période des cohortes')}
            <select value={values.weeks} onChange={(event) => change({ weeks: event.target.value })}>
              {Array.from({ length: 12 }, (_, i) => (
                <option value={i + 1} key={i}>
                  {i + 1} {i ? t('weeks', 'semaines') : t('week', 'semaine')}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          className="btn-primary"
          type="submit"
          aria-describedby="journey-guidance"
          disabled={!!busy || tooRecent || (backtest && !values.biller)}
        >
          {backtest ? t('Compare timing', 'Comparer les dates') : t('Apply', 'Appliquer')}
        </button>
        <small id="journey-guidance" role="status">
          {tooRecent ? (
            <b>
              {t(
                'Allow 60 days for follow-up. Choose an end date on or before ',
                'Prévoyez 60 jours de suivi. Choisissez une date de fin au plus tard le '
              )}
              {lastAnchor} UTC.
            </b>
          ) : backtest ? (
            t('Historical comparison only. No reminders sent.', 'Comparaison historique uniquement. Aucun rappel envoyé.')
          ) : range ? (
            t(
              'These dates select the starting event. Follow-up lasts seven days.',
              'Ces dates sélectionnent l’événement initial. Le suivi dure sept jours.'
            )
          ) : (
            t('Journey filters are independent of the company report.', 'Filtres indépendants du rapport de l’entreprise.')
          )}
        </small>
      </form>
      {(!data?.rows.length || backtest) && facts()}
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">{t('Loading the journey…', 'Chargement du parcours…')}</p>}
      {unavailable && (
        <div role="status" className={s.between}>
          <b>
            {unavailable.code === 'PERIOD_UNSUPPORTED'
              ? t(
                  'Custom dates unavailable. Choose default dates.',
                  'Dates personnalisées indisponibles. Choisissez les dates par défaut.'
                )
              : [400, 422].includes(unavailable.status)
                ? t('Check your market and selection.', 'Vérifiez le marché et la sélection.')
                : t('This journey is unavailable.', 'Ce parcours est indisponible.')}
          </b>
          <div className={s.row}>
            <button className={s.link} onClick={showReport}>
              {t('Company report', 'Rapport de l’entreprise')} →
            </button>
            <button className="btn-neutral btn-sm" onClick={retry}>
              {t('Retry', 'Réessayer')}
            </button>
          </div>
        </div>
      )}
      {data &&
        (!data.rows.length ? (
          <p role="status" className={s.empty}>
            {t('No matching records.', 'Aucun enregistrement correspondant.')}
          </p>
        ) : backtest ? (
          <Timing rows={data.rows} params={params} />
        ) : kind === 'versions' ? (
          <VersionCoverage rows={data.rows} facts={facts} period={range} />
        ) : kind === 'funding' ? (
          <Funding rows={data.rows} facts={facts} period={range} />
        ) : (
          <Signups rows={data.rows} facts={facts} period={range} />
        ))}
    </section>
  );
}

export function Journeys({ catalog, markets, showReport, range }) {
  const { t } = useGrowth();
  const [kind, setKind] = useState('funding');
  const [period, setPeriod] = useState({ weeks: 8 });
  const cards = [
    [
      'funding',
      t('First wallet funding', 'Première recharge'),
      t('First attempt and later deposits', 'Premières recharges et suivantes')
    ],
    [
      'signups',
      t('First week after signup', 'Première semaine après inscription'),
      t('Activation and app steps', 'Activation et étapes')
    ],
    [
      'versions',
      t('Mobile Money coverage by app version', 'Couverture Mobile Money par version de l’application'),
      t('Event coverage', 'Couverture des événements')
    ],
    ['backtest', t('Bill reminder timing', 'Calendrier des rappels'), t('Personal vs 30 days', 'Personnalisé ou 30 jours')]
  ];
  return (
    <div className={s.stack}>
      <div className={j.choices} role="group" aria-label={t('Journeys', 'Parcours')}>
        {cards.map(([id, name, description]) => (
          <button className={s.choice} key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>
            <b>{name}</b>
            <small>{description}</small>
          </button>
        ))}
      </div>
      <JourneyCard key={kind} {...{ kind, catalog, markets, showReport, range, period, setPeriod }} />
    </div>
  );
}
