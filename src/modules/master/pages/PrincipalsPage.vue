<script setup>
import { scopeBranchMasterRows } from '@/utils/businessFilterScope';

import { computed, onMounted, reactive, ref, watch } from 'vue';
import MasterCleanupModal from '../components/MasterCleanupModal.vue';
const cleanupOpen = ref(false);
import {
  createPrincipal,
  getBranches,
  getCompanies,
  getPrincipals,
  getPrincipalCoaTemplate,
  getPrincipalCoaAccounts,
  getRegionsLevel1,
  getRegionsLevel2,
  getRegionsLevel3,
  getRegionsLevel4,
  updatePrincipal
} from '@/api/master';
import { useRemoteCollection } from '@/composables/useRemoteCollection';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { getLoginBranchId, getRowBranchIds, getRowCompanyId, getRowCompanyIds, isSuperUser, parseScopeIds, scopeRowsByLoginBranch } from '@/utils/accessScope';
import { useAuthStore } from '@/stores/auth';
import AppFilterBar from '@/shared/components/AppFilterBar.vue';
import AppFormField from '@/shared/components/AppFormField.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import PrincipalCoaTemplate from '../components/PrincipalCoaTemplate.vue';

const authStore = useAuthStore();
const permissionResource = 'm.master-data.pc';
const canCreatePrincipal = computed(() => authStore.canCreate(permissionResource));
const canUpdatePrincipal = computed(() => authStore.canUpdate(permissionResource));
const canDeletePrincipal = computed(() => authStore.canDelete(permissionResource));
const canEditPrincipal = computed(() => canUpdatePrincipal.value || canDeletePrincipal.value);
const canSavePrincipal = computed(() => mode.value === 'create' ? canCreatePrincipal.value : canUpdatePrincipal.value);
const filters = reactive({ search: '', aktif: 'true' });
const { items, loading, load, error } = useRemoteCollection(() => getPrincipals());
const companies = ref([]);
const branches = ref([]);
const wilayah1Rows = ref([]);
const wilayah2Rows = ref([]);
const wilayah3Rows = ref([]);
const wilayah4Rows = ref([]);
const modalOpen = ref(false);
const mode = ref('create');
const selectedRow = ref(null);
const hydratingForm = ref(false);
const feedback = ref('');
const cleanupFeedback = ref('');
const actionError = ref('');
const saving = ref(false);
const coaConfigOpen = ref(false);
let returnToPrincipal = false;
function openCoaConfig() {
  returnToPrincipal = modalOpen.value;
  modalOpen.value = false;
  coaConfigOpen.value = true;
}
function closeCoaConfig() {
  coaConfigOpen.value = false;
  if (returnToPrincipal) modalOpen.value = true;
  returnToPrincipal = false;
}
const coaLoading = ref(false), coaError = ref(''), coaTemplates = ref([]), coaAccounts = ref([]);
let coaRequest = 0;
const canConfigureCoa = computed(() => ['finance.coa.update', 'finance.accounting-config.update', 'm.finance.ca.update'].some(p => authStore.hasPermission(p)));
const coaCompanyIds = computed(() => [...new Set([...parseScopeIds(form.id_perusahaan_list), ...parseScopeIds(form.id_perusahaan)])].sort());
const coaReady = computed(() => !coaLoading.value && !coaError.value && coaTemplates.value.length === coaCompanyIds.value.length && coaTemplates.value.length > 0 && coaTemplates.value.every(t => t.ready));

async function loadCoa() {
  const current = ++coaRequest;
  coaTemplates.value = []; coaAccounts.value = []; coaError.value = '';
  coaLoading.value = modalOpen.value;
  if (!modalOpen.value) return;
  try {
    if (mode.value === 'create') {
      const result = await Promise.all(coaCompanyIds.value.map(id => getPrincipalCoaTemplate(id)));
      if (current === coaRequest) coaTemplates.value = result.map(r => r.data);
    } else {
      const result = await getPrincipalCoaAccounts(selectedRow.value.id);
      if (current === coaRequest) coaAccounts.value = result.data.data;
    }
  } catch (e) { if (current === coaRequest) coaError.value = normalizeError(e); }
  finally { if (current === coaRequest) coaLoading.value = false; }
}
function companyName(id) { return companyOptions.value.find(c => c.value === String(id))?.label || `Perusahaan #${id}`; }
const loginBranchId = computed(() => getLoginBranchId(authStore.user));
const loginBranch = computed(() => branches.value.find((item) => String(item.id) === String(loginBranchId.value || '')));
const scopedBranchCompanyIds = computed(() => {
  if (isSuperUser(authStore) || !loginBranchId.value) return null;
  return companies.value
    .filter((item) => getRowBranchIds(item).includes(String(loginBranchId.value)) || String(item.id) === String(getRowCompanyId(loginBranch.value)))
    .map((item) => String(item.id));
});
const scopedItems = computed(() =>
  items.value.filter((item) => {
    if (isSuperUser(authStore) || !loginBranch.value) return true;
    const rowCompanyIds = getRowCompanyIds(item);
    return rowCompanyIds.some((id) => scopedBranchCompanyIds.value?.includes(String(id)));
  })
);

const form = reactive({
  kode: '',
  nama: '',
  alamat: '',
  telepon: '',
  npwp: '',
  no_rekening: '',
  pic: '',
  id_cabang_list: [],
  id_perusahaan: '',
  id_perusahaan_list: [],
  id_wilayah1: '',
  id_wilayah2: '',
  id_wilayah3: '',
  id_wilayah4: '',
  aktif: 'true'
});

const companyOptions = computed(() => {
  let rows = companies.value;
  if (!isSuperUser(authStore) && scopedBranchCompanyIds.value?.length) {
    rows = rows.filter((item) => scopedBranchCompanyIds.value.includes(String(item.id)));
  }
  return rows.map((item) => ({
    value: String(item.id),
    label: `${item.kode || '-'} - ${item.nama || 'Perusahaan'}`
  }));
});

const branchOptions = computed(() => {
  const companyIds = coaCompanyIds.value.map(String);
  const allowedBranches = new Set(companies.value
    .filter((company) => companyIds.includes(String(company.id)))
    .flatMap(getRowBranchIds));
  return scopeBranchMasterRows(branches.value, authStore)
    .filter((branch) => !companyIds.length || allowedBranches.has(String(branch.id)) ||
      getRowCompanyIds(branch).some((company) => companyIds.includes(company)))
    .map((item) => ({
    value: String(item.id),
    label: `${item.kode || '-'} - ${item.nama || item.nama_cabang || 'Cabang'}`
    }));
});

const wilayah1Options = computed(() =>
  wilayah1Rows.value.map((item) => ({
    value: String(item.id),
    label: item.nama || `Wilayah ${item.id}`
  }))
);

const wilayah2Options = computed(() =>
  wilayah2Rows.value.map((item) => ({
    value: String(item.id),
    label: item.nama || `Wilayah ${item.id}`
  }))
);

const wilayah3Options = computed(() =>
  wilayah3Rows.value.map((item) => ({
    value: String(item.id),
    label: item.nama || `Wilayah ${item.id}`
  }))
);

const wilayah4Options = computed(() =>
  wilayah4Rows.value.map((item) => ({
    value: String(item.id),
    label: item.nama || `Wilayah ${item.id}`
  }))
);

const filteredItems = computed(() => {
  const query = filters.search.trim().toLowerCase();
  return scopedItems.value.filter((item) => {
    const statusMatch = !filters.aktif || String(isPrincipalActive(item)) === filters.aktif;
    const queryMatch = !query || [item.nama_principal, item.nama, item.kode, item.nama_perusahaan, item.pic]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query));

    return statusMatch && queryMatch;
  });
});

const columns = [
  { key: 'kode', label: 'Kode' },
  { key: 'nama', label: 'Principal', render: (row) => row.nama_principal || row.nama || '-' },
  { key: 'nama_perusahaan', label: 'Perusahaan Utama' },
  { key: 'nama_perusahaan_list', label: 'Boleh Dipakai', render: (row) => row.nama_perusahaan_list || row.nama_perusahaan || '-' },
  { key: 'pic', label: 'PIC' },
  { key: 'telepon', label: 'Telepon' },
  { key: 'aktif_label', label: 'Status', render: (row) => (isPrincipalActive(row) ? 'Aktif' : 'Nonaktif') }
];

const filterFields = computed(() => [
  { key: 'search', label: 'Cari principal', placeholder: 'Nama, kode, perusahaan, atau PIC' },
  {
    key: 'aktif',
    label: 'Status',
    type: 'select',
    options: [
      { value: 'true', label: 'Aktif' },
      { value: 'false', label: 'Nonaktif' }
    ]
  }
]);

function isPrincipalActive(row) {
  if (row?.aktif === undefined || row?.aktif === null || row?.aktif === '') return true;
  if (typeof row.aktif === 'boolean') return row.aktif;
  return !['false', '0', 'nonaktif', 'inactive'].includes(String(row.aktif).toLowerCase());
}

function resetForm() {
  Object.assign(form, {
    kode: '',
    nama: '',
    alamat: '',
    telepon: '',
    npwp: '',
    no_rekening: '',
    pic: '',
    id_cabang_list: [],
    id_perusahaan: '',
    id_perusahaan_list: [],
    id_wilayah1: '',
    id_wilayah2: '',
    id_wilayah3: '',
    id_wilayah4: '',
    aktif: 'true'
  });
  wilayah2Rows.value = [];
  wilayah3Rows.value = [];
  wilayah4Rows.value = [];
  if (!isSuperUser(authStore) && loginBranchId.value) {
    form.id_cabang_list = [String(loginBranchId.value)];
  }
}

function buildPayload() {
  const payload = {};
  const companyIds = new Set(parseScopeIds(form.id_perusahaan_list));
  if (form.id_perusahaan) companyIds.add(String(form.id_perusahaan));

  Object.entries(form).forEach(([key, value]) => {
    if (key === 'id_cabang_list' || key === 'id_perusahaan_list') return;
    if (value !== '') payload[key] = value;
  });
  payload.id_perusahaan_list = Array.from(companyIds).join(',');
  payload.id_cabang_list = parseScopeIds(form.id_cabang_list).join(',');
  if (mode.value === 'edit') {
    const previous = selectedRow.value;
    const sameCompany = String(form.id_perusahaan || '') === String(previous?.id_perusahaan || '');
    const sameCompanies = parseScopeIds(previous?.id_perusahaan_list, previous?.id_perusahaan).sort().join(',')
      === [...companyIds].sort().join(',');
    const sameBranches = parseScopeIds(previous?.id_cabang_list).sort().join(',')
      === parseScopeIds(form.id_cabang_list).sort().join(',');
    if (sameCompany && sameCompanies && sameBranches) {
      delete payload.id_perusahaan;
      delete payload.id_perusahaan_list;
      delete payload.id_cabang_list;
    }
  }
  return payload;
}

async function loadCompanies() {
  const [companiesResponse, branchResponse, wilayah1Response] = await Promise.all([getCompanies(), getBranches(), getRegionsLevel1()]);
  companies.value = normalizeList(unwrapResponse(companiesResponse));
  branches.value = normalizeList(unwrapResponse(branchResponse));
  wilayah1Rows.value = normalizeList(unwrapResponse(wilayah1Response));
  if (!isSuperUser(authStore) && loginBranchId.value) {
    form.id_cabang_list = [String(loginBranchId.value)];
  }
}

async function loadWilayah2(id, preserveValue = false) {
  if (!id) {
    wilayah2Rows.value = [];
    wilayah3Rows.value = [];
    wilayah4Rows.value = [];
    form.id_wilayah2 = '';
    form.id_wilayah3 = '';
    form.id_wilayah4 = '';
    return;
  }

  const response = await getRegionsLevel2(id);
  wilayah2Rows.value = normalizeList(unwrapResponse(response));
  if (!preserveValue) {
    form.id_wilayah2 = '';
    form.id_wilayah3 = '';
    form.id_wilayah4 = '';
    wilayah3Rows.value = [];
    wilayah4Rows.value = [];
  }
}

async function loadWilayah3(id, preserveValue = false) {
  if (!id) {
    wilayah3Rows.value = [];
    wilayah4Rows.value = [];
    form.id_wilayah3 = '';
    form.id_wilayah4 = '';
    return;
  }

  const response = await getRegionsLevel3(id);
  wilayah3Rows.value = normalizeList(unwrapResponse(response));
  if (!preserveValue) {
    form.id_wilayah3 = '';
    form.id_wilayah4 = '';
    wilayah4Rows.value = [];
  }
}

async function loadWilayah4(id, preserveValue = false) {
  if (!id) {
    wilayah4Rows.value = [];
    form.id_wilayah4 = '';
    return;
  }

  const response = await getRegionsLevel4(id);
  wilayah4Rows.value = normalizeList(unwrapResponse(response));
  if (!preserveValue) {
    form.id_wilayah4 = '';
  }
}

watch(
  () => form.id_wilayah1,
  async (value, previousValue) => {
    if (hydratingForm.value) return;
    if (value !== previousValue) {
      await loadWilayah2(value);
    }
  }
);

watch(
  () => form.id_wilayah2,
  async (value, previousValue) => {
    if (hydratingForm.value) return;
    if (value !== previousValue) {
      await loadWilayah3(value);
    }
  }
);

watch(
  () => form.id_wilayah3,
  async (value, previousValue) => {
    if (hydratingForm.value) return;
    if (value !== previousValue) {
      await loadWilayah4(value);
    }
  }
);

function submit() {
  load();
}

function reset() {
  filters.search = '';
  filters.aktif = 'true';
}

function openCreate() {
  if (!canCreatePrincipal.value) return;
  mode.value = 'create';
  selectedRow.value = null;
  resetForm();
  feedback.value = '';
  actionError.value = '';
  modalOpen.value = true;
}

async function openEdit(row) {
  if (!canEditPrincipal.value) return;
  mode.value = 'edit';
  selectedRow.value = row;
  hydratingForm.value = true;
  try {
    Object.assign(form, {
      kode: row?.kode || '',
      nama: row?.nama || row?.nama_principal || '',
      alamat: row?.alamat || '',
      telepon: row?.telepon || '',
      npwp: row?.npwp || '',
      no_rekening: row?.no_rekening || '',
      pic: row?.pic || '',
      id_perusahaan: row?.id_perusahaan ? String(row.id_perusahaan) : '',
      id_perusahaan_list: parseScopeIds(row?.id_perusahaan_list || row?.id_perusahaan),
      id_cabang_list: parseScopeIds(row?.id_cabang_list),
      id_wilayah1: row?.id_wilayah1 ? String(row.id_wilayah1) : '',
      id_wilayah2: row?.id_wilayah2 ? String(row.id_wilayah2) : '',
      id_wilayah3: row?.id_wilayah3 ? String(row.id_wilayah3) : '',
      id_wilayah4: row?.id_wilayah4 ? String(row.id_wilayah4) : '',
      aktif: String(isPrincipalActive(row))
    });
    await loadWilayah2(form.id_wilayah1, true);
    await loadWilayah3(form.id_wilayah2, true);
    await loadWilayah4(form.id_wilayah3, true);
  } finally {
    hydratingForm.value = false;
  }
  feedback.value = '';
  actionError.value = '';
  modalOpen.value = true;
}

function closeModal() {
  modalOpen.value = false;
}

async function save() {
  if (!canSavePrincipal.value) return;
  if (saving.value) return;
  if (mode.value === 'create' && !coaReady.value) {
    actionError.value = 'Lengkapi seluruh pemetaan COA untuk perusahaan yang dipilih terlebih dahulu.';
    return;
  }
  const needsBranch = mode.value === 'create' || parseScopeIds(selectedRow.value?.id_cabang_list).length;
  if (needsBranch && !parseScopeIds(form.id_cabang_list).length) {
    actionError.value = 'Pilih minimal satu cabang principal.';
    return;
  }
  if (!form.nama.trim()) {
    actionError.value = 'Nama principal wajib diisi.';
    return;
  }

  saving.value = true;
  feedback.value = '';
  actionError.value = '';
  try {
    if (mode.value === 'create') {
      const response = await createPrincipal(buildPayload());
      feedback.value = `Principal berhasil ditambahkan beserta ${response.data.coa_created} akun COA.`;
      resetForm();
    } else {
      const { data } = await updatePrincipal(selectedRow.value?.id, buildPayload());
      feedback.value = data?.coa_updated || data?.coa_scope_updated || data?.coa_reactivated
        ? 'Principal dan akun COA terkait berhasil diperbarui.'
        : 'Principal berhasil diperbarui.';
      await loadCoa();
    }
    await load();
  } catch (err) {
    actionError.value = normalizeError(err, 'Data principal belum berhasil disimpan.');
  } finally {
    saving.value = false;
  }
}

async function remove() {
  if (!canDeletePrincipal.value) return;
  const id = selectedRow.value?.id;
  if (!id) {
    actionError.value = 'ID master tidak terbaca. Muat ulang daftar sebelum menghapus.';
    return;
  }
  cleanupOpen.value = true;
}

async function afterCleanup(result) {
  cleanupOpen.value = false;
  modalOpen.value = false;
  const message = result.impact?.action === 'deactivate'
    ? 'Principal dan akun COA terkait berhasil dinonaktifkan.'
    : 'Principal berhasil dihapus.';
  cleanupFeedback.value = `${message} ID cadangan ${result.backup_id}.`;
  await load();
}

onMounted(async () => {
  await Promise.all([submit(), loadCompanies()]);
});


watch(
  () => form.id_perusahaan,
  (value) => {
    if (value && !parseScopeIds(form.id_perusahaan_list).includes(String(value))) {
      form.id_perusahaan_list = [...parseScopeIds(form.id_perusahaan_list), String(value)];
    }
  }
);
watch(coaCompanyIds, () => {
  if (hydratingForm.value || !modalOpen.value || !companies.value.length || !branches.value.length) return;
  const allowed = new Set(branchOptions.value.map((branch) => branch.value));
  form.id_cabang_list = parseScopeIds(form.id_cabang_list).filter((branch) => allowed.has(branch));
});
watch([modalOpen, mode, coaCompanyIds], loadCoa);
</script>

<template>
  <div class="space-y-4">
    <PageHeader title="Master Principal">
      <button v-if="canConfigureCoa" class="rounded-xl border px-4 py-2 text-sm" @click="openCoaConfig">Pemetaan COA Principal</button>
      <button v-if="canCreatePrincipal" class="rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700" @click="openCreate">
        Tambah Principal
      </button>
    </PageHeader>

    <AppFilterBar
      :model-value="filters"
      :fields="filterFields"
      @update:model-value="Object.assign(filters, $event)"
      @submit="submit"
      @reset="reset"
    />

    <section v-if="error" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{{ error }}</section>

    <p v-if="cleanupFeedback" role="status" class="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">{{ cleanupFeedback }}</p>
    <AppTable :rows="filteredItems" :columns="columns" :loading="loading" :clickable-rows="canEditPrincipal" empty-message="Belum ada principal yang bisa ditampilkan." @row-click="openEdit" />

    <AppModal :open="modalOpen" :title="mode === 'create' ? 'Tambah Principal' : 'Edit Principal'" panel-class="max-w-4xl" @close="closeModal">
      <div class="space-y-4">
        <div class="grid gap-4 md:grid-cols-2">
          <AppFormField v-model="form.kode" label="Kode Principal" :disabled="!canSavePrincipal" />
          <AppFormField v-model="form.nama" label="Nama Principal" :disabled="!canSavePrincipal" />
          <AppFormField v-model="form.alamat" label="Alamat" :disabled="!canSavePrincipal" />
          <AppFormField v-model="form.telepon" label="Telepon" :disabled="!canSavePrincipal" />
          <AppFormField v-model="form.npwp" label="NPWP" :disabled="!canSavePrincipal" />
          <AppFormField v-model="form.no_rekening" label="No Rekening" :disabled="!canSavePrincipal" />
          <AppFormField v-model="form.pic" label="PIC" :disabled="!canSavePrincipal" />
          <label class="block">
            <span class="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Status</span>
            <select
              v-model="form.aktif"
              :disabled="!canSavePrincipal"
              class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-brand-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="true">Aktif</option>
              <option value="false">Nonaktif</option>
            </select>
          </label>
          <AppSearchSelect v-model="form.id_cabang_list" label="Cabang Principal" placeholder="Pilih satu atau lebih cabang" :options="branchOptions" :disabled="!canSavePrincipal" multiple empty-text="Cabang belum tersedia." />
          <AppSearchSelect v-model="form.id_perusahaan" label="Perusahaan Utama" placeholder="Pilih perusahaan utama" :options="companyOptions" :disabled="!canSavePrincipal" empty-text="Perusahaan belum tersedia." />
          <AppSearchSelect v-model="form.id_perusahaan_list" label="Boleh Dipakai Perusahaan" placeholder="Pilih perusahaan pemakai" :options="companyOptions" :disabled="!canSavePrincipal" multiple empty-text="Perusahaan belum tersedia." />
          <AppSearchSelect v-model="form.id_wilayah1" label="Wilayah 1 = Provinsi" placeholder="Pilih provinsi" :options="wilayah1Options" :disabled="!canSavePrincipal" empty-text="Provinsi belum tersedia." />
          <AppSearchSelect v-model="form.id_wilayah2" label="Wilayah 2 = Kota/Kabupaten" placeholder="Pilih kota/kabupaten" :options="wilayah2Options" :disabled="!canSavePrincipal" empty-text="Pilih provinsi dahulu." />
          <AppSearchSelect v-model="form.id_wilayah3" label="Wilayah 3 = Kecamatan" placeholder="Pilih kecamatan" :options="wilayah3Options" :disabled="!canSavePrincipal" empty-text="Pilih kota/kabupaten dahulu." />
          <AppSearchSelect v-model="form.id_wilayah4" label="Wilayah 4 = Kelurahan/Desa" placeholder="Pilih kelurahan/desa" :options="wilayah4Options" :disabled="!canSavePrincipal" empty-text="Pilih kecamatan dahulu." />
        </div>

        <section class="space-y-3 rounded-xl border border-slate-400/30 p-4">
          <h3 class="font-semibold">COA Principal Otomatis</h3>
          <p v-if="coaLoading" role="status">Memuat akun dan pemetaan…</p>
          <template v-else-if="mode === 'create'">
            <p class="text-sm">Akun sesuai seluruh jenis pemetaan per perusahaan akan dibuat saat principal disimpan, dengan saldo nol dan cakupan cabang sesuai pilihan.</p>
            <p v-if="!coaCompanyIds.length" class="text-sm">Pilih perusahaan terlebih dahulu.</p>
            <p v-for="item in coaTemplates" :key="item.id_perusahaan" class="text-sm">{{ companyName(item.id_perusahaan) }}: <strong :class="item.ready ? 'text-emerald-600' : 'text-amber-500'">{{ item.ready ? `${item.roles.length} pemetaan siap` : 'Pemetaan belum lengkap / akun induk tidak aktif' }}</strong></p>
            <p v-for="item in coaTemplates.filter(t => t.principal_vat_enabled)" :key="`ppn-${item.id_perusahaan}`" class="text-sm">Termasuk satu child PPN khusus principal ini untuk pembelian, penjualan, pembayaran, dan retur; bukan dua akun PPN Masukan/Keluaran.</p>
            <button class="text-sm underline" @click="loadCoa">Periksa ulang pemetaan</button>
            <button v-if="canConfigureCoa" class="ml-4 text-sm underline" @click="openCoaConfig">Atur pemetaan</button>
          </template>
          <template v-else>
            <div v-if="coaAccounts.length" class="overflow-x-auto"><table class="w-full text-left text-sm"><thead><tr><th class="p-2">Perusahaan</th><th class="p-2">Jenis</th><th class="p-2">Nomor / Nama COA</th></tr></thead><tbody><tr v-for="a in coaAccounts" :key="a.id_coa"><td class="p-2">{{ a.nama_perusahaan }}</td><td class="p-2">{{ a.label }}</td><td class="p-2">{{ a.nomor_akun }} — {{ a.nama_akun }} <span v-if="!a.is_active || a.is_deleted">(Nonaktif)</span></td></tr></tbody></table></div>
            <p v-else class="text-sm">Belum ada COA otomatis untuk principal lama ini. Akun historis tidak dibuat ulang.</p>
            <p v-if="coaAccounts.length" class="text-sm">Nama dan cakupan mengikuti pengaturan Principal. Akun perusahaan yang dikeluarkan menjadi nonaktif dan riwayat jurnalnya tetap tersedia.</p>
          </template>
          <p v-if="coaError" role="alert" class="text-rose-500">{{ coaError }}</p>
        </section>

        <div v-if="feedback" class="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{{ feedback }}</div>
        <div v-if="actionError" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{{ actionError }}</div>

        <div class="flex flex-wrap gap-2">
          <button v-if="canSavePrincipal" class="rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50" :disabled="saving || (mode === 'create' && !coaReady)" @click="save">
            {{ saving ? 'Menyimpan...' : mode === 'create' ? 'Simpan' : 'Update' }}
          </button>
          <button v-if="mode === 'edit' && canDeletePrincipal" class="rounded-xl border border-rose-200 px-4 py-2 text-sm font-medium text-rose-700" :disabled="saving" @click="remove">
            Hapus
          </button>
        </div>
      </div>
    </AppModal>
    <AppModal :open="coaConfigOpen" title="Pemetaan COA Principal" panel-class="max-w-4xl" @close="closeCoaConfig">
      <PrincipalCoaTemplate v-if="coaConfigOpen" :company-options="companyOptions" :principals="scopedItems" :initial-company="String(form.id_perusahaan || '')" @saved="loadCoa" />
    </AppModal>
    <MasterCleanupModal :open="cleanupOpen" kind="principal" :id="selectedRow?.id" @close="cleanupOpen = false" @deleted="afterCleanup" />
  </div>
</template>
