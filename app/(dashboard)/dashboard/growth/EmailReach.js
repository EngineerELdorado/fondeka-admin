import { useCallback, useState } from 'react';
import { growth, useGrowth, useRead } from './shared';
import { Measure } from './GrowthCharts';
import s from './growth.module.css';

const blockers = {
  NO_MATCHING_PERMISSION: ['No matching email permission', 'Aucun consentement correspondant'],
  NO_ELIGIBLE_ADDRESS: ['No eligible address', 'Aucune adresse éligible'],
  NO_ENABLED_MARKET: ['No enabled country', 'Aucun pays activé'],
  OUTSIDE_SENDING_HOURS: ['Outside local sending hours', 'Hors des horaires locaux d’envoi'],
  SES_NOT_SELECTED: ['SES is not selected', 'SES non sélectionné'],
  EMAIL_DISABLED: ['Email is off', 'E-mail désactivé'],
  WORKER_UNAVAILABLE_OR_PAUSED: ['Email worker offline or paused', 'Service e-mail indisponible ou en pause'],
  LINK_MISSING: ['Destination unavailable', 'Destination indisponible'],
  UNSUBSCRIBE_MISSING: ['Unsubscribe link missing', 'Lien de désinscription manquant'],
  DAILY_LIMIT: ['No daily capacity left', 'Plafond quotidien atteint']
};

// Address counts are separate from account reach and never gate a draft or an export.
export function EmailReach({ audience, route = 'HOME' }) {
  const { t, n, date, label } = useGrowth();
  const [expanded, setExpanded] = useState(false);
  const load = useCallback(
    async (signal) => {
      const data = await growth.emailPreview(audience ? { ...audience, route } : {}, signal);
      if (!Array.isArray(data?.blockers) || !Number.isFinite(data.sesSendableNow)) throw Error('Invalid email preview');
      return data;
    },
    [audience, route]
  );
  const { data, error, retry } = useRead(audience || expanded ? load : null);
  const steps = [
    ['verified', t('Verified addresses', 'Adresses vérifiées')],
    ['unsuppressed', t('After suppressions', 'Après exclusions')],
    ['verifiedUnblocked', t('On unblocked accounts', 'Sur comptes non bloqués')],
    ['optedIn', t('With permission', 'Avec consentement')],
    ['eligible', t('Passed safety checks', 'Contrôles réussis')],
    ['enabledMarkets', t('In enabled countries', 'Pays activés')],
    ['withinSendingHours', t('Within local hours', 'Horaires locaux')],
    ['sesSendableNow', t('Sendable via SES now', 'Envoi possible via SES')]
  ];
  return (
    <section className={s.stack}>
      <div className={s.between}>
        <button type="button" className={s.link} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? '▾ ' : '▸ '}
          {audience
            ? t('Email reach', 'Portée e-mail') + ' · ' + label(route)
            : t('Email reach · all verified addresses', 'Portée e-mail · toutes les adresses vérifiées')}
        </button>
        {data && (
          <span>
            <b>{n(data.sesSendableNow)}</b> {t('sendable now', 'envois possibles')} · {n(data.remainingCapacity)}{' '}
            {t('slots left', 'places restantes')}
          </span>
        )}
        {(expanded || audience) && (
          <button type="button" className="btn-neutral btn-sm" disabled={!data && !error} onClick={retry}>
            {error ? t('Retry', 'Réessayer') : t('Refresh reach', 'Actualiser la portée')}
          </button>
        )}
      </div>
      {(expanded || audience) && !data && (
        <small role="status">
          {error ? t('Email reach unavailable.', 'Portée e-mail indisponible.') : t('Checking reach…', 'Calcul de la portée…')}
        </small>
      )}
      {!!data?.blockers.length && (
        <div className={s.tags} role="status">
          {data.blockers.map((key) => (
            <span key={key}>{blockers[key] ? t(...blockers[key]) : label(key)}</span>
          ))}
        </div>
      )}
      {data?.blockers.includes('NO_MATCHING_PERMISSION') && data.verifiedUnblocked > 0 && (
        <small>
          {t(
            'No one in this selection has matching email permission. Verifying an address or receiving a reminder does not subscribe a customer.',
            'Aucun client de cette sélection n’a donné le consentement requis. Vérifier une adresse ou recevoir un rappel n’inscrit pas le client aux e-mails marketing.'
          )}
        </small>
      )}
      {expanded && data && (
        <div className={s.equal}>
          <div className={s.stages}>
            {steps.map(([key, title]) => (
              <div key={key}>
                <span>{title}</span>
                <Measure value={data[key]} total={data.verified} tone={key === 'sesSendableNow' ? 'pine' : 'sea'} />
                <b>{n(data[key])}</b>
              </div>
            ))}
          </div>
          <div className={s.note}>
            <strong>{t('Shared Growth email limits', 'Plafonds communs des e-mails Growth')}</strong>
            <small>
              {t('As of', 'Au')} {date(data.asOf)} ·{' '}
              {data.workerReady ? t('Worker ready', 'Service prêt') : t('Worker unavailable', 'Service indisponible')}
            </small>
            <p>
              {n(data.emailDailyLimit)} {t('attempts per rolling 24 h', 'tentatives sur 24 h glissantes')} · {n(data.emailMinGapDays)}{' '}
              {t('days between emails', 'jours entre e-mails')}
            </p>
            <p>
              {n(data.shared)}{' '}
              {t(
                'shared addresses excluded before permission checks',
                'adresses partagées exclues avant vérification du consentement'
              )}
            </p>
            <small>
              {t(
                'Manual and automated campaigns share these slots. Queued and recent attempts count. A recent TV, bill or referral reminder can delay another email. SES delivery is not guaranteed.',
                'Les campagnes manuelles et automatiques partagent ces places. Les tentatives récentes et en attente comptent. Un rappel TV, de facture ou de parrainage peut retarder un e-mail. La livraison par SES reste incertaine.'
              )}
            </small>
          </div>
        </div>
      )}
    </section>
  );
}
