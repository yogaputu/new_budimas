<script setup>
import { purchasingSteps } from '../utils/reportCatalog';
</script>
<template>
  <details class="panel p-4">
    <summary class="cursor-pointer text-sm font-semibold">Panduan fungsi dan alur Purchasing</summary>
    <p class="mt-3 text-sm text-slate-500 dark:text-slate-400">Mulai dari Buat Purchase Order untuk mengisi cabang, principal, produk, dan jumlah pesanan. Pesanan kemudian ditinjau melalui Approval Purchase Order.</p>
    <p class="mt-2 text-sm font-medium">Buat Purchase Order → Approval Purchase Order → Penerimaan → Finalisasi → Tagihan / pembayaran.</p>
    <div class="mt-4 overflow-x-auto">
      <table class="w-full min-w-[620px] text-left text-sm" aria-label="Fungsi menu Purchasing">
        <thead><tr class="border-b border-slate-200 dark:border-slate-700"><th class="p-3">Menu</th><th class="p-3">Kegunaan</th><th class="p-3">Hasil / tahap berikutnya</th></tr></thead>
        <tbody><tr v-for="step in purchasingSteps" :key="step.label" class="border-b border-slate-200 last:border-0 dark:border-slate-800"><th class="p-3 font-medium">{{ step.label }}</th><td class="p-3">{{ step.purpose }}</td><td class="p-3">{{ step.result }}</td></tr></tbody>
      </table>
    </div>
  </details>
</template>
