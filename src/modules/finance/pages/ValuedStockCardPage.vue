<script setup>
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';
import { hasMenuAction } from '@/utils/permissionAccess';
import { scopeBranchMasterRows } from '@/utils/businessFilterScope';

import { computed, onMounted, reactive, ref, watch } from 'vue';
import { getValuedStockCard } from '@/api/finance';
import { getBranches, getCompanies, getPrincipals, getProductOptions } from '@/api/master';
import { useAuthStore } from '@/stores/auth';
import { getLoginBranchId, getLoginCompanyId, getRowBranchIds, getRowCompanyId, isSuperUser, scopeRowsByLoginBranch, getRowCompanyIds } from '@/utils/accessScope';
import { getCompanyOptionsForScope } from '@/utils/filterScope';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { firstLocalDayOfMonth, toLocalDateInputValue } from '@/utils/date';
import { reportContext, reportDate, showFinancialPrint } from '@/utils/financialReportPrint';
import '../stockCard.css';
import PageHeader from '@/shared/components/PageHeader.vue';
import FinanceFilterBar from '../components/FinanceFilterBar.vue';
import StockCardRecap from '../components/StockCardRecap.vue';
import StockCardDetail from '../components/StockCardDetail.vue';
import FinancialExportDialog from '../components/FinancialExportDialog.vue';
import { downloadCsv } from '../financialExport';
import { stockTotals, stockNumber, stockMoney, stockRecapExport, stockPrintHtml } from '../stockCardView';

const auth = useAuthStore();
const today = new Date();
const defaults = { from: toLocalDateInputValue(firstLocalDayOfMonth(today)), to: toLocalDateInputValue(today) };
const filters = reactive({ companyId:'', branchId:'', principalId:'', productId:'', hppMethod:'fifo', ...defaults, search:'' });
const companies=ref([]), branches=ref([]), principals=ref([]), products=ref([]), cards=ref([]);
const busy=ref(false), refsBusy=ref(false), error=ref(''), warnings=ref([]), loaded=ref(null);
const detailOpen=ref(false), detailProduct=ref(null), detailRows=ref([]), detailBusy=ref(false), detailError=ref(''), detailWarnings=ref([]), detailComplete=ref(false);
const exportOpen=ref(false), exportData=ref(null);
let requestId=0, detailRequestId=0;
const companyOptions = computed(() => getCompanyOptionsForScope(companies.value,auth));
function companyIdsForBranch(branchId) {
  const ids=new Set();
  const direct=getRowCompanyId(branches.value.find(row=>String(row.id)===String(branchId)));
  if (direct) ids.add(String(direct));
  companies.value.forEach(row=>{ if(getRowBranchIds(row).some(id=>String(id)===String(branchId))) ids.add(String(row.id)); });
  return [...ids];
}
const branchOptions=computed(()=>scopeBranchMasterRows(branches.value,auth).filter(row=>!filters.companyId||companyIdsForBranch(row.id).includes(String(filters.companyId))).map(row=>({value:String(row.id),label:`${row.kode||'-'} - ${row.nama||row.nama_cabang||'Cabang'}`})));
const principalOptions=computed(()=>principals.value.filter(row=>!filters.companyId||getRowCompanyIds(row).includes(String(filters.companyId))).map(row=>({value:String(row.id),label:row.nama||row.nama_principal||`Principal ${row.id}`})));
const productOptions=computed(()=>products.value.filter(row=>!filters.principalId||String(row.id_principal||row.principal_id||'')===String(filters.principalId)).map(row=>({value:String(row.id||row.id_produk||''),label:[row.kode_sku||row.kode,row.nama||row.nama_produk].filter(Boolean).join(' - ')})).filter(row=>row.value));
const fields=computed(()=>[
  {key:'companyId',label:'Perusahaan',type:'search-select',options:companyOptions.value,loading:refsBusy.value},
  {key:'branchId',label:'Cabang',type:'search-select',options:branchOptions.value,disabled:false,loading:refsBusy.value},
  {key:'principalId',label:'Principal',type:'search-select',options:principalOptions.value,loading:refsBusy.value},
  {key:'productId',label:'Produk',type:'search-select',options:productOptions.value,loading:refsBusy.value},
  {key:'from',label:'Dari tanggal',type:'date'}, {key:'to',label:'Sampai tanggal',type:'date'},
  {key:'hppMethod',label:'Dasar nilai persediaan',type:'select',disableAllOption:true,options:[{value:'fifo',label:'FIFO'},{value:'moving_average',label:'Moving Average'}]},
  {key:'search',label:'Cari produk',placeholder:'SKU, nama produk, principal, cabang…'}
]);
const requestKey = value => JSON.stringify(Object.fromEntries(Object.entries(value).filter(([key])=>key!=='search')));
const stale = computed(()=>!!loaded.value&&loaded.value.key!==requestKey(filters));
const filteredCards=computed(()=>{const query=filters.search.trim().toLowerCase();return cards.value.filter(row=>!query||[row.kode_sku,row.produk,row.principal,row.perusahaan,row.cabang].join(' ').toLowerCase().includes(query));});
const totals=computed(()=>stockTotals(filteredCards.value));
const summaryCards=computed(()=>[
  ['Saldo Awal',stockNumber(totals.value.opening_qty)],['Nilai Saldo Awal',stockMoney(totals.value.opening_value)],
  ['Kuantitas Masuk',stockNumber(totals.value.qty_in)],['Kuantitas Keluar',stockNumber(totals.value.qty_out)],
  ['Saldo Akhir',stockNumber(totals.value.closing_qty)],['Nilai Saldo Akhir',stockMoney(totals.value.closing_value)]
]);
const formats=computed(()=>['pdf','csv'].filter(format=>hasMenuAction(auth, 'm.finance.ks', format==='pdf'?'print':'export', 'finance.recap')));
const canExport=computed(()=>!!loaded.value&&!busy.value&&!stale.value&&!error.value&&formats.value.length>0);
const context=computed(()=>loaded.value?.context||{});
const params = value => ({view:'stock_card',periode_awal:value.from,periode_akhir:value.to,id_cabang:value.branchId||undefined,id_perusahaan:value.companyId||undefined,id_principal:value.principalId||undefined,id_produk:value.productId||undefined,hpp_method:value.hppMethod,limit:5000});
function payload(response) { const data=unwrapResponse(response); return data?.result||data||{}; }
const loadRefresh = useActiveListRefresh(load, {
  scope: () => [requestKey(filters)],
  enabled: () => !busy.value && !detailOpen.value && !stale.value
});
async function load(background = false) {
  background = background === true;
  const current = loadRefresh(background, []);
  const snapshot={...filters};
  if(!snapshot.from||!snapshot.to||snapshot.from>snapshot.to){error.value='Isi rentang tanggal yang valid; tanggal awal tidak boleh melewati tanggal akhir.';return;}
  const id=++requestId;
  if (!background) { busy.value=true;error.value='';detailOpen.value=false;detailRequestId++; }
  try {
    const data=payload(await getValuedStockCard(params(snapshot)));
    if(id!==requestId || (background && !current()))return;
    if(!Array.isArray(data.stock_card))throw new Error('Pembaruan kartu stok belum tersedia. Muat ulang setelah API selesai diperbarui.');
    cards.value=data.stock_card;warnings.value=normalizeList(data.warnings).filter(w=>!String(w).startsWith('Data dibatasi'));
    loaded.value={key:requestKey(snapshot),filters:snapshot,context:{...reportContext(snapshot,companies.value,branches.value,auth.user),method:snapshot.hppMethod==='moving_average'?'Moving Average':'FIFO'}};
  } catch(err) { if(!background && id===requestId){error.value=normalizeError(err,'Kartu stok belum bisa dimuat.');cards.value=[];loaded.value=null;} }
  finally { if(!background && id===requestId)busy.value=false; }
}
function reset() { Object.assign(filters,{companyId:!isSuperUser(auth)?String(getLoginCompanyId(auth.user)||''):'',branchId:String(getLoginBranchId(auth.user)||''),principalId:'',productId:'',hppMethod:'fifo',...defaults,search:''});load(); }
async function openDetail(product) {
  const id=++detailRequestId;
  detailProduct.value=product;detailRows.value=[];detailError.value='';detailWarnings.value=[];detailComplete.value=false;detailBusy.value=true;detailOpen.value=true;
  const snapshot={...loaded.value.filters,companyId:String(product.id_perusahaan||''),branchId:String(product.id_cabang||''),principalId:String(product.id_principal||''),productId:String(product.id_produk)};
  try {
    const data=payload(await getValuedStockCard(params(snapshot)));if(id!==detailRequestId)return;
    detailProduct.value=(data.stock_card||[]).find(row=>row.key===product.key)||product;
    detailRows.value=normalizeList(data.rows);detailWarnings.value=normalizeList(data.warnings);
    detailComplete.value=Number(data.row_count??detailRows.value.length)<=detailRows.value.length;
  } catch(err) { if(id===detailRequestId)detailError.value=normalizeError(err,'Rincian kartu stok belum bisa dimuat.'); }
  finally { if(id===detailRequestId)detailBusy.value=false; }
}
function openExport(detail) {
  if(!canExport.value)return;
  exportData.value=detail?{...detail,context:{...context.value,company:detailProduct.value.perusahaan,branch:detailProduct.value.cabang}}:{title:'Kartu Stok',...stockRecapExport(filteredCards.value)};
  exportOpen.value=true;
}
function exportReport({format,filename}) {
  if(!canExport.value||!formats.value.includes(format)||!exportData.value)return;
  const data=exportData.value;
  if(format==='csv')downloadCsv(data.columns,data.values,filename);
  else if(!showFinancialPrint(filename,stockPrintHtml(data.title,data.context||context.value,data.columns,data.values)))error.value='Izinkan pop-up untuk membuka hasil cetak.';
}
watch(()=>filters.companyId,()=>{
  if(filters.branchId&&!branchOptions.value.some(row=>row.value===String(filters.branchId)))filters.branchId='';
  filters.principalId='';filters.productId='';
});
watch(()=>filters.principalId,()=>{filters.productId='';});
onMounted(async()=>{
  refsBusy.value=true;
  try {
    const [c,b,p,pr]=await Promise.all([getCompanies(),getBranches(),getPrincipals(),getProductOptions({limit:5000, status:'all'})]);
    companies.value=normalizeList(unwrapResponse(c));branches.value=normalizeList(unwrapResponse(b));principals.value=normalizeList(unwrapResponse(p));products.value=normalizeList(unwrapResponse(pr));
    if(!isSuperUser(auth)){filters.companyId=String(getLoginCompanyId(auth.user)||'');filters.branchId=String(getLoginBranchId(auth.user)||'');}
  }catch(err){error.value=normalizeError(err,'Referensi kartu stok belum bisa dimuat.');}
  finally{refsBusy.value=false;}
  await load();
});
</script>
<template>
  <section class="space-y-6 min-w-0">
    <PageHeader title="Kartu Stok" description="Rekap saldo dan pergerakan persediaan per principal, dilengkapi detail batch dan histori mutasi.">
      <button class="btn-secondary" :disabled="busy||refsBusy" @click="load">Muat ulang</button>
      <button class="btn-primary" :disabled="!canExport" @click="openExport()">Ekspor &amp; Cetak</button>
    </PageHeader>
    <FinanceFilterBar title="Filter Kartu Stok" :model-value="filters" :fields="fields" @update:model-value="Object.assign(filters,$event)" @submit="load" @reset="reset" />
    <p v-if="error" role="alert" class="stock-card-error">{{error}}</p>
    <p v-if="stale" role="status" class="stock-card-warning">Filter berubah. Klik Terapkan untuk memperbarui laporan.</p>
    <p v-for="warning in warnings" :key="warning" role="status" class="stock-card-warning">{{warning}}</p>
    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
      <article v-for="[label,value] in summaryCards" :key="label" class="panel p-5"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{{label}}</p><p class="mt-3 text-lg font-semibold">{{value}}</p></article>
    </div>
    <p v-if="loaded" class="text-sm text-slate-500 dark:text-slate-400">Periode {{reportDate(context.from)}} – {{reportDate(context.to)}} · {{context.method}} · Kuantitas dalam satuan dasar master produk.</p>
    <StockCardRecap :rows="filteredCards" :loading="busy" @detail="openDetail" />
    <StockCardDetail :open="detailOpen" :product="detailProduct" :rows="detailRows" :loading="detailBusy" :error="detailError" :warnings="detailWarnings" :period="loaded?.filters" :can-export="canExport&&detailComplete" @close="detailOpen=false;detailRequestId++" @export="openExport" />
    <FinancialExportDialog :open="exportOpen" :name="detailOpen?'kartu-stok-detail':'kartu-stok'" :formats="formats" @close="exportOpen=false" @export="exportReport" />
  </section>
</template>
