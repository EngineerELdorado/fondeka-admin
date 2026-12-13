export const FEATURE_FLAG_AREAS = [
  { key: 'all', en: 'All settings', fr: 'Tous les réglages' },
  { key: 'general', en: 'Customer app', fr: 'Application client' },
  { key: 'api', en: 'Business API', fr: 'API Business' },
  { key: 'payments', en: 'Payments & wallets', fr: 'Paiements et portefeuilles' },
  { key: 'commerce', en: 'Commerce & resellers', fr: 'Commerce et revendeurs' },
  { key: 'security', en: 'Security & verification', fr: 'Sécurité et vérification' },
  { key: 'savings', en: 'Savings & loans', fr: 'Épargne et prêts' },
  { key: 'crypto', en: 'Crypto', fr: 'Crypto' },
  { key: 'advanced', en: 'Operations & advanced', fr: 'Opérations et réglages avancés' }
];

export function featureFlagArea(key) {
  const value = String(key).toLowerCase();
  if (value.startsWith('business_api.')) return 'api';
  if (/^(commerce\.|business_tools\.)/.test(value)) return 'commerce';
  if (/^(trusted_device|transaction_auth|app_open_auth|account\.|kyc\.|limit\.check)/.test(value)) return 'security';
  if (/^(service\.crypto\.|crypto|bitcart)/.test(value)) return 'crypto';
  if (/^(savings|personal_saving|group_saving|avecloan)/.test(value)) return 'savings';
  if (/^(wallet\.|transactions\.|payment\.|bill_payments\.|bank\.|iban\.|auto_refund|airtime)/.test(value)) return 'payments';
  if (/^(outbox\.|worker\.|provider\.|cron\.|notification\.outbox)/.test(value)) return 'advanced';
  return 'general';
}

const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();
export function matchesFeatureFlagSearch(query, ...values) {
  const words = normalize(query).split(' ').filter(Boolean);
  const haystack = normalize(values.flat(Infinity).join(' '));
  return words.every(word => haystack.includes(word));
}
export function matchesFeatureFlagView(flag, view, label = '') {
  return (view.area === 'all' || featureFlagArea(flag.key) === view.area) && matchesFeatureFlagSearch(view.query, flag.key, label);
}
export function featureFlagSectionVisible(view, category, title, subtitle, terms = []) {
  if (!view) return true;
  const categories = Array.isArray(category) ? category : [category];
  return (view.area === 'all' || categories.includes(view.area)) && matchesFeatureFlagSearch(view.query, title, subtitle, terms);
}
