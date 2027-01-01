// Each plan stores its own editable snapshot. Existing plans never inherit new copy or timing.
export const offers = {
  API_ACCESS: ['Business API · paid access', 'API Business · activation payante'],
  BUSINESS_API: ['Business API · first live payment', 'API Business · premier paiement en production'],
  BUY_CARD: ['Virtual cards · first purchase', 'Cartes virtuelles · premier achat'],
  RESELLER: ['Resellers · confirmed enrollment', 'Revendeurs · inscription confirmée'],
  BILL_PAYMENT: ['Bill payments · any bill', 'Factures · tout fournisseur']
};

export function billName(code, products = []) {
  if (code === 'CANAL_PLUS_RWANDA') return 'Canal+ Rwanda';
  const display = products.find((item) => item.code === code)?.name;
  if (display && display !== code && !/https?:|www\.|[{}\n\r]/i.test(display)) return display.slice(0, 65);
  return String(code || '')
    .replace(/^CANAL_PLUS_/, 'Canal+ ')
    .replaceAll('_', ' ');
}

export function goalLabel(plan, t, action, products) {
  if (plan.goal === 'BILL_PRODUCT') return billName(plan.billCode, products);
  return offers[plan.goal] ? t(...offers[plan.goal]) : action(plan.goal);
}

export function goalExplanation(goal, t) {
  switch (goal) {
    case 'API_ACCESS':
      return t(
        'An API or bundle purchase request counts as a trial. Only verified payments count as sales. Existing access, including free access, stops outreach.',
        'Une demande d’achat de l’API ou du pack compte comme essai. Seuls les paiements vérifiés comptent comme ventes. Tout accès valide, même gratuit, arrête les relances.'
      );
    case 'BUSINESS_API':
      return t(
        'A successful SANDBOX test or a recorded LIVE transaction counts as a trial. A completed, unrefunded LIVE payment for the account’s business activates the goal.',
        'Un test SANDBOX réussi ou une transaction LIVE enregistrée compte comme essai. Un paiement LIVE réussi et non remboursé pour cette entreprise atteint l’objectif.'
      );
    case 'RESELLER':
      return t(
        'An enrollment payment request counts as a trial. Activation requires confirmed enrollment. A wallet deposit alone is insufficient. Suspended and removed resellers are excluded from outreach.',
        'La demande de paiement de l’inscription compte comme essai. L’inscription doit être confirmée. Un simple dépôt ne suffit pas. Les revendeurs suspendus ou supprimés sont exclus des relances.'
      );
    case 'BILL_PAYMENT':
      return t(
        'Any recorded TV, water, electricity or internet payment counts as a trial. A successful, unrefunded payment in any of these categories activates the goal.',
        'Un paiement enregistré pour la télévision, l’eau, l’électricité ou internet compte comme essai. Un paiement réussi et non remboursé dans une de ces catégories atteint l’objectif.'
      );
    case 'BILL_PRODUCT':
      return t(
        'Only transactions for this exact bill product count as trials. A successful, unrefunded payment for the same product activates the goal.',
        'Seules les opérations sur ce produit précis comptent comme essais. Un paiement réussi et non remboursé pour ce même produit atteint l’objectif.'
      );
    default:
      return t(
        'A recorded transaction for this action counts as a trial. Activation requires a completed, unrefunded transaction for the same action.',
        'Une transaction enregistrée pour cette action compte comme essai. L’activation exige une transaction réussie et non remboursée pour la même action.'
      );
  }
}

// Start with an outcome. Use examples to illustrate a product without implying an exhaustive list.
const cards = [
  [
    'A card for international platforms',
    'ChatGPT, Spotify, AliExpress and many more sites… Millions of merchants accept Mastercard worldwide. Open Cards to order your virtual card.',
    'Une carte acceptée à l’international',
    'ChatGPT, Spotify, AliExpress et bien d’autres sites… Des millions de commerçants acceptent Mastercard. Commandez votre carte virtuelle dans Cartes.'
  ],
  [
    'Reach new customers online',
    'Top up Fondeka with Mobile Money for online ads. For example, use your virtual card to boost a Facebook post featuring your shop.',
    'Faites connaître votre boutique',
    'Alimentez Fondeka via Mobile Money pour vos pubs en ligne. Par exemple, boostez une publication Facebook avec votre carte virtuelle.'
  ],
  [
    'Preparing for an interview?',
    'Use your virtual card to subscribe to an AI tool like ChatGPT or Claude. Ask it to turn a job description into practice questions.',
    'Un entretien à préparer ?',
    'Abonnez-vous à un outil d’IA comme ChatGPT ou Claude avec votre carte virtuelle. Demandez-lui de simuler un entretien à partir de l’offre.'
  ],
  [
    'Found something you like online?',
    'On sites like AliExpress, you can check out with your own Fondeka virtual card without borrowing someone else’s.',
    'Un article repéré en ligne ?',
    'Sur des sites comme AliExpress, validez votre panier avec votre propre carte virtuelle Fondeka, sans emprunter celle d’un proche.'
  ],
  [
    'Music for your daily commute',
    'Take your playlists with you on the bus or in a taxi. Use your virtual card for a music subscription like Spotify Premium.',
    'Vos playlists sur le trajet',
    'Dans le bus ou en taxi, emportez vos playlists. Utilisez votre carte virtuelle pour un abonnement musical comme Spotify Premium.'
  ],
  [
    'No Mobile Money at checkout?',
    'Top up your Fondeka wallet with Mobile Money, load your virtual card, then choose card payment at checkout.',
    'Le site ne prend pas Mobile Money ?',
    'Alimentez votre portefeuille Fondeka via Mobile Money, rechargez votre carte virtuelle, puis choisissez le paiement par carte.'
  ],
  [
    'Trying a new product for your shop?',
    'Order a sample on a marketplace like Alibaba with your virtual card. Try the product yourself before offering it to customers.',
    'Un nouveau produit en boutique ?',
    'Sur une plateforme comme Alibaba, commandez un échantillon avec votre carte virtuelle pour le tester avant de le proposer à vos clients.'
  ],
  [
    'Keep track of your subscriptions',
    'Music, AI tools, work apps and more… Use one Fondeka virtual card for subscriptions and find each payment in your card history.',
    'Vos abonnements au même endroit',
    'Musique, IA, applis et bien plus… Regroupez vos abonnements sur une carte virtuelle Fondeka et retrouvez chaque paiement dans son historique.'
  ],
  [
    'From an idea to an ad',
    'One card, many uses. For example, subscribe to ChatGPT to write an ad and promote it on Facebook. Open Cards to get your virtual card.',
    'De l’idée à la publicité',
    'Une carte, plusieurs usages. Par exemple, abonnez-vous à ChatGPT pour rédiger une pub et sponsorisez-la sur Facebook. Ouvrez Cartes.'
  ]
];

// A sale ends the access plan. Integration guidance belongs to the separate LIVE goal.
const access = [
  [
    'Automate payments for your business',
    'Integrate Fondeka’s Business API into your website or app to accept Mobile Money payments and receive confirmations automatically.',
    'Automatisez vos encaissements',
    'Intégrez l’API Business de Fondeka à votre site ou à votre application pour accepter les paiements Mobile Money et recevoir les confirmations.'
  ],
  [
    'See your sales in your wallet',
    'Each confirmed collection credits the net amount to your Fondeka wallet, so you can keep track of the money your business receives.',
    'Vos recettes dans votre portefeuille',
    'Dès qu’un encaissement est confirmé, son montant net rejoint votre portefeuille Fondeka. Vous pouvez y suivre les recettes de votre activité.'
  ],
  [
    'Test payments without moving money',
    'After activation, simulate payments in SANDBOX. Switch to LIVE once your account and payment method are approved.',
    'Testez votre intégration sans argent réel',
    'Après activation, simulez des paiements en SANDBOX. Passez en LIVE une fois votre compte et le moyen de paiement validés.'
  ],
  [
    'Confirm payments without screenshots',
    'Your app can verify a payment directly with Fondeka and let your customer know as soon as it’s confirmed.',
    'Confirmez sans capture d’écran',
    'Votre application peut vérifier le paiement directement auprès de Fondeka et informer le client dès que la transaction est confirmée.'
  ],
  [
    'Find the right payment faster',
    'Business API links each transaction to your order reference so your team can find the payment when a customer gets in touch.',
    'Retrouvez le bon paiement plus vite',
    'L’API Business relie chaque transaction à votre référence de commande. Votre équipe peut retrouver le bon paiement quand un client vous contacte.'
  ],
  [
    'One integration for multiple networks',
    'Offer customers the Mobile Money networks available in their market without building a separate connection for each operator.',
    'Plusieurs réseaux, une seule intégration',
    'Proposez à vos clients les réseaux Mobile Money disponibles dans leur pays sans développer une connexion distincte pour chaque opérateur.'
  ],
  [
    'Automate outgoing payments too',
    'Once payouts are enabled, your app can send payments and track their status through the same Business API.',
    'Automatisez aussi vos versements',
    'Une fois les décaissements activés, votre application peut envoyer des paiements et suivre leur statut via la même API Business.'
  ],
  [
    'Spend less time reconciling sales',
    'Your software can use Business API references to match confirmed payments to sales, saving your team manual data entry.',
    'Faites vos comptes plus facilement',
    'Votre logiciel peut rapprocher les paiements confirmés de vos ventes grâce aux références de l’API Business. Moins de saisie pour votre équipe.'
  ],
  [
    'Ready to connect your app?',
    'Activate Business API in Fondeka to connect your app, automate collections and track transactions in one place.',
    'Prêt à intégrer les paiements ?',
    'Activez l’API Business dans Fondeka pour connecter votre application, automatiser vos encaissements et suivre vos transactions au même endroit.'
  ]
];

const api = [
  [
    'Test payments in your app',
    'Simulate a payment in SANDBOX to see how your app receives confirmation without moving real money.',
    'Testez les paiements dans votre appli',
    'Simulez un paiement en SANDBOX pour voir comment votre application reçoit la confirmation, sans utiliser d’argent réel.'
  ],
  [
    'Keep track after checkout closes',
    'Even if a customer closes the page, your server can receive a payment update from Fondeka and verify the status.',
    'Votre client a fermé la page ?',
    'Même si le client ferme la page, votre serveur peut recevoir la notification de Fondeka et vérifier le statut du paiement.'
  ],
  [
    'Show customers what happens next',
    'Test pending and declined payments in SANDBOX so your app can tell customers when to wait and when to try again.',
    'Un statut clair pour vos clients',
    'Testez les paiements en attente et les refus en SANDBOX. Votre application pourra expliquer au client s’il doit patienter ou réessayer.'
  ],
  [
    'Start accepting real payments',
    'Once your account and payment method are approved, connect your app to LIVE so customers can pay your business.',
    'Passez aux encaissements réels',
    'Après validation de votre compte et du moyen de paiement, connectez votre application en LIVE pour recevoir les paiements de vos clients.'
  ],
  [
    'Process each payment once',
    'Test a repeat notification in SANDBOX so your app processes a confirmed payment only once, even if the same update arrives twice.',
    'Évitez les doubles confirmations',
    'Une notification peut arriver deux fois. Testez ce cas en SANDBOX pour que votre application ne traite chaque paiement qu’une fois.'
  ],
  [
    'Answer payment questions faster',
    'Store the Fondeka reference alongside your own so your team can look up a payment’s status from your app.',
    'Répondez plus vite à vos clients',
    'Conservez la référence Fondeka avec votre référence interne. Votre équipe pourra retrouver le statut d’un paiement depuis votre application.'
  ],
  [
    'Automate payment checks',
    'Your server can match a confirmed payment to the expected amount and currency before updating the order.',
    'Automatisez la validation des paiements',
    'Votre serveur peut comparer le montant et la devise attendus avec le paiement confirmé avant de mettre à jour la commande.'
  ],
  [
    'Track your business income',
    'Match payment confirmations to the net amounts credited to your Fondeka wallet so your team can reconcile sales more easily.',
    'Suivez vos recettes',
    'Reliez les confirmations de paiement aux montants nets versés dans votre portefeuille Fondeka pour faciliter le suivi de vos ventes.'
  ],
  [
    'Open payments to your customers',
    'Once approved for LIVE, offer the payment methods enabled for your business and follow your first collection in Fondeka.',
    'Ouvrez le paiement à vos clients',
    'Dès que votre accès LIVE est validé, activez les moyens de paiement autorisés sur votre site et suivez votre premier encaissement dans Fondeka.'
  ]
];

const reseller = [
  [
    'Add a service to your shop',
    'Become a Fondeka reseller and earn commission on eligible sales, such as selected electricity top-ups and TV renewals.',
    'Un service de plus dans votre boutique',
    'Devenez revendeur Fondeka et touchez une commission sur les ventes éligibles, comme les recharges d’électricité ou les réabonnements TV.'
  ],
  [
    'What could a sale earn you?',
    'A customer wants to renew a TV subscription. Pick an eligible package in the reseller catalogue to see an example commission.',
    'Que vous rapporterait une vente ?',
    'Un client veut renouveler son abonnement TV ? Le catalogue revendeur vous montre un exemple de commission pour une formule éligible.'
  ],
  [
    'Put commissions to work',
    'Convert available commissions into Fondeka wallet funds. You could use them for your next customer’s top-up, for example.',
    'Préparez la prochaine vente',
    'Convertissez vos commissions disponibles en solde Fondeka. Vous pouvez par exemple vous en servir pour la prochaine recharge d’un client.'
  ],
  [
    'Help neighbours pay for electricity',
    'Offer electricity services from your reseller catalogue so neighbours can pay nearby and you can earn on eligible sales.',
    'Un voisin cherche où payer le courant ?',
    'Proposez les services d’électricité de votre catalogue aux habitants du quartier. Les ventes éligibles vous rapportent une commission.'
  ],
  [
    'One visit, more ways to help',
    'A customer renewing TV might also need electricity. Use your reseller catalogue to offer more of the services your customers ask for.',
    'Un même client, plusieurs besoins',
    'Un client vient pour la télé ? S’il cherche aussi où régler l’électricité, proposez les services disponibles dans votre catalogue revendeur.'
  ],
  [
    'What should you offer first?',
    'Compare example commissions for the services people ask for most. Start with the ones that fit your customers’ needs.',
    'Quels services proposer en premier ?',
    'Comparez les exemples de commission sur les produits les plus demandés chez vous. Choisissez ceux qui conviennent à votre clientèle.'
  ],
  [
    'See what each sale earns',
    'Use your reseller history to match commissions to sales and tell which earnings are still pending and which are available.',
    'Retrouvez ce que chaque vente rapporte',
    'L’historique revendeur relie chaque commission à sa vente. Distinguez les commissions en attente de celles déjà disponibles.'
  ],
  [
    'Give customers a reason to return',
    'Recurring services like TV renewals can bring people back to your shop. Find eligible services in the reseller catalogue.',
    'Faites revenir vos clients',
    'Avec un service régulier comme le réabonnement TV, vous donnez à vos clients une raison de revenir. Repérez les offres éligibles dans le catalogue.'
  ],
  [
    'Turn your phone into a sales counter',
    'Electricity, TV and more depending on your catalogue… Join the reseller programme to earn commission on eligible sales.',
    'Votre téléphone devient un point de vente',
    'Électricité, télé et autres services selon votre catalogue… Inscrivez-vous dans Revendeur pour toucher une commission sur les ventes éligibles.'
  ]
];

const generalBills = [
  [
    'Skip the trip to a payment counter',
    'Water, power, TV and more… Choose your provider in Bills and pay from your phone without leaving home.',
    'Évitez la file au guichet',
    'Eau, électricité, télé… Dans Factures, choisissez votre fournisseur et réglez depuis votre téléphone, sans quitter la maison.'
  ],
  [
    'Help family from a distance',
    'You could pay your parents’ electricity bill, for example. Ask them for their reference and choose their provider in Bills.',
    'Un coup de main à vos proches',
    'Vous pouvez par exemple régler l’électricité de vos parents à distance. Demandez-leur la référence et choisissez le fournisseur dans Factures.'
  ],
  [
    'Need proof of payment?',
    'Find the date and reference of a confirmed bill payment in your Fondeka history, even if you lose the paper receipt.',
    'La preuve de paiement à portée de main',
    'Après confirmation, retrouvez la référence et la date du paiement dans votre historique Fondeka, même si vous avez égaré le reçu papier.'
  ],
  [
    'Watching a match together?',
    'Planning a match night? Renew your TV subscription from home. Choose your provider and package in Bills.',
    'Un match à regarder en famille ?',
    'Avant le coup d’envoi, pensez à renouveler votre abonnement TV. Dans Factures, sélectionnez votre opérateur et la formule qui vous convient.'
  ],
  [
    'Keep your shop open',
    'Take care of a water bill right from the counter. Choose your provider in Bills and pay without shutting the shop for a trip across town.',
    'Gardez votre boutique ouverte',
    'Pas besoin de fermer boutique pour régler une facture d’eau. Sélectionnez votre fournisseur dans Factures et payez depuis votre comptoir.'
  ],
  [
    'Video call coming up?',
    'Get your home connection ready for a meeting. If your internet provider is listed in Bills, you can renew there from your phone.',
    'Une réunion vidéo en vue ?',
    'Préparez votre connexion depuis chez vous. Si votre fournisseur figure dans Factures, vous pouvez y renouveler votre abonnement internet.'
  ],
  [
    'Did that payment go through?',
    'Look up the first payment in your history before trying again. Its status tells you if confirmation is still pending.',
    'Une facture déjà réglée ?',
    'Avant de payer une deuxième fois, retrouvez le statut du premier règlement dans votre historique. Vous saurez si la confirmation est encore en cours.'
  ],
  [
    'Keep track of household bills',
    'Use Fondeka history to look back at household payments. Compare two months of electricity bills, for example.',
    'Les comptes de la maison en un coup d’œil',
    'Retrouvez les paiements du foyer dans votre historique Fondeka. Vous pouvez par exemple comparer deux mois d’électricité.'
  ],
  [
    'Away from home when a bill is due?',
    'Keep your household payments on track while travelling. Have your customer reference handy and pay from your phone in Bills.',
    'En déplacement le jour de l’échéance ?',
    'Même loin de chez vous, gardez la main sur vos factures. Ouvrez Factures avec votre référence client pour régler depuis votre téléphone.'
  ]
];

const tvBills = (product) => [
  [
    'Plan a night in',
    'A family film, a match with friends or something else? Renew ' + product + ' from your sofa with your subscriber number in Bills.',
    'Votre soirée télé, sans détour',
    'Un film en famille, un match entre amis… Renouvelez votre abonnement ' + product + ' depuis votre canapé. Ouvrez Factures avec votre numéro d’abonné.'
  ],
  [
    'Help family in another town',
    'Use their subscriber number to renew ' + product + ' on your phone, even when you live in different towns.',
    'Vos proches habitent loin ?',
    'Avec leur numéro d’abonné, vous pouvez renouveler ' + product + ' depuis votre téléphone, même si vous habitez dans des villes différentes.'
  ],
  [
    'Find a package for the family',
    'Sports, films, children’s shows and more… Explore the ' + product + ' packages available for your subscription and pick one that suits you.',
    'Quelle formule pour toute la famille ?',
    'Sport, cinéma, jeunesse… Retrouvez les formules ' + product + ' disponibles pour votre abonnement et choisissez celle qui vous convient.'
  ],
  [
    'Having friends over?',
    'Get ready before your guests arrive. Choose ' + product + ' in Bills and renew your TV subscription without leaving home.',
    'Une soirée entre amis en vue ?',
    'Préparez la soirée depuis la maison. Sélectionnez ' + product + ' dans Factures et réabonnez-vous avant de recevoir vos invités.'
  ]
];

const powerBills = (product) => [
  [
    'Pay for electricity from home',
    'Select ' + product + ' in Bills and use your meter or customer reference to pay for electricity without a trip to the counter.',
    'L’électricité sans passer au guichet',
    'Dans Factures, choisissez ' + product + ' et réglez l’électricité depuis votre téléphone avec la référence de votre compteur ou de votre contrat.'
  ],
  [
    'Help keep the lights on for family',
    'Use your parents’ ' + product + ' reference to pay for electricity from your own phone, even when you live far apart.',
    'Du courant pour vos proches',
    'Même à distance, vous pouvez régler l’électricité de vos proches avec leur référence ' + product + '. Ils évitent ainsi un déplacement.'
  ],
  [
    'Stay at the counter',
    'Pay for your shop’s electricity with ' + product + ' in Bills and stay available to serve customers.',
    'Gardez votre boutique ouverte',
    'Pour régler l’électricité du magasin, choisissez ' + product + ' dans Factures. Vous restez sur place pour servir vos clients.'
  ],
  [
    'Paying for a home and a shop?',
    'Use the correct meter or customer reference for each ' + product + ' payment. Find both electricity payments in your history.',
    'Maison et boutique à gérer ?',
    'Pour chaque règlement ' + product + ', utilisez la référence du bon compteur ou contrat. Retrouvez ensuite les paiements dans votre historique.'
  ]
];

const waterBills = (product) => [
  [
    'Skip the queue for water bills',
    'Use the customer reference on your ' + product + ' bill to pay for water from home. Start in Bills.',
    'Réglez l’eau sans faire la queue',
    'Gardez votre facture ' + product + ' à portée de main. Dans Factures, utilisez la référence client pour régler depuis chez vous.'
  ],
  [
    'Pay a family water bill from afar',
    'Help your parents avoid a trip. Use their customer reference to pay a water bill with ' + product + ' from another town.',
    'La facture d’eau de vos parents ?',
    'Même depuis une autre ville, réglez leur facture ' + product + ' avec leur référence client. Ils évitent ainsi un déplacement.'
  ],
  [
    'Keep the shop open',
    'Pay your shop’s water bill from the counter. Choose ' + product + ' in Bills and stay available to serve customers.',
    'Gardez votre boutique ouverte',
    'Réglez la facture d’eau de votre boutique depuis votre comptoir. Avec ' + product + ' dans Factures, vous restez disponible pour vos clients.'
  ],
  [
    'Travelling when the bill arrives?',
    'Ask for a photo of your water bill so you have the reference. Choose ' + product + ' in Bills and pay from wherever you are.',
    'En voyage quand la facture arrive ?',
    'Une photo de votre facture d’eau vous donne la référence à saisir dans Factures. Choisissez ' + product + ' pour payer à distance.'
  ]
];

const internetBills = (product) => [
  [
    'Get ready for a video call',
    'Renew your ' + product + ' internet connection from your phone. Enter your customer reference in Bills and skip the trip.',
    'Une réunion en ligne à préparer ?',
    'Renouvelez votre connexion ' + product + ' depuis votre téléphone. Dans Factures, utilisez votre référence client pour régler sans vous déplacer.'
  ],
  [
    'Help family stay connected',
    'Help a relative get ready for online classes, for example. Use their customer reference to renew ' + product + ' from a distance.',
    'Votre famille compte sur sa connexion ?',
    'Pour les cours en ligne par exemple, aidez un proche à renouveler son abonnement ' + product + ' à distance avec sa référence client.'
  ],
  [
    'Taking orders online?',
    'Renew the shop’s ' + product + ' internet plan from the counter. Open Bills and keep serving customers while you do it.',
    'Votre commerce prend des commandes en ligne ?',
    'Renouvelez l’abonnement internet ' + product + ' du magasin sans quitter le comptoir. Choisissez votre fournisseur dans Factures.'
  ],
  [
    'Coming home soon?',
    'Take care of your ' + product + ' internet renewal while you’re away. That’s one less errand when you get home.',
    'Bientôt de retour à la maison ?',
    'Préparez votre retour en réglant votre abonnement ' + product + ' depuis votre téléphone. Vous n’avez pas besoin de passer en agence.'
  ]
];

const fallbackBills = (product) => [
  [
    'Spend less time in queues',
    'Choose ' + product + ' in Bills and use your customer reference to pay from home and keep a record.',
    'Passez moins de temps au guichet',
    'Choisissez ' + product + ' dans Factures. Avec votre référence client, vous pouvez régler depuis chez vous et garder une trace du paiement.'
  ],
  [
    'Help someone in another town',
    'Use their customer reference to pay ' + product + ' from your phone even if you live in different towns.',
    'Un service à rendre à un proche ?',
    'Avec sa référence client, vous pouvez régler ' + product + ' à distance, même si vous habitez dans des villes différentes.'
  ],
  [
    'Pay during a break',
    'Take care of ' + product + ' without leaving work. Open Bills and use the customer reference from your provider.',
    'Un règlement pendant la pause ?',
    'Inutile de quitter le travail pour régler ' + product + '. Ouvrez Factures et utilisez la référence indiquée par votre fournisseur.'
  ],
  [
    'Travelling when a bill is due?',
    'Keep your reference handy to pay ' + product + ' from your phone while you’re away, without waiting to get home.',
    'Une échéance pendant votre voyage ?',
    'Gardez votre référence client avec vous pour régler ' + product + ' depuis votre téléphone sans attendre votre retour.'
  ]
];

const sharedBills = (product) => [
  [
    'Need a payment reference?',
    'If you need to contact your provider, for example, find the date and reference of your ' + product + ' payment together in Fondeka history.',
    'Une référence à retrouver ?',
    'Votre fournisseur demande une preuve ? Retrouvez la date et la référence du règlement ' + product + ' dans votre historique Fondeka.'
  ],
  [
    'Avoid paying twice',
    'Still waiting for confirmation from ' + product + '? Look up the payment status in your history before trying again.',
    'Évitez de régler deux fois',
    'Pas encore de confirmation pour ' + product + ' ? Retrouvez le statut du règlement dans votre historique avant de réessayer.'
  ],
  [
    'Look back at the month',
    'Pay ' + product + ' through Fondeka and keep a record of each payment. Find the amounts in your history when it’s time to do your accounts.',
    'Vos paiements du mois en un coup d’œil',
    'En réglant ' + product + ' dans Fondeka, vous gardez une trace de vos paiements. Comparez deux mois dans votre historique pour suivre vos dépenses.'
  ],
  [
    'Splitting a household bill?',
    'For example, find the exact amount of your ' + product + ' payment in Fondeka history when you split household expenses.',
    'Une dépense à partager ?',
    'Pour répartir les charges entre colocataires par exemple, retrouvez le montant exact du paiement ' + product + ' dans votre historique Fondeka.'
  ],
  [
    'One less trip this week',
    'Keep your ' + product + ' reference handy and pay in Bills from work, home or wherever the day takes you.',
    'Un trajet en moins cette semaine',
    'Gardez votre référence ' + product + ' sur vous. Depuis le bureau, la maison ou ailleurs, vous pouvez régler dans Factures sur votre téléphone.'
  ]
];

// The growth catalogue returns code and display name. Never infer a product from a translated label.
function bills(code, product) {
  let examples = fallbackBills;
  if (/^(CANAL_PLUS_|DSTV$|STARTIMES$)/.test(code)) examples = tvBills;
  else if (['REGIDESO', 'FACTURE_SEN_EAU_SENEGAL'].includes(code)) examples = waterBills;
  else if (['CANAL_BOX', 'STARLINK', 'LIQUID'].includes(code)) examples = internetBills;
  else if (
    /_ELECTRICITY_(PREPAID|POSTPAID)$|^SNEL(_|$)/.test(code) ||
    ['SOCODEE', 'VIRUNGA', 'NURU', 'CEET', 'CIE', 'NAWEC', 'SBEE', 'SONABEL', 'WOYOFAL_SENEGAL',
      'FACTURE_SEN_ELEC_SENEGAL', 'CEPM', 'EDESUR', 'EDG', 'EAGB'].includes(code)
  ) {
    examples = powerBills;
  }
  const [first, family, shop, away] = examples(product);
  const [proof, pending, history, sharing, convenience] = sharedBills(product);
  return [first, family, proof, shop, pending, away, history, sharing, convenience];
}

// A short sequence for a concrete task. A second touch is private and silent.
// Withdrawals and digital assets get informational inbox guidance only.
const tasks = {
  FUND_WALLET: [
    [
      'Put Mobile Money to work',
      'A bill to pay, a card to top up or another plan? Add money to your Fondeka wallet from your phone using Mobile Money.',
      'De Mobile Money à vos projets',
      'Une facture à régler, une carte à recharger ou un autre projet ? Alimentez votre portefeuille Fondeka via Mobile Money depuis votre téléphone.'
    ],
    [
      'Keep top-ups in your hands',
      'Check the number and currency so your top-up goes to the right wallet. Approve only requests you start and keep your Mobile Money PIN private.',
      'Gardez la main sur vos recharges',
      'Pour recharger le bon compte, vérifiez le numéro et la devise. Validez uniquement vos propres demandes et gardez votre code Mobile Money secret.'
    ]
  ],
  WITHDRAW_FROM_WALLET: [
    [
      'Move funds to your mobile number',
      'Need funds on Mobile Money? Review the network, number and amount you’ll receive before confirming the withdrawal.',
      'Du portefeuille à votre numéro',
      'Besoin de retrouver vos fonds sur Mobile Money ? Vérifiez le réseau, le numéro et le montant à recevoir avant de confirmer le retrait.'
    ]
  ],
  FUND_CARD: [
    [
      'Keep your favourite apps handy',
      'Music, AI and more… Top up your virtual card from your Fondeka wallet ahead of your next subscription renewal.',
      'Gardez vos applis préférées à portée de main',
      'Musique, IA et bien plus… Rechargez votre carte virtuelle depuis votre portefeuille Fondeka avant le prochain renouvellement.'
    ],
    [
      'No Mobile Money at checkout?',
      'Top up Fondeka with Mobile Money, then load your virtual card in Cards for online shopping and more.',
      'Le site demande une carte ?',
      'Alimentez Fondeka via Mobile Money, puis rechargez votre carte virtuelle dans Cartes pour vos achats, vos abonnements et bien plus.'
    ]
  ],
  CARD_ONLINE_PAYMENT: [
    [
      'What would you like to do online?',
      'Order a gift, try an app and more… Find your virtual card details in Cards to pay online.',
      'Que voulez-vous faire en ligne ?',
      'Un panier à valider, une appli à découvrir… Retrouvez votre carte virtuelle dans Cartes pour régler ces achats et bien d’autres.'
    ],
    [
      'Pay on a trusted site',
      'Check the merchant address and total. Never send your card details or one-time code by chat.',
      'Payez sur un site de confiance',
      'Vérifiez l’adresse du site et le total. Ne transmettez jamais les données de carte ou un code à usage unique par message.'
    ]
  ],
  WITHDRAW_FROM_CARD: [
    [
      'From your card to your wallet',
      'You can move available funds from your virtual card back to your Fondeka wallet. Open Cards to review the transfer before confirming.',
      'De la carte au portefeuille',
      'Vous pouvez remettre une partie du solde de votre carte virtuelle dans votre portefeuille Fondeka. Vérifiez le transfert avant de confirmer.'
    ]
  ],
  PAY_INTERNET_BILL: [
    [
      'Video call coming up?',
      'Renew your internet plan from work or home. Open Bills with your customer reference and choose your provider.',
      'Une réunion en ligne à préparer ?',
      'Renouvelez votre connexion depuis le bureau ou la maison. Ouvrez Factures avec votre référence client et choisissez votre fournisseur internet.'
    ],
    [
      'Help family stay online',
      'For online classes and more, pay a relative’s internet bill from your phone using their customer reference.',
      'Des cours à distance dans la famille ?',
      'Aidez un proche à rester connecté. Avec sa référence client, vous pouvez régler son abonnement internet depuis votre téléphone.'
    ]
  ],
  PAY_TV_SUBSCRIPTION: [
    [
      'Plan a night in',
      'Films, sport and more… Choose your TV provider in Bills and renew your subscription from home.',
      'Votre soirée télé, sans déplacement',
      'Film, sport et bien plus… Choisissez votre opérateur dans Factures pour renouveler votre abonnement TV sans quitter la maison.'
    ],
    [
      'Renew TV for someone else',
      'Use a relative’s subscriber number to renew TV for them from another town. Pick an available package together.',
      'La télé pour vos proches',
      'Même à distance, vous pouvez réabonner un proche. Demandez son numéro d’abonné et choisissez ensemble la formule disponible qui lui convient.'
    ]
  ],
  PAY_ELECTRICITY_BILL: [
    [
      'Skip the trip to pay for power',
      'Pay for electricity from home or your shop. Open Bills with your customer reference or meter number.',
      'Le courant sans passer au guichet',
      'À la maison ou à la boutique, réglez votre électricité depuis votre téléphone. Ouvrez Factures avec votre référence client ou numéro de compteur.'
    ],
    [
      'Help family with electricity',
      'For example, pay for your parents’ electricity from your own phone. Confirm the reference together so the payment reaches the right account.',
      'Du courant pour vos proches',
      'Réglez l’électricité de vos proches à distance. Confirmez ensemble la référence pour payer le bon compte.'
    ]
  ],
  PAY_WATER_BILL: [
    [
      'Skip the queue for water bills',
      'Pay your water bill on a break at work. Select your provider in Bills and enter the reference from your statement.',
      'Réglez l’eau sans faire la queue',
      'Avec la référence de votre facture d’eau, sélectionnez votre fournisseur dans Factures et réglez sans quitter votre lieu de travail.'
    ],
    [
      'Splitting the water bill?',
      'Use the date and amount in your Fondeka history to settle up with housemates, for example.',
      'Une facture d’eau à partager ?',
      'Pour faire les comptes entre colocataires par exemple, retrouvez la date et le montant du paiement dans votre historique Fondeka.'
    ]
  ],
  SEND_AIRTIME: [
    [
      'Need to make a call?',
      'Top up your own line from your phone so you can call someone back without looking for a shop.',
      'Un appel important à passer ?',
      'Rechargez votre ligne depuis votre téléphone et rappelez votre client ou un proche sans chercher un point de vente.'
    ],
    [
      'Help someone call you back',
      'Send airtime straight to a loved one’s phone so they can call you. Confirm the number and network together.',
      'Un proche à court de crédit ?',
      'Pour qu’il puisse vous rappeler, envoyez du crédit directement sur sa ligne. Vérifiez ensemble le réseau et le numéro.'
    ]
  ],
  SEND_DATA_BUNDLES: [
    [
      'Need to send a video to a client?',
      'Upload a file, join a class and more. Pick a data bundle for the day and top up from Fondeka.',
      'Vos mégas pour la journée',
      'Un devis à envoyer, un cours en ligne à suivre… Choisissez un forfait internet adapté à votre journée et rechargez depuis Fondeka.'
    ],
    [
      'Planning a family video call?',
      'Send data straight to a relative’s line so they can join the call. Confirm their number and network first.',
      'Une visio avec vos proches ?',
      'Envoyez un forfait internet directement sur la ligne d’un proche pour votre prochain appel vidéo. Confirmez son numéro et son réseau.'
    ]
  ],
  E_SIM_PURCHASE: [
    [
      'Plan your travel data before you fly',
      'Find your hotel, message family and more. If your phone supports eSIM, choose a plan for your destination before leaving.',
      'Préparez votre connexion avant le départ',
      'Trouver votre hôtel, prévenir vos proches et bien plus… Si votre téléphone est compatible, choisissez une eSIM pour votre destination.'
    ],
    [
      'A weekend away or a longer stay?',
      'Match the eSIM activation rules and validity to your trip so you can use travel apps without swapping your physical SIM.',
      'Un week-end ou un long séjour ?',
      'Choisissez un forfait eSIM dont la durée et les conditions d’activation conviennent à votre séjour, sans changer de carte SIM physique.'
    ]
  ],
  E_SIM_TOPUP: [
    [
      'Staying longer than planned?',
      'If your eSIM supports top-ups, add data for maps, messages and more while you travel.',
      'Votre séjour se prolonge ?',
      'Si votre eSIM accepte les recharges, ajoutez des données pour continuer à utiliser vos cartes, vos messages et bien plus en voyage.'
    ],
    [
      'Adding a stop to your trip?',
      'Keep travel apps handy on the next leg. Choose an available eSIM top-up that covers your destination and dates.',
      'Une étape de plus sur votre trajet ?',
      'Pour garder vos applis de voyage à portée de main, choisissez une recharge eSIM qui couvre votre prochaine destination et vos dates.'
    ]
  ],
  CONVERT_FIAT: [
    [
      'Ordering in another currency?',
      'Get ready to pay from your phone. Choose the two currencies and see how much you would receive before converting.',
      'Une commande dans une autre devise ?',
      'Préparez votre règlement depuis votre téléphone. Choisissez les deux devises et découvrez la somme que vous recevrez avant de convertir.'
    ],
    [
      'Need a specific amount?',
      'See if the amount you would receive covers a bill or another purchase. Rates may change before you confirm.',
      'Un montant précis à régler ?',
      'Pour une facture par exemple, comparez le montant à recevoir avec celui demandé. Le taux peut changer avant la confirmation.'
    ]
  ],
  INTER_TRANSFER: [
    [
      'Settle up with friends',
      'Lunch, a shared ride and more… Send your share to a friend’s Fondeka account after confirming their name.',
      'Partagez les dépenses du quotidien',
      'Un repas entre amis, une course partagée… Envoyez votre part sur le compte Fondeka de votre proche après avoir vérifié son nom.'
    ],
    [
      'Family in another town?',
      'Help from a distance with a transfer between Fondeka accounts. Confirm the person’s identity and currency with them directly before sending.',
      'Un proche dans une autre ville ?',
      'Aidez-le à distance avec un transfert entre comptes Fondeka. Confirmez son identité et la devise directement avec lui avant l’envoi.'
    ]
  ],
  ORDER_BANK_ACCOUNT: [
    [
      'Does a client want to pay by transfer?',
      'Apply for bank details that fit the transfers you want to receive. Explore the accounts available to you in Fondeka.',
      'Un client souhaite vous payer par virement ?',
      'Demandez des coordonnées bancaires adaptées aux virements que vous souhaitez recevoir. Retrouvez les comptes disponibles dans Fondeka.'
    ],
    [
      'Invoicing a client?',
      'For freelance work and more, choose an account that supports the currency and transfer type your client plans to use.',
      'Une mission à facturer ?',
      'Pour recevoir le règlement d’un client par exemple, choisissez un compte compatible avec sa devise et le type de virement prévu.'
    ]
  ],
  PAY_REQUEST: [
    [
      'Know who is asking for payment',
      'Use the sender, reason and amount in Fondeka to identify the right request. Only pay requests you recognise.',
      'Identifiez la bonne demande',
      'Retrouvez le nom, le motif et le montant dans Fondeka pour identifier la bonne demande. Réglez uniquement celles que vous reconnaissez.'
    ]
  ],
  PERSONAL_SAVING_DEPOSIT: [
    [
      'Give your savings a purpose',
      'School supplies, equipment for your shop and more… Create a savings goal to keep your project separate from day-to-day spending.',
      'Donnez un nom à votre projet',
      'Rentrée scolaire, matériel pour la boutique et bien plus… Créez un objectif d’épargne pour garder votre projet à part du quotidien.'
    ],
    [
      'See your progress over time',
      'Planning a purchase, for example? Follow your savings balance as you contribute. Review withdrawal terms before starting.',
      'Votre projet avance à votre rythme',
      'Pour préparer un achat par exemple, suivez le solde de votre épargne au fil de vos versements. Consultez les conditions de retrait avant de commencer.'
    ]
  ],
  PERSONAL_SAVING_WITHDRAWAL: [
    [
      'Plan when to use your savings',
      'If you’re planning a purchase, for example, use the available balance and withdrawal terms in Savings to help you choose a date.',
      'Préparez la date de votre projet',
      'Pour organiser un achat par exemple, retrouvez la somme disponible et les conditions de retrait dans votre espace épargne.'
    ]
  ],
  GROUP_SAVING_CONTRIBUTION: [
    [
      'Plan your next group contribution',
      'Use your savings group’s schedule in Fondeka to coordinate your next contribution with the other members.',
      'Votre tour de cotiser approche ?',
      'Retrouvez le calendrier de votre groupe d’épargne dans Fondeka pour organiser votre prochaine cotisation avec les autres membres.'
    ],
    [
      'Which period have you covered?',
      'Choose the right group and period. Use the confirmation to keep track of each contribution.',
      'Quelle période avez-vous déjà réglée ?',
      'Sélectionnez le groupe et la période concernés. La confirmation vous aide à garder une trace de chaque cotisation.'
    ]
  ],
  BUY_GIFT_CARD: [
    [
      'A birthday from afar?',
      'Let someone pick their own present. Find a gift card for a favourite brand that works in their country.',
      'Un anniversaire à distance ?',
      'Offrez à un proche la liberté de choisir son cadeau. Dans Fondeka, trouvez une carte cadeau de son enseigne préférée adaptée à son pays.'
    ],
    [
      'A gift they can use at home',
      'Games, apps and more… Match the gift card’s country and currency to the recipient’s account.',
      'Un cadeau qu’on peut utiliser chez soi',
      'Un jeu, une appli, une envie particulière… Choisissez une carte cadeau dont le pays et la devise correspondent au compte du bénéficiaire.'
    ]
  ],
  PAY_NETFLIX: [
    [
      'Ready for the next episode?',
      'Plan a movie night from your phone. Explore Netflix options in Fondeka that match the country on your account.',
      'Envie de retrouver votre série ?',
      'Préparez votre prochaine soirée cinéma depuis votre téléphone. Retrouvez dans Fondeka les offres Netflix compatibles avec le pays de votre compte.'
    ],
    [
      'Planning a night in together?',
      'Get ready for your next family film with a Netflix offer in Fondeka that matches your subscription and currency.',
      'Une soirée en famille à organiser ?',
      'Pour votre prochain film en famille, choisissez dans Fondeka une offre Netflix compatible avec votre abonnement et votre devise.'
    ]
  ],
  COMMERCE_CHECKOUT_PAYMENT: [
    [
      'Make sure it’s your order',
      'Match the shop, order and total on the checkout page to your purchase. Only confirm a purchase you initiated.',
      'Reconnaissez votre commande',
      'Retrouvez la boutique, la commande et le total sur la page de paiement pour éviter une erreur. Confirmez uniquement les achats que vous avez initiés.'
    ]
  ],
  BUSINESS_API_COLLECTION: [
    [
      'Automate incoming payments',
      'Test a collection in SANDBOX. In LIVE, your app can update the order as soon as your server verifies payment completion.',
      'Automatisez vos encaissements',
      'Testez un paiement en SANDBOX. En LIVE, votre application pourra mettre à jour la commande dès que votre serveur aura vérifié la confirmation.'
    ]
  ],
  BUSINESS_API_PAYOUT: [
    [
      'Manage payouts from your app',
      'Test a payout in SANDBOX and track it from start to finish. In LIVE, verify the recipient and use an approved method.',
      'Gérez les versements depuis votre appli',
      'Testez un versement en SANDBOX pour en suivre le statut de bout en bout. En LIVE, vérifiez le bénéficiaire et utilisez un moyen autorisé.'
    ]
  ],
  BUSINESS_API_RECHARGE: [
    [
      'Automate top-ups',
      'Let customers complete top-ups directly in your app without waiting for manual processing. Test the flow in SANDBOX.',
      'Automatisez les recharges',
      'Intégrez les recharges à votre application pour que vos clients puissent les effectuer eux-mêmes. Testez le parcours en SANDBOX.'
    ]
  ],
  BUSINESS_API_BILL_PAYMENT: [
    [
      'Add bill payments to your app',
      'Let customers pay bills and track payment status in your app. Test the integration with an available provider in SANDBOX.',
      'Intégrez le règlement des factures',
      'Vos clients peuvent régler leurs factures et suivre le paiement dans votre application. Testez l’intégration en SANDBOX avec un fournisseur disponible.'
    ]
  ],
  BUY_CRYPTO: [
    [
      'See what you would receive',
      'Use the quote to see the asset quantity, price and fees before deciding. Values can fall and you may lose money.',
      'Comprendre ce que vous recevrez',
      'Le devis permet de comparer la quantité à recevoir, le prix et les frais. La valeur peut baisser et vous pouvez perdre de l’argent.'
    ]
  ],
  SELL_CRYPTO: [
    [
      'See the amount you would receive',
      'Use the sale quote to see the amount due to you and the fees. Prices can change quickly.',
      'Quelle somme pourriez-vous recevoir ?',
      'Le devis vous aide à identifier le montant à recevoir et les frais. Les prix peuvent évoluer rapidement.'
    ]
  ],
  SEND_CRYPTO: [
    [
      'Avoid sending to the wrong address',
      'Confirm the network and address with the recipient. A transfer to the wrong address may be irreversible.',
      'Évitez une erreur de destination',
      'Vérifiez avec le bénéficiaire que le réseau et l’adresse correspondent. Un transfert à la mauvaise adresse peut être irréversible.'
    ]
  ],
  SWAP_CRYPTO: [
    [
      'See both sides of an exchange',
      'Compare the asset you give up with what you would receive, including fees. Review the rate before deciding. Prices can change quickly.',
      'Comprendre le résultat de l’échange',
      'Comparez ce que vous cédez et ce que vous recevrez, frais compris. Vérifiez le taux avant de décider. Les prix peuvent évoluer rapidement.'
    ]
  ]
};

function routeFor(goal) {
  if (goal === 'API_ACCESS' || goal.startsWith('BUSINESS_API')) return 'BUSINESS';
  if (goal === 'RESELLER') return 'RESELLER';
  if (['BUY_CARD', 'FUND_CARD', 'WITHDRAW_FROM_CARD', 'CARD_ONLINE_PAYMENT'].includes(goal)) return 'CARDS';
  if (goal.startsWith('E_SIM_')) return 'ESIM';
  if (['SEND_AIRTIME', 'SEND_DATA_BUNDLES'].includes(goal)) return 'AIRTIME';
  if (goal === 'FUND_WALLET') return 'FUNDING';
  if (goal.endsWith('_BILL') || ['BILL_PRODUCT', 'BILL_PAYMENT', 'PAY_TV_SUBSCRIPTION'].includes(goal)) return 'BILLS';
  return 'HOME';
}

// Offsets are measured from each signup or from the fixed start selected in the editor.
export const cadence = [0, 3, 7, 14, 30, 60, 90, 120, 180];
const integration = [0, 7, 14, 21, 35, 60, 90, 120, 165];
const recurring = [0, 7, 21, 30, 60, 90, 120, 150, 180];
const education = new Set([
  'WITHDRAW_FROM_CARD',
  'WITHDRAW_FROM_WALLET',
  'PERSONAL_SAVING_WITHDRAWAL',
  'BUY_CRYPTO',
  'SELL_CRYPTO',
  'SEND_CRYPTO',
  'SWAP_CRYPTO',
  'PAY_REQUEST',
  'COMMERCE_CHECKOUT_PAYMENT'
]);

export function templateSteps(catalog, goal, billCode, actionName, days = 184) {
  const route = routeFor(goal);
  const product = goal === 'BILL_PRODUCT' ? billName(billCode, catalog.billProducts) : null;
  const libraries = { BUY_CARD: cards, API_ACCESS: access, BUSINESS_API: api, RESELLER: reseller };
  const recurringBill = ['BILL_PRODUCT', 'BILL_PAYMENT'].includes(goal);
  const copy =
    libraries[goal] ??
    (recurringBill ? (product ? bills(billCode, product) : generalBills) : tasks[goal]);
  // New catalog actions require a human-written message before the draft can run.
  const messages = copy ?? [[actionName(goal, 'en'), '', actionName(goal, 'fr'), '']];
  const offsets =
    goal === 'BUY_CARD'
      ? cadence
      : recurringBill
        ? recurring
        : libraries[goal]
          ? integration
          : goal.startsWith('PAY_')
            ? [0, 21]
            : ['FUND_WALLET', 'FUND_CARD', 'CARD_ONLINE_PAYMENT'].includes(goal)
              ? [0, 3]
              : [0, 7];
  return messages.flatMap(([en, body, fr, text], i) => {
    const day = offsets[i];
    if (day >= days) return [];
    const quiet = education.has(goal) || (messages.length <= 2 ? i === 1 : i === 2 || i === 7);
    return [
      {
        day,
        automatic: true,
        segment: 'ALL',
        channel: quiet ? 'ANNOUNCEMENT' : 'PUSH',
        topic: 'TIPS',
        limit: 50000,
        messages: { en: { subject: en, body, route }, fr: { subject: fr, body: text, route } }
      }
    ];
  });
}
