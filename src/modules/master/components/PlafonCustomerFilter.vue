<script setup>
import { computed, onUnmounted, ref, watch } from 'vue';
import { getPlafonCustomerOptions } from '@/api/master';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';

const model = defineModel({ type: String, default: '' });
const props = defineProps({ company: String, branch: String, principal: String, workspace: String });
const options = ref([]);
const selected = ref(null);
const error = ref('');
const loading = ref(false);
let request;

async function searchCustomers(term) {
  request?.abort();
  const current = new AbortController();
  request = current;
  loading.value = true;
  error.value = '';
  try {
    const response = await getPlafonCustomerOptions({
      usage: 'filter', workspace: props.workspace, search: term,
      id_perusahaan: props.company, id_cabang: props.branch, id_principal: props.principal
    }, current.signal);
    if (request !== current) return;
    options.value = normalizeList(unwrapResponse(response)).map(row => ({
      value: String(row.id), label: [row.kode, row.nama].filter(Boolean).join(' · ')
    }));
  } catch (err) {
    if (request === current) error.value = normalizeError(err, 'Pencarian customer belum dapat dimuat.');
  } finally {
    if (request === current) loading.value = false;
  }
}

function select(value) {
  selected.value = options.value.find(option => option.value === value) || null;
  model.value = value;
}

watch(() => [props.company, props.branch, props.principal], () => {
  request?.abort();
  request = null;
  options.value = [];
  selected.value = null;
  model.value = '';
  loading.value = false;
});
onUnmounted(() => request?.abort());
const display = computed(() => model.value === selected.value?.value ? selected.value.label : '');
</script>

<template>
  <AppSearchSelect :model-value="model" label="Customer" placeholder="Semua customer"
    :options="options" :loading="loading" :display-value="display"
    :empty-text="error || 'Customer tidak ditemukan. Cari nama atau kode lain.'"
    remote-search clear-search-on-open @search="searchCustomers" @update:model-value="select" />
</template>
