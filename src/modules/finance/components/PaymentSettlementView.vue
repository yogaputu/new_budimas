<script setup>
import { computed,ref } from 'vue';
import { showFinancialPrint } from '@/utils/financialReportPrint';
import { settlementHtml,settlementPresentation,settlementMoney as money } from '../settlementView';
const props=defineProps({documents:{type:Array,default:()=>[]}});
const presented=computed(()=>props.documents.map(settlementPresentation));
const printError=ref('');
function print(doc){printError.value=showFinancialPrint('Rincian Pembayaran Lengkap',settlementHtml(doc))?'':'Izinkan pop-up untuk membuka pratinjau cetak.';}
</script>
<template>
 <section v-for="doc in presented" :key="`${doc.receipt_id}-${doc.receipt_revision}-${doc.id_sales_order}`" aria-label="Rincian pembayaran lengkap" class="payment-settlement-view min-w-0 space-y-4 rounded-2xl border-2 border-cyan-500/40 bg-slate-50 p-4">
  <div class="flex flex-wrap items-start justify-between gap-3"><div><h3 class="text-lg font-bold">{{ doc.posting_mode==='RETURN_CLEARING_V1' ? 'Jurnal Pembayaran SO' : 'Rincian Pembayaran Lengkap' }}</h3><p class="break-words font-semibold">{{ doc.number }} · Revisi {{ doc.receipt_revision }} · {{ doc.no_order }}</p><p>Faktur {{ doc.no_faktur }}</p></div><button class="btn-secondary" type="button" @click="print(doc)">Cetak Rincian Pembayaran</button></div>
  <p class="text-sm">{{ doc.notice }}</p>
  <p v-if="doc.display_warning" role="alert" class="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{{ doc.display_warning }}</p>
  <p v-if="doc.reversal_journal_ids?.length" role="status" class="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Riwayat dibatalkan/dibalik oleh jurnal {{ doc.reversal_journal_ids.map(id=>`#${id}`).join(', ') }}. Bukan pelunasan aktif.</p>
  <p v-else-if="doc.cn_only" role="status" class="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">Pembayaran 100% CN. Pelunasan sudah tercatat pada jurnal retur; tidak dibuat jurnal pembayaran atau posting tambahan.</p>
  <p class="text-xs sm:hidden">Geser tabel ke kanan untuk melihat kolom Debit dan Kredit.</p>
  <div class="overflow-x-auto"><table class="w-full text-left text-sm" aria-label="Komponen pelunasan dan jurnal asal"><thead><tr><th class="p-2">Akun / Komponen</th><th class="p-2">Jurnal Asal</th><th class="p-2 text-right">Debit</th><th class="p-2 text-right">Kredit</th></tr></thead><tbody><tr v-for="(line,i) in doc.lines || []" :key="i" class="border-t border-slate-400/30 align-top"><td class="min-w-[175px] p-2">{{ line.kode_jurnal }} {{ line.nama_akun }}<p v-if="line.reference" class="mt-1 text-xs">{{ line.reference }}</p><p v-if="line.allocation_note" class="mt-1 text-xs">{{ line.allocation_note }}</p></td><td class="min-w-[130px] p-2">{{ (line.journal_ids || [line.journal_id]).map(id=>`#${id}`).join(', ') }}<p class="text-xs">{{ line.origin_label }}</p></td><td class="whitespace-nowrap p-2 text-right tabular-nums">{{ money(line.debit) }}</td><td class="whitespace-nowrap p-2 text-right tabular-nums">{{ money(line.kredit) }}</td></tr></tbody><tfoot><tr class="border-t border-slate-400/30 font-bold"><td class="p-2" colspan="2">Total rincian pelunasan — bukan jurnal baru</td><td class="whitespace-nowrap p-2 text-right">{{ money(doc.total_debit) }}</td><td class="whitespace-nowrap p-2 text-right">{{ money(doc.total_kredit) }}</td></tr></tfoot></table></div>
  <p v-if="!doc.balanced" role="alert" class="text-rose-600">Rincian belum seimbang; periksa jurnal asal. Tidak ada penyesuaian otomatis.</p>
  <details v-if="doc.returns?.length" class="rounded-xl border border-slate-400/30 p-3 text-sm"><summary class="cursor-pointer font-semibold">Jejak CN / retur dan HPP</summary><p v-for="r in doc.returns" :key="r.journal_id" class="mt-2">Retur ID {{ r.return_id }} · Jurnal #{{ r.journal_id }} · SO asal {{ r.source_order }} · DPP {{ money(r.dpp) }} + PPN {{ money(r.vat) }} = CN {{ money(r.gross) }}. HPP/GIT {{ money(r.cost) }} tetap di jurnal retur dan tidak dijumlahkan lagi ke pelunasan.</p></details>
  <p v-if="printError" role="alert" class="text-rose-600">{{ printError }}</p>
 </section>
</template>
<style scoped>
.payment-settlement-view .btn-secondary { color:inherit; }
</style>
