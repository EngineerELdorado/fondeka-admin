// The picker also accepts new server codes and values already stored on rules.
// Keep these labels available when action discovery is unavailable.
const groups = [
  ['Wallets & transfers', 'Portefeuilles et transferts', {
    FUND_WALLET: ['Fund wallet', 'Alimenter le portefeuille'],
    WITHDRAW_FROM_WALLET: ['Withdraw from wallet', 'Retirer du portefeuille'],
    REFUND_TO_WALLET: ['Refund to wallet', 'Rembourser sur le portefeuille'],
    INTER_TRANSFER: ['Fondeka account transfer', 'Transfert entre comptes Fondeka']
  }],
  ['Cards', 'Cartes', {
    BUY_CARD: ['Buy card', 'Acheter une carte'],
    FUND_CARD: ['Fund card', 'Alimenter une carte'],
    WITHDRAW_FROM_CARD: ['Withdraw from card', 'Retirer de la carte'],
    CARD_ONLINE_PAYMENT: ['Online card payment', 'Paiement en ligne par carte'],
    CARD_PAYMENT_REVERSAL: ['Card payment reversal', 'Annulation de paiement par carte'],
    CARD_MAINTENANCE: ['Card maintenance', 'Entretien de la carte'],
    CARD_SERVICE_FEE: ['Card service fee', 'Frais de service de carte'],
    CARD_FEE_RECOVERY: ['Card fee recovery', 'Recouvrement des frais de carte']
  }],
  ['Business API', 'API entreprise', {
    BUSINESS_API_COLLECTION: ['Business API collection', 'Encaissement via API'],
    BUSINESS_API_PAYOUT: ['Business API payout', 'Décaissement via API'],
    BUSINESS_API_BILL_PAYMENT: ['Business API bill payment', 'Paiement de facture via API'],
    BUSINESS_API_RECHARGE: ['Business API recharge', 'Recharge via API']
  }],
  ['Business tools', 'Outils professionnels', {
    BUSINESS_TOOLS_ACCESS: ['Business tools access', 'Accès aux outils professionnels'],
    BUSINESS_TOOLS_PAYMENT_REQUESTS_ACCESS: ['Payment requests access', 'Accès aux demandes de paiement'],
    BUSINESS_TOOLS_ONLINE_STORES_ACCESS: ['Online stores access', 'Accès aux boutiques en ligne'],
    BUSINESS_TOOLS_POS_ACCESS: ['Point of sale (POS) access', 'Accès au point de vente (POS)'],
    BUSINESS_TOOLS_API_ACCESS: ['Business API access', 'Accès à l’API entreprise']
  }],
  ['Bills & subscriptions', 'Factures et abonnements', {
    PAY_INTERNET_BILL: ['Pay internet bill', 'Payer une facture internet'],
    PAY_TV_SUBSCRIPTION: ['Pay TV subscription', 'Payer un abonnement TV'],
    PAY_ELECTRICITY_BILL: ['Pay electricity bill', 'Payer une facture d’électricité'],
    PAY_WATER_BILL: ['Pay water bill', 'Payer une facture d’eau'],
    PAY_NETFLIX: ['Pay Netflix subscription', 'Payer un abonnement Netflix'],
    BUY_GIFT_CARD: ['Buy gift card', 'Acheter une carte cadeau']
  }],
  ['Airtime, data & eSIM', 'Crédit, données et eSIM', {
    SEND_AIRTIME: ['Send airtime', 'Envoyer du crédit'],
    SEND_DATA_BUNDLES: ['Send data bundles', 'Envoyer un forfait internet'],
    E_SIM_PURCHASE: ['Buy eSIM', 'Acheter une eSIM'],
    E_SIM_TOPUP: ['Top up eSIM', 'Recharger une eSIM']
  }],
  ['Commerce & resellers', 'Commerce et revendeurs', {
    ENROLL_RESELLER: ['Enroll reseller', 'Inscrire un revendeur'],
    CREATE_COMMERCE_STORE: ['Create online store', 'Créer une boutique en ligne'],
    COMMERCE_CHECKOUT_PAYMENT: ['Online checkout payment', 'Paiement en boutique en ligne']
  }],
  ['Payments & banking', 'Paiements et banque', {
    ORDER_BANK_ACCOUNT: ['Order bank account', 'Commander un compte bancaire'],
    REQUEST_PAYMENT: ['Request payment', 'Demander un paiement'],
    PAY_REQUEST: ['Pay a payment request', 'Payer une demande de paiement'],
    SETTLEMENT: ['Settlement', 'Règlement'],
    CONVERT_FIAT: ['Convert fiat currency', 'Convertir des devises']
  }],
  ['Crypto', 'Crypto', {
    BUY_CRYPTO: ['Buy crypto', 'Acheter des cryptos'],
    SELL_CRYPTO: ['Sell crypto', 'Vendre des cryptos'],
    RECEIVE_CRYPTO: ['Receive crypto', 'Recevoir des cryptos'],
    SEND_CRYPTO: ['Send crypto', 'Envoyer des cryptos'],
    SWAP_CRYPTO: ['Swap crypto', 'Échanger des cryptos']
  }],
  ['Loans', 'Prêts', {
    LOAN_REQUEST: ['Loan request', 'Demande de prêt'],
    LOAN_DISBURSEMENT: ['Loan disbursement', 'Décaissement de prêt'],
    REPAY_LOAN: ['Repay loan', 'Rembourser un prêt']
  }],
  ['Savings', 'Épargne', {
    PERSONAL_SAVING_DEPOSIT: ['Personal savings deposit', 'Dépôt d’épargne personnelle'],
    PERSONAL_SAVING_WITHDRAWAL: ['Personal savings withdrawal', 'Retrait d’épargne personnelle'],
    PERSONAL_SAVING_INTEREST_PAYOUT: ['Personal savings interest payout', 'Versement des intérêts d’épargne personnelle'],
    GROUP_SAVING_CONTRIBUTION: ['Group savings contribution', 'Cotisation d’épargne collective'],
    GROUP_SAVING_TREASURY_CONTRIBUTION: ['Group savings treasury contribution', 'Cotisation à la caisse du groupe'],
    GROUP_SAVING_TREASURY_WITHDRAWAL: ['Group savings treasury withdrawal', 'Retrait de la caisse du groupe'],
    GROUP_SAVING_PAYOUT: ['Group savings payout', 'Versement d’épargne collective'],
    GROUP_SAVING_ROUND_DISTRIBUTION: ['Group savings round distribution', 'Distribution du tour d’épargne collective']
  }],
  ['Other', 'Autres', {
    BONUS: ['Bonus', 'Bonus'],
    MANUAL_ADJUSTMENT: ['Manual adjustment', 'Ajustement manuel'],
    OTHER: ['Other', 'Autre']
  }]
];

const catalog = new Map(groups.flatMap(([en, fr, actions]) =>
  Object.entries(actions).map(([code, names]) => [code, { names, group: [en, fr] }])
));
export const TRANSACTION_ACTIONS = [...catalog.keys()];

export function transactionActionOption(value, locale = 'en') {
  const index = locale === 'fr' ? 1 : 0;
  const { names, group } = catalog.get(value) || {
    names: [value.toLowerCase().replaceAll('_', ' ').replace(/^./, c => c.toUpperCase())],
    group: ['Other', 'Autres']
  };
  return { value, name: names[index] || names[0], group: { key: group[0], label: group[index] }, aliases: [...names, ...group] };
}
