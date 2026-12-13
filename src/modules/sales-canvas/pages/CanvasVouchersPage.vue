<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { getPrincipals } from '@/api/master';
import { getVouchers } from '@/api/promo';
import PageHeader from '@/shared/components/PageHeader.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppTable from '@/shared/components/AppTable.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import CanvasFilterPanel from '../components/CanvasFilterPanel.vue';
import CanvasSummaryCards from '../components/CanvasSummaryCards.vue';
import CanvasSection from '../components/CanvasSection.vue';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { formatCurrency, formatDate } from '@/modules/sales-canvas/utils/canvasFormat';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadDataRefresh = useActiveListRefresh(loadData);


const router = useRouter();

const rows = ref([]);
const selectedRow = ref(null);
const detailOpen = ref(false);
const loading = ref(false);
const errorMessage = ref('');
const search = ref('');
const voucherType = ref('');
const availability = ref('');
const principal = ref('');
const principalRows = ref([]);
const principalOptions = computed(() => [...new Set([...principalRows.value.map(r => r.nama || r.nama_principal), ...rows.value.map(r => r.nama_principal)].filter(Boolean))].sort().map(name => ({ value: name, label: name })));
function resetFilters() { search.value = ''; voucherType.value = ''; availability.value = ''; principal.value = ''; }

function normalizeDate(value) {
  const raw = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
}

function normalizeChannelScope(value) {
  const scope = String(value || '').trim().toLowerCase();
  return ['promo', 'canvas', 'both'].includes(scope) ? scope : 'both';
}

function channelScopeLabel(row) {
  return {
    canvas: 'Canvas',
    both: 'Promo All-In & Canvas',
    promo: 'Promo All-In'
  }[normalizeChannelScope(row?.channel_scope)];
}

function voucherAvailability(row) {
  const today = new Date().toISOString().slice(0, 10);
  const startsAt = normalizeDate(row?.tanggal_mulai);
  const endsAt = normalizeDate(row?.tanggal_kadaluarsa);

  if (Number(row?.status_voucher) !== 1) {
    return { key: 'inactive', label: 'Nonaktif', className: 'bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-200' };
  }
  if (startsAt && startsAt > today) {
    return { key: 'scheduled', label: 'Belum mulai', className: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-200' };
  }
  if (endsAt && endsAt < today) {
    return { key: 'expired', label: 'Kedaluwarsa', className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200' };
  }
  return { key: 'active', label: 'Tersedia', className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200' };
}

function canUseInCanvas(row) {
  return voucherAvailability(row).key === 'active'
    && ['canvas', 'both'].includes(normalizeChannelScope(row?.channel_scope))
    && [2, 3].includes(Number(row?.tipe_voucher));
}

const filteredRows = computed(() => {
  const query = search.value.trim().toLowerCase();
  const filtered = !query ? rows.value : rows.value.filter((item) =>
    [item.kode_voucher, item.nama_voucher, item.nama_principal, item.syarat_ketentuan, channelScopeLabel(item)]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query))
  );
  return [...filtered].filter(row => (!voucherType.value || String(row.tipe_voucher) === voucherType.value)
    && (!availability.value || voucherAvailability(row).key === availability.value)
    && (!principal.value || row.nama_principal === principal.value)).sort((left, right) => {
    const leftAvailable = voucherAvailability(left).key === 'active' ? 0 : 1;
    const rightAvailable = voucherAvailability(right).key === 'active' ? 0 : 1;
    return leftAvailable - rightAvailable || Number(left.tipe_voucher || 0) - Number(right.tipe_voucher || 0);
  });
});

const summaryCards = computed(() => [
  { label: 'Total Voucher', value: String(filteredRows.value.length) },
  { label: 'Aktif Sekarang', value: String(filteredRows.value.filter((item) => canUseInCanvas(item)).length) },
  { label: 'Voucher 2', value: String(filteredRows.value.filter((item) => Number(item.tipe_voucher) === 2).length) },
  { label: 'Voucher 3', value: String(filteredRows.value.filter((item) => Number(item.tipe_voucher) === 3).length) }
]);

function normalizeVoucher(item, type) {
  return {
    ...item,
    channel_scope: normalizeChannelScope(item.channel_scope),
    tipe_voucher: item.tipe_voucher || type,
    diskon_label: [item.persentase_diskon_1, item.persentase_diskon_2, item.persentase_diskon_3]
      .filter((value) => Number(value || 0) > 0)
      .map((value) => `${value}%`)
      .join(' + ') || (Number(item.nominal_diskon || 0) > 0 ? formatCurrency(item.nominal_diskon) : '-')
  };
}

function responseRows(response) {
  const payload = unwrapResponse(response) || {};
  return normalizeList(payload.pages || payload.rows || payload);
}

async function loadData(background = false) {
  background = background === true;
  const refreshIsCurrent = loadDataRefresh(background, []);
  if (!background) loading.value = true;
  if (!background) errorMessage.value = '';
  try {
    const [v2, v3, principalResponse] = await Promise.all([
      getVouchers({ 'tipe-voucher': 2, scope_context: 'canvas', page: 0, limit: 250 }),
      getVouchers({ 'tipe-voucher': 3, scope_context: 'canvas', page: 0, limit: 250 }),
      getPrincipals()
    ]);
    if (background && !refreshIsCurrent()) return;
    principalRows.value = normalizeList(unwrapResponse(principalResponse));
    rows.value = [
      ...responseRows(v2).map((item) => normalizeVoucher(item, 2)),
      ...responseRows(v3).map((item) => normalizeVoucher(item, 3))
    ].map(row => ({...row, nama_principal: row.nama_principal || principalRows.value.find(p => String(p.id) === String(row.id_principal))?.nama || ''}));
  } catch (error) {
    if (background) return;
    errorMessage.value = normalizeError(error);
  } finally {
    if (!background) loading.value = false;
  }
}

function openDetail(row) {
  selectedRow.value = row;
  detailOpen.value = true;
}

function useVoucher(row = selectedRow.value) {
  if (!row) return;
  if (!canUseInCanvas(row)) return;
  detailOpen.value = false;
  router.push({
    name: 'sales-canvas-orders',
    query: {
      voucher_type: String(row.tipe_voucher),
      voucher_id: String(row.id)
    }
  });
}

onMounted(loadData);
</script>

<template>
  <div class="canvas-ui space-y-5">
  <PageHeader title="Voucher Canvas" description="Lihat voucher, periode berlaku, dan ketentuan diskon untuk Order Canvas.">
    <div class="header-actions">
      <button class="btn btn-secondary" :disabled="loading" @click="loadData">Muat ulang</button>
      <button class="btn btn-secondary" @click="router.push({ name: 'sales-canvas-vouchers-manage' })">Kelola Voucher Canvas</button>
      <button class="btn btn-primary" @click="router.push({ name: 'sales-canvas-orders' })">Gunakan di Order Canvas</button>
    </div>
  </PageHeader>

  <div v-if="errorMessage" role="alert" class="alert error">{{ errorMessage }}</div>

  <CanvasFilterPanel title="Filter Voucher Canvas" description="Saring program voucher berdasarkan principal, jenis, status, atau kata kunci." :busy="loading" @apply="loadData" @reset="resetFilters">
    <AppSearchSelect v-model="principal" label="Principal" :options="principalOptions" placeholder="Semua principal" />
    <label class="canvas-field"><span>Jenis Voucher</span><select v-model="voucherType" aria-label="Jenis Voucher" class="field"><option value="">Semua jenis</option><option value="2">Voucher 2</option><option value="3">Voucher 3</option></select></label>
    <label class="canvas-field"><span>Status</span><select v-model="availability" aria-label="Status" class="field"><option value="">Semua status</option><option value="active">Tersedia</option><option value="scheduled">Belum mulai</option><option value="expired">Kedaluwarsa</option><option value="inactive">Nonaktif</option></select></label>
    <label class="canvas-field"><span>Cari</span><input v-model="search" class="field" placeholder="Kode, nama, principal, syarat..." /></label>
  </CanvasFilterPanel>
  <CanvasSummaryCards :cards="summaryCards" />
  <CanvasSection title="Daftar Voucher" description="Klik voucher untuk memeriksa syarat dan menggunakannya pada Order Canvas." :count="filteredRows.length">
    <AppTable :columns="[{key:'kode_voucher',label:'Voucher'},{key:'nama_principal',label:'Principal'},{key:'tipe_voucher',label:'Jenis'},{key:'diskon_label',label:'Diskon'},{key:'period',label:'Periode'},{key:'status',label:'Status'},{key:'actions',label:'Aksi'}]" :rows="filteredRows.map(r => ({...r,voucher_key:String(r.tipe_voucher)+'-'+r.id}))" row-key="voucher_key" :loading="loading" clickable-rows empty-message="Belum ada voucher Canvas untuk filter ini." @row-click="openDetail">
      <template #cell-kode_voucher="{row}"><span class="block font-semibold">{{ row.nama_voucher || row.kode_voucher }}</span><span class="mt-1 block text-xs text-slate-500 dark:text-slate-400">{{ row.kode_voucher }}</span></template>
      <template #cell-tipe_voucher="{row}">Voucher {{ row.tipe_voucher }}</template>
      <template #cell-period="{row}"><span class="whitespace-nowrap">{{ formatDate(row.tanggal_mulai) }}</span><span class="mt-1 block whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">s/d {{ formatDate(row.tanggal_kadaluarsa) }}</span></template>
      <template #cell-status="{row}"><span class="canvas-badge" :class="voucherAvailability(row).className">{{ voucherAvailability(row).label }}</span></template>
      <template #cell-actions="{row}"><button class="btn-secondary" @click.stop="openDetail(row)">Detail</button></template>
    </AppTable>
  </CanvasSection>
  <p class="canvas-note">Pengelolaan voucher terpusat: tambah, ubah, atau nonaktifkan melalui <strong>Kelola Voucher Canvas</strong>. Master tetap sama dengan Promo All-In; tidak membuat voucher ganda.</p>

  <AppModal :open="detailOpen" title="Detail Info Voucher Canvas" size="lg" @close="detailOpen = false">
    <div v-if="selectedRow" class="canvas-ui canvas-detail-grid">
      <div class="info-card">
        <span>Kode Voucher</span>
        <strong>{{ selectedRow.kode_voucher || '-' }}</strong>
      </div>
      <div class="info-card">
        <span>Jenis</span>
        <strong>Voucher {{ selectedRow.tipe_voucher }}</strong>
      </div>
      <div class="info-card">
        <span>Diskon</span>
        <strong>{{ selectedRow.diskon_label }}</strong>
      </div>
      <div class="info-card">
        <span>Status Saat Ini</span>
        <strong>{{ voucherAvailability(selectedRow).label }}</strong>
      </div>
      <div class="info-card">
        <span>Berlaku untuk</span>
        <strong>{{ channelScopeLabel(selectedRow) }}</strong>
      </div>
      <div class="info-card">
        <span>Minimal Pembelian</span>
        <strong>{{ formatCurrency(selectedRow.minimal_total_pembelian || selectedRow.minimal_subtotal_pembelian || 0) }}</strong>
      </div>
      <div class="info-card">
        <span>Periode</span>
        <strong>{{ formatDate(selectedRow.tanggal_mulai) }} - {{ formatDate(selectedRow.tanggal_kadaluarsa) }}</strong>
      </div>
      <div class="info-card wide">
        <span>Nama Voucher</span>
        <strong>{{ selectedRow.nama_voucher || '-' }}</strong>
      </div>
      <div class="info-card wide">
        <span>Cara Penggunaan</span>
        <p v-if="canUseInCanvas(selectedRow)">Pilih voucher ini di modal Tambah Order Canvas. Sistem akan memvalidasi ulang customer, cabang, produk, dan qty sebelum order dapat disimpan.</p>
        <p v-else>Voucher belum bisa dipakai sampai periode dan syarat order terpenuhi.</p>
      </div>
      <div class="info-card wide">
        <span>Syarat & Ketentuan</span>
        <p>{{ selectedRow.syarat_ketentuan || '-' }}</p>
      </div>
    </div>
    <template #footer>
      <div class="canvas-ui modal-actions">
        <button class="btn btn-secondary" @click="detailOpen = false">Tutup</button>
        <button v-if="selectedRow && canUseInCanvas(selectedRow)" class="btn btn-primary" @click="useVoucher(selectedRow)">Gunakan di Order Canvas</button>
      </div>
    </template>
  </AppModal>
  </div>
</template>
