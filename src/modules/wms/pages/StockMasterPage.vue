<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { getWmsProductOptions, getWmsStockProfiles, saveWmsStockProfile } from '@/api/wms';
import { useAuthStore } from '@/stores/auth';
import { normalizeError } from '@/utils/api';
import AppFormField from '@/shared/components/AppFormField.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadRefresh = useActiveListRefresh(load, { scope: () => [page, pageSize] });


const auth = useAuthStore();
const canCreate = computed(() => auth.hasPermission('m.operasional.mp.create'));
const canUpdate = computed(() => auth.hasPermission('m.operasional.mp.update'));
const rows = ref([]);
const options = ref([]);
const loading = ref(false);
const searching = ref(false);
const saving = ref(false);
const open = ref(false);
const editing = ref(false);
const error = ref('');
const formError = ref('');
const search = ref('');
const appliedSearch = ref('');
const page = ref(1);
const total = ref(0);
const pageSize = 50;
const lastPage = computed(() => Math.max(Math.ceil(total.value / pageSize), 1));
const form = reactive({});
const selected = computed(() => options.value.find(row => String(row.id) === String(form.id)));
const productOptions = computed(() => options.value.map(row => ({ value: String(row.id), label: `${row.kode_sku || '—'} · ${row.nama}` })));
const volume = computed(() => Number(form.length_cm) * Number(form.width_cm) * Number(form.height_cm) / 1e6 || null);
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 9 });
const measurementLabel = (value) => value == null ? '—' : number.format(value);
const dimensions = [
  { key: 'length_cm', label: 'Panjang (cm)' }, { key: 'width_cm', label: 'Lebar (cm)' }, { key: 'height_cm', label: 'Tinggi (cm)' }
];
const columns = [
  { key: 'nama', label: 'Produk' }, { key: 'kode_sku', label: 'SKU' }, { key: 'kode_ean', label: 'EAN' },
  { key: 'weight_g', label: 'Berat / karton (gr)', render: row => measurementLabel(row.weight_g) },
  { key: 'volume_m3', label: 'Volume (m³)', render: row => measurementLabel(row.volume_m3) },
  { key: 'cartons_per_pallet', label: 'Karton / pallet' },
  { key: 'active', label: 'Status', render: row => row.active ? 'Aktif' : 'Nonaktif' }
];

async function load(targetPage = page.value, background = false) {
  background = background === true;
  const refreshIsCurrent = loadRefresh(background, [targetPage]);
  if (!background) loading.value = true;
  if (!background) error.value = '';
  try {
    const response = await getWmsStockProfiles({
      search: appliedSearch.value,
      limit: pageSize,
      offset: (targetPage - 1) * pageSize
    });
    if (background && !refreshIsCurrent()) return;
    rows.value = response.data.data;
    total.value = response.data.total;
    page.value = targetPage;
  }
  catch (e) {
    if (background) return; error.value = normalizeError(e); }
  finally { if (!background) loading.value = false; }
}

function applySearch() {
  appliedSearch.value = search.value.trim();
  return load(1);
}

let searchVersion = 0;
async function searchProducts(query) {
  const version = ++searchVersion;
  searching.value = true;
  try {
    const response = await getWmsProductOptions({ search: query, limit: 60 });
    if (version !== searchVersion) return;
    options.value = [...new Map([selected.value, ...response.data].filter(Boolean).map(row => [row.id, row])).values()];
  } catch (e) {
    if (version === searchVersion) formError.value = normalizeError(e);
  } finally {
    if (version === searchVersion) searching.value = false;
  }
}

function show(row = null) {
  if (row ? !canUpdate.value : !canCreate.value) return;
  editing.value = !!row;
  options.value = row ? [row] : [];
  formError.value = '';
  Object.assign(form, { id: '', weight_g: '', length_cm: '', width_cm: '', height_cm: '', cartons_per_pallet: '', active: true }, row || {});
  open.value = true;
  if (!row) searchProducts('');
}

async function save() {
  if (saving.value || !form.id || (editing.value ? !canUpdate.value : !canCreate.value)) return;
  saving.value = true;
  formError.value = '';
  try {
    const { weight_g, length_cm, width_cm, height_cm, cartons_per_pallet, active } = form;
    await saveWmsStockProfile(form.id, { weight_g, length_cm, width_cm, height_cm, cartons_per_pallet, active }, !editing.value);
    open.value = false;
    await load();
  } catch (e) { formError.value = normalizeError(e); }
  finally { saving.value = false; }
}

onMounted(load);
</script>

<template>
  <PageHeader title="Master Stok" description="Atur ukuran karton dan isi per pallet untuk penempatan incoming.">
    <RouterLink class="btn-erp-secondary" to="/wms/master-pallet">Pallet fisik</RouterLink>
    <button class="btn-erp-primary" :disabled="!canCreate" @click="show()">Tambah pengaturan</button>
  </PageHeader>
  <form class="panel mb-4 flex flex-wrap items-end gap-3 p-4" @submit.prevent="applySearch">
    <AppFormField v-model="search" label="Cari produk" placeholder="Nama, SKU, atau EAN" />
    <button class="btn-erp-secondary" :disabled="loading">Terapkan</button>
  </form>
  <p v-if="error" role="alert" class="my-4 text-rose-600 dark:text-rose-300">{{ error }}</p>
  <AppTable :columns="columns" :rows="rows" :loading="loading" :clickable-rows="canUpdate" :paginated="false"
    empty-message="Belum ada pengaturan stok." @row-click="show" />
  <div v-if="total > pageSize" class="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
    <button class="btn-erp-secondary" :disabled="loading || page <= 1" @click="load(page - 1)">Sebelumnya</button>
    <span>Halaman {{ page }} dari {{ lastPage }} · {{ number.format(total) }} produk</span>
    <button class="btn-erp-secondary" :disabled="loading || page >= lastPage" @click="load(page + 1)">Berikutnya</button>
  </div>
  <AppModal :open="open" :title="editing ? 'Edit pengaturan stok' : 'Tambah pengaturan stok'" size="xl" @close="!saving && (open = false)">
    <p v-if="formError" role="alert" class="mb-4 text-rose-600 dark:text-rose-300">{{ formError }}</p>
    <form id="stock-master-form" class="grid gap-4 sm:grid-cols-3" @submit.prevent="save">
      <AppSearchSelect v-model="form.id" class="sm:col-span-3" label="Nama Produk" :options="productOptions" :loading="searching"
        :disabled="editing || saving" :remote-search="true" @search="searchProducts" />
      <AppFormField label="Kode SKU" :model-value="selected?.kode_sku || '—'" readonly />
      <AppFormField label="Kode EAN" :model-value="selected?.kode_ean || '—'" readonly />
      <AppFormField v-model="form.weight_g" label="Berat per Karton (gr)" type="number" min="0.001" step="0.001" />
      <AppFormField v-for="field in dimensions" :key="field.key" v-model="form[field.key]" :label="field.label" type="number" min="0.001" step="0.001" />
      <AppFormField label="Volume per Karton (m³)" :model-value="measurementLabel(volume)" readonly />
      <AppFormField v-model="form.cartons_per_pallet" label="Isi per Pallet (karton)" type="number" min="1" max="10000" step="1" />
      <label class="flex items-center gap-2 self-end p-2"><input v-model="form.active" type="checkbox"> Aktif</label>
      <p class="text-sm text-slate-500 dark:text-slate-400 sm:col-span-3">Biarkan berat dan dimensi kosong jika belum diukur.</p>
    </form>
    <template #footer>
      <button class="btn-erp-secondary" :disabled="saving" @click="open = false">Batal</button>
      <button class="btn-erp-primary" :disabled="saving || !form.id" form="stock-master-form" type="submit">Simpan</button>
    </template>
  </AppModal>
</template>
