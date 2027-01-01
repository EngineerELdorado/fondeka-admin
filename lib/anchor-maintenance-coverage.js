// Intentionally a restricted CSV. No card numbers, account details, rounded prices or inferred dates.
export const coverageHeader = 'nativeCardId,cardId,costMinor,originalIssueAt,absorbed';
const reject = (code, row) => { throw Object.assign(new Error(code), { code, row }); };
const integer = value => /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
const count = n => Number.isSafeInteger(n) && n >= 0;
const referencePattern = /^[a-zA-Z0-9][a-zA-Z0-9_./#-]{0,127}$/;
const cardPattern = /^[a-zA-Z0-9_-]{1,128}$/;
export const validCoverageMonth = (month, now = new Date()) =>
  /^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(month) && month <= now.toISOString().slice(0, 7);

export function coveragePolicy(policy) {
  const { ageMode, minimumDays, active, userFrozen, feeArrears, overdueLoan, version } = policy || {};
  if (!['ONE_MONTH', 'SKIP_ISSUE_MONTH', 'DAYS', 'NONE'].includes(ageMode) || !count(version)
      || (ageMode === 'DAYS' ? !count(minimumDays) || minimumDays < 1 || minimumDays > 3650 : minimumDays !== 0)
      || ![active, userFrozen, feeArrears, overdueLoan].every(value => typeof value === 'boolean')) reject('changed');
  return { ageMode, minimumDays, active, userFrozen, feeArrears, overdueLoan, version };
}

export function parseAllocation(csv, month, now = new Date()) {
  if (!validCoverageMonth(month, now)) reject('changed');
  const local = new Set(), native = new Set();
  const rows = csv.trim().split(/\r?\n/);
  if (!csv.trim()) return [];
  if (rows.shift() !== coverageHeader || rows.length > 10000) reject('header');
  return rows.map((row, i) => {
    const cells = row.split(',').map(value => value.trim());
    const [nativeCardId, id, amount, issued, absorbed] = cells;
    if (cells.length !== 5 || !cardPattern.test(nativeCardId) || id && !integer(id)
        || !integer(amount) || Number(amount) > 1000000000 || !['true', 'false'].includes(absorbed)) reject('row', i + 2);
    if (native.has(nativeCardId) || id && local.has(id)) reject('duplicate', i + 2);
    native.add(nativeCardId);
    if (id) local.add(id);
    if (issued && (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(issued)
        || !Number.isFinite(Date.parse(issued)) || new Date(issued).toISOString().slice(0, 19) !== issued.slice(0, 19)
        || Date.parse(issued) < 0 || Date.parse(issued) > now.getTime() || issued.slice(0, 7) > month)) reject('issued', i + 2);
    return { nativeCardId, cardId: id ? Number(id) : null, costMinor: Number(amount), originalIssueAt: issued || null, absorbed: absorbed === 'true' };
  });
}
export function prepareStatement({ reference, total, billingType, csv, previous }, month, report) {
  if (typeof reference !== 'string' || !referencePattern.test(reference) || !integer(total) || Number(total) > 1000000000
      || !['ITEMIZED', 'CONSOLIDATED'].includes(billingType)) reject('statement');
  if (previous && (previous.locked || !count(previous.version) || previous.reference !== reference || previous.totalMinor !== Number(total))) reject('changed');
  if (report) {
    const saved = report.statements.find(s => s.reference === reference);
    if (report.month !== month || saved?.locked || saved?.version !== previous?.version) reject('changed');
  }
  const lines = parseAllocation(csv, month);
  if (report && lines.length) {
    const other = report.lines.filter(line => line.statement !== reference);
    const native = new Set(other.map(line => line.nativeCardId)), local = new Set(other.map(line => line.cardId));
    lines.forEach((line, i) => {
      if (native.has(line.nativeCardId) || line.cardId && local.has(line.cardId)) reject('duplicate', i + 2);
    });
  }
  if (lines.length || billingType === 'ITEMIZED') {
    if (lines.reduce((sum, line) => sum + line.costMinor, 0) !== Number(total)) reject('balance');
  }
  return { reference, totalMinor: Number(total), billingType, version: previous?.version ?? 0, lines };
}
export function statementBody(form, month, report) {
  if (form.confirmed !== true) reject('confirm');
  return { ...prepareStatement(form, month, report), confirmedOrganizationDebit: true };
}
export function allocationCsv(report, reference) {
  const rows = report.lines.filter(line => line.statement === reference);
  if (!rows.length) return '';
  return [coverageHeader, ...rows.map(line =>
    [line.nativeCardId, line.cardId, line.costMinor, line.originalIssueAt, line.absorbed].join(',')
  )].join('\n');
}

export function validateCoverage(report, month) {
  if (report?.month !== month || !report.totals || !['lines','statements','products','inventory'].every(k => Array.isArray(report[k]))) reject('changed');
  for (const product of report.products) {
    if (!count(product.id) || !product.id || ![product.costMinor, product.feeMinor].every(n => n == null || count(n))) reject('changed');
    coveragePolicy(product.policy);
  }
  for (const row of report.inventory) {
    if (![row.cards, row.withEvidence, row.unverifiedIssueDate].every(count)
        || row.withEvidence > row.cards || row.unverifiedIssueDate > row.cards) reject('changed');
  }
  const allocations = new Map();
  for (const s of report.statements) {
    if (typeof s.reference !== 'string' || !referencePattern.test(s.reference) || allocations.has(s.reference) || !count(s.version)
        || !count(s.totalMinor) || !s.totalMinor || !count(s.lines) || !['ITEMIZED','CONSOLIDATED'].includes(s.billingType)
        || typeof s.locked !== 'boolean') reject('changed');
    allocations.set(s.reference, { total: 0, rows: 0 });
  }
  let allocated = 0, absorbed = 0, review = 0, assessed = 0, collected = 0, revenue = 0;
  for (const row of report.lines) {
    const allocation = allocations.get(row.statement);
    if (!allocation || typeof row.nativeCardId !== 'string' || !cardPattern.test(row.nativeCardId)
        || typeof row.absorbed !== 'boolean' || row.cardId != null && (!count(row.cardId) || !row.cardId)
        || ![row.costMinor, row.assessedMinor, row.collectedMinor, row.revenueMinor].every(count)
        || !row.costMinor || row.collectedMinor > row.assessedMinor || row.revenueMinor > row.collectedMinor) reject('changed');
    allocation.total += row.costMinor;
    allocation.rows++;
    allocated += row.costMinor;
    if (row.absorbed) absorbed += row.costMinor;
    else if (!row.assessedMinor) review += row.costMinor;
    assessed += row.assessedMinor;
    collected += row.collectedMinor;
    revenue += row.revenueMinor;
  }
  for (const s of report.statements) {
    const allocation = allocations.get(s.reference);
    if (s.lines !== allocation.rows || (s.lines || s.billingType === 'ITEMIZED') && s.totalMinor !== allocation.total) reject('changed');
  }
  const { confirmedCostMinor, unallocatedMinor, absorbedMinor, reviewMinor, assessedMinor, collectedMinor, outstandingMinor, realizedRevenueMinor, recoveredCostMinor } = report.totals;
  if (![confirmedCostMinor, unallocatedMinor, absorbedMinor, reviewMinor, assessedMinor, collectedMinor, outstandingMinor,
    realizedRevenueMinor, recoveredCostMinor].every(n => Number.isSafeInteger(n) && n >= 0)
    || collectedMinor + outstandingMinor !== assessedMinor || recoveredCostMinor + realizedRevenueMinor !== collectedMinor
    || absorbed !== absorbedMinor || review !== reviewMinor || assessed !== assessedMinor
    || collected !== collectedMinor || revenue !== realizedRevenueMinor || allocated + unallocatedMinor !== confirmedCostMinor
    || report.statements.reduce((sum, row) => sum + row.totalMinor, 0) !== confirmedCostMinor) reject('changed');
  return report;
}
