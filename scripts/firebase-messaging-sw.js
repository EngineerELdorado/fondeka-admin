import { currentBrowser, displaySupportPush, matchesPush } from '../lib/support-push-store.mjs';
import { supportPath } from '../lib/support.mjs';
import { configured, firebaseConfig } from '../lib/support-firebase.mjs';

async function openThread(data) {
  if (!matchesPush(await currentBrowser(), data)) return;
  const destination = new URL(supportPath(data.conversationId), self.location.origin);
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const existing = windows.find(client => client.url === destination.href);
  if (existing) return existing.focus();
  // Leave any in-progress drafts in other dashboard windows intact.
  return self.clients.openWindow(destination.href);
}

self.addEventListener('notificationclick', event => {
  const { notification } = event;
  if (notification.data?.event !== 'SUPPORT_CUSTOMER_MESSAGE') return;
  event.stopImmediatePropagation();
  notification.close();
  event.waitUntil(openThread(notification.data));
});

// Synchronous requires keep our click listener ahead of Firebase's listener.
if (configured) {
  const { initializeApp } = require('@firebase/app');
  const { getMessaging, onBackgroundMessage } = require('@firebase/messaging/sw');
  const messaging = getMessaging(initializeApp(firebaseConfig));
  onBackgroundMessage(messaging, ({ data }) => displaySupportPush(self.registration, data));
}
