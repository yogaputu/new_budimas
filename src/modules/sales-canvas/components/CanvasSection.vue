<script setup>
defineProps({ title: { type: String, required: true }, description: String, count: { type: Number, default: null } });
</script>

<template>
  <section class="min-w-0" :aria-label="title">
    <header class="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0">
        <h2 class="text-base font-semibold text-slate-950 dark:text-white">{{ title }}</h2>
        <p v-if="description" class="mt-1 text-sm text-slate-500 dark:text-slate-400">{{ description }}</p>
      </div>
      <span v-if="count !== null" class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400">{{ count }} data</span>
      <slot name="actions" />
    </header>
    <slot />
    <p class="mt-2 text-xs text-slate-500 dark:text-slate-400 md:hidden">Geser tabel ke samping untuk melihat kolom lainnya.</p>
  </section>
</template>
