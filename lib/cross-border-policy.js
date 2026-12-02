export const CROSS_BORDER_FLAG_KEY = 'transactions.cross_border.enabled';

export const crossBorderChoice = enabled => enabled === true ? 'allow' : enabled === false ? 'domestic' : 'inherit';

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
export function crossBorderSettings(flag, accounts, countries) {
  const invalid = () => { throw new Error('The saved cross-border policy could not be read. Refresh to try again.'); };
  if (flag?.key !== CROSS_BORDER_FLAG_KEY || typeof flag.enabled !== 'boolean' || !Array.isArray(accounts) || !Array.isArray(countries)) invalid();
  const normalize = (rows, field, type) => {
    const seen = new Set();
    return rows.map(row => {
      if (!row || row.key !== CROSS_BORDER_FLAG_KEY || typeof row.enabled !== 'boolean') invalid();
      let value;
      try { value = crossBorderTarget(type, row[field]); } catch { invalid(); }
      if (seen.has(value)) invalid();
      seen.add(value);
      return { [field]: value, enabled: row.enabled };
    }).sort((a, b) => a[field].localeCompare(b[field], undefined, { numeric: true }));
  };
  return { enabled: flag.enabled, accounts: normalize(accounts, 'accountId', 'accountId'), countries: normalize(countries, 'countryCode', 'country') };
}
