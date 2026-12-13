<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import {
  createProductBrand,
  createProductSubbrand,
  deleteProductSubbrand,
  getProductBrands,
  getProductSubbrands,
  updateProductBrand,
  updateProductSubbrand
} from '@/api/master';
import { useAppStore } from '@/app/stores/app';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import AppFormField from '@/shared/components/AppFormField.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { useAuthStore } from '@/stores/auth';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadBrandsRefresh = useActiveListRefresh(loadBrands, { scope: () => [activeTab, filters], enabled: () => isBrandTab.value });
const loadRefresh = useActiveListRefresh(load, { scope: () => [activeTab, filters], enabled: () => !isBrandTab.value });


const app = useAppStore();
const authStore = useAuthStore();
const tabs = [
  { id: 'brand', label: 'Brand' },
  { id: 'subbrand', label: 'Sub-brand' }
];
const activeTab = ref('subbrand');
const isBrandTab = computed(() => activeTab.value === 'brand');
const activeLabel = computed(() => isBrandTab.value ? 'Brand' : 'Sub-brand');
const permissionResource = computed(() => isBrandTab.value ? 'm.master-data.pr' : 'm.master-data.sb');
const canCreate = computed(() => authStore.canCreate(permissionResource.value));
const canUpdate = computed(() => authStore.canUpdate(permissionResource.value));
const canDelete = computed(() => !isBrandTab.value && authStore.canDelete('m.master-data.sb'));
const canEditRow = computed(() => canUpdate.value || canDelete.value);
const canSave = computed(() => mode.value === 'create' ? canCreate.value : canUpdate.value);

const filters = reactive({
  search: '',
  id_brand: '',
  status: 'active'
});

const subbrands = ref([]);
const brands = ref([]);
const brandSearch = ref('');
const brandLoading = ref(false);
const brandError = ref('');
const brandFeedback = ref('');
const loading = ref(false);
const error = ref('');
const modalOpen = ref(false);
const mode = ref('create');
const selectedRow = ref(null);
const saving = ref(false);
const feedback = ref('');
const actionError = ref('');

const form = reactive({
  id_brand: '',
  kode: '',
  nama: '',
  keterangan: '',
  is_active: true
});

const brandOptions = computed(() =>
  brands.value.map((item) => ({
    value: String(item.id),
    label: item.text || item.nama || item.kode || `Brand #${item.id}`
  }))
);

const brandColumns = computed(() => [
  { key: 'nama', label: 'Nama Brand' },
  ...(canUpdate.value ? [{ key: 'actions', label: 'Aksi' }] : [])
]);
const filteredBrands = computed(() => {
  const keyword = brandSearch.value.trim().toLowerCase();
  return brands.value.filter((item) => String(item.nama || '').toLowerCase().includes(keyword));
});

const filteredRows = computed(() => {
  const keyword = filters.search.trim().toLowerCase();
  return subbrands.value.filter((item) => {
    const matchesKeyword =
      !keyword ||
      [item.kode, item.nama, item.brand_nama, item.keterangan]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(keyword));
    const matchesBrand = !filters.id_brand || String(item.id_brand || '') === String(filters.id_brand);
    const matchesStatus =
      filters.status === 'all' ||
      (filters.status === 'active' && item.is_active !== false) ||
      (filters.status === 'inactive' && item.is_active === false);
    return matchesKeyword && matchesBrand && matchesStatus;
  });
});

const stats = computed(() => ({
  total: subbrands.value.length,
  active: subbrands.value.filter((item) => item.is_active !== false).length,
  inactive: subbrands.value.filter((item) => item.is_active === false).length
}));

const tableColumns = [
  { key: 'kode', label: 'Kode' },
  { key: 'nama', label: 'Sub-brand' },
  { key: 'brand_nama', label: 'Brand', render: (row) => row.brand_nama || 'Lintas brand' },
  {
    key: 'is_active',
    label: 'Status',
    render: (row) => (row.is_active === false ? 'Nonaktif' : 'Aktif')
  },
  { key: 'keterangan', label: 'Catatan', render: (row) => row.keterangan || '-' }
];

async function loadBrands(background = false) {
  background = background === true;
  const refreshIsCurrent = loadBrandsRefresh(background, []);
  if (!background) brandLoading.value = true;
  if (!background) brandError.value = '';
  try {
    const response = await getProductBrands();
    if (background && !refreshIsCurrent()) return;
    brands.value = normalizeList(unwrapResponse(response));
  } catch (err) {
    if (background) return;
    brandError.value = normalizeError(err, 'Data brand belum bisa dimuat.');
  } finally {
    if (!background) brandLoading.value = false;
  }
}

async function load(background = false) {
  background = background === true;
  const refreshIsCurrent = loadRefresh(background, []);
  if (!background) loading.value = true;
  if (!background) error.value = '';
  try {
    const response = await getProductSubbrands({ include_inactive: 1, limit: 1000 });
    if (background && !refreshIsCurrent()) return;
    subbrands.value = normalizeList(unwrapResponse(response));
  } catch (err) {
    if (background) return;
    error.value = normalizeError(err, 'Data sub-brand belum bisa dimuat.');
    subbrands.value = [];
  } finally {
    if (!background) loading.value = false;
  }
}

function reloadReferences() {
  return Promise.all([loadBrands(), load()]);
}

function resetForm() {
  form.id_brand = '';
  form.kode = '';
  form.nama = '';
  form.keterangan = '';
  form.is_active = true;
}

function openCreate() {
  if (!canCreate.value || saving.value) return;
  mode.value = 'create';
  selectedRow.value = null;
  resetForm();
  feedback.value = '';
  if (isBrandTab.value) brandFeedback.value = '';
  actionError.value = '';
  modalOpen.value = true;
}

function openEdit(row) {
  if (!canEditRow.value || saving.value) return;
  mode.value = 'edit';
  selectedRow.value = row;
  form.id_brand = row?.id_brand ? String(row.id_brand) : '';
  form.kode = row?.kode || '';
  form.nama = row?.nama || '';
  form.keterangan = row?.keterangan || '';
  form.is_active = row?.is_active !== false;
  feedback.value = '';
  if (isBrandTab.value) brandFeedback.value = '';
  actionError.value = '';
  modalOpen.value = true;
}

function closeModal() {
  if (saving.value) return;
  modalOpen.value = false;
}

async function save() {
  if (!canSave.value || saving.value) return;
  feedback.value = '';
  actionError.value = '';
  const name = form.nama.trim();
  if (!name) {
    actionError.value = `Nama ${activeLabel.value} wajib diisi.`;
    return;
  }
  saving.value = true;
  const payload = {
    id_brand: form.id_brand || null,
    kode: form.kode,
    nama: name,
    keterangan: form.keterangan,
    is_active: form.is_active
  };

  try {
    if (isBrandTab.value) {
      if (mode.value === 'create') {
        await createProductBrand({ nama: name });
        brandFeedback.value = 'Brand berhasil ditambahkan.';
      } else {
        const { data } = await updateProductBrand(selectedRow.value.id, { nama: name });
        if (Number(data?.affected) === 0) {
          actionError.value = 'Brand tidak ditemukan. Muat ulang daftar brand.';
          return;
        }
        brandFeedback.value = 'Brand berhasil diperbarui.';
      }
      modalOpen.value = false;
      await reloadReferences();
      return;
    }
    if (mode.value === 'create') {
      await createProductSubbrand(payload);
      feedback.value = 'Sub-brand berhasil ditambahkan.';
      resetForm();
    } else {
      await updateProductSubbrand(selectedRow.value.id, payload);
      feedback.value = 'Sub-brand berhasil diperbarui.';
    }
    await load();
  } catch (err) {
    actionError.value = normalizeError(err, `${activeLabel.value} belum berhasil disimpan.`);
  } finally {
    saving.value = false;
  }
}

async function setInactive() {
  if (!selectedRow.value?.id || !canDelete.value || saving.value) return;
  saving.value = true;
  actionError.value = '';
  try {
    await deleteProductSubbrand(selectedRow.value.id);
    modalOpen.value = false;
    await load();
  } catch (err) {
    actionError.value = normalizeError(err, 'Sub-brand belum berhasil dinonaktifkan.');
  } finally {
    saving.value = false;
  }
}

async function setActive() {
  if (!selectedRow.value?.id || !canUpdate.value) return;
  form.is_active = true;
  await save();
}

function resetFilters() {
  filters.search = '';
  filters.id_brand = '';
  filters.status = 'active';
}

async function handleTabKey(event) {
  const [first, second] = tabs;
  const target = {
    ArrowLeft: activeTab.value === first.id ? second.id : first.id,
    ArrowRight: activeTab.value === first.id ? second.id : first.id,
    Home: first.id,
    End: second.id
  }[event.key];
  if (!target) return;
  event.preventDefault();
  activeTab.value = target;
  await nextTick();
  document.getElementById(`master-brand-tab-${target}`)?.focus();
}

onMounted(reloadReferences);
</script>

<template>
  <div class="space-y-4">
    <PageHeader
      title="Brand &amp; Sub-brand"
      description="Kelola referensi merek dan varian yang digunakan pada produk dan promo."
    >
      <button v-if="canCreate" type="button" class="btn-erp-primary" :disabled="saving" @click="openCreate">
        + Tambah {{ activeLabel }}
      </button>
    </PageHeader>

    <div role="tablist" aria-label="Referensi merek" class="flex gap-2 border-b border-slate-300/60" @keydown="handleTabKey">
      <button
        v-for="tab in tabs"
        :id="`master-brand-tab-${tab.id}`"
        :key="tab.id"
        type="button"
        role="tab"
        :aria-selected="activeTab === tab.id"
        :aria-controls="`master-brand-panel-${tab.id}`"
        :tabindex="activeTab === tab.id ? 0 : -1"
        :class="[
          'min-w-24 rounded-t-lg border-b-2 px-4 py-2.5 text-sm font-semibold',
          activeTab === tab.id
            ? 'border-brand-500 bg-brand-500/10 text-brand-700 dark:text-brand-300'
            : 'border-transparent text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800'
        ]"
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
      </button>
    </div>

    <div v-show="isBrandTab" id="master-brand-panel-brand" role="tabpanel" aria-labelledby="master-brand-tab-brand" class="space-y-4">
      <div class="panel flex flex-wrap items-end gap-3 p-4">
        <div class="w-full sm:max-w-sm">
          <AppFormField v-model="brandSearch" label="Cari Brand" placeholder="Nama brand" />
        </div>
        <button type="button" class="btn-erp-secondary" :disabled="brandLoading" @click="loadBrands">Muat ulang</button>
      </div>

      <p v-if="brandFeedback" role="status" class="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">{{ brandFeedback }}</p>
      <p v-if="brandError" role="alert" class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">{{ brandError }}</p>

      <AppTable
        :rows="filteredBrands"
        :columns="brandColumns"
        :loading="brandLoading"
        :empty-message="brandSearch.trim() ? 'Brand tidak ditemukan.' : 'Belum ada brand.'"
      >
        <template #cell-actions="{ row }">
          <button
            type="button"
            class="rounded-lg px-3 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-500/10 dark:text-brand-300"
            :aria-label="`Edit Brand ${row.nama}`"
            :disabled="saving"
            @click="openEdit(row)"
          >
            Edit
          </button>
        </template>
      </AppTable>
    </div>

    <div v-show="!isBrandTab" id="master-brand-panel-subbrand" role="tabpanel" aria-labelledby="master-brand-tab-subbrand" class="space-y-4">
      <section class="grid gap-3 md:grid-cols-3">
        <div :class="['rounded-2xl border p-4', app.isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white']">
          <p :class="['text-xs font-semibold uppercase tracking-[0.25em]', app.isDark ? 'text-slate-400' : 'text-slate-500']">Total</p>
          <p class="mt-2 text-2xl font-bold">{{ stats.total }}</p>
        </div>
        <div :class="['rounded-2xl border p-4', app.isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white']">
          <p :class="['text-xs font-semibold uppercase tracking-[0.25em]', app.isDark ? 'text-slate-400' : 'text-slate-500']">Aktif</p>
          <p class="mt-2 text-2xl font-bold text-emerald-400">{{ stats.active }}</p>
        </div>
        <div :class="['rounded-2xl border p-4', app.isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white']">
          <p :class="['text-xs font-semibold uppercase tracking-[0.25em]', app.isDark ? 'text-slate-400' : 'text-slate-500']">Nonaktif</p>
          <p class="mt-2 text-2xl font-bold text-amber-400">{{ stats.inactive }}</p>
        </div>
      </section>

      <section :class="['rounded-2xl border p-4', app.isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white']">
        <div class="grid gap-3 lg:grid-cols-[1.2fr_1fr_0.7fr_auto]">
          <AppFormField v-model="filters.search" label="Cari Sub-brand" placeholder="Kode, nama, brand, atau catatan" />
          <AppSearchSelect
            v-model="filters.id_brand"
            label="Brand"
            :options="brandOptions"
            placeholder="Semua brand"
            empty-text="Brand belum tersedia."
          />
          <label class="block">
            <span :class="['mb-1.5 block text-sm font-medium', app.isDark ? 'text-slate-300' : 'text-slate-700']">Status</span>
            <select
              v-model="filters.status"
              :class="[
                'h-[42px] w-full rounded-xl px-3 text-sm outline-none',
                app.isDark ? 'border border-slate-700 bg-slate-950 text-slate-100' : 'border border-slate-200 bg-white text-slate-900'
              ]"
            >
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
              <option value="all">Semua Status</option>
            </select>
          </label>
          <div class="flex items-end gap-2">
            <button class="rounded-xl border px-4 py-2 text-sm font-semibold" :disabled="loading || brandLoading" @click="reloadReferences">Muat ulang</button>
            <button class="rounded-xl border px-4 py-2 text-sm font-semibold" @click="resetFilters">Reset</button>
          </div>
        </div>
      </section>

      <section v-if="error" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{{ error }}</section>
      <p v-if="brandError" role="alert" class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">{{ brandError }}</p>

      <AppTable
        :rows="filteredRows"
        :columns="tableColumns"
        :loading="loading"
        :clickable-rows="canEditRow"
        empty-message="Belum ada sub-brand."
        @row-click="openEdit"
      />
    </div>

    <AppModal :open="modalOpen" :title="`${mode === 'create' ? 'Tambah' : 'Edit'} ${activeLabel}`" :size="isBrandTab ? 'sm' : 'lg'" @close="closeModal">
      <div class="space-y-4">
        <AppFormField
          v-if="isBrandTab"
          v-model="form.nama"
          label="Nama Brand"
          :disabled="!canSave || saving"
        />
        <template v-else>
          <AppSearchSelect
            v-model="form.id_brand"
            label="Brand"
            :options="brandOptions"
            placeholder="Lintas brand / tidak spesifik"
            :disabled="!canSave || brandLoading || !!brandError"
            empty-text="Brand belum tersedia."
          />
          <div class="grid gap-3 md:grid-cols-2">
            <AppFormField v-model="form.nama" label="Nama Sub-brand" placeholder="Contoh: Frio, Pino, MKL Hanger" :disabled="!canSave" />
            <AppFormField v-model="form.kode" label="Kode" placeholder="Otomatis jika kosong" :disabled="!canSave" />
          </div>
          <AppFormField v-model="form.keterangan" label="Catatan" type="textarea" placeholder="Catatan promo atau cakupan produk" :disabled="!canSave" />
          <label class="flex items-center gap-3 text-sm">
            <input v-model="form.is_active" type="checkbox" class="h-4 w-4 rounded border-slate-300 text-brand-600" :disabled="!canSave" />
            <span :class="app.isDark ? 'text-slate-200' : 'text-slate-700'">Sub-brand aktif dan bisa dipilih di master produk.</span>
          </label>
        </template>

        <div v-if="feedback" class="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{{ feedback }}</div>
        <div v-if="actionError" role="alert" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{{ actionError }}</div>

        <div class="flex flex-wrap gap-2">
          <button v-if="canSave" type="button" class="btn-erp-primary" :disabled="saving" @click="save">
            {{ saving ? 'Menyimpan...' : mode === 'create' ? 'Simpan' : 'Update' }}
          </button>
          <button
            v-if="mode === 'edit' && selectedRow?.is_active !== false && canDelete"
            class="rounded-xl border border-amber-200 px-4 py-2 text-sm font-medium text-amber-600"
            :disabled="saving"
            @click="setInactive"
          >
            Nonaktifkan
          </button>
          <button
            v-if="!isBrandTab && mode === 'edit' && selectedRow?.is_active === false && canUpdate"
            class="rounded-xl border border-emerald-200 px-4 py-2 text-sm font-medium text-emerald-600"
            :disabled="saving"
            @click="setActive"
          >
            Aktifkan Lagi
          </button>
        </div>
      </div>
    </AppModal>
  </div>
</template>
