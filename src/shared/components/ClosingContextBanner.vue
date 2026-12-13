<script setup>
import {ref,onMounted,onUnmounted} from 'vue';
import {correctionContext,clearCorrection} from '@/utils/closingContext';
const active=ref(null);const refresh=()=>active.value=correctionContext();let timer;
onMounted(()=>{refresh();window.addEventListener('budimas-correction-change',refresh);timer=setInterval(refresh,30000);});
onUnmounted(()=>{window.removeEventListener('budimas-correction-change',refresh);clearInterval(timer);});
</script>
<template><aside v-if="active" role="status" class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400 bg-amber-50 p-4 text-amber-900 dark:bg-amber-950 dark:text-amber-100"><div><p class="font-semibold">Mode koreksi #{{active.id}} aktif</p><p class="text-sm">Hanya dokumen dan tanggal yang disetujui. Seluruh perubahan dicatat.</p></div><button class="btn-secondary" @click="clearCorrection">Akhiri mode koreksi</button></aside></template>
