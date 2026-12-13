<script setup>
import {computed} from 'vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import {getRowBranchIds,getRowCompanyIds} from '@/utils/accessScope';
const props=defineProps({modelValue:{type:Object,required:true},companies:Array,branches:Array,principals:Array,disabled:Boolean});
const emit=defineEmits(['update:modelValue']);
const label=r=>`${r.kode?`${r.kode} - `:''}${r.nama||r.name||r.id}`;
const matches=(ids,id)=>!ids.length||ids.some(v=>String(v)===String(id));
const companyOptions=computed(()=>(props.companies||[]).map(r=>({value:String(r.id),label:label(r)})));
const branchOptions=computed(()=>{
  const company=(props.companies||[]).find(r=>String(r.id)===String(props.modelValue.id_perusahaan));
  const linked=getRowBranchIds(company);
  return (props.branches||[]).filter(r=>linked.length?matches(linked,r.id):matches(getRowCompanyIds(r),props.modelValue.id_perusahaan)).map(r=>({value:String(r.id),label:label(r)}));
});
const principalOptions=computed(()=>(props.principals||[]).filter(r=>matches(getRowCompanyIds(r),props.modelValue.id_perusahaan)&&matches(getRowBranchIds(r),props.modelValue.id_cabang)).map(r=>({value:String(r.id),label:label(r)})));
function update(field,value){
  const next={...props.modelValue,[field]:value};
  if(field==='id_perusahaan'){next.id_cabang='';next.id_principal='';}
  if(field==='id_cabang')next.id_principal='';
  emit('update:modelValue',next);
}
</script>
<template>
  <AppSearchSelect :model-value="modelValue.id_perusahaan" label="Perusahaan" placeholder="Pilih perusahaan" :options="companyOptions" :disabled="disabled" @update:model-value="update('id_perusahaan',$event)" />
  <AppSearchSelect :model-value="modelValue.id_cabang" label="Cabang" placeholder="Pilih cabang" :options="branchOptions" :disabled="disabled||!modelValue.id_perusahaan" @update:model-value="update('id_cabang',$event)" />
  <AppSearchSelect :model-value="modelValue.id_principal" label="Principal" placeholder="Pilih principal" :options="principalOptions" :disabled="disabled||!modelValue.id_cabang" @update:model-value="update('id_principal',$event)" />
</template>
