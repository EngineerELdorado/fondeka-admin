import { useMemo, useState } from 'react';
import { congoFunding, decisionCohort, fundingTargets, signupSummary, versionGroups, mobileSteps } from '@/lib/growth-journeys';
import { Dialog, useGrowth } from './shared';
import { useEvidence } from './Evidence';
import { GrowthInfo } from './GrowthInfo';
import { JourneyFacts, useJourney } from './Journeys';
import { Funding, Signups } from './JourneyCharts';
import { VersionCoverage, VersionName } from './VersionCoverage';
import s from './growth.module.css';
import { BreakdownRing, ChartIcon, ChartTitle, Measure, SignupFlow, StackedCounts } from './GrowthCharts';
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

function DecisionEvidence({ kind, params, countries, signup, funding, versions, close }) {
  const { t } = useGrowth();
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

function MobileMoney({ steps, versions, cohort }) {
  const { t, n } = useGrowth();
  const { fraction, ratio } = useEvidence();
  const labels = [t('Selected', 'Choisi'), t('Viewed summary', 'Récapitulatif vu'), t('Submitted', 'Envoi confirmé')];
  const releases = versionGroups(cohort.mature).sort((a, b) => b.signups - a.signups);
  return (
    <div className={c.investigation}>
      <b>{t('Mobile Money · observed app steps', 'Mobile Money · étapes observées')}</b>
      {steps ? (
        <div className={c.steps}>
          {mobileSteps.map((key, index) => (
            <div key={key}>
              <small>{labels[index]}</small>
              <b>{n(steps[key])}</b>
              <Measure value={steps[key]} total={steps.mobile_money_selected} />
            </div>
          ))}
        </div>
      ) : (
        <small>{t('Not measured', 'Non mesuré')}</small>
      )}
      <small>
        {t(
          'First Mobile Money transactions with all steps recorded',
          'Premières transactions Mobile Money avec parcours complet'
        )}
        {releases.length > 3 && t(' · 3 largest groups by signups', ' · 3 groupes avec le plus d’inscriptions')}
      </small>
      {releases.length ? (
        releases.slice(0, 3).map((row) => (
          <div className={c.release} key={row.version}>
            <VersionName row={row} />
            <span>{fraction(row.mobile_money_first_with_submission, row.mobile_money_first_records)}</span>
            <b>{ratio(row.mobile_money_first_with_submission, row.mobile_money_first_records)}</b>
          </div>
        ))
      ) : (
        <JourneyStatus query={versions} cohort={cohort} />
      )}
      <small>
        {t(
          'Check app coverage before investigating missing steps.',
          'Vérifiez la couverture de l’application avant d’interpréter les étapes manquantes.'
        )}
      </small>
    </div>
  );
}

function firstAttemptItems({ succeeded_first: funded, statuses }, t) {
  const items = [
    { key: 'funded', label: t('Funded', 'Réussite'), value: funded, tone: 'sea' },
    { key: 'failed', label: t('Failed', 'Échec'), value: statuses.FAILED, tone: 'coral' }
  ];
  if (statuses.PENDING)
    items.push({ key: 'pending', label: t('Pending', 'En attente'), value: statuses.PENDING, tone: 'gold' });
  if (statuses.CANCELED)
    items.push({ key: 'canceled', label: t('Canceled', 'Annulation'), value: statuses.CANCELED, tone: 'slate' });
  if (statuses.REFUNDED)
    items.push({ key: 'refunded', label: t('Refunded', 'Remboursement'), value: statuses.REFUNDED, tone: 'violet' });
  // A completion needs a dated receipt inside the seven-day window to count as first-attempt funding.
  if (funded != null && statuses.COMPLETED > funded)
    items.push({
      key: 'unverified',
      label: t('Late or undated', 'Hors délai ou sans date'),
      value: statuses.COMPLETED - funded,
      tone: 'sky'
    });
  return items;
}

export function FundingRoutes({ rows }) {
  const { t, n } = useGrowth();
  const { fraction, ratio } = useEvidence();
  const routes = congoFunding(rows);
  return (
    <div className={routes.length > 1 ? c.investigation + ' ' + c.routes : c.investigation}>
      <b>{t('DR Congo · first funding attempts', 'RD Congo · premières tentatives de recharge')}</b>
      {routes.length > 0 ? (
        routes.map(({ operator, provider, all, failed }) => (
          <div key={operator + provider}>
            <div className={s.between}>
              <b>
                {operator} · {provider || t('Unknown provider', 'Prestataire inconnu')}
              </b>
              <small>
                {n(all.accounts)} {t('accounts', 'comptes')}
              </small>
            </div>
            <StackedCounts
              items={firstAttemptItems(all, t)}
              total={all.accounts}
              formatValue={(value) => (value == null ? '—' : `${n(value)} (${ratio(value, all.accounts)})`)}
            />
            {failed.accounts > 0 && (
              <small>
                {t('After failure', 'Après échec')} · {fraction(failed.recovered, failed.accounts)}{' '}
                {t('funded in 7 days', 'rechargés sous 7 jours')} ·{' '}
                {n(failed.no_success_7d)} {t('unfunded', 'sans recharge')} · {n(failed.pending)} {t('pending', 'en attente')} ·{' '}
                {n(failed.timing_unknown)} {t('undated', 'sans date')} · {n(failed.provider_timeout)}{' '}
                {t('timeouts', 'délais dépassés')}
              </small>
            )}
          </div>
        ))
      ) : (
        <small>{t('No matching Airtel or Orange routes.', 'Aucun circuit Airtel ou Orange correspondant.')}</small>
      )}
      <small>
        {t(
          'Check Airtel failure volume and Orange confirmation timeouts.',
          'Vérifiez le volume d’échecs Airtel et les délais de confirmation Orange.'
        )}
      </small>
    </div>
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
        {t('Funded within seven days after a failed first attempt', 'Recharge réussie sous sept jours après un premier échec')} ·{' '}
        {n(failed.accounts)}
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
  const versions = useJourney('versions', params);
  const releases = decisionCohort(versions.data?.rows || [], countries);
  const includesCongo = !countries.length || countries.includes('CD');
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
                  {t(
                    'First successful use within seven days of signup',
                    'Première transaction réussie dans les sept jours après inscription'
                  )}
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
                  {t('No transaction attempted', 'Aucune tentative de transaction')} <b>{n(customers.no_attempt_7d)}</b>
                </span>
                <span>
                  {t('App coverage', 'Couverture de l’application')} <b>{ratio(customers.instrumented, customers.signups)}</b>
                  <GrowthInfo term="coverage" label={t('App coverage', 'Couverture de l’application')} />
                </span>
              </div>
              <MobileMoney steps={customers.steps} versions={versions} cohort={releases} />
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
              {includesCongo && <FundingRoutes rows={attempts.mature} />}
            </>
          ) : (
            <JourneyStatus query={funding} cohort={attempts} />
          )}
          {attempts.selected.length > 0 && (
            <footer>{link('funding', t('Inspect funding routes', 'Examiner les circuits'))}</footer>
          )}
        </article>
      </div>
      {includesCongo && targets && (
        <small className={c.advisory}>
          <b>{t('DR Congo · promotion guidance', 'RD Congo · recommandation')}</b>{' '}
          {t(
            'Hold only promotions that lead back to Airtel or Orange wallet funding until Operations verifies each flow. Other promotions and support continue.',
            'Suspendez uniquement les promotions qui renvoient à la recharge Airtel ou Orange, jusqu’à validation de chaque parcours par les opérations. Les autres promotions et l’assistance continuent.'
          )}
        </small>
      )}
      {(signup.data || funding.data) && (
        <details className={c.notes}>
          <summary>{t('Cohort dates and definitions', 'Dates et définitions des cohortes')}</summary>
          {signup.data && (
            <div>
              <b>
                {t('First successful use within seven days of signup', 'Première réussite dans les sept jours après inscription')}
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
          {versions.data && (
            <div>
              <b>{t('Mobile Money coverage by app version', 'Couverture Mobile Money par version')}</b>
              <JourneyFacts
                report={versions.data}
                params={params}
                kind="versions"
                rows={releases.mature.length ? releases.mature : releases.selected}
                week={releases.mature.length ? 'complete' : ''}
              />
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
      {detail && (
        <DecisionEvidence kind={detail} {...{ params, countries, signup, funding, versions }} close={() => open(null)} />
      )}
    </section>
  );
}
