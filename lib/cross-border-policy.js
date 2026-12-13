export const CROSS_BORDER_FLAG_KEY = 'transactions.cross_border.enabled';
export const isCrossBorderActionKey = key => /^transactions\.cross_border\.action\.[a-z][a-z0-9_]*\.enabled$/i.test(String(key).trim());
export const isCrossBorderDestinationKey = key => /^transactions\.cross_border\.destination\.[a-z]{2}\.enabled$/i.test(String(key).trim());
export const isCrossBorderPolicyKey = key => String(key).trim().toLowerCase() === CROSS_BORDER_FLAG_KEY || isCrossBorderActionKey(key) || isCrossBorderDestinationKey(key);

export function crossBorderActions(rows) {
  if (!Array.isArray(rows)) throw new Error('International action settings are unavailable.');
  const seen = new Set();
  return rows.map(row => {
    const action = row?.action, key = row?.featureFlagKey;
    if (typeof action !== 'string' || !/^[A-Z][A-Z0-9_]*$/.test(action) || key !== `transactions.cross_border.action.${action.toLowerCase()}.enabled` || seen.has(key) || (row.enabled != null && typeof row.enabled !== 'boolean') || typeof row.effectiveGlobalEnabled !== 'boolean') throw new Error('International action settings could not be read. Refresh to try again.');
    seen.add(key);
    return { action, featureFlagKey: key, enabled: row.enabled ?? null, effectiveGlobalEnabled: row.effectiveGlobalEnabled };
  });
}

// Friendly names are presentation only. The server discovers the supported actions and keys.
export function crossBorderActionLabel(action, locale = 'en') {
  const labels = {
    REQUEST_PAYMENT: ['Request payment', 'Demander un paiement'], PAY_REQUEST: ['Pay a payment request', 'Payer une demande de paiement'],
    CONVERT_FIAT: ['Convert fiat', 'Convertir des devises'], COMMERCE_CHECKOUT_PAYMENT: ['Online checkout', 'Paiement en ligne'],
    WITHDRAW_FROM_WALLET: ['Wallet withdrawal', 'Retrait du portefeuille'], FUND_WALLET: ['Wallet funding', 'Alimentation du portefeuille'],
    INTER_TRANSFER: ['Fondeka account transfer', 'Transfert entre comptes Fondeka']
  };
  return labels[action]?.[String(locale).startsWith('fr') ? 1 : 0] || String(action).toLowerCase().replaceAll('_', ' ').replace(/^./, c => c.toUpperCase());
}

export const crossBorderChoice = enabled => enabled === true ? 'allow' : enabled === false ? 'domestic' : 'inherit';

// Only write explicitly edited checkboxes. An unchecked saved Allow removes that
// exception; unrelated domestic settings and inherited values stay untouched.
export function crossBorderAllowanceChanges(rows, draft) {
  const validated = crossBorderActions(rows), known = new Set(validated.map(row => row.featureFlagKey));
  if (!draft || Object.entries(draft).some(([key, value]) => !known.has(key) || typeof value !== 'boolean')) throw new Error('Refresh the action list before saving.');
  return validated.flatMap(row => {
    if (!Object.hasOwn(draft, row.featureFlagKey)) return [];
    if (draft[row.featureFlagKey]) return row.enabled === true ? [] : [{ ...row, choice: 'allow' }];
    return row.enabled === true ? [{ ...row, choice: 'inherit' }] : [];
  });
}

export function crossBorderPayload(choice) {
  if (choice === 'inherit') return null;
  if (choice === 'allow' || choice === 'domestic') return { enabled: choice === 'allow' };
  throw new Error('Choose Inherit, Allow or Domestic only.');
}

export function crossBorderTarget(type, input) {
  const value = String(input ?? '').trim();
  if (type === 'country' && /^[a-z]{2}$/i.test(value)) return value.toUpperCase();
  if (type === 'accountId' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))) return value;
  if (type === 'email' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return value;
  throw new Error(type === 'country' ? 'Select a country.' : type === 'email' ? 'Enter one valid account email.' : 'Enter a positive account ID.');
}

// Reject incomplete reads rather than displaying a permissive invented policy.
export function crossBorderSettings(flag, accounts, countries, key = CROSS_BORDER_FLAG_KEY) {
  const invalid = () => { throw new Error('The saved cross-border policy could not be read. Refresh to try again.'); };
  const action = isCrossBorderActionKey(key);
  if (!isCrossBorderPolicyKey(key) || flag?.key !== key || (action ? flag.enabled !== null && typeof flag.enabled !== 'boolean' : typeof flag.enabled !== 'boolean') || (action && typeof flag.effectiveGlobalEnabled !== 'boolean') || !Array.isArray(accounts) || !Array.isArray(countries)) invalid();
  const normalize = (rows, field, type) => {
    const seen = new Set();
    return rows.map(row => {
      if (!row || row.key !== key || typeof row.enabled !== 'boolean') invalid();
      let value;
      try { value = crossBorderTarget(type, row[field]); } catch { invalid(); }
      if (seen.has(value)) invalid();
      seen.add(value);
      return { [field]: value, enabled: row.enabled };
    }).sort((a, b) => a[field].localeCompare(b[field], undefined, { numeric: true }));
  };
  return { enabled: flag.enabled, ...(action ? { effectiveGlobalEnabled: flag.effectiveGlobalEnabled } : {}), accounts: normalize(accounts, 'accountId', 'accountId'), countries: normalize(countries, 'countryCode', 'country') };
}
