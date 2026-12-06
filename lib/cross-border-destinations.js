import COUNTRIES from '@/data/countries';

const isoCodes = new Set(COUNTRIES.map(country => country.cca2).filter(code => code !== 'XK'));
export function destinationKey(code) {
  if (typeof code !== 'string' || !isoCodes.has(code)) throw new Error('Choose a valid destination country.');
  return `transactions.cross_border.destination.${code.toLowerCase()}.enabled`;
}
export const destinationChoice = enabled => enabled == null ? 'inherit' : enabled ? 'allow' : 'deny';
export function destinationPayload(choice) {
  if (choice === 'inherit') return null;
  if (choice === 'allow' || choice === 'deny') return { enabled: choice === 'allow' };
  throw new Error('Choose Inherit, Allow or Do not allow this exception.');
}
export function crossBorderDestinations(rows, account = false) {
  if (!Array.isArray(rows)) throw new Error('Destination settings are unavailable.');
  const seen = new Set();
  return rows.map(row => {
    const invalid = () => { throw new Error('The saved destination settings could not be read. Refresh to try again.'); };
    let key;
    try { key = destinationKey(row?.countryCode); } catch { invalid(); }
    if (row.featureFlagKey !== key || seen.has(key) || typeof row.nameEn !== 'string' || !row.nameEn.trim() || typeof row.nameFr !== 'string' || !row.nameFr.trim() || (row.enabled != null && typeof row.enabled !== 'boolean')) invalid();
    const enabled = row.enabled ?? null;
    if (account) {
      if (typeof row.effectiveEnabled !== 'boolean' || !['ACCOUNT', 'COUNTRY', 'GLOBAL', 'DEFAULT'].includes(row.source)
          || (row.source === 'ACCOUNT') !== (enabled !== null) || (enabled !== null && enabled !== row.effectiveEnabled) || (row.source === 'DEFAULT' && row.effectiveEnabled)) invalid();
    } else if (typeof row.effectiveGlobalEnabled !== 'boolean' || row.effectiveGlobalEnabled !== (enabled ?? false)) invalid();
    seen.add(key);
    return { ...row, enabled };
  });
}
export function destinationCountryOverrides(rows, key) {
  if (!Array.isArray(rows)) throw new Error('Country overrides are unavailable.');
  const seen = new Set();
  return rows.map(row => {
    if (row?.key !== key || !isoCodes.has(row.countryCode) || typeof row.enabled !== 'boolean' || seen.has(row.countryCode)) throw new Error('The saved country overrides could not be read.');
    seen.add(row.countryCode);
    return { countryCode: row.countryCode, enabled: row.enabled };
  });
}
