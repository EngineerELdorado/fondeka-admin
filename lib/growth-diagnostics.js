// Both diagnostics are read-only. Their rows are evidence, not audience filters.
export const routeFields = ['country', 'action', 'biller', 'operator', 'payment_provider', 'bill_provider'];
export const reasons = [
  'insufficient_funds',
  'not_approved',
  'account_or_meter',
  'timeout',
  'limit_exceeded',
  'unavailable',
  'authentication',
  'unclassified'
];
export const situations = [
  'never_attempted',
  'unresolved_before_success',
  'failed_without_success',
  'other_without_success',
  'one_success',
  'multiple_on_one_day',
  'returned_another_day',
  'repeat_timing_unknown'
];

const count = (value) => Number.isSafeInteger(value) && value >= 0;
const validDate = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));

const dayMs = 86400000;

// Older deployments ignore date parameters. Do not label their rolling data as a custom range.
export function checkPeriod(data, period) {
  if (period && (data?.period?.from !== period.from || data?.period?.through !== period.through))
    throw Object.assign(new Error('Report dates were not applied'), { code: 'PERIOD_UNSUPPORTED' });
  return data;
}

export function validPeriod({ from, through }, today) {
  const valid = (day) => /^\d{4}-\d{2}-\d{2}$/.test(day) && validDate(day) && new Date(day).toISOString().slice(0, 10) === day;
  const month = (day) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
  return (
    valid(from) &&
    valid(through) &&
    from >= '0001-01-01' &&
    from <= through &&
    through <= today &&
    month(through) - month(from) < 24
  );
}

export function recoveryComplete(period, asOf) {
  return !period || Date.parse(period.from) + 7 * dayMs <= Math.min(Date.parse(asOf), Date.parse(period.through) + dayMs);
}

export function isWeeklyReport(data) {
  return (
    validDate(data?.asOf) &&
    validDate(data.weekEndExclusive) &&
    (data.period
      ? Date.parse(data.weekEndExclusive) === Date.parse(data.period.through) + dayMs
      : new Date(data.weekEndExclusive).getUTCDay() === 1) &&
    count(data.situations?.accounts) &&
    Array.isArray(data.firstAttempts) &&
    data.firstAttempts.every((row) => count(row?.failed) && count(row.attempts)) &&
    Array.isArray(data.habits) &&
    data.habits.every((row) => count(row?.mature) && count(row.overdue)) &&
    Array.isArray(data.queue) &&
    data.queue.every(
      (item) =>
        typeof item?.kind === 'string' &&
        typeof item.owner === 'string' &&
        count(item.affectedAccounts) &&
        (count(item.evidence) || (item.evidence && typeof item.evidence === 'object'))
    )
  );
}

export function weekRanges(endExclusive, locale, period) {
  const end = period ? Date.parse(period.through) + dayMs : Date.parse(endExclusive);
  const days = period ? (end - Date.parse(period.from)) / dayMs : 7;
  const day = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: period ? 'numeric' : undefined,
    timeZone: 'UTC'
  });
  const ago = (offset) => day.format(end - offset * dayMs);
  const range = (start) => (days === 1 ? ago(start) : ago(start) + ' – ' + ago(start - days + 1));
  return { latest: range(days), prior: range(2 * days), boundary: ago(0) };
}

// These are first attempts per product action. One account may contribute several actions.
export function attemptTotals(routes) {
  const keys = [
    'attempts',
    'failed',
    'pending',
    'completed',
    'prior_attempts',
    'prior_failed',
    'prior_completed',
    'prior_recovered_7d',
    'prior_recovery_unknown',
    ...reasons
  ];
  return Object.fromEntries(
    keys.map((key) => [key, routes.reduce((sum, row) => (sum != null && count(row[key]) ? sum + row[key] : null), 0)])
  );
}

export const routeValue = (value) => String(value ?? '').trim() || 'UNKNOWN';
export function narrowRows(rows, filters) {
  const entries = Object.entries(filters).filter(([, value]) => value);
  return rows.filter((row) =>
    entries.every(([field, value]) =>
      field === 'reason' ? reasons.includes(value) && row[value] > 0 : routeValue(row[field]) === value
    )
  );
}

export const pilotChannels = ['EMAIL', 'PUSH', 'SMS', 'WHATSAPP'];
export function pilotRequest(values, t = (en) => en) {
  const { channel, locale } = values;
  const country = values.country.trim().toUpperCase();
  const biller = values.biller.trim().toUpperCase();
  if (
    !/^[A-Z]{2}$/.test(country) ||
    !/^[A-Z][A-Z0-9_]*$/.test(biller) ||
    !pilotChannels.includes(channel) ||
    !['fr', 'en'].includes(locale)
  )
    throw Error(
      t(
        'Choose a market, biller, direct channel and language.',
        'Choisissez un marché, un fournisseur, un canal direct et une langue.'
      )
    );
  const request = { country, biller, channel, locale };
  const min = Number(values.minGapDays ?? 21),
    max = Number(values.maxGapDays ?? 45);
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 7 || max > 60 || min > max)
    throw Error(t('Choose an ordered interval from 7 to 60 days.', 'Choisissez un intervalle croissant entre 7 et 60 jours.'));
  if (min !== 21 || max !== 45) Object.assign(request, { minGapDays: min, maxGapDays: max });
  const baseline = values.baselinePercent,
    lift = values.liftPoints;
  if ((baseline != null && baseline !== '') || (lift != null && lift !== '')) {
    const base = Number(baseline),
      delta = Number(lift);
    if (!(base > 0 && delta >= 0.01 && base + delta < 100))
      throw Error(
        t(
          'Enter both values. Use a positive baseline, at least 0.01 points of lift and a total below 100%.',
          'Indiquez les deux valeurs. Le taux doit être positif, le gain d’au moins 0,01 point et le total inférieur à 100 %.'
        )
      );
    request.baselineRate = base / 100;
    request.minimumLift = delta / 100;
  }
  return request;
}
export function isPilotPreview(data, request) {
  return (
    data?.previewOnly === true &&
    validDate(data.asOf) &&
    Array.isArray(data.reviewRequired) &&
    data.reviewRequired.every((code) => typeof code === 'string') &&
    (data.sizing == null ||
      (count(data.sizing.perArm) && count(data.sizing.total) && typeof data.sizing.enoughReachable === 'boolean')) &&
    ['country', 'biller', 'channel', 'locale'].every((key) => data.request?.[key] === request[key]) &&
    data.minGapDays === (request.minGapDays ?? 21) &&
    data.maxGapDays === (request.maxGapDays ?? 45) &&
    (data.request.baselineRate ?? null) === (request.baselineRate ?? null) &&
    (data.request.minimumLift ?? null) === (request.minimumLift ?? null) &&
    count(data.counts?.reachable) &&
    typeof data.counts.available === 'boolean'
  );
}
