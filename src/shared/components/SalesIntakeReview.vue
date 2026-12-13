<script setup>
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';
import api from '@/api/axios';

const props = defineProps({ kind: { type: String, required: true } });
const emit = defineEmits(['reviewed']);
const outlet = computed(() => props.kind === 'outlet');
const base = computed(() => `/api/extra/sales-intake/${props.kind}`);
const rows = ref([]);
const selected = ref(null);
const options = ref(null);
const photo = ref('');
const loading = ref(false);
const busy = ref(false);
const error = ref('');
const feedback = ref('');
const form = reactive({ id_principal: '', id_tipe_harga: '', limit_bon: '', tempo: 0, payment_method: 'cash', note: '' });
let selectionRevision = 0;

function clearPhoto() {
  if (photo.value) URL.revokeObjectURL(photo.value);
  photo.value = '';
}

function closeSelection() {
  selectionRevision += 1;
  clearPhoto();
  selected.value = null;
  options.value = null;
}

async function load() {
  loading.value = true;
  try {
    rows.value = (await api.get(`${base.value}/queue`)).data;
  } catch (err) {
    error.value = err.response?.data?.message || 'Antrean review belum dapat dimuat.';
  } finally {
    loading.value = false;
  }
}

async function select(row) {
  closeSelection();
  const revision = selectionRevision;
  selected.value = row;
  error.value = '';
  feedback.value = '';
  Object.assign(form, { id_principal: '', id_tipe_harga: '', limit_bon: '', tempo: 0, payment_method: 'cash', note: '' });
  if (!outlet.value) return;
  try {
    const result = await api.get(`${base.value}/${row.id}/options`);
    if (revision === selectionRevision) options.value = result.data;
  } catch (err) {
    if (revision === selectionRevision) error.value = err.response?.data?.message || 'Pilihan approval gagal dimuat.';
  }
}

async function showPhoto() {
  const revision = selectionRevision;
  try {
    const response = await api.get(`${base.value}/${selected.value.id}/photo`, { responseType: 'blob' });
    if (revision === selectionRevision) {
      clearPhoto();
      photo.value = URL.createObjectURL(response.data);
    }
  } catch {
    if (revision === selectionRevision) error.value = 'Foto KTP tidak dapat dimuat.';
  }
}

async function review(decision) {
  if (!selected.value || busy.value || (!outlet.value && selected.value.status !== 'PENDING')) return;
  error.value = '';
  if (decision === 'reject' && !form.note.trim()) {
    error.value = 'Isi alasan penolakan terlebih dahulu.';
    return;
  }
  busy.value = true;
  try {
    await api.post(`${base.value}/${selected.value.id}/review`, { ...form, decision });
    closeSelection();
    feedback.value = decision === 'reject' ? 'Pengajuan ditolak.'
      : outlet.value ? 'Customer dan plafon aktif sudah dibuat.' : 'Retur mandiri disetujui.';
    await load();
    emit('reviewed');
  } catch (err) {
    error.value = err.response?.data?.message || err.response?.data?.error || 'Review belum berhasil disimpan.';
  } finally {
    busy.value = false;
  }
}

function qtyLabel(list) {
  return list?.filter(unit => Number(unit.quantity) > 0)
    .map(unit => `${unit.quantity} ${unit.nama || `UOM ${unit.level}`}`).join(' + ') || '0';
}

onMounted(load);
onUnmounted(closeSelection);
</script>

<template>
  <section class="space-y-3 rounded-2xl border border-slate-300 p-4 dark:border-slate-700">
    <div class="flex items-center justify-between gap-2">
      <h2 class="font-bold">{{ outlet ? 'Persetujuan Pendaftaran Toko' : 'Persetujuan Retur Mandiri' }}</h2>
      <button class="btn-secondary" :disabled="loading || busy" @click="load">Muat ulang</button>
    </div>
    <p v-if="loading">Memuat antrean…</p>
    <p v-else-if="!rows.length">Tidak ada pengajuan.</p>
    <ul v-else class="max-h-60 space-y-1 overflow-auto">
      <li v-for="row in rows" :key="row.id">
        <button type="button" class="btn-secondary w-full text-left" :disabled="busy" @click="select(row)">
          #{{ row.id }} · {{ outlet ? row.outlet.nama : row.customer }} · {{ outlet ? row.nama_sales : row.principal }}
          <span v-if="!outlet"> · {{ { PENDING: 'Menunggu persetujuan', APPROVED: 'Disetujui', REJECTED: 'Ditolak' }[row.status] }}</span>
        </button>
      </li>
    </ul>

    <form v-if="selected" class="space-y-3 border-t border-slate-300 pt-3 dark:border-slate-700" @submit.prevent="review('approve')">
      <h3 class="font-semibold">Pengajuan #{{ selected.id }}</h3>
      <fieldset class="space-y-3" :disabled="busy">
        <template v-if="outlet">
          <p>{{ selected.outlet.nama }} · {{ selected.outlet.telepon }}</p>
          <p>{{ selected.outlet.alamat }} · {{ selected.outlet.latitude }}, {{ selected.outlet.longitude }}</p>
          <p v-if="selected.outlet.kelurahan || selected.outlet.kecamatan || selected.outlet.kota">
            {{ [selected.outlet.kelurahan, selected.outlet.kecamatan, selected.outlet.kota].filter(Boolean).join(' · ') }}
          </p>
          <p>Pemilik {{ selected.outlet.pic || '—' }}</p>
          <p v-if="selected.outlet.ref_lama">Referensi kode lama {{ selected.outlet.ref_lama }}</p>
          <button type="button" class="btn-secondary" @click="showPhoto">Lihat foto KTP</button>
          <img v-if="photo" :src="photo" alt="Foto KTP pemilik outlet" class="max-h-72 rounded-lg" />
          <div class="grid gap-3 sm:grid-cols-2">
            <label>Principal<select v-model="form.id_principal" class="field-control" required @change="form.id_tipe_harga = ''">
              <option value="">Pilih principal Sales</option>
              <option v-for="row in options?.principals || []" :key="row.id" :value="row.id">{{ row.kode }} · {{ row.nama }}</option>
            </select></label>
            <label>Tipe harga<select v-model="form.id_tipe_harga" class="field-control" required>
              <option value="">Pilih tipe harga</option>
              <option v-for="row in (options?.price_types || []).filter(tier => tier.id_principal === form.id_principal)" :key="row.id" :value="row.id">{{ row.nama }}</option>
            </select></label>
            <label>Pembayaran<select v-model="form.payment_method" class="field-control">
              <option value="cash">Tunai</option><option value="kredit">Kredit</option>
            </select></label>
            <label v-if="form.payment_method === 'kredit'">Limit (Rp)<input v-model.number="form.limit_bon" type="number" min="0.01" step="0.01" class="field-control" required /></label>
            <label v-if="form.payment_method === 'kredit'">Tempo (hari)<input v-model.number="form.tempo" type="number" min="0" max="365" step="1" class="field-control" required /></label>
          </div>
        </template>
        <template v-else>
          <ul class="space-y-1">
            <li v-for="item in selected.products" :key="item.sku">
              {{ item.sku }} · {{ item.nama }} — Good {{ qtyLabel(item.good) }} · Bad {{ qtyLabel(item.bad) }}
            </li>
          </ul>
          <p v-if="selected.kode_kpr">Kode penerimaan gudang <strong>{{ selected.kode_kpr }}</strong></p>
          <p v-if="selected.note">{{ selected.note }}</p>
          <p v-if="selected.review_note">{{ selected.review_note }}</p>
        </template>
        <label v-if="outlet || selected.status === 'PENDING'">Alasan penolakan<input v-model="form.note" maxlength="500" class="field-control" /></label>
        <div class="flex flex-wrap gap-2">
          <button v-if="outlet || selected.status === 'PENDING'" type="submit" class="btn-primary" :disabled="outlet && !photo">{{ outlet ? 'Setujui dan aktifkan' : 'Setujui retur' }}</button>
          <button v-if="outlet || selected.status === 'PENDING'" type="button" class="btn-secondary" @click="review('reject')">Tolak</button>
          <button type="button" class="btn-secondary" @click="closeSelection">Tutup</button>
        </div>
      </fieldset>
    </form>
    <p v-if="error" role="alert" class="text-red-600">{{ error }}</p>
    <p v-if="feedback" role="status">{{ feedback }}</p>
  </section>
</template>
