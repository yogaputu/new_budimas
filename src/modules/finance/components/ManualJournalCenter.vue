<script setup>
import { hasMenuAction } from '@/utils/permissionAccess';
import { computed,reactive,ref,watch } from 'vue';
import { manualJournal as api } from '@/api/accountingWorkspace';
import { getCompanies,getBranches } from '@/api/master';
import { useAuthStore } from '@/stores/auth';
import { getCompanyOptionsForScope,getBranchOptionsForCompany } from '@/utils/filterScope';
import { normalizeError,normalizeList,unwrapResponse } from '@/utils/api';
import { toLocalDateInputValue } from '@/utils/date';
import { rupiah } from '@/api/principalClaims';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
const props=defineProps({open:Boolean,filters:{type:Object,default:()=>({})}}),emit=defineEmits(['close','changed']);
const auth=useAuthStore(),rows=ref([]),companies=ref([]),branches=ref([]),coas=ref([]),busy=ref(false),error=ref(''),step=ref('list'),detail=ref(null),note=ref(''),reversalDate=ref(toLocalDateInputValue()),page=ref(1);
const form=reactive({});let optionsVersion=0;
const companyOptions=computed(()=>getCompanyOptionsForScope(companies.value,auth));
const branchOptions=computed(()=>getBranchOptionsForCompany(branches.value,auth,form.id_perusahaan));
const coaOptions=computed(()=>coas.value.map(c=>({value:String(c.id_coa),label:c.nomor_akun+' · '+c.nama_akun})));
const userId=computed(()=>Number(auth.user?.id_user||auth.user?.id));
const may=action=>hasMenuAction(auth,'m.finance.ju',action,'finance.journals');
const totals=computed(()=>(form.lines||[]).reduce((r,l)=>({debit:r.debit+Number(l.debit||0),credit:r.credit+Number(l.credit||0)}),{debit:0,credit:0}));
const visibleRows=computed(()=>rows.value.slice((page.value-1)*6,page.value*6));
const blankLine=()=>({id_coa:'',debit:'',credit:'',description:''});
async function run(fn){if(busy.value)return;busy.value=true;error.value='';try{await fn();}catch(e){error.value=normalizeError(e);}finally{busy.value=false;}}
async function load(){rows.value=await api.list({id_perusahaan:props.filters.companyId||undefined,id_cabang:props.filters.branchId||undefined,from:props.filters.from||undefined,to:props.filters.to||undefined});page.value=1;}
function create(){detail.value=null;Object.keys(form).forEach(k=>delete form[k]);Object.assign(form,{client_key:crypto.randomUUID(),id_perusahaan:props.filters.companyId||'',id_cabang:props.filters.branchId||'',entry_date:toLocalDateInputValue(),reference:'',description:'',lines:[blankLine(),blankLine()],proof:null});step.value='form';loadOptions();}
async function loadOptions(){const v=++optionsVersion;coas.value=[];if(!form.id_perusahaan||!form.id_cabang)return;try{const result=await api.options({id_perusahaan:form.id_perusahaan,id_cabang:form.id_cabang});if(v===optionsVersion)coas.value=result;}catch(e){if(v===optionsVersion)error.value=normalizeError(e);}}
function openEntry(row){run(async()=>{detail.value=await api.detail(row.id);note.value='';step.value='detail';});}
function edit(){Object.assign(form,detail.value,{lines:JSON.parse(JSON.stringify(detail.value.lines)),proof:null});step.value='form';loadOptions();}
function save(){run(async()=>{detail.value=form.id?await api.update(form.id,{...form}):await api.create({...form});step.value='detail';await load();emit('changed');});}
function action(kind){run(async()=>{const p={revision:detail.value.revision,note:note.value,entry_date:reversalDate.value};detail.value=kind==='submit'?await api.submit(detail.value.id,p):kind==='reverse'?await api.reverse(detail.value.id,p):await api.decide(detail.value.id,{...p,decision:kind});await load();emit('changed');});}
async function upload(event){const file=event.target.files?.[0];form.proof=null;if(!file)return;if(file.size>1048576){error.value='Lampiran jurnal maksimal 1 MB.';event.target.value='';return;}try{const base64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file);});form.proof={name:file.name,base64};}catch{error.value='Lampiran belum dapat dibaca.';}}
function download(){run(async()=>{const result=await api.proof(detail.value.id),url=URL.createObjectURL(result.data),link=document.createElement('a');link.href=url;link.download=detail.value.proof_name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});}
watch(()=>[form.id_perusahaan,form.id_cabang],loadOptions);
watch(()=>props.open,value=>{if(value){step.value='list';run(async()=>{const [c,b]=await Promise.all([getCompanies(),getBranches()]);companies.value=normalizeList(unwrapResponse(c));branches.value=normalizeList(unwrapResponse(b));await load();});}});
</script>
<template>
  <AppModal :open="open" title="Jurnal Manual" size="2xl" :hide-close="busy" @close="!busy&&emit('close')">
    <div class="space-y-4">
      <p v-if="error" role="alert" class="rounded border border-rose-300 p-3 text-rose-700">{{error}}</p>
      <template v-if="step==='list'">
        <div class="flex justify-between"><p>Draft → Pending → Posted / Rejected</p><button v-if="may('create')" class="btn-primary" :disabled="busy" @click="create">Tambah Jurnal</button></div>
        <div class="overflow-x-auto"><table><thead><tr><th>Nomor</th><th>Tanggal</th><th>Nomor Bukti</th><th>Keterangan</th><th>Status</th><th>Aksi</th></tr></thead><tbody><tr v-for="row in visibleRows" :key="row.id"><td>{{row.number}}</td><td>{{row.entry_date}}</td><td>{{row.reference}}</td><td>{{row.description}}</td><td>{{row.state}}</td><td><button class="btn-secondary" title="Detail jurnal" aria-label="Detail jurnal" @click="openEntry(row)">↗</button></td></tr><tr v-if="!rows.length"><td colspan="6" class="py-8 text-center">Belum ada jurnal manual pada periode ini.</td></tr></tbody></table></div>
        <nav class="flex justify-between"><span>{{rows.length}} data · Halaman {{page}}</span><div class="flex gap-2"><button class="btn-secondary" :disabled="page<=1" @click="page--">Sebelumnya</button><button class="btn-secondary" :disabled="page*6>=rows.length" @click="page++">Berikutnya</button></div></nav>
      </template>
      <form v-else-if="step==='form'" class="space-y-4" @submit.prevent="save">
        <div class="grid gap-4 md:grid-cols-2"><AppSearchSelect v-model="form.id_perusahaan" :options="companyOptions" label="Perusahaan" :disabled="!!form.id" /><AppSearchSelect v-model="form.id_cabang" :options="branchOptions" label="Cabang" :disabled="!!form.id||!form.id_perusahaan" /><label class="field-label">Tanggal<input v-model="form.entry_date" type="date" class="field-control" required></label><label class="field-label">Nomor Bukti<input v-model="form.reference" maxlength="150" class="field-control" required></label><label class="field-label md:col-span-2">Keterangan<input v-model="form.description" maxlength="2000" class="field-control" required></label></div>
        <div class="overflow-x-auto"><table class="min-w-[720px]"><thead><tr><th>Akun</th><th>Keterangan Baris</th><th>Debit</th><th>Kredit</th><th>Aksi</th></tr></thead><tbody><tr v-for="(line,i) in form.lines" :key="i"><td><AppSearchSelect v-model="line.id_coa" :options="coaOptions" :aria-label="'Akun baris '+(i+1)" /></td><td><input v-model="line.description" class="field-control" maxlength="500" :aria-label="'Keterangan baris '+(i+1)"></td><td><input v-model="line.debit" type="number" min="0" step="0.01" class="field-control w-32" :aria-label="'Debit baris '+(i+1)"></td><td><input v-model="line.credit" type="number" min="0" step="0.01" class="field-control w-32" :aria-label="'Kredit baris '+(i+1)"></td><td><button type="button" class="btn-secondary" :disabled="form.lines.length<=2" :aria-label="'Hapus baris '+(i+1)" @click="form.lines.splice(i,1)">×</button></td></tr></tbody><tfoot><tr><th colspan="2">Total</th><th>{{rupiah(totals.debit)}}</th><th>{{rupiah(totals.credit)}}</th><th>{{Math.abs(totals.debit-totals.credit)<0.005?'Seimbang':'Selisih'}}</th></tr></tfoot></table></div>
        <button type="button" class="btn-secondary" :disabled="form.lines.length>=200" @click="form.lines.push(blankLine())">+ Baris</button>
        <label v-if="!form.id" class="field-label">Lampiran bukti (opsional, maksimal 1 MB)<input type="file" accept="application/pdf,image/png,image/jpeg" @change="upload"></label>
        <div class="flex justify-end gap-2"><button type="button" class="btn-secondary" @click="step='list'">Batal</button><button class="btn-primary" :disabled="busy||!form.id_perusahaan||!form.id_cabang">Simpan Draft</button></div>
      </form>
      <template v-else-if="detail">
        <div class="flex justify-between"><div><strong>{{detail.number}}</strong><p>{{detail.entry_date}} · {{detail.reference}} · {{detail.state}}</p></div><button class="btn-secondary" @click="step='list'">Kembali</button></div>
        <p>{{detail.description}}</p>
        <div class="overflow-x-auto"><table><thead><tr><th>Akun</th><th>Keterangan</th><th>Debit</th><th>Kredit</th></tr></thead><tbody><tr v-for="(l,i) in detail.lines" :key="i"><td>{{l.nomor_akun}} · {{l.nama_akun}}</td><td>{{l.description}}</td><td class="text-right">{{rupiah(l.debit)}}</td><td class="text-right">{{rupiah(l.credit)}}</td></tr></tbody></table></div>
        <button v-if="detail.has_attachment" class="btn-secondary" @click="download">Unduh {{detail.proof_name}}</button>
        <p v-if="detail.journal_id">Jurnal #{{detail.journal_id}}<span v-if="detail.reversal_journal_id"> · Dibalik dengan jurnal #{{detail.reversal_journal_id}}</span></p>
        <div v-if="['DRAFT','REJECTED'].includes(detail.state)&&detail.created_by===userId" class="flex gap-2"><button v-if="may('update')" class="btn-secondary" @click="edit">Ubah Draft</button><button v-if="detail.state==='DRAFT'&&may('create')" class="btn-primary" :disabled="busy" @click="action('submit')">Ajukan Approval</button></div>
        <div v-if="detail.state==='PENDING'&&may('approve')&&detail.created_by!==userId" class="space-y-3"><label class="field-label">Catatan keputusan<textarea v-model="note" class="field-control" maxlength="1000" /></label><button class="btn-primary" :disabled="busy||!note.trim()" @click="action('POSTED')">Setujui &amp; Posting</button> <button class="btn-secondary" :disabled="busy||!note.trim()" @click="action('REJECTED')">Tolak</button></div>
        <details v-if="detail.state==='POSTED'&&may('delete')"><summary class="cursor-pointer">Pembalikan jurnal</summary><label class="field-label mt-3">Tanggal pembalikan<input v-model="reversalDate" type="date" class="field-control" :min="detail.entry_date"></label><label class="field-label mt-3">Alasan<textarea v-model="note" class="field-control" maxlength="1000" /></label><button class="btn-secondary mt-3" :disabled="busy||!note.trim()" @click="action('reverse')">Buat Jurnal Pembalik</button></details>
        <details><summary class="cursor-pointer">Jejak audit</summary><p v-for="(h,i) in detail.history" :key="i" class="mt-2">{{h.created_at}} · {{h.action}} · #{{h.actor_id}}</p></details>
      </template>
    </div>
  </AppModal>
</template>
