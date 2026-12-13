<script setup>
import { computed, ref } from 'vue';
import { confirmWmsTransfer, getWmsAdjustmentLots, moveWmsGoodToBad } from '@/api/wms';
import { useAuthStore } from '@/stores/auth';
import { getLoginBranchId } from '@/utils/accessScope';
import { hasMenuAction } from '@/utils/permissionAccess';
import { normalizeError } from '@/utils/api';
import AppModal from '@/shared/components/AppModal.vue';

const auth = useAuthStore();
const branch = computed(() => getLoginBranchId(auth.user));
const canUpdate = computed(() => hasMenuAction(auth, 'm.operasional.pn', 'update', 'wms.stock', 'adjust'));
const mode = defineModel({ type: String, default: 'bad' });
const targetRack = ref('');
const search = ref('');
const lots = ref([]);
const selected = ref(null);
const qty = ref('');
const note = ref('');
const error = ref('');
const feedback = ref('');
const busy = ref(false);
const confirm = ref(false);
let retry = null;

async function load() {
  if (!branch.value || !search.value.trim() || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const response = await getWmsAdjustmentLots({ id_cabang: branch.value, search: search.value.trim() });
    lots.value = response.data.data;
    selected.value = null;
  } catch (err) {
    error.value = normalizeError(err, 'Lot asal belum dapat dimuat.');
  } finally {
    busy.value = false;
  }
}

const valid = computed(() => canUpdate.value && selected.value && (mode.value === 'transfer'
  ? targetRack.value.trim() && targetRack.value.trim().toUpperCase() !== selected.value.kode_rak.toUpperCase()
  : Number.isInteger(Number(qty.value)) && Number(qty.value) > 0
    && Number(qty.value) <= selected.value.qty_pcs && note.value.trim()));

function chooseLot(lot) {
  selected.value = lot;
  qty.value = mode.value === 'transfer' ? lot.qty_pcs : '';
  feedback.value = '';
}

function changeMode(next) {
  if (mode.value === next) return;
  mode.value = next;
  selected.value = null;
  targetRack.value = '';
  qty.value = '';
  note.value = '';
  feedback.value = '';
  error.value = '';
}

async function save() {
  if (!valid.value || busy.value) return;
  busy.value = true;
  error.value = '';
  feedback.value = '';
  const payload = {
    id_cabang: branch.value, stock_id: selected.value.stock_id, kode_pallet: selected.value.kode_pallet,
    qty_pcs: Number(qty.value), note: note.value.trim()
  };
  try {
    if (mode.value === 'transfer') {
      const target = targetRack.value.trim().toUpperCase();
      await confirmWmsTransfer({
        adjustment: true, id_cabang: branch.value, target_rak: target,
        items: [{
          wms_stock_rak_id: selected.value.stock_id, kode_barang: selected.value.kode_barang,
          kode_rak_asal: selected.value.kode_rak, pallet_code: selected.value.kode_pallet,
          qty: selected.value.qty_pcs
        }]
      });
      feedback.value = `${selected.value.qty_pcs} PCS dipindahkan ke ${target}.`;
    } else {
      const signature = JSON.stringify(payload);
      if (retry?.signature !== signature) retry = { signature, key: crypto.randomUUID() };
      const { data } = await moveWmsGoodToBad({ ...payload, client_key: retry.key });
      feedback.value = `${data.qty_pcs} PCS dipindahkan ke KARANTINA-BAD · #${data.quarantine_id}.`;
    }
    retry = null;
    confirm.value = false;
    selected.value = null;
    qty.value = '';
    note.value = '';
  } catch (err) {
    error.value = normalizeError(err, 'Penyesuaian belum dapat dikonfirmasi.');
  } finally {
    busy.value = false;
  }
  if (feedback.value) await load();
}
</script>

<template>
  <section class="panel space-y-5 p-4 sm:p-6">
    <header>
      <h2 class="text-lg font-bold">Pindahkan Stok</h2>
      <div class="my-3 inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-950" aria-label="Jenis penyesuaian">
        <button type="button" class="workflow-btn" :class="{ 'workflow-btn-primary': mode === 'bad' }" :aria-pressed="mode === 'bad'" :disabled="busy"
          @click="changeMode('bad')">GOOD ke BAD</button>
        <button type="button" class="workflow-btn" :class="{ 'workflow-btn-primary': mode === 'transfer' }" :aria-pressed="mode === 'transfer'" :disabled="busy"
          @click="changeMode('transfer')">Antar rak</button>
      </div>
      <p class="text-sm text-slate-500">{{ mode === 'bad' ? 'Pilih pallet dan jumlah barang yang masuk karantina BAD.' : 'Pilih pallet untuk dipindahkan utuh ke rak tujuan.' }}</p>
    </header>
    <form class="flex flex-wrap gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700" @submit.prevent="load">
      <input v-model="search" aria-label="Cari lot GOOD" placeholder="Kode pallet, rak, atau SKU" class="workflow-input min-w-56 flex-1">
      <button type="submit" class="workflow-btn" :disabled="busy || !branch || !search.trim()">Cari Lot</button>
    </form>
    <p v-if="error && !confirm" role="alert" class="text-sm text-rose-600">{{ error }}</p>
    <p v-if="feedback" role="status" class="text-sm text-emerald-700 dark:text-emerald-400">{{ feedback }}</p>
    <div v-if="lots.length" class="max-h-72 divide-y divide-slate-200 overflow-auto rounded-xl border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
      <button v-for="lot in lots" :key="`${lot.stock_id}:${lot.kode_pallet}`" type="button"
        :aria-pressed="selected === lot" :disabled="busy || !canUpdate"
        class="flex w-full justify-between gap-4 p-3 text-left text-sm aria-pressed:bg-blue-500/10"
        @click="chooseLot(lot)">
        <span><strong>{{ lot.kode_barang }} · {{ lot.nama_barang }}</strong><br>{{ lot.kode_rak }} · {{ lot.kode_pallet }} · Batch {{ lot.batch_number || '—' }} · Exp {{ lot.expired_date || '—' }}</span>
        <span class="shrink-0 font-semibold">{{ lot.qty_pcs }} PCS</span>
      </button>
    </div>
    <div v-if="selected" class="grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700 sm:grid-cols-[8rem_1fr_auto] sm:items-end">
      <label v-if="mode === 'transfer'" class="workflow-label sm:col-span-2">Kode rak tujuan<input v-model="targetRack" class="workflow-input"></label>
      <label v-else class="workflow-label">Jumlah PCS<input v-model="qty" type="number" min="1" :max="selected.qty_pcs" class="workflow-input"></label>
      <label v-if="mode === 'bad'" class="workflow-label">Alasan<input v-model="note" maxlength="500" class="workflow-input"></label>
      <button type="button" class="workflow-btn workflow-btn-primary" :disabled="!valid || busy" @click="error = ''; confirm = true">Tinjau Pemindahan</button>
    </div>
    <AppModal :open="confirm" :title="mode === 'bad' ? 'Konfirmasi GOOD ke BAD' : 'Konfirmasi Transfer Rak'" @close="!busy && (confirm = false)">
      <p>{{ qty }} PCS {{ selected?.nama_barang }} dari pallet {{ selected?.kode_pallet }} dipindahkan ke {{ mode === 'bad' ? 'KARANTINA-BAD' : targetRack.trim().toUpperCase() }}.</p>
      <p v-if="error" role="alert" class="mt-3 text-sm text-rose-600">{{ error }}</p>
      <template #footer><button class="workflow-btn workflow-btn-primary" :disabled="!valid || busy" @click="save">{{ busy ? 'Memproses…' : 'Konfirmasi' }}</button></template>
    </AppModal>
  </section>
</template>
