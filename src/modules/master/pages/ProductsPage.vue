<script setup>
import { withFilterLoading } from '@/api/requestActivity';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import {
  bulkUpdateProductPrices,
  createProductBrand,
  createProductDetail,
  createProductSubbrand,
  getBranches,
  getProductBrands,
  getProductCategories,
  getProductCompletenessSummary,
  getProductSubbrands,
  getProductPriceTypes,
  getProductPpnOptions,
  getProductStatuses,
  getPrincipalPriceRows,
  getProductPriceTimeline,
  getPrincipals,
  getProductDetail,
  getProducts,
  deleteProductDetail,
  updateProductDetail
} from '@/api/master';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { getLoginBranchId, getRowCompanyId, isSuperUser } from '@/utils/accessScope';
import { useAuthStore } from '@/stores/auth';
import { hasMenuAction } from '@/utils/permissionAccess';
import AppDrawer from '@/shared/components/AppDrawer.vue';
import AppEmptyState from '@/shared/components/AppEmptyState.vue';
import AppFormField from '@/shared/components/AppFormField.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import EanScanner from '@/shared/components/EanScanner.vue';
import ProductTaxBulkModal from '../components/ProductTaxBulkModal.vue';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const submitRefresh = useActiveListRefresh(submit, { scope: () => [filters] });



const auth = useAuthStore();
const canCreateProduct = computed(() => hasMenuAction(auth, 'm.master-data.pr', 'create'));
const canUpdateProduct = computed(() => hasMenuAction(auth, 'm.master-data.pr', 'update'));
const canDeleteProduct = computed(() => hasMenuAction(auth, 'm.master-data.pr', 'delete'));
const canCreateUom = computed(() => hasMenuAction(auth, 'm.master-data.pr', 'create'));
const canDeleteUom = computed(() => hasMenuAction(auth, 'm.master-data.pr', 'delete'));
const canCreateCompleteProduct = computed(() => canCreateProduct.value && canCreateUom.value && canUpdateProduct.value);
const canCreateBrand = computed(() => hasMenuAction(auth, 'm.master-data.pr', 'create'));
const canCreateSubbrand = computed(() => hasMenuAction(auth, 'm.master-data.sb', 'create'));
const canSetBulkTax = computed(() => hasMenuAction(auth, 'm.master-data.pp', 'update'));
const taxBulkOpen = ref(false), taxBulkMessage = ref('');
async function taxBulkSaved(result) { taxBulkMessage.value = `PPN untuk ${result.updated} produk berhasil disimpan.`; await loadProductMetaOptions(); if(filters.principalId) await submit(); }

const filters = reactive({
  search: '',
  principalId: '',
  status: 'active'
});

const products = ref([]);
const principals = ref([]);
const branches = ref([]);
const loginBranchId = computed(() => getLoginBranchId(auth.user));
const loginBranch = computed(() => branches.value.find((item) => String(item.id) === String(loginBranchId.value || '')));
const loading = ref(false);
const loadingPrincipals = ref(false);
const error = ref('');
const hasSubmitted = ref(false);
const drawerOpen = ref(false);
const detailLoading = ref(false);
const detailError = ref('');
const selectedProduct = ref(null);
const editProductDraft = ref(null);
const productDrawerMode = ref('detail');
const productSaveLoading = ref(false);
const productSaveMessage = ref('');
const productUoms = ref([]);
const uomDraft = reactive({
  id: '',
  kode: '',
  nama: '',
  kode_ean: '',
  level: 1,
  faktor_konversi: 1,
  packing_satuan: '',
  set_default_sales: 0,
  set_default_storage: 0
});
const uomChanges = ref([]);
let nextDraftUom = 0;
const uomMessage = ref('');
const productPrices = ref([]);
const priceDrafts = ref([]);
const productDeleteLoading = ref(false);
const bulkModalOpen = ref(false);
const bulkLoading = ref(false);
const bulkError = ref('');
const bulkSaveLoading = ref(false);
const bulkSaveMessage = ref('');
const bulkHistory = ref(null);
const bulkHistoryRequest = ref(0);
const bulkDraftKey = ref('');
const bulkDraftLoaded = ref(false);
const bulkDraftStorage = ref({});
const bulkPriceDrafts = ref([]);
const bulkPage = ref(1);
const bulkPageSize = ref(15);
const productBrands = ref([]);
const productCategories = ref([]);
const productSubbrands = ref([]);
const productStatuses = ref([]);
const productPriceTypes = ref([]);
const productPpnOptions = ref([]);
const completenessSummary = ref(null);

const brandOptions = computed(() =>
  productBrands.value.map((item) => ({
    value: String(item.id),
    label: item.nama || item.text || `Brand ${item.id}`
  }))
);

const categoryOptions = computed(() =>
  productCategories.value.filter(item => ['FOOD','NON FOOD'].includes(String(item.nama || item.text || '').trim().toUpperCase())).map((item) => ({
    value: String(item.id),
    label: item.nama || item.text || `Kategori ${item.id}`
  }))
);

const subbrandOptions = computed(() =>
  productSubbrands.value
    .filter((item) => {
      const selectedBrandId = editProductDraft.value?.id_brand;
      if (!selectedBrandId || !item.id_brand) return true;
      return String(item.id_brand) === String(selectedBrandId);
    })
    .map((item) => ({
      value: String(item.id),
      label: item.text || item.nama || `Sub-brand ${item.id}`
    }))
);

const statusOptions = computed(() =>
  productStatuses.value.map((item) => ({
    value: String(item.id),
    label: item.nama || item.text || `Status ${item.id}`
  }))
);

const ppnOptions = computed(() => [
  {value:'NON_PPN',label:'Non PPN — tidak dikenai PPN'},...productPpnOptions.value.filter(t=>(t.tax_group||'PPN')==='PPN').map((item) => ({
    value: String(item.id),
    label: item.text || `${item.nama || `Status PPN ${item.id}`} (${Number(item.persentase || 0)}%)`,
    rate: Number(item.persentase || 0)
  }))]
);


const principalOptions = computed(() =>
  principals.value
    .filter((item) => {
      if (isSuperUser(auth) || !loginBranch.value) return true;
      return String(item.id_perusahaan || item.company_id || '') === String(getRowCompanyId(loginBranch.value));
    })
    .map((item) => ({
      value: String(item.id),
      label: item.nama_principal || item.nama || `Principal ${item.id}`
    }))
);

const selectedPrincipalLabel = computed(() => {
  const found = principalOptions.value.find((item) => item.value === String(filters.principalId));
  return found?.label || 'Principal terpilih';
});

const bulkChangedCount = computed(() =>
  bulkPriceDrafts.value.filter((item) => String(item.harga ?? '') !== String(item.originalHarga ?? '')).length
);

const bulkTypes = computed(() => Array.from(new Map(bulkPriceDrafts.value.map(row => [
  row.id_tipe_harga, row.tipe_harga_nama || row.tipe_harga_kode || `Tipe ${row.id_tipe_harga}`
]))));
const bulkMatrix = computed(() => {
  const products = new Map();
  bulkPriceDrafts.value.forEach((row, index) => {
    if (!products.has(row.id_produk)) {
      products.set(row.id_produk, { id: row.id_produk, name: row.nama_produk, sku: row.kode_sku, prices: new Map() });
    }
    products.get(row.id_produk).prices.set(row.id_tipe_harga, index);
  });
  return Array.from(products.values());
});
const bulkTotalPages = computed(() => Math.max(1, Math.ceil(bulkMatrix.value.length / bulkPageSize.value)));
const bulkPageRows = computed(() => {
  const start = (bulkPage.value - 1) * bulkPageSize.value;
  return bulkMatrix.value.slice(start, start + bulkPageSize.value);
});

const summaryCards = computed(() => {
  const activeRows = products.value;
  const principalCount = new Set(activeRows.map((item) => item.id_principal).filter(Boolean)).size;
  const completeness = completenessSummary.value || {};

  return [
    {
      label: 'Produk Tampil',
      value: activeRows.length,
      note: 'Jumlah produk hasil query terakhir.'
    },
    {
      label: 'Principal Aktif',
      value: principalCount,
      note: 'Principal yang ikut muncul pada hasil saat ini.'
    },
    {
      label: 'Siap Order',
      value: completeness.ready_for_order || 0,
      note: 'Produk dengan brand, sub-brand, UOM, dan harga.'
    },
    {
      label: 'Belum Sub-brand',
      value: completeness.missing_subbrand || 0,
      note: 'Perlu dilengkapi agar promo cashback bisa terbaca.'
    }
  ];
});

const readinessWarnings = computed(() => {
  const data = completenessSummary.value;
  if (!data) return [];
  return [
    { label: 'Brand kosong', value: data.missing_brand },
    { label: 'Sub-brand kosong', value: data.missing_subbrand },
    { label: 'UOM kosong', value: data.missing_uom },
    { label: 'Harga tipe kosong', value: data.missing_price_type },
    { label: 'Belum mapping promo', value: data.without_promo_mapping }
  ].filter((item) => Number(item.value || 0) > 0);
});

const queryHint = computed(() => {
  if (!hasSubmitted.value) {
    return 'Gunakan filter principal atau cari nama/SKU produk untuk mulai memuat data.';
  }

  if (!products.value.length && !loading.value) {
    return 'Belum ada produk yang cocok dengan filter saat ini.';
  }

  return 'Menampilkan hasil terbatas agar halaman tetap ringan saat data produk besar.';
});

const productNumberFields = new Set([
  'harga_beli',
  'harga_jual',
  'kubikasiperbox',
  'kubikasiperkarton',
  'kubikasiperpieces',
  'isiperbox',
  'isiperkarton'
]);

const integerProductFields = new Set(['isiperbox', 'isiperkarton']);

function normalizeCategoryLetters(value) {
  const seen = new Set();
  return String(value || '')
    .toUpperCase()
    .split('')
    .filter((char) => {
      if (!/[A-Z]/.test(char) || seen.has(char)) return false;
      seen.add(char);
      return true;
    })
    .join('');
}

function normalizeNonNegativeNumber(value, options = {}) {
  const { fallback = 0, min = 0, integer = false } = options;

  if (value === '' || value === null || value === undefined) {
    return fallback;
  }

  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {
    return fallback;
  }

  const clampedValue = Math.max(min, numericValue);
  return integer ? Math.trunc(clampedValue) : clampedValue;
}

function normalizeProductFieldValue(field, value) {
  if (!productNumberFields.has(field)) {
    return value;
  }

  return normalizeNonNegativeNumber(value, {
    fallback: 0,
    integer: integerProductFields.has(field)
  });
}

const productColumns = [
  { key: 'id_status', label: 'Status', render: (row) => String(row.id_status) === '0' ? 'Nonaktif' : 'Aktif' },
  {
    key: 'identity',
    label: 'Produk',
    render: (row) => `${row.nama || '-'}${row.kode_sku ? ` (${row.kode_sku})` : ''}`
  },
  {
    key: 'nama_principal',
    label: 'Principal'
  },
  {
    key: 'brand',
    label: 'Brand'
  },
  {
    key: 'subbrand',
    label: 'Sub-brand',
    render: (row) => row.subbrand || row.subbrand_nama || '-'
  },
  {
    key: 'kategori',
    label: 'Kategori'
  },
  {
    key: 'kategori_customer',
    label: 'Izin Customer',
    render: (row) => normalizeCategoryLetters(row.kategori_customer) || 'Semua'
  },
  {
    key: 'harga_beli',
    label: 'Harga Beli',
    render: (row) =>
      row.harga_beli !== null && row.harga_beli !== undefined
        ? `Rp ${Number(row.harga_beli).toLocaleString('id-ID')}`
        : '-'
  },
  {
    key: 'harga_jual',
    label: 'Harga Jual',
    render: (row) =>
      row.harga_jual !== null && row.harga_jual !== undefined
        ? `Rp ${Number(row.harga_jual).toLocaleString('id-ID')}`
        : '-'
  },
  {
    key: 'ppn',
    label: 'Status PPN',
    render: (row) => row.ppn_nama ? `${row.ppn_nama} (${Number(row.ppn || 0)}%)` : `${Number(row.ppn || 0)}%`
  }
];

const uomColumns = [
  { key: 'kode_ean', label: 'Kode EAN' },
  {
    key: 'nama',
    label: 'UOM',
    render: (row) => `${row.nama || '-'}${row.kode ? ` (${row.kode})` : ''}`
  },
  {
    key: 'level',
    label: 'Level'
  },
  {
    key: 'faktor_konversi',
    label: 'Faktor Konversi'
  },
  {
    key: 'set_default_sales',
    label: 'Default Sales',
    render: (row) => (Number(row.set_default_sales) === 1 ? 'Ya' : 'Tidak')
  },
  {
    key: 'set_default_storage',
    label: 'Default Storage',
    render: (row) => (Number(row.set_default_storage) === 1 ? 'Ya' : 'Tidak')
  }
];

function resetUomDraft() {
  Object.assign(uomDraft, {
    id: '',
    kode: '',
    nama: '',
    kode_ean: '',
    level: 1,
    faktor_konversi: 1,
    packing_satuan: '',
    set_default_sales: 0,
    set_default_storage: 0
  });
}

function editUom(row) {
  Object.assign(uomDraft, {
    id: row?.localKey || row?.id || '',
    kode: row?.kode || '',
    nama: row?.nama || '',
    kode_ean: row?.kode_ean || '',
    level: row?.level ?? 1,
    faktor_konversi: row?.faktor_konversi ?? 1,
    packing_satuan: row?.packing_satuan || '',
    set_default_sales: Number(row?.set_default_sales || 0),
    set_default_storage: Number(row?.set_default_storage || 0)
  });
  uomMessage.value = '';
}

function normalizeProductDetailPayload(payload, row = null) {
  let candidate = payload;

  if (Array.isArray(candidate)) {
    candidate = candidate.find((item) => item && typeof item === 'object') || null;
  }

  if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
    if (Array.isArray(candidate.items)) {
      candidate = candidate.items.find((item) => item && typeof item === 'object') || candidate;
    } else if (Array.isArray(candidate.rows)) {
      candidate = candidate.rows.find((item) => item && typeof item === 'object') || candidate;
    } else if (Array.isArray(candidate.data)) {
      candidate = candidate.data.find((item) => item && typeof item === 'object') || candidate;
    }
  }

  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    candidate = {};
  }

  return {
    ...candidate,
    produk_id: candidate.produk_id || candidate.id || row?.id || null,
    id: candidate.id || candidate.produk_id || row?.id || null,
    nama: candidate.nama || row?.nama || '',
    kode_sku: candidate.kode_sku || row?.kode_sku || '',
    kode_external: candidate.kode_external || row?.kode_external || '',
    harga_beli:
      candidate.harga_beli !== null && candidate.harga_beli !== undefined
        ? candidate.harga_beli
        : row?.harga_beli ?? '',
    harga_jual:
      candidate.harga_jual !== null && candidate.harga_jual !== undefined
        ? candidate.harga_jual
        : row?.harga_jual ?? '',
    kubikasiperbox: candidate.kubikasiperbox ?? row?.kubikasiperbox ?? '',
    kubikasiperkarton: candidate.kubikasiperkarton ?? row?.kubikasiperkarton ?? '',
    kubikasiperpieces: candidate.kubikasiperpieces ?? row?.kubikasiperpieces ?? '',
    isiperbox: candidate.isiperbox ?? row?.isiperbox ?? '',
    isiperkarton: candidate.isiperkarton ?? row?.isiperkarton ?? '',
    satuan: candidate.satuan || row?.satuan || '',
    ppn:
      candidate.ppn !== null && candidate.ppn !== undefined
        ? candidate.ppn
        : row?.ppn ?? '',
    id_ppn: candidate.id_ppn ?? row?.id_ppn ?? '',
    id_pph:candidate.id_pph??row?.id_pph??'',pph:candidate.pph??row?.pph??0,
    kategori_customer: normalizeCategoryLetters(candidate.kategori_customer ?? row?.kategori_customer ?? ''),
    ppn_nama: candidate.ppn_nama || row?.ppn_nama || '',
    brand_nama: candidate.brand_nama || row?.brand || '',
    kategori_nama: candidate.kategori_nama || row?.kategori || '',
    subbrand_nama: candidate.subbrand_nama || row?.subbrand || '',
    id_subbrand: candidate.id_subbrand ?? row?.id_subbrand ?? '',
    external_mappings: normalizeList(candidate.external_mappings),
    uoms: normalizeList(candidate.uoms),
    prices: normalizeList(candidate.prices)
  };
}

function emptyProductDraft() {
  return {
    id_principal: filters.principalId ? String(filters.principalId) : '',
    nama: '',
    kode_sku: '',
    kode_ean: '',
    kode_external: '',
    harga_beli: '',
    harga_jual: '',
    id_ppn: '',id_pph:'',pph:0,
    ppn: '0',
    keterangan: '',
    satuan: '',
    kubikasiperbox: '',
    kubikasiperkarton: '',
    kubikasiperpieces: '',
    isiperbox: '',
    isiperkarton: '',
    id_brand: '',
    id_kategori: '',
    id_subbrand: '',
    id_status: '1',
    kategori_customer: ''
  };
}

function makeProductDraft(detailPayload = {}) {
  return {
    id_principal: detailPayload?.id_principal ? String(detailPayload.id_principal) : '',
    nama: detailPayload?.nama || '',
    kode_sku: detailPayload?.kode_sku || '',
    kode_ean: detailPayload?.kode_ean || '',
    kode_external: detailPayload?.kode_external || '',
    harga_beli: detailPayload?.harga_beli ?? '',
    harga_jual: detailPayload?.harga_jual ?? '',
    ppn: detailPayload?.ppn ?? '',
    id_ppn: detailPayload?.id_ppn ? String(detailPayload.id_ppn) : detailPayload?.ppn===0?'NON_PPN':'',
    id_pph:detailPayload?.id_pph?String(detailPayload.id_pph):'',pph:detailPayload?.pph??0,
    keterangan: detailPayload?.keterangan || '',
    satuan: detailPayload?.satuan || '',
    kubikasiperbox: detailPayload?.kubikasiperbox ?? '',
    kubikasiperkarton: detailPayload?.kubikasiperkarton ?? '',
    kubikasiperpieces: detailPayload?.kubikasiperpieces ?? '',
    isiperbox: detailPayload?.isiperbox ?? '',
    isiperkarton: detailPayload?.isiperkarton ?? '',
    id_brand: detailPayload?.id_brand ? String(detailPayload.id_brand) : '',
    id_kategori: detailPayload?.id_kategori ? String(detailPayload.id_kategori) : '',
    id_subbrand: detailPayload?.id_subbrand ? String(detailPayload.id_subbrand) : '',
    id_status: detailPayload?.id_status !== null && detailPayload?.id_status !== undefined ? String(detailPayload.id_status) : '',
    kategori_customer: normalizeCategoryLetters(detailPayload?.kategori_customer || '')
  };
}

function buildProductPayload() {
  const payload = { ...(editProductDraft.value || {}) };
  if (payload.id_ppn === 'NON_PPN') {payload.id_ppn = null; payload.ppn = 0;}
  payload.kategori_customer = normalizeCategoryLetters(payload.kategori_customer);
  ['id_principal', 'id_brand', 'id_kategori', 'id_subbrand', 'id_ppn', 'id_pph', 'id_status'].forEach((field) => {
    payload[field] = payload[field] || null;
  });
  const selectedPpn = ppnOptions.value.find((item) => item.value === String(payload.id_ppn || ''));
  if (selectedPpn) {
    payload.ppn = selectedPpn.rate;
  }
  productNumberFields.forEach((field) => {
    payload[field] = normalizeProductFieldValue(field, payload[field]);
  });
  return payload;
}

function buildPriceDrafts(existingPrices = [], priceTypes = []) {
  const existingMap = new Map(
    normalizeList(existingPrices).map((item) => [String(item.id_tipe_harga), item])
  );

  const merged = normalizeList(priceTypes).map((type) => {
    const existing = existingMap.get(String(type.id)) || {};
    return {
      id: existing.id || null,
      id_produk: existing.id_produk || null,
      id_tipe_harga: existing.id_tipe_harga || type.id,
      tipe_harga_nama: existing.tipe_harga_nama || type.nama || `Tipe ${type.id}`,
      tipe_harga_kode: existing.tipe_harga_kode || type.kode || '',
      harga: existing.harga ?? '',
      isNew: !existing.id
    };
  });

  if (merged.length) {
    return merged;
  }

  return normalizeList(existingPrices).map((item) => ({
    ...item,
    harga: item.harga ?? '',
    isNew: !item.id
  }));
}

async function createReferenceOption(type) {
  if (!['brand','subbrand'].includes(type)) return;
  if (type === 'brand' ? !canCreateBrand.value : !canCreateSubbrand.value) return;
  const label = type === 'brand' ? 'brand' : 'subbrand';
  const name = window.prompt(`Nama ${label} baru`);
  if (!name || !name.trim()) return;

  detailError.value = '';

  try {
    const response = type === 'brand'
      ? await createProductBrand({ nama: name.trim() })
      : await createProductSubbrand({ nama: name.trim(), id_brand: editProductDraft.value?.id_brand || null });
    const created = unwrapResponse(response);
    await loadProductMetaOptions();
    const createdId = created?.id || created?.result?.id;
    if (createdId && editProductDraft.value) {
      editProductDraft.value[
        type === 'brand' ? 'id_brand' : 'id_subbrand'
      ] = String(createdId);
    }
    productSaveMessage.value = `${label.charAt(0).toUpperCase()}${label.slice(1)} berhasil ditambahkan.`;
  } catch (err) {
    detailError.value = normalizeError(err, `${label} belum berhasil ditambahkan.`);
  }
}

async function loadPrincipals() {
  loadingPrincipals.value = true;

  try {
    const [principalResponse, branchResponse] = await Promise.all([getPrincipals(), getBranches()]);
    branches.value = normalizeList(unwrapResponse(branchResponse));
    principals.value = normalizeList(unwrapResponse(principalResponse));
    if (filters.principalId && !principalOptions.value.some((item) => item.value === String(filters.principalId))) {
      filters.principalId = '';
      products.value = [];
    }
  } catch (err) {
    error.value = normalizeError(err, 'Daftar principal belum bisa dimuat.');
    principals.value = [];
  } finally {
    loadingPrincipals.value = false;
  }
}

async function loadProductMetaOptions() {
  try {
    const [brandResponse, categoryResponse, subbrandResponse, statusResponse, priceTypeResponse, ppnResponse, completenessResponse] = await Promise.all([
      getProductBrands(),
      getProductCategories(),
      getProductSubbrands(),
      getProductStatuses(),
      getProductPriceTypes(),
      getProductPpnOptions({group:'PPN',for_products:1}),
      getProductCompletenessSummary()
    ]);

    productBrands.value = normalizeList(unwrapResponse(brandResponse));
    productCategories.value = normalizeList(unwrapResponse(categoryResponse));
    productSubbrands.value = normalizeList(unwrapResponse(subbrandResponse));
    productStatuses.value = normalizeList(unwrapResponse(statusResponse));
    productPriceTypes.value = normalizeList(unwrapResponse(priceTypeResponse));
    productPpnOptions.value = normalizeList(unwrapResponse(ppnResponse));
    completenessSummary.value = unwrapResponse(completenessResponse) || null;
  } catch (err) {
    error.value = normalizeError(err, 'Daftar referensi produk belum bisa dimuat.');
    productBrands.value = [];
    productCategories.value = [];
    productSubbrands.value = [];
    productStatuses.value = [];
    productPriceTypes.value = [];
    productPpnOptions.value = [];
    completenessSummary.value = null;
  }
}

function reset() {
  filters.search = '';
  filters.principalId = '';
  filters.status = 'active';
  return applyFilters();
}

function applyFilters() {
  return withFilterLoading(submit);
}

async function submit(background = false) {
  background = background === true;
  const refreshIsCurrent = submitRefresh(background, []);
  if (!background) hasSubmitted.value = true;
  if (!background) error.value = '';


  if (!background) loading.value = true;

  try {
    const response = await getProducts({
      search: filters.search.trim(),
      id_principal: filters.principalId,
      status: filters.status,
      limit: 50
    });
    if (background && !refreshIsCurrent()) return;

    products.value = normalizeList(unwrapResponse(response));
    return products.value;
  } catch (err) {
    if (background) return;
    error.value = normalizeError(err, 'Data master produk belum bisa dimuat.');
    products.value = [];
    return [];
  } finally {
    if (!background) loading.value = false;
  }
}

async function openDetail(row) {
  if (!row?.id) {
    return;
  }

  drawerOpen.value = true;
  productDrawerMode.value = 'detail';
  detailLoading.value = true;
  detailError.value = '';
  selectedProduct.value = null;
  editProductDraft.value = null;
  productSaveMessage.value = '';
  productUoms.value = [];
  uomChanges.value = [];
  resetUomDraft();
  uomMessage.value = '';
  productPrices.value = [];
  priceDrafts.value = [];

  try {
    const detailResponse = await getProductDetail(row.id);
    const detailPayload = normalizeProductDetailPayload(unwrapResponse(detailResponse), row);

    selectedProduct.value = detailPayload;
    editProductDraft.value = makeProductDraft(detailPayload);
    productUoms.value = detailPayload.uoms;
    productPrices.value = normalizeList(detailPayload.prices);
    priceDrafts.value = buildPriceDrafts(productPrices.value, productPriceTypes.value);
  } catch (err) {
    detailError.value = normalizeError(err, 'Detail produk belum bisa dimuat.');
  } finally {
    detailLoading.value = false;
  }
}

function openCreateProduct() {
  if (!canCreateCompleteProduct.value) return;
  drawerOpen.value = true;
  productDrawerMode.value = 'create';
  detailLoading.value = false;
  detailError.value = '';
  selectedProduct.value = {
    produk_id: null,
    id: null,
    nama: '',
    uoms: [],
    prices: []
  };
  editProductDraft.value = emptyProductDraft();
  productSaveMessage.value = '';
  productUoms.value = [];
  uomChanges.value = [];
  resetUomDraft();
  uomMessage.value = '';
  productPrices.value = [];
  priceDrafts.value = buildPriceDrafts([], productPriceTypes.value);
}

function closeDrawer() {
  drawerOpen.value = false;
}

watch(
  () => editProductDraft.value?.id_brand,
  (brandId, previousBrandId) => {
    if (!editProductDraft.value || String(brandId || '') === String(previousBrandId || '')) return;

    const selectedSubbrand = productSubbrands.value.find(
      (item) => String(item.id) === String(editProductDraft.value.id_subbrand || '')
    );

    if (selectedSubbrand?.id_brand && String(selectedSubbrand.id_brand) !== String(brandId || '')) {
      editProductDraft.value.id_subbrand = '';
    }
  }
);

async function saveProductDetail() {
  const isCreate = productDrawerMode.value === 'create';
  if (isCreate ? !canCreateCompleteProduct.value : !canUpdateProduct.value) return;
  if (productDrawerMode.value !== 'create' && !selectedProduct.value?.produk_id && !selectedProduct.value?.id) {
    return;
  }
  if ((uomDraft.id || uomDraft.kode.trim() || uomDraft.nama.trim()) && !saveUom()) return;

  const productId = selectedProduct.value.produk_id || selectedProduct.value.id;
  productSaveLoading.value = true;
  productSaveMessage.value = '';
  detailError.value = '';

  try {
    const payload = buildProductPayload();
    const previousPrices = new Map(productPrices.value.map(row => [String(row.id_tipe_harga), row.harga]));
    const changedPrices = priceDrafts.value.filter(row => isCreate || (
      row.harga !== '' && String(row.harga) !== String(previousPrices.get(String(row.id_tipe_harga)) ?? '')
    ));
    if (changedPrices.length) {
      payload.prices = changedPrices.map(row => ({
        id_tipe_harga: row.id_tipe_harga,
        harga: row.harga === '' ? payload.harga_jual ?? 0 : row.harga
      }));
    }
    const changes = [...uomChanges.value];
    if (isCreate && !productUoms.value.some(row => Number(row.level) === 1)) {
      changes.unshift({ kode: 'PCS', nama: 'Pieces', level: 1, faktor_konversi: 1 });
    }
    if (changes.length) payload.uom_changes = changes.map(({ localKey, ...row }) => row);

    const response = isCreate
      ? await createProductDetail(payload)
      : await updateProductDetail(productId, payload);

    const detailPayload = normalizeProductDetailPayload(unwrapResponse(response), selectedProduct.value);
    selectedProduct.value = detailPayload;
    editProductDraft.value = makeProductDraft(detailPayload);
    productUoms.value = detailPayload.uoms;
    productPrices.value = normalizeList(detailPayload.prices);

    uomChanges.value = [];
    resetUomDraft();
    uomMessage.value = '';
    priceDrafts.value = buildPriceDrafts(productPrices.value, productPriceTypes.value);
    productDrawerMode.value = 'detail';
    productSaveMessage.value = isCreate
      ? 'Produk berhasil ditambahkan lengkap dengan default UOM dan harga per tipe.'
      : 'Data produk berhasil diperbarui.';

    if (hasSubmitted.value) {
      await submit();
    }
  } catch (err) {
    detailError.value = normalizeError(err, 'Data produk belum berhasil disimpan.');
  } finally {
    productSaveLoading.value = false;
  }
}

async function removeProduct() {
  if (!canDeleteProduct.value) return;
  const productId = selectedProduct.value?.produk_id || selectedProduct.value?.id;
  if (!productId) return;

  productDeleteLoading.value = true;
  productSaveMessage.value = '';
  detailError.value = '';

  try {
    await deleteProductDetail(productId);
    drawerOpen.value = false;
    if (hasSubmitted.value) {
      await submit();
    }
  } catch (err) {
    detailError.value = normalizeError(err, 'Produk belum berhasil dihapus. Pastikan produk belum dipakai transaksi.');
  } finally {
    productDeleteLoading.value = false;
  }
}

function saveUom() {
  detailError.value = '';
  if (uomDraft.id ? !canUpdateProduct.value : !canCreateUom.value) return false;

  const kode = uomDraft.kode.trim();
  const nama = uomDraft.nama.trim();
  const kode_ean = uomDraft.kode_ean.trim();
  if (kode_ean && !/^(?:[0-9]{8}|[0-9]{12,14})$/.test(kode_ean)) {
    detailError.value = 'Kode EAN UOM harus berisi 8, 12, 13, atau 14 digit.';
    return false;
  }
  const level = Number(uomDraft.level);
  const faktor_konversi = Number(uomDraft.faktor_konversi);
  if (!kode || !nama || (!Number.isInteger(level) || level < 1 || level > 99) || !Number.isSafeInteger(faktor_konversi)
      || faktor_konversi < 1 || (level === 1 && faktor_konversi !== 1)) {
    detailError.value = 'Isi kode, nama, dan konversi UOM yang valid. UOM level 1 memakai konversi 1.';
    return false;
  }
  const key = uomDraft.id || `uom-${++nextDraftUom}`;
  const index = productUoms.value.findIndex(row => (row.localKey || row.id) === key);
  if (productUoms.value.some((row, rowIndex) => rowIndex !== index
      && (Number(row.level) === level || String(row.kode).toUpperCase() === kode.toUpperCase()))) {
    detailError.value = 'Kode dan level UOM harus berbeda dari baris lainnya.';
    return false;
  }
  const previous = productUoms.value[index];
  const row = { id: previous?.id ?? null, localKey: key, kode, nama, kode_ean, level, faktor_konversi };
  if (index === -1) productUoms.value.push(row);
  else productUoms.value.splice(index, 1, row);
  uomChanges.value = [...uomChanges.value.filter(item => item.localKey !== key), row];
  resetUomDraft();
  uomMessage.value = 'Perubahan UOM akan disimpan bersama produk.';
  return true;
}

function removeUom(row) {
  if (row.id && !canDeleteUom.value) return;
  const key = row.localKey || row.id;
  productUoms.value = productUoms.value.filter(item => (item.localKey || item.id) !== key);
  uomChanges.value = uomChanges.value.filter(item => item.localKey !== key);
  if (row.id) uomChanges.value.push({ localKey: key, id: row.id, delete: true });
  if (uomDraft.id === key) resetUomDraft();
  uomMessage.value = 'Perubahan UOM akan disimpan bersama produk.';
}

function updatePriceDraft(index, value) {
  priceDrafts.value[index] = {
    ...priceDrafts.value[index],
    harga: normalizeNonNegativeNumber(value, { fallback: 0 })
  };
}

async function loadBulkPriceRows() {
  if (!filters.principalId) {
    bulkPriceDrafts.value = [];
    bulkPage.value = 1;
    return;
  }

  bulkLoading.value = true;
  bulkError.value = '';

  try {
    const response = await getPrincipalPriceRows(filters.principalId, {
      search: filters.search.trim(),
      limit: 300
    });

    const rows = normalizeList(unwrapResponse(response));
    bulkPriceDrafts.value = rows.map((item) => ({
      ...item,
      originalHarga: item.harga ?? '',
      harga: item.harga ?? ''
    }));
    let conflicts = 0;
    bulkPriceDrafts.value.forEach(row => {
      const draft = bulkDraftStorage.value[bulkRowKey(row)];
      if (!draft) return;
      if (String(draft.originalHarga) === String(row.originalHarga)) row.harga = draft.harga;
      else conflicts++;
    });
    if (conflicts) bulkSaveMessage.value = `${conflicts} harga dasar sudah berubah. Tinjau dan isi ulang baris tersebut.`;
    bulkPage.value = 1;
  } catch (err) {
    bulkError.value = normalizeError(err, 'Daftar harga principal belum bisa dimuat.');
    bulkPriceDrafts.value = [];
    bulkPage.value = 1;
  } finally {
    bulkLoading.value = false;
  }
}

async function openBulkModal() {
  if (!canUpdateProduct.value) return;
  if (!filters.principalId) {
    error.value = 'Pilih principal dulu sebelum membuka bulk maintenance harga.';
    return;
  }

  bulkHistory.value = null;
  bulkModalOpen.value = true;
  bulkSaveMessage.value = '';
  const userId = auth.user?.id ?? auth.user?.id_user ?? auth.user?.username;
  bulkDraftKey.value = userId ? `budimas:price-draft:${userId}:${filters.principalId}` : '';
  bulkDraftLoaded.value = false;
  bulkDraftStorage.value = {};
  try {
    if (bulkDraftKey.value) {
      const stored = JSON.parse(localStorage.getItem(bulkDraftKey.value) || '{}');
      bulkDraftStorage.value = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
      bulkDraftLoaded.value = true;
    }
  } catch {
    bulkSaveMessage.value = 'Draf browser tidak dapat dibaca.';
  }
  await loadBulkPriceRows();
}

function closeBulkModal() {
  bulkModalOpen.value = false;
  bulkHistoryRequest.value++;
}

function bulkRowKey(row) {
  return `${row.id_produk}-${row.id_tipe_harga}`;
}

function persistBulkDraft(rows, applied = false) {
  if (!bulkDraftLoaded.value) return;
  const draft = { ...bulkDraftStorage.value };
  rows.forEach(row => {
    const key = bulkRowKey(row);
    if (applied || String(row.harga) === String(row.originalHarga)) delete draft[key];
    else draft[key] = { harga: row.harga, originalHarga: row.originalHarga };
  });
  localStorage.setItem(bulkDraftKey.value, JSON.stringify(draft));
  bulkDraftStorage.value = draft;
}

function saveBulkDraft() {
  bulkError.value = '';
  try {
    if (!bulkDraftLoaded.value) throw new Error('Draf browser tidak tersedia.');
    if (bulkPriceDrafts.value.some(row => row.harga === '')) throw new Error('Isi nominal harga sebelum menyimpan draf.');
    persistBulkDraft(bulkPriceDrafts.value);
    bulkSaveMessage.value = 'Draf disimpan di browser ini. Harga ERP belum berubah.';
  } catch (err) {
    bulkError.value = err.message;
  }
}

async function openBulkHistory(product) {
  const requestId = ++bulkHistoryRequest.value;
  bulkHistory.value = { product, rows: [], loading: true, error: '' };
  try {
    const response = await getProductPriceTimeline(product.id);
    if (requestId === bulkHistoryRequest.value) {
      bulkHistory.value = { product, rows: normalizeList(unwrapResponse(response)), loading: false, error: '' };
    }
  } catch (err) {
    if (requestId === bulkHistoryRequest.value) {
      bulkHistory.value = { product, rows: [], loading: false, error: normalizeError(err, 'Riwayat harga belum bisa dimuat.') };
    }
  }
}

function priceHistoryDate(value) {
  return value ? new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta'
  }).format(new Date(value)) : 'Masih berlaku';
}

function updateBulkPriceDraft(index, value) {
  bulkPriceDrafts.value[index] = {
    ...bulkPriceDrafts.value[index],
    harga: value
  };
}

function goToBulkPage(page) {
  bulkPage.value = Math.min(Math.max(1, page), bulkTotalPages.value);
}

async function saveBulkPrices() {
  if (!canUpdateProduct.value) return;
  const changedRows = bulkPriceDrafts.value.filter(
    (item) => String(item.harga ?? '') !== String(item.originalHarga ?? '')
  );

  if (!changedRows.length) {
    bulkSaveMessage.value = 'Belum ada perubahan harga yang perlu disimpan.';
    return;
  }

  if (changedRows.some(row => row.harga === '' || !Number.isFinite(Number(row.harga)) || Number(row.harga) < 0)) {
    bulkError.value = 'Isi nominal harga yang valid.';
    return;
  }
  bulkSaveLoading.value = true;
  bulkError.value = '';
  bulkSaveMessage.value = '';

  try {
    const response = await bulkUpdateProductPrices({
      updates: changedRows.map((item) => ({
        id_produk: item.id_produk,
        id_tipe_harga: item.id_tipe_harga,
        harga: Number(item.harga),
        original_harga: item.originalHarga
      }))
    });

    const payload = unwrapResponse(response) || {};
    const updatedRows = normalizeList(payload.updated_rows);
    const updatedMap = new Map(updatedRows.map((item) => [`${item.id_produk}-${item.id_tipe_harga}`, item]));

    bulkPriceDrafts.value = bulkPriceDrafts.value.map((item) => {
      const key = `${item.id_produk}-${item.id_tipe_harga}`;
      const updated = updatedMap.get(key);
      if (!updated) {
        return item;
      }

      return {
        ...item,
        ...updated,
        harga: updated.harga ?? item.harga,
        originalHarga: updated.harga ?? item.originalHarga
      };
    });

    bulkSaveMessage.value = `${payload.updated_count || updatedRows.length} harga berhasil diterapkan.`;
    try {
      persistBulkDraft(changedRows, true);
    } catch {
      bulkSaveMessage.value += ' Draf lama belum bisa dibersihkan dari browser.';
    }

    if (hasSubmitted.value) {
      await submit();
    }
  } catch (err) {
    bulkError.value = normalizeError(err, 'Bulk maintenance harga belum berhasil disimpan.');
  } finally {
    bulkSaveLoading.value = false;
  }
}

onMounted(async () => {
  await Promise.all([loadPrincipals(), loadProductMetaOptions()]);
  await submit();
});

watch([bulkTotalPages, bulkPageSize], () => {
  if (bulkPage.value > bulkTotalPages.value) {
    bulkPage.value = bulkTotalPages.value;
  }
});
</script>

<template>
  <div class="space-y-6">
    <!-- HEADER -->
    <PageHeader title="Master Produk">
      <div class="flex flex-wrap gap-2">
        <button v-if="canSetBulkTax" class="rounded-2xl border border-brand-300 px-4 py-2 text-sm font-semibold text-brand-700 dark:text-brand-300" @click="taxBulkOpen=true">Atur PPN Massal</button>
        <button
          v-if="canUpdateProduct"
          class="rounded-2xl border border-brand-200 bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-100"
          :disabled="!filters.principalId"
          @click="openBulkModal"
        >
          Update Harga Massal
        </button>

        <button
          v-if="canCreateCompleteProduct"
          class="rounded-2xl bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700"
          @click="openCreateProduct"
        >
          + Produk
        </button>
      </div>
    </PageHeader>

    <p v-if="taxBulkMessage" role="status" class="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{{taxBulkMessage}}</p>
    <ProductTaxBulkModal v-if="canSetBulkTax" :open="taxBulkOpen" :initial-principal="filters.principalId" :principal-options="principalOptions" @close="taxBulkOpen=false" @saved="taxBulkSaved" />
    <!-- KPI -->
    <section class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <article
        v-for="card in summaryCards"
        :key="card.label"
        class="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950"
      >
        <p class="text-xs font-semibold uppercase tracking-[0.25em] text-slate-400">
          {{ card.label }}
        </p>
        <p class="mt-3 text-3xl font-bold text-slate-950 dark:text-white">
          {{ Number(card.value || 0).toLocaleString('id-ID') }}
        </p>
      </article>
    </section>

    <section
      v-if="readinessWarnings.length"
      class="rounded-3xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
    >
      <p class="font-semibold">Audit kesiapan master produk</p>
      <p class="mt-1">
        Masih ada
        <span v-for="(item, index) in readinessWarnings" :key="item.label">
          <strong>{{ Number(item.value || 0).toLocaleString('id-ID') }}</strong> {{ item.label }}<span v-if="index < readinessWarnings.length - 1">, </span>
        </span>.
        Lengkapi bagian ini agar order, UOM, harga, dan promo cashback bertingkat lebih aman.
      </p>
    </section>

    <!-- FILTER -->
    <section class="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950">
      <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1fr_180px_auto_auto]">
        <input
          v-model="filters.search"
          type="text"
          placeholder="Cari produk / SKU"
          class="rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-brand-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          @keyup.enter="applyFilters"
        />

        <AppSearchSelect
          v-model="filters.principalId"
          placeholder="Pilih principal"
          :options="principalOptions"
        />

        <label class="block text-sm">
          <span class="mb-1 block text-slate-500 dark:text-slate-400">Status</span>
          <select v-model="filters.status" @change="applyFilters" class="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
            <option value="all">Semua</option>
          </select>
        </label>

        <button
          class="rounded-2xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white hover:bg-brand-700"
          @click="applyFilters"
        >
          Tampilkan
        </button>

        <button
          class="rounded-2xl border border-slate-200 px-5 py-3 text-sm text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          @click="reset"
        >
          Reset
        </button>
      </div>
    </section>

    <!-- ERROR -->
    <section
      v-if="error"
      class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
    >
      {{ error }}
    </section>

    <!-- TABLE -->
    <section class="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950">
      <div class="mb-4 flex items-center justify-between">
        <h3 class="text-base font-semibold text-slate-900 dark:text-white">
          Data Produk
        </h3>

        <span class="text-sm text-slate-500">
          {{ products.length }} data
        </span>
      </div>

      <div
        v-if="hasSubmitted || loading"
        class="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800"
      >
        <AppTable
          :rows="products"
          :columns="productColumns"
          :loading="loading"
          :clickable-rows="true"
          @row-click="openDetail"
        />
      </div>

      <AppEmptyState
        v-else
        title="Belum ada data"
      />
    </section>

    <!-- MODAL DETAIL PRODUK -->
    <AppModal
      :open="drawerOpen"
      :title="productDrawerMode === 'create' ? 'Tambah Produk' : selectedProduct?.nama || 'Detail Produk'"
      size="6xl"
      @close="closeDrawer"
    >
      <div v-if="detailLoading" class="text-sm text-slate-500">
        Loading...
      </div>

      <div v-else-if="detailError" class="text-sm text-rose-600">
        {{ detailError }}
      </div>

      <div v-if="!detailLoading && selectedProduct" class="space-y-6">
        <!-- FORM / DETAIL -->
        <fieldset :disabled="productDrawerMode === 'create' ? !canCreateCompleteProduct : !canUpdateProduct" class="contents">
        <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <AppFormField v-model="editProductDraft.nama" label="Nama Produk" />
          <AppFormField v-model="editProductDraft.kode_sku" label="Kode SKU" />
          <div class="space-y-2">
            <AppFormField v-model="editProductDraft.kode_ean" label="Kode EAN (opsional)" />
            <EanScanner @scan="editProductDraft.kode_ean = $event" />
          </div>
          <AppFormField
            v-model="editProductDraft.kode_external"
            label="Kode External"
            placeholder="Contoh: 4.140102.093, MCAB001"
          />
          <AppFormField v-model="editProductDraft.harga_beli" label="Harga Beli" type="number" />
          <AppFormField v-model="editProductDraft.harga_jual" label="Harga Jual" type="number" />
          <AppSearchSelect
            v-model="editProductDraft.id_ppn"
            label="Tipe PPN"
            :options="ppnOptions"
            :disabled="productDrawerMode === 'create' ? !canCreateCompleteProduct : !canUpdateProduct"
            placeholder="Pilih pajak kelompok PPN"
            empty-text="Pajak PPN aktif belum tersedia."
          />

          <AppSearchSelect v-model="editProductDraft.id_principal" label="Principal" :options="principalOptions" :disabled="productDrawerMode === 'create' ? !canCreateCompleteProduct : !canUpdateProduct" />
          <div class="space-y-2">
            <AppSearchSelect v-model="editProductDraft.id_brand" label="Brand" :options="brandOptions" :disabled="productDrawerMode === 'create' ? !canCreateCompleteProduct : !canUpdateProduct" />
            <button v-if="canCreateBrand" class="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50" @click="createReferenceOption('brand')">
              + Brand Baru
            </button>
          </div>
          <div class="space-y-2">
            <AppSearchSelect
              v-model="editProductDraft.id_subbrand"
              label="Sub-brand / Varian Promo"
              :options="subbrandOptions"
              :disabled="productDrawerMode === 'create' ? !canCreateCompleteProduct : !canUpdateProduct"
              placeholder="Pilih subbrand promo"
              empty-text="Sub-brand belum tersedia."
            />
            <button v-if="canCreateSubbrand" class="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50" @click="createReferenceOption('subbrand')">
              + Sub-brand Baru
            </button>
          </div>
          <div class="space-y-2">
            <AppSearchSelect v-model="editProductDraft.id_kategori" label="Kategori" :options="categoryOptions" :disabled="productDrawerMode === 'create' ? !canCreateCompleteProduct : !canUpdateProduct" />
          </div>
          <label class="block">
            <span class="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">
              Izin Customer A-Z
            </span>
            <input
              v-model="editProductDraft.kategori_customer"
              maxlength="26"
              placeholder="Contoh: ABC"
              class="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-brand-400 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              @input="editProductDraft.kategori_customer = normalizeCategoryLetters(editProductDraft.kategori_customer)"
            />
            <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Kosong berarti produk boleh untuk semua tipe customer.
            </p>
          </label>
        </div>
        </fieldset>

        <div v-if="productSaveMessage" class="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {{ productSaveMessage }}
        </div>

        <section class="grid gap-6 xl:grid-cols-2">
          <div class="rounded-3xl border border-slate-200 bg-slate-50 p-4">
            <div class="mb-3 flex items-center justify-between gap-3">
              <div>
                <h3 class="font-semibold text-slate-900">Harga per Tipe</h3>
                <p class="mt-1 text-xs text-slate-500">Harga kosong pada produk baru mengikuti Harga Jual.</p>
              </div>
            </div>
            <div class="space-y-2">
              <div v-for="(item, index) in priceDrafts" :key="`${item.id_tipe_harga}-${index}`" class="grid items-end gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:grid-cols-[1fr_140px]">
                <div>
                  <p class="text-sm font-semibold text-slate-800">{{ item.tipe_harga_nama || `Tipe ${item.id_tipe_harga}` }}</p>
                  <p class="text-xs text-slate-500">{{ item.tipe_harga_kode || '-' }}</p>
                </div>
                <AppFormField :model-value="item.harga" label="Harga" type="number" :disabled="!canUpdateProduct" @update:model-value="updatePriceDraft(index, $event)" />
              </div>
              <p v-if="!priceDrafts.length" class="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
                Tipe harga belum tersedia.
              </p>
            </div>
          </div>

          <div class="rounded-3xl border border-slate-200 bg-slate-50 p-4">
            <div class="mb-3">
              <h3 class="font-semibold text-slate-900">Setting UOM</h3>
              <p class="mt-1 text-xs text-slate-500">Produk baru minimal punya UOM level 1 agar inventory, opname, dan transfer tidak gagal.</p>
            </div>
            <div class="grid gap-3 sm:grid-cols-2">
              <AppFormField v-model="uomDraft.kode" label="Kode UOM" placeholder="PCS / BOX / CTN" :disabled="uomDraft.id ? !canUpdateProduct : !canCreateUom" />
              <AppFormField v-model="uomDraft.nama" label="Nama UOM" placeholder="Pieces" :disabled="uomDraft.id ? !canUpdateProduct : !canCreateUom" />
              <AppFormField v-model="uomDraft.kode_ean" label="Kode EAN UOM (opsional)" :disabled="uomDraft.id ? !canUpdateProduct : !canCreateUom" />
              <AppFormField v-model="uomDraft.level" label="Level" type="number" min="1" :disabled="uomDraft.id ? !canUpdateProduct : !canCreateUom" />
              <AppFormField v-model="uomDraft.faktor_konversi" label="Faktor Konversi" type="number" min="1" :disabled="uomDraft.id ? !canUpdateProduct : !canCreateUom" />
            </div>
            <button v-if="uomDraft.id ? canUpdateProduct : canCreateUom" class="mt-3 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" @click="saveUom">
              {{ uomDraft.id ? 'Perbarui di daftar' : 'Tambah ke daftar' }}
            </button>
            <div class="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <table class="min-w-full text-sm">
                <thead class="bg-slate-100 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th class="px-3 py-2">Kode</th>
                    <th class="px-3 py-2">Nama</th>
                    <th class="px-3 py-2">Level</th>
                    <th class="px-3 py-2">Konversi</th>
                    <th class="px-3 py-2">Kode EAN</th>
                    <th class="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  <tr v-if="!productUoms.length">
                    <td colspan="6" class="px-3 py-6 text-center text-slate-500">Belum ada UOM.</td>
                  </tr>
                  <tr v-for="item in productUoms" v-else :key="item.localKey || item.id">
                    <td class="px-3 py-2">{{ item.kode || '-' }}</td>
                    <td class="px-3 py-2">{{ item.nama || '-' }}</td>
                    <td class="px-3 py-2">{{ item.level || '-' }}</td>
                    <td class="px-3 py-2">{{ item.faktor_konversi || '-' }}</td>
                    <td class="px-3 py-2">{{ item.kode_ean || '-' }}</td>
                    <td class="px-3 py-2 text-right">
                      <button v-if="canUpdateProduct" class="mr-2 rounded-lg border px-2 py-1 text-xs" @click="editUom(item)">Edit</button>
                      <button v-if="canDeleteUom || !item.id" class="rounded-lg border border-rose-200 px-2 py-1 text-xs font-semibold text-rose-600 disabled:opacity-60" @click="removeUom(item)">
                        Hapus
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-if="uomMessage" class="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{{ uomMessage }}</p>
          </div>
        </section>

        <!-- ACTION -->
        <div class="flex flex-wrap gap-2 pt-4">
          <button
            v-if="productDrawerMode === 'create' ? canCreateCompleteProduct : canUpdateProduct"
            class="rounded-2xl bg-brand-600 px-5 py-2 text-sm font-semibold text-white"
            :disabled="productSaveLoading"
            @click="saveProductDetail"
          >
            Simpan Produk
          </button>

          <button
            class="rounded-2xl border border-slate-200 px-5 py-2 text-sm text-slate-600"
            @click="closeDrawer"
          >
            Tutup
          </button>

          <button
            v-if="productDrawerMode !== 'create' && canDeleteProduct"
            class="rounded-2xl border border-rose-200 px-5 py-2 text-sm text-rose-600"
            @click="removeProduct"
          >
            Hapus
          </button>
        </div>
      </div>
    </AppModal>

    <!-- BULK -->
    <AppModal
      :open="bulkModalOpen"
      size="6xl"
      title="Update Harga Massal"
      description="Kelola harga jual per tipe customer dan tinjau riwayat perubahan setiap produk."
      @close="closeBulkModal"
    >
      <div v-if="bulkHistory" class="space-y-4">
        <button class="rounded-xl border px-4 py-2" @click="bulkHistoryRequest++; bulkHistory = null">Kembali</button>
        <h3 class="font-semibold">Riwayat Harga · {{ bulkHistory.product.name }} · {{ bulkHistory.product.sku || '—' }}</h3>
        <p v-if="bulkHistory.loading">Memuat riwayat…</p>
        <p v-else-if="bulkHistory.error" class="text-rose-600">{{ bulkHistory.error }}</p>
        <p v-else-if="!bulkHistory.rows.length">Belum ada riwayat harga per tipe.</p>
        <div v-else class="overflow-auto">
          <table class="min-w-full text-sm">
            <thead class="sticky top-0 z-10 bg-slate-100 text-left dark:bg-slate-800">
              <tr><th class="p-3">Tipe harga</th><th class="p-3">Nominal</th><th class="p-3">Mulai (WIB)</th><th class="p-3">Berakhir (WIB)</th></tr>
            </thead>
            <tbody class="divide-y">
              <tr v-for="row in bulkHistory.rows" :key="row.id">
                <td class="p-3">{{ row.price_type || row.price_type_id }}</td>
                <td class="p-3">{{ row.amount == null ? '—' : Number(row.amount).toLocaleString('id-ID') }}</td>
                <td class="p-3">{{ priceHistoryDate(row.valid_from) }}</td>
                <td class="p-3">{{ priceHistoryDate(row.valid_to) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div v-else class="space-y-4">
        <div class="grid gap-3 sm:grid-cols-3">
          <div class="panel p-4"><p class="text-xs font-bold uppercase tracking-wide text-slate-500">Principal</p><p class="mt-1 font-semibold">{{ selectedPrincipalLabel }}</p></div>
          <div class="panel p-4"><p class="text-xs font-bold uppercase tracking-wide text-slate-500">Produk dimuat</p><p class="mt-1 font-semibold">{{ bulkMatrix.length }}</p></div>
          <div class="panel p-4"><p class="text-xs font-bold uppercase tracking-wide text-slate-500">Harga diubah</p><p class="mt-1 font-semibold">{{ bulkChangedCount }}</p></div>
        </div>
        <div class="max-h-[50vh] overflow-auto rounded-2xl border border-slate-200 dark:border-slate-700">
          <table class="min-w-full text-sm">
            <thead class="sticky top-0 z-10 bg-slate-100 text-left dark:bg-slate-800">
              <tr>
                <th class="p-3">Nama Produk</th><th class="p-3">SKU</th>
                <th v-for="[id, label] in bulkTypes" :key="id" class="min-w-28 p-3">{{ label }}</th>
                <th class="p-3">Riwayat</th>
              </tr>
            </thead>
            <tbody class="divide-y">
              <tr v-if="bulkLoading || !bulkPageRows.length"><td :colspan="bulkTypes.length + 3" class="p-6 text-center text-slate-500">{{ bulkLoading ? 'Memuat harga…' : 'Belum ada produk atau tipe harga.' }}</td></tr>
              <tr v-for="product in bulkPageRows" :key="product.id">
                <td class="p-3 font-medium">{{ product.name }}</td><td class="p-3">{{ product.sku }}</td>
                <td v-for="[id, label] in bulkTypes" :key="id" class="p-2">
                  <input v-if="product.prices.has(id)" :value="bulkPriceDrafts[product.prices.get(id)].harga"
                    :aria-label="`${product.sku} · ${label}`" type="number" min="0" step="any"
                    class="field min-w-24 text-right tabular-nums"
                    :disabled="bulkSaveLoading" @input="updateBulkPriceDraft(product.prices.get(id), $event.target.value)" />
                </td>
                <td class="p-2"><button class="rounded-lg border px-3 py-1.5" :disabled="bulkSaveLoading" @click="openBulkHistory(product)">Lihat</button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="bulkTotalPages > 1" class="flex items-center justify-between gap-2 text-sm">
          <button class="rounded-lg border px-3 py-2" :disabled="bulkPage <= 1" @click="goToBulkPage(bulkPage - 1)">Sebelumnya</button>
          <span>Halaman {{ bulkPage }} dari {{ bulkTotalPages }}</span>
          <button class="rounded-lg border px-3 py-2" :disabled="bulkPage >= bulkTotalPages" @click="goToBulkPage(bulkPage + 1)">Berikutnya</button>
        </div>
        <div v-if="bulkError" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{{ bulkError }}</div>
        <div v-if="bulkSaveMessage" class="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{{ bulkSaveMessage }}</div>
      </div>
      <template #footer>
        <div class="flex flex-wrap justify-end gap-2">
          <button class="btn-secondary" :disabled="bulkSaveLoading" @click="closeBulkModal">Tutup</button>
          <template v-if="!bulkHistory">
            <button class="btn-secondary" :disabled="bulkLoading || bulkSaveLoading || !bulkDraftLoaded" @click="saveBulkDraft">Simpan Draf</button>
            <button class="btn-primary" :disabled="bulkLoading || bulkSaveLoading || !bulkChangedCount" @click="saveBulkPrices">{{ bulkSaveLoading ? 'Menyimpan…' : 'Terapkan Harga' }}</button>
          </template>
        </div>
      </template>
    </AppModal>
  </div>
</template>
