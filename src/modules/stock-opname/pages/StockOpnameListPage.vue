<script setup>
import { hasActiveRoleAction as hasMenuAction } from '@/utils/permissionAccess';
import { isCompanyScopeLocked, isBranchScopeLocked } from '@/utils/businessFilterScope';
import { computed, onMounted, reactive, ref } from 'vue';
import {
  acceptStockOpname,
  closeEscalatedStockOpname,
  escalateStockOpname,
  getStockOpnameDetail,
  getStockOpnameList,
  rejectStockOpname
} from '@/api/stockOpname';
import { getBranches, getCompanies, getPrincipals } from '@/api/master';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { exportRowsToCsv } from '@/utils/exportCsv';
import { toLocalDateInputValue } from '@/utils/date';
import { useAuthStore } from '@/stores/auth';
import { useRemoteCollection } from '@/composables/useRemoteCollection';
import { getLoginBranchId, getLoginCompanyId, getRowBranchIds, getRowCompanyId, isSuperUser } from '@/utils/accessScope';
import { getBranchOptionsForCompany, getCompanyOptionsForScope } from '@/utils/filterScope';
import AppFilterBar from '@/shared/components/AppFilterBar.vue';
import AppFormField from '@/shared/components/AppFormField.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import BadStockPanel from '@/modules/wms/components/BadStockPanel.vue';
import OpnamePalletReview from '../components/OpnamePalletReview.vue';
import OpnameWmsSummary from '../components/OpnameWmsSummary.vue';
import { buildStockOpnameDetailPayload, normalizeStockOpnameDetail } from '../detailQuantities';

const actionForm = reactive({ id_stock_opname: '', keterangan: '', counter_role: '' });
const palletReview=ref(null),palletReady=ref(false),badState=ref({ready:false,reason:'Memuat hasil BAD…'});
const hasVariance=computed(()=>detailRows.value.some(row=>Number(row.selisih)!==0));
const auth = useAuthStore();
const may = (action) => hasMenuAction(auth, 'm.operasional.so', action, 'stock-opname');
const filters = reactive({
  branchId: '',
  companyId: '',
  principalId: '',
  search: ''
});
const feedback = ref('');
const errorMessage = ref('');
const branchRows = ref([]);
const companyRows = ref([]);
const principalRows = ref([]);
const { items, loading, error: loadError, load } = useRemoteCollection((params) => getStockOpnameList(params), {
  transform: normalizeStockOpnameRows,
  errorMessage: 'Daftar stok opname belum bisa dimuat.'
});

const selectedRow = ref(null);
const detailRows = ref([]);
const detailLoading = ref(false);
const detailOpen = ref(false);
const actionLoading = ref('');
const fallbackBranchId = computed(() => getLoginBranchId(auth.user));
const canAccessAllBranches = computed(() => isSuperUser(auth));

const totalOpname = computed(() =>
  detailRows.value.reduce((total, item) => total + Number(item.subtotal || 0), 0)
);

const totalSelisih = computed(() =>
  detailRows.value.reduce((total, item) => total + Number(item.subtotal_selisih || 0), 0)
);

const detailTableRows = computed(() =>
  detailRows.value.map((item) => ({
    ...item,
    selisih_label: Number(item.selisih || 0),
    subtotal_label: item.subtotal !== null && item.subtotal !== undefined ? `Rp ${Number(item.subtotal).toLocaleString('id-ID')}` : '-',
    subtotal_selisih_label:
      item.subtotal_selisih !== null && item.subtotal_selisih !== undefined
        ? `Rp ${Number(item.subtotal_selisih).toLocaleString('id-ID')}`
        : '-'
  }))
);

const selectedStatus = computed(() =>
  String(selectedRow.value?.status_so || selectedRow.value?.status || '').toLowerCase()
);

const finalStatuses = ['completed', 'done', 'rejected', 'eskalasi closed'];
const isFinalStatus = computed(() => selectedRow.value && finalStatuses.includes(selectedStatus.value));
const reviewStatuses = ['under review', 'under_review', 'review'];
const canApproveReject = computed(() => selectedRow.value && reviewStatuses.includes(selectedStatus.value));
const canEscalate = computed(() => selectedRow.value && reviewStatuses.includes(selectedStatus.value));
const canCloseEscalation = computed(() => selectedRow.value && selectedStatus.value === 'eskalasi');
const fallbackCompanyId = computed(() => getLoginCompanyId(auth.user));
const canUseLoginScope = computed(() => !canAccessAllBranches.value);

function companyIdsForBranch(branchId) {
  if (!branchId) return [];

  const ids = new Set();
  const branch = branchRows.value.find((item) => String(item.id) === String(branchId));
  const branchCompanyId = getRowCompanyId(branch);

  if (branchCompanyId) ids.add(String(branchCompanyId));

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

const filteredItems = computed(() => {
  const query = filters.search.trim().toLowerCase();
  return items.value.filter((item) => {
    const matchBranch = !filters.branchId || String(item.id_cabang || item.cabang_id || '') === String(filters.branchId);
    const matchPrincipal = !filters.principalId || String(item.id_principal || item.principal_id || '') === String(filters.principalId);
    const matchSearch =
      !query ||
      [
        item.id_stock_opname,
        item.kode_so,
        item.no_so,
        item.nama_cabang,
        item.nama_principal,
        item.status_so,
        item.ket_so,
        item.keterangan
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));

    return matchBranch && matchPrincipal && matchSearch;
  });
});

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
  if (filters.principalId && !principalOptions.value.some((item) => item.value === String(filters.principalId))) {
    filters.principalId = '';
  }
}

function loadStockOpnames() {
  return load({
    'no-paginate': 'true',
    order: 'desc',
    field: 'id_stock_opname',
    id_cabang: filters.branchId || (isBranchScopeLocked(auth) ? fallbackBranchId.value : undefined),
    id_perusahaan: filters.companyId || undefined,
    id_principal: filters.principalId || undefined
  });
}

function exportStockOpnames() {
  if (!may('export')) return;
  exportRowsToCsv(
    `stock-opname-${toLocalDateInputValue()}.csv`,
    [
      { label: 'ID', value: (row) => row.id_stock_opname || row.id || '-' },
      { label: 'Tanggal Dibuat', value: (row) => row.tanggal_so || row.tanggal || row.created_at || '-' },
      { label: 'Tanggal Pelaksanaan', value: (row) => row.tanggal_pelaksanaan || '-' },
      { label: 'Cabang', value: (row) => row.nama_cabang || row.cabang || row.branch_name || '-' },
      { label: 'Principal', value: (row) => row.nama_principal || row.principal || '-' },
      { label: 'Status', value: (row) => row.status_so || row.status || row.status_stock_opname || row.keterangan_status || '-' },
      { label: 'Catatan', value: (row) => row.ket_so || row.keterangan || row.catatan || '-' }
    ],
    filteredItems.value
  );
}

function exportStockOpnameDetail() {
  if (!may('export')) return;
  exportRowsToCsv(
    `stock-opname-detail-${actionForm.id_stock_opname || 'data'}.csv`,
    [
      { label: 'SKU', key: 'kode_sku' },
      { label: 'Produk', key: 'nama_produk' },
      { label: 'Stok Sistem', key: 'stok_sistem' },
      { label: selectedStatus.value === 'scheduled' ? 'Jumlah Draf ERP' : 'Stok Fisik', key: 'stok_fisik' },
      { label: 'Good', key: 'good_stock' },
      { label: 'Bad', key: 'bad_stock' },
      { label: 'Selisih', key: 'selisih' },
      { label: 'Subtotal', key: 'subtotal' },
      { label: 'Nilai Selisih', key: 'subtotal_selisih' }
    ],
    detailTableRows.value
  );
}

function normalizeStockOpnameRows(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }

  if (Array.isArray(payload?.pages)) {
    return payload.pages;
  }

  if (Array.isArray(payload?.pages?.result)) {
    return payload.pages.result;
  }

  if (Array.isArray(payload?.data?.pages)) {
    return payload.data.pages;
  }

  if (Array.isArray(payload?.data?.pages?.result)) {
    return payload.data.pages.result;
  }

  if (Array.isArray(payload?.result)) {
    return payload.result;
  }

  if (Array.isArray(payload?.data)) {
    return payload.data;
  }

  if (Array.isArray(payload?.items)) {
    return payload.items;
  }

  if (Array.isArray(payload?.rows)) {
    return payload.rows;
  }

  return [];
}

const tableColumns = [
  {
    key: 'id_stock_opname',
    label: 'ID',
    render: (row) => row.id_stock_opname || row.id || '-'
  },
  {
    key: 'tanggal_so',
    label: 'Dibuat',
    render: (row) => row.tanggal_so || row.tanggal || row.created_at || '-'
  },
  {
    key: 'tanggal_pelaksanaan',
    label: 'Pelaksanaan',
    render: (row) => row.tanggal_pelaksanaan || '-'
  },
  {
    key: 'cabang',
    label: 'Cabang',
    render: (row) => row.nama_cabang || row.cabang || row.branch_name || (row.id_cabang ? `Cabang #${row.id_cabang}` : '-')
  },
  {
    key: 'principal',
    label: 'Principal',
    render: (row) => row.nama_principal || row.principal || '-'
  },
  {
    key: 'status',
    label: 'Status',
    render: (row) => row.status_so || row.status || row.status_stock_opname || row.keterangan_status || '-'
  },
  {
    key: 'produk_count',
    label: 'Produk',
    render: (row) => row.produk_count ?? '-'
  },
  {
    key: 'ket_so',
    label: 'Catatan',
    render: (row) => row.ket_so || row.keterangan || row.catatan || '-'
  }
];

const selectedSummary = computed(() => {
  if (!selectedRow.value) {
    return null;
  }

  const row = selectedRow.value;
  return {
    id: row.id_stock_opname || row.id || '-',
    branch: row.nama_cabang || row.cabang || row.branch_name || '-',
    executionDate: row.tanggal_pelaksanaan || '-',
    startedAt: row.started_at || '-',
    finishedAt: row.finished_at || '-',
    status: row.status_so || row.status || row.status_stock_opname || row.keterangan_status || '-',
    note: row.ket_so || row.keterangan || row.catatan || '-'
  };
});

async function selectRow(row) {
  selectedRow.value = row;
  actionForm.id_stock_opname = row?.id_stock_opname || row?.id || '';
  feedback.value = '';
  errorMessage.value = '';
  detailOpen.value = true;
  palletReady.value=false;badState.value={ready:false,reason:'Memuat hasil BAD…'};
  actionForm.counter_role='';actionForm.keterangan='';
  await loadDetail(actionForm.id_stock_opname);
}

function closeDetailModal() {
  detailOpen.value = false;
}

async function loadDetail(id) {
  if (!id) {
    detailRows.value = [];
    return;
  }

  detailLoading.value = true;

  try {
    const response = await getStockOpnameDetail(id);
    detailRows.value = normalizeList(unwrapResponse(response)).map(normalizeStockOpnameDetail);
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Detail stok opname belum bisa dimuat.');
    detailRows.value = [];
  } finally {
    detailLoading.value = false;
  }
}

function buildDetailPayload() {
  return buildStockOpnameDetailPayload(detailRows.value);
}

function onDocumentStatus(status){if(status&&selectedRow.value)selectedRow.value={...selectedRow.value,status_so:status};}
async function reloadBadDetail(){await loadDetail(actionForm.id_stock_opname);await palletReview.value?.refresh();}
async function runAction(type) {
  const required = {accept:'approve', reject:'approve', escalate:'update'};
  if (type === 'close-escalation' ? !hasMenuAction(auth, 'm.operasional.eo', 'approve', 'stock-opname') : !may(required[type] || 'approve')) return;
  if(actionLoading.value)return;
  feedback.value = '';
  errorMessage.value = '';

  if (!actionForm.id_stock_opname) {
    errorMessage.value = 'Pilih data stok opname dari tabel atau isi ID terlebih dahulu.';
    return;
  }
  if(detailLoading.value||!detailRows.value.length){errorMessage.value='Hasil WMS belum tersedia. Muat ulang detail sebelum melanjutkan.';return;}

  if (['accept', 'reject', 'escalate'].includes(type) && !canApproveReject.value) {
    errorMessage.value = 'Approval hanya dapat dilakukan setelah proses WMS selesai dan berstatus under review.';
    return;
  }

  if(type==='accept'&&hasVariance.value){errorMessage.value='Ada selisih fisik. Gunakan Eskalasi untuk memilih penanganan selisih.';return;}
  if(type==='close-escalation'&&(!canCloseEscalation.value||!palletReady.value||!badState.value.ready||detailLoading.value)){
    errorMessage.value=badState.value.reason||'Lengkapi persyaratan pada bagian verifikasi sebelum menyelesaikan eskalasi.';return;
  }
  try {
    actionLoading.value = type;
    if (type === 'accept') {
      await acceptStockOpname({
        ...actionForm,
        id_user: auth.user?.id,
        id_cabang: selectedRow.value?.id_cabang || auth.user?.id_cabang
      });
      feedback.value = 'Stock opname berhasil di-approve.';
    } else if (type === 'reject') {
      await rejectStockOpname({
        ...actionForm,
        id_user: auth.user?.id
      });
      feedback.value = 'Stock opname berhasil ditolak.';
    } else if (type === 'escalate') {
      await escalateStockOpname({
        ...actionForm,
        id_user: auth.user?.id
      });
      feedback.value = 'Stock opname berhasil dinaikkan ke eskalasi.';
    } else if (type === 'close-escalation') {
      await closeEscalatedStockOpname({
        ...actionForm,
        pallet_counts:palletReview.value?.payload()||[],
        id_user: auth.user?.id,
        id_cabang: selectedRow.value?.id_cabang || auth.user?.id_cabang,
        total: totalOpname.value,
        total_selisih: totalSelisih.value,
        data_produks: buildDetailPayload()
      });
      feedback.value = 'Eskalasi stok opname berhasil ditutup.';
    }
    actionForm.keterangan = '';
    if (type === 'escalate') {
      selectedRow.value = {
        ...selectedRow.value,
        status_so: 'eskalasi'
      };
      await loadStockOpnames();
      return;
    }

    selectedRow.value = null;
    detailRows.value = [];
    detailOpen.value = false;
    await loadStockOpnames();
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Aksi stok opname gagal.');
  } finally {
    actionLoading.value = '';
  }
}

async function loadFilterOptions() {
  const [branchResponse, companyResponse, principalResponse] = await Promise.all([
    getBranches(),
    getCompanies(),
    getPrincipals()
  ]);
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

function resetFilters() {
  filters.companyId = isCompanyScopeLocked(auth) && fallbackCompanyId.value ? String(fallbackCompanyId.value) : '';
  filters.branchId = isBranchScopeLocked(auth) && fallbackBranchId.value ? String(fallbackBranchId.value) : '';
  filters.principalId = '';
  filters.search = '';
  selectedRow.value = null;
  detailRows.value = [];
  detailOpen.value = false;
  syncBranchFromCompany();
  loadStockOpnames();
}

function updateFilters(next) {
  const previousBranch = filters.branchId;
  const previousCompany = filters.companyId;
  Object.assign(filters, next);

  if (String(previousCompany || '') !== String(filters.companyId || '')) {
    syncBranchFromCompany();
    filters.principalId = '';
  } else if (String(previousBranch || '') !== String(filters.branchId || '')) {
    filters.principalId = '';
  }

  syncPrincipalFromCompany();
}

onMounted(async () => {
  await loadFilterOptions();
  loadStockOpnames();
});
</script>

<template>
  <div class="space-y-6">
    <PageHeader title="Stok Opname" description="Pantau jadwal dari ERP, pelaksanaan per rak di WMS, lalu verifikasi hasil hitung fisik.">
      <button v-if="may('export')" class="rounded-xl border border-slate-200 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50" @click="exportStockOpnames">
        Export CSV
      </button>
      <button class="rounded-xl border border-slate-200 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50" @click="loadStockOpnames()">
        Refresh daftar
      </button>
    </PageHeader>

    <AppFilterBar
      :model-value="filters"
      :fields="[
        { key: 'companyId', label: 'Perusahaan', type: 'search-select', options: companyOptions, disabled: isCompanyScopeLocked(auth) },
        { key: 'branchId', label: 'Cabang', type: 'search-select', options: branchOptions, disabled: !filters.companyId || (isBranchScopeLocked(auth)) },
        { key: 'principalId', label: 'Principal', type: 'search-select', options: principalOptions, disabled: !filters.companyId },
        { key: 'search', label: 'Cari', placeholder: 'Kode, cabang, principal, status' }
      ]"
      @update:model-value="updateFilters"
      @submit="loadStockOpnames"
      @reset="resetFilters"
    />

    <div class="space-y-4">
      <div v-if="loadError" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
        {{ loadError }}
      </div>
      <div v-if="feedback" class="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
        {{ feedback }}
      </div>
      <div v-if="errorMessage" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
        {{ errorMessage }}
      </div>

      <AppTable
        :rows="filteredItems"
        :columns="tableColumns"
        :loading="loading"
        :clickable-rows="true"
        empty-message="Belum ada data stok opname yang bisa ditampilkan."
        @row-click="selectRow"
      />
    </div>

    <AppModal
      :open="detailOpen"
      :title="selectedSummary ? `Detail stok opname #${selectedSummary.id}` : 'Detail stok opname'"
      :description="selectedSummary ? `${selectedSummary.branch} | ${selectedSummary.status}` : 'Detail produk dan aksi approval stok opname.'"
      size="7xl"
      @close="closeDetailModal"
    >
      <section>
        <p v-if="errorMessage" role="alert" class="workflow-notice workflow-notice-error mb-4">{{errorMessage}}</p>
        <OpnameWmsSummary :rows="detailRows" :loading="detailLoading" :draft="selectedStatus === 'scheduled'">
          <template #actions><button v-if="may('export')" type="button" class="workflow-btn" :disabled="!detailRows.length" @click="exportStockOpnameDetail">Export Detail</button></template>
        </OpnameWmsSummary>
        <details class="workflow-ui workflow-card mt-4 text-sm"><summary class="cursor-pointer font-semibold">Informasi pelaksanaan & nilai opname</summary>
          <div v-if="selectedSummary" class="mt-3 space-y-2"><p>Dokumen #{{selectedSummary.id}} · {{selectedSummary.branch}} · {{selectedSummary.status}}</p>
            <p>Tanggal pelaksanaan: {{selectedSummary.executionDate}} · Catatan: {{selectedSummary.note}}</p>
            <p>Nilai opname: Rp {{Number(totalOpname).toLocaleString('id-ID')}} · Nilai selisih: Rp {{Number(totalSelisih).toLocaleString('id-ID')}}</p>
          </div>
        </details>
        <details class="workflow-ui workflow-card mt-4" :open="badState.hasStock||(!badState.ready&&!isFinalStatus)"><summary class="cursor-pointer font-semibold">Stok BAD terpisah · {{badState.ready?'sudah diperiksa / tidak ada saldo':badState.reason}}</summary>
          <BadStockPanel v-if="detailOpen&&actionForm.id_stock_opname" class="mt-3" :opname-id="actionForm.id_stock_opname" :readonly="isFinalStatus" @state="badState=$event" @saved="reloadBadDetail" />
        </details>
        <OpnamePalletReview v-if="canCloseEscalation" ref="palletReview" class="mt-4" v-model:counter-role="actionForm.counter_role" v-model:note="actionForm.keterangan" :requires-account="hasVariance" :summary-ready="!!detailRows.length&&!detailLoading" :opname-id="actionForm.id_stock_opname" @ready="palletReady=$event" @document-status="onDocumentStatus" />
        <div v-else-if="canApproveReject" class="workflow-ui workflow-card mt-4 space-y-3">
          <p v-if="hasVariance" class="workflow-notice workflow-notice-warning">Ada selisih fisik. Pilih Eskalasi untuk meninjau hasil dan menentukan penanganannya.</p>
          <AppFormField v-model="actionForm.keterangan" label="Keterangan Approval" placeholder="Opsional: isi alasan approve / reject" />
        </div>
        <p v-else-if="isFinalStatus" role="status" class="workflow-ui workflow-card mt-4">Dokumen sudah final. Hasil hanya ditampilkan untuk pemeriksaan; stok dan jurnal tidak diproses ulang.</p>
      </section>
      <template #footer>
        <div class="flex flex-wrap justify-end gap-2">
          <p v-if="canCloseEscalation&&(!palletReady||!badState.ready)" class="workflow-caption w-full">Lengkapi verifikasi di atas sebelum menyelesaikan.</p>
          <button type="button" class="workflow-btn" @click="closeDetailModal">Tutup</button>
          <template v-if="canApproveReject">
            <button v-if="may('approve')" type="button" class="workflow-btn" :disabled="!!actionLoading||detailLoading||!detailRows.length" @click="runAction('reject')">Reject</button>
            <button v-if="may('update')" type="button" class="workflow-btn" :disabled="!!actionLoading||detailLoading||!detailRows.length" @click="runAction('escalate')">Eskalasi</button>
            <button v-if="may('approve')" type="button" class="btn-primary" :disabled="!!actionLoading||detailLoading||!detailRows.length||hasVariance||!badState.ready" @click="runAction('accept')">{{actionLoading==='accept'?'Menyimpan…':'Approve'}}</button>
          </template>
          <button v-if="canCloseEscalation && hasMenuAction(auth, 'm.operasional.eo', 'approve', 'stock-opname')" type="button" class="btn-primary disabled:cursor-not-allowed disabled:opacity-50" :disabled="!!actionLoading||detailLoading||!detailRows.length||!palletReady||!badState.ready" @click="runAction('close-escalation')">{{actionLoading==='close-escalation'?'Menyelesaikan…':'Selesaikan Eskalasi'}}</button>
        </div>
      </template>
    </AppModal>
  </div>
</template>
