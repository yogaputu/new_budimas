<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import api from '@/api/axios';
import { useAuthStore } from '@/stores/auth';
import { normalizeError, unwrapResponse } from '@/utils/api';
import { formatCurrency, formatDate } from '@/modules/sales-canvas/utils/canvasFormat';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';

const props = defineProps({ mode: { type: String, default: 'create' } });
const base = '/api/sales-canvas/customer-returns';
const auth = useAuthStore();
const keyword = ref('');
const orders = ref([]);
const orderId = ref('');
const current = ref(null);
const quantities = reactive({});
const reason = ref('');
const busy = ref(false);
const error = ref('');
const notice = ref('');
const decision = ref(null);
const refund = ref(null);
const attempt = new Map();

const orderOptions = computed(() => orders.value.map(order => ({
  value: String(order.order_id),
  label: `CANVAS-${order.order_id} · ${order.nama_customer || '-'} · ${order.cabang} · ${formatDate(order.tanggal_order)}`
})));
const forms = computed(() => (current.value?.items || []).map(item => ({
  ...item, quantity: Number(quantities[item.id_produk] || 0)
})));
const selectedItems = computed(() => forms.value.filter(item => item.quantity > 0));
const valid = computed(() => selectedItems.value.length > 0 && reason.value.trim()
  && forms.value.every(item => Number.isInteger(item.quantity) && item.quantity >= 0 && item.quantity <= Number(item.remaining)));
const historical = computed(() => current.value?.returns || []);
const isFinance = computed(() => props.mode === 'finance');
const cashAccounts = computed(() => (current.value?.cash_accounts || []).map(cash => ({
  value: String(cash.id), label: `${cash.nama_akun} · ${formatCurrency(cash.balance)}`
})));
function can(menu, legacy) {
  const permissions = auth.permissions || [];
  return (permissions.some(p => String(p).startsWith('m.')) ? menu : legacy).some(p => auth.hasPermission(p));
}
const canCreate = computed(() => can(['m.distribusi.rs.create'], ['distribution.orders.create']));
const canDecide = computed(() => can(['m.distribusi.tr.approve'], ['distribution.orders.approve']));
const canCredit = computed(() => can(
  ['m.finance.ca.create', 'm.finance.ca.update', 'm.finance.cn.create'],
  ['finance.credit-notes.create', 'finance.credit-notes.update', 'finance.recap.update']
));
const canRefund = computed(() => can(
  ['m.finance.ca.update', 'm.finance.cn.update'], ['finance.credit-notes.update', 'finance.recap.update']
));

function status(row) {
  if (row.cn_created_at) return `CN-CV-${row.id}`;
  if (row.status === 'REJECTED') return 'Ditolak';
  if (row.status === 'PENDING') return 'Menunggu approval';
  return row.qc_complete ? 'QC selesai' : 'Menunggu QC gudang';
}
function remainingRefund(row) {
  return Math.round((Number(row.refund_due || 0) - Number(row.refunded || 0)) * 100) / 100;
}
function clientKey(path, body) {
  const identity = JSON.stringify([path, body]);
  if (!attempt.has(identity)) attempt.set(identity, crypto.randomUUID());
  return attempt.get(identity);
}
async function run(action) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    await action();
  } catch (failure) {
    error.value = normalizeError(failure, 'Retur customer Canvas belum bisa diproses.');
  } finally {
    busy.value = false;
  }
}
async function loadOrder() {
  current.value = unwrapResponse(await api.get(`${base}/orders/${orderId.value}`, {
    params: { cash: isFinance.value && canRefund.value ? 'true' : undefined }
  }));
  for (const id of Object.keys(quantities)) delete quantities[id];
  reason.value = '';
}
function selectOrder(value) {
  orderId.value = value;
  current.value = null;
  if (value) return run(loadOrder);
}
function searchOrders() {
  return run(async () => {
    orderId.value = '';
    current.value = null;
    orders.value = unwrapResponse(await api.get(`${base}/orders`, {
      params: { search: keyword.value, with_returns: props.mode !== 'create' ? 'true' : undefined }
    }));
  });
}
function submitReturn() {
  return run(async () => {
    const path = `${base}/orders/${orderId.value}`;
    const body = { reason: reason.value, items: selectedItems.value.map(({ id_produk, quantity }) => ({ id_produk, quantity })) };
    const created = unwrapResponse(await api.post(path, { ...body, client_key: clientKey(path, body) }));
    notice.value = `Retur RCV-${created.id} menunggu persetujuan.`;
    await loadOrder();
  });
}
function processReturn(id, action, data = {}) {
  return run(async () => {
    const path = `${base}/${id}/${action}`;
    const payload = action === 'refund' ? { ...data, client_key: clientKey(path,data) } : data;
    await api.post(path,payload);
    decision.value = null;
    refund.value = null;
    notice.value = action === 'decision' ? 'Keputusan retur tersimpan.'
      : action === 'credit-note' ? `Credit Note CN-CV-${id} terbit.` : 'Refund tercatat.';
    await loadOrder();
  });
}
function openRefund(row) {
  refund.value = { id: row.id, amount: remainingRefund(row), max: remainingRefund(row), cash_account_id: '', reference: '' };
}
function submitRefund() {
  const { id, amount, cash_account_id, reference } = refund.value;
  return processReturn(id, 'refund', { amount, cash_account_id, reference });
}

onMounted(searchOrders);
</script>

<template>
  <section class="space-y-4" aria-label="Retur Customer Canvas">
    <div class="panel p-4">
      <h2 class="text-lg font-semibold">Retur Customer Canvas</h2>
      <form class="mt-4 flex flex-wrap items-end gap-3" @submit.prevent="searchOrders">
        <label class="min-w-56 flex-1 text-sm font-medium">
          Cari nomor order atau customer
          <input v-model="keyword" type="search" class="field-control mt-1" placeholder="Contoh CANVAS-27" :disabled="busy" />
        </label>
        <button type="submit" class="btn-secondary" :disabled="busy">Cari Order</button>
      </form>
      <div class="mt-3">
        <AppSearchSelect :model-value="orderId" label="Order Canvas" :options="orderOptions"
          :loading="busy" :disabled="busy" placeholder="Pilih order Canvas" empty-text="Belum ada order Canvas untuk pencarian ini."
          @update:model-value="selectOrder" />
      </div>
    </div>

    <p v-if="error" role="alert" class="panel border-rose-500/40 p-3 text-sm text-rose-600 dark:text-rose-300">{{ error }}</p>
    <p v-if="notice" role="status" class="panel p-3 text-sm text-emerald-600 dark:text-emerald-300">{{ notice }}</p>

    <template v-if="current">
      <form v-if="mode === 'create' && canCreate" class="panel space-y-4 p-4" @submit.prevent="submitReturn">
        <h3 class="font-semibold">CANVAS-{{ current.order.order_id }} · {{ current.order.nama_customer }}</h3>
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead><tr><th class="text-left">Produk</th><th>Terjual (PCS)</th><th>Bisa diretur (PCS)</th><th>Qty retur (PCS)</th></tr></thead>
            <tbody>
              <tr v-for="item in forms" :key="item.id_produk" class="border-t border-slate-500/20">
                <td class="py-3">{{ item.kode_sku }} · {{ item.nama }}</td>
                <td class="text-center">{{ item.sold }}</td>
                <td class="text-center">{{ item.remaining }}</td>
                <td class="p-2"><input v-model="quantities[item.id_produk]" type="number" min="0" step="1"
                    :max="item.remaining" :aria-label="`Qty retur ${item.kode_sku}`" class="field-control" :disabled="busy || !Number(item.remaining)" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <label class="block text-sm font-medium">Alasan retur
          <textarea v-model="reason" class="field-control mt-1" rows="2" maxlength="200" :disabled="busy" required></textarea>
        </label>
        <button type="submit" class="btn-primary" :disabled="busy || !valid">Ajukan Retur Canvas</button>
      </form>

      <section class="panel space-y-3 p-4">
        <h3 class="font-semibold">Riwayat Retur</h3>
        <p v-if="!historical.length" class="text-sm text-slate-500">Belum ada retur customer pada order ini.</p>
        <article v-for="row in historical" :key="row.id" class="rounded-xl border border-slate-500/20 p-3">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p class="font-semibold">RCV-{{ row.id }} · {{ status(row) }}</p>
              <p class="text-sm">{{ row.reason }}</p>
              <p class="text-sm text-slate-500">{{ row.lines?.map(line => `${line.kode_sku} · ${line.quantity} PCS`).join(', ') }}</p>
              <p v-if="row.cn_created_at" class="mt-2 text-sm">
                Nilai CN {{ formatCurrency(Number(row.cn_dpp || 0) + Number(row.cn_vat || 0)) }} · Potong piutang {{ formatCurrency(row.applied_to_receivable) }} · Sisa refund {{ formatCurrency(remainingRefund(row)) }}
              </p>
              <ul v-if="isFinance && row.refunds?.length" class="mt-2 list-disc space-y-1 pl-5 text-sm">
                <li v-for="entry in row.refunds" :key="entry.reference">
                  {{ formatDate(entry.created_at) }} · {{ entry.reference }} · {{ formatCurrency(entry.amount) }}
                </li>
              </ul>
            </div>
            <div class="flex flex-wrap gap-2">
              <template v-if="mode === 'monitor' && canDecide && row.status === 'PENDING'">
                <button class="btn-secondary" :disabled="busy" @click="decision={id:row.id,decision:'REJECTED',note:''}">Tolak</button>
                <button class="btn-primary" :disabled="busy" @click="decision={id:row.id,decision:'APPROVED',note:''}">Setujui</button>
              </template>
              <button v-if="mode === 'finance' && canCredit && row.qc_complete && !row.cn_created_at"
                class="btn-primary" :disabled="busy" @click="decision={id:row.id,decision:'CREDIT',note:''}">Terbitkan Credit Note</button>
              <button v-if="mode === 'finance' && canRefund && remainingRefund(row) > 0"
                class="btn-primary" :disabled="busy" @click="openRefund(row)">Catat Refund Tunai</button>
            </div>
          </div>
        </article>
      </section>
    </template>

    <AppModal :open="!!decision" :title="decision?.decision === 'CREDIT' ? 'Terbitkan Credit Note Canvas' : 'Keputusan Retur Canvas'"
      :close-on-backdrop="!busy" @close="!busy && (decision=null)">
      <form v-if="decision" class="space-y-4"
        @submit.prevent="decision.decision==='CREDIT' ? processReturn(decision.id,'credit-note') : processReturn(decision.id,'decision',{decision:decision.decision,note:decision.note})">
        <p v-if="error" role="alert" class="text-sm text-rose-600 dark:text-rose-300">{{ error }}</p>
        <p v-if="decision.decision === 'APPROVED'" class="text-sm">Persetujuan membuat antrean QC gudang untuk RCV-{{ decision.id }}.</p>
        <p v-if="decision.decision === 'CREDIT'" class="text-sm">Credit Note mengurangi sisa piutang. Selisih atas pembayaran yang sudah diterima menjadi saldo refund.</p>
        <label v-if="decision.decision !== 'CREDIT'" class="block text-sm">Catatan
          <textarea v-model="decision.note" class="field-control mt-1" maxlength="200" :required="decision.decision==='REJECTED'" :disabled="busy"></textarea>
        </label>
        <button type="submit" class="btn-primary" :disabled="busy">Konfirmasi</button>
      </form>
    </AppModal>
    <AppModal :open="!!refund" title="Catat Refund Tunai Canvas" :close-on-backdrop="!busy" @close="!busy && (refund=null)">
      <form v-if="refund" class="space-y-4" @submit.prevent="submitRefund">
        <p v-if="error" role="alert" class="text-sm text-rose-600 dark:text-rose-300">{{ error }}</p>
        <p class="text-sm">Catat refund yang sudah diserahkan kepada customer dengan nomor buktinya.</p>
        <AppSearchSelect v-model="refund.cash_account_id" label="Sumber Kas" :options="cashAccounts" :disabled="busy" />
        <label class="block text-sm">Nominal
          <input v-model="refund.amount" type="number" min="0.01" :max="refund.max" step="0.01" class="field-control mt-1" :disabled="busy" required />
        </label>
        <label class="block text-sm">Nomor bukti refund
          <input v-model.trim="refund.reference" class="field-control mt-1" maxlength="200" :disabled="busy" required />
        </label>
        <button type="submit" class="btn-primary" :disabled="busy || !refund.cash_account_id || !refund.reference">Simpan Refund</button>
      </form>
    </AppModal>
  </section>
</template>
