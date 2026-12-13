<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import api from '@/api/axios';
import { useAuthStore } from '@/stores/auth';
import { normalizeError, unwrapResponse } from '@/utils/api';
import { hasMenuAction } from '@/utils/permissionAccess';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import PlafonCustomerFilter from '@/modules/master/components/PlafonCustomerFilter.vue';
import { getBranchOptionsForCompany, getCompanyOptionsForScope } from '@/utils/filterScope';
import { getRowCompanyIds } from '@/utils/accessScope';

const props = defineProps({
  workspace: { type: String, default: 'supervisor' },
  companies: { type: Array, default: () => [] },
  branches: { type: Array, default: () => [] },
  principals: { type: Array, default: () => [] }
});

const auth = useAuthStore();
const resource = props.workspace === 'master' ? 'm.master-data.pf' : 'm.supervisor-sales.cp';
const legacy = props.workspace === 'master' ? 'master.plafons' : 'supervisor-sales.callplan-settings';
const canExport = computed(() => hasMenuAction(auth, resource, 'export', legacy));
const canUpdate = computed(() => hasMenuAction(auth, resource, 'update', legacy));
const path = '/api/sales-kunjungan/callplan-settings/' + props.workspace;
const rows = ref([]);
const search = ref('');
const filters = reactive({ id_perusahaan: '', id_cabang: '', id_principal: '', id_customer: '' });
const appliedFilters = ref({});
const companyOptions = computed(() => getCompanyOptionsForScope(props.companies, auth));
const branchOptions = computed(() => getBranchOptionsForCompany(props.branches, auth, filters.id_perusahaan, false, props.companies));
const principalOptions = computed(() => props.principals
  .filter(row => !filters.id_perusahaan || getRowCompanyIds(row).map(String).includes(filters.id_perusahaan))
  .map(row => ({ value: String(row.id), label: [row.kode, row.nama].filter(Boolean).join(' · ') })));
watch(() => filters.id_perusahaan, () => {
  if (!branchOptions.value.some(row => row.value === filters.id_cabang)) filters.id_cabang = '';
  if (!principalOptions.value.some(row => row.value === filters.id_principal)) filters.id_principal = '';
});
const page = ref(1);
const hasMore = ref(false);
const loading = ref(false);
const exporting = ref(false);
const importing = ref(false);
const file = ref(null);
const preview = ref(null);
const error = ref('');
const notice = ref('');
const options = ref({});
const editRow = ref(null);
const saving = ref(false);
const editError = ref('');
const fields = {
  id_tipe_kunjungan: 'Tipe kunjungan',
  id_hari: 'Hari',
  id_minggu: 'Minggu',
  id_status: 'Status'
};

function openEdit(row) {
  editError.value = '';
  editRow.value = { ...row };
}

async function saveEdit() {
  if (!canUpdate.value || !editRow.value || saving.value) return;
  saving.value = true;
  editError.value = '';
  const draft = editRow.value;
  try {
    const payload = Object.fromEntries(Object.keys(fields).map(key => [key, draft[key]]));
    const updated = unwrapResponse(await api.patch(path + '/' + draft.id, { ...payload, version: draft.version }));
    rows.value = rows.value.map(row => row.id === updated.id ? updated : row);
    editRow.value = null;
    notice.value = 'Jadwal berhasil diperbarui.';
  } catch (err) {
    editError.value = normalizeError(err, 'Jadwal belum dapat disimpan.');
  } finally {
    saving.value = false;
  }
}

function scheduleText(parts) {
  return parts.filter(Boolean).join(' · ') || '—';
}

async function load(nextPage = 1) {
  loading.value = true;
  error.value = '';
  try {
    const result = unwrapResponse(await api.get(path, {
      params: { page: nextPage, ...appliedFilters.value }
    }));
    rows.value = result.rows;
    options.value = result.options || {};
    page.value = nextPage;
    hasMore.value = result.has_more;
  } catch (err) {
    rows.value = [];
    hasMore.value = false;
    error.value = normalizeError(err, 'Jadwal belum dapat dimuat.');
  } finally {
    loading.value = false;
  }
}

function applySearch() {
  appliedFilters.value = { ...filters, search: search.value.trim() };
  return load();
}

function resetFilters() {
  search.value = '';
  for (const key of Object.keys(filters)) filters[key] = '';
  return applySearch();
}

async function exportExcel() {
  exporting.value = true;
  error.value = '';
  try {
    const { data } = await api.get(path + '/excel', {
      params: appliedFilters.value, responseType: 'blob'
    });
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'call-plan.xlsx';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    let message;
    if (err.response?.data instanceof Blob) {
      try { message = JSON.parse(await err.response.data.text()).message; } catch {}
    }
    error.value = message || normalizeError(err, 'Excel jadwal belum dapat diunduh.');
  } finally {
    exporting.value = false;
  }
}

async function importExcel(mode) {
  importing.value = true;
  error.value = '';
  notice.value = '';
  try {
    const form = new FormData();
    form.append('file', file.value);
    const result = unwrapResponse(await api.post(path + '/excel/' + mode, form));
    if (mode === 'preview') {
      preview.value = result;
    } else {
      preview.value = null;
      await load(page.value);
      notice.value = result.total + ' jadwal diperbarui.';
    }
  } catch (err) {
    preview.value = null;
    error.value = normalizeError(err, 'Excel jadwal belum dapat diproses.');
  } finally {
    importing.value = false;
  }
}

onMounted(() => load());
</script>

<template>
  <div class="space-y-4">
    <section class="panel space-y-4 p-5">
      <div>
        <h2 class="text-lg font-semibold">Jadwal Call Plan</h2>
        <p class="text-sm text-slate-500">Cari menurut kode plafon, customer, principal, sales, perusahaan, atau cabang. Jadwal sumber mengikuti siklus V1; Sabtu dan Minggu terbuka.</p>
      </div>
      <form class="space-y-3" @submit.prevent="applySearch">
        <div v-if="workspace === 'master'" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <AppSearchSelect v-model="filters.id_perusahaan" label="Perusahaan" placeholder="Semua perusahaan" :options="companyOptions" />
          <AppSearchSelect v-model="filters.id_cabang" label="Cabang" placeholder="Semua cabang" :options="branchOptions" />
          <AppSearchSelect v-model="filters.id_principal" label="Principal" placeholder="Semua principal" :options="principalOptions" />
          <PlafonCustomerFilter v-model="filters.id_customer" workspace="call-plan"
            :company="filters.id_perusahaan" :branch="filters.id_cabang" :principal="filters.id_principal" />
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <input v-model="search" class="field min-w-0 flex-1" aria-label="Cari jadwal" placeholder="Cari kode plafon atau nama sales" />
          <button class="btn-primary" :disabled="loading">Terapkan</button>
          <button type="button" class="btn-secondary" :disabled="loading" @click="resetFilters">Reset</button>
          <button type="button" class="btn-secondary" :disabled="!canExport || loading || exporting" @click="exportExcel">
            {{ exporting ? 'Mengunduh…' : 'Ekspor Excel' }}
          </button>
        </div>
      </form>
    </section>

    <p v-if="error" class="panel border-red-300 p-4 text-sm text-red-600" role="alert">{{ error }}</p>
    <p v-if="notice" class="panel p-4 text-sm text-emerald-600" role="status">{{ notice }}</p>

    <section class="panel overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead class="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <tr><th class="p-3">Kode Plafon</th><th class="p-3">Customer</th><th class="p-3">Principal</th><th class="p-3">Nama Sales</th><th class="p-3">Jadwal</th><th class="p-3">Aksi</th></tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
            <tr v-if="loading"><td colspan="6" class="p-8 text-center text-slate-500">Memuat jadwal…</td></tr>
            <tr v-else-if="!rows.length"><td colspan="6" class="p-8 text-center text-slate-500">Belum ada jadwal untuk cakupan ini.</td></tr>
            <tr v-for="row in loading ? [] : rows" :key="row.id">
              <td class="p-3 font-medium">{{ row.kode || '—' }}</td><td class="p-3">{{ row.customer }}</td>
              <td class="p-3">{{ row.principal }}</td><td class="p-3">{{ row.sales || '—' }}</td>
              <td class="p-3"><div>{{ row.schedule_description || scheduleText(row.schedule) }}</div>
                <div v-if="row.source_system" class="mt-1 text-xs text-slate-500">{{ row.nama_perusahaan }} · {{ row.nama_cabang }} · V1<br />{{ row.source_lock_plan === '1' ? 'Mengikuti hari/minggu; akhir pekan terbuka' : row.source_lock_plan == null ? 'Hari/minggu sumber; akhir pekan terbuka' : 'Kunjungan tidak dibatasi hari/minggu' }}</div></td>
              <td class="p-3"><button type="button" class="btn-secondary" :disabled="!canUpdate || importing || !row.version" @click="openEdit(row)">Edit</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="flex items-center justify-end gap-3 border-t border-slate-200 p-3 text-sm dark:border-slate-800">
        <button class="btn-secondary" :disabled="loading || page <= 1" @click="load(page - 1)">Sebelumnya</button>
        <span>Halaman {{ page }}</span>
        <button class="btn-secondary" :disabled="loading || !hasMore" @click="load(page + 1)">Berikutnya</button>
      </div>
    </section>

    <section v-if="canUpdate" class="panel space-y-3 p-5">
      <h2 class="text-lg font-semibold">Pembaruan Massal</h2>
      <p class="text-sm text-slate-500">Gunakan file hasil Ekspor Excel. Ubah kolom Tipe Kunjungan, Hari, Minggu, atau Status, lalu tinjau sebelum menerapkan.</p>
      <div class="flex flex-wrap items-center gap-3">
        <input type="file" accept=".xlsx" aria-label="File Excel Call Plan" :disabled="importing" @change="file = $event.target.files[0]; preview = null" />
        <button class="btn-secondary" :disabled="!file || importing" @click="importExcel('preview')">Tinjau File</button>
        <button class="btn-primary" :disabled="!preview?.total || importing" @click="importExcel('apply')">Terapkan {{ preview?.total || 0 }} Perubahan</button>
      </div>
      <div v-if="preview" class="space-y-2">
        <p class="text-sm text-slate-500">{{ preview.total ? 'Menampilkan ' + preview.changes.length + ' dari ' + preview.total + ' perubahan.' : 'Tidak ada jadwal yang berubah.' }}</p>
        <div v-if="preview.total" class="max-h-80 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table class="w-full text-left text-sm">
            <thead><tr><th class="p-3">Kode Plafon</th><th class="p-3">Customer</th><th class="p-3">Sebelum</th><th class="p-3">Sesudah</th></tr></thead>
            <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
              <tr v-for="row in preview.changes" :key="row.id">
                <td class="p-3">{{ row.kode }}</td><td class="p-3">{{ row.customer }}</td>
                <td class="p-3">{{ scheduleText(row.before) }}</td><td class="p-3">{{ scheduleText(row.after) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <AppModal :open="Boolean(editRow)" title="Edit Jadwal Call Plan" :description="[editRow?.customer, editRow?.principal, editRow?.sales].filter(Boolean).join(' · ')" @close="!saving && (editRow = null)">
      <form v-if="editRow" id="call-plan-edit" class="grid gap-4 sm:grid-cols-2" @submit.prevent="saveEdit">
        <p v-if="editRow.source_rules" class="text-sm text-slate-500 sm:col-span-2">{{ editRow.schedule_description }}. Status aktif dapat diubah; aturan gabungan sumber tetap dipertahankan.</p>
        <div v-for="(label, key) in fields" :key="key">
          <label :for="'call-plan-' + key" class="block text-sm font-semibold">{{ label }}</label>
          <select :id="'call-plan-' + key" v-model="editRow[key]" class="field mt-1 w-full" :disabled="saving || (editRow.source_rules && key !== 'id_status')" :required="key === 'id_status' || key === 'id_tipe_kunjungan'">
            <option v-if="key === 'id_hari' || key === 'id_minggu'" :value="null">—</option>
            <option v-for="(name, index) in options[key]" :key="name" :value="index + (key === 'id_status' ? 0 : 1)">{{ name }}</option>
          </select>
        </div>
        <p v-if="editError" class="text-sm text-rose-600 sm:col-span-2" role="alert">{{ editError }}</p>
      </form>
      <template #footer>
        <div class="flex justify-end gap-2">
          <button type="button" class="btn-secondary" :disabled="saving" @click="editRow = null">Batal</button>
          <button type="submit" form="call-plan-edit" class="btn-primary" :disabled="!canUpdate || saving">{{ saving ? 'Menyimpan…' : 'Simpan' }}</button>
        </div>
      </template>
    </AppModal>
  </div>
</template>
