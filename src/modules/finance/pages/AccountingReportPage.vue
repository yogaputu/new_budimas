<script setup>
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';
import { coaReporting,statementLabel } from '../coaReporting';
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import api from '@/api/axios';
import { getCompanies,getBranches } from '@/api/master';
import { useAuthStore } from '@/stores/auth';
import { getCompanyOptionsForScope,getBranchOptionsForCompany } from '@/utils/filterScope';
import { normalizeError,normalizeList,unwrapResponse } from '@/utils/api';
import { isSuperUser,getLoginCompanyId,getLoginBranchId } from '@/utils/accessScope';
import { jakartaPeriod } from '@/modules/reports/utils/reportCatalog';
import { escapePrintHtml as escape } from '@/utils/printTemplates';
import { reportContext,showFinancialPrint } from '@/utils/financialReportPrint';
import PageHeader from '@/shared/components/PageHeader.vue';
import FinanceFilterBar from '../components/FinanceFilterBar.vue';
import FinancialExportDialog from '../components/FinancialExportDialog.vue';
import { downloadCsv } from '../financialExport';

const route=useRoute(),auth=useAuthStore(),kind=computed(()=>route.meta.accountingReport),title=computed(()=>kind.value==='trial-balance'?'Neraca Saldo':'Arus Kas');
const period=jakartaPeriod(),filters=reactive({companyId:'',branchId:'',from:period.dateFrom,to:period.dateTo,method:'indirect',search:'',hideZero:false,onlyParents:false});
const companies=ref([]),branches=ref([]),report=ref(null),busy=ref(false),error=ref(''),exportOpen=ref(false),page=ref(1);
const companyOptions=computed(()=>getCompanyOptionsForScope(companies.value,auth));
const branchOptions=computed(()=>getBranchOptionsForCompany(branches.value,auth,filters.companyId));
const fields=computed(()=>[{key:'search',label:'Cari',placeholder:'Cari kode / nama akun…'},{key:'companyId',label:'Perusahaan',type:'select',options:companyOptions.value},{key:'branchId',label:'Cabang',type:'select',options:branchOptions.value,disabled:!filters.companyId},{key:'from',label:'Dari tanggal',type:'date'},{key:'to',label:'Sampai tanggal',type:'date'},...(kind.value==='trial-balance'?[{key:'hideZero',label:'Sembunyikan akun tanpa saldo dan mutasi',type:'checkbox'},{key:'onlyParents',label:'Hanya akun induk',type:'checkbox'}]:[]),...(kind.value==='cash-flow'?[{key:'method',label:'Metode',type:'select',options:[{value:'indirect',label:'Tidak langsung'},{value:'direct',label:'Langsung'}]}]:[])]);
const amount=value=>{const n=Number(value||0),text='Rp '+Math.abs(n).toLocaleString('id-ID',{maximumFractionDigits:2});return n<0?'('+text+')':text;};
const activity={OPERATING:'Aktivitas Operasi',INVESTING:'Aktivitas Investasi',FINANCING:'Aktivitas Pendanaan',UNCLASSIFIED:'Belum Diklasifikasikan'};
const rows=computed(()=>{const source=kind.value==='trial-balance'?report.value?.rows:report.value?.[filters.method||'indirect'];const q=filters.search.toLowerCase();return (source||[]).filter(r=>(kind.value!=='trial-balance'||((!filters.onlyParents||r.is_parent)&&(!filters.hideZero||['opening_debit','opening_credit','debit','credit','closing_debit','closing_credit'].some(k=>Number(r[k]||0)!==0))))).filter(r=>!q||[r.nomor_akun,r.nama_akun,r.name,r.nama_perusahaan].join(' ').toLowerCase().includes(q));});
const visibleRows=computed(()=>rows.value.slice((page.value-1)*50,page.value*50));
const pageCount=computed(()=>Math.max(1,Math.ceil(rows.value.length/50)));
const summary=computed(()=>report.value?.summary||{});
const loaded=ref(null);
const exportFormats=computed(()=>['pdf','csv'].filter(format=>auth.hasPermission('finance.'+kind.value+(format==='pdf'?'.print':'.export'))));
const canExport=computed(()=>exportFormats.value.length>0&&!!report.value&&!busy.value&&loaded.value?.key===JSON.stringify({companyId:filters.companyId,branchId:filters.branchId,from:filters.from,to:filters.to,kind:kind.value}));
const loadRefresh = useActiveListRefresh(load, { scope: () => [filters, kind], enabled: () => !busy.value });
async function load(background = false) {
  background = background === true;
  const current = loadRefresh(background, []);
  if (!background) {
    busy.value = true;
    error.value = '';
    report.value = null;
    page.value = 1;
  }
  try {
    const params = { from: filters.from, to: filters.to, id_perusahaan: filters.companyId || undefined, id_cabang: filters.branchId || undefined };
    const key = JSON.stringify({ companyId: filters.companyId, branchId: filters.branchId, from: filters.from, to: filters.to, kind: kind.value });
    const context = reportContext(filters, companies.value, branches.value, auth.user);
    const response = await api.get('/api/purchase/principal-claims/accounting-workspace/' + kind.value, { params });
    if (background && !current()) return;
    report.value = response.data.data;
    loaded.value = { key, context };
  } catch (e) {
    if (!background) error.value = normalizeError(e);
  } finally {
    if (!background) busy.value = false;
  }
}
function reset(){Object.assign(filters,{companyId:'',branchId:'',from:period.dateFrom,to:period.dateTo,method:'indirect',search:'',hideZero:false,onlyParents:false});load();}
const headings=computed(()=>kind.value==='trial-balance'?['Kode','Akun','Perusahaan','Tipe / Laporan','Saldo Normal','Saldo Awal Debit','Saldo Awal Kredit','Mutasi Debit','Mutasi Kredit','Saldo Akhir Debit','Saldo Akhir Kredit']:['Aktivitas','Keterangan','Jumlah']);
function exportReport({format,filename}){
  if(!canExport.value||!exportFormats.value.includes(format))return;
  const data=rows.value.map(r=>kind.value==='trial-balance'?[r.nomor_akun,r.nama_akun,r.nama_perusahaan,(r.nama_kategori||'—')+' / '+statementLabel(coaReporting(r).report_statement),coaReporting(r).normal_balance,...['opening_debit','opening_credit','debit','credit','closing_debit','closing_credit'].map(k=>Number(r[k]||0))]:[activity[r.activity],r.name,Number(r.amount)]);
  if(format==='csv'){downloadCsv(headings.value,data,filename);return;}
  const ctx=loaded.value.context;
  const html='<!doctype html><html lang="id"><head><meta charset="utf-8"><title>'+escape(filename)+'</title><style>@page{size:A4 landscape;margin:14mm}body{font:11px Arial;color:#172033}table{width:100%;border-collapse:collapse}th,td{padding:7px;border-bottom:1px solid #ddd;text-align:left}th{background:#eef2ff}td.number{text-align:right;font-variant-numeric:tabular-nums}thead{display:table-header-group}</style></head><body><h2>'+escape(ctx.company)+'</h2><p>'+escape(ctx.address||'')+(ctx.npwp?' · NPWP '+escape(ctx.npwp):'')+'</p><h3>'+escape(title.value)+'</h3><p>'+escape(ctx.branch)+' · '+escape(filters.from)+' — '+escape(filters.to)+'</p><table><thead><tr>'+headings.value.map(h=>'<th>'+escape(h)+'</th>').join('')+'</tr></thead><tbody>'+data.map(r=>'<tr>'+r.map(v=>'<td'+(typeof v==='number'?' class="number"':'')+'>'+escape(typeof v==='number'?amount(v):v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></body></html>';
  if(!showFinancialPrint(filename,html))error.value='Izinkan pop-up untuk membuka hasil cetak.';
}
onMounted(async()=>{try{const [c,b]=await Promise.all([getCompanies(),getBranches()]);companies.value=normalizeList(unwrapResponse(c));branches.value=normalizeList(unwrapResponse(b));if(!isSuperUser(auth)){filters.companyId=String(getLoginCompanyId(auth.user)||companyOptions.value[0]?.value||'');filters.branchId=String(getLoginBranchId(auth.user)||'');}await load();}catch(e){error.value=normalizeError(e);}});
</script>

<template>
  <div class="space-y-4">
    <PageHeader :title="title" description="Laporan dari jurnal yang telah dibukukan."><button class="btn-secondary" :disabled="busy" @click="load">Muat ulang</button><button class="btn-primary" :disabled="!canExport" @click="exportOpen=true">Ekspor &amp; Cetak</button></PageHeader>
    <FinanceFilterBar :model-value="filters" :fields="fields" @update:model-value="Object.assign(filters,$event);page=1" @submit="load" @reset="reset" />
    <p v-if="error" role="alert" class="rounded border border-rose-300 bg-rose-50 p-3 text-rose-800">{{error}}</p>
    <p v-for="warning in report?.warnings||[]" :key="warning" role="status" class="rounded border border-amber-300 bg-amber-50 p-3 text-amber-900">{{warning}}</p>
    <div v-if="report" class="grid gap-3 md:grid-cols-3">
      <template v-if="kind==='trial-balance'"><div class="panel p-4">Mutasi Debit<strong class="block mt-2">{{amount(summary.debit)}}</strong></div><div class="panel p-4">Mutasi Kredit<strong class="block mt-2">{{amount(summary.credit)}}</strong></div><div class="panel p-4">Selisih Mutasi<strong class="block mt-2">{{amount(Number(summary.debit||0)-Number(summary.credit||0))}}</strong></div></template>
      <template v-else><div class="panel p-4">Kas Awal<strong class="block mt-2">{{amount(summary.opening)}}</strong></div><div class="panel p-4">Kenaikan / Penurunan Kas<strong class="block mt-2">{{amount(summary.change)}}</strong></div><div class="panel p-4">Kas Akhir<strong class="block mt-2">{{amount(summary.closing)}}</strong></div></template>
    </div>
    <p v-if="kind==='trial-balance'&&report" class="canvas-note">Induk mengakumulasi anak; total laporan hanya menghitung setiap posting sekali. Saldo akhir Debit {{amount(summary.closing_debit)}} · Kredit {{amount(summary.closing_credit)}} · Selisih {{amount(Number(summary.closing_debit||0)-Number(summary.closing_credit||0))}}.</p>
    <div v-if="kind==='cash-flow'&&report" class="grid gap-3 md:grid-cols-4"><div v-for="k in ['OPERATING','INVESTING','FINANCING','UNCLASSIFIED']" :key="k" class="panel p-4"><p class="text-xs text-slate-500">{{activity[k]}}</p><strong class="block mt-2">{{amount(summary[k.toLowerCase()])}}</strong></div></div>
    <div class="overflow-x-auto panel"><table>
      <thead><tr><th v-for="(h,i) in headings" :key="h" :class="kind==='trial-balance' ? ['min-w-[13rem] whitespace-nowrap','min-w-[20rem]'][i] : undefined">{{h}}</th></tr></thead>
      <tbody><tr v-for="(r,i) in visibleRows" :key="r.id_coa||i" :class="{'font-semibold':r.is_parent}">
        <template v-if="kind==='trial-balance'"><td>{{r.nomor_akun}}</td><td :style="{paddingLeft:(12+Number(r.depth||0)*16)+'px'}"><RouterLink :to="{path:'/finance/general-ledger',query:{coaId:r.id_coa,companyId:r.id_perusahaan,branchId:filters.branchId,from:filters.from,to:filters.to}}">{{r.nama_akun}}</RouterLink></td><td>{{r.nama_perusahaan}}</td><td>{{r.nama_kategori||'—'}}<small class="block">{{statementLabel(coaReporting(r).report_statement)}}</small></td><td>{{coaReporting(r).normal_balance==='D'?'Debit':'Kredit'}}</td><td v-for="key in ['opening_debit','opening_credit','debit','credit','closing_debit','closing_credit']" :key="key" class="text-right whitespace-nowrap">{{amount(r[key])}}</td></template>
        <template v-else><td>{{activity[r.activity]}}</td><td>{{r.name}}</td><td class="text-right whitespace-nowrap">{{amount(r.amount)}}</td></template>
      </tr><tr v-if="!visibleRows.length"><td :colspan="headings.length" class="text-center py-10">{{busy?'Memuat laporan…':'Tidak ada hasil sesuai filter.'}}</td></tr></tbody>
    </table></div>
    <nav aria-label="Halaman laporan" class="flex items-center justify-between"><span aria-live="polite">{{rows.length}} baris · Halaman {{page}} / {{pageCount}}</span><div class="flex gap-2"><button class="btn-secondary" :disabled="page<=1" @click="page--">Sebelumnya</button><button class="btn-secondary" :disabled="page>=pageCount" @click="page++">Berikutnya</button></div></nav>
    <FinancialExportDialog :open="exportOpen" :name="kind" :formats="exportFormats" @close="exportOpen=false" @export="exportReport" />
  </div>
</template>
