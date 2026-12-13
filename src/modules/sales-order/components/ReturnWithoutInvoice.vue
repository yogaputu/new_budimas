<script setup>
import { computed, ref, watch } from 'vue';
import api from '@/api/axios';

const props = defineProps({ plafon: { type: [String, Number], default: '' }, invoiceFilter: { type: [String, Number], default: '' } });
const base = '/api/extra/sales-intake/return';
const customerSearch = ref('');
const customers = ref([]);
const chosen = ref(null);
const search = ref('');
const catalogPage = ref(1);
const activeSearch = ref('');
const catalog = ref([]);
const items = ref([]);
const pending = ref(false);
const loading = ref(false);
const error = ref('');
const feedback = ref('');
let lastSubmission = null;
const scope = computed(() => props.plafon || chosen.value?.id);
let catalogRequest = 0;
let customerRequest = 0;
const message = (err, fallback) => err.response?.data?.message || fallback;

async function findCustomers() {
  const version = ++customerRequest;
  error.value = '';
  if (customerSearch.value.trim().length < 2) {
    customers.value = [];
    error.value = 'Masukkan minimal dua karakter nama atau kode customer.';
    return;
  }
  try {
    const result = await api.get(`${base}/customers`, { params: { search: customerSearch.value } });
    if (version === customerRequest) customers.value = result.data;
  } catch (err) {
    if (version === customerRequest) error.value = message(err, 'Customer gagal dimuat.');
  }
}

async function findProducts(page = 1) {
  if (!scope.value) return;
  if (page === 1) activeSearch.value = search.value;
  const version = ++catalogRequest;
  loading.value = true;
  error.value = '';
  try {
    const result = await api.get(`${base}/${scope.value}/catalog`, { params: { search: activeSearch.value, page, invoice_filter: props.invoiceFilter || undefined } });
    if (version === catalogRequest) {
      catalog.value = result.data;
      catalogPage.value = page;
    }
  } catch (err) {
    if (version === catalogRequest) error.value = message(err, 'Produk gagal dimuat.');
  } finally {
    if (version === catalogRequest) loading.value = false;
  }
}

watch(scope, () => {
  items.value = [];
  catalog.value = [];
  lastSubmission = null;
  search.value = '';
  feedback.value = '';
  findProducts();
}, { immediate: true });

watch(() => props.invoiceFilter, () => findProducts());

function add(row) {
  if (!items.value.some(item => item.id === row.id)) {
    items.value.push({ ...row, units: row.uoms.map(unit => ({ ...unit, good: '', bad: '' })) });
  }
}

async function submit() {
  if (pending.value || !scope.value) return;
  error.value = '';
  feedback.value = '';
  if (items.value.some(item => item.units.every(unit => !Number(unit.good) && !Number(unit.bad)))) {
    error.value = 'Isi qty Good atau Bad untuk setiap produk.';
    return;
  }
  pending.value = true;
  try {
    const payload = {
      id_plafon: scope.value,
      items: items.value.map(item => ({
        id_produk: item.id,
        uom_quantities_good: item.units.filter(unit => Number(unit.good) > 0)
          .map(unit => ({ uom_id: unit.id, level: unit.level, quantity: Number(unit.good) })),
        uom_quantities_bad: item.units.filter(unit => Number(unit.bad) > 0)
          .map(unit => ({ uom_id: unit.id, level: unit.level, quantity: Number(unit.bad) }))
      }))
    };
    const signature = JSON.stringify(payload);
    if (lastSubmission?.signature !== signature) lastSubmission = { signature, key: crypto.randomUUID() };
    const result = await api.post(`${base}/submit`, { ...payload, client_key: lastSubmission.key });
    feedback.value = `Pengajuan #${result.data.id} menunggu persetujuan.`;
    items.value = [];
    lastSubmission = null;
  } catch (err) {
    error.value = message(err, 'Pengajuan retur belum berhasil dikirim.');
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <section class="return-intake">
    <h3>Barang Retur</h3>
    <template v-if="!plafon">
      <form class="return-search" @submit.prevent="findCustomers">
        <label>Customer <input v-model="customerSearch" type="search" placeholder="Nama atau kode"></label>
        <button type="submit">Cari</button>
      </form>
      <div v-if="customers.length" class="return-results">
        <button v-for="customer in customers" :key="customer.id" type="button" :disabled="pending"
          :aria-pressed="customer.id === chosen?.id" @click="chosen = customer">
          {{ customer.kode }} · {{ customer.nama }} · {{ customer.principal }} · {{ customer.sales }}
        </button>
      </div>
    </template>
    <template v-if="scope">
      <form class="return-search" @submit.prevent="findProducts()">
        <label>Cari barang <input v-model="search" type="search" placeholder="Nama atau SKU"></label>
        <button type="submit" :disabled="loading">Cari</button>
      </form>
      <div class="return-results" aria-label="Daftar produk">
        <button v-for="row in catalog" :key="row.id" type="button"
          :disabled="pending || items.some(item => item.id === row.id)" @click="add(row)">
          {{ row.kode_sku }} · {{ row.nama }} <span aria-hidden="true">＋</span>
        </button>
        <p v-if="!loading && !catalog.length">Produk tidak ditemukan.</p>
      </div>
      <nav v-if="catalogPage > 1 || catalog.length === 50" aria-label="Halaman daftar produk" class="return-search">
        <button type="button" :disabled="loading || catalogPage === 1" @click="findProducts(catalogPage - 1)">Sebelumnya</button>
        <span>{{ catalogPage }}</span>
        <button type="button" :disabled="loading || catalog.length < 50" @click="findProducts(catalogPage + 1)">Berikutnya</button>
      </nav>
      <form v-if="items.length" @submit.prevent="submit">
        <fieldset :disabled="pending">
          <article v-for="item in items" :key="item.id" class="return-item">
            <header><strong>{{ item.kode_sku }} · {{ item.nama }}</strong>
              <button type="button" @click="items = items.filter(row => row.id !== item.id)">Hapus</button></header>
            <div v-for="unit in item.units" :key="unit.id" class="return-qty">
              <span>{{ unit.nama }}</span>
              <label>Good <input v-model.number="unit.good" type="number" min="0" step="1" inputmode="numeric"></label>
              <label>Bad <input v-model.number="unit.bad" type="number" min="0" step="1" inputmode="numeric"></label>
            </div>
          </article>
          <button class="return-submit" type="submit">Ajukan retur</button>
        </fieldset>
      </form>
    </template>
    <p v-if="feedback" role="status">{{ feedback }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.return-intake { display:grid; gap:12px; padding:16px; border:1px solid #94a3b880; border-radius:16px; }
.return-intake h3 { font-weight:700; }
.return-search,.return-item header { display:flex; align-items:end; gap:8px; justify-content:space-between; }
.return-search label { flex:1; }
.return-intake label { display:grid; gap:4px; font-size:.875rem; }
.return-intake input,.return-intake button { border:1px solid #94a3b880; border-radius:8px; padding:8px; color:inherit; background:transparent; min-width:0; }
.return-intake button:disabled { opacity:.5; }
.return-intake button[aria-pressed=true],.return-submit { background:#1d4ed8!important; color:#fff!important; }
.return-results { display:grid; max-height:240px; gap:4px; overflow:auto; }
.return-results button { text-align:left; }
.return-item { border-top:1px solid #94a3b880; padding:10px 0; }
.return-qty { display:grid; grid-template-columns:minmax(56px,1fr) repeat(2,minmax(0,1fr)); gap:8px; align-items:end; margin-top:8px; }
.return-submit { margin-top:10px; }
.return-intake [role=alert] { color:#dc2626; }
</style>
