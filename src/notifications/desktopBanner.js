const SEEN_KEY = 'budimas.push.presented';
const ICON = '/assets/branding/20261031/logo-bmm-color-notext.png';
const EVENTS = new Set(['check_in', 'check_out', 'sales_order_created']);

const ACTIVITY_COPY = {
    check_in: ['Budimas · Sales mulai kunjungan', 'Sales telah check-in di toko. Buka ERP untuk melihat sales, toko, dan waktu kunjungannya.'],
    check_out: ['Budimas · Kunjungan sales selesai', 'Sales telah check-out dari toko. Buka ERP untuk melihat waktu dan hasil kunjungannya.'],
    sales_order_created: ['Budimas · Order sales baru', 'Order baru telah dikirim sales. Buka ERP untuk meninjau rincian dan tindak lanjut order.'],
};
export function desktopActivityCopy(event) {
  return ACTIVITY_COPY[event] || ['Budimas · Aktivitas sales', 'Ada pembaruan aktivitas sales. Buka ERP untuk melihat rincian.'];
}

// Only generic content reaches the lock screen. Source details stay in the ERP inbox.
export function createDesktopPresenter({ userId, isOwner, registration, storage, locks, permission }) {
  const allowed = () => isOwner(userId) && permission() === 'granted';
  return async payload => {
    const id = String(payload?.data?.notification_id || '');
    if (!/^\d+$/.test(id) || !EVENTS.has(payload?.data?.event_type) || !allowed()) return false;
    const present = async () => {
      if (!allowed()) return false;
      let seen;
      try { seen = JSON.parse(storage.getItem(SEEN_KEY) || '[]'); } catch { seen = []; }
      if (!Array.isArray(seen)) seen = [];
      const key = `${userId}:${id}`;
      if (seen.includes(key)) return false;
      const tag = `budimas-activity-${id}`;
      if (!(await registration.getNotifications({ tag })).length && allowed()) {
        await registration.showNotification(ACTIVITY_COPY[payload.data.event_type][0], {
          body: ACTIVITY_COPY[payload.data.event_type][1],
          icon: ICON, tag, renotify: false,
        });
      }
      if (!allowed()) return false;
      storage.setItem(SEEN_KEY, JSON.stringify([...seen.slice(-99), key]));
      return true;
    };
    // Multiple ERP tabs share the same installation. Present a delivery once.
    return locks?.request ? locks.request('budimas-push-banner', present) : present();
  };
}

export async function showTestBanner({ userId, isOwner, registration, permission }) {
  if (!isOwner(userId) || permission() !== 'granted' || !registration) {
    throw new Error('Aktifkan notifikasi perangkat terlebih dahulu.');
  }
  await registration.showNotification('Budimas · Tes banner perangkat', {
    body: 'Notifikasi perangkat ERP aktif. Ini hanya tes tampilan.',
    icon: ICON, tag: 'budimas-desktop-test', renotify: true,
  });
}
