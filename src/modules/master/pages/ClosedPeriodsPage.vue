<script setup>
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';
const loadRefresh = useActiveListRefresh(load, { scope: () => [company], enabled: () => !busy.value });

import {computed,onMounted,reactive,ref} from 'vue';
import {closing as api} from '@/api/closing';
import {getCompanies,getBranches,getPrincipals} from '@/api/master';
import {normalizeError,normalizeList,unwrapResponse} from '@/utils/api';
import {useAuthStore} from '@/stores/auth';
import {getBranchOptionsForCompany} from '@/utils/filterScope';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppSelect2 from '@/shared/components/AppSelect2.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
const auth=useAuthStore(),rows=ref([]),legacy=ref([]),companies=ref([]),branches=ref([]),principals=ref([]),busy=ref(false),error=ref(''),detail=ref(null),creating=ref(false),company=ref(''),correctionForm=ref(false),reviewReturnNote=ref('');
const can=p=>auth.hasPermission('finance.closing.'+p);
const form=reactive({id_perusahaan:'',id_cabang:'',mode:'ACCOUNTING',date_from:'',date_through:'',note:''});
const dateCheck=ref(null);
const checkKey=computed(()=>JSON.stringify([form.id_perusahaan,form.mode,form.id_cabang,form.date_from,form.date_through]));
const formBranches=computed(()=>getBranchOptionsForCompany(branches.value,auth,form.id_perusahaan));
const pendingRows=computed(()=>dateCheck.value?.result.blockers.find(issue=>issue.code==='DOCUMENTS_PENDING')?.rows||[]);
const dateChecked=computed(()=>dateCheck.value?.key===checkKey.value);
const correction=reactive({reason:'',items:[{entity:'faktur',document_key:'',proposed_date:'',proposed_change:'',is_new:false,new_reference:'',id_cabang:'',id_principal:''}]});
const columns=[{key:'company_name',label:'Perusahaan'},{key:'mode',label:'Jenis',render:r=>r.mode==='ACCOUNTING'?'Akuntansi':'Operasional'},{key:'date_from',label:'Dari'},{key:'date_through',label:'Ditutup sampai'},{key:'state',label:'Status',render:r=>r.state+(r.reports_stale?' · perlu review ulang':'')},{key:'revision',label:'Versi'}];
const userId=computed(()=>Number(auth.user?.id||auth.user?.id_user));
async function run(fn){if(busy.value)return;busy.value=true;error.value='';try{await fn();}catch(e){error.value=normalizeError(e);}finally{busy.value=false;}}
async function load(background = false) {
  background = background === true;
  const current = loadRefresh(background, []);
  const result = await api.list({ id_perusahaan: company.value || undefined });
  if (background && !current()) return;
  rows.value = result.rows;
  legacy.value = result.legacy;
}
function create(){Object.assign(form,{id_perusahaan:company.value,id_cabang:'',mode:'ACCOUNTING',date_from:'',date_through:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta'}).format(new Date()),note:''});dateCheck.value=null;creating.value=true;error.value='';}
function checkDates(){
  const key=checkKey.value;
  dateCheck.value=null;
  run(async()=>{
    if(form.date_from>form.date_through){error.value='Tanggal buka periode tidak boleh setelah tanggal tutup.';return;}
    const result=await api.readiness(form);
    if(key===checkKey.value)dateCheck.value={key,result};
  });
}
function save(){
  if(!dateChecked.value||pendingRows.value.length)return;
  run(async()=>{detail.value=await api.create(form);creating.value=false;await load();});
}
function open(row){run(async()=>{detail.value=await api.detail(row.id);correctionForm.value=false;});}
function action(name){run(async()=>{detail.value=await api.action(detail.value.id,name,{revision:detail.value.revision,note:name==='cancel'?'Draft review dibatalkan oleh pengaju.':reviewReturnNote.value});await load();});}
function requestCorrection(){run(async()=>{detail.value=await api.correction(detail.value.id,correction);correctionForm.value=false;correction.reason='';correction.items=[{entity:'faktur',document_key:'',proposed_date:'',proposed_change:'',is_new:false,new_reference:'',id_cabang:'',id_principal:''}];});}
function correctionAction(r,a){run(async()=>{detail.value=await api.correctionAction(r.id,a);await load();});}
function activate(r){sessionStorage.setItem('budimas_active_correction',JSON.stringify({id:r.id,user_id:userId.value,expires_at:r.expires_at}));window.dispatchEvent(new Event('budimas-correction-change'));}
function finishItem(item,state){run(async()=>{detail.value=await api.item(item.id,{state,note:state==='DONE'?'Koreksi dokumen selesai dan siap direview.':'Item dibatalkan oleh pelaksana.'});});}
async function download(v){try{const r=await api.report(detail.value.id,v.revision),url=URL.createObjectURL(r.data),a=document.createElement('a');a.href=url;a.download=`closing-${detail.value.id}-v${v.revision}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){error.value=normalizeError(e);}}
onMounted(()=>run(async()=>{const [c,b,p]=await Promise.all([getCompanies(),getBranches(),getPrincipals()]);principals.value=normalizeList(unwrapResponse(p));companies.value=normalizeList(unwrapResponse(c));branches.value=normalizeList(unwrapResponse(b));await load();}));
</script>
<template>
 <div class="space-y-5 workflow-ui"><PageHeader title="Closing & Koreksi Periode" description="Closing operasional terpisah dari penguncian pembukuan per perusahaan."><button class="btn-secondary" :disabled="busy" @click="run(load)">Muat ulang</button><button v-if="can('create')" class="btn-primary" @click="create">Buat closing</button></PageHeader>
 <div class="workflow-card flex flex-wrap items-end gap-3"><AppSearchSelect v-model="company" label="Perusahaan" :options="companies.map(c=>({value:String(c.id),label:c.nama}))"/><button class="btn-primary" @click="run(load)">Terapkan</button></div>
 <p v-if="error" role="alert" class="text-rose-500">{{error}}</p><AppTable :rows="rows" :columns="columns" :loading="busy" clickable-rows @row-click="open"/>
 <details v-if="legacy.length" class="workflow-card"><summary>Periode lama · belum dikonversi menjadi cutoff</summary><p class="mt-2 text-sm text-slate-500">Catatan exact-date lama tetap tersimpan dan perlu ditinjau sebelum dipakai sebagai cutoff berurutan.</p><AppTable :rows="legacy" :columns="[{key:'tanggal_close',label:'Tanggal'},{key:'id_cabang',label:'Cabang'},{key:'status',label:'Status'}]"/></details>
 <AppModal :open="creating" title="Buat Closing" size="3xl" @close="creating=false">
  <form class="space-y-5" @submit.prevent="save">
    <div class="grid gap-4 sm:grid-cols-2">
      <AppSearchSelect v-model="form.id_perusahaan" label="Perusahaan" :options="companies.map(c=>({value:String(c.id),label:c.nama}))" @update:model-value="form.id_cabang=''" />
      <label class="workflow-label">Jenis Closing
        <AppSelect2 v-model="form.mode">
          <option value="ACCOUNTING">Akuntansi · seluruh cabang perusahaan</option>
          <option value="OPERATIONAL">Operasional · per cabang</option>
        </AppSelect2>
      </label>
      <AppSearchSelect v-if="form.mode==='OPERATIONAL'" v-model="form.id_cabang" label="Cabang" :options="formBranches" />
      <label class="workflow-label">Tanggal Buka Periode<input v-model="form.date_from" class="workflow-input" type="date" :max="form.date_through || undefined" required></label>
      <label class="workflow-label">Tanggal Tutup Periode<input v-model="form.date_through" class="workflow-input" type="date" :min="form.date_from || undefined" required></label>
    </div>
    <p class="text-sm text-slate-500">Untuk closing lanjutan, mulai sehari setelah periode terakhir ditutup. Sistem memeriksa dokumen yang masih diproses sampai tanggal tutup.</p>
    <label class="workflow-label">Catatan<textarea v-model="form.note" class="workflow-input" rows="4" required placeholder="Catatan rekonsiliasi periode"></textarea></label>
    <div v-if="dateChecked && pendingRows.length" class="workflow-notice workflow-notice-error" role="alert">
      <p>Masih ada dokumen dalam proses. Selesaikan dokumen atau pilih tanggal tutup lain.</p>
      <ul class="mt-2 list-disc pl-5">
        <li v-for="row in pendingRows" :key="row.kind+row.id">{{ row.kind }} · {{ row.reference || '#' + row.id }} · {{ row.document_date }}</li>
      </ul>
    </div>
    <p v-else-if="dateChecked" class="text-sm text-emerald-600">Pemeriksaan dokumen dalam proses lolos.</p>
    <p v-if="error" role="alert" class="text-rose-500">{{error}}</p>
    <div class="flex flex-wrap gap-2">
      <button type="button" class="btn-secondary" :disabled="busy||!form.id_perusahaan||!form.date_from||!form.date_through||(form.mode==='OPERATIONAL'&&!form.id_cabang)" @click="checkDates">Periksa Tanggal</button>
      <button class="btn-primary" :disabled="busy||!dateChecked||!!pendingRows.length">Mulai Review</button>
    </div>
  </form>
 </AppModal>
 <AppModal :open="!!detail" :title="detail?`Closing #${detail.id} · ${detail.state}`:''" size="6xl" @close="detail=null"><div v-if="detail" class="space-y-5">
  <p>{{detail.mode==='ACCOUNTING'?'Pembukuan':'Operasional'}} · {{detail.date_from}} — {{detail.date_through}} · versi {{detail.revision}}</p><p>{{detail.note}}</p>
  <div class="grid gap-3 sm:grid-cols-3"><article v-for="(value,key) in detail.readiness.totals" :key="key" class="workflow-card"><p class="text-xs uppercase text-slate-500">{{key}}</p><p class="mt-2 font-bold">{{value}}</p></article></div>
  <section class="space-y-3"><h3 class="font-semibold">Pemeriksaan kesiapan</h3><p v-if="!detail.readiness.blockers.length" class="text-emerald-600">Pemeriksaan jurnal dan pemetaan akun lolos.</p><article v-for="issue in detail.readiness.blockers" :key="issue.code" class="workflow-notice workflow-notice-error"><p>{{issue.message}}</p><p v-if="issue.documents">Jurnal: {{issue.documents.join(', ')}}</p><ul v-if="issue.code==='DOCUMENTS_PENDING'" class="mt-2 list-disc pl-5"><li v-for="row in issue.rows" :key="row.kind+row.id">{{row.kind}} · {{row.reference || '#'+row.id}} · {{row.document_date}}</li></ul></article><p v-for="w in detail.readiness.warnings" :key="w.code" class="workflow-notice">{{w.message}}</p><p class="text-xs text-slate-500">Penguncian periode diperiksa oleh server. Jurnal penutup tahunan memerlukan proses dan pemetaan akun tersendiri.</p></section>
  <div class="flex flex-wrap gap-2"><button v-if="detail.state==='REVIEW'&&detail.created_by===userId&&can('create')" class="btn-secondary" :disabled="busy" @click="action('cancel')">Batalkan draft review</button><button v-if="detail.state==='REVIEW'&&can('submit')" class="btn-primary" :disabled="busy||!!detail.readiness.blockers.length" @click="action('submit')">Ajukan / soft close</button><button v-if="detail.state==='SOFT_CLOSED'&&can('approve')" class="btn-primary" :disabled="busy||detail.created_by===userId||!!detail.readiness.blockers.length" @click="action('approve')">Setujui final close</button><button v-if="(detail.state==='REOPENED'||detail.reports_stale)&&can('reclose')" class="btn-primary" :disabled="busy||!!detail.readiness.blockers.length" @click="action('reclose')">Review & tutup kembali</button><button v-if="detail.mode==='ACCOUNTING'&&detail.state!=='REVIEW'&&can('correction.request')" class="btn-secondary" @click="correctionForm=!correctionForm">Ajukan koreksi dokumen</button></div>
  <form v-if="detail.state==='SOFT_CLOSED'&&detail.created_by!==userId&&can('approve')" class="flex flex-wrap gap-3" @submit.prevent="action('return-review')"><label class="workflow-label flex-1">Catatan untuk pengaju<input v-model="reviewReturnNote" class="workflow-input" required></label><button class="btn-secondary self-end" :disabled="busy">Kembalikan untuk review</button></form>
  <form v-if="correctionForm" class="workflow-card space-y-4" @submit.prevent="requestCorrection"><h3 class="font-semibold">Koreksi beberapa dokumen</h3><label class="workflow-label">Alasan / dampak koreksi<textarea v-model="correction.reason" class="workflow-input" required rows="3"></textarea></label><div v-for="(item,i) in correction.items" :key="i" class="grid gap-3 sm:grid-cols-2"><label class="flex items-center gap-2 sm:col-span-2"><input v-model="item.is_new" type="checkbox" @change="item.entity=item.is_new?'purchase_transaksi':'faktur'">Dokumen baru yang terlambat diinput (PO / penerimaan)</label><label class="workflow-label">Jenis dokumen<AppSelect2 v-model="item.entity"><option v-for="t in detail.targets.filter(t=>!item.is_new||['purchase_order','purchase_transaksi'].includes(t.entity))" :key="t.entity" :value="t.entity">{{t.label||t.entity}}</option></AppSelect2></label><label v-if="!item.is_new" class="workflow-label">ID dokumen<input v-model="item.document_key" class="workflow-input" required inputmode="numeric"></label><template v-if="item.is_new"><label class="workflow-label">Nomor referensi dokumen<input v-model="item.new_reference" class="workflow-input" required maxlength="100"></label><AppSearchSelect v-model="item.id_cabang" label="Cabang dokumen" :options="branches.map(b=>({value:String(b.id),label:b.nama}))"/><AppSearchSelect v-model="item.id_principal" label="Principal dokumen" :options="principals.map(p=>({value:String(p.id),label:p.nama}))"/></template><label class="workflow-label">{{item.is_new?'Tanggal dokumen terlambat':'Tanggal baru (jika diganti)'}}<input v-model="item.proposed_date" class="workflow-input" type="date" :required="item.is_new"></label><label class="workflow-label">Rencana perubahan<input v-model="item.proposed_change" class="workflow-input" required></label><button v-if="correction.items.length>1" type="button" class="btn-secondary" @click="correction.items.splice(i,1)">Hapus item</button></div><div class="flex gap-2"><button type="button" class="btn-secondary" @click="correction.items.push({entity:'faktur',document_key:'',proposed_date:'',proposed_change:'',is_new:false,new_reference:'',id_cabang:'',id_principal:''})">Tambah dokumen</button><button class="btn-primary" :disabled="busy">Ajukan persetujuan</button></div><p class="text-sm text-slate-500">Persetujuan berlaku 24 jam untuk dokumen, tanggal, dan akun pengaju yang tercantum. Koreksi dilakukan melalui alur revisi dokumen ERP.</p></form>
  <section v-for="r in detail.corrections" :key="r.id" class="workflow-card space-y-3"><h3 class="font-semibold">Koreksi #{{r.id}} · {{r.state}}</h3><p>{{r.reason}}</p><p v-if="r.expires_at" class="text-sm">Berlaku sampai {{r.expires_at}}</p><div class="flex gap-2"><template v-if="r.state==='REQUESTED'&&can('correction.approve')&&r.created_by!==userId"><button class="btn-primary" @click="correctionAction(r,'approve')">Setujui koreksi</button><button class="btn-secondary" @click="correctionAction(r,'reject')">Tolak</button></template><template v-if="r.state==='APPROVED'&&r.assigned_to===userId"><button class="btn-secondary" @click="activate(r)">Aktifkan mode koreksi</button><button class="btn-primary" @click="correctionAction(r,'finish')">Selesai semua item</button></template></div><div v-for="item in r.items" :key="item.id" class="rounded-xl border border-slate-500/30 p-3"><p>{{item.entity_label||'Dokumen'}} #{{item.document_key}} · {{item.state}}<span v-if="item.bound_document_key"> · ID tersimpan {{item.bound_document_key}}</span></p><p class="text-sm text-slate-500">{{item.proposed_change}} · {{item.document_date}}</p><div v-if="r.state==='APPROVED'&&r.assigned_to===userId&&!['DONE','CANCELLED'].includes(item.state)" class="mt-2 flex gap-2"><button class="btn-secondary" @click="finishItem(item,'DONE')">Tandai selesai</button><button class="btn-secondary" @click="finishItem(item,'CANCELLED')">Batalkan item</button></div></div></section>
  <section class="space-y-2"><h3 class="font-semibold">Versi laporan tersimpan</h3><button v-for="v in detail.versions" :key="v.id" class="btn-secondary mr-2" @click="download(v)">Unduh versi {{v.revision}}</button></section>
  <details><summary>Jejak audit</summary><AppTable :rows="detail.history" :columns="[{key:'created_at',label:'Waktu'},{key:'action',label:'Tindakan'},{key:'actor_id',label:'User'}]"/></details><p v-if="error" role="alert" class="text-rose-500">{{error}}</p>
 </div></AppModal></div>
</template>
