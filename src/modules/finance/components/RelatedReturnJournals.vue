<script setup>
defineProps({ rows: { type: Array, default: () => [] } });
const money = value => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 }).format(Number(value || 0));
</script>

<template>
  <section v-if="rows.length" aria-label="Rincian CN dan PPN terkait" class="space-y-3 rounded-2xl border border-slate-400/30 bg-slate-50 p-4">
    <h3 class="font-semibold">Retur / CN dan PPN — Jurnal Terpisah</h3>
    <p class="text-sm">Rincian referensi, tidak diposting ulang atau ditambahkan ke total jurnal pembayaran. PPN penjualan tetap tercantum dalam rincian nota.</p>
    <article v-for="row in rows" :key="`${row.journal_id}-${row.target_invoice}`" class="space-y-2 border-t border-slate-400/30 pt-3 text-sm">
      <p class="font-semibold">{{ row.return_number }} · Jurnal #{{ row.journal_id }}{{ row.reversal_journal_id ? ` · Dibalik oleh #${row.reversal_journal_id}` : '' }}</p>
      <p class="break-words">{{ row.description }}</p>
      <dl class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div><dt>DPP Retur Jual (jurnal retur)</dt><dd class="font-semibold tabular-nums">{{ money(row.dpp) }}</dd></div>
        <div><dt>PPN Retur (jurnal retur)</dt><dd class="font-semibold tabular-nums">{{ money(row.vat) }}</dd></div>
        <div><dt>Total CN pada jurnal retur</dt><dd class="font-semibold tabular-nums">{{ money(row.gross) }}</dd></div>
        <div><dt>CN untuk nota {{ row.target_invoice }}</dt><dd class="font-semibold tabular-nums">{{ money(row.target_amount) }}</dd></div>
      </dl>
      <p>SO asal: {{ row.source_order }} · HPP/Goods in Transit asal: {{ money(row.cost) }}</p>
    </article>
  </section>
</template>
