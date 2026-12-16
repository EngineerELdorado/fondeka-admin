export const serviceNames = { SAVINGS: ['Savings', 'Épargne'], LOANS: ['Loans', 'Prêts'], CRYPTO: ['Crypto', 'Cryptos'], CARDS: ['Cards', 'Cartes'], BILL_PAYMENTS: ['Bill payments', 'Paiement de factures'], BANK_ACCOUNTS: ['Bank accounts', 'Comptes bancaires'] };
export const audienceOptions = {
 EVERYONE: ['Everyone', 'Tout le monde'],
 ACTIVE_CUSTOMERS: ['Existing positions or processing transactions', 'Encours existants ou opérations en cours'],
 COMPLETED_TRANSACTION_CUSTOMERS: ['At least one completed transaction in this service', 'Au moins une opération terminée dans ce service'],
 ACTIVE_OR_COMPLETED_TRANSACTION_CUSTOMERS: ['Existing position or completed transaction', 'Encours existant ou opération terminée']
};
export const modeOptions = { NORMAL: ['Normal operations', 'Fonctionnement normal'], EXIT_ONLY: ['Withdrawals and repayments only', 'Retraits et remboursements uniquement'] };
export const presentationOptions = { HIDE: ['Hide the service', 'Masquer le service'], SHOW_UNAVAILABLE: ['Show as unavailable', 'Afficher comme indisponible'], SHOW_COMING_SOON: ['Show as coming soon', 'Afficher comme bientôt disponible'] };
export const supportsExitOnly = key => ['SAVINGS','LOANS','CRYPTO'].includes(key);
export const overrideVisibilityOptions = { INHERIT: ['Follow global audience', 'Suivre le public global'], INCLUDE: ['Include this account', 'Inclure ce compte'], EXCLUDE: ['Exclude this account', 'Exclure ce compte'] };
export const overrideModeOptions = { INHERIT: ['Follow global operation mode', 'Suivre le mode global'], ...modeOptions };
const invalidPolicy = () => { throw Object.assign(new Error('The saved service policy is unsupported. Reload before editing.'), { code: 'INVALID_SERVICE_POLICY' }); };
const nameFields = ['displayNameEn', 'displayNameFr'];
export const supportsServiceNames = saved => nameFields.every(key => typeof saved?.[key] === 'string');
export const servicePolicyFields = saved => ['audience', 'mode', 'unmatchedPresentation', ...(supportsServiceNames(saved) ? nameFields : [])];
export const policyDraft = saved => Object.fromEntries(servicePolicyFields(saved).map(key => [key, saved[key]]));
export const servicePolicyConfirmed = (saved, response, payload) => response?.service === saved.service
 && response.version === saved.version + 1 && servicePolicyFields(saved).every(key => response[key] === payload[key]);
export function readServicePolicies(rows) {
 if (!Array.isArray(rows) || rows.length !== Object.keys(serviceNames).length) return invalidPolicy();
 const seen = new Set();
 return rows.map(row => {
  if (!row || !Object.hasOwn(serviceNames,row.service) || seen.has(row.service) || !Object.hasOwn(audienceOptions,row.audience) || !Object.hasOwn(modeOptions,row.mode) || !Object.hasOwn(presentationOptions,row.unmatchedPresentation) || (row.mode === 'EXIT_ONLY' && !supportsExitOnly(row.service)) || !Number.isSafeInteger(row.version) || row.version < 0) return invalidPolicy();
  if (nameFields.some(key => Object.hasOwn(row,key) && (typeof row[key] !== 'string' || row[key].length > 120))) return invalidPolicy();
  seen.add(row.service);return { ...row };
 });
}
export function servicePolicyPayload(saved,draft) {
 if (!saved || !draft || !Object.hasOwn(serviceNames,saved.service)) return invalidPolicy();
 readServicePolicies(Object.keys(serviceNames).map(key => key === saved.service ? { ...saved,...draft } : {service:key,audience:'EVERYONE',mode:'NORMAL',unmatchedPresentation:'HIDE',version:0}));
 const payload = { audience:draft.audience, mode:draft.mode, unmatchedPresentation:draft.unmatchedPresentation, version:saved.version };
 if (supportsServiceNames(saved)) {
  if (nameFields.some(key => typeof draft[key] !== 'string' || draft[key].length > 120)) return invalidPolicy();
  for (const key of nameFields) payload[key] = draft[key].trim();
 }
 return payload;
}
export function readServiceAccountOverride(row, service, accountId) {
 if (!row || row.service !== service || !Object.hasOwn(serviceNames,service) || !Number.isSafeInteger(row.accountId) || row.accountId <= 0 || (accountId != null && row.accountId !== accountId)
  || !Object.hasOwn(overrideVisibilityOptions,row.visibility) || !Object.hasOwn(overrideModeOptions,row.mode) || (row.mode === 'EXIT_ONLY' && !supportsExitOnly(service))
  || !Object.hasOwn(presentationOptions,row.unmatchedPresentation) || !Number.isSafeInteger(row.version) || row.version < 0) return invalidPolicy();
 return { ...row };
}
export const accountOverrideDraft = saved => ({ visibility:saved.visibility, mode:saved.mode, unmatchedPresentation:saved.unmatchedPresentation });
export const accountOverrideConfigured = saved => saved && (saved.visibility !== 'INHERIT' || saved.mode !== 'INHERIT');
export function accountOverridePayload(saved,draft) {
 readServiceAccountOverride({ ...saved,...draft }, saved.service, saved.accountId);
 return { ...accountOverrideDraft(draft),version:saved.version };
}
export const accountOverrideConfirmed = (saved,response,payload) => response?.accountId === saved.accountId && response.service === saved.service
 && response.version === saved.version+1 && ['visibility','mode','unmatchedPresentation'].every(key => response[key] === payload[key]);
