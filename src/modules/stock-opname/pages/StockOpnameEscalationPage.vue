<script setup>
import { hasActiveRoleAction as hasMenuAction } from '@/utils/permissionAccess';
import { isCompanyScopeLocked, isBranchScopeLocked } from '@/utils/businessFilterScope';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { getBranches, getCompanies, getPrincipals } from '@/api/master';
import { closeEscalatedStockOpname, getStockOpnameDetail, getStockOpnameList } from '@/api/stockOpname';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { exportRowsToCsv } from '@/utils/exportCsv';
import { toLocalDateInputValue } from '@/utils/date';
import { useAuthStore } from '@/stores/auth';
import { getLoginBranchId, getLoginCompanyId, getRowBranchIds, getRowCompanyId, isSuperUser } from '@/utils/accessScope';
import { getBranchOptionsForCompany, getCompanyOptionsForScope } from '@/utils/filterScope';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import BadStockPanel from '@/modules/wms/components/BadStockPanel.vue';
import OpnamePalletReview from '../components/OpnamePalletReview.vue';
import OpnameWmsSummary from '../components/OpnameWmsSummary.vue';
const palletReview=ref(null),counterRole=ref(''),reviewNote=ref(''),palletReady=ref(false),badState=ref({ready:false,reason:'Memuat hasil BAD…'});
import { buildStockOpnameDetailPayload, normalizeStockOpnameDetail } from '../detailQuantities';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadEscalationsRefresh = useActiveListRefresh(loadEscalations, { scope: () => [filters], enabled: () => !selectedRow.value });


const auth = useAuthStore();
const may = (action) => hasMenuAction(auth, 'm.operasional.eo', action, 'stock-opname');
const filters = reactive({
  branchId: '',
  companyId: '',
  principalId: '',
  date: '',
  search: ''
});

const branchRows = ref([]);
const companyRows = ref([]);
const principalRows = ref([]);
const escalationRows = ref([]);
const selectedRow = ref(null);
const detailRows = ref([]);
const loading = ref(false);
const detailLoading = ref(false);
const actionLoading = ref(false);
const feedback = ref('');
const errorMessage = ref('');
const detailModalOpen = ref(false);

const fallbackBranchId = computed(() => getLoginBranchId(auth.user));
const fallbackCompanyId = computed(() => getLoginCompanyId(auth.user));
const canAccessAllBranches = computed(() => isSuperUser(auth));
const canUseLoginScope = computed(() => !canAccessAllBranches.value);

function normalizeStockOpnameRows(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.pages?.result)) return payload.pages.result;
  if (Array.isArray(payload?.data?.pages?.result)) return payload.data.pages.result;
  if (Array.isArray(payload?.result)) return payload.result;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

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
    .filter((item) => filters.companyId && String(item.id_perusahaan || item.company_id || '') === String(filters.companyId))
    .map((item) => ({
      value: String(item.id),
      label: `${item.kode || '-'} - ${item.nama || 'Principal'}`
    }))
);

const filteredEscalations = computed(() => {
  const query = filters.search.trim().toLowerCase();
  return escalationRows.value.filter((item) => {
    const matchSearch =
      !query ||
      [item.kode_so, item.nama_principal, item.nama_cabang, item.ket_so, item.status_so]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    return matchSearch;
  });
});

const selectedSummary = computed(() => {
  const detail = detailRows.value[0] || {};
  const row = selectedRow.value || {};
  return {
    kode: row.kode_so || detail.kode_so || '-',
    tanggal: row.tanggal_so || detail.tanggal_so || '-',
    cabang: row.nama_cabang || detail.nama_cabang || '-',
    perusahaan: row.nama_perusahaan || detail.nama_perusahaan || '-',
    principal: row.nama_principal || detail.nama_principal || '-',
    produk: detailRows.value.length,
    status: row.status_so || detail.status_so || '-',
    catatan: row.ket_so || detail.ket_so || '-'
  };
});

const totalNominal = computed(() => detailRows.value.reduce((total, item) => total + Number(item.subtotal || 0), 0));
const hasVariance=computed(()=>detailRows.value.some(row=>Number(row.selisih)!==0));
const isEscalation=computed(()=>String(selectedRow.value?.status_so||'').toLowerCase()==='eskalasi');
const totalSelisih = computed(() => detailRows.value.reduce((total, item) => total + Number(item.subtotal_selisih || 0), 0));

const tableColumns = [
  { key: 'kode_so', label: 'Kode SO' },
  { key: 'tanggal_so', label: 'Tanggal' },
  { key: 'nama_cabang', label: 'Cabang' },
  { key: 'nama_perusahaan', label: 'Perusahaan' },
  { key: 'nama_principal', label: 'Principal' },
  { key: 'produk_count', label: 'Produk' },
  {
    key: 'total',
    label: 'Total',
    render: (row) => formatCurrency(row.total)
  },
  { key: 'ket_so', label: 'Keterangan' }
];

function formatCurrency(value) {
  return `Rp ${Number(value || 0).toLocaleString('id-ID')}`;
}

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

function buildDetailPayload() {
  return buildStockOpnameDetailPayload(detailRows.value);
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

async function loadEscalations(background = false) {
  background = background === true;
  const refreshIsCurrent = loadEscalationsRefresh(background, []);
  if (!background) loading.value = true;
  if (!background) errorMessage.value = '';
  if (!background) feedback.value = '';
  try {
    const response = await getStockOpnameList({
      'no-paginate': 'true',
      order: 'desc',
      field: 'tanggal_so',
      status_so: 'eskalasi',
      id_cabang: filters.branchId || (isBranchScopeLocked(auth) ? fallbackBranchId.value : undefined),
      id_perusahaan: filters.companyId || undefined,
      id_principal: filters.principalId || undefined,
      tanggal_so: filters.date || undefined
    });
    if (background && !refreshIsCurrent()) return;
    escalationRows.value = normalizeStockOpnameRows(unwrapResponse(response));
    if (selectedRow.value && !escalationRows.value.some((item) => String(item.id_stock_opname || item.id) === String(selectedRow.value.id_stock_opname || selectedRow.value.id))) {
      selectedRow.value = null;
      detailRows.value = [];
    }
  } catch (error) {
    if (background) return;
    errorMessage.value = normalizeError(error, 'List eskalasi belum bisa dimuat.');
  } finally {
    if (!background) loading.value = false;
  }
}

async function selectRow(row) {
  selectedRow.value = row;
  counterRole.value='';reviewNote.value='';palletReady.value=false;badState.value={ready:false,reason:'Memuat hasil BAD…'};
  detailRows.value = [];
  detailModalOpen.value = true;
  detailLoading.value = true;
  errorMessage.value = '';
  feedback.value = '';
  try {
    const response = await getStockOpnameDetail(row.id_stock_opname || row.id);
    const details = normalizeList(unwrapResponse(response));
    detailRows.value = details.map(normalizeStockOpnameDetail);
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Detail eskalasi belum bisa dimuat.');
  } finally {
    detailLoading.value = false;
  }
}

function closeDetailModal() {
  detailModalOpen.value = false;
}

function clearSelectedEscalation() {
  detailModalOpen.value = false;
  selectedRow.value = null;
  detailRows.value = [];
}

function onDocumentStatus(status){if(status&&selectedRow.value)selectedRow.value={...selectedRow.value,status_so:status};}
async function reloadBadDetail(){
  const response=await getStockOpnameDetail(selectedRow.value.id_stock_opname||selectedRow.value.id);
  detailRows.value=normalizeList(unwrapResponse(response)).map(normalizeStockOpnameDetail);
  await palletReview.value?.refresh();
}
async function closeEscalation() {
  if (!may('approve')) return;
  if(actionLoading.value)return;
  if(!isEscalation.value||!palletReady.value||!badState.value.ready||detailLoading.value){errorMessage.value=badState.value.reason||'Lengkapi persyaratan verifikasi sebelum menyelesaikan eskalasi.';return;}
  if (!selectedRow.value || !detailRows.value.length) {
    errorMessage.value = 'Pilih eskalasi stok opname terlebih dahulu.';
    return;
  }

  const approved = window.confirm(`Selesaikan eskalasi ${selectedSummary.value.kode}? Penyesuaian stok dan jurnal akan diproses sekali.`);
  if (!approved) return;

  actionLoading.value = true;
  errorMessage.value = '';
  feedback.value = '';
  try {
    const response = await closeEscalatedStockOpname({
      counter_role:counterRole.value,
      keterangan:reviewNote.value,
      pallet_counts:palletReview.value?.payload()||[],
      id_stock_opname: selectedRow.value.id_stock_opname || selectedRow.value.id,
      id_user: auth.user?.id,
      id_cabang: selectedRow.value.id_cabang || auth.user?.id_cabang,
      id_perusahaan: selectedRow.value.id_perusahaan || auth.user?.id_perusahaan,
      total: totalNominal.value,
      total_selisih: totalSelisih.value,
      data_produks: buildDetailPayload()
    });
    const result=unwrapResponse(response);
    const unverifiedPcs=(Array.isArray(result?.fifo_stock)?result.fifo_stock:[])
      .flatMap(row=>Array.isArray(row.unverified_surplus)?row.unverified_surplus:[])
      .reduce((total,row)=>total+Number(row.quantity_pcs||0),0);
    const message = unverifiedPcs
      ? `Eskalasi ${selectedSummary.value.kode} ditutup. ${unverifiedPcs.toLocaleString('id-ID')} PCS surplus ditampung sebagai belum tervalidasi dan tidak masuk stok jual atau jurnal.`
      : `Eskalasi ${selectedSummary.value.kode} berhasil ditutup.`;
    selectedRow.value = null;
    detailRows.value = [];
    detailModalOpen.value = false;
    await loadEscalations();
    feedback.value = message;
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Close eskalasi gagal.');
  } finally {
    actionLoading.value = false;
  }
}

function resetFilters() {
  filters.companyId = isCompanyScopeLocked(auth) && fallbackCompanyId.value ? String(fallbackCompanyId.value) : '';
  filters.branchId = isBranchScopeLocked(auth) && fallbackBranchId.value ? String(fallbackBranchId.value) : '';
  filters.principalId = '';
  filters.date = '';
  filters.search = '';
  syncBranchFromCompany();
  loadEscalations();
}

function exportEscalations() {
  if (!may('export')) return;
  exportRowsToCsv(
    `eskalasi-stock-opname-${toLocalDateInputValue()}.csv`,
    [
      { label: 'Kode SO', key: 'kode_so' },
      { label: 'Tanggal', key: 'tanggal_so' },
      { label: 'Cabang', key: 'nama_cabang' },
      { label: 'Perusahaan', key: 'nama_perusahaan' },
      { label: 'Principal', key: 'nama_principal' },
      { label: 'Produk', key: 'produk_count' },
      { label: 'Total', key: 'total' },
      { label: 'Keterangan', key: 'ket_so' },
      { label: 'Status', key: 'status_so' }
    ],
    filteredEscalations.value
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
  await loadEscalations();
});
</script>

<template>
  <div class="space-y-5">
    <PageHeader
      title="Eskalasi Stok Opname"
      description="Tinjau hasil WMS, selesaikan selisih, lalu konfirmasikan satu kali."
    />

    <section class="panel p-4">
      <div class="grid gap-4 lg:grid-cols-5">
        <AppSearchSelect v-model="filters.companyId" label="Perusahaan" placeholder="Pilih perusahaan" :options="companyOptions" :disabled="isCompanyScopeLocked(auth)" empty-text="Perusahaan belum tersedia." />
        <AppSearchSelect v-model="filters.branchId" label="Cabang" placeholder="Pilih cabang" :options="branchOptions" :disabled="!filters.companyId || (isBranchScopeLocked(auth))" empty-text="Pilih perusahaan terlebih dahulu." />
        <AppSearchSelect v-model="filters.principalId" label="Principal" :placeholder="filters.companyId ? 'Semua principal' : 'Pilih perusahaan dulu'" :options="principalOptions" :disabled="!filters.companyId" />
        <label class="block">
          <span class="mb-1 block text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Tanggal</span>
          <input v-model="filters.date" type="date" class="input" />
        </label>
        <label class="block">
          <span class="mb-1 block text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Cari</span>
          <input v-model="filters.search" class="input" placeholder="Kode SO, principal, catatan" />
        </label>
      </div>
      <div class="mt-4 flex flex-wrap gap-2">
        <button class="btn-primary" type="button" :disabled="loading" @click="loadEscalations">{{ loading ? 'Memuat...' : 'Cari Data' }}</button>
        <button class="btn-secondary" type="button" @click="resetFilters">Reset</button>
        <button v-if="may('export')" class="btn-secondary" type="button" :disabled="!filteredEscalations.length" @click="exportEscalations">Export CSV</button>
      </div>
      <p v-if="feedback" class="mt-3 text-sm text-emerald-300">{{ feedback }}</p>
      <p v-if="errorMessage" class="mt-3 text-sm text-rose-300">{{ errorMessage }}</p>
    </section>

    <section class="space-y-3">
      <div>
        <h2 class="text-xl font-black text-white">List Eskalasi Stok Opname</h2>
        <p class="text-sm text-slate-400">Tampil {{ filteredEscalations.length.toLocaleString('id-ID') }} data eskalasi. Klik baris untuk membuka detail.</p>
      </div>
      <AppTable
        :rows="filteredEscalations"
        :columns="tableColumns"
        :loading="loading"
        row-key="id_stock_opname"
        clickable-rows
        :selected-key="selectedRow?.id_stock_opname || selectedRow?.id || ''"
        empty-message="Belum ada stok opname dengan status eskalasi."
        @row-click="selectRow"
      />
    </section>

    <AppModal
      :open="detailModalOpen"
      title="Detail Eskalasi Stok Opname"
      description="Hasil WMS otomatis; isi koreksi pallet hanya jika diperlukan."
      size="7xl"
      @close="closeDetailModal"
    >
      <div v-if="!selectedRow" class="rounded-2xl border border-slate-800 bg-slate-950 p-4 text-sm text-slate-400">
        Pilih baris eskalasi untuk menampilkan detail produk.
      </div>

      <div v-else class="space-y-4">
          <p v-if="errorMessage" role="alert" class="workflow-notice workflow-notice-error">{{errorMessage}}</p>
          <section v-if="detailRows.some(row=>Number(row.unverified_surplus_pcs)>0)" class="workflow-notice workflow-notice-warning" role="status">
            <p class="font-semibold">Surplus belum tervalidasi — tidak tersedia untuk penjualan dan belum dijurnal.</p>
            <ul class="mt-2 list-disc pl-5">
              <li v-for="row in detailRows.filter(item=>Number(item.unverified_surplus_pcs)>0)" :key="row.id_produk">
                {{row.kode_sku}} · {{row.nama_produk}}: {{Number(row.unverified_surplus_pcs).toLocaleString('id-ID')}} PCS
                <span v-for="lot in row.unverified_surplus_details||[]" :key="[lot.kode_rak,lot.batch_number,lot.expired_date].join(':')">
                  — {{lot.kode_rak}}, batch {{lot.batch_number||'-'}}, expired {{String(lot.expired_date||'-').slice(0,10)}}
                </span>
              </li>
            </ul>
          </section>
          <OpnameWmsSummary :rows="detailRows" :loading="detailLoading" />
          <details class="workflow-ui workflow-card text-sm"><summary class="cursor-pointer font-semibold">Informasi pelaksanaan & nilai opname</summary>
            <div class="mt-3 space-y-2"><p>{{selectedSummary.kode}} · {{selectedSummary.principal}} · {{selectedSummary.status}}</p><p>Nilai opname: {{formatCurrency(totalNominal)}} · Nilai selisih: {{formatCurrency(totalSelisih)}}</p></div>
          </details>
          <details class="workflow-ui workflow-card" :open="badState.hasStock||(!badState.ready&&isEscalation)"><summary class="cursor-pointer font-semibold">Stok BAD terpisah · {{badState.ready?'sudah diperiksa / tidak ada saldo':badState.reason}}</summary>
            <BadStockPanel v-if="detailModalOpen" class="mt-3" :opname-id="selectedRow.id_stock_opname||selectedRow.id" :readonly="!isEscalation" @state="badState=$event" @saved="reloadBadDetail" />
          </details>
          <OpnamePalletReview v-if="detailModalOpen&&isEscalation" ref="palletReview" v-model:counter-role="counterRole" v-model:note="reviewNote" :requires-account="hasVariance" :summary-ready="!!detailRows.length&&!detailLoading" :opname-id="selectedRow.id_stock_opname||selectedRow.id" @ready="palletReady=$event" @document-status="onDocumentStatus" />
          <p v-if="!isEscalation" role="status" class="workflow-ui workflow-card">Dokumen tidak lagi berstatus eskalasi. Hasil hanya ditampilkan; tidak diproses ulang.</p>
      </div>

      <template #footer>
        <div class="flex flex-wrap justify-end gap-2">
          <p v-if="isEscalation&&(!palletReady||!badState.ready)" class="workflow-caption w-full">Lengkapi verifikasi di atas sebelum menyelesaikan.</p>
          <button class="workflow-btn" type="button" @click="clearSelectedEscalation">Tutup</button>
          <button v-if="may('approve')" class="btn-primary disabled:cursor-not-allowed disabled:opacity-50" type="button" :disabled="actionLoading || detailLoading || !detailRows.length || !isEscalation || !palletReady || !badState.ready" @click="closeEscalation">
            {{ actionLoading ? 'Menyelesaikan…' : 'Selesaikan Eskalasi' }}
          </button>
        </div>
      </template>
    </AppModal>
  </div>
</template>
