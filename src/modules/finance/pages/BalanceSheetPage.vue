<script setup>
import { hasActiveRoleAction as roleActionAllowed } from '@/utils/permissionAccess';
import { useAuthStore as useRoleAuthStore } from '@/stores/auth';
const roleAuth = useRoleAuthStore();
const roleMay = (action) => roleActionAllowed(roleAuth, 'm.finance.nr', action);
import { isCompanyScopeLocked, isBranchScopeLocked } from '@/utils/businessFilterScope';
import FinancialComparisonTable from '../components/FinancialComparisonTable.vue';
import FinanceFilterBar from '../components/FinanceFilterBar.vue';
import FinancialExportDialog from '../components/FinancialExportDialog.vue';
import { downloadCsv } from '../financialExport';
import { previousRange,comparisonSections } from '../reportComparison';

import { balanceSheetHtml, reportContext, showFinancialPrint, financialTableHtml } from '@/utils/financialReportPrint';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { getBranches, getCompanies } from '@/api/master';
import { getBalanceSheet } from '@/api/finance';
import { useAuthStore } from '@/stores/auth';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { getLoginBranchId, getLoginCompanyId, getRowBranchIds, getRowCompanyId, isSuperUser } from '@/utils/accessScope';
import { getBranchOptionsForCompany, getCompanyOptionsForScope } from '@/utils/filterScope';
import { toLocalDateInputValue } from '@/utils/date';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadReportRefresh = useActiveListRefresh(loadReport, { scope: () => [filters] });


const authStore = useAuthStore();
const numberFormatter = new Intl.NumberFormat('id-ID');
const today = toLocalDateInputValue();
const defaultFrom=today.slice(0,8)+'01';

const filters = reactive({
  branchId: '',
  companyId: '',
  to: today,from:defaultFrom
});

const loading = reactive({
  refs: false,
  report: false
});

const branchRows = ref([]);
const companyRows = ref([]);
const sections = ref({
  aset: [],
  kewajiban: [],
  ekuitas: [],
  lainnya: []
});
const summary = ref({
  total_aset: 0,
  total_kewajiban: 0,
  total_ekuitas_murni: 0,
  laba_berjalan: 0,
  total_ekuitas: 0,
  total_kewajiban_ekuitas: 0,
  selisih: 0,
  total_lainnya: 0
});
const feedback = ref('');
const errorMessage = ref('');

const fallbackBranchId = computed(() => getLoginBranchId(authStore.user));
const fallbackCompanyId = computed(() => getLoginCompanyId(authStore.user));
const canAccessAllBranches = computed(() => isSuperUser(authStore));
const canUseLoginScope = computed(() => !canAccessAllBranches.value);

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
  { key: 'aset', title: 'Aset', rows: sections.value.aset || [], total: summary.value.total_aset, totalLabel: 'Total Aset' },
  { key: 'kewajiban', title: 'Kewajiban', rows: sections.value.kewajiban || [], total: summary.value.total_kewajiban, totalLabel: 'Total Kewajiban' },
  { key: 'ekuitas', title: 'Ekuitas', rows: sections.value.ekuitas || [], total: summary.value.total_ekuitas, totalLabel: 'Total Ekuitas' },
  { key: 'lainnya', title: 'Akun Belum Terklasifikasi', rows: sections.value.lainnya || [], total: summary.value.total_lainnya, totalLabel: 'Total Lainnya' }
]);

const isBalanced = computed(() => Math.abs(Number(summary.value.selisih || 0)) < 0.01);


const previousReport=ref(null),previousPeriod=ref(null),exportOpen=ref(false);
const comparisonDefinitions=[{'key': 'aset', 'title': 'Aset', 'summaryKey': 'total_aset'}, {'key': 'kewajiban', 'title': 'Kewajiban', 'summaryKey': 'total_kewajiban'}, {'key': 'ekuitas', 'title': 'Ekuitas', 'summaryKey': 'total_ekuitas'}, {'key': 'lainnya', 'title': 'Belum Terklasifikasi', 'summaryKey': 'total_lainnya'}];
const comparison=computed(()=>comparisonSections(printPayload.value,previousReport.value,comparisonDefinitions));
const comparisonTotals=computed(()=>[{label:'Total Kewajiban dan Ekuitas',key:'total_kewajiban_ekuitas'},{label:'Selisih Neraca',key:'selisih'}].map(r=>({label:r.label,previous:Number(previousReport.value?.summary?.[r.key]||0),current:Number(printPayload.value?.summary?.[r.key]||0)})));
const previousLabel=computed(()=>previousPeriod.value?previousPeriod.value.from+' — '+previousPeriod.value.to:'');
const currentLabel=computed(()=>loadedPrintContext.value?(loadedPrintContext.value.from||'Saldo s.d.')+' — '+loadedPrintContext.value.to:'');
const filterFields=computed(()=>[{key:'companyId',label:'Perusahaan',type:'search-select',options:companyOptions.value,disabled:isCompanyScopeLocked(authStore)},{key:'branchId',label:'Cabang',type:'search-select',options:branchOptions.value,disabled:!filters.companyId||(isBranchScopeLocked(authStore))},{key:'from',label:'Dari tanggal',type:'date'},{key:'to',label:'Sampai tanggal',type:'date'}]);
function exportReport({format,filename}){
  if (!roleMay(format === 'csv' ? 'export' : 'print')) return;
 if(!canPrint.value)return;
 const records=comparison.value.flatMap(s=>[[s.title,s.previous,s.current],...s.rows.map(r=>[(r.is_parent?'Subtotal ':r.depth?'    ':'')+(r.nomor_akun?r.nomor_akun+' · ':'')+r.nama_akun,r.previous,r.current])]);
 records.push(...comparisonTotals.value.map(r=>[r.label,r.previous,r.current]));
 records.forEach(r=>r.splice(2,0,Number(r[2]||0)-Number(r[1]||0)));
 const columns=['Keterangan','Periode Lalu ('+previousLabel.value+')','Selisih','Periode Terpilih ('+currentLabel.value+')'];
 if(format==='csv')downloadCsv(columns,records,filename);
 else if(!showFinancialPrint(filename,financialTableHtml('Neraca',loadedPrintContext.value,columns,records)))errorMessage.value='Izinkan pop-up untuk membuka hasil cetak.';
}
const printPayload = ref(null);
const loadedPrintContext = ref(null);
const loadedPrintFilters = ref('');
const canPrint = computed(() => !!printPayload.value && !loading.report && loadedPrintFilters.value === JSON.stringify(filters));
function printReport() {
  if (!roleMay('print')) return;
  if (!canPrint.value) return;
  const html = balanceSheetHtml({ ...loadedPrintContext.value, printedAt: new Date().toLocaleString('id-ID') }, printPayload.value);
  if (!showFinancialPrint('Neraca', html)) errorMessage.value = 'Izinkan pop-up untuk membuka pratinjau cetak.';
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
    errorMessage.value = normalizeError(error, 'Referensi filter neraca belum bisa dimuat.');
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
    const [response,previousResponse]=await Promise.all([getBalanceSheet({
      id_cabang: filters.branchId || undefined,
      id_perusahaan: filters.companyId || undefined,
      tanggal_akhir: filters.to
    }),getBalanceSheet({
      id_cabang: filters.branchId || undefined,
      id_perusahaan: filters.companyId || undefined,
      tanggal_akhir: previous.to
    })]);
    if (background && !refreshIsCurrent()) return;
    const old=unwrapResponse(previousResponse);previousReport.value=old?.result||old||{};previousPeriod.value={from:'Saldo s.d.',to:previous.to};
    const payload = unwrapResponse(response);
    const data = payload?.result || payload || {};

    printPayload.value = data;
    loadedPrintFilters.value = filterSnapshot;
    loadedPrintContext.value = contextSnapshot;
    sections.value = {
      aset: normalizeList(data.sections?.aset),
      kewajiban: normalizeList(data.sections?.kewajiban),
      ekuitas: normalizeList(data.sections?.ekuitas),
      lainnya: normalizeList(data.sections?.lainnya)
    };
    summary.value = {
      total_aset: Number(data.summary?.total_aset || 0),
      total_kewajiban: Number(data.summary?.total_kewajiban || 0),
      total_ekuitas_murni: Number(data.summary?.total_ekuitas_murni || 0),
      laba_berjalan: Number(data.summary?.laba_berjalan || 0),
      total_ekuitas: Number(data.summary?.total_ekuitas || 0),
      total_kewajiban_ekuitas: Number(data.summary?.total_kewajiban_ekuitas || 0),
      selisih: Number(data.summary?.selisih || 0),
      total_lainnya: Number(data.summary?.total_lainnya || 0)
    };

    if (data.warnings?.length) feedback.value = data.warnings.join(' ');
    const rowCount = reportSections.value.reduce((acc, section) => acc + section.rows.length, 0);
    if (!rowCount) {
      feedback.value = 'Belum ada jurnal neraca untuk filter ini.';
    }
  } catch (error) {
    if (background) return;
    errorMessage.value = normalizeError(error, 'Laporan neraca belum bisa dimuat.');
    sections.value = { aset: [], kewajiban: [], ekuitas: [], lainnya: [] };
  } finally {
    if (!background) loading.report = false;
  }
}

function resetFilters() {
  Object.assign(filters, {
    companyId: isCompanyScopeLocked(authStore) && fallbackCompanyId.value ? String(fallbackCompanyId.value) : '',
    branchId: isBranchScopeLocked(authStore) && fallbackBranchId.value ? String(fallbackBranchId.value) : '',
    to: today,from:defaultFrom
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
      title="Neraca"
      description="Laporan posisi keuangan berdasarkan jurnal sampai tanggal tertentu, lengkap dengan validasi Aset = Kewajiban + Ekuitas."
    ><button class="btn-primary" :disabled="!canPrint" v-if="roleMay('print') || roleMay('export')" @click="exportOpen=true">Ekspor &amp; Cetak</button></PageHeader>




    <FinanceFilterBar :model-value="filters" :fields="filterFields" @update:model-value="Object.assign(filters,$event)" @submit="loadReport" @reset="resetFilters" title="Filter Neraca" />

    <section class="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
      <article class="panel p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-slate-400">Total Aset</p>
        <p class="mt-3 text-lg font-semibold text-emerald-700">{{ formatCurrency(summary.total_aset) }}</p>
      </article>
      <article class="panel p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-slate-400">Kewajiban</p>
        <p class="mt-3 text-lg font-semibold text-amber-700">{{ formatCurrency(summary.total_kewajiban) }}</p>
      </article>
      <article class="panel p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-slate-400">Ekuitas</p>
        <p class="mt-3 text-lg font-semibold text-sky-700">{{ formatCurrency(summary.total_ekuitas) }}</p>
      </article>
      <article class="panel p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-slate-400">Kewajiban + Ekuitas</p>
        <p class="mt-3 text-lg font-semibold text-slate-900 dark:text-white">{{ formatCurrency(summary.total_kewajiban_ekuitas) }}</p>
      </article>
      <article :class="['panel p-5', isBalanced ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10' : 'border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10']">
        <p :class="['text-xs uppercase tracking-[0.25em]', isBalanced ? 'text-emerald-700 dark:text-emerald-200' : 'text-rose-700 dark:text-rose-200']">Selisih</p>
        <p :class="['mt-3 text-lg font-semibold', isBalanced ? 'text-emerald-900 dark:text-emerald-100' : 'text-rose-900 dark:text-rose-100']">{{ formatCurrency(summary.selisih) }}</p>
      </article>
    </section>

    <section v-if="feedback" class="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
      {{ feedback }}
    </section>
    <section v-if="errorMessage" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
      {{ errorMessage }}
    </section>

    <FinancialComparisonTable :sections="comparison" :filters="{...filters,...loadedPrintContext}" :previous-label="previousLabel" :current-label="currentLabel" :totals="comparisonTotals" :loading="loading.report" />
    <FinancialExportDialog :formats="[...(roleMay('print') ? ['pdf'] : []), ...(roleMay('export') ? ['csv'] : [])]" :open="exportOpen" name="neraca" @close="exportOpen=false" @export="exportReport" />
  </section>
</template>
