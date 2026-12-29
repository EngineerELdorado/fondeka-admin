import { useMemo, useState } from 'react';
import { decisionCohort, fundingTargets, signupSummary } from '@/lib/growth-journeys';
import { Dialog, useGrowth } from './shared';
import { useEvidence } from './Evidence';
import { GrowthInfo } from './GrowthInfo';
import { JourneyFacts, useJourney } from './Journeys';
import { Funding, Signups } from './JourneyCharts';
import { VersionCoverage } from './VersionCoverage';
import s from './growth.module.css';
import { BreakdownRing, ChartIcon, ChartTitle, SignupFlow } from './GrowthCharts';
import c from './charts.module.css';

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
  const versions = useJourney('versions', kind === 'versions' ? params : null);
  const query = { signups: signup, funding, versions }[kind];
  const { data } = query;
  const cohort = decisionCohort(data?.rows || [], countries);
  const rows = cohort.selected;
  const facts = (visible, week) => <JourneyFacts report={data} params={params} rows={visible} kind={kind} week={week} />;
  const titles = {
    signups: t('First week after signup', 'Première semaine après inscription'),
    funding: t('First wallet funding', 'Première recharge'),
    versions: t('Mobile Money coverage by app version', 'Couverture Mobile Money par version de l’application')
  };
  const Chart = { signups: Signups, funding: Funding, versions: VersionCoverage }[kind];
  return (
    <Dialog heading={titles[kind]} close={close}>
      <b>{countries.join(' · ') || t('All markets', 'Tous les marchés')}</b>
      {!rows.length ? (
        <>
          {facts(rows)}
          <JourneyStatus {...{ query, cohort }} />
        </>
      ) : (
        <Chart rows={rows} facts={facts} period={params.period} decision={!!cohort.mature.length} />
      )}
    </Dialog>
  );
}

function FundingRecovery({ failed }) {
  const { t, n } = useGrowth();
  const { ratio } = useEvidence();
  const items = [
    { key: 'funded', value: failed.recovered, label: t('Funded', 'Rechargés'), tone: 'sea' },
    { key: 'unfunded', value: failed.no_success_7d, label: t('Unfunded', 'Sans recharge'), tone: 'coral' },
    { key: 'pending', value: failed.pending, label: t('Pending', 'En attente'), tone: 'gold' },
    { key: 'unknown', value: failed.timing_unknown, label: t('Undated', 'Sans date'), tone: 'slate' }
  ];
  if (failed.in_follow_up)
    items.push({
      key: 'observing',
      value: failed.in_follow_up,
      label: t('Still observing', 'Observation en cours'),
      tone: 'sky'
    });
  return (
    <div className={c.after}>
      <b>
        {t('7 days after a failed first attempt', '7 jours après un premier échec')} · {n(failed.accounts)}
        <GrowthInfo term="fundingRecovery" label={t('Funding recovery', 'Reprise des recharges')} />
      </b>
      {failed.accounts ? (
        <BreakdownRing
          items={items}
          total={failed.accounts}
          center={ratio(failed.recovered, failed.accounts)}
          caption={items[0].label}
        />
      ) : (
        <small>{t('No baseline', 'Aucune référence')}</small>
      )}
    </div>
  );
}

export function WeeklyDecisions({ filter, period }) {
  const { t, n } = useGrowth();
  const { ratio, fraction } = useEvidence();
  const [detail, open] = useState(null);
  const countries = filter.countries || [];
  const country = countries.length === 1 ? countries[0] : undefined;
  // Four full weeks include the latest week, which is still in follow-up.
  const params = useMemo(() => ({ country, weeks: 4, period }), [country, period]);
  const signup = useJourney('signups', params);
  const funding = useJourney('funding', params);
  const registrations = decisionCohort(signup.data?.rows || [], countries);
  const attempts = decisionCohort(funding.data?.rows || [], countries);
  const customers = registrations.mature.length ? signupSummary(registrations.mature) : null;
  const targets = attempts.mature.length ? fundingTargets(attempts.mature) : null;
  const link = (kind, text) => (
    <button type="button" className={c.action} onClick={() => open(kind)}>
      {text} <ChartIcon kind="arrow" />
    </button>
  );
  if (signup.error && funding.error)
    return (
      <section className={s.stack}>
        <h2>{period ? t('Decisions', 'Décisions') : t('This week’s decisions', 'Décisions de la semaine')}</h2>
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
        <h2 id="growth-decisions">
          {period ? t('Decisions', 'Décisions') : t('This week’s decisions', 'Décisions de la semaine')}
        </h2>
        <small>
          {countries.join(' · ') || t('All markets', 'Tous les marchés')} ·{' '}
          {period
            ? t('Complete windows only', 'Observations terminées')
            : t('Last 4 weeks · Complete windows only', '4 dernières semaines · Observations terminées')}
          {Object.keys(filter).some((key) => key !== 'countries') &&
            t(' · Other filters apply below', ' · Autres filtres appliqués plus bas')}
        </small>
      </div>
      <div className={c.decisions}>
        <article className={s.card + ' ' + c.decision}>
          <div className={s.between}>
            <ChartTitle kind="signup">{t('Signup activation', 'Activation après inscription')}</ChartTitle>
            <span className={c.owner}>{t('Product', 'Produit')}</span>
          </div>
          {customers ? (
            <>
              <div className={c.headline}>
                <strong>{ratio(customers.activated, customers.signups)}</strong>
                <div>
                  {t('First success in 7 days', 'Première réussite sous 7 jours')}
                  <GrowthInfo
                    term="signupActivation"
                    label={t(
                      'First successful use within seven days of signup',
                      'Première réussite dans les sept jours après inscription'
                    )}
                  />
                  <small>
                    {fraction(customers.activated, customers.signups)} {t('signups', 'inscriptions')}
                  </small>
                </div>
              </div>
              <SignupFlow summary={customers} />
              <div className={c.support}>
                <span>
                  {t('No attempt', 'Sans essai')} <b>{n(customers.no_attempt_7d)}</b>
                </span>
                <span>
                  {t('App coverage', 'Couverture de l’application')} <b>{ratio(customers.instrumented, customers.signups)}</b>
                  <GrowthInfo term="coverage" label={t('App coverage', 'Couverture de l’application')} />
                </span>
              </div>
            </>
          ) : (
            <div>
              <small>{t('Before the first transaction', 'Avant la première transaction')}</small>
              <JourneyStatus query={signup} cohort={registrations} />
            </div>
          )}
          <footer>
            {registrations.selected.length > 0 && link('signups', t('Signup steps', 'Étapes'))}
            {link('versions', t('Compare app versions', 'Comparer les versions'))}
          </footer>
        </article>
        <article className={s.card + ' ' + c.decision}>
          <div className={s.between}>
            <ChartTitle kind="wallet">{t('First wallet funding', 'Première recharge')}</ChartTitle>
            <span className={c.owner}>{t('Operations', 'Opérations')}</span>
          </div>
          {targets ? (
            <>
              <div className={c.headline}>
                <strong>{ratio(targets.all.succeeded_first, targets.all.accounts)}</strong>
                <div>
                  {t('Funded on the first attempt', 'Réussite au premier essai')}
                  <GrowthInfo term="firstFunding" label={t('First wallet funding', 'Première recharge')} />
                  <small>
                    {fraction(targets.all.succeeded_first, targets.all.accounts)} {t('accounts', 'comptes')}
                  </small>
                </div>
              </div>
              <FundingRecovery failed={targets.failed} />
            </>
          ) : (
            <JourneyStatus query={funding} cohort={attempts} />
          )}
          {attempts.selected.length > 0 && (
            <footer>{link('funding', t('Inspect funding routes', 'Examiner les circuits'))}</footer>
          )}
        </article>
      </div>
      {(signup.data || funding.data) && (
        <details className={c.notes}>
          <summary>{t('Cohort dates and definitions', 'Dates et définitions des cohortes')}</summary>
          {signup.data && (
            <div>
              <b>
                {t(
                  'First successful use within seven days of signup',
                  'Première réussite dans les sept jours après inscription'
                )}
              </b>
              <JourneyFacts
                report={signup.data}
                params={params}
                kind="signups"
                rows={customers ? registrations.mature : registrations.selected}
                week={customers ? 'complete' : ''}
              />
              {customers && (
                <small>
                  {t('App coverage', 'Couverture de l’application')} · {fraction(customers.instrumented, customers.signups)}
                </small>
              )}
              <small>
                {t(
                  'Check coverage by app version, then trace Mobile Money from home to confirmation.',
                  'Vérifiez la couverture par version puis suivez Mobile Money de l’accueil à la confirmation.'
                )}
              </small>
            </div>
          )}
          {funding.data && (
            <div>
              <b>
                {t(
                  'Funded within seven days after a failed first attempt',
                  'Recharge réussie sous sept jours après un premier échec'
                )}
              </b>
              <JourneyFacts
                report={funding.data}
                params={params}
                kind="funding"
                rows={targets ? attempts.mature : attempts.selected}
                week={targets ? 'complete' : ''}
              />
              <small>
                {t(
                  'Start at the first funding attempt, regardless of signup. Check timeouts and missing approvals by route.',
                  'À partir du premier essai de recharge, quelle que soit l’inscription. Vérifiez les délais et les autorisations par circuit.'
                )}
              </small>
            </div>
          )}
        </details>
      )}
      {detail && <DecisionEvidence kind={detail} {...{ params, countries, signup, funding }} close={() => open(null)} />}
    </section>
  );
}
