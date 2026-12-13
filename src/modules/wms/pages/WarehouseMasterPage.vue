<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { createWmsWarehouse, deleteWmsWarehouse, getWmsWarehouses, updateWmsWarehouse } from '@/api/wms';
import { useAuthStore } from '@/stores/auth';
import { normalizeError } from '@/utils/api';
import AppFormField from '@/shared/components/AppFormField.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadRefresh = useActiveListRefresh(load);


const auth = useAuthStore();
const canCreate = computed(() => auth.hasPermission('m.operasional.mg.create'));
const canUpdate = computed(() => auth.hasPermission('m.operasional.mg.update'));
const canDelete = computed(() => auth.hasPermission('m.operasional.mg.delete'));
const canSave = computed(() => selected.value ? canUpdate.value : canCreate.value);
const rows = ref([]);
const loading = ref(false);
const saving = ref(false);
const pageError = ref('');
const formError = ref('');
const feedback = ref('');
const open = ref(false);
const selected = ref(null);
const confirmingDelete = ref(false);
const form = reactive({ code: '', name: '', active: 'true' });
const columns = [
  { key: 'code', label: 'Kode Gudang' },
  { key: 'name', label: 'Nama Gudang' },
  { key: 'active', label: 'Status' },
  { key: 'action', label: 'Aksi' }
];
const statusOptions = [
  { value: 'true', label: 'Aktif' },
  { value: 'false', label: 'Nonaktif' }
];

async function load(background = false) {
  background = background === true;
  const refreshIsCurrent = loadRefresh(background, []);
  if (!background) loading.value = true;
  if (!background) pageError.value = '';
  try {
    const response = await getWmsWarehouses();
    if (background && !refreshIsCurrent()) return;
    rows.value = response.data.data;
  } catch (error) {
    if (background) return;
    pageError.value = normalizeError(error, 'Master Gudang belum bisa dimuat.');
  } finally {
    if (!background) loading.value = false;
  }
}

function edit(row = null) {
  selected.value = row;
  confirmingDelete.value = false;
  formError.value = '';
  feedback.value = '';
  Object.assign(form, { code: row?.code || '', name: row?.name || '', active: String(row?.active ?? true) });
  open.value = true;
}

function close() {
  if (!saving.value) open.value = false;
}

async function save() {
  if (!canSave.value || saving.value) return;
  const code = form.code.trim().toUpperCase();
  const name = form.name.trim();
  if (!/^G[1-9][0-9]{0,8}$/.test(code) || !name || !form.active) {
    formError.value = 'Isi kode gudang seperti G6, nama gudang, dan status.';
    return;
  }
  saving.value = true;
  formError.value = '';
  try {
    const payload = { code, name, active: form.active === 'true' };
    if (selected.value) await updateWmsWarehouse(selected.value.number, payload);
    else await createWmsWarehouse(payload);
    open.value = false;
    feedback.value = `Gudang ${code} disimpan.`;
    await load();
  } catch (error) {
    formError.value = normalizeError(error, 'Gudang belum berhasil disimpan.');
  } finally {
    saving.value = false;
  }
}

async function remove() {
  if (!selected.value || !canDelete.value || saving.value) return;
  saving.value = true;
  formError.value = '';
  try {
    await deleteWmsWarehouse(selected.value.number);
    feedback.value = `Gudang ${selected.value.code} dihapus.`;
    open.value = false;
    await load();
  } catch (error) {
    formError.value = normalizeError(error, 'Gudang belum berhasil dihapus.');
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <PageHeader title="Master Gudang" description="Kelola kode, nama, dan status gudang yang dapat dipilih pada Master Rak.">
    <button class="btn-erp-secondary" :disabled="loading" @click="load">Muat ulang</button>
    <button class="btn-erp-primary" :disabled="!canCreate" @click="edit()">Tambah Gudang</button>
  </PageHeader>

  <p v-if="pageError" role="alert" class="mb-4 rounded-xl bg-rose-100 p-3 text-rose-800 dark:bg-rose-950 dark:text-rose-200">{{ pageError }}</p>
  <p v-if="feedback" role="status" class="mb-4 rounded-xl bg-emerald-100 p-3 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{{ feedback }}</p>
  <AppTable :columns="columns" :rows="rows" :loading="loading" row-key="number" empty-message="Belum ada gudang.">
    <template #cell-active="{ row }">
      <span :class="['rounded-full px-2 py-1 text-xs font-semibold', row.active ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300']">
        {{ row.active ? 'Aktif' : 'Nonaktif' }}
      </span>
    </template>
    <template #cell-action="{ row }">
      <button class="btn-erp-secondary" @click="edit(row)">Detail</button>
    </template>
  </AppTable>

  <AppModal :open="open" :title="selected ? 'Detail Gudang' : 'Tambah Gudang'" size="lg" @close="close">
    <p v-if="formError" role="alert" class="mb-4 rounded-xl bg-rose-100 p-3 text-rose-800 dark:bg-rose-950 dark:text-rose-200">{{ formError }}</p>
    <p v-if="confirmingDelete" class="text-sm">Hapus gudang {{ selected.code }}? Gudang yang dipakai rak dapat dinonaktifkan.</p>
    <form v-else id="warehouse-master-form" class="grid gap-4 sm:grid-cols-2" @submit.prevent="save">
      <AppFormField v-model="form.code" label="Kode Gudang" placeholder="Contoh G6" :disabled="!canSave || saving" />
      <AppFormField v-model="form.name" label="Nama Gudang" :disabled="!canSave || saving" />
      <AppSearchSelect v-model="form.active" label="Status" :options="statusOptions" :clearable="false" :disabled="!canSave || saving" />
    </form>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-2">
        <button class="btn-erp-secondary" :disabled="saving" @click="confirmingDelete ? confirmingDelete = false : close()">
          {{ confirmingDelete ? 'Batal hapus' : 'Tutup' }}
        </button>
        <button v-if="selected && canDelete" class="btn-erp-secondary text-rose-700 dark:text-rose-300" :disabled="saving" @click="confirmingDelete ? remove() : confirmingDelete = true">
          {{ confirmingDelete ? 'Ya, hapus gudang' : 'Hapus' }}
        </button>
        <button v-if="canSave && !confirmingDelete" type="submit" form="warehouse-master-form" class="btn-erp-primary" :disabled="saving">
          {{ saving ? 'Menyimpan…' : 'Simpan' }}
        </button>
      </div>
    </template>
  </AppModal>
</template>
