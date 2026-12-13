<script setup>
import { ref, watch } from 'vue';
import AppModal from '@/shared/components/AppModal.vue';
const props=defineProps({open:Boolean,name:{type:String,default:'laporan'},formats:{type:Array,default:()=>['pdf','csv']}});
const emit=defineEmits(['close','export']);
const filename=ref(props.name),format=ref('pdf');
watch(()=>props.open,value=>{if(value){filename.value=props.name;format.value=props.formats[0]||'pdf';}});
</script>
<template>
  <AppModal :open="open" title="Ekspor & Cetak" size="sm" @close="emit('close')">
    <form class="space-y-4" @submit.prevent="emit('export',{format,filename});emit('close')">
      <label class="field-label">Nama berkas<input v-model="filename" class="field-control" maxlength="100" required></label>
      <fieldset class="space-y-3"><legend class="font-semibold mb-2">Format</legend><label v-if="formats.includes('pdf')" class="flex gap-2"><input v-model="format" type="radio" value="pdf">Cetak / Simpan PDF</label><label v-if="formats.includes('csv')" class="flex gap-2"><input v-model="format" type="radio" value="csv">CSV</label></fieldset>
      <div class="flex justify-end gap-2"><button type="button" class="btn-secondary" @click="emit('close')">Batal</button><button class="btn-primary">Lanjutkan</button></div>
    </form>
  </AppModal>
</template>
