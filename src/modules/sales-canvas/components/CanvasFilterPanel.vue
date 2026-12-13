<script setup>
import '../canvasPresentation.css';
defineProps({ title: { type: String, required: true }, description: { type: String, default: 'Urutan filter: Cabang → Perusahaan → Principal → Sales Canvas.' }, busy: Boolean });
defineEmits(['apply', 'reset']);
</script>

<template>
  <section class="panel-muted p-4" :aria-label="title">
    <h2 class="text-sm font-bold text-slate-950 dark:text-white">{{ title }}</h2>
    <p v-if="description" class="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">{{ description }}</p>
    <div class="mt-4 grid min-w-0 items-end gap-3 md:grid-cols-2 xl:grid-cols-4"><slot /></div>
    <div class="mt-4 flex flex-wrap gap-2">
      <button type="button" class="btn-primary" :disabled="busy" @click="$emit('apply')">{{ busy ? 'Memuat...' : 'Terapkan' }}</button>
      <button type="button" class="btn-secondary" :disabled="busy" @click="$emit('reset')">Reset</button>
    </div>
  </section>
</template>
