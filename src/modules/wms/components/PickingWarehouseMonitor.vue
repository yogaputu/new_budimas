<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import api from '@/api/axios';
import { useActiveRefresh } from '@/shared/utils/useActiveRefresh';
import { normalizeError, unwrapResponse } from '@/utils/api';
import { shipmentQrSvg } from '@/utils/shipmentPicking';

defineProps({ standalone: Boolean });
const emit = defineEmits(['close']);
const board = ref(null);
const now = ref(new Date());
const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' });
const clock = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', timeStyle: 'medium' });
const number = new Intl.NumberFormat('id-ID');
const deliveryDate = ref(dateFormat.format(now.value));
const company = ref('');
const branch = ref('');
const filterOptions = ref(null);
const optionsError = ref('');
const rows = ref([]);
const loading = ref(false);
const updated = ref(null);
const error = ref('');
const fullscreenError = ref('');
let request;
let timer;
const optionsRequest = new AbortController();
let optionsLoading = false;
const monitorUrl = '/api/picking/picking/monitor';

const companies = computed(() => [...new Map((filterOptions.value || []).map(row => [String(row.company_id), row.company]))]);
const branches = computed(() => [...new Map((filterOptions.value || [])
  .filter(row => !company.value || String(row.company_id) === company.value)
  .map(row => [String(row.branch_id), row.branch]))]);
const visible = rows;
const pickers = computed(() => {
  const active = new Map();
  for (const row of visible.value.filter(row => row.state === 'PICKING' && row.picker)) {
    const refs = active.get(row.picker) || [];
    refs.push(row.reference);
    active.set(row.picker, refs);
  }
  return active;
});
const ready = row => ['READY', 'LOADING'].includes(row.state);
const lanes = computed(() => [
  { label: 'Food', theme: 'food', rows: visible.value.filter(row => !ready(row) && row.zone === 'FOOD') },
  { label: 'Non Food', theme: 'nonfood', rows: visible.value.filter(row => !ready(row) && row.zone === 'NON_FOOD') },
  { label: 'Siap Muat', theme: 'ready', rows: visible.value.filter(ready) },
  { label: 'Campuran / Kategori Lain', theme: 'other', rows: visible.value.filter(row => !ready(row) && row.zone === 'OTHER') }
].filter(lane => lane.theme !== 'other' || lane.rows.length));
const labels = { DRAFT: 'Antre', PICKING: 'Picking', CHECKER: 'Checker', REVISION: 'Revisi', READY: 'Siap Muat', LOADING: 'Sedang Muat' };

function percentage(row) {
  return row.target > 0 ? Math.min(100, Math.round(100 * row.picked / row.target)) : 0;
}

function monitorError(cause, fallback) {
  return cause?.response ? normalizeError(cause, fallback) : fallback;
}

async function loadOptions() {
  if (filterOptions.value || optionsLoading) return;
  optionsLoading = true;
  try {
    filterOptions.value = unwrapResponse(await api.get(monitorUrl, {
      baseURL: '', params: { options: 1 }, signal: optionsRequest.signal
    }));
    optionsError.value = '';
  } catch (cause) {
    if (!optionsRequest.signal.aborted) optionsError.value = monitorError(cause, 'Pilihan perusahaan dan cabang belum bisa dimuat.');
  } finally {
    optionsLoading = false;
  }
}

async function refresh() {
  if (!deliveryDate.value || loading.value) return;
  const current = new AbortController();
  request = current;
  loading.value = true;
  try {
    const data = unwrapResponse(await api.get(monitorUrl, {
      baseURL: '',
      params: { delivery_date: deliveryDate.value, company_id: company.value || undefined, branch_id: branch.value || undefined },
      signal: current.signal
    }));
    if (request !== current) return;
    rows.value = data.map(row => ({
      ...row,
      qr: /^DRF-[1-9]\d*-[1-9]\d*$/.test(row.reference)
        ? `data:image/svg+xml,${encodeURIComponent(shipmentQrSvg(row.reference))}`
        : null
    }));
    updated.value = new Date();
    error.value = '';
  } catch (cause) {
    if (request === current) error.value = monitorError(cause, 'Koneksi ke server monitoring terputus. Sistem akan mencoba kembali.');
  } finally {
    if (request === current) loading.value = false;
  }
}
watch(company, () => {
  if (branch.value && !branches.value.some(([id]) => id === branch.value)) branch.value = '';
}, { flush: 'sync' });
watch([deliveryDate, company, branch], () => {
  request?.abort();
  request = null;
  rows.value = [];
  updated.value = null;
  loading.value = false;
  error.value = '';
  void refresh();
});
function reload() {
  return Promise.all([loadOptions(), refresh()]);
}
useActiveRefresh(reload, undefined, { interval: 15_000 });

async function toggleFullscreen() {
  fullscreenError.value = '';
  try {
    if (document.fullscreenElement === board.value) await document.exitFullscreen();
    else await board.value.requestFullscreen();
  } catch {
    fullscreenError.value = 'Layar penuh tidak tersedia di browser ini.';
  }
}

onMounted(() => {
  timer = window.setInterval(() => {
    const previousDay = dateFormat.format(now.value);
    now.value = new Date();
    if (deliveryDate.value === previousDay) deliveryDate.value = dateFormat.format(now.value);
  }, 1000);
});
onUnmounted(() => {
  request?.abort();
  optionsRequest.abort();
  request = null;
  window.clearInterval(timer);
});
</script>

<template>
  <Teleport to="body">
    <section ref="board" class="monitor" aria-label="Monitoring picking gudang">
      <header class="monitor-header">
        <div><h1>Monitoring Picking Gudang</h1><small>{{ updated ? `Diperbarui ${clock.format(updated)} WIB` : 'Pembaruan otomatis setiap 15 detik' }}</small></div>
        <div class="actions">
          <label>Tanggal kirim <input v-model="deliveryDate" type="date" /></label>
          <label>Perusahaan <select v-model="company" :disabled="!filterOptions"><option value="">Semua perusahaan</option><option v-for="[id, name] in companies" :key="id" :value="id">{{ name }}</option></select></label>
          <label>Cabang <select v-model="branch" :disabled="!filterOptions"><option value="">Semua cabang</option><option v-for="[id, name] in branches" :key="id" :value="id">{{ name }}</option></select></label>
          <time>{{ clock.format(now) }} WIB</time>
          <button @click="toggleFullscreen">Layar penuh</button>
          <button v-if="!standalone" @click="emit('close')">Tutup</button>
        </div>
      </header>
      <p v-if="error || optionsError || fullscreenError" class="warning" role="status">{{ error || optionsError || fullscreenError }} <span v-if="error && updated">Menampilkan data terakhir.</span> <button v-if="error || optionsError" @click="reload">Coba lagi</button></p>
      <p v-else-if="loading && !updated" role="status">Memuat daftar picking…</p>
      <div class="metrics">
        <div>Draf Jadwal <strong>{{ visible.length }}</strong></div>
        <div>Sedang Picking <strong>{{ visible.filter(row => row.state === 'PICKING').length }}</strong></div>
        <div>Siap Muat <strong>{{ visible.filter(row => row.state === 'READY').length }}</strong></div>
        <div>Armada Terjadwal <strong>{{ new Set(visible.map(row => row.id_armada)).size }}</strong></div>
      </div>
      <div class="lanes" :style="{ '--lane-count': lanes.length }">
        <section v-for="lane in lanes" :key="lane.theme" class="lane" :class="lane.theme">
          <h2>{{ lane.label }} <span>{{ lane.rows.length }}</span></h2>
          <div class="cards">
            <p v-if="!lane.rows.length && updated">Belum ada draf.</p>
            <article v-for="row in lane.rows" :key="row.reference" class="draft">
              <div class="draft-heading">
                <img v-if="row.qr" :src="row.qr" width="65" height="65" :alt="`QR ${row.reference}`" />
                <div><h3>{{ row.reference }}</h3><p>{{ row.branch }}<template v-if="row.route"> · {{ row.route }}</template></p><p>{{ row.driver }}<template v-if="row.vehicle"> · {{ row.vehicle }}</template></p></div>
                <b class="status">{{ labels[row.state] }}</b>
              </div>
              <p class="progress-text"><span>{{ number.format(row.picked) }} / {{ number.format(row.target) }} PCS</span><strong>{{ percentage(row) }}%</strong></p>
              <progress :value="percentage(row)" max="100" :aria-label="`Progres ${row.reference}`" />
              <p v-if="row.helpers" class="details">Helper terjadwal: {{ row.helpers }}</p>
              <p v-if="row.picker || row.updated_at" class="details"><span>{{ row.picker || 'Picker belum tercatat' }}</span><span v-if="row.updated_at">Update {{ clock.format(new Date(row.updated_at)) }}</span></p>
            </article>
          </div>
        </section>
      </div>
      <footer><strong>Picker tercatat sedang bertugas</strong><span v-if="!pickers.size">Belum ada penugasan tercatat.</span><span v-for="[name, refs] in pickers" :key="name">{{ name }} · {{ refs.join(', ') }}</span></footer>
    </section>
  </Teleport>
</template>

<style scoped>
.monitor { position: fixed; inset: 0; z-index: 10000; background: #101827; color: #f0f5fc; padding: 1.2rem; display: flex; flex-direction: column; gap: 1rem; overflow: auto; font: 500 1rem/1.4 system-ui, sans-serif; }
.monitor-header, .actions, .draft-heading, .progress-text, .details { display: flex; justify-content: space-between; gap: .65rem; }
.monitor-header, .actions { align-items: center; flex-wrap: wrap; }
.actions label { display: grid; gap: .15rem; font-size: .78rem; }
.actions input, .actions select, .actions button { border: 1px solid #52637a; border-radius: .45rem; padding: .4rem .65rem; background: #1d2b40; color: inherit; color-scheme: dark; }
h1 { font-size: clamp(1.45rem, 2.2vw, 2.6rem); font-weight: 800; }
small, .details, .draft-heading p { color: #b9c7da; }
time, .metrics, .progress-text { font-variant-numeric: tabular-nums; }
.metrics { display: grid; grid-template-columns: repeat(4, 1fr); gap: .7rem; }
.metrics div { background: #1b2940; border-radius: .55rem; padding: .55rem .85rem; color: #c7d7ef; }
.metrics strong { display: block; font-size: 1.8rem; color: #fff; }
.lanes { display: grid; grid-template-columns: repeat(var(--lane-count), minmax(0,1fr)); flex: 1; min-height: 16rem; gap: .75rem; }
.lane { display: flex; flex-direction: column; min-height: 0; background: #172237; border-radius: .6rem; --accent: #bfc6ff; }
.food { --accent: #7ee2a9; }
.nonfood { --accent: #f8c587; }
.ready { --accent: #81dfed; }
.lane h2 { display: flex; justify-content: space-between; align-items: center; padding: .6rem .8rem; font-size: 1.15rem; font-weight: 750; color: var(--accent); border-bottom: 1px solid #43516a; }
.cards { display: grid; align-content: start; gap: .55rem; padding: .65rem; overflow: auto; }
.draft { background: #24324a; border-radius: .45rem; padding: .6rem; overflow-wrap: anywhere; }
.draft-heading { justify-content: flex-start; align-items: flex-start; }
.draft-heading img { flex: none; border-radius: .2rem; }
.draft-heading h3 { font-weight: 800; }
.draft-heading p, .details, .status { font-size: .83rem; }
.status { margin-left: auto; color: var(--accent); text-align: right; }
.progress-text { margin-top: .45rem; }
progress { width: 100%; height: .65rem; accent-color: var(--accent); }
footer { display: flex; flex-wrap: wrap; gap: .45rem .9rem; max-height: 18vh; overflow: auto; }
footer span { background: #24324a; border-radius: .35rem; padding: .18rem .45rem; }
.warning { color: #ffc697; }
@media (max-width: 850px) { .lanes { grid-template-columns: repeat(2, minmax(0,1fr)); flex: none; } .cards { max-height: 55vh; } }
@media (max-width: 520px) { .lanes { grid-template-columns: 1fr; } .metrics { grid-template-columns: repeat(2,1fr); } }
</style>
