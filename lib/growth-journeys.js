export const firstResults = ['FAILED', 'COMPLETED', 'PENDING', 'CANCELED', 'REFUNDED'];
export const recoveryKeys = ['recovered_same_route', 'recovered_other_route', 'recovered_unknown_route'];
export const fundingOutcomes = [
  'succeeded_first',
  ...recoveryKeys,
  'no_success_7d',
  'pending',
  'timing_unknown',
  'in_follow_up'
];
export const providerSignals = [
  'explicit_decline',
  'not_approved',
  'provider_timeout',
  'balance_signal',
  'other_provider_signal',
  'no_provider_signal'
];
export const followUp = ['any_pending', 'attempted_again', 'attempted_again_within_10m', 'additional_records'];
export const signupCounts = [
  'signups',
  'attempted',
  'no_attempt_7d',
  'activated',
  'timing_unknown',
  'in_follow_up',
  'instrumented'
];
export const signupFunnel = ['home', 'selected', 'started', 'confirmation_viewed', 'confirmation_submitted'];
export const fundingSteps = ['funding_selected', 'funding_submitted', 'funding_selection_no_attempt'];
export const mobileSteps = ['mobile_money_selected', 'mobile_money_then_viewed', 'mobile_money_then_submitted'];
export const versionSteps = [
  'home',
  'funding_selected',
  'funding_started',
  'mobile_money_selected',
  'mobile_money_then_viewed',
  'mobile_money_then_submitted',
  'first_record_mobile_money',
  'first_record_funded'
];
const versionCounts = [
  'signups',
  'instrumented',
  'attempted',
  'activated',
  'mobile_money_first_records',
  'mobile_money_first_with_submission',
  'mobile_money_first_funded'
];
export const timingOutcomes = ['already_paid', 'same_day_unknown_order', 'shortly_before', 'too_early', 'no_payment_by_day_60'];

export function journeyParams(kind, values, t = (en) => en) {
  const country = values.country.trim().toUpperCase();
  if ((country || kind === 'backtest') && !/^[A-Z]{2}$/.test(country))
    throw Error(t('Enter a two-letter market code.', 'Indiquez un code pays à deux lettres.'));
  if (kind === 'backtest') {
    const biller = values.biller.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]*$/.test(biller)) throw Error(t('Enter a biller code.', 'Indiquez un code de facturier.'));
    return { country, biller };
  }
  const weeks = Number(values.weeks);
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12)
    throw Error(t('Choose 1 to 12 weeks.', 'Choisissez de 1 à 12 semaines.'));
  return { ...(country && { country }), weeks };
}

const dayMs = 86400000;
export function shiftDay(day, offset) {
  return new Date(Date.parse(day) + offset * dayMs).toISOString().slice(0, 10);
}

function mondayUtc(asOf) {
  return shiftDay(asOf, -((new Date(asOf).getUTCDay() + 6) % 7));
}

// Keep empty weeks in the requested period even when no cohort row was returned.
export function cohortBounds(asOf, weeks) {
  const monday = mondayUtc(asOf);
  return { start: shiftDay(monday, -7 * weeks), end: shiftDay(monday, -1) };
}

export function cohortDates(rows, period) {
  const weeks = rows.map((row) => row.week_start).sort();
  if (!weeks.length) return {};
  const start = weeks[0];
  const end = shiftDay(weeks.at(-1), 6);
  return {
    start: start < period?.from ? period.from : start,
    end: end > period?.through ? period.through : end
  };
}

// The rolling view grows through Sunday. Only an explicit end date closes a week early.
export function observingSignupWeeks(rows, report, fixedPeriod) {
  const weeks = new Map();
  // Only an echoed through-today range can establish zero signups this week.
  if (!fixedPeriod && report.period) {
    const end = report.period.through;
    const start = mondayUtc(end);
    weeks.set(start, { start, end, signups: 0, includedFrom: shiftDay(start, 7 + report.observationDays) });
  }
  for (const row of rows) {
    if (row.observation_window_complete) continue;
    const week = row.week_start;
    if (!weeks.has(week)) {
      const { start, end } = cohortDates([row], report.period);
      const lastDay = fixedPeriod ? end : shiftDay(week, 6);
      weeks.set(week, { start, end, signups: 0, includedFrom: shiftDay(lastDay, 1 + report.observationDays) });
    }
    weeks.get(week).signups += row.signups;
  }
  return [...weeks.values()].sort((a, b) => b.start.localeCompare(a.start));
}

const validDate = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const count = (value) => Number.isSafeInteger(value) && value >= 0;
export function isJourneyReport(kind, data) {
  if (
    !validDate(data?.asOf) ||
    typeof data.timeBasis !== 'string' ||
    !Number.isInteger(data.observationDays) ||
    data.observationDays < 1 ||
    !Array.isArray(data.rows)
  )
    return false;
  const rows = data.rows;
  if (!rows.length) return true;
  if (!rows.every((row) => typeof row?.observation_window_complete === 'boolean')) return false;
  if (kind === 'backtest') {
    const personal = rows.find((row) => row.rule === 'PERSONAL'),
      fixed = rows.find((row) => row.rule === 'FIXED_30');
    return (
      rows.length === 2 &&
      !!personal &&
      !!fixed &&
      validDate(personal.anchor_from) &&
      validDate(personal.anchor_before) &&
      count(personal.predictions) &&
      count(personal.accounts) &&
      ['anchor_from', 'anchor_before', 'predictions', 'accounts', 'mature_intervals', 'mature_accounts'].every(
        (key) => personal[key] === fixed[key]
      )
    );
  }
  if (kind === 'versions') {
    return rows.every(
      (row) =>
        validDate(row.week_start) &&
        typeof row.app_version === 'string' &&
        row.app_version &&
        versionCounts.every((key) => count(row[key])) &&
        (row.observed_steps === null || versionSteps.every((key) => count(row.observed_steps?.[key])))
    );
  }
  return rows.every(
    (row) =>
      validDate(row.week_start) &&
      (kind === 'funding' ? firstResults.includes(row.first_result) && count(row.accounts) : count(row.signups))
  );
}

export function windowState(rows) {
  if (!rows?.length) return 'empty';
  if (rows.every((row) => row.observation_window_complete === true)) return 'complete';
  return rows.some((row) => row.observation_window_complete === true) ? 'mixed' : 'observing';
}

function totals(rows, keys) {
  return Object.fromEntries(
    keys.map((key) => [key, rows.reduce((sum, row) => (sum != null && count(row[key]) ? sum + row[key] : null), 0)])
  );
}

export function fundingSummary(rows) {
  const result = totals(rows, ['accounts', ...fundingOutcomes, ...followUp, ...providerSignals]);
  const recovered = recoveryKeys.every((key) => count(result[key]))
    ? recoveryKeys.reduce((n, key) => n + result[key], 0)
    : null;
  const statuses = Object.fromEntries(
    firstResults.map((status) => [
      status,
      rows.reduce((sum, row) => (row.first_result === status ? sum + row.accounts : sum), 0)
    ])
  );
  const complete = windowState(rows) === 'complete';
  const failedOnly =
    result.accounts > 0 && statuses.FAILED === result.accounts && rows.every((row) => row.first_result === 'FAILED');
  return {
    ...result,
    complete,
    statuses,
    recovered,
    recoveryRate: complete && failedOnly && recovered != null ? recovered / result.accounts : null
  };
}

// The backend compares stored route IDs. Never infer recovery from display names.
export function fundingGroups(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.week_start, row.country, row.operator, row.provider]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()].map((group) => ({ row: group[0], summary: fundingSummary(group) }));
}

function observedTotals(rows, keys) {
  const measured = rows.filter((row) => row.observed_steps != null);
  if (!measured.length || rows.some((row) => row.observed_steps == null && row.instrumented !== 0)) return null;
  return totals(
    measured.map((row) => row.observed_steps),
    keys
  );
}

// This is another partition of the signup cohort, never an additional population.
export function versionGroups(rows, weekly) {
  const groups = new Map();
  for (const row of rows) {
    const key = weekly ? JSON.stringify([row.app_version, row.week_start, row.country]) : row.app_version;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return Array.from(groups.values(), (group) => ({
    version: group[0].app_version,
    week: weekly ? group[0].week_start : null,
    country: weekly ? group[0].country : null,
    complete: windowState(group) === 'complete',
    ...totals(group, versionCounts),
    steps: observedTotals(group, versionSteps)
  }));
}

export function signupSummary(rows) {
  const result = totals(rows, signupCounts);
  const steps = observedTotals(rows, [
    ...signupFunnel,
    ...fundingSteps,
    ...mobileSteps,
    'home_no_selection',
    'explicit_exit',
    'attempted',
    'activated'
  ]);
  const complete = windowState(rows) === 'complete';
  return {
    ...result,
    complete,
    steps,
    activationRate: complete && result.signups > 0 && result.activated != null ? result.activated / result.signups : null
  };
}

// Journey endpoints support market selection only. With several markets, request
// all market rows once, then restrict before grouping or calculating rates.
export function decisionCohort(rows, countries) {
  const selected = countries.length ? rows.filter((row) => countries.includes(row.country)) : rows;
  const mature = selected.filter((row) => row.observation_window_complete);
  return { selected, mature, weekCount: new Set(mature.map((row) => row.week_start)).size };
}

export function fundingTargets(mature) {
  return {
    all: fundingSummary(mature),
    failed: fundingSummary(mature.filter((row) => row.first_result === 'FAILED'))
  };
}

// Route labels identify the operator to investigate, never whether a customer
// came back through the same funding method. That attribution comes from the API.
export function congoFunding(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (row.country !== 'CD' || !row.observation_window_complete) continue;
    const operator = /airtel/i.test(row.operator) ? 'Airtel' : /orange/i.test(row.operator) ? 'Orange' : null;
    if (!operator) continue;
    const key = JSON.stringify([operator, row.provider]);
    if (!groups.has(key)) groups.set(key, { operator, provider: row.provider, records: [] });
    groups.get(key).records.push(row);
  }
  return Array.from(groups.values(), ({ operator, provider, records }) => ({
    operator,
    provider,
    ...fundingTargets(records)
  })).sort((a, b) => a.operator.localeCompare(b.operator) || b.all.accounts - a.all.accounts);
}
