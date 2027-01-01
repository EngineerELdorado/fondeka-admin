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

const cards = [
  [
    'A card for international platforms',
    'ChatGPT, Spotify, AliExpress… Fondeka customers already pay on all three. Open Cards to order your virtual card.',
    'Une carte acceptée à l’international',
    'ChatGPT, Spotify, AliExpress… Nos clients y paient déjà avec Fondeka. Commandez votre carte virtuelle dans Cartes.'
  ],
  [
    'Bring more people to your shop',
    'Top up your Fondeka wallet with Mobile Money, then use your virtual card to boost a Facebook post featuring your products.',
    'Faites connaître votre boutique',
    'Alimentez Fondeka via Mobile Money et utilisez votre carte virtuelle pour booster une publication Facebook et attirer de nouveaux clients.'
  ],
  [
    'Preparing for a job interview?',
    'Subscribe to ChatGPT or Claude with your Fondeka virtual card. Ask the AI to turn a job description into practice interview questions.',
    'Un entretien à préparer ?',
    'Abonnez-vous à ChatGPT ou à Claude avec votre carte virtuelle Fondeka. Demandez à l’IA de simuler un entretien à partir de l’offre d’emploi.'
  ],
  [
    'Found something on AliExpress?',
    'Use your own Fondeka virtual card at checkout without borrowing someone else’s. Open Cards to get yours.',
    'Un article repéré sur AliExpress ?',
    'Validez votre panier avec votre propre carte virtuelle Fondeka, sans emprunter celle d’un proche. Commandez la vôtre dans Cartes.'
  ],
  [
    'Music for your daily commute',
    'Take your favourite playlists with you. Use your Fondeka virtual card to subscribe to Spotify Premium from your phone.',
    'Vos playlists sur le trajet',
    'Dans le bus ou en taxi, emportez vos playlists. Abonnez-vous à Spotify Premium avec votre carte virtuelle Fondeka.'
  ],
  [
    'No Mobile Money at checkout?',
    'Top up your Fondeka wallet with Mobile Money, load your virtual card, then choose card payment at checkout.',
    'Le site ne prend pas Mobile Money ?',
    'Alimentez votre portefeuille Fondeka via Mobile Money, rechargez votre carte virtuelle, puis choisissez le paiement par carte.'
  ],
  [
    'Sourcing products on Alibaba?',
    'Use your Fondeka virtual card to order a sample and see the product for yourself before stocking your shop.',
    'Un fournisseur repéré sur Alibaba ?',
    'Commandez un échantillon avec votre carte virtuelle Fondeka pour tester le produit avant de le proposer à vos clients.'
  ],
  [
    'Which subscription just renewed?',
    'Music, AI tools, work apps… Use one Fondeka virtual card for your subscriptions and see each payment date and amount in your card history.',
    'Vos abonnements au même endroit',
    'Musique, IA, applis… Regroupez vos abonnements sur une carte virtuelle Fondeka et retrouvez chaque paiement dans son historique.'
  ],
  [
    'One card for ChatGPT and Facebook',
    'Subscribe to ChatGPT to help write your ad, then promote it on Facebook with the same virtual card. Get yours in Cards.',
    'Une carte pour ChatGPT et Facebook',
    'Abonnez-vous à ChatGPT pour rédiger votre pub, puis sponsorisez-la sur Facebook avec la même carte virtuelle. Ouvrez Cartes.'
  ]
];

// A sale ends the access plan. Integration guidance belongs to the separate LIVE goal.
const access = [
  [
    'Take payments on your website',
    'Selling online? Connect your checkout to Fondeka. Open Business API to check eligibility and the price of access.',
    'Encaissez sur votre site ou appli',
    'Vous vendez en ligne ? Reliez votre page de paiement à Fondeka. Consultez les conditions et le tarif dans API Business.'
  ],
  [
    'Where does a sale go?',
    'Completed collections credit your Fondeka wallet. Open Business API to check which payment methods your project can use.',
    'Où arrive l’argent de vos ventes ?',
    'Chaque encaissement confirmé crédite votre portefeuille Fondeka. Consultez les moyens de paiement proposés dans API Business.'
  ],
  [
    'Test a reservation deposit',
    'After activation, simulate a booking in SANDBOX without moving money. LIVE payments require the relevant approvals.',
    'Testez un acompte de réservation',
    'Après activation, simulez une réservation en SANDBOX sans déplacer d’argent. Les paiements LIVE nécessitent les validations requises.'
  ],
  [
    'Building your first app?',
    'Check what you need to activate Business API for your project. You can review the offer before paying.',
    'Vous créez votre première appli ?',
    'Ouvrez API Business pour vérifier les conditions d’accès pour votre projet et le prix avant de payer.'
  ],
  [
    'Match each payment to an order',
    'Use a payment reference to track an order from checkout to confirmation. Review the Business API offer.',
    'Reliez chaque paiement à sa commande',
    'Une référence vous aide à retrouver la commande quand le paiement est confirmé. Découvrez l’offre API Business.'
  ],
  [
    'A checkout for your clients',
    'Building a store for a client? Open Business API to check the payment options and access requirements together.',
    'Une boutique pour un client ?',
    'Consultez ensemble les moyens de paiement et les conditions d’accès dans API Business avant de préparer votre intégration.'
  ],
  [
    'Before launching your shop',
    'Plan time to test a sale and check LIVE approval requirements. See the steps in Business API.',
    'Avant d’ouvrir votre boutique',
    'Prévoyez le temps de simuler une vente et de vérifier les conditions du passage en LIVE. Consultez API Business.'
  ],
  [
    'What to check before integrating',
    'List the currencies and payment methods your customers use. Compare them with the options in Business API.',
    'Quels moyens de paiement proposer ?',
    'Listez les devises et moyens de paiement de vos clients. Comparez-les aux options disponibles dans API Business.'
  ],
  [
    'Ready to connect your checkout?',
    'Review the current price in Business API. Activate access if the offer fits your project.',
    'Prêt à intégrer les paiements ?',
    'Consultez le tarif actuel dans API Business. Activez votre accès si l’offre correspond à votre projet.'
  ]
];

const api = [
  [
    'Try one test order',
    'Open Business API and simulate a sale in SANDBOX. Check that the right order changes status.',
    'Testez une commande',
    'Dans API Business, simulez une vente en SANDBOX. Vérifiez que le statut de la bonne commande change.'
  ],
  [
    'Did your store see the payment?',
    'Check that your server receives the final status before marking an order as paid.',
    'Votre boutique reçoit la confirmation ?',
    'Vérifiez que votre serveur reçoit le statut final avant de marquer la commande comme payée.'
  ],
  [
    'What if the payment fails?',
    'Try a declined payment in SANDBOX. Show the buyer how to check the status before trying again.',
    'Et si le paiement échoue ?',
    'Simulez un refus en SANDBOX. Montrez au client comment vérifier le statut avant un nouvel essai.'
  ],
  [
    'Is your business ready for LIVE?',
    'Check the approval status of your account and payment method in Business API before taking real payments.',
    'Prêt à encaisser en LIVE ?',
    'Vérifiez la validation du compte et du moyen de paiement dans API Business avant le premier encaissement réel.'
  ],
  [
    'One order, one confirmation',
    'Test a repeated status update in SANDBOX. Make sure a paid order is fulfilled only once.',
    'Une commande, une seule livraison',
    'Testez une confirmation reçue deux fois en SANDBOX. Vérifiez que votre boutique ne livre la commande qu’une fois.'
  ],
  [
    'Find a sale by its reference',
    'Match a test payment to an order in your records before opening checkout to customers.',
    'Retrouvez une vente par sa référence',
    'Rapprochez un paiement test de la commande correspondante dans vos fichiers avant d’ouvrir la caisse aux clients.'
  ],
  [
    'Before your first collection',
    'Check the amount, currency and final status shown to your buyer. Review your LIVE settings in Business API.',
    'Avant votre premier encaissement',
    'Vérifiez le montant, la devise et le statut affichés au client. Relisez vos paramètres LIVE dans API Business.'
  ],
  [
    'Follow a sale into your wallet',
    'After a confirmed collection, match the reference and amount to the credit in your Fondeka wallet.',
    'Suivez le règlement d’une vente',
    'Après un encaissement confirmé, rapprochez la référence et le montant du crédit dans votre portefeuille Fondeka.'
  ],
  [
    'Open your checkout to customers',
    'Once approved, check your LIVE configuration and follow your first customer payment in Business API.',
    'Ouvrez votre caisse à vos clients',
    'Après validation, vérifiez la configuration LIVE et suivez le premier paiement client dans API Business.'
  ]
];

const reseller = [
  [
    'Do you sell airtime or pay bills for others?',
    'Open the reseller catalog to see which sales earn a commission. Check an example before joining.',
    'Vous vendez déjà du crédit ?',
    'Ouvrez le catalogue revendeur pour découvrir les ventes qui donnent droit à une commission. Consultez un exemple avant de vous inscrire.'
  ],
  [
    'What could one sale earn?',
    'Choose a product in the reseller catalog to see a sample commission before you join.',
    'Combien peut rapporter une vente ?',
    'Sélectionnez un produit du catalogue revendeur pour voir un exemple de commission avant de vous inscrire.'
  ],
  [
    'Put commissions back into your business',
    'Convert available commissions to your wallet, then withdraw or use the balance for your next sale. Explore the reseller program.',
    'Réutilisez vos commissions',
    'Convertissez vos commissions disponibles dans votre portefeuille. Retirez-les ou préparez la prochaine vente. Découvrez le programme revendeur.'
  ],
  [
    'Start with one service people already request',
    'Find your customers’ favourite service in the reseller catalog. Check the commission example and enrollment steps.',
    'Commencez par un service déjà demandé',
    'Retrouvez le service préféré de vos clients dans le catalogue revendeur. Consultez un exemple de commission et les conditions d’inscription.'
  ],
  [
    'Plan your first day of sales',
    'Check the reseller funding requirement and compare it with the sales you plan to make. Review enrollment in the app.',
    'Préparez vos premières ventes',
    'Consultez le montant requis pour devenir revendeur et comparez-le aux ventes que vous prévoyez. Retrouvez les conditions dans l’application.'
  ],
  [
    'Choose the right products to resell',
    'Commission rules vary by product. Compare two services your customers use in the reseller catalog.',
    'Quels produits revendre ?',
    'Les commissions varient selon le produit. Comparez deux services appréciés de vos clients dans le catalogue revendeur.'
  ],
  [
    'See how a sale becomes a commission',
    'Open a product example to see how the sale amount and commission limit affect earnings. Check the enrollment steps if the service suits your customers.',
    'De la vente à la commission',
    'Consultez un exemple pour voir comment le montant de la vente et le plafond influencent la commission. Vérifiez ensuite les étapes d’inscription.'
  ],
  [
    'Need help getting started?',
    'Check your reseller requirements in the app. Support can explain any step you’re unsure about before you enroll.',
    'Besoin d’aide pour démarrer ?',
    'Consultez les conditions du programme revendeur. L’assistance peut préciser une étape avant votre inscription.'
  ],
  [
    'Ready to serve your first customer?',
    'Review eligible products, current commissions and enrollment requirements in the reseller section.',
    'Prêt pour votre premier client ?',
    'Retrouvez les produits éligibles, les commissions et les conditions d’inscription dans la rubrique Revendeur.'
  ]
];

const canalRwanda = [
  [
    'Renew Canal+ Rwanda from home',
    'When your next subscription payment is due, open Bills and choose Canal+ Rwanda. Enter your subscriber details and check the package and total before you confirm.',
    'Renouvelez Canal+ Rwanda depuis chez vous',
    'Au prochain réabonnement, ouvrez Factures et choisissez Canal+ Rwanda. Saisissez vos références, puis vérifiez la formule et le montant avant de confirmer.'
  ],
  [
    'Paying Canal+ Rwanda for family?',
    'With their subscriber reference, you can check the subscription in Fondeka. Open Bills and select Canal+ Rwanda.',
    'Vous réglez Canal+ Rwanda pour un proche ?',
    'Avec sa référence abonné, consultez l’abonnement dans Fondeka. Ouvrez Factures et choisissez Canal+ Rwanda.'
  ],
  [
    'Find your Canal+ Rwanda package',
    'Have your subscriber number handy? Open Canal+ Rwanda in Bills to review your subscription options.',
    'Retrouvez votre formule Canal+ Rwanda',
    'Votre numéro d’abonné à portée de main ? Ouvrez Canal+ Rwanda dans Factures pour consulter les formules.'
  ],
  [
    'Considering a different Canal+ Rwanda package?',
    'Compare the packages available for your subscription in Bills. Check the amount for the option you want before paying.',
    'Changer de formule Canal+ Rwanda ?',
    'Comparez les formules disponibles pour votre abonnement dans Factures. Vérifiez le montant de la formule choisie avant de payer.'
  ],
  [
    'Keep a record of your TV payment',
    'Pay Canal+ Rwanda in Fondeka and follow the payment status in your transaction history. Start in Bills.',
    'Gardez une trace de votre règlement TV',
    'Réglez Canal+ Rwanda dans Fondeka et suivez le statut dans votre historique. Commencez dans Factures.'
  ],
  [
    'A quick Canal+ Rwanda check',
    'Before renewing, match the subscriber details shown in Bills with your account. Then choose the package you want.',
    'Avant de renouveler Canal+ Rwanda',
    'Vérifiez les références abonné affichées dans Factures, puis choisissez la formule souhaitée.'
  ],
  [
    'Skip the trip for your next renewal',
    'Keep your Canal+ Rwanda reference nearby. You can review the subscription and pay from your phone in Bills.',
    'Évitez un déplacement pour votre réabonnement',
    'Gardez votre référence Canal+ Rwanda à portée de main. Dans Factures, consultez votre abonnement et réglez-le depuis votre téléphone.'
  ],
  [
    'Can’t find your Canal+ Rwanda subscription?',
    'Check the country and subscriber reference in Bills. In-app support can help if the details don’t match.',
    'Abonnement Canal+ Rwanda introuvable ?',
    'Vérifiez le pays et la référence dans Factures. Si les informations ne correspondent pas, contactez l’assistance.'
  ],
  [
    'Canal+ Rwanda on your phone',
    'For your next renewal, choose Canal+ Rwanda in Bills, review the package and confirm the total.',
    'Canal+ Rwanda sur votre téléphone',
    'Au prochain renouvellement, choisissez Canal+ Rwanda dans Factures, vérifiez la formule et confirmez le montant.'
  ]
];

function bills(product) {
  const en = product || 'your bill';
  const fr = product || 'votre facture';
  return [
    [
      'Pay from your phone and keep the receipt',
      'Skip the trip to a payment counter. Open Bills, ' +
        (product ? 'select ' + product : 'choose your provider') +
        ' and check the reference and total. You can follow the payment in your transaction history.',
      'Réglez votre facture depuis votre téléphone',
      'Évitez un déplacement au guichet. Ouvrez Factures, choisissez ' +
        (product || 'votre fournisseur') +
        ' et vérifiez la référence et le montant. Suivez ensuite le paiement dans votre historique.'
    ],
    [
      'Helping someone pay a bill?',
      'You can pay ' +
        en +
        ' from your phone. Open Bills with the customer reference and check the details before confirming.',
      'Vous réglez une facture pour un proche ?',
      'Pour ' + fr + ', ouvrez Factures avec la référence client et vérifiez les informations avant de confirmer.'
    ],
    [
      'Check before paying',
      'For ' + en + ', compare the account details shown with your latest statement.',
      'Vérifiez avant de payer',
      'Pour ' + fr + ', comparez les informations affichées avec votre dernier relevé.'
    ],
    [
      'A simpler payment routine',
      'When it’s time to pay ' + en + ', you can start from Bills in Fondeka.',
      'Vos paiements au quotidien',
      'Au moment de régler ' + fr + ', ouvrez Factures dans Fondeka.'
    ],
    [
      'Review the total',
      'Check the amount and any fees for ' + en + ' before confirming.',
      'Vérifiez le total',
      'Consultez le montant et les frais éventuels pour ' + fr + ' avant de confirmer.'
    ],
    [
      'Choose how to pay',
      'Open Bills to see the payment options available for ' + en + '.',
      'Choisissez comment payer',
      'Ouvrez Factures pour voir les moyens de paiement disponibles pour ' + fr + '.'
    ],
    [
      'Need help with a reference?',
      'If you’re unsure which reference to enter for ' + en + ', ask in-app support before paying.',
      'Un doute sur la référence ?',
      'Pour ' + fr + ', demandez à l’assistance quelle référence saisir avant de payer.'
    ],
    [
      'Before the next payment',
      'For ' + en + ', check the provider, reference and amount together before confirming.',
      'Avant le prochain paiement',
      'Pour ' + fr + ', vérifiez le fournisseur, la référence et le montant avant de confirmer.'
    ],
    [
      'Find your provider in Bills',
      'When you next need to pay ' + en + ', you can find the service in Fondeka.',
      'Retrouvez votre fournisseur',
      'Pour le prochain règlement de ' + fr + ', retrouvez le service dans Factures.'
    ]
  ];
}

// A short sequence for a concrete task. A second touch is private and silent.
// Withdrawals and digital assets get informational inbox guidance only.
const tasks = {
  FUND_WALLET: [
    [
      'Start with Mobile Money',
      'Planning a payment? Open Add money, select your network and check the amount that will reach your wallet.',
      'De Mobile Money à Fondeka',
      'Un paiement à préparer ? Ouvrez la recharge du portefeuille, choisissez votre réseau et vérifiez le montant à recevoir.'
    ],
    [
      'Before confirming a top-up',
      'Check the number and currency. Approve only a request you started and keep your Mobile Money PIN private.',
      'Avant de valider la recharge',
      'Vérifiez le numéro et la devise. Validez uniquement votre propre demande et gardez votre code Mobile Money secret.'
    ]
  ],
  WITHDRAW_FROM_WALLET: [
    [
      'Check a withdrawal',
      'Before withdrawing, review the destination, fees and amount the recipient will receive.',
      'Vérifier un retrait',
      'Avant tout retrait, relisez le numéro de destination, les frais et le montant à recevoir.'
    ]
  ],
  FUND_CARD: [
    [
      'A subscription coming up?',
      'Keep using your favourite AI or music app. Open Cards and top up your virtual card from your Fondeka wallet before renewal.',
      'Un abonnement à renouveler ?',
      'Pour profiter de votre appli d’IA ou de musique, rechargez votre carte virtuelle depuis Fondeka avant le renouvellement.'
    ],
    [
      'No Mobile Money at checkout?',
      'Add money to your Fondeka wallet with Mobile Money. Open Cards, select your virtual card and top it up for your online order.',
      'Le site demande une carte ?',
      'Alimentez votre portefeuille Fondeka via Mobile Money. Dans Cartes, sélectionnez votre carte virtuelle et rechargez-la pour valider votre panier en ligne.'
    ]
  ],
  CARD_ONLINE_PAYMENT: [
    [
      'Ready for your first online order?',
      'Use your virtual card to order online or start an AI subscription. You’ll find your card details in Cards.',
      'Votre premier achat en ligne',
      'Un panier à valider ou un outil d’IA à essayer ? Retrouvez les détails de votre carte virtuelle dans Cartes pour régler en ligne.'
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
      'Keep your connection going',
      'Open Bills and choose your internet provider. Have your customer number ready to check your next payment.',
      'Préparez votre réabonnement internet',
      'Dans Factures, choisissez votre fournisseur internet. Avec votre numéro client, vérifiez le montant à régler.'
    ],
    [
      'Paying for a family connection?',
      'Check the customer reference and provider together before you pay from your phone.',
      'Internet pour un proche ?',
      'Vérifiez ensemble le fournisseur et la référence client avant de régler depuis votre téléphone.'
    ]
  ],
  PAY_TV_SUBSCRIPTION: [
    [
      'Renew your TV package from home',
      'Choose your TV provider in Bills and use your subscriber number to review available packages.',
      'Réabonnez-vous sans vous déplacer',
      'Dans Factures, choisissez votre opérateur TV et entrez votre numéro d’abonné pour retrouver les formules disponibles.'
    ],
    [
      'Which package works for you?',
      'Check the package, subscription period and total before you renew.',
      'Quelle formule TV choisir ?',
      'Vérifiez les chaînes souhaitées, la durée et le prix de la formule avant de vous réabonner.'
    ]
  ],
  PAY_ELECTRICITY_BILL: [
    [
      'Electricity from your phone',
      'Open Bills and find your electricity provider. Check the meter or customer number against your last receipt.',
      'Réglez l’électricité depuis chez vous',
      'Dans Factures, choisissez votre fournisseur. Vérifiez le numéro de compteur ou la référence client sur votre dernier reçu.'
    ],
    [
      'Paying for another household?',
      'Match the meter or account reference to the correct home before confirming.',
      'Vous payez pour un proche ?',
      'Confirmez avec lui le numéro de compteur ou la référence du contrat avant de régler l’électricité.'
    ]
  ],
  PAY_WATER_BILL: [
    [
      'Skip the trip to pay for water',
      'Take your latest water bill, choose your provider in Bills and check the customer reference and amount.',
      'Votre facture d’eau sans déplacement',
      'Munissez-vous de la dernière facture d’eau. Choisissez le fournisseur dans Factures et vérifiez la référence et le montant.'
    ],
    [
      'Keep a record of your water bill',
      'Once your payment is confirmed, find it in your Fondeka transaction history.',
      'Gardez une trace du règlement',
      'Après confirmation du paiement de l’eau, retrouvez l’opération dans votre historique Fondeka.'
    ]
  ],
  SEND_AIRTIME: [
    [
      'Need call credit?',
      'Top up your line or someone else’s. Choose the network, enter the number and check the total.',
      'Besoin de crédit d’appel ?',
      'Rechargez votre ligne ou celle d’un proche. Choisissez le réseau, saisissez le numéro et vérifiez le total.'
    ],
    [
      'A top-up for someone else',
      'Confirm the network and last digits with the person first, then choose the airtime amount.',
      'Du crédit pour un proche',
      'Vérifiez ensemble le réseau et les derniers chiffres du numéro avant de choisir le montant.'
    ]
  ],
  SEND_DATA_BUNDLES: [
    [
      'Data for the day or the week?',
      'Choose your network and compare bundle size, validity and price before buying.',
      'Des mégas pour la journée ?',
      'Choisissez votre réseau et comparez le volume, la durée et le prix des forfaits internet.'
    ],
    [
      'A data bundle for family',
      'Choose the recipient’s network, confirm the number and select the bundle that fits their needs.',
      'Un forfait pour un proche',
      'Sélectionnez son réseau, vérifiez le numéro et choisissez le forfait qui lui convient.'
    ]
  ],
  E_SIM_PURCHASE: [
    [
      'Internet for your next trip',
      'Open eSIM and choose your destination. Compare data plans and check device compatibility before buying.',
      'Internet pour votre prochain voyage',
      'Dans eSIM, choisissez la destination. Comparez les forfaits et vérifiez la compatibilité du téléphone avant l’achat.'
    ],
    [
      'When does the data plan start?',
      'Check activation rules and validity against your travel dates before choosing a plan.',
      'Quand commence le forfait ?',
      'Comparez les conditions d’activation et la durée du forfait eSIM aux dates de votre voyage.'
    ]
  ],
  E_SIM_TOPUP: [
    [
      'Need more data on your trip?',
      'Open your eSIM to check whether a top-up is available for your destination.',
      'Besoin de mégas en voyage ?',
      'Ouvrez votre eSIM pour voir les recharges disponibles pour votre destination.'
    ],
    [
      'Check coverage before topping up',
      'Match the country and validity of the top-up to the rest of your trip.',
      'Avant de recharger votre eSIM',
      'Vérifiez le pays couvert et la validité de la recharge pour la suite du voyage.'
    ]
  ],
  CONVERT_FIAT: [
    [
      'Paying in another currency?',
      'Choose the two currencies and enter the amount to see the rate and what you would receive.',
      'Un paiement dans une autre devise ?',
      'Choisissez les deux devises et indiquez le montant pour consulter le taux et la somme à recevoir.'
    ],
    [
      'Check the final amount',
      'Rates can change. Review the current quote and any fees before confirming a conversion.',
      'Vérifiez le montant final',
      'Le taux peut évoluer. Consultez le taux proposé et les frais éventuels avant de confirmer la conversion.'
    ]
  ],
  INTER_TRANSFER: [
    [
      'Send money to another Fondeka user',
      'Choose the recipient, enter the amount and check the name before confirming.',
      'Envoyez de l’argent entre comptes Fondeka',
      'Sélectionnez le bénéficiaire et saisissez le montant. Vérifiez son nom avant de confirmer l’envoi.'
    ],
    [
      'Check who will receive it',
      'Confirm the recipient and currency directly with the person before sending money.',
      'Avant votre transfert',
      'Vérifiez directement avec le bénéficiaire son identité et la devise souhaitée avant l’envoi.'
    ]
  ],
  ORDER_BANK_ACCOUNT: [
    [
      'Need bank details to receive payments?',
      'Review the account options available to you, required documents and fees before applying.',
      'Des coordonnées bancaires pour être payé ?',
      'Consultez les comptes proposés, les justificatifs demandés et les frais avant de déposer une demande.'
    ],
    [
      'Which payments can you receive?',
      'Check eligible transfer types and currencies before requesting an account.',
      'Quels virements recevoir ?',
      'Vérifiez les types de virements et les devises acceptées avant de demander un compte.'
    ]
  ],
  PAY_REQUEST: [
    [
      'Review a payment request',
      'Open requests in Fondeka and check the sender, reason and total. Only pay requests you recognise.',
      'Vérifiez une demande de paiement',
      'Dans Fondeka, contrôlez l’expéditeur, le motif et le montant. Réglez uniquement les demandes que vous reconnaissez.'
    ]
  ],
  PERSONAL_SAVING_DEPOSIT: [
    [
      'Set money aside for a goal',
      'Choose a savings goal and review the withdrawal conditions before making your first deposit.',
      'Épargnez pour un projet',
      'Choisissez un objectif et vérifiez les conditions de retrait avant votre premier versement.'
    ],
    [
      'What fits your budget?',
      'Start by checking the amount you can set aside after regular expenses.',
      'Quelle somme mettre de côté ?',
      'Après vos dépenses habituelles, estimez la somme que vous pouvez réserver à votre projet.'
    ]
  ],
  PERSONAL_SAVING_WITHDRAWAL: [
    [
      'Check savings availability',
      'Open your savings plan to review the available amount and withdrawal conditions.',
      'Quand votre épargne est-elle disponible ?',
      'Ouvrez votre épargne pour vérifier le solde disponible et les conditions de retrait.'
    ]
  ],
  GROUP_SAVING_CONTRIBUTION: [
    [
      'Planning a group contribution?',
      'Open your savings group to check the agreed contribution and schedule before paying.',
      'Préparez votre cotisation',
      'Ouvrez votre groupe d’épargne pour consulter le montant convenu et le calendrier avant de cotiser.'
    ],
    [
      'Keep track of contributions',
      'Check your group and contribution period before paying, then review the confirmation.',
      'Suivez vos cotisations',
      'Vérifiez le groupe et la période avant de cotiser, puis consultez la confirmation.'
    ]
  ],
  BUY_GIFT_CARD: [
    [
      'Choose a gift they can use',
      'Check the brand, redemption country and currency before choosing a gift card.',
      'Une carte cadeau qui convient',
      'Vérifiez l’enseigne, le pays d’utilisation et la devise avant de choisir la carte cadeau.'
    ],
    [
      'Is the gift card compatible?',
      'Make sure the country on the recipient’s account matches the offer before you pay.',
      'La carte cadeau est-elle compatible ?',
      'Vérifiez que le pays du compte du bénéficiaire correspond à celui de la carte avant l’achat.'
    ]
  ],
  PAY_NETFLIX: [
    [
      'Planning your Netflix payment?',
      'Review the Netflix options in Fondeka and check the country and currency for your account.',
      'Votre prochain paiement Netflix',
      'Consultez les options Netflix dans Fondeka. Vérifiez le pays et la devise de votre compte.'
    ],
    [
      'Before renewing Netflix',
      'Check the offer terms against your current subscription before confirming.',
      'Avant de renouveler Netflix',
      'Vérifiez que les conditions de l’offre correspondent à votre abonnement actuel avant de valider.'
    ]
  ],
  COMMERCE_CHECKOUT_PAYMENT: [
    [
      'Before paying a merchant',
      'Check the store name, order and total on the checkout screen. Only confirm a purchase you initiated.',
      'Avant de régler une commande',
      'Vérifiez la boutique, la commande et le total sur la page de paiement. Confirmez uniquement un achat que vous avez initié.'
    ]
  ],
  BUSINESS_API_COLLECTION: [
    [
      'Collect a customer payment',
      'Simulate a collection in SANDBOX. Check the final payment status before accepting an approved LIVE order.',
      'Encaissez un paiement client',
      'Simulez un encaissement en SANDBOX. Vérifiez le statut final avant de traiter une commande en LIVE.'
    ]
  ],
  BUSINESS_API_PAYOUT: [
    [
      'Prepare your first payout',
      'Test a payout in SANDBOX. Check the recipient, limits and LIVE availability before sending funds.',
      'Préparez votre premier décaissement',
      'Testez un décaissement en SANDBOX. Vérifiez le bénéficiaire, les plafonds et la disponibilité en LIVE avant l’envoi.'
    ]
  ],
  BUSINESS_API_RECHARGE: [
    [
      'Offer airtime in your app',
      'Review supported networks in Business API. Test how your app displays a recharge result before going LIVE.',
      'Proposez du crédit dans votre appli',
      'Consultez les réseaux disponibles dans API Business. Testez l’affichage du résultat de recharge avant le passage en LIVE.'
    ]
  ],
  BUSINESS_API_BILL_PAYMENT: [
    [
      'Add bills to your checkout',
      'Review the billers available in Business API. Test a customer reference before taking real payments.',
      'Intégrez le paiement de factures',
      'Consultez les fournisseurs disponibles dans API Business. Testez une référence client avant les paiements réels.'
    ]
  ],
  BUY_CRYPTO: [
    [
      'Review a purchase quote',
      'Check the asset, price and fees. Asset values can fall and you may lose money.',
      'Vérifier un devis d’achat',
      'Vérifiez l’actif, le prix et les frais. La valeur peut baisser et vous pouvez perdre de l’argent.'
    ]
  ],
  SELL_CRYPTO: [
    [
      'Review a sale quote',
      'Check the asset, fees and final amount you would receive. Prices can change quickly.',
      'Vérifier un devis de vente',
      'Vérifiez l’actif, les frais et le montant à recevoir. Les prix peuvent évoluer rapidement.'
    ]
  ],
  SEND_CRYPTO: [
    [
      'Before a transfer',
      'Verify the network and address with the recipient. A transfer to the wrong address may be irreversible.',
      'Avant un transfert',
      'Vérifiez le réseau et l’adresse avec le bénéficiaire. Une erreur peut être irréversible.'
    ]
  ],
  SWAP_CRYPTO: [
    [
      'Check both assets',
      'Review the exchange rate, fees and amount to receive. Prices can change quickly.',
      'Vérifier les deux actifs',
      'Contrôlez le taux, les frais et la quantité à recevoir. Les prix peuvent évoluer rapidement.'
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
    (recurringBill ? (billCode === 'CANAL_PLUS_RWANDA' ? canalRwanda : bills(product)) : tasks[goal]);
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
