export function holdingsPage(value) {
  const page = value?.page || value;
  if (!Array.isArray(value?.content) || !['number', 'size', 'totalElements', 'totalPages'].every(key => Number.isSafeInteger(page?.[key]) && page[key] >= 0) || page.size < 1) throw new Error('The customer holdings page could not be confirmed. Refresh to retry.');
  return { content: value.content, page };
}
export const positiveAmount = value => typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value) && BigInt(value.replace('.', '')) > 0n;
export function holdingAmount(value, currency = '') {
  if (value == null || value === '') return '—';
  const amount = String(value);
  const display = /^-?\d+(?:\.\d+)?$/.test(amount) && amount.includes('.') ? amount.replace(/0+$/, '').replace(/\.$/, '') : amount;
  return `${display} ${currency || ''}`.trim();
}
export const holdingKinds = ['ALL', 'SAVINGS', 'PERSONAL_SAVINGS', 'GROUP_SAVINGS', 'CRYPTO'];
