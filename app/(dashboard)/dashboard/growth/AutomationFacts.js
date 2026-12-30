import { limits, orderedRules } from '@/lib/growth-automation';
import { useGrowth } from './shared';
import s from './growth.module.css';
import a from './automation.module.css';

export function AutomationBudget({ settings }) {
  const { t, n } = useGrowth();
  if (!settings.uncappedChannels?.includes('PUSH')) {
    return <>{n(settings.dailyLimit)} {t('people per rolling 24 hours, including holdouts', 'personnes par 24 h glissantes, témoins compris')}</>;
  }
  return (
    <>
      {t(
        'Push and announcements reach all eligible people with no daily cap or automatic holdout.',
        'Les push et annonces ciblent toutes les personnes éligibles, sans plafond quotidien ni groupe témoin automatique.'
      )}
      {' '}{t('SMS and WhatsApp share a limit of', 'SMS et WhatsApp partagent une limite de')}{' '}
      {n(settings.dailyLimit)} {t('people per 24 h, including holdouts.', 'personnes par 24 h, témoins compris.')}
    </>
  );
}

const names = {
  FUNDING_HELP: ['Funding help', 'Aide à la recharge'],
  FIRST_USE: ['First use', 'Première utilisation'],
  SECOND_DAY: ['Second active day', 'Deuxième jour actif'],
  MISSED_ROUTINE: ['Missed airtime top-up', 'Recharge de crédit en retard'],
  FORMER_REGULAR: ['Former regulars', 'Anciens habitués'],
  LONG_ABSENCE: ['Long absence', 'Absence prolongée'],
  maxUnansweredAttempts: ['Attempts without success', 'Tentatives sans réussite'],
  cooldownDays: ['Cooldown (days)', 'Pause (jours)'],
  minContactGapDays: ['Minimum gap (days)', 'Intervalle minimum (jours)'],
  maxContactsPer30Days: ['Contacts per 30 days', 'Contacts sur 30 jours'],
  emailMinGapDays: ['Minimum email gap (days)', 'Intervalle entre e-mails (jours)'],
  emailDailyLimit: ['Emails per 24 hours', 'E-mails par 24 h'],
  EMAIL_DAILY_LIMIT: ['Email limit reached', 'Limite d’e-mails atteinte'],
  EMAIL_GAP: ['Email too recent', 'E-mail trop récent'],
  MARKET_DISABLED: ['Country unavailable', 'Pays indisponible'],
  CHANNEL_DISABLED: ['Channel disabled', 'Canal désactivé'],
  LIMIT_ZERO: ['Daily limit is zero', 'Limite quotidienne à zéro'],
  WORKER_UNAVAILABLE_OR_PAUSED: ['Worker offline or paused', 'Service indisponible ou en pause'],
  LINK_MISSING: ['Destination missing', 'Destination manquante'],
  UNSUBSCRIBE_MISSING: ['Unsubscribe link missing', 'Lien de désinscription manquant'],
  READY: ['Ready', 'Prêt'],
  UNSUPPORTED: ['Unsupported', 'Non pris en charge'],
  COOLDOWN: ['In cooldown', 'En pause'],
  FRESH_INTENT_REQUIRED: ['New intent needed', 'Nouvelle intention requise'],
  CONTACT_GAP: ['Contact too recent', 'Contact trop récent'],
  MONTHLY_LIMIT: ['30-day limit', 'Limite sur 30 jours'],
  HIGHER_PRIORITY: ['Higher priority strategy', 'Stratégie prioritaire'],
  INELIGIBLE_OR_RESERVED: ['Ineligible or already reserved', 'Non éligibles ou déjà réservés'],
  OUTSIDE_DELIVERY_WINDOW: [
    'Eligibility ends before the next sending time',
    'Éligibilité expirée avant le prochain créneau d’envoi'
  ],
  DUPLICATE_DESTINATION: ['Duplicate destination', 'Destination en double'],
  DAILY_LIMIT: ['Daily limit reached', 'Limite quotidienne atteinte'],
  AWAITING_BOTH_GROUPS: ['Waiting for both groups', 'En attente des deux groupes'],
  INSUFFICIENT_SAMPLE: ['Small sample', 'Petit échantillon'],
  POSITIVE_SIGNAL: ['Positive signal', 'Signal positif'],
  NEGATIVE_SIGNAL: ['Negative signal', 'Signal négatif'],
  INCONCLUSIVE: ['Inconclusive', 'Résultat incertain'],
  ANY_QUALIFYING_SUCCESS: ['Successful transaction', 'Transaction réussie'],
  CONTROL: ['Holdout', 'Témoins'],
  QUEUED: ['Queued', 'En file'],
  SKIPPED: ['Skipped', 'Ignoré'],
  DELIVERED: ['Delivered', 'Livré'],
  ACCEPTED: ['Accepted', 'Accepté'],
  OPT_OUT: ['Opt-out', 'Désinscription']
};

const criteria = {
  FUNDING_HELP: [
    'No success. Last attempt was a failed wallet top-up. A trusted source confirmed a fix 24–72 hours ago.',
    'Aucune réussite. Échec de la dernière recharge puis résolution confirmée il y a 24 à 72 h.'
  ],
  FIRST_USE: ['Signed up 24–72 hours ago without a first attempt.', 'Inscription il y a 24 à 72 h sans première tentative.'],
  SECOND_DAY: [
    'One active day, 3–7 days ago. Last use was airtime, data or wallet funding.',
    'Un seul jour actif il y a 3 à 7 jours. Dernière utilisation de crédit, de données ou de recharge du portefeuille.'
  ],
  MISSED_ROUTINE: [
    'Recently active with airtime purchases on 3+ days. Last use was airtime and a reminder is due.',
    'Activité récente et achats de crédit sur au moins trois jours. Rappel valide après le dernier achat.'
  ],
  FORMER_REGULAR: [
    'Inactive for 30–59 days after 4+ successes in the prior period. Last use was airtime or data.',
    'Inactifs depuis 30 à 59 jours après au moins quatre réussites. Dernier achat de crédit ou de données.'
  ],
  LONG_ABSENCE: [
    'After 60 inactive days, regular contacts need fresh interest and, from day 90, recent permission. Recovered phones can receive one welcome by push, with or without an inbox copy, even without a previous payment.',
    'Après 60 jours d’inactivité, un regain d’intérêt est requis et, dès 90 jours, un consentement récent. Les téléphones récupérés peuvent recevoir un seul message de bienvenue par push, avec ou sans copie dans l’application, même sans paiement antérieur.'
  ]
};

export function useAutomationLabels() {
  const ui = useGrowth();
  const { t, label, action } = ui;
  const name = (key) =>
    key?.startsWith('ANNOUNCEMENT_')
      ? label('ANNOUNCEMENT') + ' · ' + name(key.slice('ANNOUNCEMENT_'.length))
      : names[key]
        ? t(...names[key])
        : label(key);
  const audience = (key) => (criteria[key] ? t(...criteria[key]) : name(key));
  const goal = (key, info) => {
    const days = info.observationDays;
    if (key === 'FIRST_USE')
      return t(
        'First success by day ' + days + ' after signup',
        'Première réussite dans les ' + days + ' jours suivant l’inscription'
      );
    if (key === 'SECOND_DAY')
      return t(
        'Another active UTC day within ' + days + ' days of first success',
        'Autre jour actif UTC dans les ' + days + ' jours suivant la première réussite'
      );
    const metric = info.outcome === 'ANY_QUALIFYING_SUCCESS' ? name(info.outcome) : action(info.outcome);
    return metric + t(' within ' + days + ' days of assignment', ' dans les ' + days + ' jours suivant l’attribution');
  };
  const channelName = (rule, code) => name(code === 'PUSH' && rule.pushWithAnnouncement ? 'PUSH_PAIR' : code);
  return { ...ui, name, channelName, audience, goal, onOff: (on) => (on ? t('On', 'Activée') : t('Off', 'Désactivée')) };
}

export function State({ enabled }) {
  const { onOff } = useAutomationLabels();
  return (
    <span className={a.state} data-enabled={enabled}>
      {onOff(enabled)}
    </span>
  );
}

export function Channels({ rule, info }) {
  const { t, name, channelName } = useAutomationLabels();
  return (
    <div className={s.row}>
      {!rule.channels.length && <small>{t('No channels', 'Aucun canal')}</small>}
      {rule.channels.map((channel, index) => {
        const status = info.channels[channel];
        return (
          <span key={channel} className={a.channel} data-ready={status === 'READY'}>
            {index + 1}. {channelName(rule, channel)} · {status ? name(status) : t('Unchecked', 'Non vérifié')}
          </span>
        );
      })}
    </div>
  );
}

export function PolicyFacts({ policy }) {
  const { name, t, n, channelName } = useAutomationLabels();
  return (
    <div className={s.stack}>
      <div className={s.row}>
        <b>{t('Automation', 'Automatisation')}</b>
        <State enabled={policy.enabled} />
      </div>
      <div className={a.stats}>
        {Object.keys(limits)
          .filter((key) => policy[key] != null)
          .map((key) => (
            <div key={key}>
              <small>{name(key)}</small>
              <b>{n(policy[key])}</b>
            </div>
          ))}
      </div>
      {orderedRules(policy.strategies).map((key) => {
        const rule = policy.strategies[key];
        return (
          <div key={key} className={s.between}>
            <div>
              <b>{name(key)}</b>
              <small>
                {rule.markets.join(', ') || '—'} · {rule.channels.map((code) => channelName(rule, code)).join(' → ') || '—'}
              </small>
            </div>
            <State enabled={rule.enabled} />
          </div>
        );
      })}
    </div>
  );
}

// Also used for conflicts, where the winner may have edited another strategy.
export function Differences({ before, after }) {
  const { t, name, onOff, channelName } = useAutomationLabels();
  const rows = [];
  function compare(title, old, next) {
    if (old !== next)
      rows.push(
        <div className={a.change} key={title}>
          <b>{title}</b>
          <span>
            {old === '' ? '—' : old ?? '—'} → <strong>{next === '' ? '—' : next ?? '—'}</strong>
          </span>
        </div>
      );
  }
  compare(t('Automation', 'Automatisation'), onOff(before.enabled), onOff(after.enabled));
  for (const key of Object.keys(limits)) compare(name(key), before[key], after[key]);
  for (const key of orderedRules(after.strategies)) {
    const old = before.strategies[key],
      next = after.strategies[key];
    compare(name(key), old && onOff(old.enabled), onOff(next.enabled));
    compare(
      name(key) + ' · ' + t('Countries', 'Pays'),
      old?.markets.slice().sort().join(', '),
      next.markets.slice().sort().join(', ')
    );
    compare(
      name(key) + ' · ' + t('Channels', 'Canaux'),
      old?.channels.map((code) => channelName(old, code)).join(' → '),
      next.channels.map((code) => channelName(next, code)).join(' → ')
    );
  }
  return <div className={a.changes}>{rows.length ? rows : <small>{t('No settings changed.', 'Aucun changement.')}</small>}</div>;
}
