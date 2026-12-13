<script setup>
import { scopeBranchMasterRows } from '@/utils/businessFilterScope';

import { computed, onMounted, reactive, ref, watch } from 'vue';
import MasterCleanupModal from '../components/MasterCleanupModal.vue';
const cleanupOpen = ref(false);
import {
  getBranches,
  getCompanies,
  getPrincipals,
  getRegionsLevel1,
  getRegionsLevel2,
  getSales,
  getSalesDetails,
  getSalesPrincipalAssignments,
  getSalesTypes,
} from '@/api/master';
import { createSalesProfile, updateSalesProfile, getAvailableSalesUsers } from '@/api/salesOnboarding';
import { useRemoteCollection } from '@/composables/useRemoteCollection';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { getLoginBranchId, getLoginCompanyId, getLoginCompanyIds, getRowBranchIds, getRowCompanyIds, isSuperUser, scopeRowsByLoginBranch } from '@/utils/accessScope';
import { branchInCompanies, salesScopePayload, scopeIds } from '../utils/salesScope';
import { useAuthStore } from '@/stores/auth';
import AppFilterBar from '@/shared/components/AppFilterBar.vue';
import AppFormField from '@/shared/components/AppFormField.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { hasMenuAction } from '@/utils/permissionAccess';

const authStore = useAuthStore();
const canCreateSales = computed(() => hasMenuAction(authStore, 'm.master-data.sl', 'create', 'master.sales'));
const canUpdateSales = computed(() => hasMenuAction(authStore, 'm.master-data.sl', 'update', 'master.sales'));
const canDeleteSales = computed(() => hasMenuAction(authStore, 'm.master-data.sl', 'delete', 'master.sales'));
const canCreateUser = computed(() => hasMenuAction(authStore, 'm.master-data.us', 'create', 'master.users'));
const canViewUsers = computed(() => hasMenuAction(authStore, 'm.master-data.us', 'view', 'master.users'));
const canLinkExistingUser = computed(() => canCreateSales.value && canViewUsers.value);
const canOpenCreate = computed(() => canCreateSales.value && (canCreateUser.value || canLinkExistingUser.value));
const canSaveSales = computed(() => mode.value === 'create'
  ? canCreateSales.value && (useExistingUser.value ? canLinkExistingUser.value : canCreateUser.value)
  : canUpdateSales.value);
const filters = reactive({ search: '', status: 'active', branch: '' });
const { items, loading, load, error } = useRemoteCollection(() => getSales({ status: 'all' }));
const companies = ref([]);
const branches = ref([]);
const principals = ref([]);
const salesTypes = ref([]);
const users = ref([]);
const wilayah1Rows = ref([]);
const wilayah2Rows = ref([]);
const modalOpen = ref(false);
const mode = ref('create');
const selectedRow = ref(null);
const feedback = ref('');
const actionError = ref('');
const saving = ref(false);
const useExistingUser = ref(false);
const profileReady = ref(false);
const requestKey = ref(crypto.randomUUID());
const detailRow = ref(null);
const salesDetailRows = ref([]);
const assignmentRows = ref([]);
const assignmentPrincipalIds = ref([]);
const assignmentPrincipalToAdd = ref('');
const loginBranchId = computed(() => getLoginBranchId(authStore.user));
const loginCompanyId = computed(() => getLoginCompanyId(authStore.user));
const scopedItems = computed(() => scopeRowsByLoginBranch(items.value, authStore));
const scopedBranches = computed(() => scopeBranchMasterRows(branches.value, authStore));
const scopedCompanies = computed(() => {
  const loginIds = getLoginCompanyIds(authStore.user);
  const companyIds = new Set(loginIds.length ? loginIds : scopedBranches.value.flatMap(getRowCompanyIds));

  if (isSuperUser(authStore) || !companyIds.size) {
    return companies.value;
  }

  return companies.value.filter((item) => companyIds.has(String(item.id)));
});

const form = reactive({
  company_ids: [],
  branch_ids: [],
  id_perusahaan: '',
  id_user: '',
  nama: '',
  nik: '',
  tanggal_lahir: '',
  username: '',
  password: '',
  email: '',
  alamat: '',
  telepon: '',
  id_cabang: '',
  id_principal: '',
  id_wilayah1: '',
  id_wilayah2: '',
  id_tipe: '',
  plafon_limit: '',
  is_active: true,
  kode_sales: ''
});

const existingSalesUserIds = computed(() =>
  new Set(
    items.value
      .map((item) => String(item.id_user || item.id || ''))
      .filter(Boolean)
  )
);

const companyOptions = computed(() =>
  scopedCompanies.value
    .map((item) => ({
      value: String(item.id),
      label: item.nama || item.nama_perusahaan || `Perusahaan ${item.id}`
    }))
);

const branchOptions = computed(() =>
  scopedBranches.value
    .filter(item => branchInCompanies(item, companies.value, form.company_ids))
    .map((item) => ({
    value: String(item.id),
    label: `${item.kode || '-'} - ${item.nama || item.nama_cabang || 'Cabang'}`
    }))
);

const principalOptions = computed(() =>
  principals.value
    .filter(item => scopedBranches.value.some(branch => form.branch_ids.includes(String(branch.id)) && (!getRowBranchIds(item).length || getRowBranchIds(item).includes(String(branch.id))) && branchInCompanies(branch, companies.value, form.company_ids.filter(id => getRowCompanyIds(item).includes(String(id))))))
    .map((item) => ({
    value: String(item.id),
    label: `${item.kode || '-'} - ${item.nama || item.nama_principal || 'Principal'}`
    }))
);

const salesTypeOptions = computed(() =>
  salesTypes.value.map((item) => ({
    value: String(item.id),
    label: item.nama || `Tipe ${item.id}`
  }))
);

const salesUserOptions = computed(() =>
  users.value
    .filter((item) => {
      const alreadyUsedByOtherSales = existingSalesUserIds.value.has(String(item.id)) && String(item.id) !== String(form.id_user || '');
      return !alreadyUsedByOtherSales;
    })
    .map((item) => ({
      value: String(item.id),
      label: `${item.nama || 'User Sales'}${item.username ? ` - ${item.username}` : ''} | ${item.nama_perusahaan_list || item.nama_perusahaan || '-'} | ${item.nama_cabang_list || item.nama_cabang || '-'}`
    }))
);

const selectedSalesUser = computed(() =>
  users.value.find((item) => String(item.id) === String(form.id_user || ''))
);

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

const principalMap = computed(() =>
  principals.value.reduce((acc, item) => {
    acc[String(item.id)] = `${item.kode || '-'} - ${item.nama || item.nama_principal || 'Principal'}`;
    return acc;
  }, {})
);

const selectedAssignmentLabels = computed(() =>
  assignmentPrincipalIds.value.map((id) => ({
    id,
    label: principalMap.value[String(id)] || `Principal ${id}`
  }))
);

const listBranchOptions = computed(() => scopedBranches.value.map(branch => ({
  value: String(branch.id), label: branch.nama || branch.kode
})));

const filteredItems = computed(() => {
  const query = filters.search.trim().toLowerCase();
  const rows = scopedItems.value.filter((item) => (!filters.branch || getRowBranchIds(item).includes(filters.branch)) &&
    (filters.status === 'all' || (filters.status === 'inactive' ? item.is_active === false : item.is_active !== false)));
  if (!query) return rows;
  return rows.filter((item) =>
    [item.nama_sales, item.nama, item.kode_sales, item.username, item.nama_principal, item.nama_cabang_list, item.nama_cabang, item.nama_perusahaan_list, item.nama_perusahaan, item.tipe, item.nik]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query))
  );
});

const columns = [
  { key: 'login_ready', label: 'Akun login', render: row => row.login_ready === false ? 'Belum dibuat' : 'Sudah tersedia' },
  { key: 'nama', label: 'Sales', render: (row) => row.nama_sales || row.nama || '-' },
  { key: 'kode_sales', label: 'Kode Sales' },
  { key: 'nama_principal', label: 'Principal' },
  { key: 'nama_perusahaan', label: 'Perusahaan', render: row => row.nama_perusahaan_list || row.nama_perusahaan || '-' },
  { key: 'nama_cabang', label: 'Cabang', render: row => row.nama_cabang_list || row.nama_cabang || '-' },
  { key: 'tipe', label: 'Tipe' },
  { key: 'is_active', label: 'Status', render: (row) => row.is_active === false ? 'Nonaktif' : 'Aktif' }
];

function getPrimarySalesId(row = {}) {
  return row?.id_sales || row?.sales_id || row?.id_user_sales || '';
}

function getPrimaryUserId(row = {}) {
  return row?.id_user || row?.user_id || row?.id || '';
}

function resetForm() {
  Object.assign(form, {
    company_ids: [],
    branch_ids: [],
    id_perusahaan: '',
    id_user: '',
    nama: '',
    nik: '',
    tanggal_lahir: '',
    username: '',
    password: '',
    email: '',
    alamat: '',
    telepon: '',
    id_cabang: '',
    id_principal: '',
    id_wilayah1: '',
    id_wilayah2: '',
    id_tipe: '',
    plafon_limit: '',
    is_active: true,
    kode_sales: ''
  });
  requestKey.value = crypto.randomUUID();
  useExistingUser.value = false;
  profileReady.value = false;
  detailRow.value = null;
  salesDetailRows.value = [];
  assignmentRows.value = [];
  assignmentPrincipalIds.value = [];
  assignmentPrincipalToAdd.value = '';
  wilayah2Rows.value = [];
  if (!form.company_ids.length && !form.branch_ids.length) applyLoginBranchDefault();
}

async function loadOptions() {
  const [companyResponse, branchResponse, principalResponse, salesTypeResponse, wilayah1Response, userResponse] = await Promise.all([
    getCompanies(),
    getBranches(),
    getPrincipals(),
    getSalesTypes(),
    getRegionsLevel1(),
    canLinkExistingUser.value ? getAvailableSalesUsers().catch(() => null) : Promise.resolve(null)
  ]);
  companies.value = normalizeList(unwrapResponse(companyResponse));
  branches.value = normalizeList(unwrapResponse(branchResponse));
  principals.value = normalizeList(unwrapResponse(principalResponse));
  salesTypes.value = normalizeList(unwrapResponse(salesTypeResponse));
  wilayah1Rows.value = normalizeList(unwrapResponse(wilayah1Response));
  users.value = scopeRowsByLoginBranch(normalizeList(unwrapResponse(userResponse)), authStore);
  if (!form.company_ids.length && !form.branch_ids.length) applyLoginBranchDefault();
}

function applyLoginBranchDefault() {
  if (!isSuperUser(authStore) && loginBranchId.value) {
    form.id_cabang = String(loginBranchId.value);
    form.id_perusahaan = String(loginCompanyId.value || '');
    form.company_ids = form.id_perusahaan ? [form.id_perusahaan] : [];
    form.branch_ids = [form.id_cabang];
  }
}

watch(
  () => [form.company_ids, form.branch_ids],
  () => {
    if (form.id_principal && !principalOptions.value.some((item) => item.value === String(form.id_principal))) {
      form.id_principal = '';
    }
    assignmentPrincipalIds.value = assignmentPrincipalIds.value.filter((id) =>
      principalOptions.value.some((item) => item.value === String(id))
    );
    if (assignmentPrincipalToAdd.value && !principalOptions.value.some((item) => item.value === String(assignmentPrincipalToAdd.value))) {
      assignmentPrincipalToAdd.value = '';
    }
  },
  { deep: true }
);

watch(
  () => form.company_ids,
  () => {
    const allowedBranches = new Set(branchOptions.value.map(item => item.value));
    form.branch_ids = form.branch_ids.filter(id => allowedBranches.has(String(id)));
  },
  { deep: true }
);

async function loadWilayah2(id, preserveValue = false) {
  if (!id) {
    wilayah2Rows.value = [];
    form.id_wilayah2 = '';
    return;
  }
  const response = await getRegionsLevel2(id);
  wilayah2Rows.value = normalizeList(unwrapResponse(response));
  if (!preserveValue) {
    form.id_wilayah2 = '';
  }
}

watch(
  () => form.id_wilayah1,
  async (value, previousValue) => {
    if (value !== previousValue) {
      await loadWilayah2(value);
    }
  }
);

function submit() {
  load();
}

function reset() {
  filters.search = '';
  filters.status = 'active';
  filters.branch = '';
}

function applyUserToForm(user) {
  if (!user) return;

  form.nama = user.nama || '';
  form.nik = user.nik || '';
  form.tanggal_lahir = String(user.tanggal_lahir || '').slice(0,10);
  form.username = user.username || '';
  form.email = user.email || '';
  form.alamat = user.alamat || '';
  form.telepon = user.telepon || '';

  if (user.id_cabang) {
    form.id_cabang = String(user.id_cabang);
  }

  if (user.id_perusahaan) {
    form.id_perusahaan = String(user.id_perusahaan);
  }
  form.company_ids = scopeIds(getRowCompanyIds(user));
  form.branch_ids = scopeIds(getRowBranchIds(user));
}

watch(
  () => form.id_user,
  (value) => {
    const user = users.value.find((item) => String(item.id) === String(value || ''));
    if (user) {
      applyUserToForm(user);
    }
  }
);

function openCreate() {
  if (!canOpenCreate.value) return;
  mode.value = 'create';
  selectedRow.value = null;
  resetForm();
  useExistingUser.value = !canCreateUser.value && canLinkExistingUser.value;
  feedback.value = '';
  actionError.value = '';
  modalOpen.value = true;
}

async function openEdit(row) {
  if (!canUpdateSales.value && !canDeleteSales.value) return;
  mode.value = 'edit';
  const salesId = getPrimarySalesId(row);
  if (!salesId) {
    actionError.value = 'ID sales utama tidak terbaca, detail sales tidak dibuka agar data tidak salah.';
    return;
  }

  selectedRow.value = { ...row, id_sales: salesId };
  profileReady.value = row.login_ready !== false;
  useExistingUser.value = false;
  feedback.value = '';
  actionError.value = '';
  Object.assign(form, {
    company_ids: scopeIds(getRowCompanyIds(row)),
    branch_ids: scopeIds(getRowBranchIds(row)),
    id_perusahaan: row?.id_perusahaan ? String(row.id_perusahaan) : '',
    id_user: getPrimaryUserId(row) ? String(getPrimaryUserId(row)) : '',
    nama: row?.nama || row?.nama_sales || '',
    nik: row?.nik || '',
    tanggal_lahir: row?.tanggal_lahir || '',
    username: row?.username || '',
    password: '',
    email: row?.email || '',
    alamat: row?.alamat || '',
    telepon: row?.telepon || '',
    id_cabang: row?.id_cabang ? String(row.id_cabang) : '',
    id_principal: row?.id_principal ? String(row.id_principal) : '',
    id_wilayah1: row?.id_wilayah1 ? String(row.id_wilayah1) : '',
    id_wilayah2: row?.id_wilayah2 ? String(row.id_wilayah2) : '',
    id_tipe: row?.id_tipe ? String(row.id_tipe) : '',
    plafon_limit: row?.plafon_limit || '',
    is_active: row?.is_active !== false,
    kode_sales: ''
  });

  await loadWilayah2(form.id_wilayah1, true);

  try {
    const [detailResponse, assignmentResponse] = await Promise.all([
      getSalesDetails(salesId),
      getSalesPrincipalAssignments(salesId)
    ]);

    salesDetailRows.value = normalizeList(unwrapResponse(detailResponse));
    detailRow.value = salesDetailRows.value[0] || null;
    assignmentRows.value = normalizeList(unwrapResponse(assignmentResponse));
    assignmentPrincipalIds.value = assignmentRows.value
      .map((item) => Number(item.id_principal))
      .filter((item) => Number.isFinite(item));
    form.kode_sales = detailRow.value?.kode_sales || row?.kode_sales || '';
  } catch (err) {
    salesDetailRows.value = [];
    detailRow.value = null;
    assignmentRows.value = [];
    assignmentPrincipalIds.value = [];
    form.kode_sales = row?.kode_sales || '';
    actionError.value = normalizeError(err, 'Detail sales belum bisa dimuat.');
  }

  modalOpen.value = true;
}

function closeModal() {
  modalOpen.value = false;
}

function addAssignmentPrincipal() {
  if (!assignmentPrincipalToAdd.value) {
    return;
  }

  const id = Number(assignmentPrincipalToAdd.value);
  if (!assignmentPrincipalIds.value.includes(id)) {
    assignmentPrincipalIds.value = [...assignmentPrincipalIds.value, id];
  }
  assignmentPrincipalToAdd.value = '';
}

function removeAssignmentPrincipal(id) {
  assignmentPrincipalIds.value = assignmentPrincipalIds.value.filter((item) => item !== id);
}

async function save() {
  if (saving.value) return;
  if (!canSaveSales.value) {
    actionError.value = mode.value === 'create'
      ? 'Hak tambah Sales dan hak User yang sesuai diperlukan untuk menyimpan.'
      : 'Anda tidak memiliki hak untuk mengubah Sales.';
    return;
  }
  saving.value = true;
  feedback.value = '';
  actionError.value = '';
  try {
    const payload = {
      ...salesScopePayload(form, scopedCompanies.value, scopedBranches.value, principals.value),
      id_principal: form.id_principal, id_wilayah1: form.id_wilayah1,
      id_wilayah2: form.id_wilayah2, id_tipe: form.id_tipe,
      is_active: form.is_active, plafon_limit: form.plafon_limit,
      kode_sales: form.kode_sales, principal_ids: assignmentPrincipalIds.value
    };
    if (mode.value === 'create' && useExistingUser.value) {
      if (!form.id_user) throw new Error('Pilih User Sales yang sudah ada.');
      payload.id_user = form.id_user;
    } else if (mode.value === 'create' || !profileReady.value) {
      for (const key of ['nama','nik','tanggal_lahir','email','telepon','alamat']) payload[key] = form[key];
    }
    if (mode.value === 'create') {
      await createSalesProfile({ ...payload, request_key: requestKey.value });
      const linkedExisting = useExistingUser.value;
      resetForm();
      feedback.value = linkedExisting ? 'Sales berhasil disimpan.' : 'Sales berhasil disimpan. Buat akun login di Master User dengan memilih Sales ini.';
    } else {
      const id = getPrimarySalesId(selectedRow.value);
      if (!id) throw new Error('ID Sales tidak tersedia. Muat ulang daftar.');
      await updateSalesProfile(id, payload);
      feedback.value = 'Data Sales berhasil diperbarui.';
    }
    await load();
    await loadOptions();
  } catch (err) {
    actionError.value = normalizeError(err, 'Data Sales belum berhasil disimpan.');
  } finally { saving.value = false; }
}

async function remove() {
  if (!canDeleteSales.value) return;
  const id = getPrimarySalesId(selectedRow.value);
  if (!id) {
    actionError.value = 'ID master tidak terbaca. Muat ulang daftar sebelum menghapus.';
    return;
  }
  cleanupOpen.value = true;
}

async function afterCleanup(result) {
  cleanupOpen.value = false;
  modalOpen.value = false;
  feedback.value = `Data berhasil dihapus. Cadangan: ${result.backup_id}`;
  await load();
}

onMounted(async () => {
  await Promise.all([submit(), loadOptions()]);
});
</script>

<template>
  <div class="space-y-4">
    <PageHeader title="Master Sales" description="Daftarkan Sales dan penugasannya terlebih dahulu. Akun login dibuat setelahnya melalui Master User tanpa mengisi ulang identitas.">
      <button class="rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50" :disabled="!canOpenCreate" @click="openCreate">
        Tambah Sales
      </button>
    </PageHeader>

    <AppFilterBar
      :model-value="filters"
      :fields="[{ key: 'search', label: 'Cari sales', placeholder: 'Nama, kode sales, NIK, user, principal, cabang' }, { key: 'branch', label: 'Cabang', type: 'select', options: listBranchOptions }]"
      @update:model-value="Object.assign(filters, $event)"
      @submit="submit"
      @reset="reset"
    />

    <div class="flex items-center gap-3 text-sm">
      <label for="sales-status">Status sales</label>
      <select id="sales-status" v-model="filters.status" class="rounded-xl border border-slate-200 bg-white px-3 py-2">
        <option value="active">Aktif</option>
        <option value="inactive">Nonaktif</option>
        <option value="all">Semua</option>
      </select>
      <span class="text-slate-500">Sales nonaktif tetap tersimpan untuk riwayat transaksi.</span>
    </div>

    <section v-if="error" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{{ error }}</section>

    <AppTable
      :rows="filteredItems"
      :columns="columns"
      :loading="loading"
      row-key="id_sales"
      :selected-key="selectedRow?.id_sales"
      :clickable-rows="canUpdateSales || canDeleteSales"
      empty-message="Belum ada data sales yang bisa ditampilkan."
      @row-click="openEdit"
    />

    <AppModal :open="modalOpen" :title="mode === 'create' ? 'Tambah Sales' : 'Edit Sales'" panel-class="max-w-5xl" @close="closeModal">
      <div class="space-y-5">
        <section class="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4">
          <p class="text-sm font-semibold text-slate-900">Identitas Sales</p>
          <p class="mt-1 text-xs text-slate-500">Sales baru dapat langsung diisi tanpa memilih User. Username dan password dibuat kemudian di Master User. Pilihan akun lama hanya untuk menghubungkan User yang sudah tersedia.</p>

          <div class="mt-4 grid gap-4 md:grid-cols-2">
            <label v-if="mode === 'create' && canLinkExistingUser" class="md:col-span-2 flex items-center gap-2 text-sm"><input v-model="useExistingUser" type="checkbox" @change="form.id_user=''">Gunakan User Sales yang sudah ada</label>
            <div v-if="mode === 'create' && useExistingUser" class="md:col-span-2">
              <AppSearchSelect
                v-model="form.id_user"
                label="User Sales"
                placeholder="Pilih user jabatan sales"
                :options="salesUserOptions"
                :disabled="!canSaveSales"
                empty-text="User jabatan sales belum tersedia atau sudah dipakai sebagai master sales."
              />
              <p class="mt-2 text-xs text-slate-500">Hanya User berjabatan Sales dengan akun login yang tersedia, belum terhubung ke Sales lain, dan seluruh perusahaan/cabangnya berada dalam cakupan Anda. Identitas dan penugasan awal mengikuti User terpilih.</p>
            </div>
            <AppFormField v-model="form.nama" :readonly="profileReady || useExistingUser || (mode === 'edit' && !canUpdateSales)" label="Nama Sales" />
            <AppFormField v-model="form.nik" :readonly="profileReady || useExistingUser || (mode === 'edit' && !canUpdateSales)" label="NIK" />
            <AppFormField v-model="form.tanggal_lahir" :readonly="profileReady || useExistingUser || (mode === 'edit' && !canUpdateSales)" label="Tanggal Lahir" type="date" />
            <AppFormField v-if="profileReady" v-model="form.username" readonly label="Username" />
            <AppFormField v-model="form.email" :readonly="profileReady || useExistingUser || (mode === 'edit' && !canUpdateSales)" label="Email" type="email" />
            <AppFormField v-model="form.telepon" :readonly="profileReady || useExistingUser || (mode === 'edit' && !canUpdateSales)" label="Telepon" />
            <AppSearchSelect v-model="form.company_ids" multiple label="Perusahaan" placeholder="Pilih satu atau beberapa perusahaan" :options="companyOptions" :disabled="(mode === 'create' && useExistingUser) || (mode === 'edit' && !canUpdateSales)" empty-text="Perusahaan belum tersedia pada cakupan Anda." />
            <AppSearchSelect v-model="form.branch_ids" multiple label="Cabang" :placeholder="form.company_ids.length ? 'Pilih satu atau beberapa cabang' : 'Pilih perusahaan dahulu'" :options="branchOptions" :disabled="(mode === 'create' && useExistingUser) || (mode === 'edit' && !canUpdateSales) || !form.company_ids.length" empty-text="Cabang belum tersedia untuk perusahaan terpilih." />
            <p class="md:col-span-2 text-xs text-slate-500">Perusahaan dan cabang dapat dipilih lebih dari satu. Penugasan ini juga digunakan oleh akun login Sales. Saat edit, identitas akun aktif tetap diperbarui melalui Master User.</p>
          </div>

          <div class="mt-4">
            <AppFormField v-model="form.alamat" :readonly="profileReady || useExistingUser || (mode === 'edit' && !canUpdateSales)" label="Alamat" />
          </div>
        </section>

        <section class="rounded-2xl border border-slate-200 bg-white px-4 py-4">
          <p class="text-sm font-semibold text-slate-900">Data Sales</p>
          <div class="mt-4 grid gap-4 md:grid-cols-2">
            <label class="flex items-center gap-2 text-sm"><input v-model="form.is_active" type="checkbox" :disabled="mode === 'edit' && !canUpdateSales" /> Sales aktif untuk transaksi baru</label>
            <AppFormField v-model="form.kode_sales" label="Kode Sales" :readonly="mode === 'edit' && !canUpdateSales" />
            <AppSearchSelect v-model="form.id_tipe" label="Tipe Sales" placeholder="Pilih tipe sales" :options="salesTypeOptions" :disabled="mode === 'edit' && !canUpdateSales" empty-text="Tipe sales belum tersedia." />
            <AppSearchSelect v-model="form.id_wilayah1" label="Wilayah 1 = Provinsi" placeholder="Pilih provinsi" :options="wilayah1Options" :disabled="mode === 'edit' && !canUpdateSales" empty-text="Provinsi belum tersedia." />
            <AppSearchSelect v-model="form.id_wilayah2" label="Wilayah 2 = Kota/Kabupaten" placeholder="Pilih kota/kabupaten" :options="wilayah2Options" :disabled="mode === 'edit' && !canUpdateSales" empty-text="Pilih provinsi dahulu." />
            <AppSearchSelect v-model="form.id_principal" label="Principal Utama" placeholder="Pilih principal" :options="principalOptions" :disabled="mode === 'edit' && !canUpdateSales" empty-text="Principal belum tersedia." />
            <AppFormField v-model="form.plafon_limit" label="Plafon Limit" type="number" :readonly="mode === 'edit' && !canUpdateSales" />
          </div>
        </section>

        <section class="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4">
          <p class="text-sm font-semibold text-slate-900">Assignment Principal Tambahan</p>
          <div class="mt-4 grid gap-3 md:grid-cols-[1fr_auto]">
            <AppSearchSelect
              v-model="assignmentPrincipalToAdd"
              label="Principal Tambahan"
              placeholder="Pilih principal tambahan"
              :options="principalOptions"
              :disabled="mode === 'edit' && !canUpdateSales"
              empty-text="Principal belum tersedia."
            />
            <button class="self-end rounded-xl border border-slate-200 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50" type="button" :disabled="mode === 'edit' && !canUpdateSales" @click="addAssignmentPrincipal">
              Tambah Principal
            </button>
          </div>

          <div class="mt-3 flex flex-wrap gap-2">
            <button
              v-for="item in selectedAssignmentLabels"
              :key="item.id"
              type="button"
              :disabled="mode === 'edit' && !canUpdateSales"
              class="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 hover:border-rose-200 hover:text-rose-700"
              @click="removeAssignmentPrincipal(item.id)"
            >
              {{ item.label }} x
            </button>
            <span v-if="!selectedAssignmentLabels.length" class="text-xs text-slate-500">Belum ada principal tambahan dipilih.</span>
          </div>
        </section>

        <section class="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-xs text-slate-500">
          Setelah Sales tersimpan, buka Master User → Tambah User → pilih Sales yang sudah dibuat. Identitas akan terisi otomatis. Identitas akun yang sudah aktif diperbarui melalui Master User.
        </section>

        <div v-if="feedback" class="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{{ feedback }}</div>
        <div v-if="actionError" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{{ actionError }}</div>

        <div class="flex flex-wrap gap-2">
          <button v-if="canSaveSales" class="rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white" :disabled="saving" @click="save">
            {{ saving ? 'Menyimpan...' : mode === 'create' ? 'Simpan' : 'Update' }}
          </button>
          <button v-if="mode === 'edit' && canDeleteSales" class="rounded-xl border border-rose-200 px-4 py-2 text-sm font-medium text-rose-700" :disabled="saving" @click="remove">
            Hapus
          </button>
        </div>
      </div>
    </AppModal>
    <MasterCleanupModal :open="cleanupOpen" kind="sales" :id="getPrimarySalesId(selectedRow)" @close="cleanupOpen = false" @deleted="afterCleanup" />
  </div>
</template>
