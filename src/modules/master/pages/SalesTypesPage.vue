<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { createSalesType, deleteSalesType, getSalesTypes, updateSalesType } from '@/api/master';
import { useRemoteCollection } from '@/composables/useRemoteCollection';
import { normalizeError } from '@/utils/api';
import AppFilterBar from '@/shared/components/AppFilterBar.vue';
import AppFormField from '@/shared/components/AppFormField.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { useAuthStore } from '@/stores/auth';
import { hasMenuAction } from '@/utils/permissionAccess';

const authStore = useAuthStore();
const canCreate = computed(() => hasMenuAction(authStore, 'm.master-data.st', 'create', 'master.sales-types'));
const canUpdate = computed(() => hasMenuAction(authStore, 'm.master-data.st', 'update', 'master.sales-types'));
const canDelete = computed(() => hasMenuAction(authStore, 'm.master-data.st', 'delete', 'master.sales-types'));
const filters = reactive({ search: '' });
const { items, loading, load, error } = useRemoteCollection(() => getSalesTypes());
const modalOpen = ref(false);
const mode = ref('create');
const selectedRow = ref(null);
const form = reactive({ nama: '' });
const feedback = ref('');
const actionError = ref('');
const saving = ref(false);

const filteredItems = computed(() => {
  const query = filters.search.trim().toLowerCase();
  if (!query) return items.value;
  return items.value.filter((item) => [item.nama].filter(Boolean).some((value) => String(value).toLowerCase().includes(query)));
});

function submit() { load(); }
function reset() { filters.search = ''; }
function openCreate() {
  if (!canCreate.value) return;
  mode.value = 'create';
  selectedRow.value = null;
  form.nama = '';
  feedback.value = '';
  actionError.value = '';
  modalOpen.value = true;
}
function openEdit(row) {
  if (!canUpdate.value && !canDelete.value) return;
  mode.value = 'edit';
  selectedRow.value = row;
  form.nama = row?.nama || '';
  feedback.value = '';
  actionError.value = '';
  modalOpen.value = true;
}
function closeModal() { modalOpen.value = false; }
async function save() {
  if (mode.value === 'create' ? !canCreate.value : !canUpdate.value) return;
  saving.value = true;
  feedback.value = '';
  actionError.value = '';
  try {
    if (mode.value === 'create') {
      await createSalesType(form);
      feedback.value = 'Tipe sales berhasil ditambahkan.';
      form.nama = '';
    } else {
      await updateSalesType(selectedRow.value?.id, form);
      feedback.value = 'Tipe sales berhasil diperbarui.';
    }
    await load();
  } catch (err) {
    actionError.value = normalizeError(err, 'Data tipe sales belum berhasil disimpan.');
  } finally {
    saving.value = false;
  }
}
async function remove() {
  if (!canDelete.value) return;
  if (!selectedRow.value?.id) return;
  saving.value = true;
  feedback.value = '';
  actionError.value = '';
  try {
    await deleteSalesType(selectedRow.value.id);
    modalOpen.value = false;
    await load();
  } catch (err) {
    actionError.value = normalizeError(err, 'Data tipe sales belum berhasil dihapus.');
  } finally {
    saving.value = false;
  }
}
onMounted(submit);
</script>

<template>
  <div class="space-y-4">
    <PageHeader title="Master Tipe Sales" description="Referensi tipe sales dipindahkan lebih awal supaya modul sales dan admin punya master yang sama.">
      <button class="rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50" :disabled="!canCreate" @click="openCreate">Tambah Tipe</button>
    </PageHeader>
    <AppFilterBar :model-value="filters" :fields="[{ key: 'search', label: 'Cari tipe', placeholder: 'Nama tipe sales' }]" @update:model-value="Object.assign(filters, $event)" @submit="submit" @reset="reset" />
    <section v-if="error" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{{ error }}</section>
    <AppTable :rows="filteredItems" :columns="[{ key: 'id', label: 'ID' }, { key: 'nama', label: 'Tipe Sales' }]" :loading="loading" :clickable-rows="canUpdate || canDelete" empty-message="Belum ada tipe sales." @row-click="openEdit" />
    <AppModal :open="modalOpen" :title="mode === 'create' ? 'Tambah Tipe Sales' : 'Edit Tipe Sales'" @close="closeModal">
      <div class="space-y-4">
        <AppFormField v-model="form.nama" label="Nama Tipe Sales" :readonly="mode === 'edit' && !canUpdate" />
        <div v-if="feedback" class="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{{ feedback }}</div>
        <div v-if="actionError" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{{ actionError }}</div>
        <div class="flex flex-wrap gap-2">
          <button v-if="mode === 'create' ? canCreate : canUpdate" class="rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white" :disabled="saving" @click="save">{{ saving ? 'Menyimpan...' : mode === 'create' ? 'Simpan' : 'Update' }}</button>
          <button v-if="mode === 'edit' && canDelete" class="rounded-xl border border-rose-200 px-4 py-2 text-sm font-medium text-rose-700" :disabled="saving" @click="remove">Hapus</button>
        </div>
      </div>
    </AppModal>
  </div>
</template>
