<script setup>
import { ref, watch } from 'vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import { getWmsRackProducts, getWmsProductOptions } from '@/api/wms';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';

const props = defineProps({ rackId: { type: [Number, String], default: '' }, disabled: Boolean });
const emit = defineEmits(['change']);
const selected = ref([]), expected = ref([]), options = ref([]);
const loading = ref(false), searching = ref(false), ready = ref(false);
const error = ref('');
let version = 0, searchVersion = 0;


function option(row) {
  return { value: String(row.id_produk || row.id),
    label: `${row.kode_barang || row.kode_sku} - ${row.nama_barang || row.nama}` };
}

async function load() {
  const current = ++version;
  ++searchVersion;
  ready.value = false; loading.value = true; searching.value = false; error.value = '';
  selected.value = []; expected.value = []; options.value = [];
  if (!props.rackId) { ready.value = true; loading.value = false; return; }
  try {
    const data = unwrapResponse(await getWmsRackProducts(props.rackId));
    if (current !== version) return;
    options.value = normalizeList(data).map(option);
    expected.value = [...data.product_ids].map(Number).sort((a,b) => a-b);
    selected.value = expected.value.map(String); ready.value = true;
  } catch (err) { if (current === version) error.value = normalizeError(err); }
  finally { if (current === version) loading.value = false; }
}

async function search(keyword = '') {
  const current = ++searchVersion, rackVersion = version;
  searching.value = true;
  try {
    const rows = normalizeList(unwrapResponse(await getWmsProductOptions({ search: keyword, limit: 100 })));
    if (current !== searchVersion || rackVersion !== version) return;
    const kept = options.value.filter(row => selected.value.map(String).includes(row.value));
    options.value = [...new Map([...kept, ...rows.map(option)].map(row => [row.value,row])).values()];
  } catch (err) { if (current === searchVersion && rackVersion === version) error.value = normalizeError(err); }
  finally { if (current === searchVersion) searching.value = false; }
}

watch(() => props.rackId, load, { immediate: true });
watch([ready, selected], () => emit('change', {
  ready: ready.value,
  product_ids: selected.value.map(Number),
  expected_product_ids: [...expected.value]
}), { deep: true, immediate: true });
</script>

<template>
  <div class="min-w-0 md:col-span-2">
    <AppSearchSelect v-model="selected" label="Produk yang diperbolehkan" placeholder="Ketik kode atau nama produk"
      :options="options" :multiple="true" :disabled="!ready || disabled" :loading="loading || searching"
      :remote-search="true" :dropdown-portal="true" :clear-search-on-open="true" empty-text="Produk tidak ditemukan."
      @search="search" />
    <p class="mt-1.5 text-xs text-slate-500 dark:text-slate-400">Kosong = semua produk sesuai aturan principal dan kapasitas rak. Pilihan ini disimpan bersama rak dan tidak menambah stok.</p>
    <div v-if="error" role="alert" class="mt-2 text-sm text-rose-700 dark:text-rose-300">{{ error }} <button type="button" class="underline" :disabled="loading || disabled" @click="load">Coba lagi</button></div>
  </div>
</template>
