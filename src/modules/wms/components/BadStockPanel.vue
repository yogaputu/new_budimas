<script setup>
import { ref, watch, watchEffect } from 'vue';
import api from '@/api/axios';
import { normalizeList, normalizeError, unwrapResponse } from '@/utils/api';

const props = defineProps({ opnameId: [Number, String], branchId: [Number, String], readonly: Boolean });
const emit = defineEmits(['saved', 'state']);
const rows = ref([]), loading = ref(false), error = ref(''), feedback = ref(''), saving = ref(null);
let requestVersion = 0;
const endpoint = () => props.opnameId
  ? `/api/wms/mobile/stock-opname/${props.opnameId}/bad-stock` : '/api/wms/bad-stock';
const number = value => Number(value || 0).toLocaleString('id-ID');
async function load() {
  const version = ++requestVersion;
  loading.value = true; error.value = '';
  try {
    const response = await api.get(endpoint(), { params: props.branchId ? { id_cabang: props.branchId } : {} });
    if (version !== requestVersion) return;
    rows.value = normalizeList(unwrapResponse(response)).map(row => ({ ...row,
      input: row.counted_bad ?? '', reason: row.notes || '', checked: false }));
  } catch (err) {
    if (version === requestVersion) { error.value = normalizeError(err); rows.value = []; }
  } finally { if (version === requestVersion) loading.value = false; }
}
async function save(row) {
  error.value = ''; feedback.value = '';
  const value = String(row.input ?? '').trim(), qty = Number(value);
  if (!value || !Number.isSafeInteger(qty) || qty < 0 || !row.checked) {
    error.value = 'Isi hasil hitung Bad dalam PCS dan centang konfirmasi pemeriksaan fisik. Kosong bukan 0.';
    return;
  }
  if (qty !== Number(row.system_bad) && !row.reason.trim()) {
    error.value = 'Alasan selisih Bad wajib diisi.'; return;
  }
  saving.value = row.id_produk;
  try {
    const response = await api.post(endpoint(), { id_produk: row.id_produk, counted_bad: qty,
      confirmed: true, notes: row.reason.trim() });
    feedback.value = unwrapResponse(response)?.message || 'Hasil hitung tersimpan; saldo belum berubah.';
    await load(); emit('saved');
  } catch (err) { error.value = normalizeError(err); }
  finally { saving.value = null; }
}
watch(() => [props.opnameId, props.branchId], load, { immediate: true });
watchEffect(() => {
  const pending = rows.value.filter(row => row.counted_bad == null || row.count_stale).length;
  const reason = loading.value ? 'Memuat hasil hitung BAD terpisah…' : error.value ? 'Hasil hitung BAD terpisah belum siap.'
    : saving.value !== null ? 'Menyimpan hasil hitung BAD terpisah…'
    : pending && !props.readonly ? `Selesaikan hitung BAD terpisah untuk ${pending} produk.` : '';
  emit('state', { ready:!reason, reason, hasStock:rows.value.length>0 });
});
</script>

<template>
  <section aria-label="Stok Bad terpisah" class="bad-stock-panel space-y-4 rounded-2xl border border-rose-200 bg-slate-50 p-4 text-slate-800">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-lg font-bold text-slate-900">Stok Bad / Karantina Bad</h3>
        <p class="text-sm text-slate-600 dark:text-slate-300">Tidak termasuk stok efektif. Tidak tampil pada rak Good bukan berarti tidak ada.</p>
      </div>
      <button type="button" class="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-600" :disabled="loading || saving !== null" @click="load">Muat ulang Bad</button>
    </div>
    <p v-if="opnameId" class="text-sm">Hitung terpisah dari barang rusak yang baru ditemukan di rak Good. Belum dihitung berbeda dari hasil hitung 0 PCS. Menyimpan konfirmasi tidak mengubah stok/FIFO.</p>
    <p v-if="error" role="alert" class="rounded-xl bg-rose-100 p-3 text-sm text-rose-900 dark:bg-rose-950 dark:text-rose-200">{{ error }}</p>
    <p v-if="feedback" role="status" class="bad-confirmed text-sm text-emerald-700">{{ feedback }}</p>
    <p v-if="loading" class="text-sm">Memuat stok Bad…</p>
    <p v-else-if="!rows.length && !error" class="text-sm">Tidak ada saldo Bad pada cakupan ini.</p>
    <article v-for="row in rows" :key="row.id_produk" class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <h4 class="font-bold">{{ row.kode_barang }} · {{ row.nama_barang }}</h4>
      <p class="text-sm">Saldo Bad: {{ number(row.system_bad) }} PCS · {{ row.location }}</p>
      <p v-if="opnameId" class="text-sm font-semibold" :class="row.counted_bad === null || row.count_stale ? 'bad-warning text-amber-700' : 'bad-confirmed text-emerald-700'">
        {{ row.counted_bad === null ? 'Belum dihitung' : row.count_stale && !readonly ? 'Saldo berubah — hitung ulang' : `Hasil hitung terkonfirmasi: ${number(row.counted_bad)} PCS` }}
      </p>
      <p v-if="opnameId && !readonly && row.counted_bad !== null && Number(row.counted_bad) !== Number(row.system_bad)" class="bad-warning text-sm text-amber-700">Selisih hitung Bad: {{ number(Number(row.counted_bad) - Number(row.system_bad)) }} PCS — menunggu peninjauan/approval, saldo belum dikoreksi.</p>
      <details class="text-sm">
        <summary class="cursor-pointer font-semibold">Riwayat sumber QC</summary>
        <p class="mt-2 text-xs text-slate-500 dark:text-slate-400">{{ row.source_note }}</p>
        <p v-for="source in row.sources || []" :key="source.quarantine_id" class="mt-2">
          {{ source.retur_no || source.reference_no || 'Retur' }} · QC #{{ source.quarantine_id }} · Bad saat QC {{ number(source.qty_bad) }} PCS · Batch {{ source.batch_number || '-' }} · Expired {{ source.expired_date || '-' }}
        </p>
        <p v-if="!row.sources?.length" class="mt-2">Riwayat QC belum tersedia; lokasi/sumber perlu diperiksa.</p>
      </details>
      <div v-if="opnameId && !readonly" class="grid gap-3 md:grid-cols-2">
        <label class="block text-sm">Hasil hitung Bad (PCS)
          <input v-model="row.input" type="number" min="0" step="1" placeholder="Belum dihitung" :aria-label="`Hasil hitung Bad ${row.kode_barang}`" class="mt-1 w-full rounded-xl border border-slate-300 bg-transparent p-3 dark:border-slate-600" />
        </label>
        <label class="block text-sm">Alasan / lokasi fisik (wajib jika selisih)
          <input v-model="row.reason" type="text" :aria-label="`Alasan Bad ${row.kode_barang}`" class="mt-1 w-full rounded-xl border border-slate-300 bg-transparent p-3 dark:border-slate-600" />
        </label>
        <label class="flex items-start gap-2 text-sm"><input v-model="row.checked" type="checkbox" class="mt-1" :aria-label="`Konfirmasi fisik Bad ${row.kode_barang}`" />Saya sudah memeriksa dan menghitung fisik Bad di lokasi karantina/penyimpanannya.</label>
        <button type="button" class="rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" :disabled="saving !== null || !row.checked || String(row.input).trim() === ''" @click="save(row)">Simpan hitung Bad</button>
      </div>
    </article>
  </section>
</template>

<style scoped>
:global(:root[data-theme='dark']) .bad-stock-panel { background-color: #0b1221 !important; border-color: #713448 !important; }
:global(:root[data-theme='dark']) .bad-confirmed { color: #6ee7b7 !important; }
:global(:root[data-theme='dark']) .bad-warning { color: #fcd34d !important; }
</style>
