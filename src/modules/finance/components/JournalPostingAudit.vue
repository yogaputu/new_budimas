<script setup>
defineProps({collapsible:Boolean});
</script>
<template>
 <details v-if="collapsible" class="rounded-2xl border border-slate-400/30 p-4">
  <summary class="cursor-pointer font-semibold">Lihat posting asli/audit</summary>
  <div class="mt-4 space-y-5"><slot /></div>
 </details>
 <div v-else class="space-y-5"><slot /></div>
</template>
