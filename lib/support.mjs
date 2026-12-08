export const supportTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/x-m4v', 'audio/mpeg', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'application/pdf']);
export function mergeSupportMessages(previous, incoming) {
  return [...new Map([...previous, ...incoming].map((message) => [message.id, message])).values()].sort((a, b) => a.id - b.id);
}
export function validSupportFile(file, config) {
  return Boolean(config?.mediaEnabled && supportTypes.has(file.type) && file.size > 0 && file.size <= config.maxAttachmentBytes);
}
// Never use the authenticated API wrapper for presigned storage URLs.
export async function uploadSupportFile(ticket, file) {
  const url = new URL(ticket.uploadUrl);
  if (url.protocol !== 'https:' || ticket.method !== 'PUT') throw new Error('Invalid upload destination');
  const response = await fetch(url.href, { method: 'PUT', headers: ticket.headers, body: file, credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw new Error('Upload failed');
  return ticket.attachmentId;
}
