<script setup>
import OrderImportPreview from '../components/OrderImportPreview.vue';
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import PageHeader from '@/shared/components/PageHeader.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import { getBranches, getCompanies, getPrincipals } from '@/api/master';
import {
  getSalesOrderImportBatches,
  processSalesOrderImportBatch,
  revalidateSalesOrderImportBatch,
  saveCustomerExternalMapping,
  uploadSalesOrderImportPreview
} from '@/api/dataImport';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { getRowBranchIds, getRowCompanyIds } from '@/utils/accessScope';
import { getBranchOptionsForCompany, getCompanyOptionsForScope } from '@/utils/filterScope';
import { useAuthStore } from '@/stores/auth';
import { hasMenuAction } from '@/utils/permissionAccess';
import AppModal from '@/shared/components/AppModal.vue';
import { useImportSelection } from '../composables/useImportSelection';

const auth = useAuthStore();
const route = useRoute();

const AKASHA_PRINCIPAL_CODE = '816';

const importConfig = computed(() => ({
  key: route.meta.importSourceKey || 'tmp',
  companyCode: String(route.meta.importCompanyCode || 'TMP').toUpperCase(),
  companyLabel: route.meta.importCompanyLabel || 'TMP',
  sourceFormat: route.meta.importSourceFormat || 'akasha_odoo_xlsx',
  principalCode: String(route.meta.importPrincipalCode || AKASHA_PRINCIPAL_CODE),
  principalName: String(route.meta.importPrincipalName || 'akasha'),
  fileLabel: route.meta.importFileLabel || 'File Sales Order (.xlsx)',
  fileAccept: route.meta.importFileAccept || '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  multipleFiles: Boolean(route.meta.importMultipleFiles),
  title: route.meta.pageTitle || 'Import Sales Order Akasha TMP'
}));

const branches = ref([]);
const companies = ref([]);
const principals = ref([]);
const selectedFile = ref(null);
const archivesOpen = ref(false);
const loadingArchives = ref(false);
const archivedBatches = ref([]);
const archiveBatchId = ref('');
const batch = ref(null);
const rows = ref([]);
const loadingScope = ref(false);
const previewing = ref(false);
const processing = ref(false);
const revalidating = ref(false);
const resolvingCustomerId = ref('');
const errorMessage = ref('');
const successMessage = ref('');

const form = reactive({
  companyId: '',
  branchId: '',
  principalId: ''
});

const isAkasha = computed(() => importConfig.value.sourceFormat === 'akasha_odoo_xlsx');
const companyCodeFor = id => {
  const company = companies.value.find(item => String(item.id) === String(id));
  return String(company?.kode || company?.kode_perusahaan || '').trim().toUpperCase();
};
const akashaMenuFor = id => ({ BMM: 'ab', TMP: 'at' })[companyCodeFor(id)];
const companyOptions = computed(() => {
  const options = getCompanyOptionsForScope(companies.value, auth);
  if (isHydro.value) return options.filter(option => companyCodeFor(option.value) === 'TMP');
  if (!isAkasha.value) return options;
  return options.filter(option => {
    const menu = akashaMenuFor(option.value);
    return menu && hasMenuAction(auth, `m.data-tools.${menu}`, 'view', 'distribution.orders');
  });
});
const branchOptions = computed(() => form.companyId
  ? getBranchOptionsForCompany(branches.value, auth, form.companyId, false, companies.value)
  : []
);

const isGodrej = computed(() => importConfig.value.sourceFormat === 'godrej_rd_txt');
const validationRequestConfig = computed(() => (isGodrej.value || isAkasha.value) ? { timeout: 90000 } : undefined);
let previewController;

function cancelPreview() {
  previewController?.abort();
  previewController = undefined;
  previewing.value = false;
}

onBeforeUnmount(cancelPreview);
const isMondelez = computed(() => importConfig.value.sourceFormat === 'mondelez_dms');
const isHydro = computed(() => importConfig.value.sourceFormat === 'bosnet_hidro_csv');

function matchesPrincipal(item) {
  const code = String(item.kode || '').trim().toLowerCase();
  const name = String(item.nama_principal || item.nama || item.text || '').toLowerCase().replace(/hidro/g, 'hydro');
  if (isHydro.value) return code === 'mft';
  if (importConfig.value.sourceFormat === 'ufit_order_txt' && code === 'mft' && name.includes('mix foodtmp')) return true;
  return code === importConfig.value.principalCode.toLowerCase() || name.includes(importConfig.value.principalName.toLowerCase());
}

const principalOptions = computed(() => principals.value.filter(item => {
  if (!form.companyId || !form.branchId) return false;
  if ([false, 0, '0', 'false'].includes(item.aktif)) return false;
  if ((isHydro.value || importConfig.value.key === 'hatari') && !matchesPrincipal(item)) return false;
  const companies = getRowCompanyIds(item);
  const branches = getRowBranchIds(item);
  return companies.includes(form.companyId) && (!branches.length || branches.includes(form.branchId));
}).map(item => ({
  value: String(item.id),
  label: `${item.kode ? `${item.kode} - ` : ''}${item.nama_principal || item.nama || item.text || `Principal ${item.id}`}${isMondelez.value ? ` · #${item.id}` : ''}`,
  raw: item
})));

const targetCandidates = computed(() => principalOptions.value.filter(item => matchesPrincipal(item.raw)));
const targetPrincipal = computed(() => targetCandidates.value.length === 1 ? targetCandidates.value[0] : null);
const scopeReady = computed(() => Boolean(form.companyId && form.branchId && form.principalId));
const principalMissing = computed(() => !loadingScope.value && form.branchId && !principalOptions.value.length);
const menuKey = computed(() => isAkasha.value ? akashaMenuFor(form.companyId) : ({
  'onesky-sosro': 'os', godrej: 'gd', 'bosnet-hidro': 'bh', ufit: 'uf', hatari: 'ht', mondelez: 'md'
})[importConfig.value.key]);
const canWrite = computed(() => Boolean(menuKey.value && hasMenuAction(auth, `m.data-tools.${menuKey.value}`, 'create', 'distribution.orders'))
  || (isMondelez.value && hasMenuAction(auth, 'm.data-tools.dm', 'create')));
const busy = computed(() => previewing.value || processing.value || revalidating.value);
const confirmOpen = ref(false);

const fileName = computed(() => selectedFile.value?.name || '-');
const selectedFiles = computed(() => {
  if (!selectedFile.value) return [];
  return Array.isArray(selectedFile.value) ? selectedFile.value : [selectedFile.value];
});
const fileNames = computed(() => {
  if (!selectedFiles.value.length) return '-';
  return selectedFiles.value.map((file) => file.name).join(' + ');
});

const { headers: headerRows, details: detailRows, imported, available, selected, invalidSelected, selectAll, toggle } = useImportSelection(rows, batch);
const visiblePreviewHeaders = computed(() => {
  if (!isHydro.value || !batch.value) return headerRows.value;
  const branch = branches.value.find(item => String(item.id) === String(batch.value.id_cabang));
  const branchCode = String(branch?.kode || branch?.kode_cabang || '').trim().toUpperCase();
  if (!branchCode) return headerRows.value;
  return headerRows.value.filter(row => !row.raw_data?._hydro_branch || row.raw_data._hydro_branch === branchCode);
});
const hiddenHydroOrders = computed(() => headerRows.value.length - visiblePreviewHeaders.value.length);
const hydroOrphanCount = computed(() => {
  if (!isHydro.value) return 0;
  const invoices = new Set(headerRows.value.map(row => row.order_no));
  return new Set(detailRows.value.filter(row => !invoices.has(row.order_no)).map(row => row.order_no)).size;
});
const detailCountByOrder = computed(() => {
  const counts = new Map();
  detailRows.value.forEach((row) => {
    const key = row.order_no || '';
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  return counts;
});

const errorCountByOrder = computed(() => {
  const counts = new Map();
  detailRows.value.forEach((row) => {
    if (row.validation_status === 'valid') return;
    const key = row.order_no || '';
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  return counts;
});

const headerPreviewRows = computed(() =>
  headerRows.value.map((row) => ({
    ...row,
    item_count: detailCountByOrder.value.get(row.order_no || '') || 0,
    detail_error_count: errorCountByOrder.value.get(row.order_no || '') || 0
  }))
);

const customerConflictRows = computed(() =>
  headerPreviewRows.value
    .filter((row) => row.raw_data?._customer_conflict?.candidates?.length)
    .map((row) => ({
      ...row,
      conflict: row.raw_data._customer_conflict
    }))
);

const summary = computed(() => {
  const errorRows = rows.value.filter(row => row.validation_status !== 'valid' && !imported.value.has(row.order_no)).length;
  return {
    orders: headerRows.value.length,
    details: detailRows.value.length,
    validOrders: headerPreviewRows.value.filter(
      (row) => row.validation_status === 'valid' && !row.detail_error_count
    ).length,
    errors: errorRows
  };
});

const canPreview = computed(() =>
  canWrite.value && scopeReady.value && !loadingScope.value && !busy.value && (isMondelez.value
    ? selectedFiles.value.length === 2 || (selectedFiles.value.length === 1 && /\.zip$/i.test(selectedFiles.value[0].name))
    : importConfig.value.multipleFiles ? selectedFiles.value.length === 2 : selectedFiles.value.length === 1)
);

const canImport = computed(() =>
  Boolean(canWrite.value && batch.value?.id && destinationMatches(batch.value) && selected.value.length && !invalidSelected.value && !busy.value)
);

const scopedCustomerMappingSource = computed(() => {
  if (form.companyId && form.branchId) {
    return `sales_order_import:p${form.companyId}:c${form.branchId}`;
  }
  if (form.companyId) {
    return `sales_order_import:p${form.companyId}`;
  }
  return 'sales_order_import';
});

function resetPreview() {
  confirmOpen.value = false;
  batch.value = null;
  rows.value = [];
  successMessage.value = '';
  errorMessage.value = '';
}

function handleFile(event) {
  const files = Array.from(event.target.files || []);
  selectedFile.value = importConfig.value.multipleFiles ? files : (files[0] || null);
  resetPreview();
}

function syncDestination() {
  if (!branchOptions.value.some(option => option.value === form.branchId)) {
    form.branchId = branchOptions.value.length === 1 ? branchOptions.value[0].value : '';
  }
  if (!principalOptions.value.some(option => option.value === form.principalId)) {
    form.principalId = targetPrincipal.value?.value || '';
  }
}

function syncCompany() {
  if (!companyOptions.value.some(option => option.value === form.companyId)) {
    form.companyId = companyOptions.value.length === 1 ? companyOptions.value[0].value : '';
  }
  syncDestination();
}

async function loadScope() {
  loadingScope.value = true;
  errorMessage.value = '';
  try {
    const [branchResponse, companyResponse, principalResponse] = await Promise.all([
      getBranches(),
      getCompanies(),
      getPrincipals()
    ]);

    branches.value = normalizeList(unwrapResponse(branchResponse));
    companies.value = normalizeList(unwrapResponse(companyResponse));
    principals.value = normalizeList(unwrapResponse(principalResponse));
    syncCompany();
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Data perusahaan, cabang, dan principal belum berhasil dimuat.');
  } finally {
    loadingScope.value = false;
  }
}

function pickOrderPairFiles(files) {
  const headerFile = files.find((file) => {
    const name = file.name.toLowerCase();
    return name.includes('header') || name.includes('h_order');
  }) || files[0];
  const detailFile = files.find((file) => {
    const name = file.name.toLowerCase();
    return name.includes('detail') || name.includes('d_order');
  }) || files.find((file) => file !== headerFile) || files[1];
  return { headerFile, detailFile };
}

watch(() => [form.companyId, form.branchId, form.principalId], () => {
  syncDestination();
  resetPreview();
  archivesOpen.value = false;
  archiveBatchId.value = '';
  archivedBatches.value = [];
});

watch(() => route.name, () => {
  cancelPreview();
  selectedFile.value = null;
  Object.assign(form, { companyId: '', branchId: '', principalId: '' });
  resetPreview();
  syncCompany();
});

function destinationMatches(batchRow, destination = form) {
  return batchRow &&
    String(batchRow.id_perusahaan) === destination.companyId &&
    String(batchRow.id_cabang) === destination.branchId &&
    String(batchRow.id_principal) === destination.principalId;
}

async function loadArchives() {
  const destination = { ...form };
  const format = importConfig.value.sourceFormat;
  archivesOpen.value = true;
  loadingArchives.value = true;
  archiveBatchId.value = '';
  errorMessage.value = '';
  try {
    const response = await getSalesOrderImportBatches({
      archive_format: format,
      id_perusahaan: destination.companyId,
      id_cabang: destination.branchId,
      id_principal: destination.principalId,
    });
    if (format !== importConfig.value.sourceFormat ||
        form.companyId !== destination.companyId || form.branchId !== destination.branchId ||
        form.principalId !== destination.principalId) return;
    archivedBatches.value = normalizeList(unwrapResponse(response));
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Daftar file tersimpan belum bisa dibuka.');
  } finally {
    loadingArchives.value = false;
  }
}

async function previewImport(archiveId = null) {
  if (archiveId ? !canWrite.value || !scopeReady.value || busy.value : !canPreview.value) {
    errorMessage.value = `Pilih ${importConfig.value.fileLabel.toLowerCase()} terlebih dahulu.`;
    successMessage.value = '';
    return;
  }
  const controller = new AbortController();
  previewController = controller;
  previewing.value = true;
  errorMessage.value = '';
  successMessage.value = '';

  const destination = { ...form };
  const sourceKey = importConfig.value.key;
  const formData = new FormData();
  formData.append('source_format', importConfig.value.sourceFormat);
  formData.append('principal_code', isHydro.value
    ? principalOptions.value.find(option => option.value === form.principalId)?.raw.kode || importConfig.value.principalCode
    : importConfig.value.principalCode);
  formData.append('principal_name', importConfig.value.principalName);
  const companyCode = isHydro.value || isAkasha.value ? companyCodeFor(destination.companyId) : '';
  formData.append('company_code', companyCode || importConfig.value.companyCode);
  if (archiveId) {
    formData.append('archive_batch_id', archiveId);
  } else if (isMondelez.value) {
    selectedFiles.value.forEach(file => formData.append('files', file));
  } else if (['bosnet_hidro_csv', 'ufit_order_txt'].includes(importConfig.value.sourceFormat)) {
    const { headerFile, detailFile } = pickOrderPairFiles(selectedFiles.value);
    formData.append('header_file', headerFile);
    formData.append('detail_file', detailFile);
  } else if (importConfig.value.sourceFormat === 'godrej_rd_txt') {
    formData.append('txt_file', selectedFiles.value[0]);
  } else if (importConfig.value.sourceFormat === 'onesky_sosro_csv') {
    formData.append('csv_file', selectedFiles.value[0]);
  } else {
    formData.append('excel_file', selectedFiles.value[0]);
  }
  formData.append('id_perusahaan', destination.companyId);
  formData.append('id_cabang', destination.branchId);
  formData.append('id_principal', destination.principalId);

  try {
    const payload = unwrapResponse(await uploadSalesOrderImportPreview(formData, { ...validationRequestConfig.value, signal: controller.signal }));
    if (controller.signal.aborted || sourceKey !== importConfig.value.key) return;
    if (!destinationMatches(payload?.batch, destination)) {
      throw new Error('Tujuan pada hasil preview berbeda. Periksa perusahaan, cabang, dan principal, lalu tinjau ulang.');
    }
    batch.value = payload.batch;
    rows.value = payload.rows || [];
    successMessage.value = `Preview ${importConfig.value.companyLabel} berhasil. ${summary.value.orders} order dan ${summary.value.details} item terbaca.`;
  } catch (error) {
    if (controller.signal.aborted || sourceKey !== importConfig.value.key) return;
    batch.value = null;
    rows.value = [];
    errorMessage.value = normalizeError(error, `Preview import ${importConfig.value.companyLabel} belum berhasil.`);
  } finally {
    if (previewController === controller) {
      previewController = undefined;
      previewing.value = false;
    }
  }
}

function importValidationError(error, fallback) {
  if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
    return 'Waktu tunggu habis. Coba ulangi tinjauan atau validasi file.';
  }
  return normalizeError(error, fallback);
}

async function refreshValidation() {
  if (!batch.value?.id) return;
  revalidating.value = true;
  errorMessage.value = '';
  successMessage.value = '';

  try {
    const payload = unwrapResponse(await revalidateSalesOrderImportBatch(batch.value.id, validationRequestConfig.value));
    batch.value = payload?.batch || batch.value;
    rows.value = payload?.rows || rows.value;
    successMessage.value = `Validasi import ${importConfig.value.companyLabel} sudah diperbarui.`;
  } catch (error) {
    errorMessage.value = importValidationError(error, 'Refresh validasi belum berhasil.');
  } finally {
    revalidating.value = false;
  }
}

async function processImport() {
  if (!canImport.value) return;
  confirmOpen.value = false;
  processing.value = true;
  errorMessage.value = '';
  successMessage.value = '';

  try {
    const payload = unwrapResponse(await processSalesOrderImportBatch(batch.value.id, selected.value));
    batch.value = payload.batch;
    rows.value = payload.rows;
    successMessage.value = payload.message;
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Import ke Sales Order belum berhasil.');
    if (error.response?.status === 409 && canWrite.value) {
      try {
        const payload = unwrapResponse(await revalidateSalesOrderImportBatch(batch.value.id, validationRequestConfig.value));
        batch.value = payload.batch;
        rows.value = payload.rows;
        selectAll(false);
      } catch { /* Keep the original message visible. */ }
    }
  } finally {
    processing.value = false;
  }
}

function customerCandidateLabel(candidate) {
  const branch = candidate.kode_cabang ? ` / ${candidate.kode_cabang}` : '';
  const reason = candidate.alasan ? ` - ${candidate.alasan}` : '';
  return `${candidate.kode_customer || '-'} - ${candidate.nama_customer || '-'}${branch}${reason}`;
}

async function chooseCustomerConflict(row, candidate) {
  const conflict = row?.conflict || row?.raw_data?._customer_conflict;
  if (!conflict?.lookup_code || !candidate?.id_customer) return;

  const resolvingKey = `${row.id || row.order_no}:${candidate.id_customer}`;
  resolvingCustomerId.value = resolvingKey;
  errorMessage.value = '';
  successMessage.value = '';

  try {
    await saveCustomerExternalMapping({
      kode_external: conflict.lookup_code,
      id_customer: candidate.id_customer,
      source: conflict.mapping_source || scopedCustomerMappingSource.value
    });
    successMessage.value = `Mapping ${conflict.lookup_code} diarahkan ke ${candidate.nama_customer}. Validasi diperbarui.`;
    await refreshValidation();
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Mapping customer konflik belum berhasil disimpan.');
  } finally {
    resolvingCustomerId.value = '';
  }
}

onMounted(loadScope);
</script>

<template>
  <div class="workflow-ui">
  <PageHeader :title="importConfig.title">
    <button class="btn-secondary" :disabled="loadingScope || busy" @click="loadScope">
      {{ loadingScope ? 'Memuat...' : 'Muat ulang tujuan' }}
    </button>
  </PageHeader>

  <section class="akasha-panel">
    <div class="panel-head">
      <div>
        <h2>File Import</h2>
        <p class="mt-1 text-sm text-slate-500">Pilih perusahaan, cabang, dan principal. Setelah itu pilih file dan tinjau nota yang ingin diimpor.</p>
      </div>
    </div>

    <div class="akasha-scope-grid">
      <div class="akasha-filter-field">
        <span class="akasha-field-label">Perusahaan</span>
        <AppSearchSelect
          v-model="form.companyId"
          placeholder="Pilih perusahaan"
          :options="companyOptions"
          clear-search-on-open
          :loading="loadingScope" :disabled="busy"
        />
      </div>
      <div class="akasha-filter-field">
        <span class="akasha-field-label">Cabang</span>
        <AppSearchSelect
          v-model="form.branchId"
          :placeholder="form.companyId ? 'Pilih cabang' : 'Pilih perusahaan dulu'"
          :options="branchOptions"
          clear-search-on-open
          :loading="loadingScope" :disabled="busy || !form.companyId"
          empty-text="Cabang belum tersedia untuk perusahaan dan akun ini."
        />
      </div>
      <div class="akasha-filter-field">
        <span class="akasha-field-label">Principal</span>
        <AppSearchSelect
          v-model="form.principalId"
          :placeholder="form.branchId ? 'Pilih principal' : 'Pilih cabang dulu'"
          :options="principalOptions"
          clear-search-on-open
          :loading="loadingScope" :disabled="busy || !form.branchId"
        />
      </div>
      <div class="akasha-filter-field akasha-file-field">
        <span class="akasha-field-label">{{ importConfig.fileLabel }}</span>
        <label class="import-file-control">
          <input :key="importConfig.key" type="file" :disabled="busy || loadingScope || !canWrite || !scopeReady" :accept="importConfig.fileAccept" :multiple="importConfig.multipleFiles" @change="handleFile" />
          <span class="import-file-button">Pilih file</span>
          <strong>{{ importConfig.multipleFiles ? fileNames : fileName }}</strong>
        </label>
      </div>
    </div>

    <div class="akasha-actions">
      <button class="btn-primary" :disabled="!canPreview" @click="previewImport()">
        {{ previewing ? 'Membaca file…' : 'Tinjau file' }}
      </button>
      <button class="btn-secondary" :disabled="!scopeReady || !canWrite || busy || loadingArchives" @click="loadArchives">
        {{ loadingArchives ? 'Memuat arsip…' : 'Pilih file tersimpan' }}
      </button>
      <button class="btn-secondary" :disabled="!batch?.id || busy || !canWrite || batch?.status === 'processed'" @click="refreshValidation">
        {{ revalidating ? 'Validasi...' : 'Validasi ulang' }}
      </button>
    </div>

    <div v-if="archivesOpen" class="mt-3 flex flex-wrap items-end gap-3">
      <AppSearchSelect
        v-model="archiveBatchId"
        class="min-w-[16rem] flex-1"
        label="File tersimpan"
        placeholder="Pilih batch sumber"
        :options="archivedBatches.map(item => ({
          value: String(item.id),
          label: [item.import_code, item.header_filename, item.detail_filename].filter(Boolean).join(' · ')
        }))"
        :loading="loadingArchives"
        :disabled="busy"
        empty-text="Belum ada file tersimpan untuk tujuan ini."
      />
      <button class="btn-primary" :disabled="!archiveBatchId || loadingArchives || busy || !canWrite" @click="previewImport(archiveBatchId)">
        Tinjau file tersimpan
      </button>
    </div>

    <p v-if="!form.principalId && targetCandidates.length > 1" class="mt-3 text-sm text-slate-500">
      Ada beberapa principal yang cocok. Pilih principal tujuan untuk file ini.
    </p>
    <div v-if="principalMissing" role="status" class="import-alert border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
      {{ isHydro ? 'Principal Hydro belum tersedia untuk perusahaan dan cabang ini.' : 'Belum ada principal aktif untuk perusahaan dan cabang ini.' }}
    </div>
    <div v-if="successMessage" role="status" class="import-alert border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">{{ successMessage }}</div>
    <div v-if="errorMessage" role="alert" class="import-alert border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">{{ errorMessage }}</div>
  </section>

  <section class="summary-grid">
    <div class="summary-card">
      <span>Order</span>
      <strong>{{ summary.orders }}</strong>
    </div>
    <div class="summary-card">
      <span>Item</span>
      <strong>{{ summary.details }}</strong>
    </div>
    <div class="summary-card">
      <span>Order Valid</span>
      <strong>{{ summary.validOrders }}</strong>
    </div>
    <div class="summary-card">
      <span>Error Validasi</span>
      <strong :class="summary.errors ? 'text-rose-700 dark:text-rose-300' : ''">{{ summary.errors }}</strong>
    </div>
  </section>

  <section v-if="customerConflictRows.length" class="akasha-panel conflict-panel">
    <div class="panel-head">
      <div>
        <p class="eyebrow">Konflik Customer</p>
        <h2>Pilih customer tujuan sebelum import</h2>
      </div>
      <span class="status-chip error">{{ customerConflictRows.length }} konflik</span>
    </div>

    <div class="conflict-list">
      <div v-for="row in customerConflictRows" :key="`conflict-${row.id || row.order_no}`" class="conflict-item">
        <div class="conflict-summary">
          <strong>{{ row.order_no || '-' }}</strong>
          <span>
            Kode file <b>{{ row.conflict.lookup_code }}</b> terbaca sebagai
            <b>{{ row.conflict.resolved_customer?.nama_customer || '-' }}</b>,
            tetapi nama di file <b>{{ row.conflict.file_customer_name || '-' }}</b>.
          </span>
        </div>
        <div class="candidate-grid">
          <button
            v-for="candidate in row.conflict.candidates"
            :key="`${row.id || row.order_no}-${candidate.id_customer}`"
            type="button"
            class="candidate-button"
            :disabled="Boolean(resolvingCustomerId)"
            @click="chooseCustomerConflict(row, candidate)"
          >
            <span>{{ customerCandidateLabel(candidate) }}</span>
            <small>Pilih customer ini</small>
          </button>
        </div>
      </div>
    </div>
  </section>

  <section class="akasha-panel" :aria-busy="busy">
    <div class="panel-head">
      <div>
        <p class="eyebrow">Preview</p>
        <h2>{{ batch?.import_code || 'Preview belum dibuat' }}</h2>
      </div>
      <div v-if="batch" class="flex flex-wrap items-center gap-2">
        <span class="text-sm text-slate-500">{{ imported.size }} sudah diimpor</span>
        <p v-if="invalidSelected" role="status" class="text-sm text-amber-700 dark:text-amber-300">{{ invalidSelected }} nota pilihan masih perlu diperiksa sebelum impor.</p>
        <button class="btn-primary" :disabled="!canImport" @click="confirmOpen = true">
          {{ processing ? 'Mengimpor…' : `Impor pilihan (${selected.length})` }}
        </button>
      </div>
    </div>

    <p v-if="hydroOrphanCount" class="mb-3 text-sm font-semibold text-amber-700 dark:text-amber-300">
      {{ hydroOrphanCount }} nota di file detail tidak memiliki pasangan di file header.
    </p>
    <p v-if="hiddenHydroOrders" class="mb-3 text-sm text-slate-600 dark:text-slate-300">
      Menampilkan {{ visiblePreviewHeaders.length }} nota. {{ hiddenHydroOrders }} nota cocok ke cabang lain.
    </p>
    <OrderImportPreview :show-branch="isHydro" :headers="visiblePreviewHeaders" :details="detailRows" :imported="imported"
      :available="available" :selected="selected" :busy="busy" @toggle="toggle" @select-all="selectAll" />
  </section>
  <AppModal :open="confirmOpen" title="Impor nota terpilih" size="md" @close="confirmOpen = false">
    <p>{{ selected.length }} nota beserta seluruh rincian produknya akan dibuat sebagai Sales Order.</p>
    <p class="mt-2 text-sm">{{ companyOptions.find(option => option.value === form.companyId)?.label }} · {{ branchOptions.find(option => option.value === form.branchId)?.label }}</p>
    <template #footer>
      <div class="flex justify-end gap-2">
        <button class="btn-secondary" @click="confirmOpen = false">Batal</button>
        <button class="btn-primary" :disabled="!canImport" @click="processImport">Konfirmasi impor</button>
      </div>
    </template>
  </AppModal>
  </div>
</template>

<style scoped>
.akasha-panel {
  border: 1px solid var(--workflow-border);
  border-radius: var(--ui-panel-radius, 1rem);
  background: var(--workflow-surface);
}

.akasha-panel {
  margin-top: 20px;
  padding: 22px;
}

.panel-head {
  align-items: center;
  display: flex;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.panel-head h2 {
  color: var(--workflow-ink);
  font-size: 20px;
  font-weight: 800;
  margin: 4px 0 0;
}

.eyebrow,
.akasha-field-label {
  color: var(--workflow-muted);
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0;
  text-transform: uppercase;
}

.akasha-scope-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}

.akasha-filter-field {
  display: grid;
  grid-template-rows: 18px minmax(48px, auto);
  gap: 8px;
  min-width: 0;
}

.akasha-file-field {
  grid-column: 1 / -1;
}

.akasha-field-label {
  line-height: 18px;
}

.akasha-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 26px;
}

.akasha-actions button {
  min-height: 44px;
  min-width: 128px;
  justify-content: center;
}

.conflict-panel {
  border-color: rgba(251, 191, 36, 0.42);
}

.error-panel {
  border-color: rgba(244, 63, 94, 0.42);
}

.conflict-list {
  display: grid;
  gap: 14px;
}

.conflict-item {
  border: 1px solid var(--workflow-border);
  border-radius: 8px;
  background: var(--workflow-subtle);
  padding: 16px;
}

.conflict-summary {
  display: grid;
  gap: 6px;
  color: var(--workflow-ink);
}

.conflict-summary strong {
  font-size: 16px;
}

.conflict-summary span {
  color: var(--workflow-muted);
  line-height: 1.5;
}

.conflict-summary b {
  color: var(--workflow-ink);
}

.candidate-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 10px;
  margin-top: 14px;
}

.candidate-button {
  border: 1px solid var(--workflow-border);
  border-radius: 8px;
  background: var(--workflow-subtle);
  color: var(--workflow-ink);
  cursor: pointer;
  display: grid;
  gap: 4px;
  min-height: 66px;
  padding: 12px 14px;
  text-align: left;
}

.candidate-button:hover:not(:disabled) {
  border-color: rgba(96, 165, 250, 0.72);
  background: var(--workflow-surface);
}

.candidate-button:disabled {
  cursor: wait;
  opacity: 0.64;
}

.candidate-button span {
  font-weight: 800;
}

.candidate-button small {
  color: var(--workflow-muted);
}

.table-wrap {
  overflow: auto;
  max-height: 32rem;
  border: 1px solid var(--workflow-border);
  border-radius: 12px;
}
thead { position: sticky; top: 0; z-index: 1; background: var(--workflow-subtle); }
tbody tr:hover { background: var(--workflow-subtle); }
input[type="checkbox"] { accent-color: var(--ui-accent, #516d2f); }

table {
  border-collapse: collapse;
  min-width: 1080px;
  width: 100%;
}

.error-table {
  min-width: 1260px;
}

th,
td {
  border-bottom: 1px solid var(--workflow-border);
  padding: 14px 16px;
  text-align: left;
  vertical-align: top;
}

th {
  color: var(--workflow-muted);
  font-size: 13px;
  font-weight: 800;
  text-transform: uppercase;
}

td {
  color: var(--workflow-ink);
}

td strong,
td small {
  display: block;
}

td small {
  color: var(--workflow-muted);
  margin-top: 4px;
}

.error-text {
  color: var(--workflow-ink);
  font-weight: 800;
}

.empty {
  color: var(--workflow-muted);
  padding: 28px;
  text-align: center;
}

.status-chip {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.22);
  color: var(--workflow-ink);
  font-size: 12px;
  font-weight: 800;
  padding: 6px 11px;
  text-transform: uppercase;
}

.status-chip.valid,
.status-chip.ready,
.status-chip.processed {
  background: rgba(16, 185, 129, 0.18);
  color: var(--workflow-ink);
}

.status-chip.invalid,
.status-chip.need_review,
.status-chip.error {
  background: rgba(244, 63, 94, 0.18);
  color: var(--workflow-ink);
}

@media (max-width: 900px) {
  .akasha-scope-grid,
  .summary-grid {
    grid-template-columns: 1fr;
  }

  .panel-head {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>

<style scoped src="../components/import-preview.css"></style>
