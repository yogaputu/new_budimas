<script setup>
import { useActiveRefresh } from '@/shared/utils/useActiveRefresh';
import { hasActiveRoleAction } from '@/utils/permissionAccess';
import { useAuthStore } from '@/stores/auth';
const auth = useAuthStore();
const reportMay = (action) => [definition.value?.menuPermission, ...(definition.value?.permissionAliases || []).filter(p=>p.startsWith('m.'))].filter(Boolean).some(p=>hasActiveRoleAction(auth,p.replace(/\.view$/, ''),action));
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import PageHeader from '@/shared/components/PageHeader.vue';
import AppFilterBar from '@/shared/components/AppFilterBar.vue';
import AppTable from '@/shared/components/AppTable.vue';
import AppModal from '@/shared/components/AppModal.vue';
import { getReportOptions, getOperationalReport, exportOperationalReport } from '@/api/operationalReports';
import { normalizeError, unwrapResponse } from '@/utils/api';
import { operationalReports, jakartaPeriod, reportColumns } from '../utils/reportCatalog';
import { escapePrintHtml as escapeHtml, openPrintHtml, reservePrintWindow } from '@/utils/printTemplates';

const route = useRoute();
const kind = computed(() => String(route.meta.reportKind || 'orders'));
const definition = computed(() => operationalReports.find(r => r.kind === kind.value));
function initialFilters() {
  const { date_from: from, date_to: to } = route.query;
  const isIsoDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const period = isIsoDate(from) && isIsoDate(to) && from <= to
    ? { dateFrom: from, dateTo: to }
    : jakartaPeriod();
  return { ...period, companyId: '', branchId: '', principalId: '', status: '', q: '' };
}
const draft = ref(initialFilters());
const options = reactive({ pairs: [], principals: [], allowed: [] });
const result = ref(null), applied = ref(null), loading = ref(false), exporting = ref(false), error = ref('');
const cursorHistory = ref([null]), pageIndex = ref(0);
const statusOptions = ref([]);
let controller, sequence = 0, exportController;
const currency = value => value == null ? '—' : `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(value))}`;
function uniqueOptions(rows, id, code, name) {
  return [...new Map(rows.map(r => [String(r[id]), { value: String(r[id]), label: `${r[code]} - ${r[name]}` }])).values()];
}
const companies = computed(() => uniqueOptions(options.pairs, 'company_id', 'company_code', 'company_name'));
const branches = computed(() => uniqueOptions(options.pairs.filter(r => !draft.value.companyId || String(r.company_id) === draft.value.companyId), 'branch_id', 'branch_code', 'branch_name'));
const principals = computed(() => options.principals.filter(r => !draft.value.companyId || String(r.id_perusahaan) === draft.value.companyId).map(r => ({ value: String(r.id), label: `${r.kode} - ${r.nama}` })));
const fields = computed(() => [
  { key: 'companyId', label: 'Perusahaan', type: 'search-select', options: companies.value, dropdownPortal: true },
  { key: 'branchId', label: 'Cabang', type: 'search-select', options: branches.value, dropdownPortal: true },
  { key: 'principalId', label: 'Principal', type: 'search-select', options: principals.value, dropdownPortal: true },
  { key: 'dateFrom', label: 'Dari tanggal', type: 'date' }, { key: 'dateTo', label: 'Sampai tanggal', type: 'date' },
  { key: 'status', label: 'Status', type: 'select', options: statusOptions.value, dropdownPortal: true },
  { key: 'q', label: 'Cari', placeholder: 'Nomor, referensi, customer, sales...' }
]);
const columns = computed(() => reportColumns(kind.value));
const detailRow = ref(null);
const detailRows = ref([]);
const detailError = ref('');
const detailLoading = ref(false);
let detailController;
const detailColumns = computed(() => [
  { key: 'sku', label: 'SKU' }, { key: 'produk', label: 'Produk' },
  ...(kind.value === 'purchases'
    ? [{ key: 'batch_number', label: 'Batch' }, { key: 'jumlah', label: 'Jumlah' }, { key: 'satuan', label: 'Satuan' }]
    : [{ key: 'pcs', label: 'PCS' }, { key: 'box', label: 'BOX' }, { key: 'karton', label: 'Karton' }, { key: 'harga', label: 'Harga' }]),
  { key: 'subtotal', label: 'Subtotal' }
]);

function closeDetail() {
  detailController?.abort();
  detailRow.value = null;
}

async function openDetail(row) {
  closeDetail();
  detailRow.value = row;
  detailRows.value = [];
  detailError.value = '';
  detailLoading.value = true;
  const controller = new AbortController();
  detailController = controller;
  try {
    const response = await getOperationalReport(kind.value, {
      ...params(applied.value), view: 'detail', id: row.id
    }, controller.signal);
    if (!controller.signal.aborted) detailRows.value = unwrapResponse(response).rows || [];
  } catch (error) {
    if (!controller.signal.aborted) detailError.value = normalizeError(error, 'Detail transaksi belum dapat dimuat.');
  } finally {
    if (!controller.signal.aborted) detailLoading.value = false;
  }
}

function params(value) {
  return { date_from: value.dateFrom, date_to: value.dateTo, company_id: value.companyId, branch_id: value.branchId, principal_id: value.principalId, status: value.status, q: value.q, limit: 50 };
}
async function load(reset = true) {
  controller?.abort();controller = new AbortController();const request = ++sequence;
  loading.value = true;error.value = '';
  if (reset) { applied.value = { ...draft.value }; cursorHistory.value = [null];pageIndex.value = 0; }
  result.value = null;
  try {
    const response = await getOperationalReport(kind.value, { ...params(applied.value), before_id: cursorHistory.value[pageIndex.value] || '' }, controller.signal);
    if (request === sequence) {
      result.value = unwrapResponse(response);
      statusOptions.value = result.value.statuses || [];
    }
  } catch (ex) { if (request === sequence && ex.code !== 'ERR_CANCELED') error.value = normalizeError(ex, 'Laporan belum dapat dimuat.'); }
  finally { if (request === sequence) loading.value = false; }
}
async function initialize() {
  result.value = null; applied.value = null; error.value = ''; loading.value = true;
  controller?.abort();const request = ++sequence;
  try {
    const data = unwrapResponse(await getReportOptions());
    if (request !== sequence) return;
    Object.assign(options, data);
    if (!options.allowed.includes(kind.value)) { error.value = 'Akun ini tidak memiliki akses ke laporan tersebut.'; loading.value = false; return; }
    await load(true);
  } catch (ex) { if (request === sequence) { error.value = normalizeError(ex, 'Pilihan filter belum dapat dimuat.'); loading.value = false; } }
}
function reset() { draft.value = { ...jakartaPeriod(), companyId: '', branchId: '', principalId: '', status: '', q: '' }; load(); }
function next() { if (!result.value?.next_cursor || loading.value) return; cursorHistory.value[++pageIndex.value] = result.value.next_cursor;load(false); }
function previous() { if (!pageIndex.value || loading.value) return; pageIndex.value--;load(false); }
async function download() {
  if (!reportMay('export')) return;
  if (!result.value || !applied.value || exporting.value) return;
  exporting.value = true;error.value = '';exportController = new AbortController();const request = sequence;
  try {
    const response = await exportOperationalReport(kind.value, params(applied.value), exportController.signal);
    if (request !== sequence) return;
    const url = URL.createObjectURL(response.data), a = document.createElement('a');a.href = url;a.download = `laporan-${kind.value}-${applied.value.dateFrom}-${applied.value.dateTo}.csv`;a.click();setTimeout(() => URL.revokeObjectURL(url),1000);
  } catch (ex) {
    if (request !== sequence || ex.code === 'ERR_CANCELED') return;
    try { error.value = JSON.parse(await ex.response.data.text()).message; }
    catch { error.value = normalizeError(ex, 'Ekspor belum berhasil.'); }
  } finally { exporting.value = false; }
}
function printPage() {
  if (!reportMay('print')) return;
  if (!result.value?.rows.length) return;
  const target = reservePrintWindow();
  if (!target) { error.value = 'Izinkan jendela pop-up untuk mencetak laporan.'; return; }
  const rows = result.value.rows.map(row => `<tr>${columns.value.map(col => `<td>${escapeHtml(String(col.render ? col.render(row) : row[col.key] ?? '—'))}</td>`).join('')}</tr>`).join('');
  openPrintHtml(definition.value.label, `<!doctype html><html lang="id"><head><meta charset="UTF-8"><title>${escapeHtml(definition.value.label)}</title><style>body{font:11px Arial}table{border-collapse:collapse;width:100%}th,td{border:1px solid #aaa;padding:5px;text-align:left}@page{size:landscape}</style></head><body><h1>${escapeHtml(definition.value.label)}</h1><p>Periode ${escapeHtml(applied.value.dateFrom)} s.d. ${escapeHtml(applied.value.dateTo)} · Halaman ${pageIndex.value+1} · ${result.value.rows.length} dari ${result.value.summary.jumlah} baris</p><p>${escapeHtml(result.value.description)}</p><table><thead><tr>${columns.value.map(c => `<th>${escapeHtml(c.label)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></body></html>`, { printWindow: target });
}
watch(() => draft.value.companyId, () => {
  if (!branches.value.some(r => r.value === draft.value.branchId)) draft.value.branchId = '';
  if (!principals.value.some(r => r.value === draft.value.principalId)) draft.value.principalId = '';
});
watch(kind, () => { closeDetail(); exportController?.abort();statusOptions.value = [];draft.value = initialFilters(); initialize(); });
useActiveRefresh(() => {
  if (applied.value && !loading.value && !exporting.value) return load(false);
}, undefined, { interval: 30_000, immediate: false });
onMounted(initialize);
onUnmounted(() => { closeDetail(); sequence++;controller?.abort();exportController?.abort(); });
</script>
<template>
  <div class="space-y-6">
    <PageHeader :title="definition.label" :description="definition.description">
      <button type="button" class="rounded-xl border border-slate-300 px-4 py-2.5 text-sm disabled:opacity-50 dark:border-slate-700" :disabled="!applied || loading || exporting" @click="load(false)">Muat ulang</button>
      <RouterLink to="/reports" class="rounded-xl border border-slate-300 px-4 py-2.5 text-sm dark:border-slate-700">Pusat Laporan</RouterLink>
    </PageHeader>
    <section class="space-y-3"><h2 class="text-sm font-bold">Filter {{ definition.label }}</h2><AppFilterBar v-model="draft" :fields="fields" @submit="load()" @reset="reset" /></section>
    <div v-if="error" role="alert" class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800 dark:bg-rose-950 dark:text-rose-200"><p>{{ error }}</p><button type="button" class="rounded-xl border border-current px-3 py-2 text-sm disabled:opacity-50" :disabled="loading" @click="options.allowed.includes(kind) ? load() : initialize()">Coba lagi</button></div>
    <template v-if="result">
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div v-for="card in [{ label: 'Jumlah transaksi', value: result.summary.jumlah }, { label: 'Total nilai', value: currency(result.summary.total) }, { label: 'Total diskon', value: currency(result.summary.diskon) }, { label: 'Periode laporan', value: `${applied.dateFrom} — ${applied.dateTo}` }]" :key="card.label" class="panel-muted p-5"><p class="text-xs font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400">{{ card.label }}</p><p :class="['mt-3 font-bold', card.label === 'Periode laporan' ? 'text-sm' : 'text-lg']">{{ card.value }}</p></div>
      </div>
      <div class="panel p-4 text-sm"><p>{{ result.description }}</p><p v-if="kind !== 'orders' && Number(result.summary.tanpa_rincian_pajak)" class="mt-2 text-amber-700 dark:text-amber-300">{{ result.summary.tanpa_rincian_pajak }} transaksi tidak memiliki rincian DPP/PPN tersimpan. Tanda — berarti rincian tidak tersedia, bukan nol.</p></div>
      <div class="flex flex-wrap items-center justify-between gap-3"><p class="text-sm text-slate-500 dark:text-slate-400">{{ result.rows.length }} baris pada halaman {{ pageIndex + 1 }} · Total mengikuti seluruh filter yang diterapkan.</p><div class="flex gap-2"><button v-if="reportMay('print')" class="rounded-xl border border-slate-300 px-4 py-2 text-sm disabled:opacity-50 dark:border-slate-700" :disabled="!result.rows.length" @click="printPage">Cetak halaman ini</button><button v-if="reportMay('export')" class="rounded-xl bg-brand-600 px-4 py-2 text-sm text-white disabled:opacity-50" :disabled="!result.rows.length || exporting" @click="download">{{ exporting ? 'Menyiapkan CSV...' : 'Ekspor semua hasil CSV' }}</button></div></div>
    </template>
    <div v-if="!error || result" class="min-w-0 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap"><AppTable :rows="result?.rows || []" :columns="columns" :loading="loading" :paginated="false" empty-message="Tidak ada transaksi sesuai filter laporan.">
      <template #cell-nomor="{ row }">
        <button type="button" class="font-semibold text-brand-700 underline dark:text-brand-300" @click="openDetail(row)">{{ row.nomor || 'Lihat detail' }}</button>
      </template>
    </AppTable></div>
    <AppModal :open="!!detailRow" :title="detailRow?.nomor || 'Detail transaksi'" size="xl" @close="closeDetail">
      <p v-if="detailError" role="alert" class="text-rose-600">{{ detailError }}</p>
      <AppTable v-else :rows="detailRows" :columns="detailColumns" :loading="detailLoading" :paginated="false" empty-message="Tidak ada rincian produk tersimpan." />
    </AppModal>
    <div v-if="result" class="flex items-center justify-end gap-3"><button class="rounded-xl border px-4 py-2 text-sm disabled:opacity-40 dark:border-slate-700" :disabled="!pageIndex || loading" @click="previous">Sebelumnya</button><span class="text-sm">Halaman {{ pageIndex + 1 }}</span><button class="rounded-xl border px-4 py-2 text-sm disabled:opacity-40 dark:border-slate-700" :disabled="!result.next_cursor || loading" @click="next">Berikutnya</button></div>
  </div>
</template>
