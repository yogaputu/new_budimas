<script setup>
import { onMounted, onUnmounted, ref } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { disablePush, enablePush, optedIn, pushAvailability, resetPushForOtherAccount, testDesktopBanner, watchPushStatus } from './push';
const auth = useAuthStore();
const available = ref(false);
const active = ref(false);
const busy = ref(false);
const message = ref('');
const lastPush = ref('');
let timer;
let stopStatus;
const userId = () => auth.user?.id || auth.user?.id_user;
async function refresh() {
  if (!auth.isAuthenticated || !optedIn(userId())) return;
  try { active.value = await enablePush(userId(), { requestPermission: false }); }
  catch { active.value = false; message.value = 'Notifikasi perangkat perlu diaktifkan kembali.'; }
}
onMounted(async () => {
  stopStatus = watchPushStatus(userId(), value => {
    const at = new Date(value.at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const status = { received: 'sedang meminta banner', requested: 'banner diminta ke sistem', duplicate: 'pengiriman berulang ditahan', failed: 'banner gagal diminta; periksa izin perangkat' }[value.status];
    lastPush.value = `Push server diterima ${at}: ${status || 'diterima'}.`;
  });
  try { await resetPushForOtherAccount(userId()); available.value = Boolean((await pushAvailability()).enabled); if (available.value) await refresh(); } catch {}
  timer = window.setInterval(refresh, 15 * 60 * 1000);
});
onUnmounted(() => { clearInterval(timer); stopStatus?.(); });
async function toggle() {
  busy.value = true; message.value = '';
  try {
    if (active.value) { await disablePush(); active.value = false; lastPush.value = ''; }
    else { active.value = await enablePush(userId()); }
  } catch (error) { if (!optedIn(userId())) active.value = false; message.value = error instanceof Error && !error.code ? error.message : 'Pendaftaran notifikasi belum berhasil. Coba kembali.'; }
  finally { busy.value = false; }
}
async function testBanner() {
  busy.value = true; message.value = '';
  try {
    await testDesktopBanner(userId());
    message.value = 'Tes dikirim ke sistem perangkat. Jika banner belum muncul, periksa izin notifikasi Chrome dan mode Fokus pada perangkat.';
  } catch {
    message.value = 'Tes banner belum berhasil. Periksa izin notifikasi perangkat, lalu coba kembali.';
  } finally { busy.value = false; }
}
</script>
<template>
  <div v-if="available" class="border-b border-slate-500/20 px-4 py-3">
    <p class="text-xs opacity-70">Notifikasi aktivitas sales pada perangkat ini</p>
    <button type="button" class="mt-2 rounded-lg border border-slate-500/30 px-3 py-2 text-xs font-semibold disabled:opacity-50" :disabled="busy" @click="toggle">
      {{ busy ? 'Memproses…' : active ? 'Nonaktifkan notifikasi perangkat' : 'Aktifkan notifikasi perangkat' }}
    </button>
    <button v-if="active" type="button" class="mt-2 rounded-lg border border-slate-500/30 px-3 py-2 text-xs font-semibold disabled:opacity-50" :disabled="busy" @click="testBanner">Tes banner perangkat</button>
    <p v-if="message" role="status" class="mt-2 text-xs">{{ message }}</p>
    <p v-if="active" class="mt-2 text-xs opacity-70">{{ lastPush || 'Belum ada push server yang diterima pada halaman ini.' }}</p>
  </div>
</template>
