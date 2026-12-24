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

const managers = ['ADMIN', 'SUPER_ADMIN'];
const responders = [...managers, 'ASSISTANT', 'STAFF'];

export function supportPermissions(session, profile) {
  const claims = session?.tokens?.accessToken?.payload;
  const raw = claims?.['cognito:groups'] ?? claims?.groups;
  const roles = (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [])
    .map(role => String(role).trim().toUpperCase());
  const permits = allowed => allowed.includes(profile?.role) && roles.some(role => allowed.includes(role));
  const canRead = Number.isSafeInteger(profile?.id) && profile.id > 0 &&
    profile.reportAccess?.restricted === false && permits(responders);
  const staff = profile?.role === 'STAFF' || (roles.includes('STAFF') && !roles.some(role => managers.includes(role) || role === 'ASSISTANT'));
  return { canRead, canReply: canRead, canManage: canRead && permits(managers), staff };
}

export function supportId(id) {
  return typeof id === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id) ? id : null;
}

export function supportPath(id) {
  return '/dashboard/support' + (supportId(id) ? '?conversationId=' + id : '');
}

// A summary can be newer than the history request. An outgoing message (especially
// an optimistic private note) is not evidence that we rendered a customer message.
export function displayedCustomerId(messages, pane, doc) {
  if (!pane || doc.hidden || !doc.hasFocus() || !pane.clientHeight ||
      pane.scrollHeight - pane.scrollTop - pane.clientHeight > 2) return null;
  return messages.findLast(message => message.authorType === 'CUSTOMER')?.id ?? null;
}
