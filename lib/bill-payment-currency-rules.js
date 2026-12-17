export const currencyRuleAudiences = { RESELLERS: 'Resellers', NON_RESELLERS: 'Normal customers (not resellers)', EVERYONE: 'Everyone' };
const invalid = () => { throw new Error('The saved payment currency rules are unsupported. Reload before editing.'); };
export const paymentCurrency = value => String(value || '').trim().toUpperCase() === 'FRW' ? 'RWF' : String(value || '').trim().toUpperCase();
export function currencyRule(row, id) {
  if (!row || !Number.isSafeInteger(row.id) || row.id <= 0 || (id != null && row.id !== id) || !Number.isSafeInteger(row.version) || row.version < 0
    || typeof row.billProductCode !== 'string' || !/^[A-Z0-9_]+$/.test(row.billProductCode) || typeof row.currency !== 'string' || !/^[A-Z0-9]{2,12}$/.test(row.currency)
    || row.currency === 'FRW' || !Object.hasOwn(currencyRuleAudiences,row.audience) || typeof row.enabled !== 'boolean' || typeof row.notes !== 'string' || row.notes.length > 1000) return invalid();
  return { ...row };
}
export function currencyRulePage(data) {
  if (!data || !Array.isArray(data.content) || !Number.isSafeInteger(data.totalElements) || data.totalElements < data.content.length || !Number.isSafeInteger(data.totalPages) || data.totalPages < 0) return invalid();
  const content = data.content.map(row => currencyRule(row));
  if (new Set(content.map(row => row.id)).size !== content.length) return invalid();
  return { ...data,content };
}
export function currencyRuleOptions(data) {
  if (!data || !Array.isArray(data.products) || !Array.isArray(data.currencies)) return invalid();
  for (const list of [data.products,data.currencies]) {
    if (list.some(row => !row || typeof row.value !== 'string' || !row.value.trim() || typeof row.label !== 'string') || new Set(list.map(row => row.value)).size !== list.length) return invalid();
  }
  return data;
}
export const currencyRuleDraft = row => ({ billProductCode:row?.billProductCode || '', currency:row?.currency || 'RWF', audience:row?.audience || 'RESELLERS', enabled:row?.enabled ?? true, notes:row?.notes || '' });
export function currencyRulePayload(saved,draft) {
  const payload = { billProductCode:draft.billProductCode,currency:paymentCurrency(draft.currency),audience:draft.audience,enabled:draft.enabled,notes:String(draft.notes || '').trim() };
  if (saved?.id != null) payload.version = saved.version;
  currencyRule({ ...payload,id:saved?.id || 1,version:saved?.version ?? 0 });
  if (saved?.id != null && ['billProductCode','currency','audience'].some(key => saved[key] !== payload[key])) throw new Error('Create another rule and disable this one to change its scope.');
  return payload;
}
export const currencyRuleConfirmed = (saved,response,payload) => (saved?.id == null || response.id === saved.id)
  && response.version === (saved?.id == null ? 0 : saved.version+1)
  && ['billProductCode','currency','audience','enabled','notes'].every(key => response[key] === payload[key]);
