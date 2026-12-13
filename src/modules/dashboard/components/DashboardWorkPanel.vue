<script setup>
import { computed, onActivated, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useAppStore } from '@/app/stores/app';
import { getPurchaseOrderConfirmationQueue } from '@/api/purchase';
import { getShipmentPickingDrafts } from '@/api/wms';
import { getStockOpnameList } from '@/api/stockOpname';
import { workflowGet } from '@/api/paymentWorkflow';
import { unwrapResponse } from '@/utils/api';
import { getLoginBranchId, getLoginCompanyId, isSuperUser } from '@/utils/accessScope';
import { hasMenuAction } from '@/utils/permissionAccess';
import { canCreatePurchase } from '@/modules/purchase/utils/purchasePermissions';
import { iconPath } from '@/shared/utils/navigationIcons';

const props = defineProps({ menus: { type: Array, required: true } });
const auth = useAuthStore();
const app = useAppStore();
const counts = ref({});
const loading = ref(false);
const updatedAt = ref('');
const canOpen = (path) => props.menus.some((menu) => menu.to === path);
const branchId = computed(() => getLoginBranchId(auth.user));
const companyId = computed(() => getLoginCompanyId(auth.user));
const hasLoginScope = computed(() => Boolean(branchId.value && companyId.value));
const superUser = computed(() => isSuperUser(auth));
const allPurchaseScope = computed(() => auth.permissions.includes('*'));
const scopeLabel = computed(() =>
  auth.branchName && auth.branchName !== '-' ? 'Cabang ' + auth.branchName : 'Cabang login'
);
const scopedLabel = 'Cakupan akses akun';

function listFrom(response) {
  const data = unwrapResponse(response);
  const rows = data?.pages?.result ?? data?.result ?? data;
  if (!Array.isArray(rows)) throw new Error('Format antrean tidak dikenali');
  return rows;
}

async function countPurchaseOrders() {
  const params = { length: 1 };
  if (!allPurchaseScope.value) {
    params.cabang_id = branchId.value;
    params.id_perusahaan = companyId.value;
  }
  const response = await getPurchaseOrderConfirmationQueue(params);
  const count = response.data?.recordsFiltered;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('Jumlah antrean tidak tersedia');
  return count;
}

const queues = computed(() => [
  {
    id: 'purchase',
    to: { path: '/purchase/order-confirmations', query: allPurchaseScope.value ? {} : { scope: 'login' } },
    title: 'PO menunggu persetujuan',
    icon: 'package',
    scope: allPurchaseScope.value ? scopedLabel : scopeLabel.value,
    available: allPurchaseScope.value || hasLoginScope.value,
    visible: canOpen('/purchase/order-confirmations'),
    load: countPurchaseOrders
  },
  {
    id: 'picking',
    to: '/distribution/picking',
    title: 'Draf kiriman untuk picking',
    icon: 'truck',
    scope: scopedLabel,
    visible: canOpen('/distribution/picking'),
    limit: 500,
    load: async () => listFrom(await getShipmentPickingDrafts()).length
  },
  {
    id: 'opname',
    to: '/stock-opname/escalations',
    title: 'Eskalasi stok opname',
    icon: 'box',
    scope: superUser.value ? scopedLabel : scopeLabel.value,
    available: superUser.value || Boolean(branchId.value),
    visible: canOpen('/stock-opname/escalations'),
    limit: 50,
    load: async () => listFrom(await getStockOpnameList({
      'no-paginate': 'true',
      status_so: 'eskalasi',
      id_cabang: superUser.value ? undefined : branchId.value,
      id_perusahaan: superUser.value ? undefined : companyId.value || undefined,
      limit: 50
    })).length
  },
  {
    id: 'receipts',
    to: { path: '/finance/receipt-workflow', query: { status: 'DRAFT' } },
    title: 'Kuitansi menunggu finalisasi',
    icon: 'money',
    scope: scopedLabel,
    visible: canOpen('/finance/receipt-workflow') && auth.hasPermission('finance.receipts.approve'),
    load: async () => listFrom(await workflowGet('receipts')).filter((row) => row.status === 'DRAFT').length
  }
].filter((queue) => queue.visible));

const shortcuts = computed(() => [
  { to: '/purchase/orders/create', label: 'Buat Purchase Order', icon: 'package', allowed: canCreatePurchase(auth) },
  { to: '/sales-order/create', label: 'Buat Order Sales', icon: 'clipboard', allowed: hasMenuAction(auth, 'm.distribusi.io', 'create', 'distribution.orders') },
  { to: '/stock-opname/create', label: 'Buat Stok Opname', icon: 'box', allowed: hasMenuAction(auth, 'm.operasional.bo', 'create', 'stock-opname') },
  { to: '/finance/receipt-workflow', label: 'Pembayaran Piutang', icon: 'money' },
  { to: '/distribution/picking', label: 'Picking Draf Kiriman', icon: 'truck' },
  { to: '/purchase/orders', label: 'Daftar Purchase Order', icon: 'document' },
  { to: '/stock-opname', label: 'Daftar Stok Opname', icon: 'box' },
  { to: '/sales-order', label: 'Daftar Order Sales', icon: 'clipboard' }
].filter((item) => item.allowed !== false && canOpen(item.to)).slice(0, 4));

async function refresh() {
  const eligible = queues.value.filter((queue) => queue.available !== false);
  if (loading.value || !eligible.length) return;
  loading.value = true;
  updatedAt.value = '';
  counts.value = {};
  await Promise.all(eligible.map(async (queue) => {
    try {
      counts.value[queue.id] = await queue.load();
    } catch {
      counts.value[queue.id] = null;
    }
  }));
  updatedAt.value = Object.values(counts.value).some((count) => count !== null)
    ? new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
      }).format(new Date()) + ' WIB'
    : '';
  loading.value = false;
}

function countLabel(queue) {
  if (queue.available === false) return 'Cakupan akun belum lengkap';
  const count = counts.value[queue.id];
  if (count === undefined) return 'Memuat…';
  if (count == null) return 'Belum dapat dimuat';
  return count.toLocaleString('id-ID') + (queue.limit && count >= queue.limit ? '+' : '');
}

onActivated(refresh);
</script>

<template>
  <div class="work-panel" :class="{ 'work-panel-dark': app.isDark }">
    <section class="work-section" aria-labelledby="work-title">
      <div class="work-heading">
        <div>
          <h2 id="work-title">Perlu Tindakan</h2>
          <p>Pilih kartu untuk membuka antrean terkait.</p>
        </div>
        <button
          v-if="queues.some(queue => queue.available !== false)"
          type="button"
          class="work-refresh"
          :disabled="loading"
          @click="refresh"
        >
          {{ loading ? 'Memuat…' : 'Muat ulang' }}
        </button>
      </div>
      <p v-if="!queues.length" class="work-empty">Belum ada antrean yang ditampilkan untuk hak akses akun ini.</p>
      <div v-else class="work-queues" :aria-busy="loading">
        <RouterLink v-for="queue in queues" :key="queue.id" :to="queue.to" class="work-queue">
          <svg class="work-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path :d="iconPath(queue.icon)" />
          </svg>
          <span class="work-queue-title">{{ queue.title }}</span>
          <strong
            class="work-queue-count"
            :class="{ 'work-queue-message': counts[queue.id] == null || queue.available === false }"
          >{{ countLabel(queue) }}</strong>
          <span class="work-queue-scope">{{ queue.scope }}</span>
        </RouterLink>
      </div>
      <p v-if="updatedAt" class="work-updated" role="status">Diperbarui {{ updatedAt }}</p>
    </section>

    <section v-if="shortcuts.length" class="work-section" aria-labelledby="quick-actions-title">
      <div class="work-heading">
        <div>
          <h2 id="quick-actions-title">Aksi Cepat</h2>
          <p>Pintasan ke pekerjaan yang bisa Anda buka.</p>
        </div>
      </div>
      <div class="work-shortcuts">
        <RouterLink v-for="item in shortcuts" :key="item.to" :to="item.to" class="work-shortcut">
          <svg class="work-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path :d="iconPath(item.icon)" />
          </svg>
          <span>{{ item.label }}</span>
          <span class="work-arrow" aria-hidden="true">→</span>
        </RouterLink>
      </div>
    </section>
  </div>
</template>

<style scoped src="./dashboardWorkPanel.css"></style>
