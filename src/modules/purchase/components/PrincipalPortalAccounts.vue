<script setup>
import {computed,onMounted,reactive,ref} from 'vue';
import {principalClaims as api} from '@/api/principalClaims';
import {getCompanies,getBranches,getPrincipals} from '@/api/master';
import {normalizeError,normalizeList,unwrapResponse} from '@/utils/api';
import {getRowCompanyIds,getRowBranchIds} from '@/utils/accessScope';
import {useAuthStore} from '@/stores/auth';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppSelect2 from '@/shared/components/AppSelect2.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { hasMenuAction } from '@/utils/permissionAccess';
const auth=useAuthStore(),rows=ref([]),companies=ref([]),branches=ref([]),principals=ref([]),settings=ref({roles:{},capabilities:{}});
const open=ref(false),busy=ref(false),error=ref(''),success=ref(''),search=ref('');
const form=reactive({id:null,id_principal:'',login:'',display_name:'',password:'',active:true,role_name:'FAKTURIS',permissions:[],scopes:[]});
const can=a=>hasMenuAction(auth,'m.purchase.apr',a,'purchase.principal-accounts');
const principal=computed(()=>principals.value.find(p=>String(p.id)===String(form.id_principal)));
const parse=v=>Array.isArray(v)?v.map(String):String(v||'').split(',').map(s=>s.trim()).filter(Boolean);
const companyOptions=computed(()=>companies.value.filter(c=>!principal.value||[...parse(principal.value.id_perusahaan),...parse(principal.value.id_perusahaan_list)].includes(String(c.id))).map(c=>({value:String(c.id),label:c.nama})));
function branchOptions(pair){return branches.value.filter(b=>{
 const assigned=parse(principal.value?.id_cabang_list);if(assigned.length&&!assigned.includes(String(b.id)))return false;
 return getRowCompanyIds(b).map(String).includes(String(pair.id_perusahaan))||getRowBranchIds(companies.value.find(c=>String(c.id)===String(pair.id_perusahaan))).includes(String(b.id));
}).map(b=>({value:String(b.id),label:`${b.kode||''} · ${b.nama}`}));}
const columns=[{key:'login',label:'Login'},{key:'display_name',label:'Penanggung jawab'},{key:'principal_name',label:'Principal'},{key:'role_name',label:'Peran'},{key:'scopes',label:'Perusahaan / cabang',render:r=>r.scopes.map(p=>`${p.company_name} · ${p.branch_name}`).join('; ')},{key:'active',label:'Status',render:r=>r.active?'Aktif':'Nonaktif'}];
const filtered=computed(()=>rows.value.filter(r=>JSON.stringify([r.login,r.display_name,r.principal_name,r.scopes]).toLowerCase().includes(search.value.toLowerCase())));
async function run(fn){if(busy.value)return;busy.value=true;error.value='';try{await fn();}catch(e){error.value=normalizeError(e);}finally{busy.value=false;}}
async function load(){rows.value=await api.accounts();}
function create(){Object.assign(form,{id:null,id_principal:'',login:'',display_name:'',password:'',active:true,role_name:'FAKTURIS',permissions:[...(settings.value.roles.FAKTURIS||[])],scopes:[{id_perusahaan:'',id_cabang:''}]});error.value='';success.value='';open.value=true;}
function edit(row){if(!can('update'))return;Object.assign(form,row,{password:'',permissions:[...row.permissions],scopes:row.scopes.map(p=>({id_perusahaan:String(p.id_perusahaan),id_cabang:String(p.id_cabang)}))});error.value='';open.value=true;}
function role(){form.permissions=[...(settings.value.roles[form.role_name]||form.permissions)];}
function save(){run(async()=>{await api.saveAccount({...form,id_perusahaan:Number(form.scopes[0]?.id_perusahaan),scopes:form.scopes.map(p=>({id_perusahaan:Number(p.id_perusahaan),id_cabang:Number(p.id_cabang)}))},form.id);form.password='';open.value=false;success.value='Akun tersimpan. Sesi portal sebelumnya diakhiri agar hak terbaru langsung berlaku.';await load();});}
onMounted(()=>run(async()=>{const [c,b,p,o]=await Promise.all([getCompanies(),getBranches(),getPrincipals(),api.accountOptions()]);companies.value=normalizeList(unwrapResponse(c));branches.value=normalizeList(unwrapResponse(b));principals.value=normalizeList(unwrapResponse(p));settings.value=o;await load();}));
</script>
<template>
 <div class="space-y-5 workflow-ui"><PageHeader title="Akun Portal Principal" description="Atur perusahaan, cabang, dan hak akses untuk setiap penanggung jawab principal."><button class="btn-secondary" :disabled="busy" @click="run(load)">Muat ulang</button><button v-if="can('create')" class="btn-primary" :disabled="busy||!Object.keys(settings.capabilities).length" @click="create">Tambah akun</button></PageHeader>
 <a class="text-brand-600 underline" href="/principal-portal" target="_blank" rel="noopener">Buka portal principal</a>
 <p v-if="error" role="alert" class="text-rose-500">{{error}}</p><p v-if="success" role="status" class="text-emerald-600">{{success}}</p>
 <div class="rounded-2xl border border-slate-200 p-5 dark:border-slate-800"><label class="field-label">Cari akun<input v-model="search" class="workflow-input mt-2" placeholder="Login, nama, principal, perusahaan atau cabang"></label></div>
 <AppTable :rows="filtered" :columns="columns" :loading="busy" clickable-rows @row-click="edit"/>
 <AppModal :open="open" :title="form.id?'Edit akun portal':'Tambah akun portal'" size="4xl" @close="open=false">
  <form id="portal-account-form" class="space-y-5" @submit.prevent="save"><div class="grid gap-4 sm:grid-cols-2">
   <AppSearchSelect v-model="form.id_principal" label="Principal" :disabled="!!form.id" :options="principals.map(p=>({value:String(p.id),label:p.nama}))" @update:model-value="form.scopes=[{id_perusahaan:'',id_cabang:''}]"/>
   <label class="field-label">Nama penanggung jawab<input v-model="form.display_name" class="workflow-input" required maxlength="120"></label>
   <label class="field-label">Username / email<input v-model="form.login" class="workflow-input" required minlength="3" maxlength="120" autocomplete="off"></label>
   <label class="field-label">{{form.id?'Password baru (opsional)':'Password awal'}}<input v-model="form.password" class="workflow-input" type="password" :required="!form.id" minlength="12" maxlength="128" autocomplete="new-password"></label>
  </div>
  <div class="space-y-3"><div class="flex items-center justify-between"><h3 class="font-semibold">Cakupan perusahaan dan cabang</h3><button type="button" class="btn-secondary" @click="form.scopes.push({id_perusahaan:'',id_cabang:''})">Tambah cakupan</button></div>
   <div v-for="(pair,i) in form.scopes" :key="i" class="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><AppSearchSelect v-model="pair.id_perusahaan" label="Perusahaan" :options="companyOptions" @update:model-value="pair.id_cabang=''"/><AppSearchSelect v-model="pair.id_cabang" label="Cabang" :options="branchOptions(pair)" :disabled="!pair.id_perusahaan"/><button type="button" class="btn-secondary" :disabled="form.scopes.length===1" @click="form.scopes.splice(i,1)">Hapus</button></div>
  </div>
  <label class="field-label">Template hak<AppSelect2 v-model="form.role_name" @change="role"><option value="FAKTURIS">Fakturis · lihat & unduh</option><option value="APPROVER">Persetujuan klaim</option><option value="REPORTER">Laporan principal</option><option value="CUSTOM">Kustom</option></AppSelect2></label>
  <div class="grid gap-3 sm:grid-cols-2"><label v-for="(label,key) in settings.capabilities" :key="key" class="flex items-center gap-2"><input v-model="form.permissions" :value="key" type="checkbox" @change="form.role_name='CUSTOM'">{{label}}</label></div>
  <p class="text-sm text-slate-500">Fakturis hanya melihat dan mengunduh. Persetujuan klaim diberikan terpisah. Seluruh laporan dibatasi ke principal serta pasangan perusahaan–cabang di atas.</p>
  <label class="flex items-center gap-2"><input v-model="form.active" type="checkbox">Akun aktif</label><p v-if="error" role="alert" class="text-rose-500">{{error}}</p>
  </form>
  <template #footer><button class="btn-secondary" :disabled="busy" @click="open=false">Tutup</button><button class="btn-primary" form="portal-account-form" :disabled="busy">{{busy?'Menyimpan…':'Simpan akun'}}</button></template>
 </AppModal></div>
</template>
