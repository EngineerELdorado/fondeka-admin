export const defaultSender = 'fondekamail.com';
export const primarySender = 'fondeka.com';

export function senderDetails({ senderDomain, noReply }) {
  const domain = senderDomain ?? defaultSender;
  if (domain !== defaultSender && domain !== primarySender) throw Error('Unsupported sender domain');
  return {
    domain,
    from: domain === primarySender ? 'service@fondeka.com' : 'noreply@fondekamail.com',
    replyTo: noReply === false ? 'info@fondeka.com' : 'noreply@fondekamail.com',
    noReply: noReply !== false
  };
}

export const homeLink = 'https://www.fondeka.com/HomeScreen?source=email';
export const inactivity = { ACCOUNT_CLOSURE: 'INACTIVE_ACCOUNT', CARD_CLOSURE: 'INACTIVE_CARD' };
export const products = {
  POS: ['Point of sale', 'Point de vente'], LOAN: ['Loans', 'Prêts'], PAYMENT_REQUEST: ['Payment requests', 'Demandes de paiement'],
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
  PRICE_CHANGE: ["Price changes","Changement de tarifs"],
  TERMS_CHANGE: ["Terms of use update","Modification des conditions d’utilisation"],
  PRIVACY_CHANGE: ["Privacy notice update","Modification de la politique de confidentialité"],
  VERIFICATION: ["Identity verification or renewal","Vérification ou renouvellement d’identité"],
  LIMIT_CHANGE: ["Transaction limit changes","Modification des plafonds"],
  PAYMENT_DELAY: ["Payment or settlement delays","Retard de paiement ou de règlement"],
  CARD_REPLACEMENT: ["Card replacement or migration","Remplacement ou migration de cartes"],
  SERVICE_CHANGE: ["Service change or withdrawal","Modification ou arrêt d’un service"],
  CORRECTION: ["Correction to an earlier notice","Rectificatif d’un avis précédent"],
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
    PRICE_CHANGE: [
      "New pricing for [service] from [date]",
      "On [date, time and time zone], the fee for [operation] will change from [old price and currency] to [new price and currency]. [Explain how often the fee applies and any separate provider charges].\n\nFor example, [show the total cost of one transaction before and after the change]. [Explain what happens to existing subscriptions or pending transactions and what customers can do before the change]. Contact support in Fondeka if you have questions.",
      "Nouveaux tarifs de [service] à partir du [date]",
      "Le [date, heure et fuseau horaire], les frais de [opération] passeront de [ancien prix et devise] à [nouveau prix et devise]. [Précisez la fréquence de facturation et les éventuels frais distincts du prestataire].\n\nPar exemple, [indiquez le coût total d’une opération avant et après le changement]. [Expliquez le traitement des abonnements ou opérations en cours et les choix possibles avant le changement]. Pour toute question, contactez l’assistance dans Fondeka."
    ],
    TERMS_CHANGE: [
      "Our terms of use will change on [date]",
      "From [date and time zone], [what changes in the terms and who is affected]. This means [practical impact on your account or service]. Read the updated terms in [location in Fondeka]. [Explain choices and any action needed before the deadline].",
      "Modification des conditions d’utilisation le [date]",
      "À partir du [date et fuseau horaire], [changements et personnes concernées]. Pour votre compte ou votre service, cela signifie [conséquences concrètes]. Consultez les nouvelles conditions dans [rubrique de Fondeka]. [Précisez les choix possibles et les démarches à effectuer avant l’échéance]."
    ],
    PRIVACY_CHANGE: [
      "Changes to how we handle [data category]",
      "From [date], we will [describe the change, its purpose and the data involved]. [Explain who receives the data and how long it is kept]. Review the updated privacy notice in [location]. [Explain how to exercise your choices or ask a question].",
      "Évolution du traitement de [catégorie de données]",
      "À partir du [date], [décrivez le changement, sa finalité et les données concernées]. [Précisez les destinataires et la durée de conservation]. Consultez la politique de confidentialité dans [rubrique]. [Indiquez comment exercer ses choix ou poser une question]."
    ],
    VERIFICATION: [
      "Please review your verification by [date]",
      "To continue using [service], please [required verification step] by [date and time zone]. Open Fondeka and go to [secure section]. [Explain what changes if the deadline passes]. Never send documents, passwords or codes by replying to a message.",
      "Vérifiez votre dossier avant le [date]",
      "Pour continuer à utiliser [service], veuillez [démarche requise] avant le [date et fuseau horaire]. Ouvrez Fondeka et accédez à [rubrique sécurisée]. [Expliquez les conséquences après la date limite]. Ne transmettez jamais de documents, de mots de passe ou de codes en réponse à un message."
    ],
    LIMIT_CHANGE: [
      "New limits for [operation] from [date]",
      "From [date and time zone], your [period or per-transaction] limit for [operation] will change from [old limit and currency] to [new limit and currency]. [Explain how pending transactions are handled and when the limit resets]. Review your limits in [location].",
      "Nouveaux plafonds pour [opération] dès le [date]",
      "À partir du [date et fuseau horaire], votre plafond [période ou par opération] pour [opération] passera de [ancien montant et devise] à [nouveau montant et devise]. [Précisez le traitement des opérations en cours et la date de réinitialisation]. Consultez vos plafonds dans [rubrique]."
    ],
    PAYMENT_DELAY: [
      "Processing delay affecting [service]",
      "Payments submitted [affected period and time zone] may take [expected delay]. Check the status in Fondeka before trying again to avoid paying twice. [When to contact support and how to locate your reference]. Our next update is due by [time and time zone].",
      "Retard de traitement sur [service]",
      "Les paiements lancés [période et fuseau horaire] peuvent prendre [délai estimé]. Pour éviter de payer deux fois, vérifiez leur statut dans Fondeka avant de réessayer. [Quand contacter l’assistance et où trouver la référence]. Prochaine mise à jour prévue avant [heure et fuseau horaire]."
    ],
    CARD_REPLACEMENT: [
      "A change to your [card type] card on [date]",
      "[Explain which cards are affected and why]. From [date and time zone], [what will happen to the current card and its balance]. Open Fondeka and [replacement steps, cost and deadline]. [Explain what to do about recurring payments]. Never share your full card number, PIN or security code.",
      "Changement concernant votre carte [type] le [date]",
      "[Précisez les cartes concernées et la raison]. À partir du [date et fuseau horaire], [sort de la carte actuelle et de son solde]. Ouvrez Fondeka et [démarches, coût et délai de remplacement]. [Précisez les actions à prévoir pour les paiements récurrents]. Ne communiquez jamais le numéro complet de la carte, le code PIN ou le cryptogramme."
    ],
    SERVICE_CHANGE: [
      "Changes to [service] on [date]",
      "From [date and time zone], [service or payment route] will [specific change]. [Explain the impact on current balances, scheduled payments or integrations]. Before then, [required action, deadline and available alternatives]. For assistance, open Fondeka and contact support.",
      "Évolution de [service] le [date]",
      "À partir du [date et fuseau horaire], [service ou moyen de paiement] fera l’objet de [changement précis]. [Précisez les effets sur les soldes, paiements programmés ou intégrations]. D’ici là, [démarches, date limite et solutions disponibles]. En cas de besoin, contactez l’assistance dans Fondeka."
    ],
    CORRECTION: [
      "Correction to our [date] notice about [subject]",
      "Our notice dated [date] stated [incorrect information]. The correct information is [corrected details and effective date]. [Explain what to do now, including if you acted on the earlier message]. We apologize for the confusion.",
      "Rectificatif de notre avis du [date] concernant [objet]",
      "Notre avis du [date] indiquait [information erronée]. Voici l’information correcte. [Détails corrigés et date d’effet]. [Précisez la marche à suivre, y compris si le client a déjà suivi le premier avis]. Nous vous prions de nous excuser pour cette erreur."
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

export const privatePush = ['ACCOUNT_CLOSURE','CARD_CLOSURE','VERIFICATION','CARD_REPLACEMENT','PAYMENT_DELAY','CORRECTION'];
export const blocked = ['BLOCKED_BY_USER','BLOCKED_BY_ADMIN','BLOCKED_BY_PROVIDER'];
const defaults = {
  CARD:['ACTIVE'], GROUP_SAVINGS:['ACTIVE'], RESELLER:['ENABLED'], STORE:['DRAFT','ACTIVE','SUSPENDED'],
  API:['CURRENT'], POS:['CURRENT'], CRYPTO:[], BILL_PAYMENT:[]
};
export const productRule = product => ({ product, exclude:false, statuses:defaults[product] || ['ANY'] });
export function savedRules(filter) {
  return filter.products?.length ? filter.products : filter.product ? [productRule(filter.product)] : [];
}

export const targetingLabels = {
  kycStatuses:['KYC status','Statut KYC'], deviceLanguages:['Device languages','Langues des appareils'],
  cardProductIds:['Card products','Produits de carte'], cardProviderIds:['Card providers','Prestataires de cartes'],
  billProductIds:['Bill products','Produits de facturation'], paymentMethodIds:['Payment methods','Moyens de paiement'],
  paymentProviderIds:['Payment providers','Prestataires de paiement'], transactionStatuses:['Transaction status','Statut de transaction'],
  transactionServices:['Services','Services'], transactionActions:['Operations','Opérations'],
  minCompletedTransactions:['Minimum completed transactions','Minimum d’opérations réussies'],
  maxCompletedTransactions:['Maximum completed transactions','Maximum d’opérations réussies'],
  minCompletedTransactionTotalUsd:['Minimum completed total (USD)','Montant total minimum (USD)'],
  maxCompletedTransactionTotalUsd:['Maximum completed total (USD)','Montant total maximum (USD)'],
  lastTransactionOlderThanDays:['Last transaction older than (days)','Dernière opération datant de plus de (jours)'],
  minTransactionsThisMonth:['Minimum transactions this month','Minimum d’opérations ce mois-ci'],
  maxTransactionsThisMonth:['Maximum transactions this month','Maximum d’opérations ce mois-ci']
};
const states = {
  WALLET:['Wallet','Portefeuille'], BILL_PAYMENTS:['Bill payments','Paiements de factures'], LENDING:['Loans','Prêts'],
  CARD:['Cards','Cartes'], CRYPTO:['Crypto','Crypto'], PAYMENT_REQUEST:['Payment requests','Demandes de paiement'],
  E_SIM:['eSIM','eSIM'], AIRTIME_AND_DATA:['Airtime and data','Crédit et données mobiles'], SAVINGS:['Savings','Épargne'],
  BANK_ACCOUNT:['Bank account','Compte bancaire'], BANK_ACCOUNTS:['Bank accounts','Comptes bancaires'],
  COMMERCE:['Commerce','Commerce'], BUSINESS_API:['Business API','API Business'],
  BUSINESS_TOOLS:['Business tools','Outils professionnels'], OTHER:['Other','Autre'],
  CURRENT:['Current access','Accès en cours'], ANY:['Any status','Tous les statuts'],
  ACTIVE:['Active','Actif'], BLOCKED_BY_USER:['Blocked by user','Bloquée par le client'],
  BLOCKED_BY_ADMIN:['Blocked by admin','Bloquée par un admin'], BLOCKED_BY_PROVIDER:['Blocked by provider','Bloquée par le prestataire'],
  IN_PREPARATION:['In preparation','En préparation'], TERMINATED:['Terminated','Résiliée'],
  FAILED:['Failed','Échec'], PENDING:['Pending','En attente'], APPROVED:['Approved','Approuvé'],
  REJECTED:['Rejected','Refusé'], NONE:['None','Aucun'], INACTIVE:['Inactive','Inactif'], EXPIRED:['Expired','Expiré'],
  PROVISIONALLY_APPROVED:['Provisionally approved','Approuvé provisoirement'],
  ADDITIONAL_VERIFICATION_NEEDED:['Additional verification needed','Vérification complémentaire requise'],
  REVOKED:['Revoked','Révoqué'], ARCHIVED:['Archived','Archivé'], DRAFT:['Draft','Brouillon'],
  SUSPENDED:['Suspended','Suspendu'], INVITED:['Invited','Invité'], LEFT:['Left','Parti'], REMOVED:['Removed','Retiré'],
  ENABLED:['Enabled','Activé'], DISABLED:['Disabled','Désactivé'], COMPLETED:['Completed','Terminé'],
  PAST_DUE_DATE:['Past due','En retard'], STOPPED:['Stopped','Arrêté'], INITIATED:['Initiated','Initié'],
  OPEN:['Open','Ouvert'], CLOSED:['Closed','Fermé'], QUEUED:['Queued','En file'], FINISHED:['Finished','Terminé'],
  PROCESSING:['Processing','En traitement'], UNKNOWN:['Unknown','Inconnu'], SUBMITTED:['Submitted','Soumis'],
  FUNDED:['Funded','Financé'], EXECUTING:['Executing','En cours'], CANCELED:['Canceled','Annulé'],
  MANUAL_INTERVENTION_REQUIRED:['Manual review needed','Intervention manuelle requise']
};
export const optionLabel = (name,t) => states[name] ? t(...states[name]) : String(name).replaceAll('_',' ');

export function targetingSummary(filter,t,catalog = {}) {
  const values = [];
  const rules = savedRules(filter);
  const describe = (key,items) => {
    if (items == null || items === '' || Array.isArray(items) && !items.length) return;
    const label = targetingLabels[key] ? t(...targetingLabels[key]) : key;
    const text = Array.isArray(items) ? items.map(v => {
      if (!key.endsWith('Ids')) return optionLabel(v,t);
      const record = catalog[key]?.find(item => String(item.id) === String(v));
      const name = record?.displayName || record?.name || record?.code;
      return name ? name+' (#'+v+')' : '#'+v;
    }).join(', ') : items;
    values.push(label+' — '+text);
  };
  if (filter.activity==='INACTIVE_CARD' && !rules.some(rule => rule.product==='CARD')) {
    values.push(t('Virtual cards (Active only by default)', 'Cartes virtuelles (actives uniquement par défaut)'));
  }
  for (const rule of rules) {
    const title = products[rule.product] ? t(...products[rule.product]) : rule.product;
    const names = (rule.statuses || []).map(v=>optionLabel(v,t)).join(', ');
    values.push((rule.exclude?t('No matching record for ', 'Aucune correspondance pour '):'')+title+(names?' ('+names+')':''));
    describe('cardProductIds',rule.cardProductIds);
    describe('cardProviderIds',rule.cardProviderIds);
  }
  const criteria = filter.criteria || {};
  for (const [key,value] of Object.entries(criteria)) describe(key,value);
  if (!criteria.transactionStatuses?.length && (rules.some(rule=>rule.product==='BILL_PAYMENT')
    || ['billProductIds','paymentMethodIds','paymentProviderIds','transactionActions','transactionServices'].some(key=>criteria[key]?.length)))
    describe('transactionStatuses',['COMPLETED']);
  return values;
}

function readCriteria(input,t) {
  const result = {};
  for (const [key,value] of Object.entries(input || {})) {
    if (value==null || value==='' || Array.isArray(value) && !value.length) continue;
    if (!Object.hasOwn(targetingLabels,key)) throw Error(t('Unknown filter.','Filtre inconnu.'));
    if (key==='deviceLanguages') {
      const languages = [...new Set(String(value).toLowerCase().split(/[\s,;]+/).filter(Boolean))];
      if (languages.length>50 || languages.some(code => code.length>35 || !/^[a-z]{2,3}([_-][a-z0-9]{2,8})*$/.test(code)))
        throw Error(t('Use up to 50 device language codes such as fr or en.', 'Utilisez au maximum 50 codes de langue comme fr ou en.'));
      if (languages.length) result[key]=languages;
    } else if (Array.isArray(value)) {
      result[key]=key.endsWith('Ids') ? value.map(Number) : value;
    } else {
      const decimal=key.endsWith('Usd');
      if (!(decimal ? /^\d{1,20}(\.\d{1,18})?$/ : /^\d+$/).test(String(value))
        || !decimal && (!Number.isSafeInteger(+value) || +value>2147483647 || key==='lastTransactionOlderThanDays' && (+value<1 || +value>36500)))
        throw Error(t('Check the number for ', 'Vérifiez la valeur de ')+t(...targetingLabels[key]));
      result[key]=decimal ? String(value) : Number(value);
    }
  }
  for (const suffix of ['CompletedTransactions','CompletedTransactionTotalUsd','TransactionsThisMonth']) {
    const min = result['min'+suffix], max = result['max'+suffix];
    if (min == null || max == null) continue;
    // Keep the full precision accepted by the USD filters.
    const units = value => {
      const [whole, fraction=''] = String(value).split('.');
      return BigInt(whole + fraction.padEnd(18,'0'));
    };
    if (units(min)>units(max)) throw Error(t('Minimum exceeds maximum.','Le minimum dépasse le maximum.'));
  }
  if (Object.keys(result).every(key => key.startsWith('min') && Number(result[key])===0)) return {};
  return result;
}

export function initialForm(kind = 'MAINTENANCE', previous = null, now = new Date()) {
  const expiry = new Date(now.getTime() + 7 * 86400000);
  return {
    ...template(kind), kind, previous, everyone: false, countries: '', product: '', products: [], criteria: {},
    activity: inactivity[kind] || 'ANY', inactiveSince: '', from: '', through: '',
    senderDomain: defaultSender, noReply: true, push: true, announcement: true, startsAt: '',
    expiresAt: kind === 'PRICE_CHANGE' ? '' : new Date(expiry.getTime() - expiry.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  };
}

export function toDraft(form, t, now = new Date()) {
  const { kind, previous, everyone, activity, product, from, through, inactiveSince, en, fr } = form;
  const idle = activity === 'INACTIVE_ACCOUNT' || activity === 'INACTIVE_CARD';
  const countries = [...new Set(form.countries.toUpperCase().split(/[\s,;]+/).filter(Boolean))];
  if (previous && !['RESTORED','CORRECTION'].includes(kind)) throw Error(t('Choose a restoration or correction.', 'Choisissez un rétablissement ou un rectificatif.'));
  if (inactivity[kind] && (everyone || activity !== inactivity[kind])) throw Error(t('Check the inactivity filter.', 'Vérifiez le filtre d’inactivité.'));
  if (kind === 'REGION_EXIT' && (everyone || !countries.length)) throw Error(t('Select affected countries.', 'Précisez les pays concernés.'));
  let filter = { everyone };
  if (previous) filter = { previous };
  else if (!everyone) {
    const criteria = readCriteria(form.criteria,t);
    const rules = form.products || [];
    for (const rule of rules) {
      if (!['BILL_PAYMENT','CRYPTO'].includes(rule.product) && !rule.statuses?.length)
        throw Error(t('Select a product status or choose any status.','Choisissez un statut ou tous les statuts.'));
      if (rule.product==='BILL_PAYMENT' && criteria.transactionActions?.some(action =>
          !['PAY_TV_SUBSCRIPTION','PAY_ELECTRICITY_BILL','PAY_INTERNET_BILL','PAY_WATER_BILL'].includes(action)))
        throw Error(t('Choose only bill payment operations or remove the bill payment filter.', 'Choisissez des opérations de paiement de factures ou retirez le filtre de facturation.'));
      if (rule.product==='CARD' && rule.exclude && activity==='INACTIVE_CARD')
        throw Error(t('Card inactivity needs a matching card.', 'L’inactivité requiert une carte correspondante.'));
    }
    if (!countries.length && !product && !from && !through && activity === 'ANY' && !rules.length && !Object.keys(criteria).length)
      throw Error(t('Add a filter or explicitly select everyone.', 'Ajoutez un filtre ou sélectionnez tous les clients.'));
    if (countries.some(c => !/^[A-Z]{2}$/.test(c))) throw Error(t('Use two-letter country codes.', 'Utilisez les codes pays à deux lettres.'));
    if (from && through && from > through) throw Error(t('Check the signup dates.', 'Vérifiez les dates d’inscription.'));
    if (idle && (!inactiveSince || inactiveSince > now.toISOString().slice(0, 10)))
      throw Error(t('Select a cutoff up to today.', 'Choisissez une date limite au plus tard aujourd’hui.'));
    filter = { everyone, countries, product: product || null, activity, from: from || null, through: through || null, inactiveSince: idle ? inactiveSince : null };
    if (rules.length) filter.products = rules;
    if (Object.keys(criteria).length) filter.criteria = criteria;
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
  const { domain: senderDomain, noReply } = senderDetails(form);
  return { kind, filter, en, fr, channels, senderDomain, noReply, startsAt: form.startsAt ? start.toISOString() : null, expiresAt: end.toISOString() };
}
