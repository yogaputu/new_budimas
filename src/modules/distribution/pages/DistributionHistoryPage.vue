<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { getDistributionHistory } from '@/api/distribution';
import { getBranches, getCompanies } from '@/api/master';
import { useAuthStore } from '@/stores/auth';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { toLocalDateInputValue } from '@/utils/date';
import { getLoginBranchId } from '@/utils/accessScope';
import { getBranchOptionsForCompany, getCompanyOptionsForScope, resetBranchWhenCompanyChanges } from '@/utils/filterScope';
import AppFilterBar from '@/shared/components/AppFilterBar.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import CanvasSummaryCards from '@/modules/sales-canvas/components/CanvasSummaryCards.vue';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadRowsRefresh = useActiveListRefresh(loadRows, { scope: () => [pageSize, filters, page] });


const auth = useAuthStore();
const pageSize = 50;
const stageLabels = { 4: 'Dalam Pengiriman', 6: 'Realisasi', 9: 'Jadwalkan Ulang', 11: 'Pengiriman Ulang' };
const dates = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
const counts = new Intl.NumberFormat('id-ID');
const emptySummary = () => ({ total: 0, shipping: 0, realized: 0, rescheduled: 0 });

function defaultFilters() {
  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - 29);
  return {
    companyId: '',
    branchId: String(getLoginBranchId(auth.user) || ''),
    from: toLocalDateInputValue(start),
    to: toLocalDateInputValue(today),
    stage: '',
    search: ''
  };
}

const filters = reactive(defaultFilters());
let applied = { ...filters };
const companies = ref([]), branches = ref([]);
const rows = ref([]), summary = ref(emptySummary()), page = ref(0);
const loading = ref(false), error = ref(''), optionError = ref('');
const selected = ref(null);
let loadVersion = 0;

const companyOptions = computed(() => getCompanyOptionsForScope(companies.value, auth, true));
const branchOptions = computed(() => getBranchOptionsForCompany(branches.value, auth, filters.companyId, true, companies.value));
const totalPages = computed(() => Math.max(1, Math.ceil(summary.value.total / pageSize)));
const fields = computed(() => [
  { key: 'companyId', label: 'Perusahaan', type: 'search-select', options: companyOptions.value },
  { key: 'branchId', label: 'Cabang', type: 'search-select', options: branchOptions.value },
  { key: 'from', label: 'Dari Tanggal', type: 'date' },
  { key: 'to', label: 'Sampai Tanggal', type: 'date' },
  { key: 'stage', label: 'Tahap', type: 'search-select', options: [
    { value: '', label: 'Semua tahap' },
    { value: 'shipping', label: 'Pengiriman' },
    { value: 'realized', label: 'Realisasi' },
    { value: 'rescheduled', label: 'Jadwalkan Ulang' }
  ] },
  { key: 'search', label: 'Cari', placeholder: 'Faktur, order, customer, rute, atau armada' }
]);
const cards = computed(() => [
  { label: 'Riwayat', value: counts.format(summary.value.total) },
  { label: 'Pengiriman', value: counts.format(summary.value.shipping) },
  { label: 'Realisasi', value: counts.format(summary.value.realized) },
  { label: 'Jadwalkan Ulang', value: counts.format(summary.value.rescheduled) }
]);
const columns = [
  { key: 'no_faktur', label: 'No. Faktur' },
  { key: 'no_order', label: 'No. Order' },
  { key: 'nama_customer', label: 'Customer' },
  { key: 'nama_cabang', label: 'Cabang' },
  { key: 'kode_rute', label: 'Rute' },
  { key: 'nama_armada', label: 'Armada' },
  { key: 'tanggal_label', label: 'Tanggal Distribusi' },
  { key: 'status_label', label: 'Tahap' }
];

function formatDate(value) {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : dates.format(date);
}

function updateFilters(value) {
  const companyChanged = filters.companyId !== value.companyId;
  Object.assign(filters, value);
  if (companyChanged) resetBranchWhenCompanyChanges(filters, 'companyId', 'branchId', branches.value, auth, companies.value);
}

async function loadRows(nextPage, background = false) {
  background = background === true;
  const refreshIsCurrent = loadRowsRefresh(background, [nextPage]);
  const version = ++loadVersion;
  if (!background) loading.value = true;
  if (!background) selected.value = null;
  if (!background) error.value = '';
  try {
    const response = await getDistributionHistory({
      id_perusahaan: applied.companyId || undefined,
      id_cabang: applied.branchId || undefined,
      periode_awal: applied.from || undefined,
      periode_akhir: applied.to || undefined,
      stage: applied.stage || undefined,
      search: applied.search.trim() || undefined,
      page: nextPage,
      limit: pageSize
    });
    if (background && !refreshIsCurrent()) return;
    if (version !== loadVersion) return;
    const payload = unwrapResponse(response);
    rows.value = normalizeList(payload).map(row => ({
      ...row,
      tanggal_label: formatDate(row.tanggal_terkirim),
      status_label: stageLabels[row.status_order] || 'Status belum dikenali'
    }));
    summary.value = { ...emptySummary(), ...payload?.summary, total: Number(payload?.total_data ?? rows.value.length) };
    page.value = nextPage;
  } catch (failure) {
    if (background) return;
    if (version !== loadVersion) return;
    rows.value = [];
    summary.value = emptySummary();
    page.value = 0;
    error.value = normalizeError(failure, 'Riwayat distribusi belum bisa dimuat.');
  } finally {
    if (!background) { if (version === loadVersion) loading.value = false; }
  }
}

function apply() {
  if (filters.from && filters.to && filters.from > filters.to) {
    ++loadVersion;
    loading.value = false;
    error.value = 'Tanggal awal tidak boleh melewati tanggal akhir.';
    return;
  }
  applied = { ...filters };
  loadRows(0);
}

function reset() {
  Object.assign(filters, defaultFilters());
  apply();
}

async function loadOptions() {
  const options = await Promise.allSettled([getCompanies(), getBranches()]);
  if (options[0].status === 'fulfilled') companies.value = normalizeList(unwrapResponse(options[0].value));
  if (options[1].status === 'fulfilled') branches.value = normalizeList(unwrapResponse(options[1].value));
  optionError.value = options.some(result => result.status === 'rejected') ? 'Pilihan perusahaan atau cabang belum bisa dimuat.' : '';
}

function refresh() {
  loadOptions();
  loadRows(page.value);
}

onMounted(refresh);
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="Riwayat Distribusi" description="Pengiriman, realisasi, dan penjadwalan ulang faktur.">
      <button type="button" class="btn-secondary" :disabled="loading" @click="refresh">Muat ulang</button>
    </PageHeader>

    <AppFilterBar :model-value="filters" :fields="fields" @update:model-value="updateFilters" @submit="apply" @reset="reset" />
    <p v-if="optionError" role="status" class="panel p-3 text-sm">{{ optionError }}</p>
    <p v-if="error" role="alert" class="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-100">{{ error }}</p>

    <CanvasSummaryCards :cards="cards" />
    <AppTable :rows="rows" :columns="columns" :loading="loading" clickable-rows row-key="id"
      empty-message="Belum ada riwayat distribusi pada filter ini." @row-click="selected = $event" />
    <nav v-if="summary.total > pageSize" class="flex flex-wrap items-center justify-between gap-2" aria-label="Halaman riwayat distribusi">
      <button type="button" class="btn-secondary" :disabled="page === 0 || loading" @click="loadRows(page - 1)">Sebelumnya</button>
      <span class="text-sm">Halaman {{ page + 1 }} dari {{ totalPages }}</span>
      <button type="button" class="btn-secondary" :disabled="page + 1 >= totalPages || loading" @click="loadRows(page + 1)">Berikutnya</button>
    </nav>

    <AppModal :open="!!selected" title="Detail Riwayat Distribusi" size="lg" @close="selected = null">
      <dl v-if="selected" class="grid gap-3 sm:grid-cols-2">
        <div v-for="item in [...columns, { key: 'nama_perusahaan', label: 'Perusahaan' }]" :key="item.key" class="panel min-w-0 p-4">
          <dt class="text-xs font-medium text-slate-500 dark:text-slate-400">{{ item.label }}</dt>
          <dd class="mt-1 break-words text-sm font-semibold">{{ selected[item.key] || '-' }}</dd>
        </div>
      </dl>
    </AppModal>
  </div>
</template>
