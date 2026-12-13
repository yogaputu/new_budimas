<script setup>
import { printPageSection } from '@/utils/directDocumentPrint';
import { reservePrintWindow as reserveDirectPrintWindow } from '@/utils/printTemplates';
import {computed,reactive,ref,watch} from 'vue';
import {principalPortal as api,claimStatus,rupiah} from '@/api/principalClaims';
import {normalizeError} from '@/utils/api';
import AppSelect2 from '@/shared/components/AppSelect2.vue';
import AppTable from '@/shared/components/AppTable.vue';
import AppModal from '@/shared/components/AppModal.vue';
const props=defineProps({kind:String,user:Object,refreshKey:Number});
const emit=defineEmits(['review-return']);
const date=new Date(),today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta'}).format(date);
const filters=reactive({id_perusahaan:'',id_cabang:'',from:today.slice(0,8)+'01',to:today,search:'',page:1});
const report=ref({columns:[],rows:[]}),busy=ref(false),error=ref(''),detail=ref(null);
let sequence=0;
const companies=computed(()=>[...new Map((props.user?.scopes||[]).map(p=>[p.id_perusahaan,{id:p.id_perusahaan,name:p.company_name}])).values()]);
const branches=computed(()=>[...new Map((props.user?.scopes||[]).filter(p=>!filters.id_perusahaan||String(p.id_perusahaan)===String(filters.id_perusahaan)).map(p=>[p.id_cabang,{id:p.id_cabang,name:p.branch_name}])).values()]);
const canExport=computed(()=>props.user?.permissions?.includes('reports.export'));
const exportTemplates=ref([]), templateId=ref('');
const returnReport=computed(()=>['purchase_returns','returns'].includes(props.kind));
const clickable=computed(()=>returnReport.value||['invoices','purchases'].includes(props.kind));
const datedReport=computed(()=>!['products','stock','customers'].includes(props.kind));
const tableColumns=computed(()=>clickable.value
 ? [...report.value.columns,{key:'action',label:'Aksi'}]
 : report.value.columns);
const detailTitle=computed(()=>({invoices:'Rincian faktur / piutang',purchases:'Rincian purchase order',returns:'Rincian retur pembelian'}[detail.value?.kind]||'Rincian dokumen'));
const amounts=['total','dibayar','retur','sisa','harga_jual_default','requested_amount','approved_amount'];
const quantities=['jumlah_total','stok_efektif','stok_wms','jumlah_good','jumlah_bad','jumlah_in_transit'];
const numberFormat=new Intl.NumberFormat('id-ID');
const dateFormat=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
function displayDate(value){
 const date=value && new Date(value+'T00:00:00Z');
 return date && Number.isFinite(date.getTime()) ? dateFormat.format(date) : value || '—';
}
async function load(){const seq=++sequence;busy.value=true;error.value='';try{const data=await api.report(props.kind,filters);if(seq===sequence)report.value=data;}catch(e){if(seq===sequence)error.value=normalizeError(e);}finally{if(seq===sequence)busy.value=false;}}
async function download(){busy.value=true;try{const r=await api.exportReport(props.kind,{...filters,template_id:templateId.value||undefined}),url=URL.createObjectURL(r.data),a=document.createElement('a');a.href=url;a.download=`principal-${props.kind}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){error.value=normalizeError(e);}finally{busy.value=false;}}
async function open(row){
 error.value='';
 try{
  const data=props.kind==='invoices'?await api.invoice(row.id):await api.reportDetail(props.kind,row.id);
  detail.value={kind:returnReport.value?'returns':props.kind,data};
 }catch(e){error.value=normalizeError(e);}
}
function reviewReturn(){
 const id=detail.value.data.id;
 detail.value=null;
 emit('review-return',id);
}
function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));}
async function printReport(){
 const popup=reserveDirectPrintWindow();if(!popup){error.value='Jendela cetak diblokir browser. Izinkan pop-up lalu coba lagi.';return;}
 busy.value=true;error.value='';
 try{
  const current=await api.printableReport(props.kind,{...filters,template_id:templateId.value||undefined});
  const {rows:allRows,columns}=current;
  const headers=columns.map(c=>`<th>${escapeHtml(c.label)}</th>`).join('');
  const body=allRows.map(row=>`<tr>${columns.map(c=>`<td>${escapeHtml(row[c.key])}</td>`).join('')}</tr>`).join('');
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(current.title)}</title><style>body{font:12px Arial,sans-serif;color:#111;margin:24px}h1{font-size:20px}p{color:#555}table{border-collapse:collapse;width:100%;margin-top:18px}th,td{border:1px solid #aaa;padding:7px;text-align:left}th{background:#eee}tr{break-inside:avoid}@page{size:landscape;margin:12mm}</style></head><body><h1>${escapeHtml(current.title)}</h1><p>Periode ${escapeHtml(current.from_date)} – ${escapeHtml(current.to_date)} · ${allRows.length.toLocaleString('id-ID')} baris · Cakupan perusahaan/cabang akun portal</p><table><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table></body></html>`);popup.document.close(); popup.print();
 }catch(e){popup.close();error.value=normalizeError(e,'PDF belum dapat dibuat.');}finally{busy.value=false;}
}
function printDetail(){printPageSection('.portal-printable','Rincian dokumen principal');}
watch(()=>props.refreshKey,load);
watch(()=>props.kind,async kind=>{
 filters.page=1;detail.value=null;report.value={columns:[],rows:[]};templateId.value='';exportTemplates.value=[];
 load();
 if(!canExport.value || !['stock','sales','invoices','sales_returns','canvas_sales','purchase_returns','purchases','customers'].includes(kind))return;
 try{
  const choices=await api.reportTemplates(kind);
  if(props.kind===kind)exportTemplates.value=choices;
 }catch(e){if(props.kind===kind)error.value=normalizeError(e,'Template laporan belum dapat dimuat.');}
},{immediate:true});
</script>
<template>
 <section class="workflow-card portal-report">
  <header class="portal-report-heading">
   <div>
    <h2 class="workflow-heading">{{ report.title || 'Laporan' }}</h2>
    <p class="workflow-caption">{{ report.basis }}</p>
   </div>
   <div v-if="canExport" class="workflow-actions">
    <label v-if="exportTemplates.length" class="workflow-label">Template laporan
     <AppSelect2 v-model="templateId" aria-label="Template laporan">
      <option value="">Kolom standar</option>
      <option v-for="item in exportTemplates" :key="item.id" :value="String(item.id)">{{ item.name }}</option>
     </AppSelect2>
    </label>
    <button type="button" class="workflow-btn" :disabled="busy" @click="download">Unduh CSV semua hasil</button>
    <button type="button" class="workflow-btn" :disabled="busy || (!report.rows.length && !templateId)" @click="printReport">Cetak semua hasil / PDF</button>
   </div>
  </header>
  <form class="portal-filters portal-report-filters" :class="{ 'portal-dated-filters': datedReport }" @submit.prevent="filters.page=1;load()">
   <label class="workflow-label">Perusahaan<AppSelect2 aria-label="Perusahaan" placeholder="Semua" v-model="filters.id_perusahaan" @change="filters.id_cabang=''"><option value="">Semua perusahaan</option><option v-for="c in companies" :key="c.id" :value="String(c.id)">{{c.name}}</option></AppSelect2></label>
   <label class="workflow-label">Cabang<AppSelect2 aria-label="Cabang" placeholder="Semua" v-model="filters.id_cabang"><option value="">Semua cabang</option><option v-for="b in branches" :key="b.id" :value="String(b.id)">{{b.name}}</option></AppSelect2></label>
   <template v-if="datedReport">
    <label class="workflow-label">Dari tanggal<input v-model="filters.from" class="workflow-input" type="date" required></label>
    <label class="workflow-label">Sampai tanggal<input v-model="filters.to" class="workflow-input" type="date" :min="filters.from" required></label>
   </template>
   <label class="workflow-label">Cari<input v-model="filters.search" class="workflow-input" :placeholder="datedReport ? 'Nomor / produk' : 'SKU / produk'"></label>
   <button class="workflow-btn workflow-btn-primary" :disabled="busy">Terapkan</button>
  </form>
  <p v-if="error" role="alert" class="rounded-xl border border-red-400 p-4 workflow-notice workflow-notice-error">{{ error }}</p>
  <AppTable :rows="report.rows" :columns="tableColumns" :loading="busy" :paginated="false" :clickable-rows="clickable"
   empty-message="Belum ada data yang sesuai dengan filter ini." @row-click="open">
   <template #cell-tanggal="{ row }"><span class="portal-number">{{ displayDate(row.tanggal) }}</span></template>
   <template v-for="key in amounts" #[`cell-${key}`]="{ row }" :key="key"><span class="portal-number">{{ row[key] == null ? '—' : rupiah(row[key]) }}</span></template>
   <template v-for="key in quantities" #[`cell-${key}`]="{ row }" :key="key"><span class="portal-number">{{ row[key] == null ? '—' : numberFormat.format(row[key]) }}</span></template>
   <template #cell-status="{ row }"><span class="portal-status">{{ claimStatus[row.status] ?? row.status ?? '—' }}</span></template>
   <template #cell-kind="{ row }">{{ {RETURN:'Retur pembelian',DESTRUCTION:'Pemusnahan'}[row.kind] || row.kind }}</template>
   <template #cell-action="{ row }"><button class="portal-detail-button" type="button" @click.stop="open(row)">Detail <span aria-hidden="true">›</span></button></template>
  </AppTable>
  <div class="portal-pagination"><span>Halaman {{ filters.page }} · {{ report.rows.length }} baris</span><div class="workflow-actions"><button class="workflow-btn" :disabled="busy || filters.page === 1" @click="filters.page--;load()">Sebelumnya</button><button class="workflow-btn" :disabled="busy || !report.has_more" @click="filters.page++;load()">Berikutnya</button></div></div>
  <AppModal :open="!!detail" :title="detailTitle" eyebrow="Budimas · Portal Principal" panel-class="portal-dialog workflow-ui max-w-5xl" @close="detail=null">
   <article v-if="detail?.kind==='invoices'" class="portal-printable space-y-5"><div><h2 class="text-xl font-bold">{{detail.data.company_name}}</h2><p>Faktur {{detail.data.no_faktur}} · {{detail.data.tanggal_faktur}}</p><p>{{detail.data.customer_name}} · {{detail.data.branch_name}}</p><p>Order {{detail.data.no_order}} · Jatuh tempo {{detail.data.tanggal_jatuh_tempo}}</p><p>Sales/pengaju: {{detail.data.requester_name||'Tidak tercatat'}} · Fakturis: {{detail.data.issuer_name||'Tidak tercatat'}}</p></div>
   <section v-if="detail.data.operational_timeline?.length" class="space-y-3"><div><h3 class="font-semibold">Tahapan operasional</h3><p class="text-sm text-slate-500">{{detail.data.workflow_status_label||'Status belum tersedia'}}<span v-if="detail.data.wms_status"> · WMS {{detail.data.wms_status}}</span></p></div><div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><article v-for="step in detail.data.operational_timeline" :key="step.key" class="rounded-xl border p-3" :class="step.state==='done'?'border-emerald-500/40 bg-emerald-500/10':step.state==='current'?'border-sky-500/50 bg-sky-500/10':'border-slate-500/20 bg-slate-500/5'"><p class="text-xs font-semibold uppercase tracking-wide" :class="step.state==='done'?'text-emerald-600':step.state==='current'?'text-sky-600':'text-slate-500'">{{step.state==='done'?'Selesai':step.state==='current'?'Aktif':'Berikutnya'}}</p><p class="mt-1 font-medium">{{step.label}}</p></article></div></section>
   <div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead><tr><th>SKU</th><th>Produk</th><th>Carton</th><th>Box</th><th>PCS</th><th class="text-right">Subtotal</th></tr></thead><tbody><tr v-for="(line,i) in detail.data.lines" :key="i" class="border-b border-slate-300/40"><td class="py-3">{{line.kode_sku}}</td><td>{{line.nama}}</td><td>{{line.karton_delivered||0}}</td><td>{{line.box_delivered||0}}</td><td>{{line.pieces_delivered||0}}</td><td class="text-right">{{rupiah(line.subtotaldelivered)}}</td></tr></tbody></table></div>
   <dl class="grid grid-cols-2 gap-3"><dt>Subtotal</dt><dd>{{rupiah(detail.data.subtotal_penjualan)}}</dd><dt>Diskon</dt><dd>{{rupiah(detail.data.order_discount_total??detail.data.subtotal_diskon)}}</dd><dt>DPP</dt><dd>{{rupiah(detail.data.dpp)}}</dd><dt>PPN</dt><dd>{{rupiah(detail.data.pajak)}}</dd><dt class="font-bold">Total</dt><dd class="font-bold">{{rupiah(detail.data.total_penjualan)}}</dd></dl><p class="text-sm text-slate-500">Salinan portal dari nominal faktur yang tersimpan.</p></article>
   <article v-else-if="detail?.kind==='purchases'" class="portal-printable space-y-5"><header><h2 class="text-xl font-bold">{{detail.data.kode}}</h2><p>{{detail.data.principal_name}} · {{detail.data.company_name}} · {{detail.data.branch_name}}</p><p>Tanggal {{detail.data.tanggal_order}} · Tahap {{detail.data.status}} · Total {{rupiah(detail.data.total)}}</p><p>Pengaju: {{detail.data.requester_name||'Tidak tercatat'}} · Konfirmasi: {{detail.data.approver_name||'Belum tercatat'}}</p><p>{{detail.data.keterangan}}</p></header><div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead><tr><th>SKU</th><th>Produk</th><th>Harga beli</th><th>Jumlah</th><th>Terpenuhi</th><th>Sisa</th><th>PPN</th><th>Subtotal</th></tr></thead><tbody><tr v-for="(line,i) in detail.data.lines" :key="i"><td>{{line.produk_kode}}</td><td>{{line.produk_nama}}</td><td>{{rupiah(line.produk_harga_beli)}}</td><td>{{line.total_order}}</td><td>{{line.total_terpenuhi}}</td><td>{{line.total_tersisa}}</td><td>{{line.ppn}}</td><td>{{rupiah(line.subtotal)}}</td></tr></tbody></table></div><section><h3 class="font-semibold">Riwayat proses</h3><ul class="mt-2 space-y-1"><li v-for="(step,i) in detail.data.history" :key="i">{{step.tahap}} · {{step.tanggal}} {{step.waktu}} · {{step.actor_name||'Petugas tidak tercatat'}}<span v-if="step.actor_role"> ({{step.actor_role}})</span></li></ul></section></article>
   <article v-else-if="detail?.kind==='returns'" class="portal-printable space-y-5"><header><h2 class="text-xl font-bold">{{detail.data.number}}</h2><p>{{detail.data.principal_name}} · {{detail.data.company_name}} · {{detail.data.branch_name}}</p><p>{{detail.data.kind}} · {{detail.data.status}} · Diajukan {{rupiah(detail.data.requested_amount)}} · Disetujui {{rupiah(detail.data.approved_amount)}}</p><p>Catatan: {{detail.data.note||'—'}}</p></header><div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead><tr><th>SKU</th><th>Produk</th><th>Jumlah PCS</th><th>Batch</th><th>Expired</th><th>Nilai</th></tr></thead><tbody><tr v-for="(line,i) in detail.data.return_lines" :key="i"><td>{{line.kode_sku}}</td><td>{{line.product_name}}</td><td>{{line.qty_pcs}}</td><td>{{line.batch_number}}</td><td>{{line.expired_date}}</td><td>{{rupiah(line.amount)}}</td></tr></tbody></table></div><section><h3 class="font-semibold">Pengajuan dan persetujuan</h3><ul class="mt-2 space-y-1"><li v-for="(step,i) in detail.data.history" :key="i">{{step.action}} · {{step.created_at}} · {{step.actor_name||'Petugas tidak tercatat'}}</li></ul></section></article>
   <template #footer><div class="workflow-actions"><button class="workflow-btn" @click="detail=null">Tutup</button>
    <button v-if="canExport" class="workflow-btn" @click="printDetail">Cetak / simpan PDF</button>
    <button v-if="detail?.kind==='returns' && detail.data.can_decide" class="workflow-btn workflow-btn-primary" @click="reviewReturn">Beri keputusan</button>
   </div></template>
  </AppModal>
 </section>
</template>
<style>
@media print{
 body:has(.portal-printable){overflow:visible!important;height:auto!important}
 body:has(.portal-printable)>:not(:has(.portal-printable)){display:none!important}
 .fixed.inset-0:has(.portal-printable){position:static!important;display:block!important;overflow:visible!important;height:auto!important;background:white!important;padding:0!important;backdrop-filter:none!important;opacity:1!important}
 [data-app-modal-panel]:has(.portal-printable){display:block!important;max-width:none!important;max-height:none!important;height:auto!important;overflow:visible!important;border:0!important;box-shadow:none!important;transform:none!important;opacity:1!important}
 [data-app-modal-panel]:has(.portal-printable)>:is(header,footer){display:none!important}
 [data-app-modal-panel]:has(.portal-printable)>main{overflow:visible!important;padding:0!important}
 .portal-printable,.portal-printable *{color:#111!important;background:white!important}
 .portal-printable{position:static!important}.portal-printable .overflow-x-auto{overflow:visible!important}
 .portal-printable table{width:100%}.portal-printable thead{display:table-header-group}.portal-printable tr{break-inside:avoid}
}
</style>
