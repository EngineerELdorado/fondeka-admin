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
    'Pay online with a virtual card',
    'Buying a course or paying for a subscription? A Fondeka virtual prepaid card lets you set money aside for online purchases. Open Cards and compare the available options.',
    'Payez en ligne avec une carte virtuelle',
    'Une formation ou un abonnement à régler ? Avec une carte virtuelle prépayée Fondeka, vous choisissez le budget de vos achats en ligne. Comparez les options dans Cartes.'
  ],
  [
    'Keep a subscription on budget',
    'Choose a prepaid card and load what you plan to spend. Check the fees and limits in Cards before you order.',
    'Gardez la main sur vos abonnements',
    'Prévoyez le montant à charger sur votre carte prépayée. Consultez les frais et les plafonds dans Cartes avant de commander.'
  ],
  [
    'A card you can pause',
    'Want more control between purchases? Explore virtual cards you can freeze and unfreeze from the app.',
    'Une carte que vous pouvez suspendre',
    'Entre deux achats, vous pouvez bloquer puis débloquer votre carte virtuelle depuis l’application. Découvrez les cartes.'
  ],
  [
    'Planning to buy a course online?',
    'Check which card networks the course accepts, then compare the virtual cards in Fondeka. You can review the total before you order.',
    'Une formation en ligne vous intéresse ?',
    'Vérifiez les réseaux de cartes acceptés par la plateforme, puis comparez les cartes virtuelles dans Fondeka. Consultez le total avant de commander.'
  ],
  [
    'Your online spending in one place',
    'Use a dedicated prepaid card for online purchases. See which card limits suit your monthly budget.',
    'Un budget pour vos achats en ligne',
    'Réservez une carte prépayée à vos achats en ligne. Découvrez les plafonds qui conviennent à votre budget mensuel.'
  ],
  [
    'Paying in another currency?',
    'Compare the currency shown at checkout with the card options in Fondeka before you choose.',
    'Un achat dans une autre devise ?',
    'Comparez la devise affichée au moment de payer avec celles des cartes proposées dans Fondeka.'
  ],
  [
    'What will your first purchase cost?',
    'Start with the price at checkout. In Cards, review the cost of ordering and funding a card so you know how much to set aside.',
    'Quel budget pour votre premier achat ?',
    'Au prix de votre achat, ajoutez les frais de commande et de recharge affichés dans Cartes. Vous saurez combien prévoir.'
  ],
  [
    'Ready for your next subscription?',
    'Check that the service accepts prepaid cards. Then open Cards to choose one and plan your first top-up.',
    'Un nouvel abonnement en vue ?',
    'Vérifiez que le service accepte les cartes prépayées. Ouvrez ensuite Cartes pour choisir la vôtre et prévoir la recharge.'
  ],
  [
    'Choose a card for your next purchase',
    'When you have an online purchase in mind, open Cards to compare options, fees and spending limits in one place.',
    'Une carte pour votre prochain achat',
    'Vous prévoyez un achat en ligne ? Retrouvez les cartes disponibles, les frais et les plafonds dans la rubrique Cartes.'
  ]
];

// Acquisition ends at the access purchase. The separate first-live-payment plan supports integration.
const access = [
  [
    'Building an app before your company is registered?',
    'Students, freelancers and small business owners can start integrating payments while company documents are still in preparation. Building a booking page? Try taking a deposit on a reservation in a test checkout. Once you activate Business API, use SANDBOX to test without moving money and LIVE to collect real payments when your account and payment method are approved. Completed collections credit your Fondeka wallet directly. Open Business API to check eligibility and see your activation offer.',
    'Votre projet avance avant l’immatriculation ?',
    'Projet étudiant, service de réservation ou petite boutique, vous pouvez commencer à intégrer les paiements pendant la préparation de vos documents de société. Après activation de l’API Business, testez sans argent réel en SANDBOX. Encaissez en LIVE après validation du compte et du moyen de paiement. Chaque encaissement confirmé crédite directement votre portefeuille Fondeka. Ouvrez API Business pour vérifier les conditions et voir votre offre.'
  ],
  [
    'Your sales go straight to your wallet',
    'Once a collection completes, the net amount reaches your Fondeka wallet instantly. Withdraw as usual. Explore Business API.',
    'Vos ventes arrivent dans votre portefeuille',
    'Dès confirmation, le montant net arrive instantanément dans votre portefeuille Fondeka. Retirez-le comme d’habitude. Découvrez l’API Business.'
  ],
  [
    'No company paperwork yet?',
    'Activate Business API to simulate a payment in SANDBOX. Switch to LIVE for real customers when your account is eligible.',
    'Vos documents de société sont en cours ?',
    'Activez l’API Business pour simuler un paiement en SANDBOX. Passez en LIVE pour vos clients dès que votre compte est éligible.'
  ],
  [
    'From a student project to a working checkout',
    'Building a booking app? Let a customer pay by Mobile Money and have your app confirm the booking when payment succeeds. After activation, generate separate SANDBOX and LIVE keys. Open Business API to check the payment methods available in your market.',
    'Du projet étudiant à la première réservation',
    'Vous créez une application de réservation ? Votre client peut payer par Mobile Money et votre application confirmer la réservation dès le paiement réussi. Après activation, générez des clés distinctes pour SANDBOX et LIVE. Consultez les moyens de paiement disponibles dans API Business.'
  ],
  [
    'Still preparing company documents?',
    'You can start integrating while you finish the paperwork. Open Business API to see the account and identity checks for your project.',
    'Vos documents de société sont en cours ?',
    'Commencez l’intégration dès maintenant. Consultez les vérifications de compte et d’identité requises dans API Business.'
  ],
  [
    'Let customers pay from your own site',
    'Take orders on your website and collect through supported Mobile Money or crypto methods. Check your options in Business API.',
    'Encaissez sur votre propre site',
    'Recevez les commandes sur votre site et proposez les moyens Mobile Money ou crypto compatibles. Consultez les options dans API Business.'
  ],
  [
    'How quickly can you use a customer payment?',
    'Settlement goes directly to your Fondeka wallet when the collection completes. You can then request a normal withdrawal, with its own fees and timing. Open Business API to review the access offer and supported payment methods.',
    'Quand pouvez-vous utiliser une vente ?',
    'Le montant net est crédité directement dans votre portefeuille Fondeka dès que l’encaissement est confirmé. Vous pouvez alors demander un retrait habituel, avec ses frais et délais. Consultez l’offre d’accès et les moyens de paiement dans API Business.'
  ],
  [
    'Try a real checkout scenario',
    'Activate access, then test a successful order and a failed one in SANDBOX before taking real payments.',
    'Simulez une commande de bout en bout',
    'Activez votre accès, puis testez une commande réussie et un refus en SANDBOX avant de recevoir de vrais paiements.'
  ],
  [
    'Ready to add payments to your project?',
    'Open Business API to review the price and what’s included. Activate when the offer fits your project.',
    'Prêt à intégrer les paiements ?',
    'Ouvrez API Business pour voir le tarif et les outils inclus. Activez votre accès quand l’offre convient à votre projet.'
  ]
];

const api = [
  [
    'Explore the Business API',
    'Turn a test order into a working checkout. Open Business API, choose SANDBOX and simulate a successful payment. Check that the order updates in your app before you switch to LIVE.',
    'Découvrez l’API Business',
    'Transformez une commande test en parcours de paiement. Ouvrez API Business, choisissez SANDBOX et simulez un paiement réussi. Vérifiez que la commande se met à jour avant de passer en LIVE.'
  ],
  [
    'Where does a LIVE payment go?',
    'Completed collections credit your Fondeka wallet directly. Open API Wallets to see the balance and withdraw as usual.',
    'Où arrive un paiement LIVE ?',
    'Un encaissement confirmé crédite votre portefeuille Fondeka. Consultez le solde dans les portefeuilles API et retirez comme d’habitude.'
  ],
  [
    'Check payment results',
    'Try a test payment and check how your integration handles the final status.',
    'Vérifiez le résultat du paiement',
    'Faites un essai et vérifiez comment votre intégration traite le statut final.'
  ],
  [
    'Preparing for live payments?',
    'Review the verification requirements for your business before switching to live payments.',
    'Prêt pour la production ?',
    'Consultez les conditions de vérification de votre entreprise avant de passer en production.'
  ],
  [
    'Check your API integration',
    'Test a failed payment too. Make sure your customers can see what happened.',
    'Vérifiez votre intégration API',
    'Simulez aussi un échec et vérifiez que vos clients en comprennent la raison.'
  ],
  [
    'A payment integration checklist',
    'Review your payment status updates and verify that your live configuration is ready.',
    'Avant le premier paiement',
    'Vérifiez les mises à jour du statut et votre configuration de production.'
  ],
  [
    'Need help with the Business API?',
    'Contact support from the app with your integration question. Keep API keys private.',
    'Besoin d’aide avec l’API Business ?',
    'Posez votre question à l’assistance dans l’application. Gardez vos clés API privées.'
  ],
  [
    'Before your first live payment',
    'Check the amount, currency and payment method for your first real transaction.',
    'Avant votre première opération réelle',
    'Vérifiez le montant, la devise et le moyen de paiement avant votre première opération.'
  ],
  [
    'Return to the Business API',
    'When your business is ready, review your setup and start with one live payment.',
    'Reprenez votre intégration API',
    'Quand votre entreprise sera prête, vérifiez la configuration et lancez un premier paiement réel.'
  ]
];

const reseller = [
  [
    'Turn everyday requests into sales',
    'Do people ask you to pay bills or buy airtime for them? As a reseller, you can earn a commission on eligible sales. Open the reseller catalog to see which services qualify and how much each can earn.',
    'Transformez les demandes en ventes',
    'On vous demande de régler une facture ou d’acheter du crédit ? En tant que revendeur, vous pouvez toucher une commission sur les ventes éligibles. Consultez le catalogue pour voir les services et les commissions.'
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
    'Think of the service your customers buy most often. Look it up in the reseller catalog, review the commission example and check what you need to enroll.',
    'Commencez par un service déjà demandé',
    'Quel service vos clients achètent-ils le plus souvent ? Retrouvez-le dans le catalogue revendeur, consultez un exemple de commission et vérifiez les conditions d’inscription.'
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

function other(en, fr) {
  return [
    ['Explore your options', 'Découvrez les options'],
    ['Check the requirements before you start.', 'Consultez les conditions avant de commencer.'],
    ['Review the available options in Fondeka.', 'Consultez les options disponibles dans Fondeka.'],
    [
      'Check the details and any fees before confirming.',
      'Vérifiez les détails et les frais éventuels avant de confirmer.'
    ],
    ['Review the steps in the app at your own pace.', 'Parcourez les étapes dans l’application à votre rythme.'],
    ['Check the amount and currency before confirming.', 'Vérifiez le montant et la devise avant de confirmer.'],
    ['Ask in-app support if you have a question.', 'Posez vos questions à l’assistance dans l’application.'],
    ['Check the current terms when you’re ready.', 'Consultez les conditions en vigueur quand vous serez prêt.'],
    ['You can come back to this service in the app anytime.', 'Retrouvez ce service dans l’application à tout moment.']
  ].map(([body, text]) => [en, body, fr, text]);
}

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

// Day offsets are anchored to the end of registration. Every rolling 30-day window has at most
// two opportunities, and email opportunities are at least 60 days apart. Delivery rechecks actual history.
export const cadence = [0, 14, 35, 60, 81, 102, 120, 141, 162];
export function templateSteps(catalog, goal, billCode, actionName, days = 184) {
  const route = routeFor(goal);
  const product = goal === 'BILL_PRODUCT' ? billName(billCode, catalog.billProducts) : null;
  const libraries = { BUY_CARD: cards, API_ACCESS: access, BUSINESS_API: api, RESELLER: reseller };
  const copy =
    libraries[goal] ??
    (billCode === 'CANAL_PLUS_RWANDA'
      ? canalRwanda
      : ['BILL_PAYMENT', 'BILL_PRODUCT'].includes(goal)
        ? bills(product)
        : other(actionName(goal, 'en'), actionName(goal, 'fr')));
  const pushOnly = catalog.enabled?.includes('PUSH') && !catalog.enabled.includes('EMAIL');
  const emailOnly = catalog.enabled?.includes('EMAIL') && !catalog.enabled.includes('PUSH');
  return cadence.flatMap((day, i) => {
    const channel = !pushOnly && day % 60 === 0 ? 'EMAIL' : 'PUSH';
    if (day >= days || (emailOnly && channel === 'PUSH')) return [];
    const [en, body, fr, text] =
      pushOnly && goal === 'API_ACCESS' && day === 0
        ? [
            'Building before your company is registered?',
            'Students and small businesses can start while paperwork is pending. Open Business API to check eligibility and activate SANDBOX testing.',
            'Votre société est en cours de création ?',
            'Étudiants et entrepreneurs, commencez pendant vos démarches. Ouvrez API Business pour vérifier les conditions et activer les tests en SANDBOX.'
          ]
        : copy[i];
    return [
      {
        day,
        automatic: true,
        segment: 'ALL',
        channel,
        topic: 'TIPS',
        limit: 100,
        messages: { en: { subject: en, body, route }, fr: { subject: fr, body: text, route } }
      }
    ];
  });
}
