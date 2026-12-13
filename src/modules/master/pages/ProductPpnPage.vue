<script setup>
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';
const loadRefresh = useActiveListRefresh(load, { enabled: () => !loading.value });

import { computed, onMounted, reactive, ref } from 'vue';
import { createProductPpn, deleteProductPpn, getProductPpnList, getTaxKinds, updateProductPpn } from '@/api/master';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import AppFilterBar from '@/shared/components/AppFilterBar.vue';
import AppFormField from '@/shared/components/AppFormField.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppSelect2 from '@/shared/components/AppSelect2.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { useAuthStore } from '@/stores/auth';
const authStore = useAuthStore();
const permissionResource = 'm.master-data.pp';
const canCreate = computed(() => authStore.canCreate(permissionResource));
const canUpdate = computed(() => authStore.canUpdate(permissionResource));
const canDelete = computed(() => authStore.canDelete(permissionResource));
const canSave = computed(() => editing.value ? canUpdate.value : canCreate.value);
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta'}).format(new Date());
const filters=reactive({search:''}), rows=ref([]), kinds=ref([]), loading=ref(false), saving=ref(false), error=ref(''), feedback=ref('');
const open=ref(false), selected=ref(null), editing=ref(null), editor=ref(false), actionError=ref('');
const form=reactive({kode:'',nama:'',tax_group:'PPN',tax_kind_id:null,persentase:0,valid_from:'',valid_until:'',is_active:true,keterangan:'',next_period:false});
const groups=computed(()=>kinds.value.map(k=>{
  const periods=rows.value.filter(r=>String(r.tax_kind_id)===String(k.id)).sort((a,b)=>String(b.valid_from).localeCompare(String(a.valid_from)));
  const current=periods.find(r=>r.is_active && r.valid_from<=today() && (!r.valid_until||r.valid_until>=today()));
  return {...k,periods,current,rate:current?`${Number(current.persentase).toLocaleString('id-ID')}%`:'Belum berlaku',period_count:periods.length,total_produk:periods.reduce((n,r)=>n+Number(r.total_produk||0),0)};
}).filter(k=>[k.kode,k.nama,k.tax_group,...k.periods.map(p=>`${p.persentase} ${p.valid_from} ${p.keterangan}`)].join(' ').toLowerCase().includes(filters.search.trim().toLowerCase())));
const periods=computed(()=>rows.value.filter(r=>String(r.tax_kind_id)===String(selected.value?.id)).sort((a,b)=>String(b.valid_from).localeCompare(String(a.valid_from))));
const columns=[{key:'kode',label:'Kode pajak'},{key:'nama',label:'Nama pajak'},{key:'tax_group',label:'Kelompok'},{key:'rate',label:'Tarif saat ini'},{key:'period_count',label:'Periode tarif'},{key:'total_produk',label:'Produk terkait'}];
const periodColumns=[{key:'valid_from',label:'Berlaku mulai'},{key:'valid_until',label:'Berlaku sampai',render:r=>r.valid_until||'Seterusnya'},{key:'persentase',label:'Tarif',render:r=>`${Number(r.persentase).toLocaleString('id-ID')}%`},{key:'is_active',label:'Status',render:r=>r.is_active?'Aktif':'Nonaktif'},{key:'keterangan',label:'Catatan'}];
async function load(background = false) {
  background = background === true;
  const current = loadRefresh(background, []);
  if (!background) {
    loading.value = true;
    error.value = '';
  }
  try {
    const [products, taxKinds] = await Promise.all([getProductPpnList(), getTaxKinds()]);
    if (background && !current()) return;
    rows.value = normalizeList(unwrapResponse(products));
    kinds.value = normalizeList(unwrapResponse(taxKinds));
  } catch (err) {
    if (!background) error.value = normalizeError(err);
  } finally {
    if (!background) loading.value = false;
  }
}
function clear(){Object.assign(form,{kode:'',nama:'',tax_group:'PPN',tax_kind_id:null,persentase:0,valid_from:today(),valid_until:'',is_active:true,keterangan:'',next_period:false});editing.value=null;actionError.value='';feedback.value='';}
function create(){if(!canCreate.value)return;clear();selected.value=null;open.value=true;editor.value=true;}
function history(k){clear();selected.value=k;editor.value=false;open.value=true;}
function next(){if(!canCreate.value)return;clear();Object.assign(form,{tax_kind_id:selected.value.id,tax_group:selected.value.tax_group,nama:selected.value.nama,valid_from:'',next_period:true});editor.value=true;}
function edit(r){if(!canUpdate.value)return;clear();editing.value=r.id;Object.assign(form,r,{valid_until:r.valid_until||'',next_period:false});editor.value=true;}
async function save(){if(!canSave.value)return;saving.value=true;actionError.value='';try{const payload={...form,persentase:Number(form.persentase),valid_until:form.valid_until||null};if(editing.value)await updateProductPpn(editing.value,payload);else await createProductPpn(payload);await load();if(!selected.value)selected.value=kinds.value.find(k=>k.kode===form.kode.trim().toUpperCase());editor.value=false;feedback.value='Riwayat tarif tersimpan. Dokumen yang telah diterbitkan tetap memakai pajak tersimpan.';}catch(e){actionError.value=normalizeError(e);}finally{saving.value=false;}}
async function remove(){if(!editing.value||!canDelete.value)return;saving.value=true;actionError.value='';try{await deleteProductPpn(editing.value);editor.value=false;await load();}catch(e){actionError.value=normalizeError(e);}finally{saving.value=false;}}
onMounted(load);
</script>
<template>
  <div class="space-y-5">
    <PageHeader title="Pajak" description="Satu jenis pajak dengan riwayat tarif berdasarkan tanggal berlaku."><button v-if="canCreate" class="btn-primary" @click="create">Tambah Pajak</button></PageHeader>
    <section class="grid gap-4 sm:grid-cols-3"><article v-for="(value,label) in {'Jenis pajak':kinds.length,'Tarif berlaku':groups.filter(g=>g.current).length,'Periode tarif':rows.length}" :key="label" class="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p class="text-xs uppercase tracking-widest text-slate-500">{{label}}</p><p class="mt-3 text-2xl font-bold">{{value}}</p></article></section>
    <AppFilterBar :model-value="filters" :fields="[{key:'search',label:'Cari pajak',placeholder:'Kode, nama, kelompok, atau tarif'}]" @update:model-value="Object.assign(filters,$event)" @submit="load" @reset="filters.search=''"/>
    <p v-if="error" role="alert" class="text-rose-500">{{error}}</p>
    <AppTable :rows="groups" :columns="columns" :loading="loading" clickable-rows empty-message="Belum ada jenis pajak." @row-click="history"/>
    <AppModal :open="open" :title="selected ? `Pajak · ${selected.nama}` : 'Tambah Pajak'" size="4xl" @close="open=false">
      <div class="space-y-5">
        <template v-if="selected"><div class="flex flex-wrap items-center justify-between gap-3"><p>{{selected.kode}} · {{selected.tax_group}}</p><button v-if="!editor && canCreate" class="btn-primary" @click="next">Tambah periode tarif</button></div><p class="text-sm text-slate-500">Produk dan dokumen memilih jenis pajak ini. Tarif diambil dari periode yang berlaku pada tanggal transaksi.</p><AppTable v-if="!editor" :rows="periods" :columns="periodColumns" :clickable-rows="canUpdate" @row-click="edit"/></template>
        <form v-if="editor" class="space-y-4" @submit.prevent="save">
          <div class="grid gap-4 sm:grid-cols-2">
            <template v-if="!selected"><AppFormField v-model="form.kode" label="Kode pajak" placeholder="PPN / PPH23" required/><AppFormField v-model="form.nama" label="Nama pajak" required/><label class="field-label">Kelompok<AppSelect2 v-model="form.tax_group"><option value="PPN">PPN</option><option value="PPH">PPH</option><option value="OTHER">Lain-lain</option></AppSelect2></label></template>
            <AppFormField v-model="form.persentase" label="Persentase (%)" type="number" min="0" max="100" step="0.0001" required :disabled="!canSave"/>
            <AppFormField v-model="form.valid_from" label="Berlaku mulai" type="date" required :disabled="!canSave"/>
            <AppFormField v-if="!form.next_period" v-model="form.valid_until" label="Berlaku sampai (opsional)" type="date" :min="form.valid_from" :disabled="!canSave"/>
            <label v-if="editing" class="flex items-center gap-2"><input v-model="form.is_active" type="checkbox" :disabled="!canUpdate">Periode aktif</label>
          </div>
          <p v-if="form.next_period" class="text-sm text-slate-500">Periode terakhir otomatis berakhir sehari sebelum tanggal baru. Kode dan nama pajak tetap sama.</p>
          <AppFormField v-model="form.keterangan" label="Keterangan" type="textarea" :disabled="!canSave"/>
          <div class="flex flex-wrap gap-2"><button v-if="canSave" class="btn-primary" :disabled="saving">{{saving?'Menyimpan…':'Simpan tarif'}}</button><button v-if="selected" type="button" class="btn-secondary" :disabled="saving" @click="editor=false">Kembali ke riwayat</button><button v-if="editing && canDelete" type="button" class="btn-secondary text-rose-500" :disabled="saving" @click="remove">Hapus periode</button></div>
        </form>
        <p v-if="actionError" role="alert" class="text-rose-500">{{actionError}}</p><p v-if="feedback" role="status" class="text-emerald-600">{{feedback}}</p>
      </div>
    </AppModal>
  </div>
</template>
