<script setup>
import { hasActiveRoleAction as roleActionAllowed } from '@/utils/permissionAccess';
import { useAuthStore as useRoleAuthStore } from '@/stores/auth';
const roleAuth = useRoleAuthStore();
const roleMay = (action) => roleActionAllowed(roleAuth, 'm.finance.lr', action);
import { isCompanyScopeLocked, isBranchScopeLocked } from '@/utils/businessFilterScope';
import FinancialComparisonTable from '../components/FinancialComparisonTable.vue';
import FinanceFilterBar from '../components/FinanceFilterBar.vue';
import FinancialExportDialog from '../components/FinancialExportDialog.vue';
import { downloadCsv } from '../financialExport';
import { previousRange,comparisonSections } from '../reportComparison';

import { profitLossHtml, reportContext, showFinancialPrint, financialTableHtml } from '@/utils/financialReportPrint';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { getBranches, getCompanies } from '@/api/master';
import { getProfitLoss } from '@/api/finance';
import { useAuthStore } from '@/stores/auth';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { getLoginBranchId, getLoginCompanyId, getRowBranchIds, getRowCompanyId, isSuperUser } from '@/utils/accessScope';
import { getBranchOptionsForCompany, getCompanyOptionsForScope } from '@/utils/filterScope';
import { firstLocalDayOfMonth, toLocalDateInputValue } from '@/utils/date';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadReportRefresh = useActiveListRefresh(loadReport, { scope: () => [filters] });


const authStore = useAuthStore();
const numberFormatter = new Intl.NumberFormat('id-ID');
const today = new Date();
const defaultFrom = toLocalDateInputValue(firstLocalDayOfMonth(today));
const defaultTo = toLocalDateInputValue(today);

const filters = reactive({
  branchId: '',
  companyId: '',
  from: defaultFrom,
  to: defaultTo,
  hppMethod: 'journal'
});

const loading = reactive({
  refs: false,
  report: false
});

const branchRows = ref([]);
const companyRows = ref([]);
const sections = ref({
  pendapatan: [],
  hpp: [],
  beban: [],
  lainnya: []
});
const summary = ref({
  total_pendapatan: 0,
  total_hpp: 0,
  laba_kotor: 0,
  total_beban: 0,
  laba_bersih: 0,
  total_lainnya: 0
});
const feedback = ref('');
const errorMessage = ref('');
const reportMeta = ref({
  hppMethod: 'journal',
  hppSource: 'journal',
  warnings: []
});

const hppMethodOptions = [
  { value: 'journal', label: 'Jurnal / COA' },
  { value: 'moving_average', label: 'Moving Average' },
  { value: 'fifo', label: 'FIFO' }
];

const fallbackBranchId = computed(() => getLoginBranchId(authStore.user));
const fallbackCompanyId = computed(() => getLoginCompanyId(authStore.user));
const canAccessAllBranches = computed(() => isSuperUser(authStore));
const canUseLoginScope = computed(() => !canAccessAllBranches.value);
const hppMethodLabel = computed(() => {
  if (reportMeta.value.hppMethod === 'fifo') return 'FIFO';
  if (reportMeta.value.hppMethod === 'moving_average') return 'Moving Average';
  return 'Jurnal / COA';
});
const hppSourceLabel = computed(() => reportMeta.value.hppSource === 'inventory_ledger' ? 'Kartu Stok Bernilai' : 'Jurnal');
const isLedgerHpp = computed(() => reportMeta.value.hppSource === 'inventory_ledger');

const branchOptions = computed(() =>
  getBranchOptionsForCompany(branchRows.value, authStore, filters.companyId)
);

function companyIdsForBranch(branchId) {
  if (!branchId) return [];

  const ids = new Set();
  const branch = branchRows.value.find((item) => String(item.id) === String(branchId));
  const directCompanyId = getRowCompanyId(branch);
  if (directCompanyId) ids.add(String(directCompanyId));

  companyRows.value.forEach((item) => {
    if (getRowBranchIds(item).some((id) => String(id) === String(branchId))) {
      ids.add(String(item.id));
    }
  });

  return [...ids];
}

const companyOptions = computed(() => getCompanyOptionsForScope(companyRows.value, authStore));

const reportSections = computed(() => [
  { key: 'pendapatan', title: 'Pendapatan / Penjualan', rows: sections.value.pendapatan || [], total: summary.value.total_pendapatan, totalLabel: 'Total Pendapatan' },
  { key: 'hpp', title: 'Harga Pokok Penjualan', rows: sections.value.hpp || [], total: summary.value.total_hpp, totalLabel: 'Total HPP' },
  { key: 'beban', title: 'Beban / Biaya Operasional', rows: sections.value.beban || [], total: summary.value.total_beban, totalLabel: 'Total Beban' },
  { key: 'pendapatan_lain', title: 'Pendapatan Lainnya', rows: sections.value.pendapatan_lain || [], total: summary.value.total_pendapatan_lain || 0, totalLabel: 'Total Pendapatan Lainnya' },
  { key: 'beban_lain', title: 'Beban Lainnya', rows: sections.value.beban_lain || [], total: summary.value.total_beban_lain || 0, totalLabel: 'Total Beban Lainnya' },
  { key: 'lainnya', title: 'Akun Lainnya Belum Terklasifikasi', rows: sections.value.lainnya || [], total: summary.value.total_lainnya, totalLabel: 'Total Lainnya' }
]);


const previousReport=ref(null),previousPeriod=ref(null),exportOpen=ref(false);
const comparisonDefinitions=[{'key': 'pendapatan', 'title': 'Pendapatan / Penjualan', 'summaryKey': 'total_pendapatan'}, {'key': 'hpp', 'title': 'Harga Pokok Penjualan', 'summaryKey': 'total_hpp'}, {'key': 'beban', 'title': 'Beban Operasional', 'summaryKey': 'total_beban'}, {'key': 'pendapatan_lain', 'title': 'Pendapatan Lainnya', 'summaryKey': 'total_pendapatan_lain'}, {'key': 'beban_lain', 'title': 'Beban Lainnya', 'summaryKey': 'total_beban_lain'}, {'key': 'lainnya', 'title': 'Belum Terklasifikasi', 'summaryKey': 'total_lainnya'}];
const comparison=computed(()=>comparisonSections(printPayload.value,previousReport.value,comparisonDefinitions));
const comparisonTotals=computed(()=>[{label:'Laba Kotor',key:'laba_kotor'},{label:'Laba Operasional',key:'laba_operasional'},{label:'Laba / Rugi Bersih',key:'laba_bersih'}].map(r=>({label:r.label,previous:Number(previousReport.value?.summary?.[r.key]||0),current:Number(printPayload.value?.summary?.[r.key]||0)})));
const previousLabel=computed(()=>previousPeriod.value?previousPeriod.value.from+' — '+previousPeriod.value.to:'');
const currentLabel=computed(()=>loadedPrintContext.value?(loadedPrintContext.value.from||'Saldo s.d.')+' — '+loadedPrintContext.value.to:'');
const filterFields=computed(()=>[{key:'companyId',label:'Perusahaan',type:'search-select',options:companyOptions.value,disabled:isCompanyScopeLocked(authStore)},{key:'branchId',label:'Cabang',type:'search-select',options:branchOptions.value,disabled:!filters.companyId||(isBranchScopeLocked(authStore))},{key:'from',label:'Dari tanggal',type:'date'},{key:'to',label:'Sampai tanggal',type:'date'},{key:'hppMethod',label:'Dasar HPP laporan',type:'select',options:hppMethodOptions}]);
function exportReport({format,filename}){
  if (!roleMay(format === 'csv' ? 'export' : 'print')) return;
 if(!canPrint.value)return;
 const records=comparison.value.flatMap(s=>[[s.title,s.previous,s.current],...s.rows.map(r=>[(r.is_parent?'Subtotal ':r.depth?'    ':'')+(r.nomor_akun?r.nomor_akun+' · ':'')+r.nama_akun,r.previous,r.current])]);
 records.push(...comparisonTotals.value.map(r=>[r.label,r.previous,r.current]));
 records.forEach(r=>r.splice(2,0,Number(r[2]||0)-Number(r[1]||0)));
 const columns=['Keterangan','Periode Lalu ('+previousLabel.value+')','Selisih','Periode Terpilih ('+currentLabel.value+')'];
 if(format==='csv')downloadCsv(columns,records,filename);
 else if(!showFinancialPrint(filename,financialTableHtml('Laba Rugi',loadedPrintContext.value,columns,records)))errorMessage.value='Izinkan pop-up untuk membuka hasil cetak.';
}
const printPayload = ref(null);
const loadedPrintContext = ref(null);
const loadedPrintFilters = ref('');
const canPrint = computed(() => !!printPayload.value && !loading.report && loadedPrintFilters.value === JSON.stringify(filters));
function printReport() {
  if (!roleMay('print')) return;
  if (!canPrint.value) return;
  const html = profitLossHtml({ ...loadedPrintContext.value, printedAt: new Date().toLocaleString('id-ID') }, printPayload.value);
  if (!showFinancialPrint('Laba Rugi', html)) errorMessage.value = 'Izinkan pop-up untuk membuka pratinjau cetak.';
}


function formatCurrency(value) {
  const amount = Number(value || 0);
  const prefix = amount < 0 ? '-Rp ' : 'Rp ';
  return `${prefix}${numberFormatter.format(Math.abs(amount))}`;
}

async function loadReferences() {
  loading.refs = true;
  try {
    const [branchResponse, companyResponse] = await Promise.all([getBranches(), getCompanies()]);
    branchRows.value = normalizeList(unwrapResponse(branchResponse));
    companyRows.value = normalizeList(unwrapResponse(companyResponse));
    if (!filters.companyId && isCompanyScopeLocked(authStore) && fallbackCompanyId.value) {
      filters.companyId = String(fallbackCompanyId.value);
    }
    if (isBranchScopeLocked(authStore) && fallbackBranchId.value) {
      filters.branchId = String(fallbackBranchId.value);
    }
    syncBranchFromCompany();
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Referensi filter laporan belum bisa dimuat.');
  } finally {
    loading.refs = false;
  }
}

async function loadReport(background = false) {
  background = background === true;
  const refreshIsCurrent = loadReportRefresh(background, []);
  const filterSnapshot = JSON.stringify(filters);
  const contextSnapshot = reportContext(filters, companyRows.value, branchRows.value, authStore.user);
  if (!background) printPayload.value = null;if (!background) previousReport.value=null;
  if (!background) loading.report = true;
  if (!background) feedback.value = '';
  if (!background) errorMessage.value = '';

  try {
    const previous=previousRange(filters.from,filters.to);
    const [response,previousResponse]=await Promise.all([getProfitLoss({
      id_cabang: filters.branchId || undefined,
      id_perusahaan: filters.companyId || undefined,
      periode_awal: filters.from,
      periode_akhir: filters.to,
      hpp_method: filters.hppMethod
    }),getProfitLoss({
      id_cabang: filters.branchId || undefined,
      id_perusahaan: filters.companyId || undefined,
      periode_awal: previous.from,
      periode_akhir: previous.to,
      hpp_method: filters.hppMethod
    })]);
    if (background && !refreshIsCurrent()) return;
    const old=unwrapResponse(previousResponse);previousReport.value=old?.result||old||{};previousPeriod.value=previous;
    const payload = unwrapResponse(response);
    const data = payload?.result || payload || {};

    printPayload.value = data;
    loadedPrintFilters.value = filterSnapshot;
    loadedPrintContext.value = contextSnapshot;
    sections.value = {
      pendapatan: normalizeList(data.sections?.pendapatan),
      hpp: normalizeList(data.sections?.hpp),
      beban: normalizeList(data.sections?.beban),
      pendapatan_lain: normalizeList(data.sections?.pendapatan_lain),
      beban_lain: normalizeList(data.sections?.beban_lain),
      lainnya: normalizeList(data.sections?.lainnya)
    };
    summary.value = {
      total_pendapatan: Number(data.summary?.total_pendapatan || 0),
      total_hpp: Number(data.summary?.total_hpp || 0),
      laba_kotor: Number(data.summary?.laba_kotor || 0),
      total_beban: Number(data.summary?.total_beban || 0),
      laba_operasional: Number(data.summary?.laba_operasional || 0),
      total_pendapatan_lain: Number(data.summary?.total_pendapatan_lain || 0),
      total_beban_lain: Number(data.summary?.total_beban_lain || 0),
      laba_bersih: Number(data.summary?.laba_bersih || 0),
      total_lainnya: Number(data.summary?.total_lainnya || 0)
    };
    reportMeta.value = {
      hppMethod: data.hpp_method || filters.hppMethod,
      hppSource: data.hpp_source || 'journal',
      warnings: normalizeList(data.warnings)
    };

    const rowCount = reportSections.value.reduce((acc, section) => acc + section.rows.length, 0);
    if (!rowCount) {
      feedback.value = 'Belum ada jurnal laba rugi untuk filter periode ini.';
    } else if (reportMeta.value.warnings.length) {
      const ledgerWarning = reportMeta.value.hppMethod !== 'journal' && reportMeta.value.hppSource !== 'inventory_ledger';
      feedback.value = ledgerWarning
        ? `Data Kartu Stok Bernilai belum lengkap, hasil HPP dapat berbeda dari jurnal. ${reportMeta.value.warnings.join(' ')}`
        : reportMeta.value.warnings.join(' ');
    }
  } catch (error) {
    if (background) return;
    errorMessage.value = normalizeError(error, 'Laporan laba rugi belum bisa dimuat.');
    sections.value = { pendapatan: [], hpp: [], beban: [], lainnya: [] };
    reportMeta.value = { hppMethod: filters.hppMethod, hppSource: 'journal', warnings: [] };
  } finally {
    if (!background) loading.report = false;
  }
}

function resetFilters() {
  Object.assign(filters, {
    companyId: isCompanyScopeLocked(authStore) && fallbackCompanyId.value ? String(fallbackCompanyId.value) : '',
    branchId: isBranchScopeLocked(authStore) && fallbackBranchId.value ? String(fallbackBranchId.value) : '',
    from: defaultFrom,
    to: defaultTo,
    hppMethod: 'journal'
  });
  syncBranchFromCompany();
  loadReport();
}

watch(
  () => filters.companyId,
  (companyId, previousCompanyId) => {
    if (String(companyId || '') === String(previousCompanyId || '')) return;
    syncBranchFromCompany();
  }
);

function syncBranchFromCompany() {
  if (!filters.companyId) {
    if (canAccessAllBranches.value) filters.branchId = '';
    return;
  }

  if (filters.branchId && !companyIdsForBranch(filters.branchId).includes(String(filters.companyId))) {
    filters.branchId = '';
  }
}

onMounted(async () => {
  await loadReferences();
  await loadReport();
});
</script>

<template>
  <section class="space-y-6">
    <PageHeader
      title="Laba Rugi"
      description="Ringkasan pendapatan, HPP, beban, dan laba bersih dengan pilihan metode HPP jurnal, FIFO, atau moving average."
    ><button class="btn-primary" :disabled="!canPrint" v-if="roleMay('print') || roleMay('export')" @click="exportOpen=true">Ekspor &amp; Cetak</button></PageHeader>




    <FinanceFilterBar :model-value="filters" :fields="filterFields" @update:model-value="Object.assign(filters,$event)" @submit="loadReport" @reset="resetFilters" title="Filter Laba Rugi" />

    <section class="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
      <article class="panel p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-slate-400">Pendapatan</p>
        <p class="mt-3 text-lg font-semibold text-emerald-700">{{ formatCurrency(summary.total_pendapatan) }}</p>
      </article>
      <article class="panel p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-slate-400">HPP</p>
        <p class="mt-3 text-lg font-semibold text-amber-700">{{ formatCurrency(summary.total_hpp) }}</p>
        <p class="mt-1 text-xs text-slate-500">
          {{ hppMethodLabel }} - {{ hppSourceLabel }}
        </p>
      </article>
      <article class="panel p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-slate-400">Laba Kotor</p>
        <p class="mt-3 text-lg font-semibold text-slate-900 dark:text-white">{{ formatCurrency(summary.laba_kotor) }}</p>
      </article>
      <article class="panel p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-slate-400">Beban</p>
        <p class="mt-3 text-lg font-semibold text-rose-700">{{ formatCurrency(summary.total_beban) }}</p>
      </article>
      <article class="panel border-brand-200 bg-brand-50 p-5 dark:border-brand-500/30 dark:bg-brand-500/10">
        <p class="text-xs uppercase tracking-[0.25em] text-brand-700 dark:text-brand-200">Laba Bersih</p>
        <p class="mt-3 text-lg font-semibold text-brand-900 dark:text-brand-100">{{ formatCurrency(summary.laba_bersih) }}</p>
      </article>
    </section>

    <section v-if="feedback" class="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
      {{ feedback }}
    </section>
    <section v-if="errorMessage" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
      {{ errorMessage }}
    </section>

    <FinancialComparisonTable :sections="comparison" :filters="{...filters,...loadedPrintContext}" :previous-label="previousLabel" :current-label="currentLabel" :totals="comparisonTotals" :loading="loading.report" />
    <FinancialExportDialog :formats="[...(roleMay('print') ? ['pdf'] : []), ...(roleMay('export') ? ['csv'] : [])]" :open="exportOpen" name="laba-rugi" @close="exportOpen=false" @export="exportReport" />
  </section>
</template>
