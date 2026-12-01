export const OSMOSE_MARKETS = ['CD', 'RW'];
export const OSMOSE_FIELDS = ['userId', 'distributorId', 'regionId', 'countryId', 'saleDeviceId', 'applicationName', 'defaultMedia', 'paymentMeanId', 'countryCode', 'providerCurrency', 'timeZone'];
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const fail = message => { throw new Error(message); };

export function osmoseAccess(session) {
  return [session?.tokens?.accessToken?.payload, session?.tokens?.idToken?.payload]
    .flatMap(payload => [payload?.['cognito:groups'], payload?.groups])
    .flatMap(value => Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [])
    .some(role => ['ADMIN', 'SUPER_ADMIN'].includes(String(role).trim().toUpperCase()));
}
export function osmoseAccountId(value) {
  const id = String(value).trim();
  if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) fail('Enter a positive account ID.');
  return id;
}
export function osmoseProfile(value, market) {
  const s = value?.settings;
  if (!OSMOSE_MARKETS.includes(value?.market) || market && value.market !== market
    || !Number.isSafeInteger(value.version) || value.version < 0 || !object(s)
    || typeof s.enabled !== 'boolean' || !object(s.accountOverrides)
    || OSMOSE_FIELDS.some(key => typeof s[key] !== 'string') || s.countryCode !== value.market
    || ['contextFilterIds', 'personIdLengths', 'equipmentIdLengths'].some(key => !Array.isArray(s[key]))
    || typeof value.credentialsPresent !== 'boolean' || typeof value.credentialValid !== 'boolean') fail('The server did not return a supported OSMOSE market profile.');
  Object.entries(s.accountOverrides).forEach(([id, enabled]) => { osmoseAccountId(id); if (typeof enabled !== 'boolean') fail('Unsupported account overrides.'); });
  return value;
}
export const osmoseClone = value => JSON.parse(JSON.stringify(value));
const stable = value => Array.isArray(value) ? value.map(stable) : object(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
export const osmoseEqual = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));

export function osmoseReminderEmails(values) {
  if (!Array.isArray(values) || values.length > 50) fail('Supply at most 50 individual email addresses.');
  const emails = values.map(value => {
    if (typeof value !== 'string' || /[\r\n]/.test(value)) fail('Enter one email address per recipient, without display names or line breaks.');
    const email = value.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email)) fail('Enter one valid email address per recipient, without display names or address lists.');
    return email;
  });
  return [...new Set(emails)];
}
export function osmoseReminderPolicy(value, market) {
  if (!object(value) || !OSMOSE_MARKETS.includes(value.market) || value.market !== market || !Number.isSafeInteger(value.version) || value.version < 0
    || typeof value.enabled !== 'boolean' || !Number.isInteger(value.leadTimeMinutes) || value.leadTimeMinutes < 1 || value.leadTimeMinutes > 2147483647
    || !Array.isArray(value.emails) || !osmoseEqual(osmoseReminderEmails(value.emails), value.emails)) fail('The server did not return a supported reminder policy for this market.');
  return value;
}
export function osmoseReminderPayload(version, draft) {
  const minutes = String(draft.leadTimeMinutes).trim();
  if (!Number.isSafeInteger(version) || version < 0 || typeof draft.enabled !== 'boolean') fail('Reload the saved reminder policy before saving.');
  if (!/^\d+$/.test(minutes) || Number(minutes) < 1 || Number(minutes) > 2147483647) fail('Reminder minutes must be a whole number from 1 to 2,147,483,647.');
  return { version, enabled: draft.enabled, leadTimeMinutes: Number(minutes), emails: osmoseReminderEmails(draft.emails) };
}

export function osmoseCredentialExpiry(profile, now = Date.now()) {
  const expiresAt = typeof profile?.credentialExpiresAt === 'string' ? Date.parse(profile.credentialExpiresAt) : NaN;
  if (!profile?.credentialsPresent) return { state: 'missing', tone: 'critical', seconds: null, clock: null };
  if (!Number.isFinite(expiresAt)) return { state: 'unknown', tone: 'critical', seconds: null, clock: null };
  const remaining = expiresAt - now;
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  const state = remaining <= 0 ? 'expired' : profile.credentialValid === false ? 'rejected' : remaining <= 15 * 60000 ? 'critical' : remaining <= 2 * 3600000 ? 'warning' : 'normal';
  const tone = ['expired', 'rejected', 'critical'].includes(state) ? 'critical' : state === 'warning' ? 'warning' : 'normal';
  const clock = [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
  return { state, tone, seconds, clock };
}

export function osmoseSettingsPayload(profile, settings) {
  osmoseProfile({ ...profile, settings }, profile.market);
  const safe = value => /^[A-Za-z0-9_-]{1,64}$/.test(value);
  const vars = ['userId', 'distributorId', 'regionId', 'countryId', 'saleDeviceId', 'defaultMedia', 'paymentMeanId'];
  const configured = settings.enabled || Object.values(settings.accountOverrides).includes(true);
  if (vars.some(key => settings[key] !== '' && !safe(settings[key])) || settings.applicationName !== 'MYOSMOSE'
    || settings.contextFilterIds.length > 10 || settings.contextFilterIds.some(value => typeof value !== 'string' || !safe(value))) fail('Check the provider IDs and context filters.');
  if (configured && (vars.some(key => !safe(settings[key])) || !settings.contextFilterIds.length || !(settings.personIdLengths.length + settings.equipmentIdLengths.length))) fail('Complete the provider settings and verified identifier formats before enabling automation.');
  const lengths = [...settings.personIdLengths, ...settings.equipmentIdLengths];
  if (lengths.some(n => !Number.isInteger(n) || n < 1 || n > 18) || new Set(lengths).size !== lengths.length) fail('Identifier lengths must be distinct whole numbers from 1 to 18, without overlap.');
  if (!(profile.market === 'RW' ? ['RWF'] : ['CDF', 'USD']).includes(settings.providerCurrency)) fail('Select a supported provider currency for this market.');
  try { new Intl.DateTimeFormat('en', { timeZone: settings.timeZone }); } catch { fail('Enter a valid reporting timezone.'); }
  if (Object.keys(settings.accountOverrides).length > 10000) fail('At most 10,000 account overrides are supported.');
  return { version: profile.version, settings: osmoseClone(settings) };
}
export function osmoseMapping(value) {
  if (!object(value) || !['OFFER', 'OPTION'].includes(value.kind) || typeof value.localCode !== 'string' || !value.localCode.trim() || value.localCode.length > 255
    || typeof value.active !== 'boolean' || !Array.isArray(value.providerProductIds) || value.providerProductIds.length > 10
    || value.kind === 'OFFER' && value.providerProductIds.length !== 1
    || new Set(value.providerProductIds).size !== value.providerProductIds.length
    || value.providerProductIds.some(id => typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id))) fail('Use an existing local code and valid, unique provider IDs. An offer needs exactly one provider ID.');
  return value;
}
export function osmoseJwt(value, now = Date.now()) {
  const token = typeof value === 'string' ? value.trim() : '';
  if (token.length > 16000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) fail('Enter the raw JWT without a Bearer prefix.');
  let expiry;
  try { const text = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); expiry = JSON.parse(atob(text)).exp; } catch { fail('Enter a valid JWT with an expiry.'); }
  if (!Number.isInteger(expiry) || expiry * 1000 <= now + 60000 || expiry * 1000 > now + 86400000) fail('The JWT must expire more than 60 seconds and no more than 24 hours from now.');
  return { jwt: token };
}
export function osmoseError(error) {
  return String(error?.message || 'OSMOSE request failed.')
    .replace(/osk_[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?/g, '[redacted]')
    .replace(/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]');
}

const syncVersion = value => Number.isSafeInteger(value) && value >= 0;
const syncText = value => typeof value === 'string' && value.trim() !== '' && !/[\x00-\x1f\x7f]/.test(value);
const syncUuid = value => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
const syncDate = value => value === null || typeof value === 'string'
  && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
const syncFields = ['market', 'version', 'enabled', 'keyId', 'expectedSubject', 'lastReceivedAt', 'lastSyncedAt', 'lastResult', 'lastError', 'credentialExpiresAt'];

export function osmoseTokenSyncStatus(value, market) {
  if (!object(value) || !OSMOSE_MARKETS.includes(market) || value.market !== market || !syncVersion(value.version)
    || typeof value.enabled !== 'boolean' || !(value.keyId === null || syncUuid(value.keyId))
    || !(value.expectedSubject === null || syncText(value.expectedSubject) && value.expectedSubject.length <= 255)
    || value.enabled && (!value.keyId || !value.expectedSubject)
    || ['lastReceivedAt', 'lastSyncedAt', 'credentialExpiresAt'].some(key => !syncDate(value[key]))
    || ['lastResult', 'lastError'].some(key => !(value[key] === null || syncText(value[key])))) fail('The browser sync status could not be verified.');
  // GET metadata is never a source of a setup payload, even if a future server adds fields.
  return Object.fromEntries(syncFields.map(key => [key, value[key]]));
}
export function osmoseTokenSyncPayload(version, expectedSubject = '') {
  if (!syncVersion(version) || typeof expectedSubject !== 'string') fail('Reload browser sync status before continuing.');
  const subject = expectedSubject.trim();
  if (subject && (!syncText(subject) || subject.length > 255) || /[\x00-\x1f\x7f]/.test(expectedSubject)) fail('Enter a trusted access-token subject of at most 255 characters without control characters.');
  return { version, ...(subject ? { expectedSubject: subject } : {}) };
}
export function osmoseTokenSyncIssued(value, market, version, settings) {
  const configuration = osmoseTokenSyncStatus(value?.configuration, market);
  if (!syncVersion(version) || configuration.version !== version + 1 || !configuration.enabled
    || !syncText(value.syncKey) || !new RegExp(`^osk_${configuration.keyId}\\.[A-Za-z0-9_-]+$`, 'i').test(value.syncKey)
    || !syncText(value.userId) || !syncText(value.distributorId)
    || value.userId !== settings?.userId || value.distributorId !== settings?.distributorId
    || Object.keys(value).some(key => !['configuration', 'syncKey', 'userId', 'distributorId'].includes(key))
    || Object.keys(value.configuration).some(key => !syncFields.includes(key))) fail('The browser setup could not be verified. Reload status before continuing.');
  return value;
}
export function osmoseTokenSyncRevoked(value, market, version) {
  const next = osmoseTokenSyncStatus(value, market);
  if (!syncVersion(version) || next.version !== version + 1 || next.enabled || next.keyId !== null || next.lastResult !== 'REVOKED') fail('Browser revocation could not be verified.');
  return next;
}
export function osmoseSyncOrigin(base, canonical) {
  try {
    const url = new URL(canonical || base);
    if (url.username || url.password || url.search || url.hash
      || canonical && url.pathname !== '/'
      || !(url.protocol === 'https:' || url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) return null;
    return url.origin;
  } catch { return null; }
}
export function osmoseOperation(value, id) {
  if (value?.mode === 'MANUAL') return value;
  if (!object(value) || value.mode !== 'OSMOSE' || String(value.transaction_id) !== String(id) || !OSMOSE_MARKETS.includes(value.market) || typeof value.state !== 'string') fail('The OSMOSE operation could not be verified.');
  return value;
}
export const osmoseCanRefetch = value => value?.mode === 'OSMOSE' && Boolean(value.order_id) && ['INQUIRY', 'REVIEW'].includes(value.state);
export const osmosePolling = (operation, status) => operation?.mode === 'OSMOSE' && !['REVIEW', 'RESOLVED', 'STOPPED'].includes(operation.state)
  && !['COMPLETED', 'FAILED', 'CANCELED', 'CANCELLED', 'REFUNDED'].includes(String(status).toUpperCase());
