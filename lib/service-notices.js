export const homeLink = 'https://www.fondeka.com/HomeScreen';
export const inactivity = { ACCOUNT_CLOSURE: 'INACTIVE_ACCOUNT', CARD_CLOSURE: 'INACTIVE_CARD' };
export const products = {
  API: ['Business API', 'API Business'], CARD: ['Virtual cards', 'Cartes virtuelles'], ESIM: ['eSIM', 'eSIM'],
  SAVINGS: ['Savings', 'Épargne'], GROUP_SAVINGS: ['Group savings', 'Épargne collective'],
  RESELLER: ['Resellers', 'Revendeurs'], STORE: ['Stores', 'Boutiques'], CRYPTO: ['Crypto', 'Crypto'],
  BILL_PAYMENT: ['Bill payments', 'Paiements de factures']
};
export const activities = {
  ANY: ['Any activity', 'Toute activité'], TRANSACTED: ['Successful transaction', 'Transaction réussie'],
  NEVER_TRANSACTED: ['No successful transaction', 'Aucune transaction réussie'],
  INACTIVE_ACCOUNT: ['Account inactivity', 'Inactivité du compte'], INACTIVE_CARD: ['Card inactivity', 'Inactivité de la carte']
};
export const kinds = {
  MAINTENANCE: ['Planned maintenance', 'Maintenance prévue'],
  OUTAGE: ['Service interruption', 'Interruption de service'],
  RESTORED: ['Service restored', 'Rétablissement du service'],
  ACCOUNT_CLOSURE: ['Inactive account closure', 'Clôture de compte inactif'],
  CARD_CLOSURE: ['Inactive card closure', 'Fermeture de carte inactive'],
  REGION_EXIT: ['Regional service withdrawal', 'Arrêt de service par région'],
  SECURITY: ['Security alert', 'Alerte de sécurité'],
  REGULATORY: ['Regulatory notice', 'Information réglementaire']
};

export function template(kind) {
  const [subject, body, objet, texte] = {
    MAINTENANCE: [
      'Planned maintenance on [date]', 'We will be working on [service] from [start and time zone] to [end and time zone]. During this time, [impact]. Please plan any affected transactions accordingly. We will let you know when service resumes.',
      'Maintenance prévue le [date]', 'Nous interviendrons sur [service] du [début et fuseau horaire] au [fin et fuseau horaire]. Pendant cette période, [impact]. Pensez à en tenir compte pour vos opérations. Nous vous informerons dès la reprise du service.'
    ],
    OUTAGE: [
      'Interruption affecting [service]', 'Since [time and time zone], [impact]. Our team is working to restore service. If a transaction is pending, check its status before trying again. Our next update is due by [time and time zone].',
      'Interruption de [service]', 'Depuis [heure et fuseau horaire], [impact]. Notre équipe travaille au rétablissement du service. Si une opération est en attente, vérifiez son statut avant de réessayer. Nous vous tiendrons au courant avant [heure et fuseau horaire].'
    ],
    RESTORED: [
      'Service restored for [service]', '[Service] has been available again since [time and time zone]. If a transaction still looks incorrect, contact support with the transaction reference.',
      'Rétablissement de [service]', '[Service] est de nouveau disponible depuis [heure et fuseau horaire]. Si vous constatez une anomalie, contactez l’assistance en précisant la référence de l’opération.'
    ],
    ACCOUNT_CLOSURE: [
      'Your inactive Fondeka account is scheduled to close', 'Due to inactivity, your Fondeka account is scheduled to close on [date and time zone].\n\nBefore that date, [required steps and how any balance will be handled]. Open Fondeka to review your account or contact support if you believe this is a mistake.\n\nAfter closure, you will need to contact support to request reopening.',
      'Clôture prévue de votre compte Fondeka inactif', 'En raison de son inactivité, la clôture de votre compte Fondeka est prévue le [date et fuseau horaire].\n\nAvant cette date, [démarches à suivre et traitement du solde éventuel]. Ouvrez Fondeka pour consulter votre compte ou contactez l’assistance si vous pensez qu’il s’agit d’une erreur.\n\nAprès la clôture, vous devrez contacter l’assistance pour demander la réouverture de votre compte.'
    ],
    CARD_CLOSURE: [
      'An inactive Fondeka card is scheduled to close', 'At least one of your virtual cards has been inactive since before [date]. Closure of the affected card is scheduled for [date and time zone].\n\nOpen Fondeka to review your cards. [Required steps and how any card balance will be handled]. If you have questions, contact support.',
      'Fermeture prévue d’une carte Fondeka inactive', 'Au moins une de vos cartes virtuelles est inactive depuis une date antérieure au [date]. Sa fermeture est prévue le [date et fuseau horaire].\n\nOuvrez Fondeka pour consulter vos cartes. [Démarches à suivre et traitement du solde éventuel]. Pour toute question, contactez l’assistance.'
    ],
    REGION_EXIT: [
      'Change to [service] in [region]', 'From [date and time zone], [service] will no longer be available in [region]. This affects you as follows. [Impact and steps to take before the deadline].',
      'Changement concernant [service] en [région]', 'À compter du [date et fuseau horaire], [service] ne sera plus disponible en [région]. [Conséquences et démarches à effectuer avant la date limite].'
    ],
    SECURITY: [
      'Protect your Fondeka account from impersonation', 'Never share your PIN, password or one-time code with anyone, even someone who claims to work for Fondeka. If you receive a suspicious request, stop the conversation and open Fondeka directly to contact support. Report any unfamiliar transaction immediately.',
      'Protégez votre compte Fondeka contre les usurpations d’identité', 'Ne communiquez jamais votre code PIN, votre mot de passe ou votre code à usage unique, même à une personne qui prétend travailler pour Fondeka. En cas de demande suspecte, interrompez la conversation et ouvrez directement Fondeka pour contacter l’assistance. Signalez immédiatement toute opération inconnue.'
    ],
    REGULATORY: [
      'Important update about [service]', 'From [date and time zone], [change and reason]. This affects [scope]. [Action required, deadline and how to get help].',
      'Information importante concernant [service]', 'À partir du [date et fuseau horaire], [changement et motif]. Cette mesure concerne [périmètre]. [Démarches, délai et aide disponible].'
    ]
  }[kind];
  return { en: { subject, body }, fr: { subject: objet, body: texte } };
}

export function initialForm(kind = 'MAINTENANCE', previous = null, now = new Date()) {
  const expiry = new Date(now.getTime() + 7 * 86400000);
  return {
    ...template(kind), kind, previous, everyone: false, countries: '', product: '',
    activity: inactivity[kind] || 'ANY', inactiveSince: '', from: '', through: '',
    push: true, announcement: true, startsAt: '',
    expiresAt: new Date(expiry.getTime() - expiry.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  };
}

export function toDraft(form, t, now = new Date()) {
  const { kind, previous, everyone, activity, product, from, through, inactiveSince, en, fr } = form;
  const idle = activity === 'INACTIVE_ACCOUNT' || activity === 'INACTIVE_CARD';
  const countries = [...new Set(form.countries.toUpperCase().split(/[\s,;]+/).filter(Boolean))];
  if (previous && kind !== 'RESTORED') throw Error(t('Choose a restoration notice.', 'Choisissez un avis de rétablissement.'));
  if (inactivity[kind] && (everyone || activity !== inactivity[kind])) throw Error(t('Check the inactivity filter.', 'Vérifiez le filtre d’inactivité.'));
  if (kind === 'REGION_EXIT' && (everyone || !countries.length)) throw Error(t('Select affected countries.', 'Précisez les pays concernés.'));
  let filter = { everyone };
  if (previous) filter = { previous };
  else if (!everyone) {
    if (!countries.length && !product && !from && !through && activity === 'ANY')
      throw Error(t('Add a filter or explicitly select everyone.', 'Ajoutez un filtre ou sélectionnez tous les clients.'));
    if (countries.some(c => !/^[A-Z]{2}$/.test(c))) throw Error(t('Use two-letter country codes.', 'Utilisez les codes pays à deux lettres.'));
    if (from && through && from > through) throw Error(t('Check the signup dates.', 'Vérifiez les dates d’inscription.'));
    if (idle && (!inactiveSince || inactiveSince > now.toISOString().slice(0, 10)))
      throw Error(t('Select a cutoff up to today.', 'Choisissez une date limite au plus tard aujourd’hui.'));
    filter = { everyone, countries, product: product || null, activity, from: from || null, through: through || null, inactiveSince: idle ? inactiveSince : null };
  }
  for (const copy of [en, fr]) {
    if ([copy.subject, copy.body].some(value => !value.trim() || /\[[^\]]+\]/.test(value)))
      throw Error(t('Complete the bracketed details in both languages.', 'Complétez les champs entre crochets dans les deux langues.'));
  }
  const start = form.startsAt ? new Date(form.startsAt) : now;
  const end = new Date(form.expiresAt);
  if (!(start >= now && end > start && end - now <= 366 * 86400000))
    throw Error(t('Check the schedule and expiry within the next year.', 'Vérifiez la période d’envoi et la fin dans les douze prochains mois.'));
  const channels = ['EMAIL'];
  if (form.push) channels.push('PUSH');
  if (form.announcement) channels.push('ANNOUNCEMENT');
  return { kind, filter, en, fr, channels, startsAt: form.startsAt ? start.toISOString() : null, expiresAt: end.toISOString() };
}
