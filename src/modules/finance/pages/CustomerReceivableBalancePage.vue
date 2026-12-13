<script setup>
import { useActiveRefresh } from '@/shared/utils/useActiveRefresh';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { getBranches, getCompanies, getPrincipals } from '@/api/master';
import { getCustomerReceivableCard } from '@/api/finance';
import { useAuthStore } from '@/stores/auth';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { getLoginBranchId, getLoginCompanyId, isSuperUser } from '@/utils/accessScope';
import { getBranchOptionsForCompany, getCompanyOptionsForScope } from '@/utils/filterScope';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';

const auth = useAuthStore();
const currency = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
const initial = () => ({
  id_perusahaan: isSuperUser(auth) ? '' : String(getLoginCompanyId(auth.user) || ''),
  id_cabang: isSuperUser(auth) ? '' : String(getLoginBranchId(auth.user) || ''),
  id_principal: '', search: '', date_from: today.slice(0, 7) + '-01', date_to: today
});
const filters = reactive(initial());
const applied = ref(null);
const branches = ref([]), companies = ref([]), principals = ref([]);
const referencesError = ref('');
const companyOptions = computed(() => getCompanyOptionsForScope(companies.value, auth));
const branchOptions = computed(() => getBranchOptionsForCompany(branches.value, auth, filters.id_perusahaan));
const principalOptions = computed(() => principals.value
  .filter(p => !filters.id_perusahaan || String(p.id_perusahaan) === String(filters.id_perusahaan)
    || (Array.isArray(p.id_perusahaan_list) ? p.id_perusahaan_list : String(p.id_perusahaan_list || '').match(/\d+/g) || [])
      .some(id => String(id) === String(filters.id_perusahaan)))
  .map(p => ({ value: String(p.id), label: [p.kode, p.nama].filter(Boolean).join(' · ') })));
watch(() => filters.id_perusahaan, () => {
  if (!branchOptions.value.some(b => String(b.value) === filters.id_cabang)) filters.id_cabang = '';
  if (!principalOptions.value.some(p => p.value === filters.id_principal)) filters.id_principal = '';
});

const fresh = () => ({ rows: [], summary: {}, page: 1, total: 0, size: 50, loading: false, error: '', version: 0 });
const list = reactive(fresh()), detail = reactive(fresh());
const selected = ref(null);
const columns = [
  { key: 'journalLabel', label: 'No. Jurnal' }, { key: 'dateLabel', label: 'Tanggal' },
  { key: 'keterangan', label: 'Keterangan' },
  { key: 'kode_customer', label: 'Kode Customer' }, { key: 'nama_customer', label: 'Nama Customer' },
  { key: 'jenis', label: 'Jenis' }, { key: 'debitLabel', label: 'Debit' },
  { key: 'creditLabel', label: 'Kredit' },
  { key: 'balanceLabel', label: 'Saldo' }
];
const money = value => currency.format(Number(value || 0));
const cards = state => [
  ['Saldo awal', money(state.summary.opening)], ['Debit periode', money(state.summary.debit)],
  ['Kredit periode', money(state.summary.kredit)], ['Saldo akhir', money(state.summary.saldo)]
];
const maxPage = state => Math.max(1, Math.ceil(state.total / state.size));

async function load(state, params, page, background = false) {
  const version = ++state.version;
  if (!background) { state.loading = true; state.error = ''; state.rows = []; }
  try {
    const data = unwrapResponse(await getCustomerReceivableCard({ ...params, page }));
    if (state.version !== version) return;
    state.rows = (data.items || []).map(row => ({
      ...row, key: [row.id_perusahaan, row.id_cabang, row.id_customer, row.id_jurnal].join(':'),
      dateLabel: row.tanggal ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(row.tanggal)) : '—',
      journalLabel: row.id_jurnal ? `#${row.id_jurnal}` : '—',
      debitLabel: money(row.debit), creditLabel: money(row.kredit), balanceLabel: money(row.saldo)
    }));
    state.summary = data.summary || {};
    state.total = Number(data.total || 0);
    state.page = page;
    state.size = Number(data.page_size || 50);
  } catch (error) {
    if (!background && state.version === version) {
      state.error = normalizeError(error, 'Kartu piutang belum bisa dimuat.');
      state.summary = {}; state.total = 0; state.page = 1;
    }
  } finally { if (!background && state.version === version) state.loading = false; }
}
useActiveRefresh(() => {
  if (applied.value && !list.loading && !selected.value) return load(list, applied.value, list.page, true);
}, undefined, { interval: 30_000, immediate: false });
function apply() {
  selected.value = null; detail.version++;
  applied.value = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
  return load(list, applied.value, 1);
}
function reset() { Object.assign(filters, initial()); return apply(); }
function loadDetail(page = 1) {
  const row = selected.value;
  if (!row) return;
  return load(detail, {
    ...applied.value, id_customer: row.id_customer, id_cabang: row.id_cabang, id_perusahaan: row.id_perusahaan
  }, page);
}
function openDetail(row) { selected.value = row; detail.summary = {}; detail.total = 0; detail.page = 1; return loadDetail(); }

onMounted(async () => {
  const result = await Promise.allSettled([getBranches(), getCompanies(), getPrincipals()]);
  [branches, companies, principals].forEach((target, i) => {
    if (result[i].status === 'fulfilled') target.value = normalizeList(unwrapResponse(result[i].value));
  });
  if (result.some(item => item.status === 'rejected')) referencesError.value = 'Sebagian pilihan filter belum berhasil dimuat.';
  await apply();
});
</script>

<template>
  <section class="workflow-ui space-y-5">
    <PageHeader title="Kartu Piutang Customer" description="Saldo dan mutasi Piutang Usaha per customer berdasarkan jurnal yang sudah dibukukan.">
      <button class="workflow-btn" :disabled="list.loading" @click="apply">Muat ulang</button>
    </PageHeader>
    <form class="workflow-card space-y-4" @submit.prevent="apply">
      <div><h2 class="font-semibold">Filter kartu piutang</h2><p class="workflow-caption">Saldo awal dihitung dari mutasi sebelum tanggal mulai.</p></div>
      <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <AppSearchSelect v-model="filters.id_perusahaan" label="Perusahaan" :options="companyOptions" placeholder="Semua perusahaan dalam akses" />
        <AppSearchSelect v-model="filters.id_cabang" label="Cabang" :options="branchOptions" placeholder="Semua cabang dalam akses" />
        <AppSearchSelect v-model="filters.id_principal" label="Principal" :options="principalOptions" placeholder="Semua principal" />
        <label class="workflow-label">Dari tanggal<input v-model="filters.date_from" class="workflow-input" type="date" required></label>
        <label class="workflow-label">Sampai tanggal<input v-model="filters.date_to" class="workflow-input" type="date" :min="filters.date_from" required></label>
        <label class="workflow-label">Cari customer<input v-model.trim="filters.search" class="workflow-input" placeholder="Kode atau nama customer"></label>
      </div>
      <div class="flex gap-2"><button class="workflow-btn workflow-btn-primary" :disabled="list.loading">Terapkan</button>
        <button type="button" class="workflow-btn" @click="reset">Reset</button></div>
    </form>
    <p v-if="referencesError" class="workflow-notice workflow-notice-warning">{{ referencesError }}</p>
    <p v-if="list.error" role="alert" class="workflow-notice workflow-notice-error">{{ list.error }}</p>
    <p v-else-if="Number(list.summary.unlinked)" class="workflow-notice workflow-notice-warning">
      {{ list.summary.unlinked }} baris jurnal piutang dalam cakupan perusahaan/cabang belum dapat ditelusuri ke customer. Baris tersebut belum masuk saldo kartu; periksa di Buku Besar.
    </p>
    <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div v-for="[label,value] in cards(list)" :key="label" class="workflow-card"><p class="workflow-caption">{{ label }}</p><p class="text-lg font-bold">{{ value }}</p></div>
    </div>
    <p class="workflow-caption">Satu baris per customer, perusahaan, dan cabang. Nomor jurnal, tanggal, keterangan, dan jenis mengikuti mutasi terakhir. Klik baris untuk melihat mutasi periode.</p>
    <AppTable class="receivable-table" :rows="list.rows" :columns="columns" :loading="list.loading" :paginated="false" clickable-rows row-key="key"
      :empty-message="list.error ? 'Data belum berhasil dimuat.' : 'Tidak ada kartu piutang sesuai filter.'" @row-click="openDetail">
      <template #cell-nama_customer="{ row }">
        <button type="button" class="text-left font-semibold" @click.stop="openDetail(row)">{{ row.nama_customer }}</button>
        <p class="workflow-caption">{{ row.nama_perusahaan }} · {{ row.nama_cabang }}</p>
      </template>
    </AppTable>
    <div v-if="list.total > list.size" class="flex items-center justify-end gap-3">
      <button class="workflow-btn" :disabled="list.loading || list.page <= 1" @click="load(list, applied, list.page-1)">Sebelumnya</button>
      <span class="workflow-caption">{{ list.page }} / {{ maxPage(list) }}</span>
      <button class="workflow-btn" :disabled="list.loading || list.page >= maxPage(list)" @click="load(list, applied, list.page+1)">Berikutnya</button>
    </div>
    <AppModal :open="!!selected" :title="`Kartu Piutang · ${selected?.nama_customer || ''}`"
      :description="[selected?.kode_customer, selected?.nama_perusahaan, selected?.nama_cabang].filter(Boolean).join(' · ')"
      size="6xl" @close="selected=null; detail.version++">
      <div class="workflow-ui space-y-4">
        <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div v-for="[label,value] in cards(detail)" :key="label" class="workflow-inset"><p class="workflow-caption">{{ label }}</p><p class="text-lg font-bold">{{ value }}</p></div>
        </div>
        <p v-if="detail.error" role="alert" class="workflow-notice workflow-notice-error">{{ detail.error }}</p>
        <p class="workflow-caption">{{ applied?.date_from }} sampai {{ applied?.date_to }} · saldo berjalan per jurnal</p>
        <AppTable class="receivable-table" :rows="detail.rows" :columns="columns" :loading="detail.loading" :paginated="false" row-key="key"
          :empty-message="detail.error ? 'Mutasi belum berhasil dimuat.' : 'Tidak ada mutasi pada periode ini.'" />
        <div v-if="detail.total > detail.size" class="flex items-center justify-end gap-3">
          <button class="workflow-btn" :disabled="detail.loading || detail.page <= 1" @click="loadDetail(detail.page-1)">Sebelumnya</button>
          <span class="workflow-caption">{{ detail.page }} / {{ maxPage(detail) }}</span>
          <button class="workflow-btn" :disabled="detail.loading || detail.page >= maxPage(detail)" @click="loadDetail(detail.page+1)">Berikutnya</button>
        </div>
      </div>
    </AppModal>
  </section>
</template>

<style scoped>
.receivable-table :deep(th:nth-child(3)) { min-width: 18rem; }
.receivable-table :deep(th:nth-child(5)) { min-width: 12rem; }
.receivable-table :deep(td:nth-last-child(-n+3)) { white-space: nowrap; }
.receivable-table :deep(td:last-child) { font-weight: 600; }
</style>
