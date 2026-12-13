import api from '@/api/axios';
import { createDesktopPresenter, showTestBanner } from './desktopBanner';

const ID_KEY = 'budimas.push.installation';
const OWNER_KEY = 'budimas.push.owner';
let messaging;
let sw;
let stopMessages;
const STATUS_KEY = 'budimas.push.last-received';
const statusListeners = new Set();

function receiveStatus(userId, status) {
  if (!optedIn(userId)) return;
  const value = { userId: String(userId), at: Date.now(), status };
  localStorage.setItem(STATUS_KEY, JSON.stringify(value));
  statusListeners.forEach(listener => listener(value));
}

export function watchPushStatus(userId, listener) {
  const notify = value => { if (value?.userId === String(userId) && optedIn(userId)) listener(value); };
  try { notify(JSON.parse(localStorage.getItem(STATUS_KEY))); } catch {}
  statusListeners.add(notify);
  return () => statusListeners.delete(notify);
}

export function installationId() {
  let id = localStorage.getItem(ID_KEY);
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(ID_KEY, id); }
  return id;
}

export async function pushAvailability() {
  if (!window.isSecureContext || !('Notification' in window) || !('serviceWorker' in navigator)) return { enabled: false };
  const { data } = await api.get('/api/push-notifications/config');
  return data;
}

export async function enablePush(userId, { requestPermission = true } = {}) {
  // Permission is requested only from an explicit user click.
  const permission = requestPermission ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') throw new Error('Izinkan notifikasi melalui pengaturan browser untuk melanjutkan.');
  const config = await pushAvailability();
  if (!config.enabled) throw new Error('Notifikasi perangkat belum tersedia.');
  const [{ initializeApp, getApps }, sdk] = await Promise.all([import('firebase/app'), import('firebase/messaging')]);
  if (!(await sdk.isSupported())) throw new Error('Browser ini belum mendukung notifikasi perangkat.');
  const { vapidPublicKey, ...firebase } = config.firebase;
  const app = getApps().find(a => a.name === 'budimas-push') || initializeApp(firebase, 'budimas-push');
  messaging = sdk.getMessaging(app);
  sw = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  // Registration tokens remain supported by the pinned SDK and HTTP v1 sender.
  const token = await sdk.getToken(messaging, { vapidKey: vapidPublicKey, serviceWorkerRegistration: sw });
  if (!token) throw new Error('Pendaftaran notifikasi belum berhasil. Coba kembali.');
  await api.post('/api/push-notifications/devices', { app: 'web', installation_id: installationId(), token });
  localStorage.setItem(OWNER_KEY, String(userId));
  stopMessages?.();
  const present = createDesktopPresenter({
    userId, isOwner: optedIn, registration: sw, storage: localStorage,
    locks: navigator.locks, permission: () => Notification.permission,
  });
  // Firebase automatically displays background pushes. A focused ERP tab needs
  // an explicit native notification in addition to its existing inbox/toast.
  stopMessages = sdk.onMessage(messaging, payload => {
    receiveStatus(userId, 'received');
    present(payload).then(displayed => receiveStatus(userId, displayed ? 'requested' : 'duplicate'))
      .catch(() => receiveStatus(userId, 'failed'));
  });
  return true;
}

export async function testDesktopBanner(userId) {
  const registration = sw || await navigator.serviceWorker?.getRegistration('/firebase-messaging-sw.js');
  return showTestBanner({ userId, isOwner: optedIn, registration, permission: () => Notification.permission });
}

export function optedIn(userId) {
  return String(userId) === localStorage.getItem(OWNER_KEY);
}

export async function resetPushForOtherAccount(userId) {
  const owner = localStorage.getItem(OWNER_KEY);
  if (owner && owner !== String(userId)) await disablePush();
}

export async function disablePush() {
  stopMessages?.(); stopMessages = undefined;
  localStorage.removeItem(STATUS_KEY);
  localStorage.removeItem(OWNER_KEY);
  const id = localStorage.getItem(ID_KEY);
  const registration = sw || await navigator.serviceWorker?.getRegistration('/firebase-messaging-sw.js');
  if (registration) {
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) await subscription.unsubscribe();
    const notices = await registration.getNotifications();
    notices.forEach(n => n.close());
  }
  if (messaging) { const { deleteToken } = await import('firebase/messaging'); await deleteToken(messaging).catch(() => {}); }
  if (id) await api.delete(`/api/push-notifications/devices/web/${id}`, { timeout: 5000 });
}
