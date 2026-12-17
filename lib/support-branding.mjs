const fields = ['messengerTitle', 'teamName'];
const object = value => value && typeof value === 'object' && !Array.isArray(value);
export function supportLabel(value) {
  if (typeof value !== 'string') throw new Error('invalidLabel');
  const text = value.trim();
  if (!text || text.length > 160 || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(text)) throw new Error('invalidLabel');
  return text;
}
export function supportTranslation(value) {
  if (!object(value) || !Number.isSafeInteger(value.version) || value.version < 0 || !object(value.content)
      || typeof value.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt)) || typeof value.updatedBy !== 'string' || !value.updatedBy.trim()) throw new Error('invalidResponse');
  for (const field of fields) if (supportLabel(value.content[field]) !== value.content[field]) throw new Error('invalidResponse');
  return { ...value, content: Object.fromEntries(fields.map(field => [field, value.content[field]])) };
}
export function supportBranding(value) {
  if (!object(value)) throw new Error('invalidResponse');
  return { en: supportTranslation(value.en), fr: supportTranslation(value.fr) };
}
export function supportBrandingPatch(saved, draft) {
  const content = {};
  for (const field of fields) {
    const text = supportLabel(draft[field]);
    if (text !== saved.content[field]) content[field] = text;
  }
  return Object.keys(content).length ? { version: saved.version, content } : null;
}
export function confirmedSupportBranding(before, saved, payload) {
  return saved.version === before.version + 1 && fields.every(field => saved.content[field] === (payload.content[field] ?? before.content[field]));
}
