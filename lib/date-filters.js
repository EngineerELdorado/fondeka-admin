const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?))?$/;
export const dateBoundaryTime = (boundary = 'start') => boundary === 'end' ? '23:59:59' : '00:00:00';

export function dateFilterParts(value, boundary = 'start') {
  const match = DATE_TIME.exec(String(value || ''));
  return { date: match?.[1] || '', time: match?.[2] ? match[2].length === 5 ? `${match[2]}:00` : match[2] : dateBoundaryTime(boundary) };
}
export function changeFilterDate(value, date, boundary = 'start') {
  if (!date) return '';
  return `${date}T${dateFilterParts(value, boundary).time}`;
}
export function changeFilterTime(value, time, boundary = 'start') {
  const { date } = dateFilterParts(value, boundary);
  return date ? `${date}T${time ? time.length === 5 ? `${time}:00` : time : dateBoundaryTime(boundary)}` : '';
}

// Inclusive end filters include the selected second. Explicit millisecond values
// remain exact, which preserves deep links and tools that expose finer precision.
export function dateFilterMillis(value, { boundary = 'start', timeZone = 'local', exclusive = false } = {}) {
  if (!value) return null;
  const text = String(value), match = DATE_TIME.exec(text);
  if (!match || !DAY.test(match[1])) throw new Error('Choose a valid date and time.');
  const { date: day, time } = dateFilterParts(text, boundary);
  const [year, month, date] = day.split('-').map(Number);
  const [hour, minute, seconds] = time.split(':').map(Number);
  if (year < 1 || month < 1 || month > 12 || date < 1 || hour > 23 || minute > 59 || seconds >= 60) throw new Error('Choose a valid date and time.');
  const parsed = new Date(`${day}T${time}${timeZone === 'UTC' ? 'Z' : ''}`);
  const part = (name) => parsed[`${timeZone === 'UTC' ? 'getUTC' : 'get'}${name}`]();
  if (!Number.isFinite(parsed.getTime()) || part('FullYear') !== year || part('Month') + 1 !== month || part('Date') !== date || part('Hours') !== hour || part('Minutes') !== minute || part('Seconds') !== Math.floor(seconds)) throw new Error('This date or time does not exist in the selected timezone.');
  const fraction = time.includes('.');
  const endAdjustment = boundary === 'end' ? fraction ? exclusive ? 1 : 0 : exclusive ? 1000 : 999 : 0;
  return parsed.getTime() + endAdjustment;
}
export function dateFilterIso(value, options) {
  const millis = dateFilterMillis(value, options);
  return millis == null ? null : new Date(millis).toISOString();
}
export function assertDateFilterRange(from, to, options = {}) {
  const start = dateFilterMillis(from, { ...options, boundary: 'start' });
  const end = dateFilterMillis(to, { ...options, boundary: 'end' });
  if (start != null && end != null && start > end) throw new Error('The start date and time must be on or before the end date and time.');
}
