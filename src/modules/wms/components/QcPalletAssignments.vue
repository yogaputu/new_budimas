<script setup>
import {ref,watch,computed} from 'vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import {getWmsQuarantineTargetPallets} from '@/api/quarantinePallets';
import {unwrapResponse,normalizeError} from '@/utils/api';
const props=defineProps({quarantineId:[Number,String],rack:String,good:Number,modelValue:{type:Array,default:()=>[]}});
const emit=defineEmits(['update:modelValue']);
const options=ref([]),busy=ref(false),error=ref('');let version=0;
const total=computed(()=>props.modelValue.reduce((n,p)=>n+(Number.isFinite(Number(p.qty_pcs))?Number(p.qty_pcs):0),0));
async function load(keyword=''){
  const current=++version;busy.value=true;error.value='';
  try{
    if(!props.rack){options.value=[];return;}
    const response=unwrapResponse(await getWmsQuarantineTargetPallets(props.quarantineId,{target_rack:props.rack,search:keyword||undefined}));
    if(current===version)options.value=Array.isArray(response)?response:response.items||[];
  }catch(e){if(current===version){options.value=[];error.value=normalizeError(e);}}
  finally{if(current===version)busy.value=false;}
}
function update(index,patch){emit('update:modelValue',props.modelValue.map((row,i)=>i===index?{...row,...patch}:row));}
function select(index,id){update(index,{pallet_id:id,label:options.value.find(p=>String(p.id)===String(id))?.kode_pallet||''});}
function remove(index){emit('update:modelValue',props.modelValue.filter((_,i)=>i!==index));}
function add(){emit('update:modelValue',[...props.modelValue,{pallet_id:'',qty_pcs:'',label:''}]);}
watch(()=>[props.quarantineId,props.rack],()=>{
  emit('update:modelValue',[{pallet_id:'',qty_pcs:props.good>0?String(props.good):'',label:''}]);options.value=[];load();
},{immediate:true});
</script>
<template>
  <section class="mt-4 space-y-3" aria-label="Pembagian pallet QC">
    <div class="flex flex-wrap items-center justify-between gap-2"><h4 class="font-semibold">Pallet tujuan GOOD</h4><button type="button" class="rounded-lg border px-3 py-2 text-sm" :disabled="busy||!rack" @click="load()">Muat ulang pallet</button></div>
    <p class="text-sm text-slate-500">GOOD boleh dibagi ke beberapa pallet. Pilih lokasi fisik dan jumlah masing-masing; batas kapasitas mengikuti Master Pallet dan diperiksa ulang server.</p>
    <p v-if="error" role="alert" class="text-sm text-rose-600">{{error}}</p>
    <div v-for="(row,index) in modelValue" :key="index" class="grid gap-3 rounded-xl border border-slate-300/40 p-3 md:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr_auto] md:items-end">
      <div><AppSearchSelect :model-value="row.pallet_id" :label="`Pallet GOOD ${index+1}`" placeholder="Pilih pallet tujuan fisik"
        :dropdown-portal="true" :remote-search="true" :disabled="!rack" :loading="busy"
        :options="options.map(p=>({value:String(p.id),label:p.kode_pallet,raw:p}))" :display-value="row.label"
        empty-text="Tidak ada pallet aktif yang sesuai. Periksa master pallet dan rak tujuan."
        @search="load" @update:model-value="id=>select(index,id)" />
        <p v-if="options.find(p=>String(p.id)===String(row.pallet_id))" class="mt-1 text-xs text-slate-500">Batas master: {{options.find(p=>String(p.id)===String(row.pallet_id)).max_qty_pcs||'tidak dibatasi'}} PCS · {{options.find(p=>String(p.id)===String(row.pallet_id)).max_qty_karton||'tidak dibatasi'}} karton · {{Number(options.find(p=>String(p.id)===String(row.pallet_id)).max_berat_kg)||'tidak dibatasi'}} kg (termasuk isi yang sudah ada)</p>
      </div>
      <label class="text-sm">GOOD pallet {{index+1}} (PCS)<input type="number" min="1" step="1" :value="row.qty_pcs" class="mt-1 w-full rounded-xl border border-slate-300 bg-transparent px-3 py-3 dark:border-slate-700" @input="update(index,{qty_pcs:$event.target.value})" /></label>
      <label class="text-sm">Berat GOOD pallet {{index+1}} (kg)<input type="number" min="0.001" step="0.001" :value="row.weight_kg||''" class="mt-1 w-full rounded-xl border border-slate-300 bg-transparent px-3 py-3 dark:border-slate-700" placeholder="Wajib jika master membatasi berat" @input="update(index,{weight_kg:$event.target.value})" /></label>
      <button v-if="modelValue.length>1" type="button" class="rounded-lg border px-3 py-3 text-sm" @click="remove(index)">Hapus pallet {{index+1}}</button>
    </div>
    <div class="flex flex-wrap items-center justify-between gap-2"><p class="text-sm" aria-live="polite">Total alokasi {{total}} dari GOOD {{good}} PCS</p><button type="button" class="rounded-lg border px-3 py-2 text-sm font-semibold" :disabled="!rack||modelValue.length>=100" @click="add">Tambah pallet</button></div>
  </section>
</template>
