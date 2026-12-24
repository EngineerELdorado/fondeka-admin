import { openDB } from 'idb';
import { supportId } from './support.mjs';

let database;
function db() {
  database ??= openDB('fondeka-support', 1, {
    upgrade(store) { store.createObjectStore('push'); }
  });
  return database;
}

// A read/write transaction serializes registration changes and notification
// claims between foreground tabs and the background service worker.
async function update(change) {
  const tx = (await db()).transaction('push', 'readwrite');
  const current = await tx.store.get('current');
  const result = await change(current, tx.store);
  await tx.done;
  return result;
}

export async function currentBrowser() {
  return (await db()).get('push', 'current');
}

export function beginRegistration(owner, locale, explicit) {
  return update(async (current, store) => {
    if (current && current.owner !== owner) return null;
    if (!explicit && !await store.get('opt-in:' + owner)) return null;
    const binding = { ...(current || { owner, epoch: crypto.randomUUID() }), locale };
    await store.put(binding, 'current');
    return binding;
  });
}

export function confirmRegistration(epoch, subscription) {
  if (!supportId(subscription?.id) || !(Date.parse(subscription.expiresAt) > Date.now())) {
    throw new Error('Invalid support subscription');
  }
  return update(async (current, store) => {
    if (current?.epoch !== epoch) return null;
    const { id, expiresAt } = subscription;
    const seen = current.id === id ? current.seen : {};
    await store.put({ ...current, id, expiresAt, seen }, 'current');
    await store.put(true, 'opt-in:' + current.owner);
    return { previousId: current.id };
  });
}

export function clearRegistration(owner, forget) {
  return update(async (current, store) => {
    if (forget) await store.delete('opt-in:' + owner);
    if (!current || (owner != null && current.owner !== owner)) return null;
    await store.delete('current');
    return current;
  });
}

export function matchesPush(binding, data) {
  return Boolean(binding && Date.parse(binding.expiresAt) > Date.now() &&
    data?.event === 'SUPPORT_CUSTOMER_MESSAGE' && supportId(data.conversationId) &&
    supportId(data.subscriptionId) && data.subscriptionId === binding.id &&
    typeof data.messageId === 'string' && /^[1-9]\d{0,18}$/.test(data.messageId));
}

export async function displaySupportPush(registration, data) {
  const binding = await update(async (current, store) => {
    if (!matchesPush(current, data) || current.seen?.[data.messageId]) return null;
    // The FCM lifetime is five minutes. Keep a longer window for delayed retries.
    const seen = Object.fromEntries(Object.entries(current.seen || {}).filter(([, time]) => time > Date.now() - 86400000));
    seen[data.messageId] = Date.now();
    await store.put({ ...current, seen }, 'current');
    return current;
  });
  if (!binding) return;
  const { event, subscriptionId, conversationId, messageId } = data;
  const tag = 'support-' + subscriptionId + '-' + messageId;
  await registration.showNotification('Fondeka Support', {
    body: binding.locale?.startsWith('fr') ? 'Nouveau message d’assistance' : 'New support message',
    tag, data: { event, subscriptionId, conversationId, messageId }
  });
  if (!matchesPush(await currentBrowser(), data)) {
    for (const notification of await registration.getNotifications({ tag })) notification.close();
  }
}

export function reconcileNotifications(notifications, feed) {
  const unread = new Set(feed?.content.map(row => String(row.messageId)));
  for (const item of notifications) {
    if (item.data?.event !== 'SUPPORT_CUSTOMER_MESSAGE') continue;
    const id = item.data.messageId;
    // A paginated result cannot tell us whether older messages have been read.
    if (feed?.hasMore && Number(id) < feed.nextBefore) continue;
    if (!unread.has(id)) item.close();
  }
}
