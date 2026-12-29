import { GrowthInfo } from './GrowthInfo';
import { orderedRules } from '@/lib/growth-automation';
import { Channels, PolicyFacts, useAutomationLabels } from './AutomationFacts';
import s from './growth.module.css';
import a from './automation.module.css';

function Permissions({ progress, health }) {
  const { t, name, n, date } = useAutomationLabels();
  return (
    <div>
      <small>
        {progress ? (
          <>
            {n(progress.optedIn)} {t('people with recorded tips or reminder preferences', 'personnes ayant enregistré leurs préférences pour les conseils ou rappels')} ·{' '}
            {date(progress.permissionsAsOf)}
          </>
        ) : (
          t('Permission counts unavailable', 'Consentements indisponibles')
        )}
      </small>
      {health?.channels?.length > 0 && (
        <small>
          {t('Recorded preferences only, across all topics', 'Préférences enregistrées uniquement, tous thèmes confondus')} ·{' '}
          {health.channels.map((row) => name(row.channel) + ' ' + n(row.opted_in)).join(' · ')}
        </small>
      )}
    </div>
  );
}

export function Simulation({ data, progress, health, proposal }) {
  const { t, name, n, date, channelName } = useAutomationLabels();
  const { settings, strategies } = data;
  const { policy, readiness } = settings;
  const active = orderedRules(policy.strategies).filter((key) => policy.strategies[key].enabled);
  return (
    <section className={s.stack} aria-live="polite">
      <div className={s.note}>
        <h3>{t('Dry run · No messages sent', 'Simulation · Aucun envoi')}</h3>
        <p>
          {t(
            'This estimate ignores the master switch. It leaves settings and reservations unchanged.',
            'La simulation ignore l’interrupteur général et conserve les paramètres et les réservations.'
          )}
        </p>
        <small>
          {n(settings.dailyLimit)} {t('people per 24 h, including holdouts', 'personnes par 24 h, témoins compris')}
        </small>
        {proposal?.limits && <small>{t('Proposed contact limits included', 'Limites proposées incluses')}</small>}
      </div>
      <details>
        <summary>{t('Simulated settings', 'Paramètres simulés')}</summary>
        <PolicyFacts policy={policy} />
      </details>
      <Permissions progress={progress} health={health} />
      {!active.length && (
        <p>
          {t(
            'No strategies enabled. Edit a strategy, enable it in the form and preview before saving.',
            'Aucune stratégie activée. Modifiez une stratégie, cochez son activation puis simulez avant d’enregistrer.'
          )}
        </p>
      )}
      {active.map((key) => {
        const row = strategies[key],
          rule = policy.strategies[key],
          info = readiness[key];
        const exclusions = Object.entries(row.excluded);
        return (
          <article className={a.estimate} key={key}>
            <div className={s.between}>
              <h3>{name(key)}</h3>
              <small>
                {rule.markets.join(' · ') || t('No countries', 'Aucun pays')} · {name(info.topic)}
              </small>
            </div>
            <div className={a.stats}>
              <div>
                <small>
                  {t('Eligible', 'Éligibles')} <GrowthInfo term="AUTOMATION_ELIGIBLE" label={t('Eligible', 'Éligibles')} />
                </small>
                <b>{n(row.eligible)}</b>
              </div>
              <div>
                <small>{t('Would queue', 'À contacter')}</small>
                <b>{n(row.queued)}</b>
              </div>
              <div>
                <small>
                  {t('Silent holdout', 'Témoins sans envoi')}{' '}
                  <GrowthInfo term="AUTOMATION_HOLDOUT" label={t('Silent holdout', 'Témoins sans envoi')} />
                </small>
                <b>{n(row.holdout)}</b>
              </div>
            </div>
            <div>
              <b>{t('Selected per channel · both groups', 'Sélection par canal · deux groupes')}</b>
              {rule.channels.map((channel) => (
                <div key={channel} className={a.change}>
                  <span>{channelName(rule, channel)}</span>
                  <b>{n(row.selected[channel] ?? 0)}</b>
                </div>
              ))}
            </div>
            {key === 'LONG_ABSENCE' && rule.channels.includes('PUSH') &&
              Number.isInteger(row.recoveredPushEligible) && Number.isInteger(row.recoveredPushQueued) && (
                <small>
                  {t('Recovered push accounts included above', 'Comptes push récupérés inclus ci-dessus')} ·{' '}
                  {n(row.recoveredPushEligible)} {t('eligible', 'éligibles')} ·{' '}
                  {n(row.recoveredPushQueued)} {t('would queue', 'à contacter')}
                  {' · '}{t('One welcome per recovered user', 'Un message de bienvenue par utilisateur récupéré')}
                </small>
              )}
            <Channels rule={rule} info={info} />
            <small>
              {t('Supported', 'Compatibles')} · {info.supported.map(name).join(', ')}
            </small>
            {row.eligible === 0 && (
              <small>
                {t(
                  'People without matching permission or an available channel can fall outside the evaluated group.',
                  'Une personne sans consentement correspondant ou canal disponible peut être absente du groupe évalué.'
                )}
              </small>
            )}
            {exclusions.length > 0 ? (
              <div>
                <b>{t('Exclusions', 'Exclusions')}</b>
                {exclusions.map(([reason, total]) => (
                  <div className={a.change} key={reason}>
                    <span>{name(reason)}</span>
                    <b>{n(total)}</b>
                  </div>
                ))}
              </div>
            ) : (
              <small>{t('No exclusions among evaluated candidates.', 'Aucune exclusion parmi les candidats évalués.')}</small>
            )}
            {row.earliestCooldownEnd && (
              <small>
                {t('Earliest cooldown end', 'Première fin de pause')} · {date(row.earliestCooldownEnd)}
              </small>
            )}
          </article>
        );
      })}
    </section>
  );
}
