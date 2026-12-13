<script setup>
import { computed, ref, watch } from 'vue';
import { stockGroups, stockTotals, stockRecapColumns, stockNumber, stockMoney, stockUnit } from '../stockCardView';
const props = defineProps({ rows: { type: Array, default: () => [] }, loading: Boolean });
defineEmits(['detail']);
const page = ref(1), size = ref(50);
const totalPages = computed(() => Math.max(1, Math.ceil(props.rows.length / size.value)));
const groups = computed(() => stockGroups(props.rows.slice((page.value - 1) * size.value, page.value * size.value)));
const totals = computed(() => stockTotals(props.rows));
const allGroups = computed(() => new Map(stockGroups(props.rows).map(group => [group.key, group])));
const numeric = (row, key) => key.endsWith('_value') ? stockMoney(row[key]) : stockNumber(row[key]);
watch(() => props.rows, () => { page.value = 1; });
watch(size, () => { page.value = 1; });
</script>
<template>
  <section class="panel overflow-hidden" aria-label="Rekap kartu stok">
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
      <div><h2 class="font-semibold">Rekap Persediaan per Principal</h2><p class="mt-1 text-sm text-slate-500 dark:text-slate-400">Klik Detail untuk melihat batch, kedaluwarsa, dan histori mutasi produk.</p></div>
      <span class="text-sm text-slate-500 dark:text-slate-400">{{ rows.length }} produk/cabang</span>
    </div>
    <div class="overflow-x-auto">
      <table class="min-w-[1650px] text-sm">
        <thead class="bg-slate-50 text-slate-500 dark:bg-slate-900 dark:text-slate-400"><tr><th class="min-w-[220px]">Produk</th><th>Cabang</th><th v-for="[key,label] in stockRecapColumns" :key="key" class="text-right">{{ label }}</th><th class="text-right">Tindakan</th></tr></thead>
        <tbody class="bg-white dark:bg-slate-950">
          <tr v-if="loading"><td colspan="13" class="py-10 text-center text-slate-500">Memuat kartu stok…</td></tr>
          <tr v-else-if="!rows.length"><td colspan="13" class="py-10 text-center text-slate-500">Belum ada saldo atau mutasi untuk filter ini.</td></tr>
          <template v-else v-for="group in groups" :key="group.key">
            <tr class="bg-slate-100 dark:bg-slate-900"><td colspan="13" class="font-semibold">Principal · {{ group.principal }} <span class="font-normal text-slate-500 dark:text-slate-400">— {{ group.perusahaan }}</span></td></tr>
            <tr v-for="row in group.rows" :key="row.key" class="hover:bg-slate-50 dark:hover:bg-slate-900/60">
              <td><p class="font-semibold">{{ row.kode_sku }}</p><p>{{ row.produk }}</p><p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Satuan dasar: {{ stockUnit(row) }}</p></td>
              <td>{{ row.cabang }}</td>
              <td v-for="[key] in stockRecapColumns" :key="key" class="whitespace-nowrap text-right" :class="key.startsWith('closing') ? 'font-semibold' : ''">{{ numeric(row,key) }}</td>
              <td class="text-right"><button class="btn-secondary" :aria-label="`Detail ${row.kode_sku} ${row.cabang}`" @click="$emit('detail',row)">Detail</button></td>
            </tr>
            <tr class="bg-slate-50 font-semibold dark:bg-slate-900"><td colspan="2">Subtotal · {{ group.principal }}<p class="text-xs font-normal text-slate-500 dark:text-slate-400">Seluruh hasil filter principal ini</p></td><td v-for="[key] in stockRecapColumns" :key="key" class="whitespace-nowrap text-right">{{ numeric(allGroups.get(group.key).total,key) }}</td><td /></tr>
          </template>
        </tbody>
        <tfoot v-if="rows.length&&!loading" class="bg-slate-100 font-semibold dark:bg-slate-900"><tr><td colspan="2">Total Persediaan<p class="text-xs font-normal text-slate-500 dark:text-slate-400">Seluruh hasil filter · kuantitas dalam satuan dasar</p></td><td v-for="[key] in stockRecapColumns" :key="key" class="whitespace-nowrap text-right">{{ numeric(totals,key) }}</td><td /></tr></tfoot>
      </table>
    </div>
    <nav class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm dark:border-slate-800" aria-label="Halaman rekap kartu stok">
      <span>{{ rows.length }} produk/cabang · Halaman {{ page }} / {{ totalPages }}</span>
      <div class="flex flex-wrap items-center gap-2"><label class="flex items-center gap-2">Per halaman<select v-model.number="size" class="field-control !w-auto"><option :value="50">50</option><option :value="100">100</option></select></label><button class="btn-secondary" :disabled="page<=1" @click="page--">Sebelumnya</button><button class="btn-secondary" :disabled="page>=totalPages" @click="page++">Berikutnya</button></div>
    </nav>
  </section>
</template>
