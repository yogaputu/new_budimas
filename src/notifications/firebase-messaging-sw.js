import { initializeApp } from 'firebase/app';
import { getMessaging } from 'firebase/messaging/sw';

// Register before Firebase's click handler. Open the authenticated inbox only.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.stopImmediatePropagation();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const current = windows.find(w => new URL(w.url).origin === self.location.origin);
    if (current) { await current.focus(); current.postMessage({ type: 'budimas-open-notifications' }); }
    else await self.clients.openWindow('/?notifications=1');
  })());
});
// Firebase presents background notifications; push.js presents foreground pushes.
getMessaging(initializeApp(__BUDIMAS_FIREBASE_PUBLIC__));
