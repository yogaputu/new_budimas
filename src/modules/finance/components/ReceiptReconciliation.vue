<script setup>
import { computed } from 'vue';
import { receiptReconciliationView } from '../receiptReconciliation.js';
const props = defineProps({ value:{type:Object,default:null} });
const view = computed(() => receiptReconciliationView(props.value));
const summary = computed(() => view.value?.summary);
const money = value => new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR'}).format(Number(value || 0));
const methods = { CASH:'Tunai', TRANSFER:'Non Tunai', GIRO:'Giro' };
const settlementSources = computed(()=>[
  ...Object.entries(methods).map(([key,label])=>({key,label,amount:summary.value?.real?.[key],note:'Dana riil'})),
  {key:'RETURN',label:'Nota Retur / CN',amount:summary.value?.other?.RETURN,note:'Pemakaian CN, bukan tambahan kas/bank'},
  {key:'ADVANCE',label:'Uang Muka Customer',amount:summary.value?.other?.ADVANCE,note:'Pemakaian saldo uang muka'},
  {key:'FEE',label:'Biaya Lain',amount:summary.value?.other?.FEE,note:'Penyesuaian non-kas'}
]);
</script>
<template>
  <section v-if="summary" class="space-y-4" aria-label="Rekonsiliasi tiga arah">
    <h3 class="text-lg font-semibold">Ringkasan & Rekonsiliasi Tiga Arah</h3>
    <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <div v-for="(label,key) in {remaining_before:'Sisa Piutang Sebelum',total_funds:'Total Sumber Pelunasan',paid:'Alokasi ke Faktur',remaining_after:'Sisa Piutang Sesudah',excess:'Kelebihan Dana'}" :key="key" class="rounded-xl border border-slate-400/30 p-3"><p class="text-sm">{{ label }}</p><b class="mt-1 block">{{ money(summary[key]) }}</b></div>
    </div>
    <div class="overflow-x-auto"><table class="w-full text-left text-sm" aria-label="Seluruh sumber pelunasan"><thead><tr><th class="p-2">Sumber Pelunasan</th><th class="p-2">Nominal Terpilih</th><th class="p-2">Keterangan</th></tr></thead><tbody>
      <tr v-for="source in settlementSources" :key="source.key" class="border-t border-slate-400/30"><td class="p-2">{{ source.label }}</td><td class="p-2 whitespace-nowrap">{{ money(source.amount) }}</td><td class="p-2">{{ source.note }}</td></tr>
      <tr class="border-t border-slate-400/30 font-bold"><td class="p-2">Total Sumber Pelunasan</td><td class="p-2">{{ money(summary.total_funds) }}</td><td class="p-2">Dana riil + CN/Retur + uang muka + biaya</td></tr>
      <tr><td class="p-2">Alokasi ke Faktur</td><td class="p-2">{{ money(summary.paid) }}</td><td class="p-2">Mengurangi piutang</td></tr>
      <tr><td class="p-2">Kelebihan Dana</td><td class="p-2">{{ money(summary.excess) }}</td><td class="p-2">Uang muka {{ money(summary.advance_excess) }} · biaya lain {{ money(summary.fee_excess) }}</td></tr>
      <tr v-if="summary.settlement_difference!==null" class="border-t border-slate-400/30"><td class="p-2">Selisih Perhitungan Alokasi</td><td class="p-2">{{ money(summary.settlement_difference) }}</td><td class="p-2">Total sumber − alokasi ke faktur − kelebihan dana</td></tr>
    </tbody></table></div>
    <p v-if="summary.settlement_matched!==null" class="rounded-xl p-3 text-sm" :class="summary.settlement_matched?'bg-emerald-50 text-emerald-900':'bg-rose-50 text-rose-900'" role="status">{{ summary.settlement_matched?'ALOKASI SUMBER PELUNASAN SESUAI':'Rincian sumber pelunasan tidak sama dengan alokasi dan kelebihan; periksa dokumen.' }}. CN dan uang muka ikut total pelunasan, tetapi tidak menambah saldo kas/bank.</p>
    <details class="rounded-xl border border-slate-400/30 p-3" :open="!summary.matched">
      <summary class="cursor-pointer font-semibold">Pencocokan Dana Riil dengan Klaim Sales</summary>
      <div class="mt-3 overflow-x-auto"><table class="w-full text-left text-sm" aria-label="Pencocokan klaim Sales"><thead><tr><th class="p-2">Komponen</th><th class="p-2">Klaim Sales</th><th class="p-2">Dana Riil</th><th class="p-2">Selisih</th></tr></thead><tbody>
      <tr v-for="(label,key) in methods" :key="key" class="border-t border-slate-400/30"><td class="p-2">{{ label }}</td><td class="p-2">{{ money(summary.claims?.[key]) }}</td><td class="p-2">{{ money(summary.real?.[key]) }}</td><td class="p-2">{{ money(Number(summary.real?.[key] || 0)-Number(summary.claims?.[key] || 0)) }}</td></tr>
      <tr class="border-t border-slate-400/30"><td class="p-2">Subtotal Dana Riil</td><td class="p-2">{{ money(summary.total_claim) }}</td><td class="p-2">{{ money(summary.total_real) }}</td><td class="p-2">{{ money(summary.cash_difference) }}</td></tr>
      <tr><td class="p-2">Biaya Penutup Kekurangan Setoran</td><td class="p-2">—</td><td class="p-2">{{ money(summary.fee_claim_offset) }}</td><td class="p-2">+ {{ money(summary.fee_claim_offset) }}</td></tr>
      <tr class="border-t border-slate-400/30 font-bold"><td class="p-2">Total Pembanding Klaim</td><td class="p-2">{{ money(summary.total_claim) }}</td><td class="p-2">{{ money(summary.total_reconciled) }}</td><td class="p-2">{{ money(summary.difference) }}</td></tr>
    </tbody></table></div>
      <div :class="summary.matched ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'" class="mt-3 rounded-xl p-3" role="status"><b>{{ summary.matched ? 'KLAIM SALES COCOK' : 'ADA SELISIH KLAIM — periksa setiap faktur sebelum finalisasi' }}</b><p class="mt-1 text-sm">Ini membandingkan setoran dana riil dengan klaim Sales, bukan menghitung kelebihan pelunasan. Biaya hanya menutup kekurangan setoran sampai nominal klaim. Seluruh biaya tetap masuk sumber pelunasan di atas.</p></div>
    </details>
    <div class="overflow-x-auto"><table class="w-full text-left text-sm" aria-label="Pelunasan per faktur"><thead><tr><th class="p-2">Faktur / Customer</th><th class="p-2">Piutang Sebelum</th><th class="p-2">Dana Riil</th><th class="p-2">CN/Retur</th><th class="p-2">Uang Muka</th><th class="p-2">Biaya</th><th class="p-2">Total Sumber</th><th class="p-2">Alokasi</th><th class="p-2">Kelebihan</th><th class="p-2">Piutang Sesudah</th></tr></thead><tbody><tr v-for="i in view.invoices" :key="i.id_faktur" class="border-t border-slate-400/30"><td class="p-2"><b>{{ i.no_faktur }}</b><p>{{ i.nama_customer }}</p></td><td class="p-2">{{ money(i.remaining_before) }}</td><td class="p-2">{{ money(i.total_real) }}</td><td class="p-2">{{ money(i.other?.RETURN) }}</td><td class="p-2">{{ money(i.other?.ADVANCE) }}</td><td class="p-2">{{ money(i.other?.FEE) }}</td><td class="p-2">{{ money(i.total_funds) }}</td><td class="p-2">{{ money(i.paid) }}</td><td class="p-2">{{ money(i.excess) }}</td><td class="p-2">{{ money(i.remaining_after) }}</td></tr></tbody></table></div>
  </section>
  <p v-else class="rounded-xl bg-amber-50 p-3 text-amber-900">Dokumen lama belum memiliki snapshot rekonsiliasi. Periksa rincian alokasi dan saldo sebelum melanjutkan.</p>
</template>
