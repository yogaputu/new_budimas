<script setup>
import { computed, ref, watch } from 'vue';
import { getCanvasHandover, confirmCanvasHandover } from '@/api/salesCanvas';
import { normalizeError, unwrapResponse } from '@/utils/api';
const props = defineProps({ requestId: { type: [Number, String], required: true } });
const emit = defineEmits(['completed']);
const data = ref(null); const checked = ref([]); const note = ref(''); const busy = ref(false); const error = ref('');
const ready = computed(() => data.value?.can_handover && checked.value.length === data.value.details.length && !busy.value);
async function load() {
  const id = props.requestId;
  data.value = null; checked.value = []; error.value = ''; busy.value = true;
  try {
    const result = unwrapResponse(await getCanvasHandover(id));
    if (String(id) === String(props.requestId)) {
      data.value = result?.data || result;
      if (data.value?.state==='HANDED_OVER') checked.value=data.value.details.map(d=>d.id);
    }
  } catch (e) { if (String(id) === String(props.requestId)) error.value = normalizeError(e, 'Gagal memuat serah terima.'); }
  finally { if (String(id) === String(props.requestId)) busy.value = false; }
}
async function confirm() {
  if (!ready.value) return;
  busy.value = true; error.value = '';
  try {
    await confirmCanvasHandover(props.requestId, { checked_detail_ids: checked.value, note: note.value });
    await load(); emit('completed');
  } catch (e) { error.value = normalizeError(e, 'Serah terima gagal; stok tidak diubah.'); }
  finally { busy.value = false; }
}
watch(() => props.requestId, load, { immediate: true });
</script>
<template>
  <section class="mt-4 rounded-2xl border border-cyan-500/40 p-4" aria-label="Serah terima Canvas">
    <h3 class="font-bold">Serah Terima Barang Canvas</h3>
    <p class="mt-1 text-sm">Picking → GIT → diterima sales. Hanya sales penerima yang dapat mengonfirmasi; barang belum dapat dijual sebelum serah terima.</p>
    <p v-if="error" role="alert" class="mt-2 text-rose-500">{{ error }}</p>
    <p v-if="busy" class="mt-2 text-sm">Memproses...</p>
    <template v-if="data">
      <p class="mt-2 font-semibold">{{ data.state === 'HANDED_OVER' ? 'Sudah diterima sales' : data.state === 'PICKED' ? 'Selesai picking — menunggu sales' : 'Menunggu picking' }}</p>
      <label v-for="line in data.details" :key="line.id" class="mt-3 flex items-center gap-3">
        <input v-model="checked" type="checkbox" :value="line.id" :disabled="!data.can_handover || busy" />
        <span>{{ line.kode_sku }} · {{ line.nama }} — {{ line.qty_request }} PCS</span>
      </label>
      <template v-if="data.can_handover">
        <textarea v-model="note" class="field mt-3" maxlength="1000" placeholder="Catatan penerimaan (opsional)" :disabled="busy" />
        <button class="btn-primary mt-3" :disabled="!ready" @click="confirm">Konfirmasi Barang Diterima</button>
      </template>
      <p v-if="data.handover_journal_id" class="mt-2 text-sm">Jurnal serah terima #{{ data.handover_journal_id }}</p>
    </template>
  </section>
</template>
