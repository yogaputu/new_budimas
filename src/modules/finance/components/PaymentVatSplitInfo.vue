<script setup>
defineProps({ value: { type: Object, default: null } });
const money = value => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 }).format(Number(value || 0));
</script>
<template>
  <section v-if="value" aria-label="Pemisahan PPN pembayaran" class="space-y-3 rounded-2xl border border-slate-400/30 bg-slate-50 p-4 text-sm">
    <h3 class="font-semibold">Pemisahan Debit PPN Pembayaran</h3>
    <p>Sumber bruto {{ money(value.gross_sources) }} = debit sumber neto {{ money(value.net_sources) }} + debit PPN {{ money(value.vat) }}. Nilai pelunasan, kelebihan dana, dan kas/bank tidak berubah.</p>
    <p>Reklasifikasi sumber tercatat terpisah pada jurnal <b>#{{ value.source_journal_id }}</b>{{ value.reversal_journal_id ? ` · Dibalik oleh #${value.reversal_journal_id}` : '' }}. Reklasifikasi dan pembayaran saling menutup porsi PPN sumber; PPN realisasi tidak dibukukan dua kali.</p>
    <div class="overflow-x-auto">
      <table class="w-full text-left" aria-label="Rincian pemisahan sumber PPN"><thead><tr><th class="p-2">Sumber / Akun</th><th class="p-2">Bruto</th><th class="p-2">Debit Neto</th><th class="p-2">Porsi PPN</th></tr></thead>
        <tbody><tr v-for="source in value.source_snapshot || []" :key="source.line_index" class="border-t border-slate-400/30"><td class="p-2 min-w-[180px]">{{ source.account }}</td><td class="p-2 whitespace-nowrap">{{ money(source.gross) }}</td><td class="p-2 whitespace-nowrap">{{ money(source.net) }}</td><td class="p-2 whitespace-nowrap">{{ money(source.vat) }}</td></tr></tbody>
      </table>
    </div>
    <p>PPN mengikuti bagian piutang yang dilunasi. CN tetap dijurnal pada retur terpisah; kelebihan dana tidak menambah dasar PPN.</p>
  </section>
</template>
