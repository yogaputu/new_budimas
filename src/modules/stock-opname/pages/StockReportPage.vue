<script setup>
import { hasActiveRoleAction as hasMenuAction } from '@/utils/permissionAccess';
import { isCompanyScopeLocked, isBranchScopeLocked } from '@/utils/businessFilterScope';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { getBranches, getCompanies, getPrincipals } from '@/api/master';
import { getStockReport } from '@/api/stockOpname';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { exportRowsToCsv } from '@/utils/exportCsv';
import { toLocalDateInputValue } from '@/utils/date';
import { useAuthStore } from '@/stores/auth';
import { getLoginBranchId, getLoginCompanyId, getRowBranchIds, getRowCompanyId, getRowCompanyIds, isSuperUser } from '@/utils/accessScope';
import { getBranchOptionsForCompany, getCompanyOptionsForScope } from '@/utils/filterScope';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadReportRefresh = useActiveListRefresh(loadReport, { scope: () => [filters] });


const auth = useAuthStore();
const may = (action) => hasMenuAction(auth, 'm.operasional.ls', action, 'stock-opname');
const filters = reactive({
  branchId: '',
  companyId: '',
  principalId: '',
  search: ''
});

const branchRows = ref([]);
const companyRows = ref([]);
const principalRows = ref([]);
const stockRows = ref([]);
const loading = ref(false);
const errorMessage = ref('');
const feedback = ref('');

const fallbackBranchId = computed(() => getLoginBranchId(auth.user));
const fallbackCompanyId = computed(() => getLoginCompanyId(auth.user));
const canAccessAllBranches = computed(() => isSuperUser(auth));
const canUseLoginScope = computed(() => !canAccessAllBranches.value);

function companyIdsForBranch(branchId) {
  if (!branchId) return [];

  const ids = new Set();
  const branch = branchRows.value.find((item) => String(item.id) === String(branchId));
  const directCompanyId = getRowCompanyId(branch);
  if (directCompanyId) ids.add(String(directCompanyId));

  companyRows.value.forEach((item) => {
    if (getRowBranchIds(item).includes(String(branchId))) {
      ids.add(String(item.id));
    }
  });

  return Array.from(ids);
}

const branchOptions = computed(() =>
  getBranchOptionsForCompany(branchRows.value, auth, filters.companyId)
);

const companyOptions = computed(() => getCompanyOptionsForScope(companyRows.value, auth));

const principalOptions = computed(() =>
  principalRows.value
    .filter((item) => filters.companyId && getRowCompanyIds(item).map(String).includes(String(filters.companyId)))
    .map((item) => ({
      value: String(item.id),
      label: `${item.kode || '-'} - ${item.nama || 'Principal'}`
    }))
);

const filteredRows = computed(() => {
  const query = filters.search.trim().toLowerCase();
  return stockRows.value.filter((item) => {
    const matchSearch =
      !query ||
      [item.kode_sku, item.nama_produk, item.nama_principal, item.nama_cabang, item.nama_perusahaan]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));

    return matchSearch;
  });
});

const summary = computed(() => {
  const rows = filteredRows.value;
  return {
    sku: rows.length,
    total: rows.reduce((total, item) => total + Number(item.jumlah_total || 0), 0),
    ready: rows.reduce((total, item) => total + Number(item.stok_efektif || 0), 0),
    rackReady: rows.reduce((total, item) => total + Number(item.jumlah_rak_tetap || 0), 0),
    titipan: rows.reduce((total, item) => total + Number(item.jumlah_titipan || 0), 0),
    good: rows.reduce((total, item) => total + Number(item.jumlah_good || 0), 0),
    bad: rows.reduce((total, item) => total + Number(item.jumlah_bad || 0), 0),
    incoming: rows.reduce((total, item) => total + Number(item.jumlah_in_transit || 0), 0)
  };
});

const columns = [
  { key: 'nama_perusahaan', label: 'Perusahaan' },
  { key: 'nama_cabang', label: 'Cabang' },
  { key: 'nama_principal', label: 'Principal' },
  { key: 'kode_sku', label: 'Kode SKU' },
  { key: 'nama_produk', label: 'Nama Produk' },
  { key: 'jumlah_total', label: 'Total Stok (PCS)' },
  { key: 'stok_efektif', label: 'Stok Efektif (PCS)' },
  { key: 'stok_wms', label: 'Stok WMS (PCS)' },
  { key: 'jumlah_good', label: 'Good (PCS)' },
  { key: 'jumlah_bad', label: 'Bad (PCS)' },
  { key: 'jumlah_in_transit', label: 'In Transit (PCS)' },
  { key: 'last_update', label: 'Last Update' }
];

function numberLabel(value) {
  return Number(value || 0).toLocaleString('id-ID');
}

function syncBranchFromCompany() {
  if (!filters.companyId) {
    if (canAccessAllBranches.value) filters.branchId = '';
    filters.principalId = '';
    return;
  }

  if (filters.branchId && !companyIdsForBranch(filters.branchId).includes(String(filters.companyId))) {
    filters.branchId = '';
    filters.principalId = '';
  }
}

function syncPrincipalFromCompany() {
  if (filters.principalId && !principalOptions.value.some((item) => String(item.value) === String(filters.principalId))) {
    filters.principalId = '';
  }
}

async function loadMasterData() {
  const [branchResponse, companyResponse, principalResponse] = await Promise.all([getBranches(), getCompanies(), getPrincipals()]);
  branchRows.value = normalizeList(unwrapResponse(branchResponse));
  companyRows.value = normalizeList(unwrapResponse(companyResponse));
  principalRows.value = normalizeList(unwrapResponse(principalResponse));

  if (!filters.companyId && isCompanyScopeLocked(auth) && fallbackCompanyId.value) {
    filters.companyId = String(fallbackCompanyId.value);
  }
  if (isBranchScopeLocked(auth) && fallbackBranchId.value) {
    filters.branchId = String(fallbackBranchId.value);
  }
  syncBranchFromCompany();
  syncPrincipalFromCompany();
}

async function loadReport(background = false) {
  background = background === true;
  const refreshIsCurrent = loadReportRefresh(background, []);
  if (!background) errorMessage.value = '';
  if (!background) feedback.value = '';
  if (!background) loading.value = true;
  try {
    const response = await getStockReport({
      id_cabang: filters.branchId || undefined,
      id_perusahaan: filters.companyId || undefined,
      id_principal: filters.principalId || undefined,
      all_branches: canAccessAllBranches.value && !filters.branchId ? 'true' : undefined
    });
    if (background && !refreshIsCurrent()) return;
    stockRows.value = normalizeList(unwrapResponse(response)).map((row) => ({
      ...row,
      stok_efektif: Number(row.stok_efektif ?? row.jumlah_ready ?? 0),
      stok_wms: Number(row.stok_wms ?? row.jumlah_good ?? 0),
      jumlah_total: Number(row.jumlah_total ?? (Number(row.jumlah_good || 0) + Number(row.jumlah_bad || 0))),
      jumlah_in_transit: Number(row.jumlah_in_transit ?? row.jumlah_incoming ?? 0),
      last_update: [row.tanggal_update, row.waktu_update].filter(Boolean).join(' ') || '-'
    }));
    feedback.value = `Laporan stock berhasil dimuat: ${stockRows.value.length.toLocaleString('id-ID')} baris.`;
  } catch (error) {
    if (background) return;
    errorMessage.value = normalizeError(error, 'Laporan stock belum bisa dimuat.');
  } finally {
    if (!background) loading.value = false;
  }
}

function resetFilters() {
  filters.companyId = isCompanyScopeLocked(auth) && fallbackCompanyId.value ? String(fallbackCompanyId.value) : '';
  filters.branchId = isBranchScopeLocked(auth) && fallbackBranchId.value ? String(fallbackBranchId.value) : '';
  filters.principalId = '';
  filters.search = '';
  syncBranchFromCompany();
  loadReport();
}

function exportReport() {
  if (!may('export')) return;
  exportRowsToCsv(
    `laporan-stock-${toLocalDateInputValue()}.csv`,
    columns.map(({ label, key }) => ({ label, key })),
    filteredRows.value
  );
}

watch(
  () => filters.companyId,
  (companyId, previousCompanyId) => {
    if (String(companyId || '') === String(previousCompanyId || '')) return;
    syncBranchFromCompany();
    syncPrincipalFromCompany();
  }
);

watch(
  () => filters.branchId,
  () => {
    syncPrincipalFromCompany();
  }
);

onMounted(async () => {
  await loadMasterData();
  await loadReport();
});
</script>

<template>
  <div class="space-y-5">
    <PageHeader
      title="Laporan Stok Gudang"
      description="Total stok = Good + Bad. Titipan yang sudah dikonfirmasi termasuk Good, Stok WMS, dan Stok Efektif. Stok Efektif dikurangi reservasi SO saat approval; Good/WMS berkurang saat Selesai Picking, atau saat approval Canvas/Transfer. Scan parsial mengunci lot tanpa mengurangi stok fisik. In Transit mencakup barang yang sudah keluar tetapi belum diterima. Semua jumlah dalam PCS."
    />

    <section class="panel p-4">
      <div class="grid gap-4 lg:grid-cols-4">
        <AppSearchSelect
          v-model="filters.companyId"
          label="Perusahaan"
          :options="companyOptions"
          :disabled="isCompanyScopeLocked(auth)"
          empty-text="Perusahaan belum tersedia."
        />
        <AppSearchSelect
          v-model="filters.branchId"
          label="Cabang"
          placeholder="Pilih cabang"
          :options="branchOptions"
          :disabled="!filters.companyId || (isBranchScopeLocked(auth))"
          empty-text="Pilih perusahaan terlebih dahulu."
        />
        <AppSearchSelect
          v-model="filters.principalId"
          label="Principal"
          :placeholder="filters.companyId ? 'Semua principal' : 'Pilih perusahaan dulu'"
          :options="principalOptions"
          :disabled="!filters.companyId"
          empty-text="Principal belum tersedia."
        />
        <label class="block">
          <span class="mb-1 block text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Cari</span>
          <input
            v-model="filters.search"
            class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            placeholder="SKU, produk, principal"
          />
        </label>
      </div>
      <div class="mt-4 flex flex-wrap gap-2">
        <button class="btn-primary" type="button" :disabled="loading" @click="loadReport">
          {{ loading ? 'Memuat...' : 'Terapkan' }}
        </button>
        <button class="btn-secondary" type="button" @click="resetFilters">Reset</button>
        <button v-if="may('export')" class="btn-secondary" type="button" :disabled="!filteredRows.length" @click="exportReport">
          Export CSV
        </button>
      </div>
      <p v-if="feedback" class="mt-3 text-sm text-emerald-300">{{ feedback }}</p>
      <p v-if="errorMessage" class="mt-3 text-sm text-rose-300">{{ errorMessage }}</p>
    </section>

    <section class="grid gap-4 md:grid-cols-3 xl:grid-cols-7">
      <div class="panel p-4">
        <p class="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">Total SKU</p>
        <p class="mt-3 text-2xl font-black text-slate-900 dark:text-white">{{ numberLabel(summary.sku) }}</p>
      </div>
      <div class="panel p-4">
        <p class="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">Stok Efektif</p>
        <p class="mt-3 text-2xl font-black text-emerald-700 dark:text-emerald-300">{{ numberLabel(summary.ready) }}</p>
        <p class="mt-1 text-xs text-slate-500">Stok transaksi cabang</p>
      </div>
      <div class="panel p-4">
        <p class="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">Total Stok</p>
        <p class="mt-3 text-2xl font-black text-cyan-700 dark:text-cyan-300">{{ numberLabel(summary.total) }}</p>
        <p class="mt-1 text-xs text-slate-500">Good (termasuk Titipan terkonfirmasi) + Bad</p>
      </div>
      <div class="panel p-4">
        <p class="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">Rak Titipan</p>
        <p class="mt-3 text-2xl font-black text-violet-700 dark:text-violet-300">{{ numberLabel(summary.titipan) }}</p>
        <p class="mt-1 text-xs text-slate-500">Belum siap picking</p>
      </div>
      <div class="panel p-4">
        <p class="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">Good</p>
        <p class="mt-3 text-2xl font-black text-sky-700 dark:text-sky-300">{{ numberLabel(summary.good) }}</p>
      </div>
      <div class="panel p-4">
        <p class="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">Bad</p>
        <p class="mt-3 text-2xl font-black text-rose-700 dark:text-rose-300">{{ numberLabel(summary.bad) }}</p>
      </div>
      <div class="panel p-4">
        <p class="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">In Transit</p>
        <p class="mt-3 text-2xl font-black text-amber-700 dark:text-amber-300">{{ numberLabel(summary.incoming) }}</p>
        <p class="mt-1 text-xs text-slate-500">PO/transfer, loading driver, dan canvas</p>
      </div>
    </section>

    <section class="space-y-3">
      <div>
        <h2 class="text-xl font-black text-slate-900 dark:text-white">Daftar Stock Cabang</h2>
        <p class="text-sm text-slate-400">Tampil {{ filteredRows.length.toLocaleString('id-ID') }} dari {{ stockRows.length.toLocaleString('id-ID') }} baris.</p>
      </div>
      <AppTable
        :columns="columns"
        :rows="filteredRows"
        :loading="loading"
        row-key="id"
        empty-message="Belum ada data stock untuk filter ini."
      />
    </section>
  </div>
</template>
