<script setup>
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';
import OrderImportPreview from '../components/OrderImportPreview.vue';
import { activeSalesRows } from '@/utils/activeSales';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useImportSelection } from '../composables/useImportSelection';
import { hasMenuAction } from '@/utils/permissionAccess';
import PageHeader from '@/shared/components/PageHeader.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import { getAllCustomers, getBranches, getCompanies, getPrincipals, getSales } from '@/api/master';
import {
  getSalesOrderImportBatch,
  getSalesOrderImportBatches,
  processSalesOrderImportBatch,
  revalidateSalesOrderImportBatch,
  saveCustomerExternalMapping,
  saveProductExternalMapping,
  uploadSalesOrderImportPreview
} from '@/api/dataImport';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { getRowBranchId, getRowBranchIds, getRowCompanyId, getRowCompanyIds, scopeSalesRowsByLogin } from '@/utils/accessScope';
import { getBranchOptionsForCompany, getCompanyOptionsForScope } from '@/utils/filterScope';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();

const invoiceHeaderColumns = [
  'Invoice No',
  'Distributor Code',
  'Distributor Name',
  'Customer Code',
  'Customer Name',
  'Customer Address',
  'Route Code',
  'Route Description',
  'Salesman Code',
  'Salesman Name',
  'Invoice Date',
  'Gross Value',
  'Line Discount',
  'Total Discount',
  'VAT',
  'Net Amount',
  'Invoice Type',
  'Reference Invoice No',
  'Payment Type',
  'Due Date',
  'Order Date',
  'Order No',
  'PO No',
  'Tax No',
  'Branch Code',
  'Branch Name',
  'Principal Code',
  'Principal Name',
  'FOC Discount'
];

const invoiceDetailColumns = [
  'Invoice No',
  'Distributor Code',
  'Customer Code',
  'Route Code',
  'Product Index',
  'Product Code',
  'Product Description',
  'UOM Code',
  'UOM Description',
  'Quantity',
  'Unit Price',
  'Gross Value',
  'Line Discount',
  'Total Discount',
  'VAT',
  'Net Amount',
  'Batch No',
  'Expired Date',
  'Principal Code',
  'Principal Name',
  'FOC Discount'
];

const orderHeaderColumns = Array.from({ length: 28 }, (_, index) => `Kolom ${index + 1}`);
const orderDetailColumns = Array.from({ length: 29 }, (_, index) => `Kolom ${index + 1}`);
orderDetailColumns[5] = 'Kode Produk Eksternal';
orderDetailColumns[17] = 'Kode SKU Produk';

const dataTypes = [
  {
    key: 'invoice-header',
    title: 'Invoice Header',
    badge: 'CSV',
    fileName: 'INVOICE_HDR.csv',
    description: 'Header faktur dari distributor. File memakai delimiter pipe dan memiliki baris header.',
    delimiter: '|',
    hasHeader: true,
    columns: invoiceHeaderColumns,
    requiredColumns: ['Invoice No', 'Distributor Code', 'Customer Code', 'Invoice Date', 'Net Amount'],
    primaryColumns: ['Invoice No'],
    templateRows: []
  },
  {
    key: 'invoice-detail',
    title: 'Invoice Detail',
    badge: 'CSV',
    fileName: 'INVOICE_DTL.csv',
    description: 'Detail produk per faktur. File memakai delimiter pipe dan memiliki baris header.',
    delimiter: '|',
    hasHeader: true,
    columns: invoiceDetailColumns,
    requiredColumns: ['Invoice No', 'Product Code', 'UOM Code', 'Quantity', 'Net Amount'],
    primaryColumns: ['Invoice No', 'Product Index', 'Product Code'],
    templateRows: []
  },
  {
    key: 'order-header',
    title: 'Order Header',
    badge: 'TXT',
    fileName: 'C015_H_ORDER_YYYYMMDDHHMMSS.txt',
    description: 'Header order principal. File memakai delimiter pipe, nilai dikutip, dan tidak memiliki header.',
    delimiter: '|',
    hasHeader: false,
    columns: orderHeaderColumns,
    requiredColumns: ['Kolom 1', 'Kolom 2', 'Kolom 3', 'Kolom 5'],
    primaryColumns: ['Kolom 2'],
    templateRows: [
      [
        'C000015',
        'SIC0152605-00001',
        '2026-05-14',
        'SLS001',
        'CUST001',
        'PO-001',
        '14',
        '1',
        '0',
        '0',
        '100000',
        '0',
        '11000',
        '111000',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        'GT',
        '2306'
      ]
    ]
  },
  {
    key: 'order-detail',
    title: 'Order Detail',
    badge: 'TXT',
    fileName: 'C015_D_ORDER1_YYYYMMDDHHMMSS.txt',
    description: 'Detail order principal. File memakai delimiter pipe, nilai dikutip, dan tidak memiliki header.',
    delimiter: '|',
    hasHeader: false,
    columns: orderDetailColumns,
    requiredColumns: ['Kolom 1', 'Kolom 2', 'Kode SKU Produk', 'Kolom 9'],
    primaryColumns: ['Kolom 2', 'Kode SKU Produk', 'Kolom 7'],
    templateRows: [
      [
        'C000015',
        'SIC0152605-00001',
        '2026-05-14',
        'SLS001',
        'CUST001',
        '4.080401.002',
        '1',
        'PCS',
        '10',
        '10000',
        '100000',
        '0',
        'KKIC007',
        '11000',
        '111000',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        '0',
        'GT',
        '2306'
      ]
    ]
  }
];

const selectedTypeKey = ref(dataTypes[0].key);
const uploadedFileName = ref('');
const rawContent = ref('');
const rows = ref([]);
const headers = ref([]);
const parseError = ref('');
const successMessage = ref('');
const backendHeaderFile = ref(null);
const backendDetailFile = ref(null);
const backendOrderFiles = ref([]);
const backendLoading = ref(false);
const backendProcessing = ref(false);
const backendRevalidating = ref(false);
const backendError = ref('');
const backendSuccess = ref('');
const backendBatch = ref(null);
const backendRows = ref([]);
const { headers: backendHeaders, details: backendDetails, imported, selectable, available, selected, invalidSelected, allSelected, selectAll, toggle } = useImportSelection(backendRows, backendBatch);
const canStage = computed(() => hasMenuAction(auth, 'm.data-tools.id', 'create', 'distribution.orders'));
const backendBatches = ref([]);
const mappingDrafts = ref({});
const mappingSaving = ref({});
const branches = ref([]);
const companies = ref([]);
const principals = ref([]);
const salesRows = ref([]);
const customers = ref([]);
const importScope = reactive({
  branchId: '',
  companyId: '',
  principalId: '',
  salesId: '',
  customerId: ''
});

const selectedType = computed(() => dataTypes.find((item) => item.key === selectedTypeKey.value) || dataTypes[0]);


const companyOptions = computed(() => getCompanyOptionsForScope(companies.value, auth));
const branchOptions = computed(() => importScope.companyId
  ? getBranchOptionsForCompany(branches.value, auth, importScope.companyId, false, companies.value)
  : []
);
const importBusy = computed(() => backendLoading.value || backendProcessing.value || backendRevalidating.value || Object.values(mappingSaving.value).some(Boolean));

const principalOptions = computed(() =>
  principals.value
    .filter((item) => {
      if (!importScope.branchId || [false, 0, '0', 'false'].includes(item.aktif)) return false;
      const branchIds = getRowBranchIds(item);
      return getRowCompanyIds(item).includes(importScope.companyId) &&
        (!branchIds.length || branchIds.includes(importScope.branchId));
    })
    .map((item) => ({
      value: String(item.id),
      label: `${item.kode ? `${item.kode} - ` : ''}${item.nama_principal || item.nama || item.text || `Principal ${item.id}`}`,
      raw: item
    }))
);

const salesOptions = computed(() =>
  scopeSalesRowsByLogin(activeSalesRows(salesRows.value), auth)
    .filter((item) => !importScope.branchId || String(getRowBranchId(item)) === String(importScope.branchId))
    .filter((item) => {
      const rowCompanyId = getRowCompanyId(item);
      return !importScope.companyId || !rowCompanyId || String(rowCompanyId) === String(importScope.companyId);
    })
    .filter((item) => {
      if (!importScope.principalId) return true;
      const rawAssignedPrincipalIds = item.id_principals || item.id_principal || '';
      if (!rawAssignedPrincipalIds) return true;
      const assignedPrincipalIds = Array.isArray(rawAssignedPrincipalIds)
        ? item.id_principals
        : String(rawAssignedPrincipalIds).split(',');
      return assignedPrincipalIds.map((id) => String(id).trim()).includes(String(importScope.principalId));
    })
    .map((item) => ({
      value: String(item.id_sales || item.id),
      label: item.nama || item.nama_sales || item.text || `Sales ${item.id}`
    }))
);

const customerOptions = computed(() =>
  customers.value
    .filter((item) => !importScope.branchId || String(getRowBranchId(item)) === String(importScope.branchId))
    .slice(0, 500)
    .map((item) => ({
      value: String(item.id),
      label: `${item.kode ? `${item.kode} - ` : ''}${item.nama || item.text || `Customer ${item.id}`}`
    }))
);

const importScopeReady = computed(() => Boolean(importScope.branchId && importScope.companyId && importScope.principalId));

const previewColumns = computed(() => headers.value.slice(0, 10));
const previewRows = computed(() => rows.value.slice(0, 12));

const validation = computed(() => {
  const required = selectedType.value.requiredColumns || [];
  const primaryColumns = selectedType.value.primaryColumns || [];
  const missingRequiredRows = rows.value.filter((row) =>
    required.some((column) => !String(row[column] ?? '').trim())
  ).length;

  const keyMap = new Map();
  rows.value.forEach((row) => {
    const key = primaryColumns.map((column) => String(row[column] ?? '').trim()).join('::');
    if (!key.replace(/:/g, '')) return;
    keyMap.set(key, (keyMap.get(key) || 0) + 1);
  });

  const duplicateKeys = Array.from(keyMap.values()).filter((count) => count > 1).length;

  return {
    totalRows: rows.value.length,
    totalColumns: headers.value.length,
    missingRequiredRows,
    duplicateKeys,
    ready: rows.value.length > 0 && missingRequiredRows === 0
  };
});

function resetPreview() {
  uploadedFileName.value = '';
  rawContent.value = '';
  rows.value = [];
  headers.value = [];
  parseError.value = '';
  successMessage.value = '';
}

function parseDelimitedLine(line, delimiter = '|') {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const nextChar = line[index + 1];

    if (char === '"' && nextChar === '"') {
      current += '"';
      index += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
      continue;
    }

    current += char;
  }

  result.push(current.trim());
  return result;
}

function parseContent(content) {
  const config = selectedType.value;
  const lines = content
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) {
    throw new Error('File kosong atau tidak memiliki baris data.');
  }

  const firstLine = parseDelimitedLine(lines[0], config.delimiter);
  const activeHeaders = config.hasHeader ? firstLine : config.columns;
  const dataLines = config.hasHeader ? lines.slice(1) : lines;

  if (!activeHeaders.length) {
    throw new Error('Header/struktur kolom tidak terbaca.');
  }

  const parsedRows = dataLines.map((line, rowIndex) => {
    const values = parseDelimitedLine(line, config.delimiter);
    const row = {
      __rowNumber: config.hasHeader ? rowIndex + 2 : rowIndex + 1
    };

    activeHeaders.forEach((column, columnIndex) => {
      row[column] = values[columnIndex] ?? '';
    });

    row.__columnCount = values.length;
    return row;
  });

  headers.value = activeHeaders;
  rows.value = parsedRows;
}

async function handleUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  parseError.value = '';
  successMessage.value = '';
  uploadedFileName.value = file.name;

  try {
    const content = await file.text();
    rawContent.value = content;
    parseContent(content);
    successMessage.value = `${file.name} berhasil dibaca. ${rows.value.length} baris siap dicek.`;
  } catch (error) {
    rows.value = [];
    headers.value = [];
    parseError.value = error?.message || 'File gagal dibaca.';
  } finally {
    event.target.value = '';
  }
}

function quoteValue(value) {
  const escaped = String(value ?? '').replace(/"/g, '""');
  return `"${escaped}"`;
}

function buildTemplateContent(config) {
  if (config.hasHeader) {
    const header = config.columns.join(config.delimiter);
    return config.templateRows.length
      ? [header, ...config.templateRows.map((row) => row.join(config.delimiter))].join('\n')
      : `${header}\n`;
  }

  return config.templateRows.map((row) => row.map(quoteValue).join(config.delimiter)).join('\n');
}

function downloadText(fileName, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function downloadTemplate(config = selectedType.value) {
  downloadText(config.fileName, buildTemplateContent(config));
}

function downloadPreview() {
  if (!rows.value.length) return;

  const output = [
    headers.value.join(selectedType.value.delimiter),
    ...rows.value.map((row) => headers.value.map((column) => row[column] ?? '').join(selectedType.value.delimiter))
  ].join('\n');

  const baseName = uploadedFileName.value.replace(/\.[^.]+$/, '') || selectedType.value.key;
  downloadText(`${baseName}-preview.csv`, output, 'text/csv;charset=utf-8');
}

function formatNumber(value) {
  return new Intl.NumberFormat('id-ID').format(value || 0);
}

function handleBackendHeaderFile(event) {
  backendHeaderFile.value = event.target.files?.[0] || null;
}

function handleBackendDetailFile(event) {
  backendDetailFile.value = event.target.files?.[0] || null;
}

function handleBackendOrderFiles(event) {
  const files = Array.from(event.target.files || []);
  backendOrderFiles.value = files;
  backendHeaderFile.value = files.find((file) => file.name.toUpperCase().includes('_H_ORDER')) || null;
  backendDetailFile.value = files.find((file) => file.name.toUpperCase().includes('_D_ORDER')) || null;
}

function rowText(row, keys = []) {
  return keys
    .map((key) => String(row?.[key] || '').trim())
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}



watch(() => [importScope.companyId, importScope.branchId, importScope.principalId, importScope.salesId, importScope.customerId], () => {
  if (!branchOptions.value.some(option => option.value === importScope.branchId)) importScope.branchId = '';
  if (!principalOptions.value.some(option => option.value === importScope.principalId)) importScope.principalId = '';
  if (!salesOptions.value.some(option => option.value === importScope.salesId)) importScope.salesId = '';
  if (!customerOptions.value.some(option => option.value === importScope.customerId)) importScope.customerId = '';
  backendBatch.value = null;
  backendRows.value = [];
  mappingDrafts.value = {};
  backendError.value = '';
  backendSuccess.value = '';
});

const scopedBackendBatches = computed(() => backendBatches.value.filter(batch =>
  String(batch.id_perusahaan) === importScope.companyId && String(batch.id_cabang) === importScope.branchId &&
  String(batch.id_principal) === importScope.principalId
));

const loadBackendBatchesRefresh = useActiveListRefresh(loadBackendBatches, {
  enabled: () => !backendProcessing.value
});
async function loadBackendBatches(background = false) {
  background = background === true;
  const current = loadBackendBatchesRefresh(background, []);
  try {
    const payload = unwrapResponse(await getSalesOrderImportBatches());
    if (background && !current()) return;
    backendBatches.value = normalizeList(payload).filter(row =>
      !/mondelez|akasha|onesky|godrej|bosnet|ufit/i.test(row.notes || ''));
  } catch {
    if (!background) backendBatches.value = [];
  }
}

async function loadScopeOptions() {
  try {
    const [branchResponse, companyResponse, principalResponse, salesResponse] = await Promise.all([
      getBranches(), getCompanies(), getPrincipals(), getSales()
    ]);

    branches.value = normalizeList(unwrapResponse(branchResponse));
    companies.value = normalizeList(unwrapResponse(companyResponse));
    principals.value = normalizeList(unwrapResponse(principalResponse));
    salesRows.value = normalizeList(unwrapResponse(salesResponse));
    // Optional customer history may take many pages; never block scope selectors.
    getAllCustomers().then(response => {
      customers.value = normalizeList(unwrapResponse(response));
    }).catch(error => {
      customers.value = [];
      if (error?.response?.status !== 403) backendError.value = normalizeError(error, 'Pilihan customer belum dapat dimuat; filter perusahaan/cabang tetap tersedia.');
    });

    if (companyOptions.value.length === 1) importScope.companyId = companyOptions.value[0].value;
    if (branchOptions.value.length === 1) importScope.branchId = branchOptions.value[0].value;
  } catch (error) {
    backendError.value = normalizeError(error, 'Data filter import belum berhasil dimuat.');
  }
}

async function selectBackendBatch(batch) {
  backendLoading.value = true;
  backendError.value = '';
  backendSuccess.value = '';

  try {
    const payload = unwrapResponse(await getSalesOrderImportBatch(batch.id));
    backendBatch.value = payload?.batch || batch;
    backendRows.value = payload?.rows || [];
    prepareMappingDrafts(backendRows.value);
  } catch (error) {
    backendError.value = normalizeError(error, 'Detail batch belum berhasil dimuat.');
  } finally {
    backendLoading.value = false;
  }
}

async function uploadBackendPreview() {
  if (!importScopeReady.value) {
    backendError.value = 'Pilih cabang, perusahaan, dan principal terlebih dahulu sebelum upload import order.';
    return;
  }

  if (!backendHeaderFile.value || !backendDetailFile.value) {
    backendError.value = 'Pilih file order header dan order detail terlebih dahulu.';
    return;
  }

  backendLoading.value = true;
  backendError.value = '';
  backendSuccess.value = '';

  try {
    const formData = new FormData();
    formData.append('source_format', 'principal_txt');
    formData.append('header_file', backendHeaderFile.value);
    formData.append('detail_file', backendDetailFile.value);
    formData.append('id_cabang', importScope.branchId);
    formData.append('id_perusahaan', importScope.companyId);
    formData.append('id_principal', importScope.principalId);
    if (importScope.salesId) formData.append('id_sales', importScope.salesId);
    if (importScope.customerId) formData.append('id_customer', importScope.customerId);

    const payload = unwrapResponse(await uploadSalesOrderImportPreview(formData));
    backendBatch.value = payload?.batch || null;
    backendRows.value = payload?.rows || [];
    prepareMappingDrafts(backendRows.value);
    backendSuccess.value = `Batch ${backendBatch.value?.import_code || ''} berhasil dibuat.`;
    await loadBackendBatches();
  } catch (error) {
    backendError.value = normalizeError(error, 'Upload import order gagal.');
  } finally {
    backendLoading.value = false;
  }
}

function parseRawData(row) {
  const raw = row?.raw_data;
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return raw;
}

function getExternalCode(row) {
  const raw = parseRawData(row);
  return raw.external_product_code || row.product_code || '';
}

function getMappingExternalCode(row) {
  return row.row_type === 'header' ? row.customer_code || '' : getExternalCode(row);
}

function prepareMappingDrafts(rowList) {
  const nextDrafts = { ...mappingDrafts.value };
  rowList
    .filter((row) => row.validation_status !== 'valid')
    .forEach((row) => {
      if (!nextDrafts[row.id]) {
        nextDrafts[row.id] = {
          kode_external: getMappingExternalCode(row),
          kode_sku: row.product_code || '',
          kode_customer: '',
          id_customer: ''
        };
      }
    });
  mappingDrafts.value = nextDrafts;
}

async function saveMapping(row) {
  const draft = mappingDrafts.value[row.id];
  const targetValue = row.row_type === 'header' ? (draft?.id_customer || draft?.kode_customer) : draft?.kode_sku;

  if (!draft?.kode_external || !targetValue) {
    backendError.value = row.row_type === 'header'
      ? 'Kode external dan customer Budimas wajib dipilih.'
      : 'Kode external dan SKU Budimas wajib diisi.';
    return;
  }

  backendError.value = '';
  backendSuccess.value = '';
  mappingSaving.value = { ...mappingSaving.value, [row.id]: true };

  try {
    const payload = unwrapResponse(
      row.row_type === 'header'
        ? await saveCustomerExternalMapping(draft)
        : await saveProductExternalMapping(draft)
    );
    backendSuccess.value = payload?.message || (row.row_type === 'header' ? 'Mapping customer berhasil disimpan.' : 'Mapping produk berhasil disimpan.');
    if (backendBatch.value?.id) {
      await refreshBackendValidation();
    }
  } catch (error) {
    backendError.value = normalizeError(error, 'Mapping produk gagal disimpan.');
  } finally {
    mappingSaving.value = { ...mappingSaving.value, [row.id]: false };
  }
}

async function refreshBackendValidation() {
  if (!backendBatch.value?.id) return;

  backendRevalidating.value = true;
  backendError.value = '';
  backendSuccess.value = '';

  try {
    const payload = unwrapResponse(await revalidateSalesOrderImportBatch(backendBatch.value.id));
    backendBatch.value = payload?.batch || backendBatch.value;
    backendRows.value = payload?.rows || backendRows.value;
    prepareMappingDrafts(backendRows.value);
    backendSuccess.value = Number(backendBatch.value?.error_count || 0)
      ? 'Validasi batch diperbarui. Masih ada data yang perlu diperbaiki.'
      : 'Validasi batch sudah bersih dan siap diproses ke Sales Order.';
    await loadBackendBatches();
  } catch (error) {
    backendError.value = normalizeError(error, 'Refresh validasi batch gagal.');
  } finally {
    backendRevalidating.value = false;
  }
}

async function processBackendBatch() {
  if (!backendBatch.value?.id || !selected.value.length || invalidSelected.value || !canStage.value) return;

  backendProcessing.value = true;
  backendError.value = '';
  backendSuccess.value = '';

  try {
    const payload = unwrapResponse(await processSalesOrderImportBatch(backendBatch.value.id, selected.value));
    backendSuccess.value = payload?.message || 'Batch berhasil diproses ke Sales Order.';
    backendBatch.value = payload.batch;
    backendRows.value = payload.rows;
    prepareMappingDrafts(backendRows.value);
    await loadBackendBatches();
  } catch (error) {
    backendError.value = normalizeError(error, 'Proses batch import gagal.');
  } finally {
    backendProcessing.value = false;
  }
}

onMounted(() => {
  loadScopeOptions();
  loadBackendBatches();
});
</script>

<template>
  <div class="workflow-ui">
  <PageHeader title="Import / Download Data">
    <button type="button" class="btn-secondary" @click="downloadTemplate()">Download Template Aktif</button>
  </PageHeader>

  <section class="panel mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
    <div>
      <h2 class="text-lg font-bold">Template Excel Order Sales</h2>
      <p class="page-subtitle mt-1">
        Siapkan data order customer dari sales atau admin menggunakan contoh dan panduan pengisian Excel.
      </p>
    </div>
    <RouterLink class="btn-primary shrink-0" to="/data-tools/sales-order-template">Buka Template Order Sales</RouterLink>
  </section>

  <section class="grid gap-4 xl:grid-cols-4">
    <article
      v-for="type in dataTypes"
      :key="type.key"
      class="import-format-card panel flex flex-col items-start gap-4 p-5"
      :data-selected="selectedTypeKey === type.key"
    >
      <button
        type="button"
        class="w-full flex-1 rounded-lg text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-500"
        :aria-pressed="selectedTypeKey === type.key"
        @click="selectedTypeKey = type.key; resetPreview()"
      >
        <span class="block text-base font-bold">{{ type.title }}</span>
        <span class="mt-1 block text-sm text-[var(--workflow-muted)]">{{ type.hasHeader ? 'Dengan header' : 'Tanpa header' }}</span>
      </button>
      <button type="button" class="btn-secondary" @click="downloadTemplate(type)">
        Unduh {{ type.badge }}
      </button>
    </article>
  </section>

  <section class="panel p-5 mt-6">
    <div class="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
      <div>
        <p class="text-sm font-semibold text-[var(--workflow-muted)]">Format Terpilih</p>
        <h2 class="text-2xl font-bold text-[var(--workflow-ink)]">{{ selectedType.title }}</h2>
        <p class="mt-2 text-sm leading-6 text-[var(--workflow-muted)]">{{ selectedType.description }}</p>

        <div class="mt-5 grid gap-3 sm:grid-cols-3">
          <div class="rounded-2xl border border-[var(--workflow-border)] p-4">
            <p class="text-sm font-semibold text-[var(--workflow-muted)]">Delimiter</p>
            <p class="mt-2 text-xl font-bold text-[var(--workflow-ink)]">Pipe (|)</p>
          </div>
          <div class="rounded-2xl border border-[var(--workflow-border)] p-4">
            <p class="text-sm font-semibold text-[var(--workflow-muted)]">Jumlah Kolom</p>
            <p class="mt-2 text-xl font-bold text-[var(--workflow-ink)]">{{ selectedType.columns.length }}</p>
          </div>
          <div class="rounded-2xl border border-[var(--workflow-border)] p-4">
            <p class="text-sm font-semibold text-[var(--workflow-muted)]">Kolom Kunci</p>
            <p class="mt-2 text-sm font-semibold text-[var(--workflow-ink)]">{{ selectedType.primaryColumns.join(' + ') }}</p>
          </div>
        </div>
      </div>

      <div class="rounded-3xl border border-dashed border-[var(--workflow-border)] bg-[var(--workflow-subtle)] p-5">
        <p class="text-sm font-semibold text-[var(--workflow-muted)]">Upload File</p>
        <label class="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-[var(--workflow-border)] bg-[var(--workflow-surface)] px-5 py-8 text-center">
          <span class="text-base font-bold text-[var(--workflow-ink)]">Pilih file untuk preview</span>
          <span class="mt-2 text-sm text-[var(--workflow-muted)]">CSV/TXT pipe-delimited sesuai template.</span>
          <input class="hidden" type="file" accept=".csv,.txt,text/csv,text/plain" @change="handleUpload" />
        </label>
        <p v-if="uploadedFileName" class="mt-3 text-sm text-[var(--workflow-muted)]">
          File aktif: <span class="font-semibold text-[var(--workflow-ink)]">{{ uploadedFileName }}</span>
        </p>
      </div>
    </div>

    <div v-if="successMessage" class="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 dark:border-emerald-400/40 dark:bg-emerald-500/10 dark:text-emerald-200">
      {{ successMessage }}
    </div>
    <div v-if="parseError" class="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800 dark:border-rose-400/40 dark:bg-rose-500/10 dark:text-rose-200">
      {{ parseError }}
    </div>
  </section>

  <section class="panel p-5 mt-6">
    <div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
      <div>
        <h2 class="text-2xl font-bold text-[var(--workflow-ink)]">File Import</h2>
        <p class="mt-2 max-w-4xl text-sm leading-6 text-[var(--workflow-muted)]">
          Unggah file <strong>C015_H_ORDER</strong> dan <strong>C015_D_ORDER1</strong> untuk ditinjau sebelum import.
        </p>
      </div>
      <button type="button" class="btn-secondary" @click="loadBackendBatches">Muat Ulang Riwayat</button>
    </div>

    <div class="mt-5 rounded-2xl border border-[var(--workflow-border)] bg-[var(--workflow-subtle)] p-4">
      <div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p class="text-sm font-semibold text-[var(--workflow-muted)]">Tujuan Impor</p>
          <p class="mt-1 text-sm text-[var(--workflow-muted)]">
            Untuk Excel Akasha, gunakan menu Akasha TMP atau Akasha Budimas.
          </p>
        </div>

      </div>

      <div class="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <AppSearchSelect
          v-model="importScope.companyId"
          label="Perusahaan *"
          placeholder="Pilih perusahaan"
          :options="companyOptions"
          :disabled="importBusy"
          empty-text="Perusahaan belum tersedia."
        />
        <AppSearchSelect
          v-model="importScope.branchId"
          label="Cabang *"
          :placeholder="importScope.companyId ? 'Pilih cabang' : 'Pilih perusahaan dulu'"
          :options="branchOptions"
          :disabled="importBusy || !importScope.companyId"
          empty-text="Cabang belum tersedia untuk perusahaan dan akun ini."
        />
        <AppSearchSelect
          v-model="importScope.principalId"
          label="Principal *"
          :placeholder="importScope.branchId ? 'Pilih principal' : 'Pilih cabang dulu'"
          :options="principalOptions"
          :disabled="importBusy || !importScope.branchId"
          empty-text="Principal belum tersedia."
        />
        <AppSearchSelect
          v-model="importScope.salesId"
          label="Sales"
          placeholder="Opsional"
          :options="salesOptions"
          :disabled="importBusy || !importScope.branchId"
          empty-text="Sales belum tersedia."
        />
        <AppSearchSelect
          v-model="importScope.customerId"
          label="Customer"
          placeholder="Opsional"
          :options="customerOptions"
          :disabled="importBusy || !importScope.branchId"
          empty-text="Customer belum tersedia."
        />
      </div>
      <p class="mt-3 text-xs text-[var(--workflow-muted)]">
        Pilih perusahaan, cabang, dan principal sebelum memilih file. Sales dan customer hanya dipakai untuk membatasi file satu sales/customer;
        untuk file banyak customer, biarkan customer kosong lalu gunakan mapping pada tabel validasi jika kode eksternal belum dikenal.
      </p>
    </div>

    <div class="mt-5 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
      <label class="rounded-2xl border border-[var(--workflow-border)] bg-[var(--workflow-subtle)] p-4">
        <span class="text-sm font-semibold text-[var(--workflow-muted)]">Pilih 2 File Sekaligus</span>
        <input class="mt-3 w-full text-sm text-[var(--workflow-ink)]" type="file" accept=".txt,text/plain" multiple :disabled="importBusy || !canStage || !importScopeReady" @change="handleBackendOrderFiles" />
        <span class="mt-2 block text-xs text-[var(--workflow-muted)]">
          Pilih <strong>H_ORDER</strong> untuk header dan <strong>D_ORDER</strong> untuk rincian.
        </span>
      </label>
      <div class="rounded-2xl border border-[var(--workflow-border)] bg-[var(--workflow-subtle)] p-4">
        <p class="text-sm font-semibold text-[var(--workflow-muted)]">File Terbaca</p>

          <p class="mt-3 text-sm text-[var(--workflow-ink)]">
            Header: <span class="font-semibold">{{ backendHeaderFile?.name || '-' }}</span>
          </p>
          <p class="mt-2 text-sm text-[var(--workflow-ink)]">
            Detail: <span class="font-semibold">{{ backendDetailFile?.name || '-' }}</span>
          </p>

      </div>
    </div>

    <div class="mt-5 flex flex-wrap gap-3">
      <button type="button" class="btn-primary" :disabled="importBusy || !canStage || !importScopeReady || !backendHeaderFile || !backendDetailFile" @click="uploadBackendPreview">
        {{ backendLoading ? 'Memuat...' : 'Tinjau File' }}
      </button>
      <p v-if="invalidSelected" role="status" class="text-sm text-amber-700 dark:text-amber-300">{{ invalidSelected }} nota pilihan masih perlu diperiksa sebelum impor.</p>
      <button
        type="button"
        class="btn-secondary"
        :disabled="!selected.length || !!invalidSelected || !canStage || backendProcessing || backendRevalidating"
        @click="processBackendBatch"
      >
        {{ backendProcessing ? 'Memproses...' : `Impor pilihan (${selected.length})` }}
      </button>
      <button
        type="button"
        class="btn-secondary"
        :disabled="!backendBatch?.id || backendBatch?.status === 'processed' || backendProcessing || backendRevalidating"
        @click="refreshBackendValidation"
      >
        {{ backendRevalidating ? 'Validasi...' : 'Refresh Validasi' }}
      </button>
    </div>

    <div v-if="backendSuccess" class="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 dark:border-emerald-400/40 dark:bg-emerald-500/10 dark:text-emerald-200">
      {{ backendSuccess }}
    </div>
    <div v-if="backendError" class="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800 dark:border-rose-400/40 dark:bg-rose-500/10 dark:text-rose-200">
      {{ backendError }}
    </div>

    <div v-if="backendBatch" class="mt-5 grid gap-4 md:grid-cols-5">
      <div class="rounded-2xl border border-[var(--workflow-border)] p-4">
        <p class="text-sm font-semibold text-[var(--workflow-muted)]">Batch</p>
        <p class="mt-2 font-bold text-[var(--workflow-ink)]">{{ backendBatch.import_code }}</p>
      </div>
      <div class="rounded-2xl border border-[var(--workflow-border)] p-4">
        <p class="text-sm font-semibold text-[var(--workflow-muted)]">Status</p>
        <p class="mt-2 font-bold text-[var(--workflow-ink)]">{{ backendBatch.status }}</p>
      </div>
      <div class="rounded-2xl border border-[var(--workflow-border)] p-4">
        <p class="text-sm font-semibold text-[var(--workflow-muted)]">Header Valid</p>
        <p class="mt-2 font-bold text-[var(--workflow-ink)]">{{ backendBatch.valid_header }} / {{ backendBatch.total_header }}</p>
      </div>
      <div class="rounded-2xl border border-[var(--workflow-border)] p-4">
        <p class="text-sm font-semibold text-[var(--workflow-muted)]">Detail Valid</p>
        <p class="mt-2 font-bold text-[var(--workflow-ink)]">{{ backendBatch.valid_detail }} / {{ backendBatch.total_detail }}</p>
      </div>
      <div class="rounded-2xl border border-[var(--workflow-border)] p-4">
        <p class="text-sm font-semibold text-[var(--workflow-muted)]">Error</p>
        <p class="mt-2 font-bold" :class="Number(backendBatch.error_count || 0) ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'">
          {{ backendBatch.error_count }}
        </p>
      </div>
    </div>

    <h3 class="mt-5 font-semibold">Preview</h3>
    <OrderImportPreview :headers="backendHeaders" :details="backendDetails" :imported="imported"
      :available="available" :selected="selected" :busy="backendProcessing || backendRevalidating" @toggle="toggle" @select-all="selectAll" />
    <details class="mt-4"><summary class="cursor-pointer text-sm font-semibold">Koreksi mapping</summary>
    <div v-for="preview in [{ label: 'Header Sales Order', rows: backendHeaders, header: true }, { label: 'Detail produk', rows: backendDetails, header: false }]" v-show="backendRows.length" :key="preview.label" class="mt-5 max-h-[32rem] overflow-auto rounded-2xl border border-[var(--workflow-border)]">
      <p class="px-4 py-3 font-semibold">{{ preview.label }} · {{ preview.rows.length }} baris</p>
      <table class="min-w-full text-left text-sm">
        <thead class="bg-[var(--workflow-subtle)] text-xs uppercase tracking-[0.12em] text-[var(--workflow-muted)]">
          <tr>
            <th v-if="preview.header" class="px-4 py-4"><input type="checkbox" aria-label="Pilih semua nota valid" :checked="allSelected" :indeterminate="selected.length > 0 && !allSelected" :disabled="backendProcessing || backendRevalidating || !available.size" @change="selectAll($event.target.checked)" /></th>
            <th class="px-4 py-4">Baris</th>
            <th class="px-4 py-4">No Order</th>
            <th class="px-4 py-4">Customer</th>
            <th class="px-4 py-4">Kode External</th>
            <th class="px-4 py-4">Produk</th><th v-if="!preview.header" class="px-4 py-4">Jumlah</th>
            <th class="px-4 py-4">Status</th>
            <th class="px-4 py-4">Catatan</th>
            <th class="px-4 py-4">Mapping</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--workflow-border)]">
          <tr v-for="row in preview.rows" :key="row.id" :class="{ 'imported-preview-row': imported.has(row.order_no) }">
            <td v-if="preview.header" class="px-4 py-4"><input type="checkbox" :aria-label="`Pilih nota ${row.order_no}`" :checked="selected.includes(row.id)" :disabled="backendProcessing || backendRevalidating || !selectable.has(row.id)" @change="toggle(row.id, $event.target.checked)" /></td>
            <td class="px-4 py-4 text-[var(--workflow-muted)]">{{ row.row_number }}</td>
            <td class="px-4 py-4 font-semibold text-[var(--workflow-ink)]">{{ row.order_no || '-' }}</td>
            <td class="px-4 py-4 text-[var(--workflow-ink)]">{{ row.customer_code || '-' }}</td>
            <td class="px-4 py-4 text-[var(--workflow-muted)]">{{ getExternalCode(row) || '-' }}</td>
            <td class="px-4 py-4 text-[var(--workflow-ink)]">{{ row.product_code || '-' }}</td><td v-if="!preview.header" class="px-4 py-4">{{ row.quantity }} {{ row.uom_text }}</td>
            <td class="px-4 py-4">
              <span
                class="rounded-full px-3 py-1 text-xs font-bold"
                :class="row.validation_status === 'valid' ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200' : 'bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200'"
              >
                {{ imported.has(row.order_no) ? 'Sudah diimpor' : row.validation_status }}
              </span>
            </td>
            <td class="max-w-[360px] px-4 py-4 text-[var(--workflow-muted)]">{{ row.validation_message || '-' }}</td>
            <td class="min-w-[320px] px-4 py-4">
              <div v-if="row.validation_status !== 'valid' && !imported.has(row.order_no)" class="flex items-center gap-2">
                <AppSearchSelect
                  v-if="row.row_type === 'header'"
                  v-model="mappingDrafts[row.id].id_customer"
                  class="min-w-[260px]"
                  label=""
                  placeholder="Kode customer Budimas"
                  :options="customerOptions"
                  empty-text="Customer tidak ditemukan di cabang ini."
                />
                <input
                  v-else
                  v-model="mappingDrafts[row.id].kode_sku"
                  class="input h-10 min-w-[150px]"
                  placeholder="SKU Budimas"
                />
                <button type="button" class="btn-primary h-10 whitespace-nowrap" :disabled="mappingSaving[row.id]" @click="saveMapping(row)">
                  {{ mappingSaving[row.id] ? 'Simpan...' : 'Simpan' }}
                </button>
              </div>
              <span v-else class="text-xs text-[var(--workflow-muted)]">-</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    </details>
    <div v-if="scopedBackendBatches.length" class="mt-5">
      <h3 class="font-bold text-[var(--workflow-ink)]">Batch Terakhir</h3>
      <div class="mt-3 grid gap-3 lg:grid-cols-3">
        <button
          v-for="batch in scopedBackendBatches.slice(0, 6)"
          :key="batch.id"
          type="button"
          class="rounded-2xl border border-[var(--workflow-border)] p-4 text-left hover:border-[var(--ui-accent,#516d2f)]"
          :disabled="importBusy"
          @click="selectBackendBatch(batch)"
        >
          <p class="font-bold text-[var(--workflow-ink)]">{{ batch.import_code }}</p>
          <p class="mt-1 text-xs text-[var(--workflow-muted)]">
            {{ batch.status }} - error {{ batch.error_count }} - detail {{ batch.total_detail }}
          </p>
        </button>
      </div>
    </div>
  </section>

  <section class="mt-6 grid gap-4 md:grid-cols-4">
    <div class="panel p-5">
      <p class="text-sm font-semibold text-[var(--workflow-muted)]">Total Baris</p>
      <p class="mt-3 text-2xl font-bold text-[var(--workflow-ink)]">{{ formatNumber(validation.totalRows) }}</p>
    </div>
    <div class="panel p-5">
      <p class="text-sm font-semibold text-[var(--workflow-muted)]">Kolom Terbaca</p>
      <p class="mt-3 text-2xl font-bold text-[var(--workflow-ink)]">{{ formatNumber(validation.totalColumns) }}</p>
    </div>
    <div class="panel p-5">
      <p class="text-sm font-semibold text-[var(--workflow-muted)]">Wajib Kosong</p>
      <p class="mt-3 text-2xl font-bold" :class="validation.missingRequiredRows ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'">
        {{ formatNumber(validation.missingRequiredRows) }}
      </p>
    </div>
    <div class="panel p-5">
      <p class="text-sm font-semibold text-[var(--workflow-muted)]">Kunci Duplikat</p>
      <p class="mt-3 text-2xl font-bold" :class="validation.duplicateKeys ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'">
        {{ formatNumber(validation.duplicateKeys) }}
      </p>
    </div>
  </section>

  <section class="panel mt-6 overflow-hidden">
    <div class="flex flex-col gap-3 border-b border-[var(--workflow-border)] p-5 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <h2 class="text-xl font-bold text-[var(--workflow-ink)]">Preview Data</h2>
        <p class="mt-1 text-sm text-[var(--workflow-muted)]">
          Maksimal 12 baris dan 10 kolom pertama.
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn-secondary" :disabled="!rows.length" @click="downloadPreview">Download Preview</button>
        <span v-if="rows.length" class="workflow-badge" role="status">{{ validation.ready ? 'Valid' : 'Perlu diperiksa' }}</span>
      </div>
    </div>

    <div v-if="!rows.length" class="p-8 text-center text-sm text-[var(--workflow-muted)]">
      Upload file {{ selectedType.title }} untuk melihat preview di sini.
    </div>

    <div v-else class="overflow-x-auto">
      <table class="min-w-full text-left text-sm">
        <thead class="bg-[var(--workflow-subtle)] text-xs uppercase tracking-[0.12em] text-[var(--workflow-muted)]">
          <tr>
            <th class="px-4 py-4">Baris</th>
            <th v-for="column in previewColumns" :key="column" class="px-4 py-4">{{ column }}</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--workflow-border)]">
          <tr v-for="row in previewRows" :key="row.__rowNumber" class="hover:bg-[var(--workflow-subtle)]">
            <td class="px-4 py-4 font-semibold text-[var(--workflow-muted)]">{{ row.__rowNumber }}</td>
            <td v-for="column in previewColumns" :key="column" class="max-w-[220px] truncate px-4 py-4 text-[var(--workflow-ink)]">
              {{ row[column] || '-' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  </div>
</template>

<style scoped>
.import-format-card:hover,
.import-format-card[data-selected='true'] {
  border-color: var(--ui-accent, #516d2f);
}

.import-format-card[data-selected='true'] {
  background: var(--ui-accent-subtle, var(--workflow-subtle));
}
</style>
