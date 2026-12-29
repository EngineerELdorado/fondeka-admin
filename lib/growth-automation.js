// The worker evaluates strategies in this order, independent of JSON object order.
export const priority = ['FUNDING_HELP', 'FIRST_USE', 'SECOND_DAY', 'MISSED_ROUTINE', 'FORMER_REGULAR', 'LONG_ABSENCE'];
export const limits = {
  maxUnansweredAttempts: 100,
  cooldownDays: 3650,
  minContactGapDays: 3650,
  maxContactsPer30Days: 3,
  emailMinGapDays: 3650,
  emailDailyLimit: 50000
};
export const limitMinimum = (key) => (key === 'emailDailyLimit' ? 0 : 1);

export function orderedRules(rules) {
  return [...priority.filter((key) => Object.hasOwn(rules, key)), ...Object.keys(rules).filter((key) => !priority.includes(key))];
}

const list = (value) =>
  Array.isArray(value) && value.every((item) => typeof item === 'string') && new Set(value).size === value.length;
const validLimit = (key, n) => Number.isInteger(n) && n >= limitMinimum(key) && n <= limits[key];
const count = (n) => Number.isSafeInteger(n) && n >= 0;

export function isPolicy(value) {
  return (
    count(value?.version) &&
    typeof value.enabled === 'boolean' &&
    Object.keys(limits).every((key) => (key.startsWith('email') && !Object.hasOwn(value, key)) || validLimit(key, value[key])) &&
    !!value.strategies &&
    !Array.isArray(value.strategies) &&
    typeof value.strategies === 'object' &&
    Object.values(value.strategies).every(
      (rule) =>
        typeof rule?.enabled === 'boolean' &&
        list(rule.markets) &&
        list(rule.channels) &&
        (rule.pushWithAnnouncement === undefined || typeof rule.pushWithAnnouncement === 'boolean') &&
        (!rule.pushWithAnnouncement || (rule.channels.includes('PUSH') && !rule.channels.includes('ANNOUNCEMENT')))
    )
  );
}

export function checkedSummary(data) {
  if (
    !isPolicy(data?.policy) ||
    !count(data.dailyLimit) ||
    !Object.keys(data.policy.strategies).every((key) => list(data.readiness?.[key]?.supported) && data.readiness[key].channels)
  )
    throw Error('Invalid automation settings');
  return data;
}

export function checkedSimulation(data) {
  const { policy } = checkedSummary(data?.settings);
  if (!data.strategies || typeof data.strategies !== 'object' || Array.isArray(data.strategies))
    throw Error('Invalid simulation');
  for (const key of Object.keys(policy.strategies)) {
    if (!policy.strategies[key].enabled) continue;
    const row = data.strategies[key];
    if (
      !count(row?.eligible) ||
      !count(row.holdout) ||
      !count(row.queued) ||
      !row.selected ||
      !row.excluded ||
      !Object.values(row.selected).every(count) ||
      !Object.values(row.excluded).every(count)
    )
      throw Error('Missing strategy estimate');
  }
  return data;
}

export function limitValues(policy) {
  // Older deployments and historical snapshots may not expose email controls.
  return Object.fromEntries(
    Object.keys(limits)
      .filter((key) => Object.hasOwn(policy, key))
      .map((key) => [key, String(policy[key])])
  );
}

export function limitChanges(policy, values, t) {
  const patch = {};
  for (const key of Object.keys(limits)) {
    if (!Object.hasOwn(policy, key)) continue;
    const value = Number(values[key]);
    if (!/^\d+$/.test(values[key]) || !validLimit(key, value))
      throw Error(t('Check the ranges for each contact limit.', 'Vérifiez les valeurs de chaque limite de contact.'));
    if (policy[key] !== value) patch[key] = value;
  }
  return Object.keys(patch).length ? { expectedVersion: policy.version, ...patch } : null;
}

export function ruleChanges(policy, key, rule, supported, t) {
  const original = policy.strategies[key];
  const changes = {};
  if (original.enabled !== rule.enabled) changes.enabled = rule.enabled;
  const markets = [...rule.markets].sort();
  if (!list(markets) || markets.length > 250 || markets.some((code) => !/^[A-Z]{2}$/.test(code)))
    throw Error(t('Choose up to 250 countries.', 'Choisissez jusqu’à 250 pays.'));
  if (markets.join() !== [...original.markets].sort().join()) changes.markets = markets;
  if (rule.channels.join() !== original.channels.join()) {
    if (!list(rule.channels) || rule.channels.some((ch) => !supported.includes(ch)))
      throw Error(t('Remove unsupported channels.', 'Retirez les canaux non pris en charge.'));
    changes.channels = [...rule.channels];
  }
  const paired = rule.channels.includes('PUSH') && !!rule.pushWithAnnouncement;
  if (paired && (rule.channels.includes('ANNOUNCEMENT') || !supported.includes('ANNOUNCEMENT')))
    throw Error(t('Use Push without a separate announcement.', 'Utilisez le push sans annonce séparée.'));
  if (paired !== !!original.pushWithAnnouncement) changes.pushWithAnnouncement = paired;
  if (!Object.keys(changes).length) return null;
  if (rule.enabled && (!markets.length || !rule.channels.length))
    throw Error(
      t('Choose a country and a channel, or turn the strategy off.', 'Choisissez un pays et un canal ou désactivez la stratégie.')
    );
  return { expectedVersion: policy.version, ...changes };
}

export function pairPush(rule, paired) {
  return {
    ...rule,
    pushWithAnnouncement: paired,
    channels: paired ? ['PUSH', ...rule.channels.filter((code) => !['PUSH', 'ANNOUNCEMENT'].includes(code))] : rule.channels
  };
}

// Build both parts from one saved version. Simulated settings never advance it.
export function previewBody(summary, strategy, rule, values, t) {
  const { policy, readiness } = summary;
  const changes = strategy && ruleChanges(policy, strategy, rule, readiness[strategy].supported, t);
  const limits = limitChanges(policy, values, t);
  return { ...(changes && { strategy, changes }), ...(limits && { limits }) };
}

export function moveChannel(channels, index, delta) {
  const to = index + delta;
  if (to < 0 || to >= channels.length) return channels;
  const next = channels.slice();
  next.splice(to, 0, ...next.splice(index, 1));
  return next;
}

export function resultFilters(input, t) {
  const filters = {};
  if (input.market) filters.market = input.market;
  if (input.locale) filters.locale = input.locale;
  if (input.version !== '') {
    if (!/^\d+$/.test(input.version) || !count(Number(input.version)))
      throw Error(t('Use a whole policy version starting at 0.', 'Indiquez un numéro de version entier à partir de 0.'));
    filters.version = Number(input.version);
  }
  if (input.from || input.through) {
    if (!input.from || !input.through)
      throw Error(t('Select both assignment dates.', 'Choisissez les deux dates d’attribution.'));
    filters.from = input.from;
    filters.through = input.through;
  }
  return filters;
}
