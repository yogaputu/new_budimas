<script setup>
import { computed, ref, watch } from 'vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppTable from '@/shared/components/AppTable.vue';
import { reportDate } from '@/utils/financialReportPrint';
import { stockNumber, stockMoney, stockUnit, batchMovements, stockMovementLabel } from '../stockCardView';
const props = defineProps({ open: Boolean, product: Object, rows: { type: Array, default: () => [] }, loading: Boolean, error: String, warnings: { type: Array, default: () => [] }, period: Object, canExport: Boolean });
const emit = defineEmits(['close','export']);
const selected = ref(null), movements = ref(false);
watch(() => props.open, value => { if (value) { selected.value = null; movements.value = false; } });
const numeric = (key,label,money=false) => ({ key,label,render:row=>({text:row.boundary&&['stok_masuk','nilai_masuk','stok_keluar','nilai_hpp_keluar'].includes(key)?'—':money?stockMoney(row[key]):stockNumber(row[key]),className:'block text-right whitespace-nowrap'}) });
const batchColumns = [
  {key:'purchase_date',label:'Tanggal Beli',render:r=>reportDate(r.purchase_date)},
  {key:'batch_number',label:'Batch',render:r=>r.boundary?(r.batch_number||'—'):(r.batch_number||'Belum terpetakan')},
  {key:'expired_date',label:'Kedaluwarsa',render:r=>reportDate(r.expired_date)},
  numeric('opening_qty','Saldo Awal'),numeric('opening_value','Nilai Saldo Awal',true),
  numeric('qty_in','Kuantitas Masuk'),numeric('qty_out','Kuantitas Keluar'),
  numeric('closing_qty','Saldo Akhir'),numeric('closing_value','Nilai Saldo Akhir',true),{key:'actions',label:'Tindakan'}
];
const movementColumns = [
  {key:'tanggal',label:'Tanggal',render:r=>reportDate(r.tanggal)}, {key:'dokumen_sumber',label:'Dokumen Sumber'},
  {key:'source_type',label:'Jenis Mutasi',render:stockMovementLabel},{key:'batch_number',label:'Batch',render:r=>r.boundary?(r.batch_number||'—'):(r.batch_number||'Belum terpetakan')},
  numeric('stok_masuk','Masuk'),numeric('nilai_masuk','Nilai Masuk',true),numeric('stok_keluar','Keluar'),numeric('nilai_hpp_keluar','HPP Keluar',true),
  numeric('saldo_qty','Saldo'),numeric('saldo_nilai','Nilai Saldo',true), {key:'notes',label:'Keterangan'}
];
const visibleRows = computed(() => selected.value ? batchMovements(props.rows,selected.value) : props.rows);
const movementRows = computed(() => movements.value && !props.loading ? [
  {id:'opening',boundary:true,batch_number:selected.value?.batch_number,dokumen_sumber:'Saldo Awal',saldo_qty:position.value.opening_qty,saldo_nilai:position.value.opening_value},
  ...visibleRows.value,
  {id:'closing',boundary:true,batch_number:selected.value?.batch_number,dokumen_sumber:'Saldo Akhir',saldo_qty:position.value.closing_qty,saldo_nilai:position.value.closing_value}
] : []);
const heading = computed(() => !movements.value ? 'Batch & Kedaluwarsa' : selected.value ? `Histori Batch ${selected.value.batch_number||'Belum terpetakan'}` : 'Seluruh Histori Mutasi Produk');
function detail(batch) { selected.value=batch; movements.value=true; }
function back() { movements.value=false; selected.value=null; }
const position = computed(() => selected.value || props.product || {});
function exportDetail() {
  const columns = movements.value ? movementColumns.filter(c=>c.key!=='actions') : batchColumns.filter(c=>c.key!=='actions');
  const source = movements.value ? movementRows.value : props.product?.batches||[];
  emit('export',{title:heading.value+' · '+props.product.kode_sku+' · '+props.product.produk,columns:columns.map(c=>c.label),values:source.map(row=>columns.map(c=>c.key==='source_type'?stockMovementLabel(row):row[c.key]??null))});
}
</script>
<template>
  <AppModal :open="open" :title="`Kartu Stok · ${product?.kode_sku||''}`" :description="`${product?.produk||''} · ${product?.principal||''} · ${product?.cabang||''}`" size="6xl" @close="emit('close')">
    <div class="space-y-5 min-w-0">
      <p v-if="error" role="alert" class="stock-card-error">{{error}}</p>
      <p v-for="warning in warnings" :key="warning" role="status" class="stock-card-warning">{{warning}}</p>
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <div class="panel p-4"><p class="field-label">Periode</p><p class="text-sm">{{ reportDate(period?.from) }} – {{ reportDate(period?.to) }}</p></div>
        <div class="panel p-4"><p class="field-label">Satuan Produk</p><p class="text-sm">{{ (product?.uoms||[]).map(u=>`${u.nama} = ${stockNumber(u.faktor_konversi)} ${stockUnit(product)}`).join(' · ')||stockUnit(product) }}</p></div>
        <div class="panel p-4"><p class="field-label">Dasar Nilai</p><p>{{period?.hppMethod==='moving_average'?'Moving Average':'FIFO'}}</p></div>
        <div class="panel p-4"><p class="field-label">Saldo Awal</p><p>{{stockNumber(position.opening_qty)}} {{stockUnit(product)}}</p><p class="mt-1 text-sm text-slate-500 dark:text-slate-400">{{stockMoney(position.opening_value)}}</p></div>
        <div class="panel p-4"><p class="field-label">Saldo Akhir</p><p>{{stockNumber(position.closing_qty)}} {{stockUnit(product)}}</p><p class="mt-1 text-sm text-slate-500 dark:text-slate-400">{{stockMoney(position.closing_value)}}</p></div>
        <div class="panel p-4"><p class="field-label">Perusahaan</p><p class="text-sm">{{product?.perusahaan}}</p></div>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-3"><button v-if="movements" class="btn-secondary" @click="back">Kembali ke Batch</button><h4 class="font-semibold">{{heading}}</h4></div>
        <div class="flex flex-wrap gap-2"><button v-if="!movements" class="btn-secondary" :disabled="loading||!!error" @click="selected=null;movements=true">Lihat Semua Mutasi</button><button class="btn-primary" :disabled="!canExport||loading||!!error" @click="exportDetail">Ekspor &amp; Cetak Detail</button></div>
      </div>
      <p v-if="!loading&&!product?.batch_complete" class="stock-card-warning">Sebagian transaksi belum memiliki jejak batch yang lengkap. Saldo per batch belum dapat dipastikan; saldo produk di atas tetap mengikuti pembukuan. Buka “Lihat Semua Mutasi” untuk menelusuri dokumen sumber.</p>
      <AppTable v-if="!movements" :rows="product?.batches||[]" :columns="batchColumns" row-key="batch_key" :loading="loading" empty-message="Belum ada rincian batch pada periode ini.">
        <template #cell-actions="{row}"><button class="btn-secondary" :aria-label="`Histori batch ${row.batch_number||'belum terpetakan'} ${row.expired_date||''}`" @click="detail(row)">Detail</button></template>
      </AppTable>
      <AppTable v-else :rows="movementRows" :columns="movementColumns" :loading="loading" empty-message="Tidak ada mutasi pada periode ini. Saldo berasal dari periode sebelumnya." />
    </div>
    <template #footer><button class="btn-secondary" @click="emit('close')">Tutup</button></template>
  </AppModal>
</template>
