export const reportStorageKey = actor => `fondeka:profitability-report:v1:${actor}`;
export const validReportId = id => typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
export const terminalReport = job => ['COMPLETED', 'FAILED', 'EXPIRED'].includes(job?.status);
export const reportPollDelay = attempt => Math.min(15000, 2000 * 2 ** Math.min(attempt, 3));
const states = ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'EXPIRED'];
// V1 covers monthly budgets. V2 and V3 also support individual company expenses.
const analysisVersions = new Set(['COMPANY_PROFITABILITY_V1', 'COMPANY_PROFITABILITY_V2', 'COMPANY_PROFITABILITY_V3']);
const validDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 2000) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const validMonth = value => typeof value === 'string' && /^\d{4}-\d{2}$/.test(value) && validDate(`${value}-01`);
const monthEnd = month => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
const validRange = (from, to) => validDate(from) && validDate(to) && from <= to && (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) < 24;
export function reportToday(zone, now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const part = name => parts.find(item => item.type === name).value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  } catch { return null; }
}
export const previousReportMonth = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
export function clearReportRecovery(storage, keepActor = null) {
  const keep = keepActor == null ? null : reportStorageKey(keepActor);
  for (let i = storage.length - 1; i >= 0; i--) { const key = storage.key(i); if (key?.startsWith('fondeka:profitability-report:v1:') && key !== keep) storage.removeItem(key); }
}
function rates(input = []) {
  if (!Array.isArray(input) || input.length > 2400) throw new Error('Use at most 2400 historical monthly expense rates.');
  const seen = new Set();
  return input.map(row => {
    const currency = row.currency?.trim().toUpperCase(), value = String(row.usdPerUnit ?? '').trim();
    if (!validMonth(row.month) || !/^[A-Z]{3}$/.test(currency || '') || !/^\d+(?:\.\d{1,12})?$/.test(value) || !/[1-9]/.test(value)) throw new Error('Provide a month, currency and positive USD-per-unit rate, with up to 12 decimals.');
    const [whole, fraction = ''] = value.split('.');
    if (BigInt(whole) > 1000000n || BigInt(whole) === 1000000n && /[1-9]/.test(fraction)) throw new Error('The USD-per-unit rate is too large.');
    const key = `${row.month}:${currency}`; if (seen.has(key)) throw new Error('Use one rate for each expense month and currency.'); seen.add(key);
    if (currency === 'USD' && (BigInt(whole) !== 1n || /[1-9]/.test(fraction))) throw new Error('USD already has a conversion rate of one.');
    const source = row.source?.trim() || null; if (source && source.length > 160) throw new Error('Rate sources support up to 160 characters.');
    return { month: row.month, currency, usdPerUnit: `${BigInt(whole)}${fraction ? `.${fraction}` : ''}`, source };
  }).sort((a, b) => `${a.month}:${a.currency}`.localeCompare(`${b.month}:${b.currency}`));
}
function validRequest(request) {
  if (!request || !['en', 'fr'].includes(request.language) || !['PDF', 'CSV'].includes(request.format) || !['PREVIOUS_PERIOD', 'PREVIOUS_YEAR'].includes(request.comparisonMode)
      || typeof request.includeDetails !== 'boolean' || typeof request.timeZone !== 'string' || !request.timeZone.trim() || request.timeZone.length > 80) throw new Error('Choose a report language, format, comparison and timezone.');
  const month = validMonth(request.month) && !request.from && !request.to;
  if (!month && (request.month || !validRange(request.from, request.to))) throw new Error('Choose a valid date, month or range spanning at most 24 calendar months.');
  return { ...(month ? { month: request.month } : { from: request.from, to: request.to }), language: request.language, timeZone: request.timeZone.trim(), format: request.format,
    comparisonMode: request.comparisonMode, includeDetails: request.includeDetails, expenseFxRates: rates(request.expenseFxRates) };
}
export function reportRequest(form, now = new Date()) {
  const today = reportToday(form.timeZone, now); if (!today) throw new Error('Choose a valid reporting timezone.');
  let period;
  switch (form.mode) {
    case 'month': period = { month: form.month }; break;
    case 'date': period = { from: form.date, to: form.date }; break;
    case 'range': period = { from: form.from, to: form.to }; break;
    case 'year': period = { from: `${form.year}-01-01`, to: form.year === today.slice(0, 4) ? today : `${form.year}-12-31` }; break;
    case 'thisMonth': period = { month: today.slice(0, 7) }; break;
    case 'lastMonth': period = { month: previousReportMonth(new Date(`${today}T12:00:00Z`)) }; break;
    case 'thisYear': period = { from: `${today.slice(0, 4)}-01-01`, to: today }; break;
    case 'lastYear': { const year = Number(today.slice(0, 4)) - 1; period = { from: `${year}-01-01`, to: `${year}-12-31` }; break; }
    default: throw new Error('Choose a date, month, year or custom interval.');
  }
  const request = validRequest({ ...period, language: form.language, timeZone: form.timeZone, format: form.format,
    comparisonMode: form.comparisonMode, includeDetails: form.includeDetails === true, expenseFxRates: form.expenseFxRates || [] });
  if (request.month ? `${request.month}-01` > today : request.to > today) throw new Error('Choose a past or current reporting period.');
  return request;
}
export function readReportIntent(raw, actor) {
  try {
    if (!raw || raw.length > 512000) return null;
    const value = JSON.parse(raw);
    if (String(value.actor) !== String(actor) || !validReportId(value.key) || value.jobId && !validReportId(value.jobId)) return null;
    return { actor: String(actor), key: value.key, jobId: value.jobId || null, request: validRequest(value.request) };
  } catch { return null; }
}
export function checkedReport(job, expectedId, request) {
  if (!job || !validReportId(job.id) || expectedId && job.id !== expectedId || !states.includes(job.status) || job.reportType !== 'COMPANY_PROFITABILITY' || job.currency !== 'USD'
      || job.language !== request.language || job.timeZone !== request.timeZone || job.format !== request.format || job.comparisonMode !== request.comparisonMode || job.includeDetails !== request.includeDetails
      || typeof job.monthToDate !== 'boolean' || typeof job.partialExpenseMonths !== 'boolean' || !validRange(job.fromDate, job.toDate) || !Number.isFinite(Date.parse(job.expiresAt))) throw new Error('Unexpected profitability report response. Retry the same request or check progress.');
  if (request.month ? job.fromDate !== `${request.month}-01` || job.toDate !== monthEnd(request.month) : job.fromDate !== request.from || job.toDate !== request.to) throw new Error('The report period does not match your saved request.');
  return job;
}
export function checkedAnalysis(analysis, job) {
  if (!analysis?.period || !analysis.basisVersion || !Number.isFinite(Date.parse(analysis.capturedAt))
      || !Array.isArray(analysis.insights) || !analysis.comparison) throw new Error('Incomplete profitability analysis.');
  const { period } = analysis;
  if (analysis.documentId !== job.id || analysis.currency !== 'USD' || period.fromDate !== job.fromDate || period.toDate !== job.toDate
      || period.language !== job.language || period.timeZone !== job.timeZone || period.comparisonMode !== job.comparisonMode) throw new Error('This analysis does not match the selected report.');
  if (!analysisVersions.has(analysis.basisVersion)) throw new Error('The report is ready, but this dashboard does not support its analysis version.');
  for (const section of [analysis.current, analysis.previous]) {
    if (!section?.totals || !Array.isArray(section.months) || !Array.isArray(section.services) || !Array.isArray(section.expenses) || !Array.isArray(section.missingFxRates) || !Array.isArray(section.missingMonths)) throw new Error('Incomplete profitability analysis.');
    for (const field of ['netRevenue', 'knownExpenses', 'actualExpenses', 'operatingResult', 'marginPercent', 'plannedExpenses', 'budgetVariance']) {
      const value = section.totals[field]; if (value != null && !/^-?\d+\.\d{2}$/.test(value)) throw new Error('Invalid financial amount in the analysis.');
    }
  }
  return analysis;
}
export function reportDownload(job, now = Date.now()) {
  if (job?.status !== 'COMPLETED' || !(Date.parse(job.expiresAt) > now) || !(Date.parse(job.downloadUrlExpiresAt) > now)) return null;
  try { const url = new URL(job.downloadUrl); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; } catch { return null; }
}
export function formatMoney(value, locale = 'en') {
  if (value == null) return locale === 'fr' ? 'Non confirmé' : 'Not confirmed';
  if (!/^-?\d+(?:\.\d{2})?$/.test(String(value))) return '-';
  const negative = String(value).startsWith('-'), [whole, fraction = '00'] = String(value).replace(/^-/, '').split('.');
  const group = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(BigInt(whole));
  const decimal = new Intl.NumberFormat(locale).formatToParts(1.1).find(p => p.type === 'decimal').value;
  return `${negative ? '-' : ''}${group}${decimal}${fraction}`;
}
