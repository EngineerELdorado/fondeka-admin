import { useState, useCallback } from 'react';
import { cohortBounds, isJourneyReport, journeyParams, windowState, shiftDay } from '@/lib/growth-journeys';
import { useGrowth, useRead, growth } from './shared';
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
      return report;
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
  if (week && week !== 'complete') {
    dates = { start: week, end: shiftDay(week, 6) };
  } else if (week === 'complete') {
    const weeks = rows.map((row) => row.week_start).sort();
    dates = weeks.length ? { start: weeks[0], end: shiftDay(weeks.at(-1), 6) } : {};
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

function JourneyCard({ kind, countries, billers, showReport, period, setPeriod }) {
  const { t, locale } = useGrowth();
  const backtest = kind === 'backtest';
  const [values, setValues] = useState({ country: '', ...period, biller: '' });
  const [params, setParams] = useState(backtest ? null : period);
  const [error, setError] = useState('');
  const { data, error: unavailable, retry } = useJourney(kind, params);
  const busy = params && !data && !unavailable;
  const facts = (rows, week) => <JourneyFacts {...{ kind, params, rows, week }} report={data} />;
  const names = new Intl.DisplayNames([locale], { type: 'region' });
  function bind(key) {
    return {
      value: values[key],
      onChange: (e) => {
        setValues({ ...values, [key]: e.target.value });
        setError('');
        setParams(null);
      }
    };
  }
  function apply(event) {
    event.preventDefault();
    if (busy) return;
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
        <label>
          {t('Market code', 'Code du marché')}
          <input
            required={backtest}
            autoComplete="off"
            maxLength={2}
            placeholder={backtest ? 'CD' : t('All markets', 'Tous les pays')}
            list="journey-countries"
            {...bind('country')}
          />
        </label>
        <datalist id="journey-countries">
          {countries.map((code) => (
            <option key={code} value={code}>
              {names.of(code)}
            </option>
          ))}
        </datalist>
        {backtest ? (
          <>
            <label>
              {t('Biller code', 'Code du facturier')}
              <input required autoComplete="off" list="journey-billers" placeholder="SOCODEE" {...bind('biller')} />
            </label>
            <datalist id="journey-billers">
              {billers.map((code) => (
                <option key={code} value={code} />
              ))}
            </datalist>
          </>
        ) : (
          <label>
            {t('Cohort period', 'Période des cohortes')}
            <select {...bind('weeks')}>
              {Array.from({ length: 12 }, (_, i) => (
                <option value={i + 1} key={i}>
                  {i + 1} {i ? t('weeks', 'semaines') : t('week', 'semaine')}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="btn-primary" type="submit" disabled={!!busy}>
          {backtest ? t('Compare timing', 'Comparer les dates') : t('Apply', 'Appliquer')}
        </button>
        <small>
          {backtest
            ? t('Historical comparison only. No reminders sent.', 'Comparaison historique uniquement. Aucun rappel envoyé.')
            : t('Journey filters are independent of the company report.', 'Filtres indépendants du rapport de l’entreprise.')}
        </small>
      </form>
      {(!data?.rows.length || backtest) && facts()}
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">{t('Loading the journey…', 'Chargement du parcours…')}</p>}
      {unavailable && (
        <div role="status" className={s.between}>
          <b>
            {[400, 422].includes(unavailable.status)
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
          <VersionCoverage rows={data.rows} facts={facts} />
        ) : kind === 'funding' ? (
          <Funding rows={data.rows} facts={facts} />
        ) : (
          <Signups rows={data.rows} facts={facts} />
        ))}
    </section>
  );
}

export function Journeys({ catalog, markets, billers, showReport }) {
  const { t } = useGrowth();
  const [kind, setKind] = useState('funding');
  const [period, setPeriod] = useState({ weeks: 8 });
  const countries = [...new Set([...(catalog?.markets || []), ...(markets || []).map((row) => row.country)])].filter((code) =>
    /^[A-Z]{2}$/.test(code)
  );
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
      <JourneyCard key={kind} {...{ kind, countries, billers, showReport, period, setPeriod }} />
    </div>
  );
}
