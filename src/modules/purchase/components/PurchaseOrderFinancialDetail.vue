<script setup>
import { computed } from 'vue';
import { purchaseOrderDetail } from '../utils/purchaseOrderDetail';

const props = defineProps({ order: { type: Object, required: true } });
const detail = computed(() => purchaseOrderDetail(props.order));
const number = (value, digits = 2) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value))
  ? '—' : Number(value).toLocaleString('id-ID', { maximumFractionDigits: digits });
const money = (value, digits = 2) => number(value, digits) === '—' ? '—' : `Rp ${number(value, digits)}`;
const summary = computed(() => [
  ['DPP awal diterima', detail.value.finalized.gross], ['Total diskon', detail.value.finalized.discount],
  ['DPP bersih', detail.value.finalized.net], ['PPN', detail.value.finalized.tax],
  ['Biaya lainnya', detail.value.finalized.otherCost], ['Total penerimaan final', detail.value.finalized.total]
]);
const receiptSummary = receipt => [
  ['DPP sebelum diskon', receipt.financials.dpp_gross],
  ['Diskon produk', receipt.financials.product_discount_total],
  [`Diskon keseluruhan${receipt.discountLabel ? ` (${receipt.discountLabel})` : ''}`, receipt.financials.header_discount_amount],
  ['Total diskon', receipt.financials.discount_total], ['DPP bersih', receipt.financials.dpp_net],
  ['PPN', receipt.financials.ppn], ['Biaya lainnya', receipt.financials.other_cost], ['Total nota', receipt.financials.total]
];
</script>

<template>
  <section class="po-financial-detail space-y-5" aria-label="Rincian harga dan HPP Purchase Order">
    <section class="space-y-3" aria-label="Harga pesanan PO">
      <div>
        <h3 class="font-semibold">Harga pesanan PO</h3>
        <p class="muted mt-1 text-xs leading-5">Harga dari PO tersimpan, bukan harga master terbaru. Diskon final ditampilkan per penerimaan di bawah.</p>
      </div>
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <article v-for="[label, amount] in [['DPP pesanan', detail.order.gross], ['Estimasi PPN pesanan', detail.order.tax], ['Estimasi total + PPN', detail.order.total]]" :key="label" class="cost-card">
          <p class="muted text-xs">{{ label }}</p><p class="mt-2 font-semibold">{{ money(amount) }}</p>
        </article>
        <article class="cost-card"><p class="muted text-xs">Jumlah pesanan</p><p class="mt-2 font-semibold">{{ number(detail.order.pcs) }} PCS</p></article>
      </div>
      <div class="table-shell">
        <table class="cost-table" aria-label="Rincian produk PO">
          <thead><tr><th>Produk</th><th>Pesanan / sisa</th><th>Harga PO / PCS</th><th>DPP sebelum diskon</th><th>Estimasi PPN</th></tr></thead>
          <tbody>
            <tr v-for="product in detail.products" :key="product.key">
              <td><p class="font-semibold">{{ product.produk_kode }} · {{ product.produk_nama }}</p>
                <details v-if="product.uoms.length" class="mt-2 text-xs">
                  <summary class="cursor-pointer">Rincian UOM &amp; harga</summary>
                  <ul class="muted mt-2 space-y-2">
                    <li v-for="(uom, index) in product.uoms" :key="uom.id || index">
                      {{ number(uom.quantity) }} {{ uom.uom_kode || uom.uom_nama }} × {{ number(uom.factor) }} PCS = {{ number(uom.pcs) }} PCS<br>
                      Harga {{ money(uom.price) }}/{{ uom.uom_kode || uom.uom_nama }} · DPP {{ money(uom.gross) }}
                    </li>
                  </ul>
                </details>
              </td>
              <td class="numeric">{{ number(product.pcs) }} PCS<p class="muted mt-1 text-xs">Sisa {{ number(product.total_tersisa) }} PCS</p></td>
              <td class="numeric">{{ money(product.unitPrice, 6) }}<p class="muted mt-1 text-xs">Sebelum diskon &amp; PPN</p></td>
              <td class="numeric">{{ money(product.gross) }}</td>
              <td class="numeric">{{ money(product.tax) }}<p class="muted mt-1 text-xs">{{ number(product.taxRate) }}%</p></td>
            </tr>
            <tr v-if="!detail.products.length"><td colspan="5" class="muted py-6 text-center">Belum ada rincian produk.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="space-y-3" aria-label="Diskon dan estimasi HPP penerimaan">
      <div><h3 class="font-semibold">Diskon &amp; estimasi HPP pembelian</h3>
        <p class="muted mt-1 text-xs leading-5">Harga neto/PCS = (DPP awal − diskon produk − alokasi diskon keseluruhan) ÷ PCS diterima.
          PPN dan biaya lainnya ditampilkan terpisah, tidak dialokasikan ke estimasi HPP ini.
          HPP penjualan tetap mengikuti FIFO tercatat; tampilan ini tidak menilai ulang stok atau membuat jurnal.</p>
      </div>
      <p v-if="!detail.receiptDataAvailable" role="status" class="notice">Rincian penerimaan belum tersedia dari server. Diskon dan HPP bersih belum dapat ditampilkan.</p>
      <p v-else-if="!detail.receipts.length" role="status" class="notice">Belum ada penerimaan barang untuk PO ini. Diskon dan harga neto final tersedia setelah konfirmasi penerimaan.</p>
      <template v-else>
        <div v-if="detail.finalized.count" class="cost-card">
          <p class="text-sm font-semibold">Ringkasan {{ detail.finalized.count }} penerimaan yang sudah difinalisasi</p>
          <p v-if="detail.finalized.pending" class="muted mt-1 text-xs">{{ detail.finalized.pending }} penerimaan lain belum memiliki rincian final; tidak dimasukkan dalam ringkasan ini.</p>
          <dl class="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <div v-for="[label, amount] in summary" :key="label"><dt class="muted text-xs">{{ label }}</dt><dd class="mt-1 font-semibold">{{ money(amount) }}</dd></div>
          </dl>
        </div>
        <details v-for="receipt in detail.receipts" :key="receipt.id" class="receipt-card" :open="detail.receipts.length <= 3">
          <summary class="cursor-pointer p-4 text-sm font-semibold">
            {{ receipt.no_transaksi || `Penerimaan #${receipt.id}` }}
            <span class="muted ml-2 text-xs font-normal">{{ receipt.saved ? 'Finalisasi tersimpan' : receipt.pricing_status === 'PENDING' ? 'Menunggu finalisasi' : 'Data historis' }}</span>
          </summary>
          <div v-if="receipt.saved" class="space-y-4 border-t border-slate-200 p-4 dark:border-slate-700">
            <dl class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div v-for="[label, amount] in receiptSummary(receipt)" :key="label"><dt class="muted text-xs">{{ label }}</dt><dd class="mt-1 text-sm font-semibold">{{ money(amount) }}</dd></div>
            </dl>
            <p class="muted text-xs">{{ number(receipt.financials.total_pcs) }} PCS diterima · Jatuh tempo {{ receipt.jatuh_tempo || '—' }}<span v-if="receipt.id_jurnal"> · Referensi jurnal #{{ receipt.id_jurnal }}</span></p>
            <div class="table-shell">
              <table class="cost-table" :aria-label="`Diskon dan HPP ${receipt.no_transaksi || receipt.id}`">
                <thead><tr><th>Produk / lot</th><th>PCS</th><th>DPP awal</th><th>Diskon produk</th><th>Diskon keseluruhan (alokasi)</th><th>DPP bersih</th><th>Harga neto / PCS (estimasi HPP)</th><th>PPN / total</th></tr></thead>
                <tbody>
                  <tr v-for="line in receipt.lines" :key="line.detail_id">
                    <td><p class="font-semibold">{{ line.produk_kode }} · {{ line.produk_nama }}</p><p class="muted mt-1 text-xs">Batch {{ line.batch_number || '—' }} · Exp {{ line.tanggal_expired || '—' }}</p></td>
                    <td class="numeric">{{ number(line.pcs) }}</td><td class="numeric">{{ money(line.dpp_gross) }}</td>
                    <td class="numeric">{{ money(line.product_discount) }}<p v-if="line.discountLabel" class="muted text-xs">{{ line.discountLabel }}</p></td>
                    <td class="numeric">{{ money(line.header_discount_allocated) }}</td><td class="numeric">{{ money(line.net) }}</td>
                    <td class="numeric font-semibold">{{ money(line.unitNet, 6) }}</td>
                    <td class="numeric">{{ money(line.ppn) }} <span class="muted text-xs">({{ number(line.tax_rate) }}%)</span><p class="mt-1 font-semibold">{{ money(line.total) }}</p></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div v-else class="space-y-2 border-t border-slate-200 p-4 text-sm dark:border-slate-700">
            <p class="muted">{{ receipt.pricing_status === 'PENDING' ? 'Diskon belum final. Tidak diasumsikan nol dan tidak diterapkan ke seluruh pesanan.' : 'Snapshot diskon per produk tidak tersedia untuk penerimaan lama. HPP bersih tidak ditebak dari harga master.' }}</p>
            <p v-if="receipt.pricing_status === 'LEGACY'">Potongan tercatat {{ money(receipt.potongan) }} · Biaya lainnya {{ money(receipt.biaya_lainnya) }} · Total tercatat {{ money(receipt.total) }}</p>
          </div>
        </details>
      </template>
    </section>
  </section>
</template>

<style scoped>
.po-financial-detail {
  @apply min-w-0;
  --po-ink: #0f172a; --po-muted: #64748b; --po-border: #e2e8f0; --po-soft: #f8fafc;
  --po-warning: #92400e; --po-warning-bg: #fffbeb; --po-warning-border: #fde68a;
  color: var(--po-ink);
}
/* This app toggles data-theme; Tailwind's media-based dark variant is not
   the app theme switch. Keep these styles scoped to this component. */
:global(:root[data-theme='dark'] .po-financial-detail) {
  --po-ink: #f1f5f9; --po-muted: #94a3b8; --po-border: #334155; --po-soft: #111827;
  --po-warning: #fde68a; --po-warning-bg: #292013; --po-warning-border: #854d0e;
}
.muted { color: var(--po-muted); }
.cost-card { @apply min-w-0 rounded-2xl border p-4; border-color: var(--po-border); background: var(--po-soft); }
.receipt-card { @apply min-w-0 rounded-2xl border; border-color: var(--po-border); }
.table-shell { @apply max-w-full overflow-x-auto rounded-2xl border; border-color: var(--po-border); }
.cost-table { @apply w-full text-left text-sm; }
.cost-table th { @apply p-3 text-xs font-semibold; color: var(--po-muted); background: var(--po-soft); }
.cost-table td { @apply border-t p-3 align-top; border-color: var(--po-border); }
.cost-table th:not(:first-child) { @apply text-right; }
.cost-table td:first-child { min-width: 12rem; }
.numeric { @apply whitespace-nowrap text-right tabular-nums; }
.notice { @apply rounded-2xl border p-4 text-sm leading-6; color: var(--po-warning); background: var(--po-warning-bg); border-color: var(--po-warning-border); }
</style>
