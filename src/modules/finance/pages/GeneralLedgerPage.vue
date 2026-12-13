<script setup>
import { hasActiveRoleAction as roleActionAllowed } from '@/utils/permissionAccess';
import { useAuthStore as useRoleAuthStore } from '@/stores/auth';
const roleAuth = useRoleAuthStore();
const roleMay = (action) => roleActionAllowed(roleAuth, 'm.finance.bb', action);
import { coaReporting,statementLabel,debitCreditBalance } from '../coaReporting';
import { getCompanyOptionsForScope,getBranchOptionsForCompany } from '@/utils/filterScope';
import { useRoute } from 'vue-router';
const route=useRoute();
import FinanceFilterBar from '../components/FinanceFilterBar.vue';
import FinancialExportDialog from '../components/FinancialExportDialog.vue';
import { downloadCsv } from '../financialExport';
import { generalLedgerHtml, reportContext, showFinancialPrint } from '@/utils/financialReportPrint';
import { computed, onMounted, reactive, ref, watch, nextTick } from 'vue';
import { getBranches, getCompanies } from '@/api/master';
import { getAccountCoaList, getGeneralLedger } from '@/api/finance';
import { useAuthStore } from '@/stores/auth';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { getLoginBranchId, getRowBranchIds, getRowCompanyId, hasMultiBusinessScope, hasSupervisorSalesScope, isSuperUser, scopeRowsByLoginBranch } from '@/utils/accessScope';
import { firstLocalDayOfMonth, toLocalDateInputValue } from '@/utils/date';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadLedgerRefresh = useActiveListRefresh(loadLedger);


const authStore = useAuthStore();
const today = new Date();
const defaultFrom = toLocalDateInputValue(firstLocalDayOfMonth(today));
const defaultTo = toLocalDateInputValue(today);

const form = reactive({
  coaId: '',
  branchId: '',
  companyId: '',
  from: defaultFrom,
  to: defaultTo
});

const coaRows = ref([]);
const companyRows = ref([]);
const branchRows = ref([]);
const ledgerRows = ref([]);
const summary = ref({
  saldo_awal: 0,
  total_debet: 0,
  total_kredit: 0,
  saldo_akhir: 0
});
const loading = reactive({
  options: false,
  ledger: false
});
const feedback = ref('');
const errorMessage = ref('');

const fallbackBranchId = computed(() => getLoginBranchId(authStore.user));
const canAccessAllBranches = computed(() => isSuperUser(authStore));
const shouldLockBusinessScope = computed(() => !canAccessAllBranches.value && !hasSupervisorSalesScope(authStore.user) && !hasMultiBusinessScope(authStore.user));

const coaOptions = computed(() =>
  coaRows.value.map((item) => ({
    value: String(item.id_coa || item.id || ''),
    label: `${item.nomor_akun || item.kode || '-'} - ${item.nama_akun || item.nama || 'Akun'}`
  }))
);

const branchOptions=computed(()=>getBranchOptionsForCompany(branchRows.value,authStore,form.companyId,false,companyRows.value));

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

const companyOptions=computed(()=>getCompanyOptionsForScope(companyRows.value,authStore));

const tableRows = computed(() =>
  ledgerRows.value.map((item, index) => ({
    ...item,
    row_key: `${item.isParent ? 'parent' : 'child'}-${item.coa_id || 0}-${item.id_jurnal_detail || index}`,
    tanggal_label: item.tanggal || '-',
    akun_label: item.isParent ? `${item.nomor_akun || ''} ${item.nama_akun || ''}`.trim() : item.nama_akun || '-',
    keterangan_label: item.keterangan || '-',
    debit_label: item.isParent ? '' : formatCurrency(item.debit),
    kredit_label: item.isParent ? '' : formatCurrency(item.kredit),
    saldo_label: item.isParent ? '' : sideBalance(item.saldo_kumulatif),
    modul_label: item.isParent ? '' : (item.modul || '-')
  }))
);

const accountSummaries=computed(()=>printPayload.value?.account_summaries||[]);
function sideBalance(n){const b=debitCreditBalance(n);return formatCurrency(b.amount)+' '+b.side;}
const netMovement = computed(() => Number(summary.value.total_debet || 0) - Number(summary.value.total_kredit || 0));
const filterLabel = computed(() => {
  const branch = branchOptions.value.find((item) => String(item.value) === String(form.branchId))?.label || 'Semua cabang';
  const company = companyOptions.value.find((item) => String(item.value) === String(form.companyId))?.label || 'Semua perusahaan';
  const account = coaOptions.value.find((item) => String(item.value) === String(form.coaId))?.label || 'Semua akun';
  return `${account} / ${branch} / ${company}`;
});


const exportOpen=ref(false);
const filterFields=computed(()=>[{key:'coaId',label:'Akun COA',type:'search-select',options:coaOptions.value},{key:'companyId',label:'Perusahaan',type:'search-select',options:companyOptions.value},{key:'branchId',label:'Cabang',type:'search-select',options:branchOptions.value,disabled:shouldLockBusinessScope.value&&!!fallbackBranchId.value},{key:'from',label:'Dari tanggal',type:'date'},{key:'to',label:'Sampai tanggal',type:'date'}]);
function exportReport({format,filename}){
  if (!roleMay(format === 'csv' ? 'export' : 'print')) return;
 if(!canPrint.value)return;
 if(format==='pdf'){printReport(filename);return;}
 const records=(printPayload.value.result||[]).filter(r=>!r.isParent).map(r=>[r.nama_perusahaan,r.nama_cabang,String(r.tanggal||'').slice(0,10),r.id_jurnal,r.nomor_akun,r.nama_akun,r.keterangan,Number(r.debit||0),Number(r.kredit||0),Number(r.saldo_kumulatif||0)]);
 downloadCsv(['Perusahaan','Cabang','Tanggal','Jurnal','Kode Akun','Akun','Keterangan','Debit','Kredit','Saldo'],records,filename);
}
const printPayload = ref(null);
const loadedPrintContext = ref(null);
const loadedPrintFilters = ref('');
const canPrint = computed(() => !!printPayload.value && !loading.ledger && loadedPrintFilters.value === JSON.stringify(form));
function printReport(filename='Buku Besar') {
  if (!roleMay('print')) return;
  if (!canPrint.value) return;
  const html = generalLedgerHtml({ ...loadedPrintContext.value, printedAt: new Date().toLocaleString('id-ID') }, printPayload.value);
  if (!showFinancialPrint(filename, html)) errorMessage.value = 'Izinkan pop-up untuk membuka pratinjau cetak.';
}
const ledgerWarnings = ref([]);

function formatCurrency(value) {
  return `Rp ${new Intl.NumberFormat('id-ID').format(Number(value || 0))}`;
}

function resetFilters() {
  form.coaId = '';
  form.branchId = shouldLockBusinessScope.value && fallbackBranchId.value ? String(fallbackBranchId.value) : '';
  form.companyId = '';
  form.from = defaultFrom;
  form.to = defaultTo;
  loadLedger();
}

async function loadOptions() {
  loading.options = true;
  try {
    const [coaResponse, companyResponse, branchResponse] = await Promise.all([
      getAccountCoaList({ include_children: 'true' }),
      getCompanies(),
      getBranches()
    ]);

    coaRows.value = normalizeList(unwrapResponse(coaResponse));
    companyRows.value = normalizeList(unwrapResponse(companyResponse));
    branchRows.value = normalizeList(unwrapResponse(branchResponse));
    if (shouldLockBusinessScope.value && fallbackBranchId.value) {
      form.branchId = String(fallbackBranchId.value);
    }
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Referensi akun dan cabang belum bisa dimuat.');
  } finally {
    loading.options = false;
  }
}

async function loadLedger(background = false) {
  background = background === true;
  const refreshIsCurrent = loadLedgerRefresh(background, []);
  const filterSnapshot = JSON.stringify(form);
  const contextSnapshot = reportContext(form, companyRows.value, branchRows.value, authStore.user);
  if (!background) printPayload.value = null;
  if (!background) loading.ledger = true;
  if (!background) feedback.value = '';
  if (!background) errorMessage.value = '';

  try {
    const response = await getGeneralLedger({
      id_coa: form.coaId || undefined,
      id_cabang: form.branchId || undefined,
      id_perusahaan: form.companyId || undefined,
      periode_awal: form.from,
      periode_akhir: form.to
    });
    if (background && !refreshIsCurrent()) return;
    const rawPayload = response?.data || {};
    const payload =
      rawPayload?.data && typeof rawPayload.data === 'object'
        ? rawPayload.data
        : rawPayload;

    printPayload.value = payload;
    ledgerWarnings.value = payload?.warnings || [];
    loadedPrintFilters.value = filterSnapshot;
    loadedPrintContext.value = contextSnapshot;
    ledgerRows.value = normalizeList(payload?.result ?? payload);
    summary.value = {
      saldo_awal: Number(payload?.summary?.saldo_awal || 0),
      total_debet: Number(payload?.summary?.total_debet || 0),
      total_kredit: Number(payload?.summary?.total_kredit || 0),
      saldo_akhir: Number(payload?.summary?.saldo_akhir || 0)
    };

    if (!ledgerRows.value.length) {
      feedback.value = 'Belum ada data buku besar untuk filter yang dipilih.';
    }
  } catch (error) {
    if (background) return;
    ledgerRows.value = [];
    summary.value = {
      saldo_awal: 0,
      total_debet: 0,
      total_kredit: 0,
      saldo_akhir: 0
    };
    errorMessage.value = normalizeError(error, 'Buku besar belum bisa dimuat.');
  } finally {
    if (!background) loading.ledger = false;
  }
}

onMounted(async () => {
  await loadOptions();
  if(route.query.companyId)form.companyId=String(route.query.companyId);
  if(route.query.branchId)form.branchId=String(route.query.branchId);
  await nextTick();
  if(route.query.coaId)form.coaId=String(route.query.coaId);
  if(route.query.from)form.from=String(route.query.from);
  if(route.query.to)form.to=String(route.query.to);
  await loadLedger();
});

watch(
  () => form.companyId,
  (value) => {
    if (value && form.branchId && !companyIdsForBranch(form.branchId).includes(String(value))) {
      form.companyId = '';
    }
  }
);

watch(
  () => form.branchId,
  (branchId, previousBranchId) => {
    if (String(branchId || '') === String(previousBranchId || '')) return;
    if(form.companyId&&branchId&&!companyIdsForBranch(branchId).includes(String(form.companyId)))form.companyId='';
  }
);
</script>

<template>
  <div class="space-y-6">
    <PageHeader
      title="Buku Besar"
      description="Pantau saldo awal, mutasi debit kredit, dan detail buku besar per akun dalam rentang periode yang dipilih."
    ><button class="btn-primary" :disabled="!canPrint" v-if="roleMay('print') || roleMay('export')" @click="exportOpen=true">Ekspor &amp; Cetak</button></PageHeader>

    <p v-for="warning in ledgerWarnings" :key="warning" class="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{{ warning }}</p>


    <FinanceFilterBar :model-value="form" :fields="filterFields" @update:model-value="Object.assign(form,$event)" @submit="loadLedger" @reset="resetFilters" title="Filter Buku Besar" />

    <section class="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
      <article class="panel p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-slate-400">Jumlah Baris</p>
        <p class="mt-3 text-lg font-semibold text-slate-900 dark:text-white">{{ tableRows.filter((row) => !row.isParent).length }}</p>
        <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Mutasi jurnal sesuai cakupan</p>
      </article>
      <article class="panel p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-slate-400">Saldo Awal</p>
        <p class="mt-3 text-lg font-semibold text-slate-900 dark:text-white">{{ formatCurrency(summary.saldo_awal) }}</p>
      </article>
      <article class="panel p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-slate-400">Total Debit</p>
        <p class="mt-3 text-lg font-semibold text-emerald-700">{{ formatCurrency(summary.total_debet) }}</p>
      </article>
      <article class="panel p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-slate-400">Total Kredit</p>
        <p class="mt-3 text-lg font-semibold text-rose-700">{{ formatCurrency(summary.total_kredit) }}</p>
      </article>
      <article class="panel border-brand-200 bg-brand-50 p-5">
        <p class="text-xs uppercase tracking-[0.25em] text-brand-700">Mutasi Bersih</p>
        <p class="mt-3 text-lg font-semibold text-brand-900">{{ formatCurrency(netMovement) }}</p>
        <p class="mt-1 text-xs text-brand-700">Saldo akhir {{ formatCurrency(summary.saldo_akhir) }}</p>
      </article>
    </section>

    <section v-if="feedback" class="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
      {{ feedback }}
    </section>
    <section v-if="errorMessage" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
      {{ errorMessage }}
    </section>

    <section v-if="accountSummaries.length" class="panel overflow-hidden" aria-label="Saldo per akun">
      <div class="p-4 border-b border-slate-200 dark:border-slate-800"><h2 class="font-semibold">Saldo per akun</h2><p class="text-xs mt-1 text-slate-500">Saldo awal tetap ditampilkan meskipun akun tidak memiliki mutasi pada periode ini. D = Debit, K = Kredit.</p></div>
      <div class="overflow-x-auto max-h-80"><table><thead><tr><th>Akun</th><th>Perusahaan</th><th>Saldo normal</th><th>Saldo awal</th><th>Debit</th><th>Kredit</th><th>Saldo akhir</th></tr></thead><tbody><tr v-for="a in accountSummaries" :key="a.id_perusahaan+'-'+a.coa_id"><td>{{a.nomor_akun}} · {{a.nama_akun}}</td><td>{{a.nama_perusahaan}}</td><td>{{coaReporting(a).normal_balance==='D'?'Debit':'Kredit'}}</td><td class="text-right whitespace-nowrap">{{sideBalance(a.saldo_awal)}}</td><td class="text-right whitespace-nowrap">{{formatCurrency(a.total_debet)}}</td><td class="text-right whitespace-nowrap">{{formatCurrency(a.total_kredit)}}</td><td class="text-right whitespace-nowrap font-semibold">{{sideBalance(a.saldo_akhir)}}</td></tr></tbody></table></div>
    </section>
    <section class="panel overflow-hidden">
      <div class="border-b border-slate-100 px-5 py-4">
        <h3 class="text-lg font-semibold text-slate-900 dark:text-white">Detail Transaksi Buku Besar</h3>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">{{ filterLabel }} / {{ form.from }} sampai {{ form.to }}</p>
      </div>

      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
          <thead class="bg-slate-50 dark:bg-slate-900">
            <tr>
              <th class="px-4 py-3 text-left font-medium uppercase tracking-wide text-slate-500">Tanggal</th>
              <th class="min-w-[18rem] px-4 py-3 text-left font-medium uppercase tracking-wide text-slate-500">Akun</th>
              <th class="min-w-[24rem] px-4 py-3 text-left font-medium uppercase tracking-wide text-slate-500">Keterangan</th>
              <th class="px-4 py-3 text-left font-medium uppercase tracking-wide text-slate-500">Jurnal / Faktur</th>
              <th class="px-4 py-3 text-left font-medium uppercase tracking-wide text-slate-500">Sumber Dana</th>
              <th class="px-4 py-3 text-left font-medium uppercase tracking-wide text-slate-500">Modul</th>
              <th class="px-4 py-3 text-right font-medium uppercase tracking-wide text-slate-500">Debit</th>
              <th class="px-4 py-3 text-right font-medium uppercase tracking-wide text-slate-500">Kredit</th>
              <th class="px-4 py-3 text-right font-medium uppercase tracking-wide text-slate-500">Saldo Kumulatif</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-950">
            <tr v-if="loading.ledger">
              <td colspan="9" class="px-4 py-10 text-center text-slate-500">
                Memuat data buku besar...
              </td>
            </tr>
            <tr v-else-if="!tableRows.length">
              <td colspan="9" class="px-4 py-10 text-center text-slate-500">
                Belum ada detail buku besar untuk filter yang dipilih.
              </td>
            </tr>
            <tr
              v-for="row in tableRows"
              v-else
              :key="row.row_key"
              :class="row.isParent ? 'bg-slate-100 font-semibold text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-200'"
            >
              <td class="px-4 py-3 align-top">{{ row.isParent ? '' : row.tanggal_label }}</td>
              <td class="px-4 py-3 align-top">
                <span v-if="row.isParent">{{ row.akun_label }}</span>
                <span v-else class="pl-4">{{ row.akun_label }}</span>
              </td>
              <td class="px-4 py-3 align-top">{{ row.isParent ? '' : row.keterangan_label }}</td>
              <td class="px-4 py-3 align-top"><template v-if="!row.isParent">#{{row.id_jurnal}}<small class="block">{{row.no_faktur||'—'}}</small></template></td>
              <td class="px-4 py-3 align-top">{{ row.isParent ? '' : (row.sumber_dana || '—') }}</td>
              <td class="px-4 py-3 align-top">{{ row.isParent ? '' : row.modul_label }}</td>
              <td class="px-4 py-3 text-right align-top">{{ row.debit_label }}</td>
              <td class="px-4 py-3 text-right align-top">{{ row.kredit_label }}</td>
              <td class="px-4 py-3 text-right align-top">{{ row.saldo_label }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <FinancialExportDialog :formats="[...(roleMay('print') ? ['pdf'] : []), ...(roleMay('export') ? ['csv'] : [])]" :open="exportOpen" name="buku-besar" @close="exportOpen=false" @export="exportReport" />
  </div>
</template>
