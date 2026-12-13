<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import api from '@/api/axios';
import AppModal from '@/shared/components/AppModal.vue';
import { normalizeError } from '@/utils/api';

const props = defineProps({ row: { type: Object, required: true }, canUpdate: Boolean });
const emit = defineEmits(['close', 'changed']);

const targets = [
  { key: 'credit', label: 'Plafon Kredit' },
  { key: 'schedule', label: 'Jadwal Kunjungan' }
];
const actionLabels = { unlock: 'Unlock', lock: 'Lock manual', auto_lock: 'Auto-lock' };
const formatter = new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Jakarta' });
const endpoint = computed(() => `/api/extra/plafon/${props.row.id}/unlock`);
const state = ref(null);
const target = ref('credit');
const minutes = ref(30);
const note = ref('');
const pending = ref(false);
const error = ref('');
const now = ref(Date.now());
let timer;
let clockOffset = 0;

function accept(data) {
  state.value = data;
  clockOffset = Date.parse(data.server_now) - Date.now();
  now.value = Date.now() + clockOffset;
}

const secondsLeft = key => Math.max(0, Math.ceil((Date.parse(state.value?.[`${key}_unlock_until`]) - now.value) / 1000)) || 0;
function statusText(key) {
  const seconds = secondsLeft(key);
  return seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : 'Terkunci';
}

async function update(action, selected = target.value) {
  pending.value = true;
  error.value = '';
  try {
    const { data } = await api.post(endpoint.value, { action, target: selected, minutes: minutes.value, note: note.value });
    accept(data);
    emit('changed', data);
    note.value = '';
  } catch (problem) {
    error.value = normalizeError(problem, 'Status unlock gagal disimpan.');
  } finally {
    pending.value = false;
  }
}

async function load() {
  try {
    accept((await api.get(endpoint.value)).data);
  } catch (problem) {
    error.value = normalizeError(problem, 'Status unlock gagal dimuat.');
  }
}

onMounted(() => {
  load();
  timer = window.setInterval(() => {
    const previous = now.value;
    now.value = Date.now() + clockOffset;
    if (!pending.value && targets.some(item => {
      const expires = Date.parse(state.value?.[`${item.key}_unlock_until`]);
      return previous < expires && expires <= now.value;
    })) load();
  }, 1000);
});
onUnmounted(() => window.clearInterval(timer));
</script>

<template>
  <AppModal :open="true" title="Unlock Sementara" size="3xl" @close="emit('close')">
    <div class="space-y-4">
      <p v-if="error" role="alert" class="text-red-600">{{ error }}</p>
      <p v-if="!state && !error" role="status">Memuat status unlock…</p>
      <template v-if="state">
        <p>{{ [state.customer, state.principal, state.sales].filter(Boolean).join(' · ') }}</p>
        <div class="grid gap-3 sm:grid-cols-2">
          <div v-for="item in targets" :key="item.key" class="rounded-xl border p-3">
            <strong>{{ item.label }}</strong>
            <p class="tabular-nums">{{ statusText(item.key) }}</p>
            <button v-if="canUpdate && secondsLeft(item.key)" type="button" class="btn-secondary mt-2"
              :disabled="pending" @click="update('lock', item.key)">Lock sekarang</button>
          </div>
        </div>

        <form v-if="canUpdate && state.is_active !== false" class="space-y-3" @submit.prevent="update('unlock')">
          <fieldset :disabled="pending" class="grid gap-3 sm:grid-cols-2">
            <label>Bagian
              <select v-model="target" class="field-control">
                <option v-for="item in targets" :key="item.key" :value="item.key">{{ item.label }}</option>
                <option value="both">Keduanya</option>
              </select>
            </label>
            <label>Durasi (menit)
              <input v-model.number="minutes" type="number" min="30" max="60" step="1" required class="field-control">
            </label>
            <label class="sm:col-span-2">Alasan (opsional)
              <input v-model="note" maxlength="500" class="field-control">
            </label>
          </fieldset>
          <button type="submit" class="btn-primary" :disabled="pending">Aktifkan unlock ({{ minutes }} menit)</button>
        </form>

        <div class="space-y-2">
          <h3 class="font-semibold">Riwayat unlock dan auto-lock</h3>
          <p v-if="!state.history.length">Belum ada aktivitas.</p>
          <div v-else class="max-h-64 overflow-auto">
            <table class="w-full text-left text-sm">
              <thead><tr><th>Waktu (WIB)</th><th>Bagian</th><th>Aksi</th><th>Durasi</th><th>Pelaksana dan alasan</th></tr></thead>
              <tbody>
                <tr v-for="(event, index) in state.history" :key="index" class="border-t">
                  <td class="py-2">{{ formatter.format(new Date(event.event_at)) }}</td>
                  <td>{{ targets.find(item => item.key === event.target)?.label }}</td>
                  <td>{{ actionLabels[event.action] }}</td>
                  <td>{{ event.duration_minutes ? `${event.duration_minutes} menit` : '—' }}</td>
                  <td>{{ [event.actor, event.note].filter(Boolean).join(' · ') }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
    </div>
  </AppModal>
</template>
