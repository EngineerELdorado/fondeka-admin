import { configured, firebaseConfig, vapidKey } from './support-firebase.mjs';
import {
  beginRegistration, clearRegistration, confirmRegistration, currentBrowser,
  displaySupportPush, matchesPush, reconcileNotifications
} from './support-push-store.mjs';

let sdkPromise, active;
async function loadSDK() {
  const [app, sdk] = await Promise.all([import('@firebase/app'), import('@firebase/messaging')]);
  if (!await sdk.isSupported()) return null;
  return { ...sdk, messaging: sdk.getMessaging(app.initializeApp(firebaseConfig)) };
}

function supported() {
  return configured && window.isSecureContext && 'Notification' in window &&
    'serviceWorker' in navigator && 'PushManager' in window && 'indexedDB' in window;
}

async function closeCleared(feed) {
  const registration = await navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js');
  if (registration?.getNotifications) reconcileNotifications(await registration.getNotifications(), feed);
}

function broadcast(type, owner) {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel('support-push');
  channel.postMessage({ type, owner });
  channel.close();
}

async function retire(api, owner, forget) {
  const binding = await clearRegistration(owner, forget);
  if (!binding) return;
  broadcast('stop', binding.owner);
  const close = closeCleared().catch(() => {});
  if (binding.id) await api.unregisterBrowser(binding.id).catch(() => {});
  await close;
  if (!supported() || await currentBrowser()) return;
  const sdk = await (sdkPromise ??= loadSDK());
  if (sdk && !await currentBrowser()) await sdk.unregister(sdk.messaging);
}

// Bound cleanup so an offline browser never prevents sign-out. No credentials
// are written to the worker or browser storage.
export async function stopSupportPush(api, owner = null, forget = false) {
  if (owner == null || active?.owner === owner) active?.stop();
  if (typeof indexedDB === 'undefined') return;
  let timer;
  try {
    await Promise.race([
      retire(api, owner, forget),
      new Promise(resolve => { timer = setTimeout(resolve, 1800); })
    ]);
  } catch {
    // The local binding is invalidated before either network call.
  } finally { clearTimeout(timer); }
}

export function startSupportPush({ api, owner, locale, refresh, setStatus, deny }) {
  let disposed = false, generation = 0, release, renewal, worker, sdk;
  let queue = Promise.resolve();
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('support-push') : null;
  const status = value => { if (!disposed) setStatus(value); };

  function stop() {
    generation++;
    clearTimeout(renewal);
    release?.();
    release = null;
    status('off');
  }

  function failure(error) {
    if (error?.status === 403) { deny(); return; }
    status(({ 400: 'invalid', 429: 'limit', 503: 'disabled' })[error?.status] || 'failed');
  }

  async function connect(explicit) {
    stop();
    const version = generation;
    const valid = () => !disposed && generation === version;
    try {
      if (!supported()) { status(configured ? 'unsupported' : 'disabled'); return; }
      if (Notification.permission !== 'granted') { status('denied'); return; }
      const binding = await beginRegistration(owner, locale, explicit);
      if (!valid()) return;
      if (!binding) { status(explicit ? 'failed' : 'off'); return; }
      status('pending');
      worker = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
      await navigator.serviceWorker.ready;
      if (!valid()) return;

      async function save(fid) {
        const current = await currentBrowser();
        if (!valid() || current?.epoch !== binding.epoch) return;
        const subscription = await api.registerBrowser(fid);
        const saved = await confirmRegistration(binding.epoch, subscription);
        if (!saved) {
          // A sign-out or opt-out overtook this request.
          if ((await currentBrowser())?.id !== subscription.id) await api.unregisterBrowser(subscription.id).catch(() => {});
          return;
        }
        if (saved.previousId && saved.previousId !== subscription.id) {
          void api.unregisterBrowser(saved.previousId).catch(() => {});
        }
        if (!valid()) return;
        status('enabled');
        clearTimeout(renewal);
        const untilRenewal = Date.parse(subscription.expiresAt) - Date.now() - 86400000;
        renewal = setTimeout(() => connect(false), Math.max(60000, Math.min(7 * 86400000, untilRenewal)));
        if (explicit) broadcast('enabled', owner);
      }

      const offRegistered = sdk.onRegistered(sdk.messaging, fid => {
        if (valid()) queue = queue.then(() => save(fid)).catch(error => { if (valid()) failure(error); });
      });
      const offMessage = sdk.onMessage(sdk.messaging, async ({ data }) => {
        try {
          const current = await currentBrowser();
          if (!valid() || current?.epoch !== binding.epoch || !matchesPush(current, data)) return;
          refresh();
          await displaySupportPush(worker, data);
        } catch { /* The shared inbox remains available without system alerts. */ }
      });
      release = () => { offMessage(); offRegistered(); };
      await sdk.register(sdk.messaging, { vapidKey, serviceWorkerRegistration: worker });
    } catch (error) {
      if (valid()) failure(error);
    }
  }

  async function initialize() {
    if (typeof indexedDB !== 'undefined') {
      const current = await currentBrowser();
      if (disposed) return;
      if (current && current.owner !== owner) await stopSupportPush(api, current.owner);
    }
    if (!supported()) { status(configured ? 'unsupported' : 'disabled'); return; }
    sdk = await (sdkPromise ??= loadSDK());
    if (disposed) return;
    if (!sdk) { status('unsupported'); return; }
    if (Notification.permission === 'granted') await connect(false);
    else {
      await stopSupportPush(api, owner);
      status(Notification.permission === 'denied' ? 'denied' : 'off');
    }
  }

  const controller = {
    owner, stop,
    async enable() {
      if (disposed || !sdk) return;
      status('pending');
      const version = generation;
      try {
        const permission = await Notification.requestPermission();
        if (disposed || generation !== version) return;
        if (permission === 'granted') await connect(true);
        else status(permission === 'denied' ? 'denied' : 'off');
      } catch { status('failed'); }
    },
    async disable() {
      const cleanup = stopSupportPush(api, owner, true);
      status('pending');
      await cleanup;
      status('off');
    },
    reconcile(feed) {
      if (worker) void closeCleared(feed).catch(() => {});
    },
    dispose() {
      disposed = true;
      stop();
      channel?.close();
      if (active === controller) active = null;
    }
  };
  if (channel) channel.onmessage = ({ data }) => {
    if (data.owner !== owner) return;
    if (data.type === 'stop') stop();
    if (data.type === 'enabled' && sdk && !release) void connect(false);
  };
  active = controller;
  void initialize().catch(() => status('unsupported'));
  return controller;
}
