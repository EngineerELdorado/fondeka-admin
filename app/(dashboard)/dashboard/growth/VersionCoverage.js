import { useState } from 'react';
import { versionGroups, versionSteps } from '@/lib/growth-journeys';
import { Breakdown, Completion, Counts, useCohorts } from './JourneyCharts';
import { Rate } from './Evidence';
import { useGrowth } from './shared';
import s from './growth.module.css';
import j from './journeys.module.css';

export function VersionName({ row, range }) {
  const { t } = useGrowth();
  const version =
    row.version === 'UNKNOWN'
      ? t('Unknown version', 'Version inconnue')
      : row.version === 'NO_ACCOUNT_OBSERVATION'
        ? t('No account observation', 'Aucune observation du compte')
        : row.version;
  return (
    <div>
      <b>{version}</b>
      {row.week && (
        <small>
          {range(row.week)} · {row.country === '--' || !row.country ? t('Unknown', 'Inconnu') : row.country}
        </small>
      )}
    </div>
  );
}

function VersionDetail({ row, range }) {
  const { t, n } = useGrowth();
  const measures = [
    [t('Signups', 'Inscriptions'), row.signups],
    [t('Accounts that attempted a transaction', 'Comptes ayant tenté une transaction'), row.attempted],
    [t('Accounts with a successful transaction', 'Comptes ayant réussi une transaction'), row.activated],
    [t('First Mobile Money records', 'Premières transactions Mobile Money'), row.mobile_money_first_records],
    [
      t('First Mobile Money records funded by day seven', 'Premières recharges Mobile Money réussies sous sept jours'),
      row.mobile_money_first_funded
    ],
    [t('Funded with all steps observed', 'Recharge réussie avec toutes les étapes observées'), row.steps?.first_record_funded]
  ];
  return (
    <>
      <div className={s.between}>
        <VersionName {...{ row, range }} />
        <Completion complete={row.complete} />
      </div>
      {!row.complete && <small>{t('Provisional counts', 'Chiffres provisoires')}</small>}
      <div className={j.columns}>
        <div>
          <h3>
            {t('Ordered app steps', 'Étapes observées dans l’ordre')} · {n(row.instrumented)}
          </h3>
          {row.steps ? (
            <Counts keys={versionSteps} values={row.steps} total={row.instrumented} />
          ) : (
            <p>{t('Not measured', 'Non mesuré')}</p>
          )}
        </div>
        <div>
          <h3>{t('Transaction evidence', 'Transactions observées')}</h3>
          <div className={j.measures}>
            {measures.map(([title, value]) => (
              <div key={title}>
                <span>{title}</span>
                <b>{value == null ? t('Not measured', 'Non mesuré') : n(value)}</b>
              </div>
            ))}
          </div>
          <small>
            {t(
              'The last two steps require the observed path and a matching first record. These account events cannot establish a single session or retry.',
              'Les deux dernières étapes exigent le parcours observé et la première transaction correspondante. Ces événements ne prouvent ni une session unique ni un nouvel essai.'
            )}
          </small>
        </div>
      </div>
    </>
  );
}

export function VersionCoverage({ rows, facts, decision = false, period }) {
  const { t, n } = useGrowth();
  const { selected, select, range, week } = useCohorts(rows, decision ? 'complete' : '', period);
  const [weekly, setWeekly] = useState(false);
  const groups = versionGroups(selected, weekly);
  return (
    <>
      {facts(selected, week)}
      <div className={j.selectors}>
        {select}
        <div className={s.tags}>
          <button type="button" aria-pressed={!weekly} onClick={() => setWeekly(false)}>
            {t('By release', 'Par version')}
          </button>
          <button type="button" aria-pressed={weekly} onClick={() => setWeekly(true)}>
            {t('By week and market', 'Par semaine et marché')}
          </button>
        </div>
      </div>
      {groups.length ? (
        <>
          <small>
            {t(
              'Check app support and event order before interpreting gaps. Missing steps can reflect incomplete reporting.',
              'Vérifiez la compatibilité des versions et l’ordre des événements. Certaines étapes peuvent ne pas avoir été enregistrées.'
            )}
          </small>
          {groups.some((row) => !row.complete) && (
            <small>{t('Provisional counts · Still observing', 'Chiffres provisoires · Observation en cours')}</small>
          )}
          <Breakdown
            key={JSON.stringify([week, weekly])}
            rows={groups}
            caption={t('Mobile Money coverage by app version', 'Couverture Mobile Money par version de l’application')}
            headers={[
              t('App version', 'Version'),
              t('Window', 'Observation'),
              t('App ready / signups', 'Application prête / inscrits'),
              t('Submission / first records', 'Envoi / premières transactions'),
              t('First records funded', 'Premières recharges réussies'),
              t('Fully observed & funded', 'Parcours complet et réussi')
            ]}
            cells={(row) => [
              <VersionName key="version" {...{ row, range }} />,
              <Completion key="status" complete={row.complete} />,
              <Rate key="coverage" value={row.instrumented} base={row.signups} />,
              <Rate key="submission" value={row.mobile_money_first_with_submission} base={row.mobile_money_first_records} />,
              n(row.mobile_money_first_funded),
              row.steps ? n(row.steps.first_record_funded) : t('Not measured', 'Non mesuré')
            ]}
            detail={(row) => <VersionDetail {...{ row, range }} />}
          />
          <details>
            <summary>{t('How versions are assigned', 'Comment les versions sont attribuées')}</summary>
            <p>
              {t(
                'The first account response within seven days of signup identifies the release, even without an app-ready event. The payment may happen on a later release. An unknown version means a missing or unsupported header. No account observation means the response was never captured.',
                'La première réponse du compte dans les sept jours suivant l’inscription identifie la version, même sans signal de démarrage. La version peut changer avant le paiement. Une version inconnue indique un en-tête absent ou non pris en charge. Sans observation du compte, aucune réponse n’a été enregistrée.'
              )}
            </p>
            <p>
              {t(
                'App ready requires an event before the first transaction. A disabled switch or delayed event can leave gaps. First records include accounts without app events. This report covers the same signups as the signup report.',
                'Le démarrage doit être observé avant la première transaction. Une collecte désactivée ou un événement tardif peut créer des écarts. Les premières transactions incluent les comptes sans événement. Ce rapport couvre les mêmes inscriptions que le rapport d’inscription.'
              )}
            </p>
          </details>
        </>
      ) : (
        <p>{t('No matching records.', 'Aucun enregistrement correspondant.')}</p>
      )}
    </>
  );
}
