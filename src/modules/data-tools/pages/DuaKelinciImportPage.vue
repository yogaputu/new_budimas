<script setup>
import OrderImportPreview from '../components/OrderImportPreview.vue';
import { hasRouteAction } from '@/utils/routeActionAccess';
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useImportSelection } from '../composables/useImportSelection';
import PageHeader from '@/shared/components/PageHeader.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppModal from '@/shared/components/AppModal.vue';
import { useAuthStore } from '@/stores/auth';
import { getBranches, getCompanies, getPrincipals } from '@/api/master';
import { getCompanyOptionsForScope, getBranchOptionsForCompany } from '@/utils/filterScope';
import { getRowBranchIds, getRowCompanyId } from '@/utils/accessScope';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { getDuaKelinciArchives, previewDuaKelinci, getDuaKelinciBatch, revalidateDuaKelinci, processDuaKelinci,
  searchDuaKelinciCustomers, mapDuaKelinciCustomer } from '@/api/duaKelinci';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const companies = ref([]);
const branches = ref([]);
const principals = ref([]);
const file = ref(null);
const archiveId = ref('');
const archives = ref([]);
const archivesOpen = ref(false);
const archivedUpload = ref(false);
const batch = ref(null);
const principalMapping = ref(null);
const rows = ref([]);
const excludedRows = ref([]);
const rejectIssues = ref([]);
const sourceDetailCount = ref(0);
const busy = ref(false);
const loading = ref(true);
const applying = ref(false);
const error = ref('');
const errorLines = computed(() => error.value.split('\n'));
const preflightErrorCount = computed(() => Number(errorLines.value[0].match(/^(\d+) baris perlu koreksi/)?.[1] || 0));
const success = ref('');
const confirmOpen = ref(false);
const customerOptions = ref([]);
const customerLoading = ref(false);
const mapping = reactive({ outlet: '', customer: '' });
const form = reactive({ company: '', branch: '', principal: '' });
let customerSearchRevision = 0;

const companyOptions = computed(() => getCompanyOptionsForScope(companies.value, auth));
const branchOptions = computed(() => form.company ? getBranchOptionsForCompany(branches.value, auth, form.company, false, companies.value) : []);
const principalOptions = computed(() => principals.value.filter((row) => ![false, 0, '0', 'false'].includes(row.aktif)
  && form.branch && getRowCompanyId(row) === form.company
  && (!getRowBranchIds(row).length || getRowBranchIds(row).includes(form.branch)))
  .map((row) => ({ value: String(row.id), label: `${row.kode} — ${row.nama_principal || row.nama || row.text}` })));
const principalLabel = computed(() => principalMapping.value
  ? `${principalMapping.value.kode} — ${principalMapping.value.nama}`
  : principalOptions.value.find((row) => row.value === form.principal)?.label || 'Belum dipilih');
const { headers, details, imported, available, selected, invalidSelected, selectedOrders, selectAll, toggle } = useImportSelection(rows, batch);
const errors = computed(() => rows.value.filter((row) => row.validation_status !== 'valid'));
const total = computed(() => headers.value.filter(row => selectedOrders.value.has(row.order_no)).reduce((sum, row) => sum + Number(row.subtotal || 0), 0));
const bonusCount = computed(() => details.value.filter(row => selectedOrders.value.has(row.order_no) && row.raw_data?._is_bonus).length);
const canCreate = computed(() => hasRouteAction(auth, '/data-tools/import-dua-kelinci', 'create', 'distribution.orders'));
const scopeReady = computed(() => form.company && form.branch && form.principal);
const canPreview = computed(() => file.value && scopeReady.value && !busy.value && canCreate.value);
const canProcess = computed(() => canCreate.value && !busy.value && batch.value?.id && selected.value.length > 0 && !invalidSelected.value);
const mappingOutlets = computed(() => [...new Set(headers.value.map((row) => row.customer_code))]
  .map((code) => ({ value: code, label: code })));
const money = (value) => Number(value || 0).toLocaleString('id-ID', { maximumFractionDigits: 4 });

function applyPayload(payload) {
  batch.value = payload?.batch || null;
  principalMapping.value = payload?.principal_mapping || null;
  rows.value = payload?.rows || [];
  excludedRows.value = payload?.excluded_rows || [];
  rejectIssues.value = payload?.reject_issues || [];
  sourceDetailCount.value = payload?.source_detail_count ?? rows.value.filter((row) => row.row_type === 'detail').length;
}

function clearPreview() {
  applyPayload(null);
  confirmOpen.value = false;
  mapping.outlet = '';
  mapping.customer = '';
  customerOptions.value = [];
  customerSearchRevision += 1;
  customerLoading.value = false;
  error.value = '';
  success.value = '';
  archivedUpload.value = false;
  router.replace({ query: {} });
}

function selectFile(event) {
  clearPreview();
  file.value = event.target.files?.[0] || null;
}

watch(() => [form.company, form.branch, form.principal], () => {
  if (applying.value || loading.value) return;
  if (!branchOptions.value.some((row) => row.value === form.branch)) form.branch = '';
  if (!principalOptions.value.some((row) => row.value === form.principal)) form.principal = '';
  clearPreview();
  archivesOpen.value = false;
  archiveId.value = '';
  archives.value = [];
});

async function loadBatch(id) {
  const payload = unwrapResponse(await getDuaKelinciBatch(id));
  applying.value = true;
  form.company = String(payload.batch.id_perusahaan);
  form.branch = String(payload.batch.id_cabang);
  form.principal = String(payload.batch.id_principal);
  applyPayload(payload);
  await nextTick();
  applying.value = false;
}

// This route keeps one component across batch_id updates, avoiding a stale
// KeepAlive copy when selecting another file. Also support back/forward links.
watch(() => route.query.batch_id, async (id) => {
  if (loading.value || busy.value || String(id || '') === String(batch.value?.id || '')) return;
  if (!id) { clearPreview(); return; }
  busy.value = true;
  error.value = '';
  try { await loadBatch(id); }
  catch (exception) { error.value = normalizeError(exception, 'Batch belum dapat dimuat.'); }
  finally { busy.value = false; }
});

function destinationParams() {
  return { id_perusahaan: form.company, id_cabang: form.branch, id_principal: form.principal };
}

async function loadArchives() {
  if (!scopeReady.value || busy.value) return;
  busy.value = true;
  try {
    archives.value = normalizeList(unwrapResponse(await getDuaKelinciArchives(destinationParams())));
    archivesOpen.value = true;
  } catch (exception) {
    error.value = normalizeError(exception, 'File tersimpan belum bisa dimuat.');
  } finally { busy.value = false; }
}

async function preview(savedId = '') {
  if (savedId ? !scopeReady.value || busy.value || !canCreate.value : !canPreview.value) return;
  clearPreview();
  busy.value = true;
  const data = new FormData();
  data.append(savedId ? 'archive_batch_id' : 'excel_file', savedId || file.value);
  for (const [key, value] of Object.entries(destinationParams())) data.append(key, value);
  try {
    applyPayload(unwrapResponse(await previewDuaKelinci(data)));
    await router.replace({ query: { batch_id: batch.value.id } });
    success.value = 'Preview tersimpan. Periksa pemetaan, nominal diskon, PPN, dan baris bonus sebelum import.';
  } catch (exception) {
    error.value = normalizeError(exception, 'File belum dapat dipreview.');
    archivedUpload.value = exception.response?.data?.archive_saved === true;
  } finally { busy.value = false; }
}

async function refresh() {
  if (!batch.value || busy.value) return;
  busy.value = true;
  error.value = '';
  success.value = '';
  try {
    applyPayload(unwrapResponse(await revalidateDuaKelinci(batch.value.id)));
    success.value = 'Validasi dan harga master diperbarui. Tinjau kembali total sebelum import.';
  } catch (exception) { error.value = normalizeError(exception, 'Validasi belum berhasil.'); }
  finally { busy.value = false; }
}

async function searchCustomers(keyword = '') {
  if (!batch.value) return;
  const revision = ++customerSearchRevision;
  const id = batch.value.id;
  customerLoading.value = true;
  try {
    const data = normalizeList(unwrapResponse(await searchDuaKelinciCustomers(id, keyword)));
    if (revision !== customerSearchRevision || batch.value?.id !== id) return;
    customerOptions.value = data.map((row) => ({ value: String(row.id), label: `${row.kode} — ${row.nama}` }));
  } catch (exception) { if (revision === customerSearchRevision) error.value = normalizeError(exception, 'Pencarian customer gagal.'); }
  finally { if (revision === customerSearchRevision) customerLoading.value = false; }
}

async function saveMapping() {
  if (!mapping.outlet || !mapping.customer || !batch.value || busy.value) return;
  busy.value = true;
  error.value = '';
  success.value = '';
  try {
    applyPayload(unwrapResponse(await mapDuaKelinciCustomer(batch.value.id, {
      outlet_code: mapping.outlet, id_customer: Number(mapping.customer)
    })));
    success.value = 'Mapping outlet disimpan khusus Dua Kelinci, perusahaan, cabang dan principal ini. Validasi sudah diperbarui.';
  } catch (exception) { error.value = normalizeError(exception, 'Mapping belum dapat disimpan.'); }
  finally { busy.value = false; }
}

async function process() {
  confirmOpen.value = false;
  if (!canProcess.value) return;
  busy.value = true;
  error.value = '';
  success.value = '';
  try {
    const result = unwrapResponse(await processDuaKelinci(batch.value.id, selected.value));
    success.value = result.message || `${result.processed_order_count} Sales Order dibuat untuk Approval Order.`;
    await loadBatch(batch.value.id);
  } catch (exception) {
    error.value = normalizeError(exception, 'Import belum berhasil.');
    if (exception.response?.status === 409) {
      try { await loadBatch(batch.value.id); } catch { /* Keep the original error visible. */ }
    }
  } finally { busy.value = false; }
}

onMounted(async () => {
  try {
    const result = await Promise.all([getCompanies(), getBranches(), getPrincipals()]);
    [companies.value, branches.value, principals.value] = result.map((response) => normalizeList(unwrapResponse(response)));
    if (companyOptions.value.length === 1) form.company = companyOptions.value[0].value;
    if (branchOptions.value.length === 1) form.branch = branchOptions.value[0].value;
    if (route.query.batch_id) await loadBatch(route.query.batch_id);
  } catch (exception) { error.value = normalizeError(exception, 'Data import belum dapat dimuat.'); }
  finally { loading.value = false; }
});
</script>

<template>
  <PageHeader title="Import Dua Kelinci">
    <RouterLink class="btn-secondary" to="/distribution/orders">Approval Order</RouterLink>
  </PageHeader>
  <div class="workflow-ui space-y-5">
    <section class="panel p-5">
      <h2 class="text-lg font-semibold">File Import</h2>
      <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">Excel .xlsx, maksimal 10 MiB / 2.000 baris / 200 order. Pilih perusahaan, cabang, dan principal sebelum memilih file.</p>
      <div class="mt-5 grid gap-4 md:grid-cols-3">
        <label class="space-y-2"><span class="dk-label">Perusahaan</span><AppSearchSelect v-model="form.company" :options="companyOptions" :disabled="busy || loading" placeholder="Pilih perusahaan" /></label>
        <label class="space-y-2"><span class="dk-label">Cabang</span><AppSearchSelect v-model="form.branch" :options="branchOptions" :disabled="busy || loading || !form.company" :placeholder="form.company ? 'Pilih cabang' : 'Pilih perusahaan dulu'" /></label>
        <label class="space-y-2"><span class="dk-label">Mapping principal ERP</span><AppSearchSelect v-model="form.principal" :options="principalOptions" :disabled="busy || loading || !form.branch" placeholder="Pilih principal tujuan Dua Kelinci" /></label>
      </div>
      <p class="mt-3 text-sm text-slate-500">Kode principal ERP tidak harus 76. Pilih principal tujuan yang benar; pilihan ini tersimpan pada batch. Mengganti tujuan memerlukan preview baru, bukan mengubah order yang sudah diimpor.</p>
      <div class="mt-4">
        <span class="dk-label">File SO Dua Kelinci (.xlsx)</span>
        <label class="import-file-control">
          <input type="file" aria-label="File export Dua Kelinci" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" :disabled="busy || loading || !scopeReady || !canCreate" @change="selectFile" />
          <span class="import-file-button">Pilih file</span>
          <strong>{{ file?.name || '—' }}</strong>
        </label>
      </div>
      <div class="mt-6 flex flex-wrap gap-3">
        <button class="btn-primary min-h-11 min-w-32 justify-center" :disabled="!canPreview" @click="preview()">{{ busy ? 'Memproses…' : 'Tinjau file' }}</button>
        <button class="btn-secondary min-h-11 justify-center" :disabled="!scopeReady || busy || loading" @click="loadArchives">Pilih file tersimpan</button>
        <button class="btn-secondary min-h-11 min-w-32 justify-center" :disabled="!batch || batch.status === 'processed' || busy" @click="refresh">Validasi ulang</button>
      </div>
      <div v-if="archivesOpen" class="mt-3 flex flex-wrap items-end gap-3">
        <AppSearchSelect v-model="archiveId" class="min-w-48 flex-1" label="File tersimpan"
          placeholder="Pilih batch sumber" :disabled="busy"
          :options="archives.map(row => ({
            value: String(row.id),
            label: row.filename + ' · ' + (row.needs_correction ? 'Perlu koreksi · ' : '') + row.import_code
          }))" empty-text="Belum ada file tersimpan untuk tujuan ini." />
        <button class="btn-primary" :disabled="!archiveId || busy || !canCreate" @click="preview(archiveId)">Tinjau file tersimpan</button>
      </div>
      <p v-if="!principalOptions.length && form.branch && !loading" class="mt-3 text-sm text-amber-700 dark:text-amber-300">Principal aktif belum tersedia untuk perusahaan dan cabang ini. Lengkapi master sebelum import.</p>
      <details class="mt-4 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-950">
        <summary class="cursor-pointer font-medium">Format sumber dan aturan perhitungan</summary>
        <p class="mt-2">Kolom wajib: NO_SO, PCODE, QTY, OUTLET_CODE, TGLTRANS, serta CODE atau USERN (CODE diprioritaskan). Opsional: DISC1, DISC2, DISC3, SPRICE1, REJECT.</p>
        <p class="mt-2">QTY = PCS/satuan dasar. DISC1–3 = diskon rupiah per baris. Harga sesuai tipe harga plafon dan PPN mengikuti master produk ERP, bukan PPN 11% hard-coded dari bridging.</p>
        <p class="mt-2">Mengikuti aturan bridging: SPRICE1=0 atau SKU berulang dalam satu SO ditandai BONUS (diskon 100%). Periksa setiap baris bonus. NO_SO diberi awalan DK bila belum ada.</p>
        <p class="mt-2">Baris REJECT=1 dengan QTY=0 dilewati dan tetap dicatat di preview/audit. Nota dengan QTY=0 tanpa reject atau REJECT=1 dengan QTY positif ditahan untuk diperiksa.</p>
        <p class="mt-2">OUTLET_CODE dipetakan seperti KodeSS, melalui mapping khusus di bawah; tidak mengambil data atau mengubah SQL Server lama. Impor seluruh batch hanya jika semua baris valid.</p>
      </details>
      <div v-if="error" role="alert" class="import-alert border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
        <p>{{ errorLines[0] }}</p>
        <ul v-if="errorLines.length > 1" class="mt-2 list-disc space-y-1 pl-5 text-sm font-normal">
          <li v-for="line in errorLines.slice(1)" :key="line">{{ line }}</li>
        </ul>
        <p v-if="archivedUpload" class="mt-2 text-sm font-normal">File sumber tersimpan. Unggah file yang sudah dikoreksi untuk melanjutkan.</p>
      </div>
      <p v-if="success" role="status" class="import-alert border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">{{ success }}</p>
    </section>
    <section class="summary-grid" aria-label="Ringkasan impor">
      <div class="summary-card"><span>Order</span><strong>{{ headers.length }}</strong></div>
      <div class="summary-card"><span>Item</span><strong>{{ details.length }}</strong></div>
      <div class="summary-card"><span>Order Valid</span><strong>{{ available.size }}</strong></div>
      <div class="summary-card"><span>Error Validasi</span><strong :class="errors.length || preflightErrorCount ? 'text-rose-700 dark:text-rose-300' : ''">{{ errors.length || preflightErrorCount }}</strong></div>
    </section>
    <template v-if="batch">
      <section class="panel p-5" aria-label="Tujuan mapping principal">
        <span class="dk-label">Dua Kelinci → principal ERP</span>
        <strong class="mt-2 block">{{ principalLabel }}</strong>
        <p class="mt-1 text-sm text-slate-500">Produk, customer dan plafon divalidasi terhadap principal ini. Tidak membuat atau mengganti kode master principal.</p>
      </section>
      <section v-if="rejectIssues.length" class="panel border-amber-300 bg-amber-50 p-5 dark:border-amber-800 dark:bg-amber-950/40" aria-label="Baris REJECT perlu koreksi">
        <h2 class="font-semibold">{{ rejectIssues.length }} baris perlu koreksi REJECT atau QTY</h2>
        <p class="mt-1 text-sm">Nota terkait tetap tampil di preview dan belum bisa dipilih. Unggah file yang sudah dikoreksi untuk memproses nota tersebut.</p>
        <div class="mt-3 max-h-72 overflow-auto">
          <table class="dk-table">
            <thead><tr><th>Baris Excel</th><th>SO</th><th>SKU</th><th>Qty</th><th>Alasan</th></tr></thead>
            <tbody>
              <tr v-for="row in rejectIssues" :key="row.row_number">
                <td>{{ row.row_number }}</td><td>{{ row.order_no }}</td><td>{{ row.product_code }}</td><td>{{ row.quantity }}</td><td>{{ row.reason }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section v-if="excludedRows.length" class="panel border-amber-300 bg-amber-50 p-5 dark:border-amber-800 dark:bg-amber-950/40" aria-label="Baris sumber yang dilewati">
        <h2 class="font-semibold">{{ excludedRows.length }} baris sumber dilewati</h2>
        <p class="mt-1 text-sm text-slate-500">{{ sourceDetailCount }} baris di file. Baris REJECT dengan qty nol dicatat untuk audit.</p>
        <div class="mt-3 max-h-48 overflow-auto"><table class="dk-table"><thead><tr><th>Baris Excel</th><th>SO</th><th>PCODE</th><th>Alasan</th></tr></thead><tbody>
          <tr v-for="row in excludedRows" :key="row.row_number"><td>{{ row.row_number }}</td><td>{{ row.order_no }}</td><td>{{ row.product_code }}</td><td>{{ row.reason }}</td></tr>
        </tbody></table></div>
      </section>
      <section v-if="batch.status !== 'processed'" class="panel p-5">
        <h2 class="font-semibold">2. Mapping outlet (bila diperlukan)</h2>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">Pilih customer ERP dalam cabang dan principal ini. Mapping tidak membuat customer atau plafon baru.</p>
        <div class="mt-4 grid items-end gap-3 md:grid-cols-3">
          <label><span class="dk-label">OUTLET_CODE dari file</span><AppSearchSelect v-model="mapping.outlet" :options="mappingOutlets" :disabled="busy" /></label>
          <label><span class="dk-label">Customer ERP</span><AppSearchSelect v-model="mapping.customer" :options="customerOptions" remote-search :loading="customerLoading" :disabled="busy" placeholder="Cari kode/nama customer" @search="searchCustomers" /></label>
          <button class="btn-secondary" :disabled="!mapping.outlet || !mapping.customer || busy || !canCreate" @click="saveMapping">Simpan Mapping &amp; Validasi</button>
        </div>
      </section>
    </template>
    <section class="panel p-5" :aria-busy="busy">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="dk-label">Preview</p>
          <h2 class="text-xl font-extrabold">{{ batch?.import_code || 'Preview belum dibuat' }}</h2>
          <p v-if="batch" class="mt-1 text-sm text-slate-500">{{ bonusCount }} baris bonus · Total termasuk PPN Rp {{ money(total) }}</p>
        </div>
        <div v-if="batch" class="flex flex-wrap items-center gap-2">
          <span class="text-sm text-slate-500">{{ imported.size }} sudah diimpor</span>
          <button class="btn-primary" :disabled="!canProcess" @click="confirmOpen = true">Impor pilihan ({{ selected.length }})</button>
        </div>
      </div>
      <p v-if="invalidSelected" role="status" class="mb-3 text-sm text-amber-700 dark:text-amber-300">{{ invalidSelected }} nota pilihan masih perlu diperiksa sebelum impor.</p>
      <OrderImportPreview :headers="headers" :details="details" :imported="imported"
        :available="available" :selected="selected" :busy="busy" @toggle="toggle" @select-all="selectAll" />
    </section>
  </div>
  <AppModal :open="confirmOpen" title="Import order Dua Kelinci?" size="md" @close="confirmOpen = false">
    <p class="mb-3 font-semibold">Principal tujuan: {{ principalLabel }}</p>
    <p>{{ selected.length }} order akan dibuat sebagai pending, total Rp {{ money(total) }}. {{ bonusCount }} baris ditandai bonus. Pastikan mapping, harga, diskon, dan PPN sudah benar.</p>
    <p v-if="excludedRows.length" class="mt-3 text-sm">{{ excludedRows.length }} baris REJECT=1 dan QTY=0 tidak ikut dibuat menjadi detail order.</p>
    <p class="mt-3 text-sm text-slate-500">Konfirmasi dan reservasi stok tetap melalui Approval Order ERP. Seluruh nota terpilih disimpan sekaligus atau dibatalkan bila gagal.</p>
    <div class="mt-5 flex justify-end gap-2"><button class="btn-secondary" @click="confirmOpen = false">Batal</button><button class="btn-primary" :disabled="!canProcess" @click="process">Ya, Import</button></div>
  </AppModal>
</template>

<style scoped>
.dk-label { @apply mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300; }
.dk-table { @apply w-full text-left text-sm; }
.dk-table th { @apply sticky top-0 whitespace-nowrap border-b border-slate-200 bg-slate-50 px-3 py-3 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300; }
.dk-table td { @apply border-b border-slate-100 px-3 py-3 align-top dark:border-slate-800; }
.dk-table small { @apply mt-1 block text-xs text-slate-600 dark:text-slate-300; }
.btn-primary:disabled, .btn-secondary:disabled { @apply cursor-not-allowed opacity-50; }
</style>

<style scoped src="../components/import-preview.css"></style>
