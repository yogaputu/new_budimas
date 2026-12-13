<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';

const storageKey = 'budimas.lph.monitor';
const token = ref('');
const result = ref(null);
const error = ref('');
const scopeFilter = ref('');
const copied = ref(false);
const first = ref('');
const last = ref('');
const updated = ref(null);
const clock = new Intl.DateTimeFormat('id-ID', { timeStyle: 'medium', timeZone: 'Asia/Jakarta' });
const money = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 });
const labels = {
  OPEN: 'LPH belum dikembalikan', CASH_PENDING: 'Menunggu setoran tunai',
  VERIFY: 'Menunggu verifikasi / kuitansi', GIRO_PENDING: 'Giro belum cair',
  FINAL: 'Pembayaran tercatat', NO_COLLECTION: 'LPH kembali tanpa pembayaran'
};
const priorities = Object.keys(labels);
const rows = computed(() => (result.value?.items || []).slice().sort((a, b) =>
  priorities.indexOf(a.state) - priorities.indexOf(b.state)));
const visible = computed(() => rows.value.filter(row => !scopeFilter.value || row.state === scopeFilter.value));
const count = state => rows.value.filter(row => row.state === state).length;
const sum = field => rows.value.reduce((total, row) => total + Number(row[field]), 0);
let request;
let timer;

async function copyLink() {
  try {
    const link = new URL(location.pathname, location.origin);
    link.hash = token.value;
    await navigator.clipboard.writeText(link.href);
    copied.value = true;
  } catch {
    error.value = 'Tautan belum dapat disalin. Salin dari bilah alamat browser.';
  }
}

function restart() {
  setupToken();
  copied.value = false;
  window.clearInterval(timer);
  timer = window.setInterval(() => { if (!document.hidden) load(); }, 15000);
  load();
}

function setupToken() {
  const hash = location.hash.slice(1);
  if (hash) {
    token.value = hash;
    try { sessionStorage.setItem(storageKey, hash); } catch { /* link remains usable */ }
  } else {
    try { token.value = sessionStorage.getItem(storageKey) || ''; } catch { /* optional persistence */ }
  }
}

async function load() {
  if (!token.value) {
    error.value = 'Buka tautan monitor dari menu LPH ERP.';
    return;
  }
  request?.abort();
  const current = new AbortController();
  request = current;
  const params = new URLSearchParams();
  if (first.value) params.set('from', first.value);
  if (last.value) params.set('to', last.value);
  try {
    const response = await fetch(`/api/finance/lph-monitor/snapshot?${params}`, {
      headers: { 'X-LPH-Monitor': token.value },
      cache: 'no-store', credentials: 'omit', signal: current.signal
    });
    if (current.signal.aborted) return;
    const payload = await response.json();
    if (current.signal.aborted) return;
    if (response.status === 401) {
      result.value = null;
      window.clearInterval(timer);
    }
    if (!response.ok) throw Error(payload.message || 'Monitor belum dapat dimuat.');
    result.value = payload.data;
    first.value ||= payload.data.from;
    last.value ||= payload.data.to;
    updated.value = new Date();
    error.value = '';
  } catch (cause) {
    if (!current.signal.aborted) error.value = cause.message || 'Koneksi ke server terputus.';
  }
}

async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    error.value = 'Mode layar penuh tidak tersedia di browser ini.';
  }
}

onMounted(() => {
  restart();
  window.addEventListener('hashchange', restart);
});
onUnmounted(() => {
  window.clearInterval(timer);
  window.removeEventListener('hashchange', restart);
  request?.abort();
});
</script>

<template>
  <main class="cashier-board">
    <header class="board-head">
      <div>
        <h1>Monitoring Setoran LPH</h1>
        <p v-if="result">{{ result.company }} · {{ result.branch }}</p>
      </div>
      <div class="board-tools">
        <button type="button" @click="load">Muat ulang</button>
        <button type="button" @click="fullscreen">Layar penuh</button>
        <button v-if="result" type="button" @click="copyLink">{{ copied ? 'Tautan disalin' : 'Salin tautan' }}</button>
        <span v-if="updated">Diperbarui {{ clock.format(updated) }} WIB</span>
      </div>
    </header>

    <p v-if="error" class="board-error" role="alert">{{ error }}</p>
    <p v-else-if="!result" role="status">Memuat setoran LPH…</p>

    <template v-if="result">
      <section class="board-stats" aria-label="Ringkasan setoran">
        <div><span>LPH belum kembali</span><strong>{{ count('OPEN') }}</strong></div>
        <div><span>Menunggu setoran tunai</span><strong>{{ count('CASH_PENDING') }}</strong></div>
        <div><span>Sisa tunai ke kasir</span><strong>{{ money.format(sum('cash_outstanding')) }}</strong></div>
        <div><span>Pembayaran tercatat</span><strong>{{ money.format(sum('total_final')) }}</strong></div>
      </section>

      <form class="board-tools board-filter" @submit.prevent="load">
        <label>Dari tanggal LPH <input v-model="first" type="date" required :max="last"></label>
        <label>Sampai tanggal LPH <input v-model="last" type="date" required :min="first"></label>
        <label>Status
          <select v-model="scopeFilter" aria-label="Status">
            <option value="">Semua status</option>
            <option v-for="(label, key) in labels" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>
        <button type="submit">Terapkan</button>
      </form>

      <div class="board-table">
        <table>
          <thead><tr>
            <th scope="col">Sales / LPH</th><th scope="col">Status</th>
            <th scope="col">Tunai ke kasir</th><th scope="col">Transfer</th>
            <th scope="col">Giro</th><th scope="col">Lainnya</th>
          </tr></thead>
          <tbody>
            <tr v-for="row in visible" :key="row.id">
              <th scope="row"><strong>{{ row.sales }}</strong><small>{{ row.kode_lph }} · {{ row.tanggal_lph }}</small></th>
              <td><span class="state" :class="row.state.toLowerCase()">{{ labels[row.state] }}</span></td>
              <td><strong>{{ money.format(row.cash_received) }} diterima</strong>
                <small v-if="Number(row.cash_outstanding)">Belum disetor {{ money.format(row.cash_outstanding) }}</small>
                <small v-else-if="row.state === 'OPEN' && Number(row.cash_claimed)">Klaim tunai {{ money.format(row.cash_claimed) }}</small>
                <small v-else>Total tunai di kuitansi {{ money.format(row.cash_final) }}</small>
              </td>
              <td><strong>{{ money.format(row.transfer_final) }}</strong>
                <small v-if="Number(row.transfer_claimed)">Klaim {{ money.format(row.transfer_claimed) }}</small>
              </td>
              <td><strong>{{ money.format(row.giro_final) }} cair</strong>
                <small v-if="Number(row.giro_pending)">Menunggu cair {{ money.format(row.giro_pending) }}</small>
                <small v-else-if="Number(row.giro_claimed)">Klaim {{ money.format(row.giro_claimed) }}</small>
              </td>
              <td>{{ money.format(row.other_final) }}</td>
            </tr>
            <tr v-if="!visible.length"><td colspan="6">Tidak ada LPH untuk filter ini.</td></tr>
          </tbody>
        </table>
      </div>
    </template>
  </main>
</template>

<style scoped>
.cashier-board { min-height: 100dvh; padding: clamp(14px, 2.6vw, 36px); background: #081220; color: #edf4ff; font-size: 16px; }
.board-head, .board-tools { display:flex; align-items:center; flex-wrap:wrap; gap:12px; }
.board-head { justify-content:space-between; margin-bottom:22px; }
h1 { font-size:clamp(23px,3.2vw,42px); font-weight:750; margin:0; }
p, small, .board-tools span { color:#b8c9dc; }
.board-tools button, input, select { color:#edf4ff; background:#15283b; border:1px solid #3c5067; padding:8px 12px; border-radius:8px; }
.board-tools button:hover { background:#23415d; }
.board-filter { align-items:end; margin:20px 0; }
.board-filter label { display:grid; gap:5px; }
.board-stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:12px; }
.board-stats div { display:grid; gap:6px; padding:14px; border:1px solid #2a4159; border-radius:12px; background:#112235; }
.board-stats strong { font-size:clamp(20px,2.7vw,34px); font-variant-numeric:tabular-nums; }
.board-error { color:#ffd1b0; background:#49291b; padding:12px; border-radius:8px; }
.board-table { overflow:auto; border:1px solid #2a4159; border-radius:12px; }
table { width:100%; min-width:790px; border-collapse:collapse; text-align:left; }
th,td { padding:13px; border-bottom:1px solid #243a50; vertical-align:top; font-variant-numeric:tabular-nums; }
thead { background:#15283b; }
small { display:block; margin-top:4px; }
.state { display:inline-block; border-radius:8px; padding:4px 8px; background:#26384b; }
.cash_pending { background:#633b15; color:#fff1c9; }
.open,.verify,.giro_pending { background:#234468; }
.final { background:#145043; }
</style>
