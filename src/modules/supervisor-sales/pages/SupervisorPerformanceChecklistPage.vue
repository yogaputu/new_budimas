<script setup>
import { hasRouteAction } from '@/utils/routeActionAccess';
import { activeSalesRows } from '@/utils/activeSales';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import {
  getBranches,
  getCompanies,
  getPrincipals,
  getSales,
  getSupervisorSalesPerformanceChecklist,
  saveSupervisorSalesPerformanceChecklistItem,
  saveSupervisorSalesPerformanceChecklistNote
} from '@/api/master';
import { useAuthStore } from '@/app/stores/auth';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { scopeSalesRowsByLogin } from '@/utils/accessScope';
import { toLocalDateInputValue } from '@/utils/date';
import { exportRowsToCsv } from '@/utils/exportCsv';
import AppFilterBar from '@/shared/components/AppFilterBar.vue';
import AppModal from '@/shared/components/AppModal.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import {
  getSupervisorBranchOptions,
  getSupervisorCompanyOptions,
  getSupervisorPrincipalOptions,
  resetSupervisorBranchWhenCompanyChanges,
  syncSupervisorCompanyFromBranch
} from '@/modules/supervisor-sales/utils/supervisorScope';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadReportRefresh = useActiveListRefresh(loadReport, { scope: () => [filters, activeTab] });


const auth = useAuthStore();
const canEditChecklist = computed(() =>
  hasRouteAction(auth, '/supervisor-sales/performance-checklist', 'update', 'supervisor-sales.performance-checklist') ||
  auth.hasPermission('m.supervisor-sales.ck.update')
);

const filters = reactive({
  id_perusahaan: '',
  id_cabang: '',
  id_principal: '',
  id_sales: '',
  checklist_status: '',
  tanggal: toLocalDateInputValue()
});

const loading = ref(false);
const referenceLoading = ref(false);
const savingNoteId = ref('');
const savingManualId = ref('');
const activeTab = ref('daily');
const pageError = ref('');
const feedback = ref('');
const manualModalOpen = ref(false);
const selectedManualRow = ref(null);
const companies = ref([]);
const branches = ref([]);
const principals = ref([]);
const salesRows = ref([]);
const rows = ref([]);
const weeklyRows = ref([]);
const dailyAnalysis = ref([]);
const summary = ref({});
const weeklySummary = ref({});
const meta = ref({});
const notesDraft = reactive({});
const manualDrafts = reactive({});

const companyOptions = computed(() =>
  getSupervisorCompanyOptions(companies.value, branches.value, '', auth, true)
);
const branchOptions = computed(() =>
  getSupervisorBranchOptions(branches.value, auth, true, filters.id_perusahaan, companies.value)
);
const principalOptions = computed(() =>
  getSupervisorPrincipalOptions(principals.value, filters.id_perusahaan, true)
);

const salesOptions = computed(() => {
  let source = scopeSalesRowsByLogin(activeSalesRows(salesRows.value), auth);
  if (filters.id_cabang) {
    source = source.filter((item) => String(item.id_cabang || item.cabang_id || '') === String(filters.id_cabang));
  }
  if (filters.id_principal) {
    source = source.filter((item) => {
      const ids = Array.isArray(item.id_principals) ? item.id_principals : [item.id_principal, item.principal_id];
      return ids.map((value) => String(value || '')).includes(String(filters.id_principal));
    });
  }
  return [
    { value: '', label: 'Semua sales' },
    ...source.map((item) => ({
      value: String(item.id_sales || item.sales_id || item.id),
      label: `${item.nama || 'Sales'}${item.kode_sales ? ` - ${item.kode_sales}` : ''}`
    }))
  ];
});

const cardRows = computed(() => [
  { label: 'Sales Dicek', value: summary.value.total_sales || 0 },
  { label: 'Aman', value: summary.value.aman || 0 },
  { label: 'Perlu Dicek', value: summary.value.perlu_dicek || 0 },
  { label: 'Kunjungan', value: `${summary.value.total_visited || 0}/${summary.value.total_callplan || 0}` },
  { label: 'Order', value: summary.value.total_order || 0 },
  { label: 'Omset', value: formatCurrency(summary.value.total_omset || 0) },
  { label: 'LPH', value: summary.value.total_lph || 0 },
  { label: 'Pembayaran', value: formatCurrency(summary.value.total_payment || 0) }
]);

const checklistDefinitions = [
  { key: 'visit', label: 'Kunjungan Call Plan' },
  { key: 'stock_opname', label: 'Stock Opname Outlet' },
  { key: 'program', label: 'Sosialisasi Program' },
  { key: 'omset', label: 'Omset vs Target' },
  { key: 'retur', label: 'Retur BS Outlet' },
  { key: 'lph', label: 'LPH Sales' },
  { key: 'payment', label: 'Pembayaran Outlet' }
];

const weeklyDefinitions = [
  { key: 'at_nd', label: 'AT vs ND' },
  { key: 'f2_f1_noo', label: 'F2 -> F1 vs NOO' },
  { key: 'omset_timegone', label: 'Omset vs Time Gone' },
  { key: 'program_target', label: 'Program vs Target Outlet' }
];

const manualStatusOptions = [
  { value: '', label: 'Otomatis' },
  { value: 'ok', label: 'Aman' },
  { value: 'warn', label: 'Perlu Dicek' },
  { value: 'bad', label: 'Tidak Sesuai' },
  { value: 'nodata', label: 'Belum Ada Data' }
];

const checklistStatusOptions = [
  { value: 'attention', label: 'Perlu Dicek' },
  { value: 'manual', label: 'Sudah Manual' },
  { value: 'ok', label: 'Aman' },
  { value: 'bad', label: 'Tidak Sesuai' },
  { value: 'warn', label: 'Warning' },
  { value: 'nodata', label: 'Belum Ada Data' }
];

const filterModel = computed({
  get: () => filters,
  set: (value) => {
    Object.assign(filters, value || {});
  }
});

const filterFields = computed(() => [
  { key: 'tanggal', label: 'Tanggal', type: 'date' },
  { key: 'id_perusahaan', label: 'Perusahaan', type: 'search-select', options: companyOptions.value, placeholder: 'Pilih perusahaan' },
  {
    key: 'id_cabang',
    label: 'Cabang',
    type: 'search-select',
    options: branchOptions.value,
    placeholder: 'Pilih cabang',
    disabled: !filters.id_perusahaan,
    emptyText: 'Pilih perusahaan terlebih dahulu.'
  },
  { key: 'id_principal', label: 'Principal', type: 'search-select', options: principalOptions.value, placeholder: 'Semua principal' },
  { key: 'id_sales', label: 'Sales', type: 'search-select', options: salesOptions.value, placeholder: 'Semua sales', emptyText: 'Sales belum tersedia untuk filter ini.' },
  { key: 'checklist_status', label: 'Status Checklist', type: 'select', options: checklistStatusOptions, allLabel: 'Semua status' }
]);

const selectedManualTitle = computed(() => {
  if (!selectedManualRow.value) return 'Input Manual Checklist';
  return `Input Manual ${selectedManualRow.value.nama_sales || 'Sales'}`;
});

const filteredRows = computed(() => {
  const status = String(filters.checklist_status || '');
  if (!status) return rows.value;

  return rows.value.filter((row) => {
    const items = Object.values(row.checklist || {});
    if (status === 'attention') {
      return row.overall_status === 'Perlu Dicek' || items.some((item) => ['warn', 'bad'].includes(item.status));
    }
    if (status === 'manual') {
      return items.some((item) => item.manual);
    }
    return row.overall_status === status || items.some((item) => item.status === status);
  });
});

const filteredWeeklyRows = computed(() => {
  const status = String(filters.checklist_status || '');
  if (!status) return weeklyRows.value;

  return weeklyRows.value.filter((row) => {
    const items = Object.values(row.checklist || {});
    if (status === 'attention') {
      return row.overall_status === 'Perlu Dicek' || items.some((item) => ['warn', 'bad'].includes(item.status));
    }
    if (status === 'manual') return false;
    return row.overall_status === status || items.some((item) => item.status === status);
  });
});

function formatCurrency(value) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(Number(value || 0));
}

function formatDateTime(value) {
  if (!value) return '-';
  return String(value).replace('T', ' ').slice(0, 19);
}

function statusClass(status) {
  if (status === 'ok') return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300';
  if (status === 'bad') return 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300';
  if (status === 'warn') return 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300';
  return 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-600/50 dark:bg-slate-800/60 dark:text-slate-300';
}

function checklistItem(row, key) {
  return row?.checklist?.[key] || { status: 'nodata', label: '-', value: '-', note: '' };
}

function checklistExportValue(row, key) {
  const item = checklistItem(row, key);
  const value = typeof item.value === 'number' ? item.value : (item.value || '-');
  return `${item.label || '-'} | ${value} | ${item.note || '-'}${item.manual ? ' | Manual' : ''}`;
}

function noteKey(row) {
  return String(row.id_sales || row.id_user_sales || '');
}

function manualKey(row, itemKey) {
  return `${noteKey(row)}:${itemKey}`;
}

function openManualEditor(row) {
  if (!canEditChecklist.value) return;
  selectedManualRow.value = row;
  manualModalOpen.value = true;
}

function closeManualEditor() {
  manualModalOpen.value = false;
}

function syncDraftNotes() {
  rows.value.forEach((row) => {
    notesDraft[noteKey(row)] = row.supervisor_note || '';
  });
}

function syncManualDrafts() {
  rows.value.forEach((row) => {
    checklistDefinitions.forEach((item) => {
      const key = manualKey(row, item.key);
      const checklist = checklistItem(row, item.key);
      manualDrafts[key] = {
        status: checklist.manual_status || '',
        note: checklist.manual_note || ''
      };
    });
  });
}

function buildParams() {
  return Object.fromEntries(
    Object.entries(filters).filter(([key, value]) => key !== 'checklist_status' && value !== '' && value !== null && value !== undefined)
  );
}

function exportDailyChecklist() {
  const columns = [
    { label: 'Tanggal', value: () => meta.value.tanggal || filters.tanggal },
    { label: 'Sales', value: (row) => row.nama_sales || '-' },
    { label: 'Kode Sales', value: (row) => row.kode_sales || '-' },
    { label: 'Cabang', value: (row) => row.nama_cabang || '-' },
    { label: 'Status Umum', value: (row) => row.overall_status || '-' },
    ...checklistDefinitions.map((item) => ({
      label: item.label,
      value: (row) => checklistExportValue(row, item.key)
    })),
    { label: 'Way-out Supervisor', value: (row) => row.supervisor_note || '-' }
  ];
  exportRowsToCsv(`checklist-kinerja-sales-${filters.tanggal || 'harian'}.csv`, columns, filteredRows.value);
}

function exportWeeklyChecklist() {
  const columns = [
    { label: 'Periode Awal', value: () => weeklySummary.value.week_start || meta.value.week_start || '-' },
    { label: 'Periode Akhir', value: () => weeklySummary.value.week_end || meta.value.week_end || '-' },
    { label: 'Sales', value: (row) => row.nama_sales || '-' },
    { label: 'Kode Sales', value: (row) => row.kode_sales || '-' },
    { label: 'Cabang', value: (row) => row.nama_cabang || '-' },
    { label: 'Outlet Tersentuh', value: (row) => `${row.reached_outlet_count || 0}/${row.active_outlet_count || 0}` },
    { label: 'Order Minggu Ini', value: (row) => row.week_order_count || 0 },
    { label: 'Omset Minggu Ini', value: (row) => row.week_omset || 0 },
    ...weeklyDefinitions.map((item) => ({
      label: item.label,
      value: (row) => checklistExportValue(row, item.key)
    })),
    { label: 'Way-out', value: (row) => row.weekly_way_out || '-' }
  ];
  exportRowsToCsv(`evaluasi-mingguan-sales-${weeklySummary.value.week_start || filters.tanggal || 'mingguan'}.csv`, columns, filteredWeeklyRows.value);
}

async function loadReferences() {
  referenceLoading.value = true;
  pageError.value = '';
  try {
    const [companyResponse, branchResponse, principalResponse, salesResponse] = await Promise.all([
      getCompanies({ no_paginate: true }),
      getBranches({ no_paginate: true }),
      getPrincipals({ no_paginate: true }),
      getSales({ no_paginate: true })
    ]);
    companies.value = normalizeList(unwrapResponse(companyResponse));
    branches.value = normalizeList(unwrapResponse(branchResponse));
    principals.value = normalizeList(unwrapResponse(principalResponse));
    salesRows.value = normalizeList(unwrapResponse(salesResponse));
    syncSupervisorCompanyFromBranch(filters, 'id_cabang', 'id_perusahaan', branches.value, companies.value);
  } catch (error) {
    pageError.value = normalizeError(error, 'Referensi checklist supervisor belum bisa dimuat.');
  } finally {
    referenceLoading.value = false;
  }
}

async function loadReport(background = false) {
  background = background === true;
  const refreshIsCurrent = loadReportRefresh(background, []);
  if (!background) loading.value = true;
  if (!background) pageError.value = '';
  if (!background) feedback.value = '';
  try {
    const response = await getSupervisorSalesPerformanceChecklist(buildParams());
    if (background && !refreshIsCurrent()) return;
    const payload = unwrapResponse(response) || {};
    rows.value = normalizeList(payload.rows);
    weeklyRows.value = normalizeList(payload.weekly?.rows);
    dailyAnalysis.value = normalizeList(payload.daily_analysis);
    summary.value = payload.summary || {};
    weeklySummary.value = payload.weekly?.summary || {};
    meta.value = payload.meta || {};
    syncDraftNotes();
    syncManualDrafts();
  } catch (error) {
    if (background) return;
    pageError.value = normalizeError(error, 'Checklist kinerja sales belum bisa dimuat.');
  } finally {
    if (!background) loading.value = false;
  }
}

async function saveManualItem(row, item) {
  if (!canEditChecklist.value) return;
  const key = manualKey(row, item.key);
  const draft = manualDrafts[key] || {};
  savingManualId.value = key;
  pageError.value = '';
  feedback.value = '';
  try {
    await saveSupervisorSalesPerformanceChecklistItem({
      tanggal: filters.tanggal,
      id_sales: row.id_sales,
      id_user_sales: row.id_user_sales,
      item_key: item.key,
      status: draft.status || '',
      note: draft.note || ''
    });
    manualModalOpen.value = false;
    await loadReport();
    feedback.value = draft.status
      ? `Input manual ${item.label} untuk ${row.nama_sales || 'sales'} tersimpan.`
      : `Input manual ${item.label} untuk ${row.nama_sales || 'sales'} kembali otomatis.`;
  } catch (error) {
    pageError.value = normalizeError(error, 'Input manual checklist belum bisa disimpan.');
  } finally {
    savingManualId.value = '';
  }
}

async function saveManualRow() {
  if (!canEditChecklist.value) return;
  const row = selectedManualRow.value;
  if (!row) return;

  savingManualId.value = noteKey(row);
  pageError.value = '';
  feedback.value = '';
  try {
    await Promise.all(
      checklistDefinitions.map((item) => {
        const key = manualKey(row, item.key);
        const draft = manualDrafts[key] || {};
        return saveSupervisorSalesPerformanceChecklistItem({
          tanggal: filters.tanggal,
          id_sales: row.id_sales,
          id_user_sales: row.id_user_sales,
          item_key: item.key,
          status: draft.status || '',
          note: draft.note || ''
        });
      })
    );
    manualModalOpen.value = false;
    await loadReport();
    feedback.value = `Input manual checklist ${row.nama_sales || 'sales'} tersimpan.`;
  } catch (error) {
    pageError.value = normalizeError(error, 'Input manual checklist belum bisa disimpan.');
  } finally {
    savingManualId.value = '';
  }
}

function resetFilters() {
  filters.tanggal = toLocalDateInputValue();
  filters.id_perusahaan = '';
  filters.id_cabang = '';
  filters.id_principal = '';
  filters.id_sales = '';
  filters.checklist_status = '';
  syncSupervisorCompanyFromBranch(filters, 'id_cabang', 'id_perusahaan', branches.value, companies.value);
  loadReport();
}

async function saveNote(row) {
  if (!canEditChecklist.value) return;
  const key = noteKey(row);
  savingNoteId.value = key;
  pageError.value = '';
  feedback.value = '';
  try {
    await saveSupervisorSalesPerformanceChecklistNote({
      tanggal: filters.tanggal,
      id_sales: row.id_sales,
      id_user_sales: row.id_user_sales,
      note: notesDraft[key] || ''
    });
    row.supervisor_note = notesDraft[key] || '';
    feedback.value = `Catatan ${row.nama_sales || 'sales'} tersimpan.`;
  } catch (error) {
    pageError.value = normalizeError(error, 'Catatan checklist belum bisa disimpan.');
  } finally {
    savingNoteId.value = '';
  }
}

watch(() => filters.id_perusahaan, () => {
  resetSupervisorBranchWhenCompanyChanges(filters, 'id_perusahaan', 'id_cabang', branches.value, auth, companies.value);
  filters.id_principal = '';
  filters.id_sales = '';
});

watch(() => filters.id_cabang, () => {
  syncSupervisorCompanyFromBranch(filters, 'id_cabang', 'id_perusahaan', branches.value, companies.value);
  filters.id_sales = '';
});

onMounted(async () => {
  await loadReferences();
  await loadReport();
});
</script>

<template>
  <div class="space-y-6">
    <PageHeader title="Checklist Kinerja Sales">
      <div class="flex flex-wrap gap-2">
        <button
          class="btn-secondary disabled:opacity-50"
          :disabled="loading || !filteredRows.length"
          @click="exportDailyChecklist"
        >
          Export Harian
        </button>
        <button
          class="btn-secondary disabled:opacity-50"
          :disabled="loading || !filteredWeeklyRows.length"
          @click="exportWeeklyChecklist"
        >
          Export Mingguan
        </button>
      </div>
    </PageHeader>

    <AppFilterBar v-model="filterModel" :fields="filterFields" @submit="loadReport" @reset="resetFilters" />

    <div v-if="pageError" role="alert" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
      {{ pageError }}
    </div>
    <div v-if="feedback" role="status" class="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
      {{ feedback }}
    </div>

    <section class="grid gap-4 md:grid-cols-4 xl:grid-cols-8">
      <div v-for="card in cardRows" :key="card.label" class="panel p-4">
        <p class="text-sm font-medium text-slate-600 dark:text-slate-300">{{ card.label }}</p>
        <p class="mt-2 text-2xl font-bold">{{ card.value }}</p>
      </div>
    </section>

    <section class="panel w-fit max-w-full p-1.5" aria-label="Periode checklist">
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          :aria-pressed="activeTab === 'daily'"
          :class="activeTab === 'daily' ? 'btn-primary' : 'btn-secondary'"
          @click="activeTab = 'daily'"
        >
          Checklist Harian
        </button>
        <button
          type="button"
          :aria-pressed="activeTab === 'weekly'"
          :class="activeTab === 'weekly' ? 'btn-primary' : 'btn-secondary'"
          @click="activeTab = 'weekly'"
        >
          Evaluasi Mingguan
        </button>
      </div>
    </section>

    <section v-if="activeTab === 'daily'" class="panel overflow-hidden">
      <div class="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <h2 class="text-lg font-bold">Checklist Harian</h2>
        <p class="mt-1 text-sm text-slate-600 dark:text-slate-300">Tanggal {{ meta.tanggal || filters.tanggal }}</p>
      </div>

      <div v-if="dailyAnalysis.length" class="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <h3 class="text-sm font-semibold">Ringkasan Tindak Lanjut</h3>
        <div class="mt-3 grid gap-3 lg:grid-cols-2">
          <article v-for="item in dailyAnalysis" :key="item.title" class="panel-muted p-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <h4 class="font-semibold">{{ item.title }}</h4>
              <span class="rounded-full border px-2 py-1 text-xs font-semibold" :class="statusClass(item.status)">
                {{ item.status === 'ok' ? 'Aman' : item.status === 'warn' ? 'Perlu Dicek' : 'Belum Ada Data' }}
              </span>
            </div>
            <p class="mt-2 text-sm text-slate-700 dark:text-slate-200">{{ item.summary }}</p>
            <p class="mt-2 text-xs leading-relaxed text-amber-900 dark:text-amber-200">Way-out: {{ item.way_out }}</p>
          </article>
        </div>
      </div>

      <div v-if="loading" class="px-5 py-12 text-center text-sm text-slate-600 dark:text-slate-300">
        Memuat checklist...
      </div>
      <div v-else-if="!filteredRows.length" class="px-5 py-12 text-center text-sm text-slate-600 dark:text-slate-300">
        Belum ada data checklist untuk filter ini.
      </div>
      <div v-else class="overflow-x-auto">
        <table class="min-w-[1280px] w-full text-left text-sm">
          <thead class="bg-slate-50 text-xs font-semibold text-slate-600 dark:bg-slate-950/80 dark:text-slate-300">
            <tr>
              <th class="px-4 py-3">Sales</th>
              <th v-for="item in checklistDefinitions" :key="item.key" class="px-4 py-3">{{ item.label }}</th>
              <th class="px-4 py-3">Way-out</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
            <tr v-for="row in filteredRows" :key="row.id_sales" class="align-top">
              <td class="w-56 px-4 py-4">
                <div class="font-semibold">{{ row.nama_sales }}</div>
                <div class="mt-1 text-xs text-slate-600 dark:text-slate-300">{{ row.kode_sales || '-' }} · {{ row.nama_cabang || '-' }}</div>
                <div class="mt-3 inline-flex rounded-full border px-2 py-1 text-xs font-semibold" :class="statusClass(row.overall_status === 'Aman' ? 'ok' : 'warn')">
                  {{ row.overall_status }}
                </div>
                <button
                  class="btn-secondary mt-3"
                  :disabled="!canEditChecklist"
                  :title="canEditChecklist ? '' : 'Hak edit checklist belum diberikan'"
                  :class="!canEditChecklist ? 'cursor-not-allowed opacity-50' : ''"
                  @click="openManualEditor(row)"
                >
                  Input Manual
                </button>
              </td>
              <td v-for="item in checklistDefinitions" :key="`${row.id_sales}-${item.key}`" class="w-44 px-4 py-4">
                <div class="flex flex-wrap items-center gap-2">
                  <div class="inline-flex rounded-full border px-2 py-1 text-xs font-semibold" :class="statusClass(checklistItem(row, item.key).status)">
                    {{ checklistItem(row, item.key).label }}
                  </div>
                  <span v-if="checklistItem(row, item.key).manual" class="rounded-full border border-sky-200 bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
                    Manual
                  </span>
                </div>
                <div class="mt-2 text-sm font-semibold">
                  <template v-if="typeof checklistItem(row, item.key).value === 'number' && ['omset', 'payment'].includes(item.key)">
                    {{ formatCurrency(checklistItem(row, item.key).value) }}
                  </template>
                  <template v-else>
                    {{ checklistItem(row, item.key).value }}
                  </template>
                </div>
                <p v-if="checklistItem(row, item.key).manual" class="mt-1 text-[11px] leading-relaxed text-sky-800 dark:text-sky-200">
                  Otomatis: {{ checklistItem(row, item.key).auto_label || '-' }}
                </p>
                <p class="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{{ checklistItem(row, item.key).note }}</p>
              </td>
              <td class="w-72 px-4 py-4">
                <textarea
                  v-model="notesDraft[noteKey(row)]"
                  :disabled="!canEditChecklist"
                  rows="4"
                  class="input w-full resize-none disabled:cursor-not-allowed"
                  placeholder="Tulis tindak lanjut, kendala, atau way-out..."
                />
                <div class="mt-2 flex items-center justify-between gap-3">
                  <span class="text-xs text-slate-500">Update: {{ formatDateTime(row.supervisor_note_updated_at) }}</span>
                  <button class="btn-primary disabled:opacity-50" :disabled="savingNoteId === noteKey(row) || !canEditChecklist" :title="canEditChecklist ? '' : 'Hak edit checklist belum diberikan'" @click="saveNote(row)">
                    {{ savingNoteId === noteKey(row) ? 'Simpan...' : 'Simpan' }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-else class="panel overflow-hidden">
      <div class="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <h2 class="text-lg font-bold">Evaluasi Mingguan</h2>
        <p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Periode {{ weeklySummary.week_start || meta.week_start || '-' }} sampai {{ weeklySummary.week_end || meta.week_end || '-' }}. AT/ND memakai outlet aktif plafon dibanding outlet yang dikunjungi atau order minggu ini.
        </p>
        <div class="mt-4 grid gap-3 md:grid-cols-4">
          <div class="panel-muted p-4">
            <p class="text-sm font-medium text-slate-600 dark:text-slate-300">AT/ND &lt; 80%</p>
            <p class="mt-2 text-xl font-bold">{{ weeklySummary.at_nd_under_80 || 0 }}</p>
          </div>
          <div class="panel-muted p-4">
            <p class="text-sm font-medium text-slate-600 dark:text-slate-300">Omset Kurang</p>
            <p class="mt-2 text-xl font-bold">{{ weeklySummary.omset_under_timegone || 0 }}</p>
          </div>
          <div class="panel-muted p-4">
            <p class="text-sm font-medium text-slate-600 dark:text-slate-300">Omset Minggu Ini</p>
            <p class="mt-2 text-xl font-bold">{{ formatCurrency(weeklySummary.total_week_omset || 0) }}</p>
          </div>
          <div class="panel-muted p-4">
            <p class="text-sm font-medium text-slate-600 dark:text-slate-300">Target Bulan</p>
            <p class="mt-2 text-xl font-bold">{{ formatCurrency(weeklySummary.total_target_omset || 0) }}</p>
          </div>
        </div>
      </div>

      <div v-if="loading" class="px-5 py-12 text-center text-sm text-slate-600 dark:text-slate-300">
        Memuat evaluasi mingguan...
      </div>
      <div v-else-if="!filteredWeeklyRows.length" class="px-5 py-12 text-center text-sm text-slate-600 dark:text-slate-300">
        Belum ada data evaluasi mingguan untuk filter ini.
      </div>
      <div v-else class="overflow-x-auto">
        <table class="min-w-[1180px] w-full text-left text-sm">
          <thead class="bg-slate-50 text-xs font-semibold text-slate-600 dark:bg-slate-950/80 dark:text-slate-300">
            <tr>
              <th class="px-4 py-3">Sales</th>
              <th v-for="item in weeklyDefinitions" :key="item.key" class="px-4 py-3">{{ item.label }}</th>
              <th class="px-4 py-3">Way-out</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
            <tr v-for="row in filteredWeeklyRows" :key="`weekly-${row.id_sales}`" class="align-top">
              <td class="w-56 px-4 py-4">
                <div class="font-semibold">{{ row.nama_sales }}</div>
                <div class="mt-1 text-xs text-slate-600 dark:text-slate-300">{{ row.kode_sales || '-' }} · {{ row.nama_cabang || '-' }}</div>
                <div class="mt-3 text-xs text-slate-600 dark:text-slate-300">
                  Outlet {{ row.reached_outlet_count || 0 }}/{{ row.active_outlet_count || 0 }} · Order {{ row.week_order_count || 0 }}
                </div>
              </td>
              <td v-for="item in weeklyDefinitions" :key="`weekly-${row.id_sales}-${item.key}`" class="w-48 px-4 py-4">
                <div class="inline-flex rounded-full border px-2 py-1 text-xs font-semibold" :class="statusClass(checklistItem(row, item.key).status)">
                  {{ checklistItem(row, item.key).label }}
                </div>
                <div class="mt-2 text-sm font-semibold">
                  <template v-if="item.key === 'omset_timegone'">
                    {{ formatCurrency(checklistItem(row, item.key).value) }}
                  </template>
                  <template v-else>
                    {{ checklistItem(row, item.key).value }}
                  </template>
                </div>
                <p class="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{{ checklistItem(row, item.key).note }}</p>
              </td>
              <td class="w-72 px-4 py-4 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {{ row.weekly_way_out || '-' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <AppModal
      :open="manualModalOpen"
      :title="selectedManualTitle"
      size="6xl"
      @close="closeManualEditor"
    >
      <div v-if="selectedManualRow" class="space-y-5">
        <div class="panel-muted p-4">
          <p class="text-sm font-medium text-slate-600 dark:text-slate-300">Ringkasan Sales</p>
          <div class="mt-3 flex flex-wrap items-center gap-3">
            <div>
              <p class="text-lg font-bold">{{ selectedManualRow.nama_sales || '-' }}</p>
              <p class="text-sm text-slate-600 dark:text-slate-300">{{ selectedManualRow.kode_sales || '-' }} · {{ selectedManualRow.nama_cabang || '-' }}</p>
            </div>
            <span class="rounded-full border px-2 py-1 text-xs font-semibold" :class="statusClass(selectedManualRow.overall_status === 'Aman' ? 'ok' : 'warn')">
              {{ selectedManualRow.overall_status || '-' }}
            </span>
          </div>
        </div>

        <div class="max-h-[62vh] space-y-3 overflow-y-auto pr-1">
          <article
            v-for="item in checklistDefinitions"
            :key="`manual-row-${item.key}`"
            class="panel-muted p-4"
          >
            <div class="grid gap-4 lg:grid-cols-[minmax(220px,0.9fr)_minmax(280px,1.2fr)_minmax(260px,1fr)]">
              <div>
                <p class="font-semibold">{{ item.label }}</p>
                <div class="mt-2 flex flex-wrap items-center gap-2">
                  <span class="rounded-full border px-2 py-1 text-xs font-semibold" :class="statusClass(checklistItem(selectedManualRow, item.key).status)">
                    {{ checklistItem(selectedManualRow, item.key).label }}
                  </span>
                  <span v-if="checklistItem(selectedManualRow, item.key).manual" class="rounded-full border border-sky-200 bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
                    Manual
                  </span>
                </div>
                <p class="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{{ checklistItem(selectedManualRow, item.key).note || '-' }}</p>
              </div>

              <div>
                <p class="text-sm font-medium text-slate-600 dark:text-slate-300">Status Manual</p>
                <div v-if="manualDrafts[manualKey(selectedManualRow, item.key)]" class="mt-2 grid gap-2 sm:grid-cols-2">
                  <label
                    v-for="option in manualStatusOptions"
                    :key="option.value"
                    class="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition"
                    :class="manualDrafts[manualKey(selectedManualRow, item.key)].status === option.value ? 'border-brand-600 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-900/40 dark:text-brand-200' : 'border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'"
                  >
                    <input
                      v-model="manualDrafts[manualKey(selectedManualRow, item.key)].status"
                      :disabled="!canEditChecklist"
                      type="radio"
                      :name="`manual-modal-${selectedManualRow.id_sales}-${item.key}`"
                      :value="option.value"
                      class="h-3.5 w-3.5 accent-brand-600"
                    />
                    <span>{{ option.label }}</span>
                  </label>
                </div>
              </div>

              <label v-if="manualDrafts[manualKey(selectedManualRow, item.key)]" class="block">
                <span class="mb-2 block text-sm font-medium text-slate-600 dark:text-slate-300">Catatan Manual</span>
                <textarea
                  v-model="manualDrafts[manualKey(selectedManualRow, item.key)].note"
                  :disabled="!canEditChecklist"
                  rows="4"
                  class="input w-full resize-none disabled:cursor-not-allowed"
                  placeholder="Alasan koreksi atau way-out..."
                />
              </label>
            </div>
          </article>
        </div>

        <div class="flex flex-wrap justify-end gap-3">
          <button class="btn-secondary" @click="closeManualEditor">
            Batal
          </button>
          <button
            class="btn-primary disabled:opacity-50"
            :disabled="savingManualId === noteKey(selectedManualRow) || !canEditChecklist"
            :title="canEditChecklist ? '' : 'Hak edit checklist belum diberikan'"
            @click="saveManualRow"
          >
            {{ savingManualId === noteKey(selectedManualRow) ? 'Menyimpan...' : 'Simpan Semua Manual' }}
          </button>
        </div>
      </div>
    </AppModal>
  </div>
</template>
