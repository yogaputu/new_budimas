<script setup>
import { getScopedCompanyRows } from '@/utils/filterScope';
import { isCompanyScopeLocked, isBranchScopeLocked, scopeBranchMasterRows } from '@/utils/businessFilterScope';
import { activeSalesRows } from '@/utils/activeSales';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import {
  getCanvasOrders,
  getCanvasPaymentRecap,
  getCanvasRequests,
  getCanvasReturnHistory,
  getCanvasSalesList
} from '@/api/salesCanvas';
import { getBranches, getCompanies, getPrincipals } from '@/api/master';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppTable from '@/shared/components/AppTable.vue';
import AppModal from '@/shared/components/AppModal.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import CanvasFilterPanel from '../components/CanvasFilterPanel.vue';
import CanvasSummaryCards from '../components/CanvasSummaryCards.vue';
import CanvasSection from '../components/CanvasSection.vue';
import { useAuthStore } from '@/stores/auth';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { getLoginBranchId, getLoginCompanyId, getLoginSalesId, getRowBranchIds, getRowCompanyId, isSuperUser, scopeRowsByLoginBranch, scopeSalesRowsByLogin, shouldLockToLoginSales } from '@/utils/accessScope';
import { formatCurrency, formatDate, getCurrentUserId } from '@/modules/sales-canvas/utils/canvasFormat';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadDataRefresh = useActiveListRefresh(loadData, { scope: () => [filters] });


const authStore = useAuthStore();

const filters = reactive({
  id_cabang: '',
  id_perusahaan: '',
  id_principal: '',
  id_sales: '',
  tanggal_mulai: firstDayOfMonth(),
  tanggal_selesai: todayDate(),
  search: ''
});

const branchRows = ref([]);
const companyRows = ref([]);
const principalRows = ref([]);
const salesRows = ref([]);
const rows = ref([]);
const requestHistoryRows = ref([]);
const orderHistoryRows = ref([]);
const returnHistoryRows = ref([]);
const loading = ref(false);
const errorMessage = ref('');
const historyDetail = ref(null);

function showHistoryDetail(row, payment = false) {
  historyDetail.value = payment ? { activity: 'Pembayaran Canvas', code: 'Order #' + row.id_canvas_order,
    customer: row.nama_customer, tanggal_label: row.tanggal_label, nominal_label: row.nominal_label,
    status_label: row.status_label } : row;
}

const userId = computed(() => getCurrentUserId(authStore.user));
const fallbackBranchId = computed(() => getLoginBranchId(authStore.user));
const fallbackCompanyId = computed(() => getLoginCompanyId(authStore.user));
const fallbackSalesId = computed(() => getLoginSalesId(authStore.user));
const canUseLoginScope = computed(() => shouldLockToLoginSales(authStore));
const shouldLockBusinessScope = computed(() => !isSuperUser(authStore));

function todayDate() {
  return toLocalDateInput(new Date());
}

function firstDayOfMonth() {
  const now = new Date();
  return toLocalDateInput(new Date(now.getFullYear(), now.getMonth(), 1));
}

function toLocalDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function companyIdsForBranch(branchId) {
  if (!branchId) return [];
  const ids = new Set();
  const branch = branchRows.value.find((item) => String(item.id) === String(branchId));
  const branchCompanyId = getRowCompanyId(branch);
  if (branchCompanyId) ids.add(String(branchCompanyId));
  if (fallbackCompanyId.value) ids.add(String(fallbackCompanyId.value));
  companyRows.value.forEach((item) => {
    if (getRowBranchIds(item).includes(String(branchId))) ids.add(String(item.id));
  });
  principalRows.value.forEach((item) => {
    const companyId = getRowCompanyId(item);
    const sameRegion =
      branch &&
      item.id_wilayah1 &&
      item.id_wilayah2 &&
      String(item.id_wilayah1) === String(branch.id_wilayah1) &&
      String(item.id_wilayah2) === String(branch.id_wilayah2);
    if (companyId && sameRegion) ids.add(String(companyId));
  });
  return [...ids];
}

const branchOptions = computed(() =>
  scopeBranchMasterRows(branchRows.value, authStore).map((item) => ({
    value: String(item.id),
    label: `${item.kode || '-'} - ${item.nama || item.nama_cabang || 'Cabang'}`
  }))
);

const companyOptions = computed(() => {
  const allowed = companyIdsForBranch(filters.id_cabang);
  return getScopedCompanyRows(companyRows.value, authStore)
    .filter((item) => filters.id_cabang && allowed.includes(String(item.id)))
    .map((item) => ({
      value: String(item.id),
      label: `${item.kode || '-'} - ${item.nama || item.nama_perusahaan || 'Perusahaan'}`
    }));
});

const principalOptions = computed(() =>
  principalRows.value
    .filter((item) => !filters.id_perusahaan || String(getRowCompanyId(item)) === String(filters.id_perusahaan))
    .map((item) => ({
      value: String(item.id),
      label: `${item.kode || '-'} - ${item.nama || item.principal_nama || 'Principal'}`
    }))
);

const salesOptions = computed(() =>
  scopeSalesRowsByLogin(activeSalesRows(salesRows.value), authStore).map((item) => ({
    value: String(item.id_sales || item.id || ''),
    label: `${item.kode_sales ? `${item.kode_sales} - ` : ''}${item.nama_sales || 'Sales'}`
  }))
);

const tableRows = computed(() => {
  const query = filters.search.trim().toLowerCase();
  return rows.value
    .filter((item) => {
      if (!query) return true;
      return [item.nama_customer, item.kode_customer, item.id_canvas_order, item.nominal]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    })
    .map((item) => ({
      ...item,
      tanggal_label: formatDate(item.tanggal_input),
      nominal_label: formatCurrency(item.nominal),
      tagihan_label: formatCurrency(item.total_tagihan),
      status_label: Array.isArray(item.status_setoran) ? item.status_setoran.join(', ') : (item.status_setoran || '-')
    }));
});

function isWithinSelectedDate(value) {
  if (!value) return true;
  const day = String(value).slice(0, 10);
  if (!day) return true;
  if (filters.tanggal_mulai && day < filters.tanggal_mulai) return false;
  if (filters.tanggal_selesai && day > filters.tanggal_selesai) return false;
  return true;
}

const activityTableRows = computed(() => {
  const query = filters.search.trim().toLowerCase();
  const entries = [
    ...requestHistoryRows.value.map((item) => ({
      key: `request-${item.id || item.id_canvas || ''}-${item.tanggal_request || ''}`,
      activity: 'Request Canvas',
      code: item.kode_request || `Request #${item.id || item.id_canvas || '-'}`,
      customer: item.nama_customer || item.nama_sales || '-',
      date: item.tanggal_request || item.created_at || '',
      nominal: Number(item.total_request || item.total || 0),
      status: item.status_label || item.status || '-'
    })),
    ...orderHistoryRows.value.map((item) => ({
      key: `order-${item.id || item.id_canvas_order || ''}-${item.tanggal_order || ''}`,
      activity: 'Order Canvas',
      code: item.kode_order || `Order #${item.id || item.id_canvas_order || '-'}`,
      customer: item.nama_customer || item.kode_customer || '-',
      date: item.tanggal_order || item.created_at || '',
      nominal: Number(item.total_order || item.total || 0),
      status: item.status_label || item.status || '-'
    })),
    ...returnHistoryRows.value.map((item) => ({
      key: `return-${item.id_return || item.id || ''}-${item.tanggal_return || ''}`,
      activity: 'Retur Canvas',
      code: item.kode_return || `Retur #${item.id_return || item.id || '-'}`,
      customer: item.nama_sales || item.nama_principal || '-',
      date: item.tanggal_return || item.created_at || '',
      nominal: Number(item.total_qty_detail || item.total_qty || 0),
      status: item.status_label || (Number(item.status || 0) === 1 ? 'Dikembalikan' : 'Draft'),
      quantity: true
    }))
  ];

  return entries
    .filter((item) => isWithinSelectedDate(item.date))
    .filter((item) => !query || [item.activity, item.code, item.customer, item.status]
      .some((value) => String(value || '').toLowerCase().includes(query)))
    .sort((left, right) => String(right.date || '').localeCompare(String(left.date || '')))
    .map((item) => ({
      ...item,
      tanggal_label: formatDate(item.date),
      nominal_label: item.quantity ? `${Number(item.nominal || 0).toLocaleString('id-ID')} pcs` : formatCurrency(item.nominal),
      status_label: String(item.status || '-').replace(/_/g, ' ')
    }));
});

const summaryCards = computed(() => {
  const totalNominal = rows.value.reduce((sum, item) => sum + Number(item.nominal || 0), 0);
  const totalTagihan = rows.value.reduce((sum, item) => sum + Number(item.total_tagihan || 0), 0);
  return [
    { label: 'Baris Rekap', value: String(rows.value.length) },
    { label: 'Total Setoran', value: formatCurrency(totalNominal) },
    { label: 'Total Tagihan', value: formatCurrency(totalTagihan) },
    { label: 'Order Canvas', value: String(new Set(rows.value.map((item) => item.id_canvas_order)).size) },
    { label: 'Aktivitas Canvas', value: String(activityTableRows.value.length) }
  ];
});

function resetSalesFilter() {
  filters.id_sales = canUseLoginScope.value && fallbackSalesId.value ? String(fallbackSalesId.value) : '';
}

function syncCompanyFromBranch() {
  const allowed = companyIdsForBranch(filters.id_cabang);
  filters.id_perusahaan = isCompanyScopeLocked(authStore) && fallbackCompanyId.value
    ? String(fallbackCompanyId.value)
    : allowed.includes(String(filters.id_perusahaan)) ? String(filters.id_perusahaan) : '';
  filters.id_principal = '';
  resetSalesFilter();
}

async function loadReferences() {
  const [branches, companies, principals] = await Promise.all([getBranches(), getCompanies(), getPrincipals()]);
  branchRows.value = normalizeList(unwrapResponse(branches));
  companyRows.value = normalizeList(unwrapResponse(companies));
  principalRows.value = normalizeList(unwrapResponse(principals));
  if (!filters.id_cabang && shouldLockBusinessScope.value) {
    filters.id_cabang = String(fallbackBranchId.value || '');
    syncCompanyFromBranch();
  }
  if (isCompanyScopeLocked(authStore) && fallbackCompanyId.value) filters.id_perusahaan = String(fallbackCompanyId.value);
  if (canUseLoginScope.value && fallbackSalesId.value) filters.id_sales = String(fallbackSalesId.value);
}

async function loadSales() {
  if (!filters.id_cabang || !filters.id_perusahaan) {
    salesRows.value = [];
    return;
  }
  const response = await getCanvasSalesList({
    id_cabang: filters.id_cabang,
    id_perusahaan: filters.id_perusahaan,
    id_principal: filters.id_principal
  });
  salesRows.value = normalizeList(unwrapResponse(response));
  if (canUseLoginScope.value && fallbackSalesId.value) {
    filters.id_sales = String(fallbackSalesId.value);
  }
}

async function loadData(background = false) {
  background = background === true;
  const refreshIsCurrent = loadDataRefresh(background, []);
  if (!background) loading.value = true;
  if (!background) errorMessage.value = '';
  try {
    const params = {
      id_cabang: filters.id_cabang,
      id_perusahaan: filters.id_perusahaan,
      id_principal: filters.id_principal,
      id_sales: filters.id_sales,
      tanggal_mulai: filters.tanggal_mulai,
      tanggal_selesai: filters.tanggal_selesai
    };
    const [payments, requests, orders, returns] = await Promise.allSettled([
      getCanvasPaymentRecap(userId.value, params),
      getCanvasRequests(userId.value, params),
      getCanvasOrders(userId.value, params),
      getCanvasReturnHistory(userId.value, params)
    ]);
    if (background && !refreshIsCurrent()) return;

    if (payments.status === 'rejected') throw payments.reason;
    rows.value = normalizeList(unwrapResponse(payments.value));
    requestHistoryRows.value = requests.status === 'fulfilled' ? normalizeList(unwrapResponse(requests.value)) : [];
    orderHistoryRows.value = orders.status === 'fulfilled' ? normalizeList(unwrapResponse(orders.value)) : [];
    returnHistoryRows.value = returns.status === 'fulfilled' ? normalizeList(unwrapResponse(returns.value)) : [];
  } catch (error) {
    if (background) return;
    errorMessage.value = normalizeError(error);
    requestHistoryRows.value = [];
    orderHistoryRows.value = [];
    returnHistoryRows.value = [];
  } finally {
    if (!background) loading.value = false;
  }
}

async function applyFilters() {
  await loadSales();
  await loadData();
}

function resetFilters() {
  filters.id_cabang = shouldLockBusinessScope.value ? String(fallbackBranchId.value || '') : '';
  filters.id_perusahaan = shouldLockBusinessScope.value ? String(fallbackCompanyId.value || '') : '';
  filters.id_principal = ''; resetSalesFilter(); filters.search = '';
  filters.tanggal_mulai = firstDayOfMonth(); filters.tanggal_selesai = todayDate();
  applyFilters();
}

watch(
  () => filters.id_cabang,
  async (value, previous) => {
    if (String(value || '') === String(previous || '')) return;
    syncCompanyFromBranch();
    await loadSales();
  }
);

watch(
  () => filters.id_perusahaan,
  async (value, previous) => {
    if (String(value || '') === String(previous || '')) return;
    filters.id_principal = '';
    resetSalesFilter();
    await loadSales();
  }
);

watch(
  () => filters.id_principal,
  async (value, previous) => {
    if (String(value || '') === String(previous || '')) return;
    resetSalesFilter();
    await loadSales();
  }
);

onMounted(async () => {
  await loadReferences();
  await loadSales();
  await loadData();
});
</script>

<template>
  <div class="canvas-ui space-y-5">
  <PageHeader title="Riwayat Canvas" description="Telusuri aktivitas request, order, retur, dan riwayat pembayaran Canvas.">
    <button class="btn-secondary" :disabled="loading" @click="applyFilters">Muat ulang</button>
  </PageHeader>

  <CanvasFilterPanel title="Filter Riwayat Canvas" :busy="loading" @apply="applyFilters" @reset="resetFilters">
      <AppSearchSelect v-model="filters.id_cabang" label="Cabang" :options="branchOptions" placeholder="Pilih cabang" :disabled="isBranchScopeLocked(authStore)" @update:model-value="syncCompanyFromBranch" />
      <AppSearchSelect v-model="filters.id_perusahaan" label="Perusahaan" :options="companyOptions" :placeholder="filters.id_cabang ? 'Pilih perusahaan' : 'Pilih cabang dulu'" :disabled="!filters.id_cabang || (isCompanyScopeLocked(authStore))" @update:model-value="resetSalesFilter" />
      <AppSearchSelect v-model="filters.id_principal" label="Principal" :options="principalOptions" :placeholder="filters.id_perusahaan ? 'Semua principal' : 'Pilih perusahaan dulu'" :disabled="!filters.id_perusahaan" @update:model-value="resetSalesFilter" />
      <AppSearchSelect v-model="filters.id_sales" label="Sales Canvas" :options="salesOptions" placeholder="Semua sales" :disabled="!filters.id_perusahaan || (canUseLoginScope && !!fallbackSalesId)" />
      <label class="canvas-field">
        <span>Dari Tanggal</span>
        <input v-model="filters.tanggal_mulai" type="date" class="field" />
      </label>
      <label class="canvas-field">
        <span>Sampai Tanggal</span>
        <input v-model="filters.tanggal_selesai" type="date" class="field" />
      </label>
      <label class="canvas-field md:col-span-2">
        <span>Cari Data</span>
        <input v-model="filters.search" class="field" placeholder="Customer, dokumen, aktivitas..." />
      </label>
  </CanvasFilterPanel>

  <div v-if="errorMessage" role="alert" class="alert error">{{ errorMessage }}</div>

  <CanvasSummaryCards :cards="summaryCards" />

  <CanvasSection title="Riwayat Operasional" description="Request, order, dan retur dalam satu daftar aktivitas." :count="activityTableRows.length">
    <AppTable
      :columns="[
        { key: 'activity', label: 'Aktivitas' },
        { key: 'code', label: 'Dokumen' },
        { key: 'customer', label: 'Customer / Konteks' },
        { key: 'tanggal_label', label: 'Tanggal' },
        { key: 'nominal_label', label: 'Nilai / Qty' },
        { key: 'status_label', label: 'Status' },
        { key: 'actions', label: 'Aksi' }
      ]"
      :rows="activityTableRows"
      :loading="loading"
      clickable-rows
      @row-click="showHistoryDetail($event)"
      empty-message="Belum ada aktivitas Canvas pada filter ini."
    >
      <template #cell-nominal_label="{row}"><span class="canvas-money">{{ row.nominal_label }}</span></template>
      <template #cell-actions="{row}"><button class="btn-secondary" @click.stop="showHistoryDetail(row)">Detail</button></template>
    </AppTable>
  </CanvasSection>

  <CanvasSection title="Riwayat Pembayaran" description="Rekap pembayaran yang tercatat pada Order Canvas." :count="tableRows.length">
    <AppTable
      :columns="[
        { key: 'id_canvas_order', label: 'Order Canvas' },
        { key: 'nama_customer', label: 'Customer' },
        { key: 'tanggal_label', label: 'Tanggal' },
        { key: 'nominal_label', label: 'Nominal' },
        { key: 'tagihan_label', label: 'Tagihan' },
        { key: 'status_label', label: 'Status' },
        { key: 'actions', label: 'Aksi' }
      ]"
      :rows="tableRows"
      :loading="loading"
      clickable-rows
      @row-click="showHistoryDetail($event,true)"
    >
      <template #cell-nominal_label="{row}"><span class="canvas-money">{{ row.nominal_label }}</span></template>
      <template #cell-tagihan_label="{row}"><span class="canvas-money">{{ row.tagihan_label }}</span></template>
      <template #cell-actions="{row}"><button class="btn-secondary" @click.stop="showHistoryDetail(row,true)">Detail</button></template>
    </AppTable>
  </CanvasSection>
  <AppModal :open="!!historyDetail" title="Detail Riwayat Canvas" description="Informasi dari riwayat yang sudah tercatat; tidak mengubah transaksi." size="xl" @close="historyDetail=null">
    <div v-if="historyDetail" class="canvas-ui canvas-detail-grid">
      <div class="info-card"><span>Aktivitas</span><strong>{{ historyDetail.activity }}</strong></div>
      <div class="info-card"><span>Dokumen</span><strong>{{ historyDetail.code }}</strong></div>
      <div class="info-card"><span>Customer / Konteks</span><strong>{{ historyDetail.customer || '-' }}</strong></div>
      <div class="info-card"><span>Tanggal</span><strong>{{ historyDetail.tanggal_label }}</strong></div>
      <div class="info-card"><span>Nilai / Qty</span><strong>{{ historyDetail.nominal_label }}</strong></div>
      <div class="info-card"><span>Status</span><strong>{{ historyDetail.status_label }}</strong></div>
    </div>
    <template #footer><div class="canvas-ui flex justify-end"><button class="btn-secondary" @click="historyDetail=null">Tutup</button></div></template>
  </AppModal>
  </div>
</template>
