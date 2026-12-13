<script setup>
import { allocateDiscountPreview } from '@/utils/orderDiscountAllocation';
import { useActiveRefresh } from '@/shared/utils/useActiveRefresh';
import { hasActiveRoleAction } from '@/utils/permissionAccess';
import { scopeBranchMasterRows } from '@/utils/businessFilterScope';

import { getCompanyOptionsForScope, getBranchOptionsForCompany } from '@/utils/filterScope';
import { activeSalesRows } from '@/utils/activeSales';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  createSalesOrder,
  getCustomerPlafons,
  getEditableSalesOrder,
  getSalesCustomers,
  getSalesOrderProducts,
  updateSalesOrder
} from '@/api/salesOrder';
import { getBranches, getCompanies, getPrincipals, getSales } from '@/api/master';
import { previewUnifiedPromoSalesOrder } from '@/api/promo';
import { useAuthStore } from '@/stores/auth';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import {
  branchMatchesCompany,
  getLoginBranchId,
  getLoginCompanyId,
  getLoginSalesUserId,
  getRowBranchIds,
  getRowCompanyId,
  getRowCompanyIds,
  isSuperUser,
  scopeRowsByLoginBranch,
  scopeSalesRowsByLogin,
  shouldLockToLoginSales
} from '@/utils/accessScope';
import { toLocalCompactDate, toLocalDateInputValue } from '@/utils/date';
import AppEmptyState from '@/shared/components/AppEmptyState.vue';
import AppFormField from '@/shared/components/AppFormField.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { productUoms, productUom, productUomLabel, productUomTotal, productUomQuantities, emptyProductUomValues, uomQuantity, largestProductUoms, formatProductStock } from '@/utils/productUom';

const router = useRouter();
const route = useRoute();
const auth = useAuthStore();
const minimumOrderDate = toLocalDateInputValue(new Date());

const form = reactive({
  branchId: '',
  companyId: '',
  salesUserId: '',
  customerId: '',
  principalIds: [],
  orderNo: '',
  billMode: 'JOIN',
  paymentMethod: '',
  orderDate: minimumOrderDate
});

const discountForm = reactive({
  promoIds: [],
  bonusQuantities: {},
  manualType: 'percent',
  manualPrincipalId: '',
  manualValue: '',
  manualNote: ''
});

const branchRows = ref([]);
const companyRows = ref([]);
const principalRows = ref([]);
const salesRows = ref([]);
const customers = ref([]);
const plafons = ref([]);
const products = ref([]);
const rows = ref([]);
const productSearch = ref('');
const catalogSearch = ref('');
const catalogSearchInput = ref(null);
const catalogError = ref('');
const catalogFeedback = ref('');
const productsLoaded = ref(false);
const catalogOpen = ref(false);
const loadingCatalog = ref(false);
const loadingSales = ref(false);
const loadingCustomers = ref(false);
const loadingPlafons = ref(false);
const loadingProducts = ref(false);
const loadingPromoPreview = ref(false);
const submitting = ref(false);
const hydratingEdit = ref(false);
const editOriginalPlafonId = ref('');
const editOriginalSalesUserId = ref('');
const editDetailIds = ref(null);
const showStockWarningModal = ref(false);
const feedback = ref('');
const errorMessage = ref('');
const promoPreview = ref({ groups: [] });
const promoError = ref('');
let promoPreviewTimer = null;
let promoPreviewVersion = 0;

const SYNTHETIC_PRINCIPAL_CODES = new Set(['MIX', 'M1', 'M2']);

const fallbackUserId = computed(() => getLoginSalesUserId(auth.user));
const editOrderId = computed(() => route.params.id || route.query.edit_id || '');
const isEditMode = computed(() => Boolean(editOrderId.value));
const isApprovalEdit = computed(() => route.name === 'distribution-orders-edit');
const approvalRoute = computed(() => ({
  name: 'distribution-orders',
  query: { sales_order_id: editOrderId.value, id_cabang: form.branchId, id_perusahaan: form.companyId }
}));
const fallbackBranchId = computed(() => getLoginBranchId(auth.user));
const fallbackCompanyId = computed(() => getLoginCompanyId(auth.user));
const canUseLoginScope = computed(() => shouldLockToLoginSales(auth));
const selectedBranch = computed(() => branchRows.value.find((item) => String(item.id) === String(form.branchId || '')));
const selectedSales = computed(() =>
  salesRows.value.find((item) =>
    [item.id_user, item.user_id, item.id, item.id_sales]
      .filter((salesId) => salesId !== null && salesId !== undefined && salesId !== '')
      .map((salesId) => String(salesId))
      .includes(String(form.salesUserId || activeUserId.value || ''))
  )
);
const activeUserId = computed(() => form.salesUserId || (canUseLoginScope.value ? fallbackUserId.value : ''));
const activeBranchId = computed(() => form.branchId || selectedSales.value?.id_cabang || fallbackBranchId.value || '');
const activeSalesName = computed(() => selectedSales.value?.nama || auth.user?.nama || auth.user?.nama_sales || auth.userName || 'Sales');

const branchOptions = computed(() => getBranchOptionsForCompany(branchRows.value, auth, form.companyId, false, companyRows.value));

function companyIdsForBranch(branchId) {
  if (!branchId) return [];

  const ids = new Set();
  const branch = branchRows.value.find((item) => String(item.id) === String(branchId));
  getRowCompanyIds(branch).forEach((companyId) => ids.add(String(companyId)));

  companyRows.value.forEach((item) => {
    if (getRowBranchIds(item).includes(String(branchId))) {
      ids.add(String(item.id));
    }
  });

  if (form.companyId) ids.add(String(form.companyId));
  if (fallbackCompanyId.value) ids.add(String(fallbackCompanyId.value));

  return Array.from(ids);
}

const companyOptions = computed(() => getCompanyOptionsForScope(companyRows.value, auth));

const salesOptions = computed(() =>
  scopeSalesRowsByLogin(salesRows.value.filter(item => activeSalesRows([item]).length || (isEditMode.value && String(item.id_user || item.id) === editOriginalSalesUserId.value)), auth)
    .filter((item) => !form.branchId || String(item.id_cabang || item.cabang_id || item.idCabang || '') === String(form.branchId))
    .filter((item) => !form.companyId || salesMatchesCompany(item, form.companyId))
    .map((item) => ({
      value: String(item.id_user || item.id),
      label: `${item.kode_sales || '-'} - ${item.nama || 'Sales'}${item.nama_cabang ? ` | ${item.nama_cabang}` : ''}`
    }))
);

const salesSelectionRequiredMessage = computed(() =>
  salesOptions.value.length
    ? 'Pilih sales terlebih dahulu untuk memuat customer.'
    : 'Sales bawahan belum tersedia untuk cabang/perusahaan ini.'
);

const customersWithRoute = computed(() =>
  customers.value.filter((item) => item?.id_rute)
);

const customersWithoutRoute = computed(() =>
  customers.value.filter((item) => !item?.id_rute)
);

const customerOptions = computed(() =>
  customersWithRoute.value.map((item) => ({
    value: String(item.id),
    label: `${item.kode || '-'} - ${item.nama || 'Customer'}${item.nama_rute ? ` | ${item.nama_rute}` : ''}`
  }))
);

const selectedCustomer = computed(() =>
  customers.value.find((item) => String(item.id) === String(form.customerId))
);

const latestPlafonsByPrincipal = computed(() => {
  const latestMap = new Map();

  plafons.value.filter(isCleanPrincipalPlafon).forEach((item) => {
    const principalKey = String(item.id_principal || '');
    const currentId = Number(item.id_plafon || item.id || 0);
    const existing = latestMap.get(principalKey);
    const existingId = Number(existing?.id_plafon || existing?.id || 0);

    if (!existing || currentId > existingId) {
      latestMap.set(principalKey, item);
    }
  });

  return Array.from(latestMap.values());
});

const selectedCustomerRouteWarning = computed(() => {
  if (!form.customerId) {
    return '';
  }

  if (selectedCustomer.value?.id_rute) {
    return '';
  }

  return 'Customer ini belum memiliki rute di master customer, sehingga order tidak akan masuk ke Jadwal Pengiriman dan Picking.';
});

const principalOptions = computed(() =>
  latestPlafonsByPrincipal.value.map((item) => ({
    value: String(item.id_principal),
    label: `${getPrincipalLabel(item)} | Plafon ${formatCurrency(item.limit_bon || item.sisa_bon || 0)}${Number(item.minimal_order || 0) > 0 ? ` | Min ${formatCurrency(item.minimal_order)}` : ''}`,
    plafonId: Number(item.id_plafon || item.id || 0)
  }))
);

const selectedPrincipalIds = computed(() => {
  const availableIds = new Set(principalOptions.value.map((item) => String(item.value)));
  return normalizePrincipalIds(form.principalIds).filter((id) => availableIds.has(String(id)));
});

const selectedPrincipalIdSet = computed(() => new Set(selectedPrincipalIds.value.map((id) => String(id))));

const selectedPlafonIds = computed(() =>
  isEditMode.value && editOriginalPlafonId.value
    ? [Number(editOriginalPlafonId.value)]
    :
  latestPlafonsByPrincipal.value
    .filter((item) => selectedPrincipalIdSet.value.has(String(item.id_principal)))
    .map((item) => Number(item.id_plafon || item.id))
    .filter(Boolean)
);

const selectedPlafonRows = computed(() =>
  latestPlafonsByPrincipal.value.filter((item) => selectedPrincipalIdSet.value.has(String(item.id_principal)))
);

const selectedPaymentSystems = computed(() => {
  const labels = selectedPlafonRows.value
    .map((item) => normalizePaymentSystem(item.sistem_pembayaran))
    .filter(Boolean)
    .map((value) => (value === 'cash' ? 'Cash' : 'Kredit'));
  return [...new Set(labels)];
});

function resolvePlafonTempo(item) {
  const tempoFields = ['top', 'tempo', 'tempo_hari'];

  for (const field of tempoFields) {
    const value = Number(item?.[field]);
    if (Number.isFinite(value) && value > 0) {
      return {
        label: `${value.toLocaleString('id-ID')} hari`,
        isConfigured: true
      };
    }
  }

  const label = String(item?.tempo_label || '').trim();
  if (label && label !== '-') {
    return { label, isConfigured: true };
  }

  return { label: 'Belum diatur', isConfigured: false };
}

const selectedPaymentTerms = computed(() =>
  selectedPlafonRows.value.map((item) => {
    const tempo = resolvePlafonTempo(item);
    return {
      principal: getPrincipalLabel(item),
      system: normalizePaymentSystem(item.sistem_pembayaran) === 'cash' ? 'Cash' : 'Kredit',
      tempo: tempo.label,
      hasTempo: tempo.isConfigured
    };
  })
);

const hasCashPayment = computed(() => form.paymentMethod === 'TUNAI' ||
  (!form.paymentMethod && selectedPaymentSystems.value.includes('Cash'))
);
const canChooseCredit = computed(() => !selectedPaymentSystems.value.includes('Cash'));
watch(canChooseCredit, allowed => {
  if (!allowed && form.paymentMethod === 'KREDIT') form.paymentMethod = '';
});

const selectedPrincipalName = computed(() => {
  const options = principalOptions.value.filter((item) => selectedPrincipalIdSet.value.has(String(item.value)));
  if (!options.length) return '-';
  if (options.length <= 2) return options.map((item) => item.label).join(', ');
  return `${options.length} principal dipilih`;
});

const productTierNumbers = ['1', '2', '3'];

function productDiscountInputs(snapshot) {
  const inputs = Object.fromEntries(productTierNumbers.map(tier => [tier, { type: 'percent', value: '' }]));
  const saved = snapshot?.tiers || (snapshot ? [snapshot] : []);
  for (const entry of saved) {
    inputs[String(entry.tier ?? '')] = { type: entry.type, value: entry.value };
  }
  return inputs;
}

const orderSummary = computed(() => {
  const subtotal = rows.value.reduce((total, item) => total + Number(item.subtotalorder || 0), 0);
  const taxBeforeDiscount = rows.value.reduce((total, item) => total + Number(item.ppn_value || 0), 0);
  const total = subtotal;
  const totalPieces = rows.value.reduce((sum, item) => sum + Number(item.total_pieces || 0), 0)
    + bonusGroups.value.reduce((sum, group) => sum + Number(selectedBonusQty(group) || 0), 0);
  const allocations = allocateDiscountPreview(rows.value, appliedPromoGroups.value,
    discountForm.manualType, toNumber(discountForm.manualValue),
    manualInvoiceOptions.value.length > 1 ? discountForm.manualPrincipalId : null);
  const allocated = [...allocations.values()];
  const productDiscountTotal = allocated.reduce((sum, item) => sum + item.product, 0);
  const promoCashback = allocated.reduce((sum, item) => sum + item.promo, 0);
  const itemDiscount = productDiscountTotal + promoCashback;
  const manualBase = rows.value.reduce((sum, item) => {
    const allocation = allocations.get(item.row_key);
    const applies = manualInvoiceOptions.value.length < 2 || String(item.id_principal) === discountForm.manualPrincipalId;
    return sum + (applies ? Math.max(Number(item.subtotalorder || 0) - allocation.product - allocation.promo, 0) : 0);
  }, 0);
  const manualDiscountClamped = allocated.reduce((sum, item) => sum + item.manual, 0);
  const manualDiscountPercentEquivalent = manualBase > 0
    ? (manualDiscountClamped / manualBase) * 100
    : 0;
  const totalDiscount = productDiscountTotal + promoCashback + manualDiscountClamped;
  const taxableBase = Math.max(subtotal - totalDiscount, 0);
  const taxTotal = rows.value.reduce((totalTax, item) => {
    const { product, promo, manual } = allocations.get(item.row_key);
    const rowTaxableBase = Math.max(Number(item.subtotalorder || 0) - product - promo - manual, 0);
    return totalTax + rowTaxableBase * (toNumber(item.ppnRate) / 100);
  }, 0);
  const tax = Number(taxTotal.toFixed(2));
  const netTotal = Number((taxableBase + taxTotal).toFixed(2));

  return {
    lines: rows.value.length,
    subtotal,
    tax,
    taxBeforeDiscount,
    total,
    totalPieces,
    promoCashback,
    manualDiscount: manualDiscountClamped,
    manualDiscountBase: manualBase,
    manualDiscountPercentEquivalent,
    totalDiscount,
    itemDiscount,
    allocations,
    taxableBase,
    netTotal
  };
});

function subtotalBreakdown(item) {
  const gross = Number(item.subtotalorder || 0);
  const { product, promo, manual } = orderSummary.value.allocations.get(item.row_key);
  return { gross, product, promo, manual, net: Math.max(gross - product - promo - manual, 0) };
}

const qualifiedPromoGroups = computed(() =>
  normalizeList(promoPreview.value?.groups).filter((item) => item.qualified)
);

const nearPromoGroups = computed(() =>
  normalizeList(promoPreview.value?.groups).filter((item) => !item.qualified && Number(item.gap_qty || 0) > 0).slice(0, 3)
);

function stockWarning(item) {
  const available = Number(item.stok_ready || 0);
  const requested = rows.value.filter(row => row.id === item.id)
    .reduce((sum, row) => sum + Number(row.total_pieces || 0), 0);
  if (requested <= available) return '';
  return `Maaf, stok tersedia untuk ${item.nama || item.kode_sku || 'produk ini'} hanya ${formatProductStock(item, available)}.`;
}

const stockWarnings = computed(() => [...new Set(rows.value.map(stockWarning).filter(Boolean))]);

const ppnWarnings = computed(() =>
  getActiveOrderRows()
    .filter((item) => !hasValidPpn(item))
    .map((item) => item.nama || item.kode_sku || 'Produk tanpa nama')
);

const minimumOrderWarnings = computed(() =>
  selectedPlafonRows.value
    .map((plafon) => {
      const minimum = Number(plafon.minimal_order || 0);
      if (minimum <= 0) return '';

      const principalSubtotal = getActiveOrderRows()
        .filter((item) => String(item.id_principal || '') === String(plafon.id_principal || ''))
        .reduce((sum, item) => sum + Number(item.subtotalorder || 0), 0);

      if (principalSubtotal <= 0 || principalSubtotal >= minimum) return '';

      return `${getPrincipalLabel(plafon)} minimal ${formatCurrency(minimum)}, order saat ini ${formatCurrency(principalSubtotal)}`;
    })
    .filter(Boolean)
);

const canLoadProducts = computed(() =>
  form.branchId &&
  form.companyId &&
  form.customerId &&
  selectedPrincipalIds.value.length &&
  activeUserId.value &&
  activeBranchId.value
);

const tableDiscountColumns = computed(() => rows.value.some(row => row.productDiscounts[''])
  ? [...productTierNumbers, ''] : productTierNumbers);

const quantityColumns = computed(() => {
  const slots = Array.from({ length: Math.max(3, ...rows.value.map(row => productUoms(row).length)) }, () => new Set());
  rows.value.forEach(row => largestProductUoms(row).forEach((unit, index) => slots[index].add(unit.nama)));
  return slots.map((names, index) => ({
    index,
    label: `Qty ${index + 1}${names.size === 1 ? ` (${[...names][0]})` : ''}`
  }));
});

const quantityUom = (item, column) => largestProductUoms(item)[column.index];

function removeProductRow(item) {
  rows.value = rows.value.filter(row => row.row_key !== item.row_key);
  schedulePromoPreview();
}

const selectableProducts = computed(() => {
  const added = new Set(rows.value.filter(item => !item.manual_bonus).map(item => String(item.id)));
  return products.value.filter(item => !added.has(String(item.id || item.id_produk)));
});

const filteredCatalog = computed(() => {
  const keyword = catalogSearch.value.trim().toLowerCase();
  return selectableProducts.value.filter(item =>
    !keyword || [item.nama, item.kode_sku, item.barcode].some(value =>
      String(value ?? '').toLowerCase().includes(keyword)
    )
  );
});

function addSelectedProduct(product) {
  const id = product.id || product.id_produk;
  if (rows.value.some(item => String(item.id) === String(id) && !item.manual_bonus)) return;

  rows.value.push(normalizeProductRow({ ...product, id }));
  productSearch.value = '';
  catalogFeedback.value = `${product.nama || product.kode_sku} ditambahkan.`;
  catalogSearchInput.value?.focus();
}

function addManualBonus(item) {
  if (rows.value.some(row => row.id === item.id && row.manual_bonus)) return;
  const bonus = normalizeProductRow(item);
  bonus.row_key = `${item.id}:bonus`;
  bonus.manual_bonus = true;
  rows.value.splice(rows.value.indexOf(item) + 1, 0, bonus);
}

const promoOptions = computed(() => [...new Map(normalizeList(promoPreview.value?.groups).map(group => [
  String(group.program_id), { value: String(group.program_id), label: [group.kode_promo, group.nama_program].filter(Boolean).join(' - ') }
])).values()]);
const appliedPromoGroups = computed(() => qualifiedPromoGroups.value.filter(group =>
  discountForm.promoIds.includes(String(group.program_id))
));
const manualInvoiceOptions = computed(() => {
  if (isEditMode.value || form.billMode !== 'SPLIT') return [];
  const ordered = new Set(getActiveOrderRows().map(item => String(item.id_principal)));
  return principalOptions.value.filter(option => ordered.has(String(option.value)));
});

const bonusGroups = computed(() => appliedPromoGroups.value.filter(group => group.free_qty > 0));
const selectedBonusQty = group => discountForm.bonusQuantities[group.rule_id] ?? group.free_qty;

const filteredRows = computed(() => {
  const keyword = productSearch.value.trim().toLowerCase();
  if (!keyword) return rows.value;

  return rows.value.filter((item) =>
    [
      item.nama,
      item.kode_sku,
      item.subbrand_nama,
      item.subbrand,
      item.kategori_customer,
      item.kategori_izin,
      item.kategori_customer_toko,
      item.kode,
      item.barcode,
      ...productUoms(item).map(unit => unit.nama)
    ]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(keyword))
  );
});

function formatCurrency(value) {
  return `Rp ${Number(value || 0).toLocaleString('id-ID')}`;
}

function normalizePaymentSystem(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (['cash', 'tunai'].includes(normalized)) return 'cash';
  if (['kredit', 'credit'].includes(normalized)) return 'kredit';
  return '';
}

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

function normalizePrincipalIds(value) {
  const rawValues = Array.isArray(value) ? value : String(value || '').split(',');

  return rawValues
    .map((item) => String(item || '').trim())
    .filter((item) => item && item !== 'null' && item !== 'undefined');
}

function normalizePrincipalToken(value) {
  return String(value ?? '').trim().toUpperCase();
}

function isSyntheticPrincipalValue(value) {
  const token = normalizePrincipalToken(value);
  if (!token) return false;
  return SYNTHETIC_PRINCIPAL_CODES.has(token) || /^MIX[\s#-]*\d*$/.test(token);
}

function principalRowById(principalId) {
  return principalRows.value.find((item) => String(item.id) === String(principalId));
}

function isInactivePrincipalValue(value) {
  const token = normalizePrincipalToken(value);
  return ['0', 'FALSE', 'F', 'NONAKTIF', 'NON AKTIF', 'INACTIVE'].includes(token);
}

function idStringSet(values) {
  return new Set(
    values
      .filter((value) => value !== null && value !== undefined && value !== '')
      .map((value) => String(value))
  );
}

function getPrincipalLabel(item) {
  const principal = principalRowById(item?.id_principal);
  const code = item?.kode_principal || item?.principal_kode || principal?.kode || '';
  const name = item?.nama_principal || item?.principal_name || principal?.nama || principal?.text || `Principal ${item?.id_principal}`;

  if (code && !String(name).toUpperCase().includes(String(code).toUpperCase())) {
    return `${code} - ${name}`;
  }

  return name;
}

function principalMatchesSelectedCompany(item) {
  if (!form.companyId) return true;

  const principal = principalRowById(item?.id_principal);
  const companyId = item?.id_perusahaan || item?.principal_id_perusahaan || principal?.id_perusahaan;
  if (!companyId) return true;

  return String(companyId) === String(form.companyId);
}

function plafonMatchesSelectedSales(item) {
  if (form.customerId && String(item?.id_customer || '') === String(form.customerId)) {
    return true;
  }

  const selectedUserIds = idStringSet([
    activeUserId.value,
    form.salesUserId,
    selectedSales.value?.id_user,
    selectedSales.value?.user_id,
    selectedSales.value?.id
  ]);
  if (!selectedUserIds.size) return true;

  const plafonUserIds = idStringSet([item?.id_user, item?.id_user_sales, item?.user_id]);
  if ([...plafonUserIds].some((id) => selectedUserIds.has(id))) {
    return true;
  }

  const selectedSalesIds = idStringSet([selectedSales.value?.id_sales, selectedSales.value?.sales_id]);
  const plafonSalesIds = idStringSet([item?.id_sales, item?.sales_id]);
  if ([...plafonSalesIds].some((id) => selectedSalesIds.has(id))) {
    return true;
  }

  return false;
}

function isCleanPrincipalPlafon(item) {
  const principalId = Number(item?.id_principal);
  if (!Number.isFinite(principalId) || principalId <= 0) return false;

  const principal = principalRowById(item.id_principal);
  const activeValue = item?.aktif ?? item?.principal_aktif ?? principal?.aktif;
  if (activeValue !== null && activeValue !== undefined && activeValue !== '' && isInactivePrincipalValue(activeValue)) {
    return false;
  }

  const code = item?.kode_principal || item?.principal_kode || principal?.kode;
  const name = item?.nama_principal || item?.principal_name || principal?.nama || principal?.text;

  return (
    !isSyntheticPrincipalValue(code) &&
    (normalizePrincipalToken(code) === 'M6' || !isSyntheticPrincipalValue(name)) &&
    principalMatchesSelectedCompany(item) &&
    plafonMatchesSelectedSales(item)
  );
}

function resetPrincipalSelection() {
  form.principalIds = [];
}

function generateOrderNo() {
  const stamp = new Date();
  const date = toLocalCompactDate(stamp);
  const time = `${stamp.getHours()}${stamp.getMinutes()}${stamp.getSeconds()}`.padStart(6, '0');
  return `SO-${date}-${time}`;
}

function syncCompanyFromBranch(preserveCurrent = false) {
  if (!form.branchId) {
    form.companyId = '';
    return;
  }

  const allowedCompanyIds = companyIdsForBranch(form.branchId);
  if (!preserveCurrent || !allowedCompanyIds.includes(String(form.companyId || ''))) {
    form.companyId = '';
  }
}

function applyLoginBusinessScope() {

  if (!form.branchId && fallbackBranchId.value) {
    form.branchId = String(fallbackBranchId.value);
  }

  if (!form.companyId && fallbackCompanyId.value) {
    form.companyId = String(fallbackCompanyId.value);
  }
}

function selectDefaultSalesIfPossible() {
  const options = salesOptions.value;

  if (canUseLoginScope.value && fallbackUserId.value) {
    const currentUserIsSales = options.some((item) => String(item.value) === String(fallbackUserId.value));
    form.salesUserId = currentUserIsSales ? String(fallbackUserId.value) : '';
    return;
  }

  if (form.salesUserId && !options.some((item) => String(item.value) === String(form.salesUserId))) {
    form.salesUserId = '';
  }

  if (!form.salesUserId && options.length === 1) {
    form.salesUserId = String(options[0].value);
  }
}

function salesMatchesCompany(row, companyId) {
  if (!companyId) return true;

  const directCompanyId = getRowCompanyId(row);
  if (directCompanyId) {
    return String(directCompanyId) === String(companyId);
  }

  const principalIds = [
    row?.id_principal,
    row?.principal_id,
    row?.id_principals,
    row?.principal_ids
  ]
    .flatMap((value) => String(value || '').split(','))
    .map((value) => value.trim())
    .filter(Boolean);

  if (!principalIds.length) return false;

  return principalIds.some((principalId) => {
    const principal = principalRows.value.find((item) => String(item.id) === String(principalId));
    return String(getRowCompanyId(principal)) === String(companyId);
  });
}

function toNumber(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, numeric) : fallback;
}

function hasText(value) {
  return String(value ?? '').trim() !== '';
}

function hasValidPpn(row) {
  return row?.ppnMissing !== true;
}

function getUomLevel(field) {
  return Number(String(field).match(/^uom(\d+)$/)?.[1] || 0);
}

function getUomConversion(row, level) {
  return productUom(row, level)?.faktor_konversi || 0;
}

function isUomEnabled(row, level) {
  return Boolean(productUom(row, level));
}

function formatUomLabel(row, level) {
  return productUomLabel(row, level);
}

function normalizeProductRow(item) {
  const price = toNumber(item.harga_jual);
  const ppnRate = toNumber(item.ppn);
  const backendPpnMissing = item.ppn_missing === true || ['true', 't', '1'].includes(String(item.ppn_missing ?? '').toLowerCase());
  const hasPpnReference = item.id_ppn !== null && item.id_ppn !== undefined && item.id_ppn !== ''
    ? true
    : item.ppn !== null && item.ppn !== undefined && item.ppn !== '';
  const ppnMissing = backendPpnMissing || !hasPpnReference;

  return {
    ...item,
    row_key: String(item.id),
    stok_ready: toNumber(item.stok_efektif ?? item.stok_ready),
    kategori_customer_label: normalizeCategoryLetters(item.kategori_customer) || 'Semua',
    kategori_izin_label: normalizeCategoryLetters(item.kategori_izin) || 'Semua',
    kategori_customer_toko_label: normalizeCategoryLetters(item.kategori_customer_toko) || '-',
    uom1: 0,
    uom2: 0,
    uom3: 0,
    ...emptyProductUomValues(item),
    harga_jual: price,
    ppnRate,
    ppnMissing,
    subtotalorder: 0,
    ppn_value: 0,
    totalHarga: 0,
    manual_bonus: false,
    productDiscounts: productDiscountInputs(),
    total_pieces: 0,
    vouchers: [],
    voucherSelections: {},
    discountDetails: {}
  };
}

function recalculateRow(row) {
  const totalPieces = productUomTotal(row);
  const subtotal = row.manual_bonus ? 0 : totalPieces * toNumber(row.harga_jual);
  const tax = subtotal * (toNumber(row.ppnRate) / 100);

  row.subtotalorder = subtotal;
  row.ppn_value = tax;
  row.totalHarga = subtotal;
  row.total_pieces = totalPieces;
}

function updateQty(row, field, value) {
  const level = getUomLevel(field);
  if (!isUomEnabled(row, level)) {
    row[field] = 0;
    recalculateRow(row);
    schedulePromoPreview();
    return;
  }

  row[field] = uomQuantity(value);
  recalculateRow(row);
  schedulePromoPreview();
}

function getActiveOrderRows() {
  return rows.value.filter((item) => Number(item.total_pieces || 0) > 0);
}

function buildPromoPreviewPayload() {
  return {
    existing_order_id: editOrderId.value || undefined,
    order_date: form.orderDate,
    id_cabang: form.branchId,
    id_perusahaan: form.companyId,
    id_principal: selectedPrincipalIds.value.length === 1 ? selectedPrincipalIds.value[0] : '',
    id_principal_ids: selectedPrincipalIds.value.map((id) => Number(id)),
    id_customer: form.customerId,
    products: getActiveOrderRows().filter(item => !item.manual_bonus).map((item) => ({
      id_produk: Number(item.id),
      id_principal: Number(item.id_principal),
      id_subbrand: item.id_subbrand,
      harga_jual: Number(toNumber(item.harga_jual).toFixed(2)),
      pieces_order: Number(item.uom1 || 0),
      box_order: Number(item.uom2 || 0),
      karton_order: Number(item.uom3 || 0),
      uom_quantities: productUomQuantities(item),
      konversi_2: Number(getUomConversion(item, 2) || 0),
      konversi_3: Number(getUomConversion(item, 3) || 0),
      subtotalorder: Number(toNumber(item.subtotalorder).toFixed(2)),
      total_pieces: Number(item.total_pieces || 0)
    }))
  };
}

async function refreshPromoPreview() {
  const version = ++promoPreviewVersion;
  promoError.value = '';
  if (!canLoadProducts.value) {
    promoPreview.value = { groups: [] };
    loadingPromoPreview.value = false;
    return;
  }

  loadingPromoPreview.value = true;
  try {
    const response = await previewUnifiedPromoSalesOrder(buildPromoPreviewPayload());
    if (version === promoPreviewVersion) promoPreview.value = unwrapResponse(response) || { groups: [] };
  } catch (error) {
    if (version === promoPreviewVersion) {
      promoPreview.value = { groups: [] };
      promoError.value = normalizeError(error, 'Promo All-In belum dapat dimuat.');
    }
  } finally {
    if (version === promoPreviewVersion) loadingPromoPreview.value = false;
  }
}

function schedulePromoPreview() {
  ++promoPreviewVersion;
  window.clearTimeout(promoPreviewTimer);
  promoPreviewTimer = window.setTimeout(refreshPromoPreview, 450);
}

async function loadSalesRows() {
  loadingSales.value = true;
  errorMessage.value = '';

  try {
    const [branchesResponse, companiesResponse, principalsResponse, salesResponse] = await Promise.all([
      getBranches(),
      getCompanies(),
      getPrincipals(),
      getSales({ status: isEditMode.value ? 'all' : 'active' })
    ]);
    branchRows.value = normalizeList(unwrapResponse(branchesResponse));
    companyRows.value = normalizeList(unwrapResponse(companiesResponse));
    principalRows.value = normalizeList(unwrapResponse(principalsResponse));
    salesRows.value = normalizeList(unwrapResponse(salesResponse));

    applyLoginBusinessScope();
    selectDefaultSalesIfPossible();

    if (activeUserId.value) {
      await loadCustomers();
    }
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Daftar sales belum bisa dimuat.');
    salesRows.value = [];
  } finally {
    loadingSales.value = false;
  }
}

useActiveRefresh(async () => {
  const userId = activeUserId.value;
  const orderId = editOrderId.value;
  if (!userId || loadingCustomers.value) return;
  const response = await getSalesCustomers(userId, { existing_order_id: orderId || undefined });
  if (userId === activeUserId.value && orderId === editOrderId.value && !loadingCustomers.value) {
    customers.value = normalizeList(unwrapResponse(response));
  }
}, undefined, { immediate: false });

async function loadCustomers() {
  if (!activeUserId.value) {
    errorMessage.value = salesSelectionRequiredMessage.value;
    return;
  }

  loadingCustomers.value = true;
  errorMessage.value = '';

  try {
    const response = await getSalesCustomers(activeUserId.value, { existing_order_id: editOrderId.value || undefined });
    customers.value = normalizeList(unwrapResponse(response));
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Customer sales belum bisa dimuat.');
    customers.value = [];
  } finally {
    loadingCustomers.value = false;
  }
}

async function loadPlafons() {
  plafons.value = [];
  products.value = [];
  rows.value = [];
  resetPrincipalSelection();

  if (!form.customerId || !activeUserId.value) {
    return;
  }

  loadingPlafons.value = true;
  errorMessage.value = '';

  try {
    const response = await getCustomerPlafons({
      id_user: activeUserId.value,
      id_customer: form.customerId,
      existing_order_id: editOrderId.value || undefined,
      include_all: 1,
      sales_scope: isEditMode.value ? undefined : 1
    });
    plafons.value = normalizeList(unwrapResponse(response));
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Plafon customer belum bisa dimuat.');
    plafons.value = [];
  } finally {
    loadingPlafons.value = false;
  }
}

function productScope() {
  return JSON.stringify([form.companyId, form.customerId, activeUserId.value, activeBranchId.value, selectedPrincipalIds.value]);
}

async function fetchProductRows(principalIds, productScopeFilter) {
  if (!principalIds.length) return [];
  const response = await getSalesOrderProducts({
    user_id: activeUserId.value,
    existing_order_id: editOrderId.value || undefined,
    customer_id: form.customerId,
    principal_id: principalIds[0],
    principal_ids: principalIds.join(','),
    id_cabang: activeBranchId.value,
    product_scope: productScopeFilter
  });
  return normalizeList(unwrapResponse(response));
}

async function fetchScopedProducts(scopeFilter) {
  const principalIds = selectedPrincipalIds.value;
  const requests = principalIds.length > 1 ? [principalIds, ...principalIds.map(id => [id])] : [principalIds];
  const batches = await Promise.all(requests.map(ids => fetchProductRows(ids, scopeFilter)));
  const unique = new Map();
  for (const product of batches.flat()) {
    const id = String(product.id || product.id_produk);
    if (!unique.has(id)) unique.set(id, product);
  }
  return [...unique.values()];
}

async function openProductCatalog() {
  const scope = productScope();
  catalogSearch.value = '';
  catalogFeedback.value = '';
  catalogError.value = '';
  catalogOpen.value = true;
  loadingCatalog.value = true;
  try {
    const catalog = await fetchScopedProducts();
    if (scope !== productScope() || !catalogOpen.value) return;
    products.value = catalog;
  } catch (error) {
    if (scope === productScope()) catalogError.value = normalizeError(error, 'Daftar produk tambahan belum bisa dimuat.');
  } finally {
    loadingCatalog.value = false;
  }
}

async function loadProducts() {
  productsLoaded.value = false;
  catalogOpen.value = false;
  products.value = [];
  rows.value = [];
  feedback.value = '';

  if (!canLoadProducts.value) {
    errorMessage.value = 'Pilih customer dan minimal satu principal dulu. Pastikan user login memiliki cabang.';
    return;
  }

  loadingProducts.value = true;
  errorMessage.value = '';

  const scope = productScope();
  try {
    const productRows = await fetchScopedProducts(isEditMode.value ? undefined : 'history');
    if (scope !== productScope()) return;
    rows.value = productRows.map(normalizeProductRow);
    productsLoaded.value = true;
    schedulePromoPreview();
    productSearch.value = '';
    promoPreview.value = { total_estimated_benefit: 0, total_estimated_cashback: 0, qualified_count: 0, groups: [] };
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Produk order belum bisa dimuat.');
    products.value = [];
    rows.value = [];
  } finally {
    loadingProducts.value = false;
  }
}

function hydrateRowsFromDetails(details = []) {
  const detailsByProduct = new Map(
    normalizeList(details).filter(item => !item.promo_bonus).map(item => [`${item.id_produk}${item.manual_bonus === true ? ':bonus' : ''}`, item])
  );

  let matched = 0;
  rows.value = rows.value.flatMap(item =>
    detailsByProduct.has(`${item.id}:bonus`)
      ? [item, { ...normalizeProductRow(item), row_key: `${item.id}:bonus` }]
      : [item]
  ).map((item) => {
    const detail = detailsByProduct.get(item.row_key);
    if (!detail) return item;

    matched += 1;
    const next = {
      ...item,
      uom1: Number(detail.pieces_order || 0),
      uom2: Number(detail.box_order || 0),
      uom3: Number(detail.karton_order || 0),
      manual_bonus: detail.manual_bonus === true,
      productDiscounts: productDiscountInputs(detail.product_manual_discount),
      harga_jual: detail.manual_bonus === true ? item.harga_jual : Number(detail.hargaorder || item.harga_jual || 0)
    };
    if (Array.isArray(detail.uom_quantities)) {
      Object.assign(next, emptyProductUomValues(item));
      for (const quantity of detail.uom_quantities) {
        const unit = productUoms(item).find(u => quantity.uom_id ? String(u.id) === String(quantity.uom_id) : u.level === quantity.level);
        if (!unit && Number(quantity.quantity) > 0) throw new Error('UOM order lama telah berubah. Periksa master produk sebelum mengedit.');
        if (unit) next[`uom${unit.level}`] = uomQuantity(quantity.quantity);
      }
    }
    recalculateRow(next);
    return next;
  });

  if (matched < detailsByProduct.size || detailsByProduct.size !== details.filter(item => !item.promo_bonus).length) {
    throw new Error('Rincian produk lama tidak dapat dimuat lengkap. Periksa produk dan UOM sebelum mengedit order.');
  }
}

async function loadOrderForEdit() {
  if (!editOrderId.value) return;

  hydratingEdit.value = true;
  errorMessage.value = '';
  feedback.value = '';

  try {
    const response = await getEditableSalesOrder(editOrderId.value, isApprovalEdit.value ? { approval_edit: 1 } : undefined);
    const payload = unwrapResponse(response) || {};
    const header = payload.header || {};
    const details = normalizeList(payload.details);

    if (Number(header.status_order ?? -999) !== 0) {
      errorMessage.value = 'Order ini sudah masuk proses operasional, jadi tidak bisa diedit dari halaman input.';
      return;
    }

    editOriginalPlafonId.value = String(header.id_plafon || '');
    form.orderNo = header.no_order || form.orderNo;
    form.orderDate = toLocalDateInputValue(header.tanggal_order || form.orderDate) || form.orderDate;
    form.branchId = String(header.id_cabang || header.id_cabang_order || '');
    form.companyId = String(header.id_perusahaan || '');
    form.salesUserId = String(header.id_user_sales || header.id_user_plafon || '');
    editOriginalSalesUserId.value = form.salesUserId;

    await loadCustomers();
    form.customerId = String(header.id_customer || '');
    await loadPlafons();
    form.principalIds = normalizePrincipalIds([header.id_principal]);
    await loadProducts();
    hydrateRowsFromDetails(details);

    discountForm.manualType = header.manual_discount_type || 'percent';
    const discountSnapshot = typeof header.unified_promo_snapshot === 'string'
      ? JSON.parse(header.unified_promo_snapshot || '{}')
      : header.unified_promo_snapshot || {};
    discountForm.promoIds = (discountSnapshot.selected_program_ids
      ?? [...new Set(normalizeList(discountSnapshot.groups).filter(group => group.qualified).map(group => group.program_id).filter(Boolean))]).map(String);
    discountForm.bonusQuantities = Object.fromEntries(normalizeList(discountSnapshot.groups)
      .filter(group => group.free_product_id && group.bonus_qty_selected != null)
      .map(group => [group.rule_id, group.bonus_qty_selected]));
    discountForm.manualValue = header.manual_discount_value ?? '';
    discountForm.manualNote = header.order_discount_note || '';
    await refreshPromoPreview();
    editDetailIds.value = details.map((detail) => detail.id);
  } catch (error) {
    rows.value = [];
    errorMessage.value = normalizeError(error, 'Data order untuk edit belum bisa dimuat.');
  } finally {
    hydratingEdit.value = false;
  }
}

function buildPayload() {
  const activeRows = getActiveOrderRows();

  return {
    id_plafon: selectedPlafonIds.value,
    id_cabang: activeBranchId.value,
    id_principal_ids: selectedPrincipalIds.value.map((id) => Number(id)),
    id_perusahaan: Number(form.companyId) || null,
    bill_mode: form.billMode,
    ...(!isEditMode.value && form.paymentMethod ? { payment_method: form.paymentMethod } : {}),
    no_sales_order: form.orderNo || generateOrderNo(),
    tanggal_order: form.orderDate,
    nama_sales: activeSalesName.value,
    allow_overstock_order: 1,
    subtotal_penjualan: Number(orderSummary.value.subtotal.toFixed(2)),
    subtotal_diskon: Number(orderSummary.value.totalDiscount.toFixed(2)),
    pajak: Number(orderSummary.value.tax.toFixed(2)),
    total_penjualan: Number(orderSummary.value.netTotal.toFixed(2)),
    total_dana_diterima: 0,
    products: activeRows.map((item) => ({
      id_produk: Number(item.id),
      id_principal: Number(item.id_principal),
      harga_jual: Number(toNumber(item.harga_jual).toFixed(2)),
      pieces_order: Number(item.uom1 || 0),
      box_order: Number(item.uom2 || 0),
      karton_order: Number(item.uom3 || 0),
      uom_quantities: productUomQuantities(item),
      subtotalorder: Number(toNumber(item.subtotalorder).toFixed(2)),
      manual_bonus: item.manual_bonus === true,
      product_manual_discount: {
        tiers: Object.entries(item.productDiscounts).map(([tier, input]) => ({
          tier: tier || null, type: input.type, value: toNumber(input.value)
        }))
      },
      ppn_value: Number(toNumber(item.ppn_value).toFixed(2)),
      ppn_rate: Number(toNumber(item.ppnRate).toFixed(2)),
      totalHarga: Number(toNumber(item.totalHarga).toFixed(2)),
      vouchers: [],
      voucherSelections: {},
      discountDetails: {},
      total_pieces: Number(item.total_pieces || 0)
    })),
    trade_promo_preview: promoPreview.value,
    promo_application: {
      use_unified_promo: discountForm.promoIds.length > 0,
      selected_program_ids: discountForm.promoIds.map(Number),
      bonus_quantities: Object.fromEntries(bonusGroups.value.map(group => [group.rule_id, Number(selectedBonusQty(group))])),
      id_cabang: form.branchId,
      id_perusahaan: form.companyId,
      id_principal: selectedPrincipalIds.value.length === 1 ? selectedPrincipalIds.value[0] : null,
      id_principal_ids: selectedPrincipalIds.value.map((id) => Number(id)),
      id_customer: form.customerId,
      unified_promo_nominal: Number(orderSummary.value.promoCashback.toFixed(2)),
      manual_discount_principal_id: manualInvoiceOptions.value.length > 1 ? Number(discountForm.manualPrincipalId) : null,
      manual_discount_type: discountForm.manualType || null,
      manual_discount_value: Number(toNumber(discountForm.manualValue).toFixed(4)),
      manual_discount_percent_equivalent: Number(orderSummary.value.manualDiscountPercentEquivalent.toFixed(4)),
      manual_discount_nominal: Number(orderSummary.value.manualDiscount.toFixed(2)),
      manual_discount_note: discountForm.manualNote || '',
      total_before_discount: Number(orderSummary.value.total.toFixed(2)),
      total_discount: Number(orderSummary.value.totalDiscount.toFixed(2)),
      total_after_discount: Number(orderSummary.value.netTotal.toFixed(2))
    },
    manual_discount_type: discountForm.manualType || null,
    manual_discount_value: Number(toNumber(discountForm.manualValue).toFixed(4)),
    manual_discount_percent_equivalent: Number(orderSummary.value.manualDiscountPercentEquivalent.toFixed(4)),
    manual_discount_nominal: Number(orderSummary.value.manualDiscount.toFixed(2)),
    order_discount_note: discountForm.manualNote || '',
    unified_promo_nominal: Number(orderSummary.value.promoCashback.toFixed(2)),
    order_discount_total: Number(orderSummary.value.totalDiscount.toFixed(2))
  };
}

let orderSubmission = null;

async function submitOrder({ ignoreStockWarning = false } = {}) {
  if (!hasActiveRoleAction(auth, isEditMode.value ? 'm.distribusi.os' : 'm.distribusi.io', isEditMode.value ? 'update' : 'create')) return;
  feedback.value = '';
  errorMessage.value = '';

  if (isEditMode.value && !editDetailIds.value) return;

  if (!form.branchId || !form.companyId) {
    errorMessage.value = 'Pilih cabang dan perusahaan terlebih dahulu.';
    return;
  }

  if (!activeUserId.value) {
    errorMessage.value = 'Sales wajib dipilih.';
    return;
  }

  if (!form.customerId || !selectedPrincipalIds.value.length || !form.orderDate) {
    errorMessage.value = 'Customer, minimal satu principal, dan tanggal order wajib diisi.';
    return;
  }

  if (!isApprovalEdit.value && form.orderDate < minimumOrderDate) {
    errorMessage.value = `Tanggal order minimal ${minimumOrderDate}.`;
    return;
  }

  if (!selectedCustomer.value?.id_rute) {
    errorMessage.value = 'Customer belum memiliki rute. Lengkapi rute di Master Customer dulu sebelum membuat order.';
    return;
  }

  if (!selectedPlafonIds.value.length) {
    errorMessage.value = 'Plafon untuk principal terpilih belum tersedia.';
    return;
  }

  if (!rows.value.some((item) => Number(item.total_pieces || 0) > 0)) {
    errorMessage.value = 'Isi minimal satu produk dengan jumlah lebih dari 0.';
    return;
  }

  if (minimumOrderWarnings.value.length) {
    errorMessage.value = `Order di bawah minimal: ${minimumOrderWarnings.value.join('; ')}`;
    return;
  }

  if (ppnWarnings.value.length) {
    errorMessage.value = `PPN produk belum lengkap: ${ppnWarnings.value.join(', ')}. Lengkapi PPN di Master Produk sebelum order disimpan.`;
    return;
  }

  if (stockWarnings.value.length && !ignoreStockWarning) {
    showStockWarningModal.value = true;
    return;
  }

  if (discountForm.manualType && toNumber(discountForm.manualValue) > 0 && manualInvoiceOptions.value.length > 1
    && !manualInvoiceOptions.value.some(option => String(option.value) === discountForm.manualPrincipalId)) {
    errorMessage.value = 'Pilih satu faktur principal untuk Diskon Tambahan.';
    return;
  }

  submitting.value = true;

  try {
    if (discountForm.promoIds.length) {
      window.clearTimeout(promoPreviewTimer);
      await refreshPromoPreview();
      if (promoError.value) throw new Error(promoError.value);
      const eligibleIds = new Set(appliedPromoGroups.value.map(group => String(group.program_id)));
      if (discountForm.promoIds.some(id => !eligibleIds.has(id))) {
        errorMessage.value = 'Ada promo pilihan yang belum memenuhi syarat. Periksa rincian promo sebelum menyimpan.';
        return;
      }
      if (bonusGroups.value.some(group => {
        const qty = selectedBonusQty(group);
        return qty === '' || !Number.isInteger(Number(qty)) || Number(qty) < 0 || Number(qty) > group.free_qty;
      })) {
        errorMessage.value = 'Jumlah bonus harus bilangan bulat dari 0 sampai batas promo.';
        return;
      }
    }
    const payload = buildPayload();
    if (isEditMode.value) {
      if (isApprovalEdit.value) {
        await updateSalesOrder(editOrderId.value, { ...payload, expected_detail_ids: editDetailIds.value }, { approval_edit: 1 });
        await router.push(approvalRoute.value);
        return;
      }
      await updateSalesOrder(editOrderId.value, payload);
      feedback.value = `Order berhasil diperbarui. Cek kembali di daftar order atau lanjut verifikasi.`;
      return;
    }

    const signature = JSON.stringify(payload);
    if (orderSubmission?.signature !== signature) orderSubmission = { signature, key: crypto.randomUUID() };
    const created = unwrapResponse(await createSalesOrder({ ...payload, client_order_key: orderSubmission.key }));
    orderSubmission = null;
    form.orderNo = generateOrderNo();
    discountForm.promoIds = [];
    discountForm.bonusQuantities = {};
    rows.value = rows.value.map((item) => {
      const next = { ...item, uom1: 0, uom2: 0, uom3: 0, ...emptyProductUomValues(item), productDiscounts: productDiscountInputs() };
      recalculateRow(next);
      return next;
    });
    promoPreview.value = { total_estimated_benefit: 0, total_estimated_cashback: 0, qualified_count: 0, groups: [] };
    feedback.value = created?.invoices?.length
      ? `Split Bill tersimpan · ${created.invoices.map(invoice => invoice.no_order).join(', ')}`
      : 'Order berhasil dibuat. Cek di Distribusi Order untuk verifikasi.';
  } catch (error) {
    errorMessage.value = normalizeError(error, 'Order belum berhasil dibuat.');
  } finally {
    submitting.value = false;
  }
}

function confirmSubmitWithLowStock() {
  showStockWarningModal.value = false;
  submitOrder({ ignoreStockWarning: true });
}

watch(() => form.branchId, (value, previousValue) => {
  if (hydratingEdit.value) return;
  if (value === previousValue) return;

  if (form.branchId && form.companyId && !companyIdsForBranch(form.branchId).includes(String(form.companyId))) {
    form.branchId = '';
    return;
  }

  form.salesUserId = '';
  form.customerId = '';
  resetPrincipalSelection();
  customers.value = [];
  plafons.value = [];
    products.value = [];
    rows.value = [];
    productSearch.value = '';
    selectDefaultSalesIfPossible();
});

watch(() => form.companyId, (value, previousValue) => {
  if (hydratingEdit.value) return;
  if (value === previousValue) return;

  if (form.branchId && form.companyId && !companyIdsForBranch(form.branchId).includes(String(form.companyId))) {
    form.branchId = '';
  }

  form.salesUserId = '';
  form.customerId = '';
  resetPrincipalSelection();
  customers.value = [];
  plafons.value = [];
  products.value = [];
  rows.value = [];
  productSearch.value = '';
  selectDefaultSalesIfPossible();
});

watch(() => form.salesUserId, () => {
  if (hydratingEdit.value) return;
  form.customerId = '';
  resetPrincipalSelection();
  customers.value = [];
  plafons.value = [];
  products.value = [];
  rows.value = [];
  productSearch.value = '';
  loadCustomers();
});
watch(() => [form.companyId, form.branchId, form.salesUserId, form.customerId, form.principalIds], () => {
  if (!hydratingEdit.value) {
    productsLoaded.value = false;
    catalogOpen.value = false;
    discountForm.promoIds = [];
    discountForm.bonusQuantities = {};
    schedulePromoPreview();
  }
});

watch(() => form.orderDate, schedulePromoPreview);

watch(() => form.customerId, () => {
  if (hydratingEdit.value) return;
  loadPlafons();
});
watch(() => form.principalIds, () => {
  if (hydratingEdit.value) return;
  products.value = [];
  rows.value = [];
  productSearch.value = '';
});

onMounted(async () => {
  form.orderNo = generateOrderNo();
  await loadSalesRows();
  if (isEditMode.value) {
    await loadOrderForEdit();
  } else if (activeUserId.value && !customers.value.length) {
    await loadCustomers();
  }
});
</script>

<template>
  <div class="space-y-6">
    <PageHeader :title="isApprovalEdit ? 'Edit Draf Order' : isEditMode ? 'Edit Sales Order' : 'Buat Sales Order'">
      <div class="flex flex-wrap gap-2">
        <button
          class="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          v-if="!isApprovalEdit"
          @click="router.push({ name: 'sales-order-list' })"
        >
          Daftar Order
        </button>

        <button
          class="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          @click="router.push(isApprovalEdit ? approvalRoute : { name: 'distribution-orders' })"
        >
          {{ isApprovalEdit ? 'Kembali ke Approval' : 'Verifikasi' }}
        </button>
      </div>
    </PageHeader>

    <section class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <article class="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950">
        <p class="text-xs font-bold uppercase tracking-[0.25em] text-slate-400">Principal</p>
        <p class="mt-3 truncate text-sm font-bold text-slate-950 dark:text-white">{{ selectedPrincipalName }}</p>
      </article>

      <article class="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950">
        <p class="text-xs font-bold uppercase tracking-[0.25em] text-slate-400">Baris</p>
        <p class="mt-3 text-3xl font-bold text-slate-950 dark:text-white">{{ orderSummary.lines }}</p>
      </article>

      <article class="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950">
        <p class="text-xs font-bold uppercase tracking-[0.25em] text-slate-400">Total PCS</p>
        <p class="mt-3 text-3xl font-bold text-slate-950 dark:text-white">{{ orderSummary.totalPieces.toLocaleString('id-ID') }}</p>
      </article>

      <article class="rounded-3xl border border-brand-200 bg-brand-50 p-5 shadow-sm dark:border-brand-500/30 dark:bg-brand-500/10">
        <p class="text-xs font-bold uppercase tracking-[0.25em] text-brand-700 dark:text-brand-300">Total Nota</p>
        <p class="mt-3 text-2xl font-bold text-brand-900 dark:text-brand-200">{{ formatCurrency(orderSummary.netTotal) }}</p>
      </article>
    </section>

    <section class="rounded-[32px] border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950">
      <div class="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 class="text-lg font-bold text-slate-950 dark:text-white">Order Header</h3>
        </div>

        <span class="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold uppercase tracking-[0.2em] text-slate-600 dark:bg-slate-900 dark:text-slate-300">
          {{ activeSalesName }}
        </span>
      </div>

      <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <AppSearchSelect
          v-model="form.companyId"
          label="Perusahaan"
          placeholder="Pilih perusahaan"
          :options="companyOptions"
          :disabled="isApprovalEdit"
          empty-text="Perusahaan belum tersedia."
        />

        <AppSearchSelect
          v-model="form.branchId"
          label="Cabang"
          :placeholder="form.companyId ? 'Pilih cabang' : 'Pilih perusahaan dahulu'"
          :options="branchOptions"
          :disabled="isApprovalEdit || !form.companyId"
          empty-text="Pilih perusahaan terlebih dahulu."
        />

        <AppSearchSelect
          v-model="form.salesUserId"
          label="Sales"
          placeholder="Pilih sales"
          :options="salesOptions"
          :loading="loadingSales"
          :disabled="isApprovalEdit || !form.branchId || !form.companyId || (canUseLoginScope && !!fallbackUserId)"
          empty-text="Sales bawahan belum tersedia."
        />

        <AppSearchSelect
          v-model="form.customerId"
          label="Customer"
          placeholder="Pilih customer"
          :options="customerOptions"
          :loading="loadingCustomers"
          :disabled="isApprovalEdit || !activeUserId"
          :empty-text="salesSelectionRequiredMessage"
        />

        <AppSearchSelect
          v-model="form.principalIds"
          label="Principal"
          placeholder="Pilih principal"
          :options="principalOptions"
          :loading="loadingPlafons"
          multiple
          :disabled="isApprovalEdit || !form.customerId"
          empty-text="Pilih customer dahulu."
        />
        <label v-if="!isEditMode && selectedPrincipalIds.length > 1" class="block text-sm font-semibold">
          Mode Faktur
          <select v-model="form.billMode" class="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 dark:bg-slate-950">
            <option value="JOIN">Join Bill · Gabung dalam satu faktur</option>
            <option value="SPLIT">Split Bill · Faktur per principal</option>
          </select>
        </label>

      </div>

      <div class="mt-4 grid gap-4 md:grid-cols-2">

        <AppFormField
          v-model="form.orderNo"
          :disabled="isApprovalEdit"
          label="No Order"
          placeholder="Auto"
        />

        <AppFormField
          v-model="form.orderDate"
          label="Tanggal"
          type="date"
          :min="isApprovalEdit ? undefined : minimumOrderDate"
          :disabled="isApprovalEdit"
        />
      </div>

      <div class="mt-5 flex flex-wrap justify-between gap-3">
        <div class="flex flex-wrap gap-2">
          <button
            class="rounded-2xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50"
            :disabled="loadingProducts || !canLoadProducts"
            v-if="!isApprovalEdit"
            @click="loadProducts"
          >
            {{ loadingProducts ? 'Memuat...' : 'Muat Produk' }}
          </button>

          <button
            class="rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            v-if="!isApprovalEdit"
            @click="loadCustomers"
          >
            Refresh
          </button>
        </div>

        <button
          class="rounded-2xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          :disabled="!hasActiveRoleAction(auth, isEditMode ? 'm.distribusi.os' : 'm.distribusi.io', isEditMode ? 'update' : 'create') || submitting || !rows.length"
          @click="submitOrder"
        >
          {{ submitting ? 'Submit...' : isEditMode ? 'Update Order' : 'Submit Order' }}
        </button>
      </div>

      <div v-if="feedback" class="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
        {{ feedback }}
      </div>

      <div v-if="customersWithoutRoute.length" class="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
        {{ customersWithoutRoute.length }} customer belum memiliki rute.
      </div>

      <div v-if="selectedCustomerRouteWarning" class="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
        {{ selectedCustomerRouteWarning }}
      </div>

      <div v-if="selectedPaymentSystems.length" class="mt-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
        <label v-if="!isEditMode" class="mb-3 block max-w-sm font-semibold">
          Metode pembayaran order
          <select v-model="form.paymentMethod" class="field-control mt-1">
            <option value="">Ikuti pengaturan customer</option>
            <option value="TUNAI">Tunai</option>
            <option value="KREDIT" :disabled="!canChooseCredit">Kredit</option>
          </select>
        </label>
        <p>Sistem pembayaran plafon: <span class="font-bold">{{ selectedPaymentSystems.join(', ') }}</span></p>
        <ul class="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
          <li v-for="term in selectedPaymentTerms" :key="`${term.principal}-${term.system}`">
            {{ term.principal }} — {{ term.system }}<span v-if="term.hasTempo || term.system === 'Kredit'"> (TOP {{ term.tempo }})</span>
          </li>
        </ul>
        <p v-if="hasCashPayment" class="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          Sales mencatat penerimaan setelah pengiriman. Kasir/Finance memverifikasi dana pada Pembayaran Piutang. Sisa tagihan dapat dimasukkan ke LPH.
        </p>
      </div>

      <div v-if="minimumOrderWarnings.length" class="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
        Order di bawah minimal:
        <span class="font-semibold">{{ minimumOrderWarnings.join('; ') }}</span>
      </div>

      <div v-if="ppnWarnings.length" class="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
        PPN belum lengkap: {{ ppnWarnings.join(', ') }}. Lengkapi dahulu di Master Produk supaya nilai invoice tidak salah.
      </div>

      <div v-if="errorMessage" class="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
        {{ errorMessage }}
      </div>

    </section>

    <section v-if="productsLoaded" class="panel px-4 py-3" aria-label="Potongan order">
      <div class="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div class="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <span>Promo All-In <strong class="ml-1 text-emerald-600 dark:text-emerald-300">{{ loadingPromoPreview ? 'Menghitung…' : formatCurrency(orderSummary.promoCashback) }}</strong></span>
        </div>
        <div class="flex flex-wrap items-center gap-3 text-sm">
          <AppSearchSelect v-model="discountForm.promoIds" multiple label="Promo All-In"
            placeholder="Pilih promo" :options="promoOptions" :loading="loadingPromoPreview" />
          <button type="button" class="btn-secondary" :disabled="loadingPromoPreview" @click="refreshPromoPreview">Muat ulang promo</button>
        </div>
      </div>
      <p v-if="promoError" class="mt-2 text-sm text-rose-600" role="alert">{{ promoError }}</p>
      <details v-if="qualifiedPromoGroups.length || nearPromoGroups.length" class="mt-2 text-sm">
        <summary class="cursor-pointer font-semibold">Rincian promo</summary>
        <ul class="mt-2 space-y-1">
          <li v-for="(group, index) in qualifiedPromoGroups" :key="'active-' + index">
            {{ group.target_name || group.subbrand_nama || group.rule_group || 'Semua produk' }} ·
            {{ group.nama_program }} · {{ group.free_qty ? `Bonus ${group.free_qty} satuan dasar ${group.free_product_name}` : formatCurrency(group.estimated_benefit) }}
            <span v-if="discountForm.promoIds.includes(String(group.program_id))"> · Dipilih</span>
          </li>
          <li v-for="(group, index) in nearPromoGroups" :key="'near-' + index">
            {{ group.target_name || group.subbrand_nama || group.rule_group || 'Semua produk' }} ·
            {{ group.nama_program }} · Kurang {{ Number(group.gap_qty || 0).toLocaleString('id-ID') }} ctn
          </li>
        </ul>
      </details>
    </section>

    <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950" aria-labelledby="order-products-heading">
      <div class="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <h3 id="order-products-heading" class="text-base font-bold text-slate-950 dark:text-white">Daftar Pesanan Barang</h3>
        <label class="ml-auto block min-w-0 flex-[1_1_20rem]">
          <span class="sr-only">Cari produk</span>
          <input v-model="productSearch" type="search" placeholder="Cari nama / SKU produk" class="field-control !py-1.5">
        </label>
        <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">{{ filteredRows.length }} / {{ rows.length }} Produk</span>
      </div>

      <p v-if="loadingProducts" class="px-4 py-8 text-center text-sm text-slate-500">Memuat produk…</p>
      <div v-else-if="rows.length" class="overflow-x-auto">
        <table class="w-full min-w-[980px] text-left text-sm [&_td]:px-2 [&_td]:py-2 [&_td]:align-top [&_th]:whitespace-nowrap [&_th]:px-2 [&_th]:py-2">
          <thead class="bg-slate-100 text-xs font-semibold text-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <tr>
              <th scope="col">No</th>
              <th scope="col">Kode Barang</th>
              <th scope="col">Nama Barang</th>
              <th v-for="column in quantityColumns" :key="column.index" scope="col">{{ column.label }}</th>
              <th scope="col" class="text-right">Harga Satuan (Rp)</th>
              <th v-for="tier in productTierNumbers" :key="tier" scope="col">Diskon #{{ tier }}</th>
              <th v-if="tableDiscountColumns.length > 3" scope="col">Potongan Lama</th>
              <th scope="col" class="text-right">Subtotal (Rp)</th>
              <th scope="col" class="text-center">Aksi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
            <tr v-if="!filteredRows.length">
              <td :colspan="quantityColumns.length + 6 + tableDiscountColumns.length" class="text-center text-slate-500">
                Tidak ada produk yang cocok dengan pencarian “{{ productSearch }}”.
              </td>
            </tr>
            <tr v-for="(item, index) in filteredRows" :key="item.row_key"
              class="hover:bg-slate-50 dark:hover:bg-slate-900"
              :class="{ '!bg-rose-50/80 dark:!bg-rose-500/5': stockWarning(item) }">
              <td class="tabular-nums text-slate-500">{{ index + 1 }}</td>
              <td class="whitespace-nowrap font-semibold">{{ item.kode_sku || '-' }}</td>
              <td class="min-w-36">
                <p class="font-semibold">{{ item.nama || '-' }}</p>
                <p v-if="stockWarning(item)" :id="`stock-warning-${item.row_key}`" class="text-xs font-semibold text-amber-700 dark:text-amber-300" role="status">
                  {{ stockWarning(item) }}
                </p>
                <p v-else class="text-xs text-slate-500 dark:text-slate-400">Stok {{ formatProductStock(item, item.stok_ready) }}</p>
                <span v-if="item.manual_bonus" class="text-xs font-semibold">Bonus</span>
                <button v-else type="button" class="text-xs font-semibold text-brand-600"
                  :disabled="rows.some(row => row.id === item.id && row.manual_bonus)"
                  @click="addManualBonus(item)">+ Tambah bonus</button>
                <p v-if="!hasValidPpn(item)" class="text-xs text-rose-600">PPN belum diisi</p>
                <p v-if="!productUoms(item).length" class="text-xs text-rose-600">UOM belum tersedia</p>
              </td>
              <td v-for="column in quantityColumns" :key="column.index" class="min-w-20">
                <label v-if="quantityUom(item, column)" class="block">
                  <input :value="item[`uom${quantityUom(item, column).level}`] || 0" :aria-label="`${item.nama} — ${quantityUom(item, column).nama}`"
                    type="number" min="0" step="1" inputmode="numeric" class="field-control !px-2 !py-1.5"
                    :aria-describedby="stockWarning(item) ? `stock-warning-${item.row_key}` : undefined"
                    @input="updateQty(item, `uom${quantityUom(item, column).level}`, $event.target.value)">
                  <span class="block whitespace-nowrap pt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {{ formatUomLabel(item, quantityUom(item, column).level) }}
                  </span>
                </label>
                <span v-else class="text-slate-400">—</span>
              </td>
              <td class="whitespace-nowrap text-right tabular-nums">{{ formatCurrency(item.manual_bonus ? 0 : item.harga_jual) }}</td>
              <td v-for="tier in tableDiscountColumns" :key="tier" class="min-w-28">
                <template v-if="item.productDiscounts[tier] && !item.manual_bonus">
                  <div class="flex gap-1">
                    <input v-model="item.productDiscounts[tier].value" :aria-label="`Nilai diskon ${tier || 'lama'} ${item.nama}`"
                      class="field-control min-w-0 !px-2 !py-1.5" type="number" min="0" step="0.01"
                      :max="item.productDiscounts[tier].type === 'percent' ? 100 : item.subtotalorder" placeholder="0">
                    <select v-model="item.productDiscounts[tier].type" :aria-label="`Tipe diskon ${tier || 'lama'} ${item.nama}`"
                      class="field-control !w-auto !px-1 !py-1.5" @change="item.productDiscounts[tier].value = ''">
                      <option value="percent">%</option>
                      <option value="nominal">Rp</option>
                    </select>
                  </div>
                  <p v-if="item.productDiscounts[tier].type === 'percent' && Number(item.productDiscounts[tier].value) > 0"
                    class="mt-0.5 whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                    {{ formatCurrency(orderSummary.allocations.get(item.row_key)?.productTiers[tier] || 0) }}
                  </p>
                </template>
                <span v-else class="text-slate-400">—</span>
              </td>
              <td class="whitespace-nowrap text-right font-bold tabular-nums">{{ formatCurrency(subtotalBreakdown(item).net) }}</td>
              <td class="text-center">
                <button type="button" class="rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950"
                  :aria-label="`Hapus ${item.nama}`" @click="removeProductRow(item)">Hapus</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <AppEmptyState v-else
        :title="productsLoaded ? 'Daftar pesanan kosong' : 'Produk belum dimuat'"
        :description="productsLoaded ? 'Klik Tambah Baris untuk memilih barang.' : 'Pilih customer dan principal, lalu muat produk.'" />

      <div v-if="productsLoaded" class="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
        <button type="button" class="btn-primary" :disabled="loadingCatalog" @click="openProductCatalog">
          + Tambah Baris
        </button>
      </div>
    </section>

    <section v-if="bonusGroups.length" class="panel space-y-2 p-4" aria-label="Bonus produk">
      <h2 class="font-bold">Bonus Produk</h2>
      <ul class="space-y-1 text-sm">
        <li v-for="group in bonusGroups" :key="group.rule_id" class="flex flex-wrap items-center gap-3">
          <span>{{ group.free_product_name }} · {{ group.nama_program }} · Rp 0</span>
          <label class="flex items-center gap-2">
            Qty bonus
            <input class="field-control !w-20" type="number" min="0" :max="group.free_qty" step="1"
              :value="selectedBonusQty(group)" :aria-label="`Qty bonus ${group.free_product_name}`"
              @input="discountForm.bonusQuantities[group.rule_id] = $event.target.value">
          </label>
          <span class="text-slate-500 dark:text-slate-400">Maks. {{ group.free_qty }} satuan dasar</span>
        </li>
      </ul>
    </section>

    <section class="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950" aria-label="Ringkasan Sales Order">
      <div class="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]">
        <label class="block text-sm font-semibold">
          Catatan diskon
          <textarea v-model="discountForm.manualNote" rows="3" class="field-control mt-1" placeholder="Catatan untuk Diskon Tambahan" />
        </label>

        <div class="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-900">
          <dl class="space-y-2 tabular-nums">
            <div class="flex justify-between gap-3"><dt>Total Bruto</dt><dd>{{ formatCurrency(orderSummary.subtotal) }}</dd></div>
            <div class="flex justify-between gap-3"><dt>Total Diskon Item</dt><dd>{{ orderSummary.itemDiscount > 0 ? '− ' : '' }}{{ formatCurrency(orderSummary.itemDiscount) }}</dd></div>
            <div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
              <dt class="flex flex-wrap items-center gap-2">
                <label for="additional-discount-value">Diskon Tambahan</label>
                <div class="inline-flex items-center gap-1">
                  <input id="additional-discount-value" v-model="discountForm.manualValue" type="number" min="0" step="0.01"
                    :max="discountForm.manualType === 'percent' ? 100 : undefined" placeholder="0" class="field-control !w-20 !px-2 !py-1">
                  <select v-model="discountForm.manualType" aria-label="Satuan Diskon Tambahan" class="field-control !w-auto !px-2 !py-1">
                    <option value="percent">%</option>
                    <option value="nominal">Rp</option>
                  </select>
                </div>
              </dt>
              <dd class="text-right">{{ orderSummary.manualDiscount > 0 ? '− ' : '' }}{{ formatCurrency(orderSummary.manualDiscount) }}</dd>
            </div>
            <div class="flex justify-between gap-3"><dt>DPP</dt><dd>{{ formatCurrency(orderSummary.taxableBase) }}</dd></div>
            <div class="flex justify-between gap-3"><dt>PPN</dt><dd>{{ formatCurrency(orderSummary.tax) }}</dd></div>
            <div class="flex justify-between gap-3 border-t border-slate-200 pt-2 text-base font-bold dark:border-slate-700">
              <dt>Total Net</dt><dd>{{ formatCurrency(orderSummary.netTotal) }}</dd>
            </div>
          </dl>
          <AppSearchSelect v-if="manualInvoiceOptions.length > 1 && Number(discountForm.manualValue) > 0"
            v-model="discountForm.manualPrincipalId" label="Faktur principal" :options="manualInvoiceOptions" />
        </div>
      </div>

      <div class="mt-4 flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
        <button
          class="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50"
          :disabled="!hasActiveRoleAction(auth, isEditMode ? 'm.distribusi.os' : 'm.distribusi.io', isEditMode ? 'update' : 'create') || submitting || !rows.length"
          @click="submitOrder"
        >
          {{ submitting ? 'Menyimpan…' : isEditMode ? 'Simpan Perubahan' : 'Simpan Sales Order' }}
        </button>
      </div>
    </section>

    <AppModal :open="catalogOpen" title="Pilih Barang" size="xl" @close="catalogOpen = false">
      <div class="space-y-3">
        <label class="block text-sm font-semibold">
          Cari barang
          <input ref="catalogSearchInput" v-model="catalogSearch" type="search" class="field-control mt-1" placeholder="Nama, SKU, atau barcode">
        </label>
        <p v-if="loadingCatalog" role="status" class="py-4 text-sm">Memuat daftar produk…</p>
        <div v-else-if="catalogError" role="alert" class="flex flex-wrap items-center gap-3 py-4 text-sm">
          <span>{{ catalogError }}</span>
          <button type="button" class="btn-secondary" @click="openProductCatalog">Coba lagi</button>
        </div>
        <div v-else-if="filteredCatalog.length" class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <tr>
                <th scope="col" class="px-3 py-2">SKU</th>
                <th scope="col" class="px-3 py-2">Nama Barang</th>
                <th scope="col" class="px-3 py-2 text-right">Stok Ready</th>
                <th scope="col" class="px-3 py-2 text-right">Harga Satuan</th>
                <th scope="col" class="px-3 py-2"><span class="sr-only">Aksi</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200 dark:divide-slate-700">
              <tr v-for="product in filteredCatalog" :key="product.id || product.id_produk">
                <td class="px-3 py-2">{{ product.kode_sku || '-' }}</td>
                <td class="px-3 py-2 font-medium">{{ product.nama }}</td>
                <td class="whitespace-nowrap px-3 py-2 text-right">{{ formatProductStock(product, product.stok_efektif ?? product.stok_ready) }}</td>
                <td class="whitespace-nowrap px-3 py-2 text-right">{{ formatCurrency(toNumber(product.harga_jual)) }}</td>
                <td class="px-3 py-2 text-right">
                  <button type="button" class="btn-secondary" :aria-label="`Pilih ${product.nama} (${product.kode_sku})`"
                    @click="addSelectedProduct(product)">Pilih</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="py-4 text-sm text-slate-600 dark:text-slate-300">
          {{ selectableProducts.length ? 'Tidak ada produk yang cocok dengan pencarian.' : 'Tidak ada produk tambahan yang tersedia.' }}
        </p>
      </div>
      <template #footer>
        <div class="flex items-center justify-between gap-3">
          <p role="status" class="text-sm">{{ catalogFeedback }}</p>
          <button type="button" class="btn-secondary" @click="catalogOpen = false">Tutup</button>
        </div>
      </template>
    </AppModal>

    <AppModal
      :open="showStockWarningModal"
      title="Stok Produk Kurang"
      description="Order tetap bisa dilanjutkan. Pengurangan stok akan diproses saat verifikasi distribusi."
      size="lg"
      @close="showStockWarningModal = false"
    >
      <div class="space-y-4">
        <div class="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Beberapa produk dipesan melebihi stok ready saat ini. Jika dilanjutkan, tim distribusi akan memvalidasi stok pada tahap verifikasi.
        </div>

        <div class="max-h-72 space-y-2 overflow-y-auto pr-1">
          <div
            v-for="warning in stockWarnings"
            :key="warning"
            class="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            {{ warning }}
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex flex-wrap justify-end gap-2">
          <button
            class="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            :disabled="submitting"
            @click="showStockWarningModal = false"
          >
            Cek Ulang
          </button>
          <button
            class="rounded-2xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-amber-950/20 hover:bg-amber-600 disabled:opacity-50"
            :disabled="submitting"
            @click="confirmSubmitWithLowStock"
          >
            {{ submitting ? 'Menyimpan...' : 'Tetap Simpan Order' }}
          </button>
        </div>
      </template>
    </AppModal>
  </div>
</template>
