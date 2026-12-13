<script setup>
defineProps({ cards: { type: Array, default: () => [] } });
</script>

<template>
  <section aria-label="Ringkasan" class="grid min-w-0 grid-cols-2 gap-3" :class="cards.length === 5 ? 'xl:grid-cols-5' : 'xl:grid-cols-4'">
    <div v-for="card in cards" :key="card.label" class="panel min-w-0 p-4">
      <p class="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">{{ card.label }}</p>
      <p class="mt-3 break-words text-xl font-bold tabular-nums text-slate-950 dark:text-white">{{ card.value }}</p>
    </div>
  </section>
</template>
