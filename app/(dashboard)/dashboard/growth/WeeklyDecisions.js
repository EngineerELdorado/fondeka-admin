import { useMemo, useState } from 'react';
import { decisionCohort, fundingTargets, signupSummary } from '@/lib/growth-journeys';
import { Dialog, useGrowth } from './shared';
import { Bar, Rate, useEvidence } from './Evidence';
import { GrowthInfo } from './GrowthInfo';
import { JourneyFacts, useJourney } from './Journeys';
import { Funding, Signups, Timing } from './JourneyCharts';
import { VersionCoverage } from './VersionCoverage';
import { SocodeeHold } from './SocodeeHold';
import s from './growth.module.css';
import d from './diagnostics.module.css';

const socodee = { country: 'CD', biller: 'SOCODEE' };

function JourneyStatus({ query, cohort }) {
  const { t } = useGrowth();
  if (query.error)
    return (
      <div role="status" className={s.row}>
        <small>{t('Report unavailable', 'Rapport indisponible')}</small>
        <button className={s.link} onClick={query.retry}>
          {t('Retry', 'Réessayer')}
        </button>
      </div>
    );
  if (!query.data) return <small role="status">{t('Loading…', 'Chargement…')}</small>;
  return (
    <small role="status">
      {cohort.selected.length
        ? t('Still observing · No complete weeks yet', 'Observation en cours · Aucune semaine complète')
        : t('No matching records.', 'Aucun enregistrement correspondant.')}
    </small>
  );
}

function DecisionEvidence({ kind, params, countries, signup, funding, close }) {
  const { t } = useGrowth();
  const timing = kind === 'backtest';
  const options = timing ? socodee : params;
  const extra = useJourney(kind, timing || kind === 'versions' ? options : null);
  const query = kind === 'signups' ? signup : kind === 'funding' ? funding : extra;
  const { data } = query;
  const cohort = decisionCohort(data?.rows || [], timing ? [] : countries);
  const rows = cohort.selected;
  const facts = (visible, week) => <JourneyFacts report={data} params={options} rows={visible} kind={kind} week={week} />;
  const titles = {
    signups: t('First week after signup', 'Première semaine après inscription'),
    funding: t('First wallet funding', 'Première recharge'),
    versions: t('Mobile Money coverage by app version', 'Couverture Mobile Money par version de l’application'),
    backtest: t('SOCODEE reminder timing', 'Calendrier des rappels SOCODEE')
  };
  const Chart = { signups: Signups, funding: Funding, versions: VersionCoverage }[kind];
  return (
    <Dialog heading={titles[kind]} close={close}>
      {!timing && <b>{countries.join(' · ') || t('All markets', 'Tous les marchés')}</b>}
      {(!rows.length || timing) && facts(rows)}
      {!rows.length ? (
        <JourneyStatus {...{ query, cohort }} />
      ) : timing ? (
        <Timing rows={rows} params={options} />
      ) : (
        <Chart rows={rows} facts={facts} decision={!!cohort.mature.length} />
      )}
    </Dialog>
  );
}

function Metric({ label, value, base }) {
  return (
    <div className={d.step}>
      <div>
        <span>{label}</span>
        <Rate value={value} base={base} />
      </div>
      <Bar value={value} total={base} />
    </div>
  );
}

export function WeeklyDecisions({ filter }) {
  const { t, n, date } = useGrowth();
  const { ratio, fraction } = useEvidence();
  const [detail, open] = useState(null);
  const countries = filter.countries || [];
  const country = countries.length === 1 ? countries[0] : undefined;
  // Four full weeks include the latest week, which is still in follow-up.
  const params = useMemo(() => ({ country, weeks: 4 }), [country]);
  const signup = useJourney('signups', params);
  const funding = useJourney('funding', params);
  const registrations = decisionCohort(signup.data?.rows || [], countries);
  const attempts = decisionCohort(funding.data?.rows || [], countries);
  const customers = registrations.mature.length ? signupSummary(registrations.mature) : null;
  const targets = attempts.mature.length ? fundingTargets(attempts.mature) : null;
  const link = (kind, text) => (
    <button type="button" className={s.link} onClick={() => open(kind)}>
      {text} →
    </button>
  );
  if (signup.error && funding.error)
    return (
      <section className={s.stack}>
        <div className={s.between}>
          <h2>{t('This week’s decisions', 'Décisions de la semaine')}</h2>
          <span className={d.pause}>{t('SOCODEE on hold · Preview only', 'SOCODEE en attente · Simulation uniquement')}</span>
        </div>
        <div className={s.between} role="status">
          <small>
            {t('Signup and funding reports are unavailable.', 'Rapports d’inscription et de recharge indisponibles.')}
          </small>
          <button
            className={s.link}
            onClick={() => {
              signup.retry();
              funding.retry();
            }}
          >
            {t('Retry journeys', 'Réessayer les parcours')}
          </button>
        </div>
      </section>
    );
  return (
    <section className={s.stack} aria-labelledby="growth-decisions">
      <div className={s.between}>
        <h2 id="growth-decisions">{t('This week’s decisions', 'Décisions de la semaine')}</h2>
        <small>
          {countries.join(' · ') || t('All markets', 'Tous les marchés')} ·{' '}
          {t('Last 4 weeks · Complete windows only', '4 dernières semaines · Observations terminées')}
          {Object.keys(filter).some((key) => key !== 'countries') &&
            t(' · Other filters apply below', ' · Autres filtres appliqués plus bas')}
        </small>
      </div>
      <div className={s.card + ' ' + d.outcome}>
        <div className={d.headline}>
          <div>
            <h3>
              {t('First successful use within seven days of signup', 'Première réussite dans les sept jours après inscription')}
            </h3>
            {customers ? (
              <div className={s.row}>
                <strong>{ratio(customers.activated, customers.signups)}</strong>
                <small>
                  {fraction(customers.activated, customers.signups)} {t('signups', 'inscriptions')}
                  {' · '}
                  {registrations.weekCount} {registrations.weekCount === 1 ? t('week', 'semaine') : t('weeks', 'semaines')}
                </small>
              </div>
            ) : (
              <JourneyStatus query={signup} cohort={registrations} />
            )}
          </div>
          {customers && (
            <>
              <Metric label={t('Made an attempt', 'Ont essayé')} value={customers.attempted} base={customers.signups} />
              <Metric
                label={t('Succeeded after attempting', 'Réussite après tentative')}
                value={customers.activated}
                base={customers.attempted}
              />
            </>
          )}
        </div>
        <JourneyFacts
          report={signup.data}
          params={params}
          kind="signups"
          rows={customers ? registrations.mature : registrations.selected}
          week={customers ? 'complete' : ''}
        />
      </div>
      <div className={d.decisions}>
        <article className={s.card}>
          <div className={s.between}>
            <span className={d.team}>{t('Product', 'Produit')}</span>
            {registrations.selected.length > 0 && link('signups', t('Signup steps', 'Étapes'))}
          </div>
          <h3>{t('Before the first transaction', 'Avant la première transaction')}</h3>
          {customers && (
            <div className={d.figures}>
              <div>
                <span>{t('No recorded attempt', 'Sans tentative enregistrée')}</span>
                <b>{n(customers.no_attempt_7d)}</b>
              </div>
              <div>
                <span>
                  {t('App coverage', 'Couverture de l’application')}
                  <GrowthInfo term="coverage" label={t('App coverage', 'Couverture de l’application')} />
                </span>
                <Rate value={customers.instrumented} base={customers.signups} />
              </div>
            </div>
          )}
          <small>
            {t(
              'Check coverage by version, then trace Mobile Money from home to confirmation. If only attempts rise, inspect the next step.',
              'Vérifiez la couverture avant de suivre Mobile Money de l’accueil à la confirmation. Si seuls les essais augmentent, examinez la suite de l’envoi.'
            )}
          </small>
          <footer>{link('versions', t('Compare app versions', 'Comparer les versions'))}</footer>
        </article>
        <article className={s.card}>
          <div className={s.between}>
            <span className={d.team}>{t('Operations', 'Opérations')}</span>
            {funding.data && (
              <small>
                {t('As of', 'Données au')} · {date(funding.data.asOf)}
              </small>
            )}
          </div>
          <h3>{t('First wallet funding', 'Première recharge')}</h3>
          {targets ? (
            <div className={d.figures}>
              <div>
                <span>{t('Funded on the first attempt', 'Réussite au premier essai')}</span>
                <Rate value={targets.all.succeeded_first} base={targets.all.accounts} />
              </div>
              <div>
                <span>
                  {t(
                    'Funded within seven days after a failed first attempt',
                    'Recharge réussie sous sept jours après un premier échec'
                  )}
                </span>
                <Rate value={targets.failed.recovered} base={targets.failed.accounts} />
              </div>
              <small>
                {t('After failure', 'Après échec')} · {n(targets.failed.no_success_7d)} {t('unfunded', 'sans réussite')} ·{' '}
                {n(targets.failed.pending)} {t('pending', 'en attente')} · {n(targets.failed.timing_unknown)}{' '}
                {t('undated', 'sans date')}
              </small>
            </div>
          ) : (
            <JourneyStatus query={funding} cohort={attempts} />
          )}
          <small>
            {t(
              'Start at the first funding attempt, regardless of signup. Check timeouts and missing approvals by route.',
              'À partir du premier essai de recharge, quelle que soit l’inscription. Vérifiez les circuits en échec, les délais et les autorisations.'
            )}
          </small>
          {attempts.selected.length > 0 && (
            <footer>{link('funding', t('Inspect funding routes', 'Examiner les circuits'))}</footer>
          )}
        </article>
        <article className={s.card}>
          <div className={s.between}>
            <span className={d.team}>{t('Growth', 'Croissance')}</span>
            <span className={d.pause}>{t('On hold', 'En attente')}</span>
          </div>
          <h3>{t('SOCODEE reminders · CD', 'Rappels SOCODEE · CD')}</h3>
          <b>{t('Preview only', 'Simulation uniquement')}</b>
          <small>
            {t(
              'Check timing on fresh data, distinct reachable accounts and payment tracking for the same meter.',
              'Vérifiez les dates sur de nouvelles données, le nombre de comptes distincts joignables et le suivi du même compteur.'
            )}
          </small>
          <SocodeeHold />
          <footer>{link('backtest', t('Compare reminder timing', 'Comparer les dates de rappel'))}</footer>
        </article>
      </div>
      {detail && <DecisionEvidence kind={detail} {...{ params, countries, signup, funding }} close={() => open(null)} />}
    </section>
  );
}
