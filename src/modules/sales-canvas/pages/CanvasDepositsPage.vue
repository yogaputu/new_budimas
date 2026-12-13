<script setup>
import { hasMenuAction } from '@/utils/permissionAccess';
import { isBranchScopeLocked, isCompanyScopeLocked, scopeBranchMasterRows } from '@/utils/businessFilterScope';
import { getScopedCompanyRows } from '@/utils/filterScope';
import { activeSalesRows } from '@/utils/activeSales';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { getCanvasDeposits, getCanvasDepositPayments, submitCanvasDeposit, decideCanvasDeposit, getCanvasSalesList, getCanvasDepositBankOptions } from '@/api/salesCanvas';
import { getBranches, getCompanies, getPrincipals } from '@/api/master';
import { depositGroup, saveAttempt } from '@/modules/sales-canvas/utils/canvasWorkflow';
import { getLoginSalesId, getLoginBranchId, getLoginCompanyId, getRowBranchIds, getRowCompanyId, isSuperUser, shouldLockToLoginSales, scopeRowsByLoginBranch, scopeSalesRowsByLogin } from '@/utils/accessScope';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { formatCurrency, formatDate, getCurrentUserId } from '@/modules/sales-canvas/utils/canvasFormat';
import { useAuthStore } from '@/stores/auth';
import { paymentPermission } from '@/utils/paymentPermissions';
import PageHeader from '@/shared/components/PageHeader.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppTable from '@/shared/components/AppTable.vue';
import AppModal from '@/shared/components/AppModal.vue';
import CanvasFilterPanel from '../components/CanvasFilterPanel.vue';
import CanvasSummaryCards from '../components/CanvasSummaryCards.vue';
import CanvasSection from '../components/CanvasSection.vue';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadRefresh = useActiveListRefresh(load, { scope: () => [filters], enabled: () => !selected.value.length });


const auth = useAuthStore();
const lockedScope = computed(() => !isSuperUser(auth));
const lockedSales = computed(() => shouldLockToLoginSales(auth));
const filters = reactive({ id_cabang: lockedScope.value ? String(getLoginBranchId(auth.user) || '') : '',
  id_perusahaan: lockedScope.value ? String(getLoginCompanyId(auth.user) || '') : '',
  id_principal: '', id_sales: String(getLoginSalesId(auth.user) || ''), state: '', kind: '', search: '' });
const salesRows = ref([]); const branchRows = ref([]); const companyRows = ref([]); const principalRows = ref([]);
const payments = ref([]); const deposits = ref([]); const selected = ref([]);
const reference = ref(''); const note = ref(''); const busy = ref(false); const error = ref(''); const success = ref('');
const submitOpen = ref(false); const detailDeposit = ref(null); const decisionDeposit = ref(null); const decisionAction = ref('');
const proofRows = ref([]); const proofId = ref('');
const chosenProof = computed(() => proofRows.value.find(p => (p.proof_key || 'MUTATION:' + p.id_mutasi) === proofId.value));
let attempt = null; let loadSequence = 0;
const canApprove = computed(() => hasMenuAction(auth, 'm.sales-canvas.sc', 'approve', 'canvas.deposits'));
const canSubmit = computed(() => hasMenuAction(auth, 'm.sales-canvas.sc', 'create', 'canvas.deposits'));
const branchOptions = computed(() => scopeBranchMasterRows(branchRows.value, auth).map(r => ({ value: String(r.id), label: (r.kode || '-') + ' - ' + (r.nama || r.nama_cabang || 'Cabang') })));
const companyOptions = computed(() => getScopedCompanyRows(companyRows.value, auth).filter(r => !filters.id_cabang || getRowBranchIds(r).includes(filters.id_cabang) || String(getRowCompanyId(branchRows.value.find(b => String(b.id) === filters.id_cabang))) === String(r.id)).map(r => ({ value: String(r.id), label: (r.kode || '-') + ' - ' + r.nama })));
const principalOptions = computed(() => principalRows.value.filter(r => !filters.id_perusahaan || String(getRowCompanyId(r)) === filters.id_perusahaan).map(r => ({ value: String(r.id), label: (r.kode || '-') + ' - ' + r.nama })));
const salesOptions = computed(() => scopeSalesRowsByLogin(activeSalesRows(salesRows.value), auth)
  .filter(r => ['id_cabang','id_perusahaan','id_principal'].every(k => !filters[k] || !r[k] || String(r[k]) === filters[k]))
  .map(r => ({ value: String(r.id_sales || r.id), label: r.nama_sales || r.nama || 'Sales #' + (r.id_sales || r.id) })));
const salesName = id => salesRows.value.find(r => String(r.id_sales || r.id) === String(id))?.nama_sales || 'Sales #' + id;
function matches(row, history = false) {
  if (['id_cabang','id_perusahaan','id_principal','id_sales'].some(k => filters[k] && String(row[k]) !== filters[k])) return false;
  if (filters.kind && row.kind !== filters.kind) return false;
  if (history && filters.state && row.state !== filters.state) return false;
  const query = filters.search.trim().toLowerCase();
  return !query || [row.reference, row.id, row.payment_id, row.order_id, row.nama_customer, salesName(row.id_sales)]
    .some(v => String(v ?? '').toLowerCase().includes(query));
}
const availablePayments = computed(() => payments.value.filter(p => p.kind === 'CASH' && matches(p)));
const historyRows = computed(() => deposits.value.filter(d => matches(d, true)).map(d => ({
  ...d, sales_label: salesName(d.id_sales), tanggal_label: formatDate(d.submitted_at), nominal_label: formatCurrency(d.amount)
})));
const selectedRows = computed(() => payments.value.filter(p => selected.value.includes(p.payment_id)));
const total = computed(() => selectedRows.value.reduce((n,p) => n + Number(p.amount), 0));
const valid = computed(() => selectedRows.value.every(p => p.kind === 'CASH') && depositGroup(selectedRows.value) && reference.value.trim().length >= 3);
const proofOptions = computed(() => proofRows.value.map(m => ({
  value: m.proof_key || 'MUTATION:' + m.id_mutasi,
  label: m.kode_mutasi + (m.bank ? ' · ' + m.bank : '') + ' · ' + formatDate(m.tanggal_mutasi) + ' · ' + formatCurrency(m.nominal_mutasi) + (m.existing_journal_id ? ' · jurnal #' + m.existing_journal_id + ' (sudah tercatat)' : '')
})));
const summaryCards = computed(() => [
  { label: 'Belum Disetor', value: formatCurrency(availablePayments.value.reduce((n,p) => n + Number(p.amount),0)) },
  { label: 'Pembayaran Tersedia', value: String(availablePayments.value.length) },
  { label: 'Menunggu Approval', value: String(historyRows.value.filter(d => d.state === 'SUBMITTED').length) },
  { label: 'Setoran Diterima', value: String(historyRows.value.filter(d => d.state === 'APPROVED').length) }
]);
function stateInfo(state) {
  return { SUBMITTED: { text: 'Menunggu approval', className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200' },
    APPROVED: { text: 'Diterima', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200' },
    REJECTED: { text: 'Ditolak', className: 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200' } }[state] || { text: state, className: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' };
}
const ownDeposit = row => String(row.submitted_by) === String(getCurrentUserId(auth.user));
function resetFilters() {
  Object.assign(filters, { id_cabang: lockedScope.value ? String(getLoginBranchId(auth.user) || '') : '',
    id_perusahaan: lockedScope.value ? String(getLoginCompanyId(auth.user) || '') : '', id_principal: '',
    id_sales: lockedSales.value ? String(getLoginSalesId(auth.user) || '') : '', state: '', kind: '', search: '' });
  load();
}
watch(() => filters.id_cabang, () => { if (!companyOptions.value.some(item => item.value === filters.id_perusahaan)) filters.id_perusahaan = ''; filters.id_principal = ''; });
watch(() => filters.id_perusahaan, () => { filters.id_principal = ''; });
watch(() => filters.id_principal, () => { if (!lockedSales.value) filters.id_sales = ''; });
watch(() => JSON.stringify(filters), () => { selected.value = []; });

async function load(background = false) {
  background = background === true;
  const refreshIsCurrent = loadRefresh(background, []);
  const seq = ++loadSequence; if (!background) busy.value = true; if (!background) error.value = ''; if (!background) selected.value = [];
  try {
    const params = filters.id_sales ? { id_sales: filters.id_sales } : {};
    const [p,d] = await Promise.all([getCanvasDepositPayments(params), getCanvasDeposits(params)]);
    if (background && !refreshIsCurrent()) return;
    if (seq === loadSequence) { payments.value = normalizeList(unwrapResponse(p)); deposits.value = normalizeList(unwrapResponse(d)); }
  } catch (e) {
    if (background) return; if (seq === loadSequence) error.value = normalizeError(e, 'Gagal memuat setoran Canvas.'); }
  finally { if (!background) { if (seq === loadSequence) busy.value = false; } }
}
function openSubmit() { selected.value = []; reference.value = ''; submitOpen.value = true; error.value = ''; }
async function submit() {
  if (!canSubmit.value) return;
  if (!valid.value || busy.value) return;
  const payload = { payment_ids: [...selected.value].sort((a,b) => a-b), reference: reference.value.trim() };
  attempt = saveAttempt(attempt, payload); busy.value = true; error.value = ''; success.value = '';
  try {
    await submitCanvasDeposit({ ...payload, client_deposit_id: attempt.id }); attempt = null;
    submitOpen.value = false; reference.value = ''; success.value = 'Setoran tunai diajukan. Menunggu konfirmasi penerimaan kas.'; await load();
  } catch (e) { error.value = normalizeError(e, 'Setoran gagal diajukan.'); }
  finally { busy.value = false; }
}
async function openDecision(row, action) {
  if (busy.value || !canApprove.value || ownDeposit(row)) return;
  if (action === 'APPROVE' && row.kind !== 'CASH') {
    error.value = 'Canvas hanya menerima setoran tunai. Setoran transfer lama tidak diubah; tolak dan rekonsiliasi terlebih dahulu.';
    return;
  }
  error.value = ''; note.value = ''; proofId.value = ''; proofRows.value = [];
  decisionDeposit.value = row; decisionAction.value = action; detailDeposit.value = null;
  if (action === 'APPROVE' && row.kind === 'TRANSFER') {
    busy.value = true;
    try { proofRows.value = normalizeList(unwrapResponse(await getCanvasDepositBankOptions(row.id))); }
    catch (e) { error.value = normalizeError(e, 'Gagal memuat bukti transfer.'); }
    finally { busy.value = false; }
  }
}
const canDecide = computed(() => !busy.value && decisionDeposit.value && (decisionAction.value === 'REJECT'
  ? note.value.trim().length >= 3 : decisionDeposit.value.kind === 'CASH'));
async function decide() {
  if (!canDecide.value) return;
  const row = decisionDeposit.value; const action = decisionAction.value;
  const proof = action === 'APPROVE' && row.kind === 'TRANSFER' ? chosenProof.value : null;
  const evidence = proof?.proof_kind === 'FUND' ? { bank_fund_source_id: Number(proof.id_fund_source) }
    : proof ? { bank_mutation_id: Number(proof.id_mutasi) } : {};
  busy.value = true; error.value = ''; success.value = '';
  try {
    await decideCanvasDeposit(row.id, { action, note: note.value, ...evidence });
    decisionDeposit.value = null;
    success.value = proof?.existing_journal_id ? 'Setoran dikonfirmasi memakai jurnal bank #' + proof.existing_journal_id + '; tidak dibukukan ulang.' : 'Keputusan setoran tersimpan.';
    await load();
  } catch (e) { error.value = normalizeError(e, 'Keputusan setoran gagal.'); }
  finally { busy.value = false; }
}
onMounted(async () => {
  try {
    const responses = await Promise.all([getCanvasSalesList(), getBranches(), getCompanies(), getPrincipals()]);
    [salesRows.value, branchRows.value, companyRows.value, principalRows.value] = responses.map(r => normalizeList(unwrapResponse(r)));
  } catch { /* Existing scoped transaction lists remain usable if a lookup fails. */ }
  await load();
});
</script>

<template>
  <div class="canvas-ui space-y-5">
    <PageHeader title="Setoran Canvas" description="Kelola setoran tunai pembayaran customer dan konfirmasi penerimaan kas.">
      <button class="btn-secondary" :disabled="busy" @click="load">Muat ulang</button>
      <button class="btn-primary" :disabled="busy || !canSubmit || !availablePayments.length" @click="openSubmit">+ Ajukan Setoran</button>
    </PageHeader>
    <p v-if="error" role="alert" class="alert error">{{ error }}</p>
    <p v-if="success" role="status" class="alert success">{{ success }}</p>
    <CanvasFilterPanel title="Filter Setoran Canvas" :busy="busy" @apply="load" @reset="resetFilters">
      <AppSearchSelect v-model="filters.id_cabang" label="Cabang" :options="branchOptions" placeholder="Pilih cabang" :disabled="isBranchScopeLocked(auth)" />
      <AppSearchSelect v-model="filters.id_perusahaan" label="Perusahaan" :options="companyOptions" :placeholder="filters.id_cabang ? 'Pilih perusahaan' : 'Pilih cabang dulu'" :disabled="!filters.id_cabang || (isCompanyScopeLocked(auth))" />
      <AppSearchSelect v-model="filters.id_principal" label="Principal" :options="principalOptions" :placeholder="filters.id_perusahaan ? 'Semua principal' : 'Pilih perusahaan dulu'" :disabled="!filters.id_perusahaan" />
      <AppSearchSelect v-model="filters.id_sales" label="Sales Canvas" :options="salesOptions" placeholder="Semua sales" :disabled="lockedSales" />
      <label class="canvas-field"><span>Status Setoran</span><select v-model="filters.state" aria-label="Status Setoran" class="field"><option value="">Semua status</option><option value="SUBMITTED">Menunggu approval</option><option value="APPROVED">Diterima</option><option value="REJECTED">Ditolak</option></select></label>
      <label class="canvas-field"><span>Sumber Dana</span><select v-model="filters.kind" aria-label="Sumber Dana" class="field"><option value="">Semua sumber</option><option value="CASH">Tunai</option><option value="TRANSFER">Transfer</option></select></label>
      <label class="canvas-field md:col-span-2"><span>Cari</span><input v-model="filters.search" class="field" placeholder="Sales, customer, nomor, referensi..." @keyup.enter="load" /></label>
    </CanvasFilterPanel>
    <CanvasSummaryCards :cards="summaryCards" />
    <CanvasSection title="Riwayat & Approval Setoran" description="Tinjau bukti dan uang yang diterima sebelum menyetujui setoran." :count="historyRows.length">
      <AppTable :columns="[{key:'id',label:'Setoran'},{key:'sales_label',label:'Sales'},{key:'tanggal_label',label:'Tanggal'},{key:'kind',label:'Sumber'},{key:'reference',label:'Referensi'},{key:'amount',label:'Nominal'},{key:'state',label:'Status / Jurnal'},{key:'actions',label:'Aksi'}]" :rows="historyRows" :loading="busy" empty-message="Belum ada setoran Canvas untuk filter ini.">
        <template #cell-id="{row}"><span class="font-semibold">#{{ row.id }}</span></template>
        <template #cell-kind="{row}">{{ row.kind === 'CASH' ? 'Tunai' : 'Transfer' }}</template>
        <template #cell-reference="{row}"><span class="canvas-reference block">{{ row.reference }}</span></template>
        <template #cell-amount="{row}"><span class="canvas-money font-semibold">{{ formatCurrency(row.amount) }}</span></template>
        <template #cell-state="{row}"><span class="canvas-badge" :class="stateInfo(row.state).className">{{ stateInfo(row.state).text }}</span><p v-if="row.journal_id" class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ row.bank_fund_source_id ? 'Jurnal bank' : 'Jurnal' }} #{{ row.journal_id }}</p></template>
        <template #cell-actions="{row}"><div class="flex flex-wrap gap-2"><button class="btn-secondary" @click="detailDeposit=row">Detail</button><button v-if="canApprove && row.state==='SUBMITTED' && !ownDeposit(row)" class="btn-primary" :disabled="busy || row.kind!=='CASH'" :title="row.kind!=='CASH' ? 'Setoran Canvas hanya tunai; transfer lama perlu ditolak/direkonsiliasi.' : ''" @click="openDecision(row,'APPROVE')">Terima</button><button v-if="canApprove && row.state==='SUBMITTED' && !ownDeposit(row)" class="btn-secondary" :disabled="busy" @click="openDecision(row,'REJECT')">Tolak</button></div></template>
      </AppTable>
    </CanvasSection>
    <p class="canvas-note">Pembayaran dan setoran Canvas baru hanya tunai. Transfer lama tetap tersimpan sebagai riwayat dan tidak otomatis menjadi kas. Pengaju tidak dapat menyetujui setorannya sendiri.</p>

    <AppModal :open="submitOpen" title="Ajukan Setoran Canvas" description="Pilih pembayaran dari satu sales, cabang, principal, dan sumber dana." size="4xl" :close-on-backdrop="!busy" @close="!busy && (submitOpen=false)">
      <div class="canvas-ui space-y-4">
        <p v-if="error" role="alert" class="alert error">{{ error }}</p>
        <CanvasSection title="Pembayaran Belum Disetor" :count="availablePayments.length">
          <AppTable :columns="[{key:'select',label:'Pilih'},{key:'payment_id',label:'Pembayaran / Order'},{key:'nama_customer',label:'Customer'},{key:'kind',label:'Sumber'},{key:'amount',label:'Nominal'}]" :rows="availablePayments" row-key="payment_id" :loading="busy" empty-message="Tidak ada pembayaran yang menunggu setoran Canvas.">
            <template #cell-select="{row}"><input v-model="selected" type="checkbox" :value="row.payment_id" :disabled="busy" :aria-label="'Pilih pembayaran '+row.payment_id" class="h-4 w-4 accent-blue-600" /></template>
            <template #cell-payment_id="{row}">#{{ row.payment_id }} / #{{ row.order_id }}</template>
            <template #cell-kind="{row}">{{ row.kind === 'CASH' ? 'Tunai' : 'Transfer' }}</template>
            <template #cell-amount="{row}"><span class="canvas-money">{{ formatCurrency(row.amount) }}</span></template>
          </AppTable>
        </CanvasSection>
        <p v-if="selected.length && !depositGroup(selectedRows)" role="alert" class="alert error">Pilihan berbeda sales/cabang/principal/sumber. Pisahkan pengajuannya.</p>
        <label class="canvas-field"><span>Nomor bukti / referensi setoran</span><input v-model="reference" class="field" maxlength="200" :disabled="busy" placeholder="Contoh: Setoran tunai 28 Oktober" /></label>
        <div class="canvas-inset flex flex-wrap items-center justify-between gap-2"><span class="text-sm">{{ selected.length }} pembayaran dipilih</span><strong class="text-lg tabular-nums">Total {{ formatCurrency(total) }}</strong></div>
      </div>
      <template #footer><div class="canvas-ui flex flex-wrap justify-end gap-2"><button class="btn-secondary" :disabled="busy" @click="submitOpen=false">Batal</button><button class="btn-primary" :disabled="busy || !canSubmit || !valid" @click="submit">{{ busy ? 'Menyimpan...' : 'Ajukan Setoran' }}</button></div></template>
    </AppModal>

    <AppModal :open="!!decisionDeposit" :title="decisionAction==='APPROVE' ? 'Terima Setoran Canvas' : 'Tolak Setoran Canvas'" description="Periksa rincian sebelum menyimpan keputusan." size="xl" :close-on-backdrop="!busy" @close="!busy && (decisionDeposit=null)">
      <div v-if="decisionDeposit" class="canvas-ui space-y-4">
        <p v-if="error" role="alert" class="alert error">{{ error }}</p>
        <div class="canvas-detail-grid"><div class="info-card"><span>Setoran / Sales</span><strong>#{{ decisionDeposit.id }} · {{ salesName(decisionDeposit.id_sales) }}</strong></div><div class="info-card"><span>Nominal {{ decisionDeposit.kind==='CASH' ? 'Tunai' : 'Transfer' }}</span><strong>{{ formatCurrency(decisionDeposit.amount) }}</strong></div><div class="info-card wide"><span>Referensi</span><strong>{{ decisionDeposit.reference }}</strong></div></div>
        <template v-if="decisionAction==='APPROVE' && decisionDeposit.kind==='TRANSFER'">
          <AppSearchSelect v-model="proofId" label="Bukti penerimaan bank" :options="proofOptions" placeholder="Pilih mutasi bank penerimaan" :loading="busy" :disabled="busy" dropdown-portal />
          <p v-if="chosenProof?.existing_journal_id" class="canvas-note">Jurnal bank #{{ chosenProof.existing_journal_id }} sudah tercatat. Konfirmasi ini hanya mengunci bukti ke setoran Canvas, tanpa jurnal bank baru.</p>
          <p v-if="!busy && !proofOptions.length" class="canvas-note">Belum ada mutasi yang sesuai. Pastikan mutasi masuk sudah disetujui, belum dipakai, dan nominal, perusahaan, serta cabangnya sama dengan setoran.</p>
        </template>
        <p v-else-if="decisionAction==='APPROVE'" class="canvas-note">Pastikan uang tunai telah diterima dan jumlahnya sesuai sebelum mengonfirmasi.</p>
        <label class="canvas-field"><span>{{ decisionAction==='REJECT' ? 'Alasan Penolakan (wajib)' : 'Catatan Penerimaan (opsional)' }}</span><textarea v-model="note" class="field !h-auto min-h-24" maxlength="1000" :disabled="busy" placeholder="Tuliskan catatan keputusan..." /></label>
      </div>
      <template #footer><div class="canvas-ui flex flex-wrap justify-end gap-2"><button class="btn-secondary" :disabled="busy" @click="decisionDeposit=null">Batal</button><button :class="decisionAction==='REJECT' ? 'btn-danger' : 'btn-primary'" :disabled="!canDecide" @click="decide">{{ busy ? 'Memproses...' : decisionAction==='REJECT' ? 'Simpan Penolakan' : decisionDeposit?.kind==='TRANSFER' ? 'Konfirmasi Transfer Diterima' : 'Konfirmasi Tunai Diterima' }}</button></div></template>
    </AppModal>

    <AppModal :open="!!detailDeposit" title="Detail Setoran Canvas" description="Rincian dan hasil penerimaan setoran." size="xl" @close="detailDeposit=null">
      <div v-if="detailDeposit" class="canvas-ui canvas-detail-grid">
        <div class="info-card"><span>Setoran</span><strong>#{{ detailDeposit.id }}</strong></div><div class="info-card"><span>Status</span><strong>{{ stateInfo(detailDeposit.state).text }}</strong></div>
        <div class="info-card"><span>Sales</span><strong>{{ salesName(detailDeposit.id_sales) }}</strong></div><div class="info-card"><span>Tanggal Pengajuan</span><strong>{{ formatDate(detailDeposit.submitted_at) }}</strong></div>
        <div class="info-card"><span>Sumber</span><strong>{{ detailDeposit.kind==='CASH' ? 'Tunai' : 'Transfer' }}</strong></div><div class="info-card"><span>Nominal</span><strong>{{ formatCurrency(detailDeposit.amount) }}</strong></div>
        <div class="info-card wide"><span>Referensi</span><strong>{{ detailDeposit.reference }}</strong></div>
        <div v-if="detailDeposit.journal_id" class="info-card"><span>{{ detailDeposit.bank_fund_source_id ? 'Jurnal bank asal' : 'Jurnal' }}</span><strong>#{{ detailDeposit.journal_id }}</strong></div>
        <div v-if="detailDeposit.decided_at" class="info-card"><span>Tanggal Keputusan</span><strong>{{ formatDate(detailDeposit.decided_at) }}</strong></div>
        <div v-if="detailDeposit.decision_note" class="info-card wide"><span>Catatan Keputusan</span><p class="mt-2 whitespace-pre-wrap text-sm">{{ detailDeposit.decision_note }}</p></div>
        <p v-if="ownDeposit(detailDeposit) && detailDeposit.state==='SUBMITTED'" class="canvas-note wide">Setoran ini diajukan oleh akun Anda. Penerima lain yang berwenang harus mengonfirmasinya.</p>
      </div>
      <template #footer><div class="canvas-ui flex justify-end"><button class="btn-secondary" @click="detailDeposit=null">Tutup</button></div></template>
    </AppModal>
  </div>
</template>
