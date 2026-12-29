import { useState } from 'react';
import {
  firstResults,
  fundingOutcomes,
  providerSignals,
  followUp,
  signupFunnel,
  fundingSteps,
  mobileSteps,
  timingOutcomes,
  fundingSummary,
  fundingGroups,
  signupSummary,
  shiftDay
} from '@/lib/growth-journeys';
import { SignupFlow, StackedCounts } from './GrowthCharts';
import { SocodeeHold } from './SocodeeHold';
import { Table, useGrowth, Dialog } from './shared';
import { Bar, Rate, useEvidence } from './Evidence';
import s from './growth.module.css';
import j from './journeys.module.css';

const names = {
  FAILED: ['Failed', 'Échec'],
  COMPLETED: ['Completed', 'Réussite'],
  CANCELED: ['Canceled', 'Annulé'],
  REFUNDED: ['Refunded', 'Remboursé'],
  PENDING: ['Pending', 'En attente'],
  succeeded_first: ['Succeeded first', 'Réussite initiale'],
  recovered_same_route: ['Recovered on same route', 'Reprise sur le même circuit'],
  recovered_other_route: ['Recovered on another route', 'Reprise sur un autre circuit'],
  recovered_unknown_route: ['Recovered, route unknown', 'Reprise, circuit inconnu'],
  no_success_7d: ['No success in 7 days', 'Aucune réussite en 7 jours'],
  pending: ['Pending without success', 'En attente sans réussite'],
  timing_unknown: ['Timing unknown', 'Date incertaine'],
  in_follow_up: ['In follow-up', 'Suivi en cours'],
  any_pending: ['Any open record', 'Au moins un dossier en cours'],
  attempted_again: ['Accounts with another record', 'Comptes avec une autre transaction'],
  attempted_again_within_10m: ['Another record within 10 min', 'Autre transaction sous 10 min'],
  additional_records: ['Additional transactions', 'Transactions supplémentaires'],
  explicit_decline: ['Explicit decline', 'Refus explicite'],
  not_approved: ['Not approved', 'Non approuvé'],
  provider_timeout: ['Provider timeout', 'Délai dépassé'],
  balance_signal: ['Balance signal', 'Signal de solde'],
  other_provider_signal: ['Other response', 'Autre réponse'],
  no_provider_signal: ['No provider evidence', 'Sans donnée du prestataire'],
  attempted: ['Attempted a transaction', 'Ont tenté une transaction'],
  activated: ['Completed a transaction', 'Ont réussi une transaction'],
  no_attempt_7d: ['No transaction attempted in 7 days', 'Aucune tentative de transaction en 7 jours'],
  home: ['Home viewed', 'Accueil vu'],
  selected: ['Service selected', 'Service choisi'],
  started: ['Service flow started', 'Parcours démarré'],
  confirmation_viewed: ['Confirmation viewed', 'Confirmation vue'],
  confirmation_submitted: ['Confirmation submitted', 'Confirmation envoyée'],
  explicit_exit: ['Explicit exit', 'Sortie explicite'],
  home_no_selection: ['Home without selection', 'Accueil sans sélection'],
  funding_selected: ['Funding selected', 'Recharge choisie'],
  funding_started: ['Funding started', 'Recharge démarrée'],
  first_record_mobile_money: ['First record via Mobile Money', 'Première transaction via Mobile Money'],
  first_record_funded: ['First record funded', 'Première recharge réussie'],
  funding_submitted: ['Funding submitted', 'Recharge envoyée'],
  funding_selection_no_attempt: ['Selected without attempt', 'Choix sans tentative'],
  mobile_money_selected: ['Mobile Money selected', 'Mobile Money choisi'],
  mobile_money_then_viewed: ['Then viewed summary', 'Puis récapitulatif vu'],
  mobile_money_then_submitted: ['Then submitted', 'Puis confirmation envoyée'],
  already_paid: ['Already paid', 'Déjà payé'],
  same_day_unknown_order: ['Same day, order unknown', 'Même jour, ordre inconnu'],
  shortly_before: ['Paid 1–3 days later', 'Paiement 1 à 3 jours après'],
  too_early: ['Paid more than 3 days later', 'Paiement plus de 3 jours après'],
  no_payment_by_day_60: ['No payment by day 60', 'Aucun paiement au jour 60']
};

export function Counts({ keys, values, total }) {
  const { t, n } = useGrowth();
  return (
    <div className={j.counts}>
      {keys.map((key) => (
        <div key={key}>
          <span>{t(...names[key])}</span>
          {total != null && <Bar value={values[key]} total={total} tone={key === 'pending' ? 'pending' : null} />}
          <b>{n(values[key])}</b>
        </div>
      ))}
    </div>
  );
}

export function Completion({ complete }) {
  const { t } = useGrowth();
  return (
    <span className={j.badge} data-open={!complete}>
      {complete ? t('Complete', 'Terminée') : t('Still observing', 'Observation en cours')}
    </span>
  );
}

function Summary({ items, complete }) {
  const { t } = useGrowth();
  return (
    <div>
      <div className={j.stats}>
        {items.map(([name, value, detail]) => (
          <div key={name}>
            <small>{name}</small>
            <strong>{value}</strong>
            {detail && <small>{detail}</small>}
          </div>
        ))}
      </div>
      {!complete && (
        <small className={j.provisional}>
          {t('Provisional counts · Still observing', 'Chiffres provisoires · Observation en cours')}
        </small>
      )}
    </div>
  );
}

export function useCohorts(rows, initialWeek = '', period) {
  const { t, locale } = useGrowth();
  const [week, choose] = useState(initialWeek);
  const dates = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const range = (day) => {
    const end = shiftDay(day, 6);
    return dates.formatRange(
      new Date(day < period?.from ? period.from : day),
      new Date(end > period?.through ? period.through : end)
    );
  };
  const weeks = [...new Set(rows.map((row) => row.week_start))].sort().reverse();
  const selected = rows.filter(
    (row) => !week || (week === 'complete' ? row.observation_window_complete : row.week_start === week)
  );
  const select = (
    <label>
      {t('Cohorts', 'Cohortes')}
      <select value={week} onChange={(event) => choose(event.target.value)}>
        <option value="">{t('All weeks', 'Toutes les semaines')}</option>
        <option value="complete">{t('Complete windows only', 'Observations terminées')}</option>
        {weeks.map((day) => (
          <option key={day} value={day}>
            {range(day)}
          </option>
        ))}
      </select>
    </label>
  );
  return { selected, select, range, week };
}

export function Breakdown({ rows, caption, headers, cells, detail }) {
  const { t, n } = useGrowth();
  const [page, setPage] = useState(0);
  const [current, open] = useState(null);
  const size = 8;
  const pages = Math.ceil(rows.length / size);
  return (
    <>
      <div className={s.between}>
        <h3>
          {caption} · {n(rows.length)}
        </h3>
        {pages > 1 && (
          <div className={s.row}>
            <button type="button" className="btn-neutral btn-sm" disabled={!page} onClick={() => setPage(page - 1)}>
              {t('Previous', 'Précédent')}
            </button>
            <small>
              {page + 1} / {pages}
            </small>
            <button type="button" className="btn-neutral btn-sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
              {t('Next', 'Suivant')}
            </button>
          </div>
        )}
      </div>
      <Table
        caption={caption}
        headers={[...headers, t('Details', 'Détails')]}
        rows={rows.slice(page * size, (page + 1) * size).map((row) => [
          ...cells(row),
          <button type="button" key="details" className={s.link} onClick={() => open(row)}>
            {t('Inspect', 'Examiner')} →
          </button>
        ])}
      />
      {current && (
        <Dialog heading={caption} close={() => open(null)}>
          {detail(current)}
        </Dialog>
      )}
    </>
  );
}

const fundingColors = {
  succeeded_first: 'pine',
  recovered_same_route: 'sea',
  recovered_other_route: 'sky',
  recovered_unknown_route: 'violet',
  no_success_7d: 'coral',
  pending: 'gold',
  timing_unknown: 'slate',
  in_follow_up: 'sea-light'
};

function FundingStats({ summary: a, failedOnly }) {
  const { n, t } = useGrowth();
  const { ratio, fraction } = useEvidence();
  const failed = a.statuses.FAILED;
  return (
    <>
      {failedOnly && (
        <h3>
          {t(
            'Funded within seven days after a failed first attempt',
            'Recharge réussie sous sept jours après un premier échec'
          )}
        </h3>
      )}
      <Summary
        complete={a.complete}
        items={[
          [failedOnly ? t('First failures', 'Échecs initiaux') : t('Accounts', 'Comptes'), n(a.accounts)],
          [
            t('Funded later', 'Recharge ultérieure'),
            failedOnly && a.complete ? ratio(a.recovered, a.accounts) : n(a.recovered),
            failedOnly && a.complete ? fraction(a.recovered, a.accounts) : null
          ],
          [t('No success in 7 days', 'Aucune réussite en 7 jours'), n(a.no_success_7d)],
          [t('Timing unknown', 'Date incertaine'), n(a.timing_unknown)]
        ]}
      />
      <div className={j.columns}>
        <div>
          <h3>{t('Funding outcomes', 'Résultats de recharge')}</h3>
          <StackedCounts
            total={a.accounts}
            items={fundingOutcomes.map((key) => ({ key, label: t(...names[key]), tone: fundingColors[key], value: a[key] }))}
          />
        </div>
        <div>
          <h3>{t('Further activity', 'Activité ultérieure')}</h3>
          <Counts keys={followUp} values={a} />
          <small>
            {t(
              'Later records can reflect a different need. Open records can overlap a success.',
              'Une transaction ultérieure peut répondre à un autre besoin. Un dossier ouvert peut coexister avec une réussite.'
            )}
          </small>
          {failed > 0 && (
            <details>
              <summary>
                {t('Provider evidence', 'Données prestataire')} · {n(failed)} {t('first failures', 'échecs initiaux')}
              </summary>
              <Counts keys={providerSignals} values={a} total={failed} />
              <small>
                {t(
                  'These categories use provider responses only. A timeout or missing approval cannot prove abandonment.',
                  'Seules les réponses des prestataires sont classées. Un défaut d’approbation ou un délai dépassé ne prouve pas un abandon.'
                )}
              </small>
            </details>
          )}
        </div>
      </div>
    </>
  );
}

export function Funding({ rows, facts, decision = false, period }) {
  const { t, n } = useGrowth();
  const { selected, select, range, week } = useCohorts(rows, decision ? 'complete' : '', period);
  const [result, setResult] = useState('');
  const all = fundingSummary(selected);
  const visible = selected.filter((row) => !result || result === row.first_result);
  const failed = result === 'FAILED';
  const route = (row) =>
    [row.country, row.operator, row.provider]
      .map((value) => (!value || value === '--' ? t('Unknown', 'Inconnu') : value))
      .join(' · ');
  return (
    <>
      {facts(visible, week)}
      <div className={j.selectors}>
        {select}
        <div>
          <b>{t('First funding attempt', 'Première tentative de recharge')}</b>
          <div className={s.tags}>
            {['', ...firstResults].map((code) => (
              <button type="button" key={code} aria-pressed={result === code} onClick={() => setResult(code)}>
                {code ? t(...names[code]) : t('All', 'Tous')} · {n(code ? all.statuses[code] : all.accounts)}
              </button>
            ))}
          </div>
        </div>
      </div>
      {!visible.length ? (
        <p>{t('No matching records.', 'Aucun enregistrement correspondant.')}</p>
      ) : (
        <>
          <FundingStats summary={fundingSummary(visible)} failedOnly={failed} />
          <small>
            {failed
              ? t(
                  'Compare routes with similar first failure rates and volumes. Funding includes same, different and unknown routes. Matching names can hide different route IDs.',
                  'La reprise inclut les circuits identiques, différents ou inconnus. Comparez des taux et volumes proches. Les identifiants peuvent varier malgré un même nom.'
                )
              : t(
                  'Choose Failed to see who funded within seven days of a failed first attempt.',
                  'Choisissez Échec pour comparer la reprise sous 7 jours après un premier échec.'
                )}
          </small>
          <Breakdown
            key={JSON.stringify([result, week])}
            rows={fundingGroups(visible)}
            caption={t('Weekly routes', 'Circuits par semaine')}
            headers={[
              t('Week · market · operator · provider', 'Semaine · marché · opérateur · prestataire'),
              t('Window', 'Observation'),
              t('Accounts', 'Comptes'),
              ...(!result ? [t('First-attempt success', 'Réussite initiale')] : []),
              !result
                ? t('First-attempt failure', 'Échec initial')
                : failed
                  ? t('Funded later', 'Recharge ultérieure')
                  : t('Later success', 'Réussite ultérieure'),
              t('No successful funding', 'Aucune recharge réussie')
            ]}
            cells={({ row, summary: a }) => [
              <div key="route">
                {range(row.week_start)}
                <small>{route(row)}</small>
              </div>,
              <Completion key="status" complete={a.complete} />,
              n(a.accounts),
              ...(!result
                ? [a.complete ? <Rate key="funded" value={a.succeeded_first} base={a.accounts} /> : n(a.succeeded_first)]
                : []),
              !result ? (
                <Rate key="first" value={a.statuses.FAILED} base={a.accounts} />
              ) : failed && a.recoveryRate != null ? (
                <Rate key="rate" value={a.recovered} base={a.accounts} />
              ) : (
                n(a.recovered)
              ),
              a.complete && failed ? <Rate key="missed" value={a.no_success_7d} base={a.accounts} /> : n(a.no_success_7d)
            ]}
            detail={({ row, summary }) => (
              <>
                <div className={s.between}>
                  <b>
                    {range(row.week_start)} · {route(row)}
                  </b>
                  <Completion complete={summary.complete} />
                </div>
                <div className={s.tags}>
                  {firstResults
                    .filter((code) => summary.statuses[code] > 0)
                    .map((code) => (
                      <span key={code}>
                        {t(...names[code])} · {n(summary.statuses[code])}
                      </span>
                    ))}
                </div>
                <FundingStats summary={summary} failedOnly={failed} />
              </>
            )}
          />
        </>
      )}
    </>
  );
}

function SignupStats({ summary: a }) {
  const { n, t } = useGrowth();
  return (
    <>
      <div className={j.signup}>
        <SignupFlow summary={a} complete={a.complete} />
        <div className={j.signupRates}>
          {a.complete ? (
            <div>
              <small>{t('7-day activation', 'Activation en 7 jours')}</small>
              <Rate value={a.activated} base={a.signups} />
            </div>
          ) : (
            <small>{t('Provisional counts · Still observing', 'Chiffres provisoires · Observation en cours')}</small>
          )}
          <div>
            <small>{t('App coverage', 'Couverture de l’application')}</small>
            <Rate value={a.instrumented} base={a.signups} />
          </div>
        </div>
      </div>
      <div className={j.columns}>
        <div>
          <h3>{t('Transaction evidence', 'Transactions observées')}</h3>
          <Counts keys={['no_attempt_7d', 'timing_unknown', 'in_follow_up']} values={a} />
          <small>
            {t(
              'Follow-up includes everyone still within seven days, even after activation.',
              'Le suivi inclut tous les inscrits depuis moins de sept jours, même après activation.'
            )}
          </small>
        </div>
        <div>
          <h3>
            {t('Observed app steps', 'Étapes observées')} · {n(a.instrumented)}
          </h3>
          {a.steps ? (
            <Counts keys={signupFunnel} values={a.steps} total={a.instrumented} />
          ) : (
            <p>{t('Not measured', 'Non mesuré')}</p>
          )}
        </div>
      </div>
      {a.steps && (
        <details>
          <summary>{t('Funding and Mobile Money steps', 'Recharge et étapes Mobile Money')}</summary>
          <div className={j.columns}>
            <div>
              <h3>{t('Wallet funding', 'Recharge du portefeuille')}</h3>
              <Counts keys={fundingSteps} values={a.steps} />
              <h3>{t('Mobile Money', 'Mobile Money')}</h3>
              <Counts keys={mobileSteps} values={a.steps} total={a.steps.funding_selected} />
              <small>
                {t(
                  'Customers can switch methods after selecting Mobile Money. The selection cannot identify the processing operator.',
                  'Le moyen de paiement peut changer après la sélection. Celle-ci ne permet pas d’identifier l’opérateur final.'
                )}
              </small>
            </div>
            <div>
              <h3>{t('Other observations', 'Autres observations')}</h3>
              <Counts keys={['home_no_selection', 'explicit_exit']} values={a.steps} />
              <small>
                {t('An explicit exit can precede a later submission.', 'Une sortie explicite peut précéder un envoi.')}
              </small>
              <h3>{t('Observed accounts', 'Comptes observés')}</h3>
              <Counts keys={['attempted', 'activated']} values={a.steps} />
              <small>
                {t(
                  'Transactions count independently of app steps.',
                  'Les transactions sont comptées indépendamment des étapes.'
                )}
              </small>
            </div>
          </div>
        </details>
      )}
    </>
  );
}

export function Signups({ rows, facts, decision = false, period }) {
  const { t, n } = useGrowth();
  const { selected, select, range, week } = useCohorts(rows, decision ? 'complete' : '', period);
  const market = (row) => (row.country === '--' || !row.country ? t('Unknown', 'Inconnu') : row.country);
  return (
    <>
      {facts(selected, week)}
      <div className={j.selectors}>{select}</div>
      {!selected.length ? (
        <p>{t('No matching records.', 'Aucun enregistrement correspondant.')}</p>
      ) : (
        <>
          <SignupStats summary={signupSummary(selected)} />
          <Breakdown
            key={week}
            rows={selected}
            caption={t('Weekly signups', 'Inscriptions par semaine')}
            headers={[
              t('Week · market', 'Semaine · marché'),
              t('Window', 'Observation'),
              t('Signups', 'Inscriptions'),
              t(...names.attempted),
              t(...names.activated),
              t('App coverage', 'Couverture'),
              t('App steps', 'Étapes')
            ]}
            cells={(row) => [
              range(row.week_start) + ' · ' + market(row),
              <Completion key="status" complete={row.observation_window_complete} />,
              n(row.signups),
              n(row.attempted),
              row.observation_window_complete ? (
                <Rate key="activation" value={row.activated} base={row.signups} />
              ) : (
                n(row.activated)
              ),
              <Rate key="coverage" value={row.instrumented} base={row.signups} />,
              row.observed_steps == null ? t('Not measured', 'Non mesuré') : t('Measured', 'Mesuré')
            ]}
            detail={(row) => (
              <>
                <div className={s.between}>
                  <b>
                    {range(row.week_start)} · {market(row)}
                  </b>
                  <Completion complete={row.observation_window_complete} />
                </div>
                <SignupStats summary={signupSummary([row])} />
              </>
            )}
          />
        </>
      )}
    </>
  );
}

export function Timing({ rows, params }) {
  const { t, n, rate } = useGrowth();
  const personal = rows.find((row) => row.rule === 'PERSONAL');
  const fixed = rows.find((row) => row.rule === 'FIXED_30');
  const plans = [personal, fixed];
  return (
    <>
      <div className={s.between}>
        <h2>
          {params.country} · {params.biller}
        </h2>
        <small>{t('Same payment days · 21–45 day intervals', 'Mêmes dates de paiement · Intervalles de 21 à 45 jours')}</small>
      </div>
      <SocodeeHold country={params.country} biller={params.biller} />
      <Summary
        complete={plans.every((row) => row.observation_window_complete)}
        items={[
          [
            t('Historical intervals', 'Intervalles historiques'),
            n(personal.mature_intervals),
            n(personal.mature_accounts) + ' ' + t('accounts', 'comptes')
          ],
          [
            t('Matched predictions', 'Prévisions comparables'),
            n(personal.predictions),
            n(personal.accounts) + ' ' + t('accounts', 'comptes')
          ],
          [
            t('Undated payments', 'Paiements sans date'),
            n(personal.undated_records),
            t('Full biller history', 'Historique du facturier')
          ]
        ]}
      />
      <div>
        <h3>{t('When would the reminder have arrived?', 'Quand le rappel serait-il arrivé ?')}</h3>
        <small>
          {t(
            'Three days before the predicted date. Each account can contribute several payment days.',
            'Trois jours avant la date prévue. Un compte peut contribuer plusieurs dates de paiement.'
          )}
        </small>
      </div>
      <Table
        caption={t('Timing comparison', 'Comparaison des délais')}
        headers={[
          t('Outcome', 'Résultat'),
          t('Personal interval', 'Intervalle personnel'),
          t('Fixed 30 days', '30 jours fixes')
        ]}
        rows={[
          [
            t('Observation', 'Observation'),
            ...plans.map((row) => <Completion key={row.rule} complete={row.observation_window_complete} />)
          ],
          ...timingOutcomes.map((key) => [
            t(...names[key]),
            ...plans.map((row) => (
              <div className={j.comparison} key={row.rule}>
                <div className={s.between}>
                  <b>
                    {n(row[key])} / {n(row.predictions)}
                  </b>
                  {row.observation_window_complete && (
                    <small>{row.predictions ? rate(row[key], row.predictions) : t('No baseline', 'Aucune référence')}</small>
                  )}
                </div>
                <Bar value={row[key]} total={row.predictions} tone={row.rule} />
              </div>
            ))
          ])
        ]}
      />
      <div className={j.marketNote}>
        <div>
          <b>
            {t('Current French push reminder opt-ins', 'Consentements actuels aux rappels push en français')} · {params.country}
          </b>
          <small>
            {t(
              'Market-wide preferences. Use the pilot preview for current biller reach.',
              'Préférences du marché. Utilisez la simulation pour connaître la portée actuelle de ce facturier.'
            )}
          </small>
        </div>
        <strong>{n(personal.current_market_fr_push_reminder_opt_ins)}</strong>
      </div>
      <details>
        <summary>{t('How this comparison works', 'Méthode de comparaison')}</summary>
        <p>
          {t(
            'Each prediction uses one known meter and the median of up to three prior gaps. Payments on that meter are checked through day 60. Receipts, refunds and market changes can revise the history.',
            'Chaque prévision utilise un seul compteur et la médiane de trois intervalles antérieurs au maximum. Les paiements de ce compteur sont suivis jusqu’au jour 60. Les reçus, remboursements et changements de marché peuvent modifier l’historique.'
          )}
        </p>
        <p>
          {t(
            'Historical permissions and sends are excluded. Check for fresh payments before any future reminder.',
            'Les anciens consentements et envois sont exclus. Vérifiez les paiements récents avant tout futur rappel.'
          )}
        </p>
      </details>
    </>
  );
}
