import { useState } from 'react';
import { checkedSummary, orderedRules } from '@/lib/growth-automation';
import { growth, ReadState, useRead } from './shared';
import { StackedCounts } from './GrowthCharts';
import { GrowthInfo } from './GrowthInfo';
import { Channels, State, useAutomationLabels } from './AutomationFacts';
import { AutomationEditor } from './AutomationEditor';
import { AutomationHistory, AutomationResults } from './AutomationResults';
import s from './growth.module.css';
import a from './automation.module.css';

async function summary(signal) {
  return checkedSummary(await growth.automation(signal));
}

function Progress({ data }) {
  const { t, date, n } = useAutomationLabels();
  const active = [
    { key: 'first', tone: 'sky', label: t('First-time', 'Nouveaux actifs'), value: data.first },
    { key: 'retained', tone: 'sea', label: t('Retained', 'Fidélisés'), value: data.retained },
    { key: 'returned', tone: 'violet', label: t('Returning', 'Réactivés'), value: data.returned }
  ];
  const metrics = [
    ['lapsed', t('Lapsed', 'Devenus inactifs')],
    ['optedIn', t('Opted in now', 'Consentements actuels')]
  ];
  return (
    <section className={s.card}>
      <div className={s.between}>
        <div>
          <h2>{t('Active users', 'Utilisateurs actifs')}</h2>
          <small>
            {t('30 complete days to', '30 jours complets avant le')} {date(data.cutoff)}
          </small>
        </div>
        <div className={a.goal}>
          <span>
            {n(data.targetPercent)}% {t('active', 'actifs')} · {n(data.target)} {t('people', 'personnes')}
          </span>
          <b>
            {n(data.gap)} {t('to go today', 'manquent aujourd’hui')}
          </b>
        </div>
      </div>
      <div className={a.progress}>
        <div>
          <strong>{data.activePercent == null ? '—' : n(data.activePercent, 2) + '%'}</strong>{' '}
          <span>
            {n(data.active)} / {n(data.users)} {t('people', 'personnes')}
          </span>
        </div>
        <div className={a.meter} aria-hidden="true">
          <i style={{ width: (data.activePercent ?? 0) + '%' }} />
          <b style={{ left: data.targetPercent + '%' }} />
        </div>
      </div>
      <div className={a.breakdown}>
        <StackedCounts items={active} total={data.active} />
        <div className={a.stats}>
          {metrics.map(([key, title]) => (
            <div key={key}>
              <small>
                {title} {key === 'optedIn' && <GrowthInfo term="AUTOMATION_OPTED_IN" label={title} />}
              </small>
              <b>{n(data[key])}</b>
            </div>
          ))}
        </div>
      </div>
      <details>
        <summary>{t('How people are counted', 'Mode de calcul')}</summary>
        <p>
          {t(
            'Each person counts once across accounts. Activity uses completed transactions by creation date. Retained users were active in both 30-day periods. Lapsed users were active only in the prior period.',
            'Chaque personne compte une fois, tous comptes confondus. L’activité utilise la création des transactions réussies. Les fidélisés étaient actifs sur les deux périodes de 30 jours. Les utilisateurs devenus inactifs n’ont effectué de transaction réussie que sur la période précédente.'
          )}
        </p>
        <p>
          {t('Permissions as of', 'Consentements au')} · {date(data.permissionsAsOf)}
        </p>
      </details>
    </section>
  );
}

function Strategies({ summary, open }) {
  const { t, name, audience, goal, n } = useAutomationLabels();
  const { policy, readiness } = summary;
  return (
    <section className={s.card}>
      <div className={s.between}>
        <div>
          <h2>{t('Strategies', 'Stratégies')}</h2>
          <small>{t('One strategy per person, in priority order.', 'Une stratégie par personne, par ordre de priorité.')}</small>
        </div>
        <div className={s.row}>
          <button className="btn-neutral btn-sm" onClick={() => open('limits')}>
            {t('Contact limits', 'Limites de contact')}
          </button>
          <button className="btn-primary btn-sm" onClick={() => open('preview')}>
            {policy.version === 0
              ? t('Preview proposed rules', 'Simuler les règles proposées')
              : t('Dry run saved rules', 'Simuler les règles enregistrées')}
          </button>
        </div>
      </div>
      <ol className={a.rules}>
        {orderedRules(policy.strategies).map((key, i) => {
          const rule = policy.strategies[key],
            info = readiness[key];
          return (
            <li key={key}>
              <span className={a.rank}>{i + 1}</span>
              <div className={a.ruleTitle}>
                <b>{name(key)}</b>
                <details>
                  <summary>{t('Who qualifies?', 'Qui est éligible ?')}</summary>
                  <small>{audience(key)}</small>
                  <small>{goal(key, info)}</small>
                </details>
              </div>
              <div className={a.route}>
                <small>
                  {rule.markets.length ? rule.markets.join(' · ') : t('No countries', 'Aucun pays')} · {name(info.topic)}
                </small>
                {rule.channels.length ? <Channels rule={rule} info={info} /> : <small>{t('No channels', 'Aucun canal')}</small>}
              </div>
              <div className={a.manage}>
                {rule.enabled && !policy.enabled ? (
                  <span className={a.state}>{t('Enabled · master off', 'Activée · en pause')}</span>
                ) : (
                  <State enabled={rule.enabled} />
                )}
                <button
                  type="button"
                  className="btn-neutral btn-sm"
                  aria-label={t('Edit ', 'Modifier ') + name(key)}
                  onClick={() => open(key)}
                >
                  {t('Edit', 'Modifier')}
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {policy.emailDailyLimit != null && (
        <div className={s.row}>
          <strong>{t('Growth email', 'E-mails Growth')}</strong>
          <span className={a.state} data-enabled={policy.emailDailyLimit > 0}>
            {policy.emailDailyLimit === 0 ? t('Paused', 'En pause') : n(policy.emailDailyLimit) + t(' per 24 h', ' par 24 h')}
          </span>
          <small>
            {n(policy.emailMinGapDays)}{' '}
            {t('days between Growth emails', 'jours entre deux e-mails Growth')} · {n(policy.minContactGapDays)}{' '}
            {t('days after a TV, bill or referral reminder', 'jours après un rappel TV, de facture ou de parrainage')}
          </small>
        </div>
      )}
      <small>
        {t('After', 'Après')} {n(policy.maxUnansweredAttempts)} {t('unanswered attempts', 'tentatives sans réussite')} ·{' '}
        {n(policy.cooldownDays)} {t('days of cooldown', 'jours de pause')} · {n(policy.minContactGapDays)}{' '}
        {t('days between contacts', 'jours entre contacts')} · {n(policy.maxContactsPer30Days)}{' '}
        {t('contacts per 30 days', 'contacts sur 30 jours')}
      </small>
      <details>
        <summary>{t('When does automation run?', 'Quand l’automatisation s’exécute-t-elle ?')}</summary>
        <p>
          {t(
            'By default, the first scan starts 30 seconds after startup. Each new scan starts 15 minutes after the last one finishes. Delivery runs from 09:00 to 18:59 local time. Each batch expires after 24 hours.',
            'Par défaut, la première analyse commence 30 secondes après le démarrage, puis 15 minutes après la fin de la précédente. Envoi de 9 h à 18 h 59, heure locale. Chaque lot expire après 24 h.'
          )}
        </p>
        <small>
          {t(
            'Queue checks start after 20 seconds, one contact per worker at a time, with a one-second delay. SES feedback checks start after 10 seconds and wait 15 seconds between polls when configured.',
            'La file est vérifiée après 20 secondes, un contact à la fois par service avec une seconde de délai. Si configuré, le suivi SES démarre après 10 secondes et attend 15 secondes entre les vérifications.'
          )}
        </small>
      </details>
    </section>
  );
}

export function Automation({ intent, catalog, health }) {
  const { t, n } = useAutomationLabels();
  const [view, setView] = useState('strategies');
  const [editor, setEditor] = useState(null);
  const [notice, setNotice] = useState('');
  const settings = useRead(summary);
  const progress = useRead(growth.automationProgress);
  const data = settings.data;
  const policy = data?.policy;
  const menu = {
    strategies: t('Strategies', 'Stratégies'),
    results: t('Results', 'Résultats'),
    history: t('History', 'Historique')
  };
  function refresh() {
    settings.retry();
    progress.retry();
    health.check();
  }
  function open(mode) {
    setNotice('');
    setEditor({ mode, initial: data });
  }
  function updated(next) {
    setNotice(t('Saved version ', 'Version enregistrée ') + next.version);
    refresh();
  }
  return (
    <div className={s.stack}>
      <div className={s.between}>
        <div className={s.segment} role="group" aria-label={t('Automation views', 'Vues d’automatisation')}>
          {Object.entries(menu).map(([key, title]) => (
            <button
              type="button"
              key={key}
              aria-pressed={key === view}
              onClick={() => {
                setView(key);
                setNotice('');
              }}
            >
              {title}
            </button>
          ))}
        </div>
        {view === 'strategies' && (
          <button
            className="btn-neutral btn-sm"
            onClick={() => {
              refresh();
              setNotice('');
            }}
          >
            {t('Refresh', 'Actualiser')}
          </button>
        )}
      </div>
      {notice && <small role="status">{notice}</small>}
      {view === 'strategies' ? (
        <>
          {progress.data ? (
            <Progress data={progress.data} />
          ) : (
            <section className={s.card}>
              <h2>{t('Active users', 'Utilisateurs actifs')}</h2>
              <ReadState query={progress} />
            </section>
          )}
          {policy ? (
            <>
              <section className={a.master} data-enabled={policy.enabled}>
                <div>
                  <div className={s.row}>
                    <h2>{t('Automation', 'Automatisation')}</h2>
                    <State enabled={policy.enabled} />
                    <small>v{policy.version}</small>
                    {policy.version === 0 && <span className={a.state}>{t('Proposed rules', 'Règles proposées')}</span>}
                  </div>
                  <small>
                    {n(data.dailyLimit)}{' '}
                    {t('people per rolling 24 hours, including holdouts', 'personnes par 24 h glissantes, témoins compris')}
                  </small>
                  <small>
                    {!policy.enabled
                      ? t(
                          'You can edit rules and run simulations while automation is off.',
                          'Vous pouvez modifier et simuler les règles quand l’automatisation est désactivée.'
                        )
                      : data.dailyLimit === 0
                        ? t(
                            'Daily limit is zero. Enrollment and sending are paused.',
                            'Limite à zéro. Inscriptions et envois en pause.'
                          )
                        : t(
                            'Enabled strategies can send automatically.',
                            'Les stratégies activées peuvent envoyer automatiquement.'
                          )}
                  </small>
                </div>
                <button className={policy.enabled ? 'btn-danger btn-sm' : 'btn-neutral btn-sm'} onClick={() => open('master')}>
                  {policy.enabled
                    ? t('Stop automation', 'Arrêter l’automatisation')
                    : t('Turn on automation', 'Activer l’automatisation')}
                </button>
              </section>
              <Strategies summary={data} open={open} />
            </>
          ) : (
            <section className={s.card}>
              <h2>{t('Automation settings', 'Paramètres d’automatisation')}</h2>
              {settings.error && (
                <p>
                  {t('Settings unavailable. No changes were made.', 'Paramètres indisponibles. Aucune modification effectuée.')}
                </p>
              )}
              <ReadState query={settings} />
            </section>
          )}
        </>
      ) : view === 'results' ? (
        <AutomationResults summary={data} />
      ) : (
        <AutomationHistory />
      )}
      {editor && (
        <AutomationEditor
          {...editor}
          intent={intent}
          progress={progress.data}
          health={health.data}
          catalog={catalog}
          saved={updated}
          reload={refresh}
          close={() => setEditor(null)}
        />
      )}
    </div>
  );
}
