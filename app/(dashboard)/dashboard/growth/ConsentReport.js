import { useState } from 'react';
import { growth, ReadState, useGrowth, useRead } from './shared';
import s from './growth.module.css';

const counts = ['viewed', 'accepted', 'declined', 'current', 'optedIn', 'returnedOptedIn'];
const valid = (row, keys) => keys.every((key) => Number.isSafeInteger(row?.[key]) && row[key] >= 0);

async function consent(signal) {
  const data = await growth.consent(signal);
  if (!valid(data?.push, counts)) throw Error('Invalid consent report');
  return data;
}

async function recovery(signal) {
  const data = await growth.pushRecovery(signal);
  if (!valid(data, ['recoveredAccounts', 'supportedAccounts', 'permittedAccounts'])) throw Error('Invalid recovery report');
  return data;
}

export function ConsentReport() {
  const { t, n, date, rate } = useGrowth();
  const [expanded, setExpanded] = useState(false);
  const report = useRead(expanded ? consent : null);
  const history = useRead(expanded ? recovery : null);
  const { data } = report;
  const push = t('Push notifications', 'Notifications push');
  const rows = [
    [t('Saw the Home card', 'Carte vue sur l’accueil'), 'viewed'],
    [t('Accepted on Home', 'Acceptation sur l’accueil'), 'accepted', true],
    [t('Declined on Home', 'Refus sur l’accueil'), 'declined', true],
    [t('Current phone', 'Téléphone actuel'), 'current'],
    [t('Accounts with active topics', 'Comptes avec des thèmes actifs'), 'optedIn'],
    [t('Of those, active after recovery', 'Dont actifs après récupération'), 'returnedOptedIn']
  ];
  const show = (row, key, withRate) => n(row[key]) + (withRate && row.viewed ? ' · ' + rate(row[key], row.viewed) : '');
  return (
    <section className={s.stack}>
      <div className={s.between}>
        <button type="button" className={s.link} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? '▾ ' : '▸ '}{t('Push permissions', 'Autorisations push')}
        </button>
        {expanded && data && (
          <button type="button" className="btn-neutral btn-sm" onClick={() => { report.retry(); history.retry(); }}>
            {t('Refresh', 'Actualiser')}
          </button>
        )}
      </div>
      {expanded && (
        <div className={s.stack}>
          {!data ? <ReadState query={report} /> : (
            <>
              <div className={s.scroll}>
                <table className={s.table}>
                  <thead><tr>
                    <th scope="col">{t('Accounts', 'Comptes')}</th>
                    <th scope="col">{push}</th>
                  </tr></thead>
                  <tbody>
                    {rows.map(([title, key, withRate]) => (
                      <tr key={key}>
                        <th scope="row">{title}</th>
                        <td data-label={push}>{show(data.push, key, withRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <small>
                {date(data.asOf)} · {t(
                  'Active push topics include device defaults after phone permission. Home responses count only people who saw an invitation.',
                  'Les thèmes push actifs incluent ceux activés par défaut après autorisation sur le téléphone. Les taux concernent uniquement les invitations vues.'
                )}
              </small>
            </>
          )}
          <div className={s.note}>
            <strong>{t('Historical push registrations', 'Anciennes inscriptions push')}</strong>
            {!history.data ? <ReadState query={history} /> : (
              <>
                <p>
                  {n(history.data.recoveredAccounts)} {t('accounts still on file', 'comptes conservés')} ·{' '}
                  {n(history.data.supportedAccounts)} {t('with matching usage', 'avec utilisation confirmée')} ·{' '}
                  {n(history.data.permittedAccounts)} {t('with matching permission', 'avec consentement correspondant')}
                </p>
                {Number.isInteger(history.data.candidateAccounts) && (
                  <p><strong>{n(history.data.candidateAccounts)} {t(
                    're-engagement candidates before campaign filters',
                    'candidats à la relance avant les filtres de campagne'
                  )}</strong></p>
                )}
                <small>{t(
                  'Preview Push with Tips or simulate Long absence. Recovered phones can receive one generic welcome, even before a first payment. Recovery never adds a push opt-in.',
                  'Prévisualisez les conseils par push ou simulez « Absence prolongée ». Les téléphones récupérés peuvent recevoir un seul message de bienvenue, même avant le premier paiement. La récupération ne crée aucun consentement push.'
                )}</small>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
