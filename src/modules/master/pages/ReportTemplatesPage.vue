<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { getBranches, getCompanies, getPrincipals } from '@/api/master';
import { principalReportTemplates as api } from '@/api/principalClaims';
import { useAuthStore } from '@/stores/auth';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { hasMenuAction } from '@/utils/permissionAccess';
import { getBranchOptionsForCompany, getCompanyOptionsForScope } from '@/utils/filterScope';
import { firstLocalDayOfMonth, toLocalDateInputValue } from '@/utils/date';
import { financialTableHtml, reportContext, showFinancialPrint } from '@/utils/financialReportPrint';
import { downloadCsv } from '@/modules/finance/financialExport';
import AppFormField from '@/shared/components/AppFormField.vue';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadRefresh = useActiveListRefresh(load);


const auth = useAuthStore();
const can = action => hasMenuAction(auth, 'm.master-data.tl', action);
const principal = ref('');
const principals = ref([]);
const templates = ref([]);
const kinds = ref([]);
const draft = ref(null);
const pendingDelete = ref(null);
const error = ref('');
const modalError = ref('');
const loading = ref(false);
const saving = ref(false);
const companies = ref([]);
const branches = ref([]);
const exportForm = ref(null);
const report = ref(null);
const reportLoading = ref(false);
const reportError = ref('');
const companyOptions = computed(() => getCompanyOptionsForScope(companies.value, auth));
const branchOptions = computed(() => getBranchOptionsForCompany(
  branches.value, auth, exportForm.value?.companyId, false, companies.value
));
const exportReady = computed(() => !!report.value && report.value.key === JSON.stringify(exportForm.value));
let requestId = 0;
const selectedKinds = computed(() => (draft.value?.kinds || []).map(key => kinds.value.find(item => item.kind === key))
  .filter(Boolean).map(source => ({ ...source, groups: [
    { title: 'Header', columns: source.columns.filter(column => !column.detail) },
    { title: 'Detail produk', columns: source.columns.filter(column => column.detail) }
  ].filter(group => group.columns.length) })));
const validDraft = computed(() => selectedKinds.value.length > 0 && selectedKinds.value.every(source =>
  source.columns.some(column => draft.value.columns[`${source.kind}:${column.key}`]?.enabled)
));
const kindOptions = computed(() => kinds.value.map(item => ({ value: item.kind, label: item.name })));

onMounted(async () => {
  try {
    const list = normalizeList(unwrapResponse(await getPrincipals()));
    principals.value = list.map(row => ({ value: String(row.id), label: [row.kode, row.nama].filter(Boolean).join(' · ') }));
    if (can('export')) {
      const [companyData, branchData] = await Promise.all([getCompanies(), getBranches()]);
      companies.value = normalizeList(unwrapResponse(companyData));
      branches.value = normalizeList(unwrapResponse(branchData));
    }
  } catch (err) {
    error.value = normalizeError(err, 'Daftar principal belum dapat dimuat.');
  }
});

async function load(background = false) {
  background = background === true;
  const refreshIsCurrent = loadRefresh(background, []);
  const current = ++requestId;
  if (!background) templates.value = [];
  if (!background) kinds.value = [];
  if (!background) error.value = '';
  loading.value = Boolean(principal.value);
  if (!principal.value) return;
  try {
    const result = await api.list(principal.value);
    if (background && !refreshIsCurrent()) return;
    if (current !== requestId) return;
    templates.value = result.templates;
    kinds.value = result.kinds;
  } catch (err) {
    if (background) return;
    if (current === requestId) error.value = normalizeError(err, 'Daftar template belum dapat dimuat.');
  } finally {
    if (!background) { if (current === requestId) loading.value = false; }
  }
}

function edit(row) {
  modalError.value = '';
  draft.value = { id: row?.id, name: row?.name || '', kinds: [], columns: {}, statusFilters: { ...(row?.status_filters || {}) },
    custom: (row?.columns || []).filter(column => /^custom_[1-9]\d?$/.test(column.key)).map(column => ({ ...column })) };
  selectKinds(row?.kinds || (row?.kind ? [row.kind] : []), row?.columns || null);
}

function selectKinds(next, saved = null) {
  const old = draft.value.columns;
  draft.value.kinds = next;
  draft.value.columns = Object.fromEntries(selectedKinds.value.flatMap(source => source.columns.map(column => {
    const key = `${source.kind}:${column.key}`;
    const stored = saved?.find(item => item.key === key || (next.length === 1 && item.key === column.key));
    return [key, old[key] || {
      enabled: saved ? Boolean(stored) : !column.detail,
      label: stored?.label || (next.length > 1 ? `${column.label} (${source.name})` : column.label)
    }];
  })));
}

function mergedColumnLabels(columns) {
  const seen = new Set();
  return columns.map(column => column.label.trim()).filter(label => {
    const key = label.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);return true;
  });
}

function addCustomColumn() {
  const columns = draft.value.custom;
  const index = Array.from({ length: 24 }, (_, position) => position + 1)
    .find(position => !columns.some(column => column.key === `custom_${position}`));
  if (index) columns.push({ key: `custom_${index}`, label: '', value: '' });
}

async function save() {
  if (saving.value || !validDraft.value || !can(draft.value.id ? 'update' : 'create')) return;
  saving.value = true;
  modalError.value = '';
  try {
    const columns = Object.entries(draft.value.columns)
      .filter(([, column]) => column.enabled)
      .map(([key, column]) => ({ key: draft.value.kinds.length === 1 ? key.split(':')[1] : key, label: column.label }));
    columns.push(...draft.value.custom);
    const status_filters = Object.fromEntries(selectedKinds.value
      .filter(source => source.statuses?.length && draft.value.statusFilters[source.kind]?.length)
      .map(source => [source.kind, draft.value.statusFilters[source.kind]]));
    await api.save({ status_filters, id_principal: principal.value, name: draft.value.name, kinds: draft.value.kinds, columns }, draft.value.id);
    draft.value = null;
    await load();
  } catch (err) {
    modalError.value = normalizeError(err, 'Template belum dapat disimpan.');
  } finally {
    saving.value = false;
  }
}

async function remove() {
  if (saving.value || !can('delete') || !pendingDelete.value) return;
  saving.value = true;
  modalError.value = '';
  try {
    await api.remove(pendingDelete.value.id);
    pendingDelete.value = null;
    await load();
  } catch (err) {
    modalError.value = normalizeError(err, 'Template belum dapat dihapus.');
  } finally {
    saving.value = false;
  }
}

function openExport(row) {
  const today = new Date();
  report.value = null;
  reportError.value = '';
  exportForm.value = {
    id: row.id, name: row.name,
    companyId: companyOptions.value.length === 1 ? companyOptions.value[0].value : '',
    branchId: '', from: toLocalDateInputValue(firstLocalDayOfMonth(today)),
    to: toLocalDateInputValue(today), search: ''
  };
  if (branchOptions.value.length === 1) exportForm.value.branchId = branchOptions.value[0].value;
}

async function loadReport() {
  const form = exportForm.value;
  if (!can('export') || !form?.companyId || !form?.branchId || reportLoading.value) return;
  const key = JSON.stringify(form);
  report.value = null;
  reportError.value = '';
  reportLoading.value = true;
  try {
    const result = await api.export(form.id, {
      id_perusahaan: form.companyId, id_cabang: form.branchId,
      from: form.from, to: form.to, search: form.search || undefined
    });
    if (key === JSON.stringify(exportForm.value)) {
      report.value = {
        key, columns: result.columns.map(column => column.label),
        currencyColumns: result.columns.flatMap((column, index) =>
          ['total', 'dibayar', 'retur', 'sisa', 'requested_amount', 'approved_amount', 'harga_jual_default',
            'item_price', 'item_discount', 'item_total', 'item_tax', 'item_subtotal'].includes(column.key.split(':').pop()) ? [index] : []),
        rows: result.rows.map(row => result.columns.map(column => row[column.key] ?? ''))
      };
    }
  } catch (err) {
    reportError.value = normalizeError(err, 'Laporan belum dapat dimuat.');
  } finally {
    reportLoading.value = false;
  }
}

function exportReport(format) {
  if (!exportReady.value) return;
  const form = exportForm.value;
  const { columns, rows } = report.value;
  if (format === 'csv') {
    downloadCsv(columns, rows, form.name);
    return;
  }
  const context = reportContext(form, companies.value, branches.value, auth.user);
  const html = financialTableHtml(form.name, context, columns, rows, { currencyNumbers: false, currencyColumns: report.value.currencyColumns });
  if (!showFinancialPrint(form.name, html)) reportError.value = 'Izinkan pop-up untuk membuka pratinjau cetak.';
}

watch(principal, load);
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="Template Laporan" description="Atur kolom dan nama header untuk ekspor CSV dan PDF masing-masing principal." />
    <section class="flex flex-wrap items-end justify-between gap-4 rounded-2xl border bg-white p-4 dark:bg-slate-900">
      <AppSearchSelect v-model="principal" label="Principal" placeholder="Pilih principal" :options="principals" class="w-full max-w-sm" />
      <button v-if="can('create')" class="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        :disabled="loading || !kinds.length" @click="edit(null)">Tambah Template</button>
    </section>
    <p v-if="error" role="alert" class="rounded-xl border border-rose-400 p-4 text-rose-600">{{ error }}</p>
    <div class="overflow-x-auto rounded-2xl border">
      <table class="w-full text-left text-sm">
        <thead class="bg-slate-100 dark:bg-slate-800"><tr>
          <th class="p-4">Template</th><th class="p-4">Laporan</th><th class="p-4">Kolom ekspor</th><th class="p-4">Aksi</th>
        </tr></thead>
        <tbody class="divide-y">
          <tr v-if="!templates.length"><td colspan="4" class="p-8 text-center text-slate-500">{{ loading ? 'Memuat…' : principal ? 'Belum ada template.' : 'Pilih principal untuk melihat template.' }}</td></tr>
          <tr v-for="row in templates" :key="row.id">
            <td class="p-4 font-semibold">{{ row.name }}</td>
            <td class="p-4">{{ (row.kinds || [row.kind]).map(key => kinds.find(item => item.kind === key)?.name || key).join(' · ') }}</td>
            <td class="p-4">{{ mergedColumnLabels(row.columns).join(' · ') }}</td>
            <td class="p-4"><div class="flex gap-2">
              <button v-if="can('export')" class="rounded-lg border px-3 py-2" @click="openExport(row)">Ekspor / Cetak</button>
              <button v-if="can('update')" class="rounded-lg border px-3 py-2" @click="edit(row)">Edit</button>
              <button v-if="can('delete')" class="rounded-lg border px-3 py-2 text-rose-600" @click="pendingDelete = row; modalError = ''">Hapus</button>
            </div></td>
          </tr>
        </tbody>
      </table>
    </div>
    <AppModal :open="!!exportForm" :title="exportForm?.name || 'Ekspor Laporan'" size="full" @close="!reportLoading && (exportForm = null)">
      <form v-if="exportForm" class="space-y-4" @submit.prevent="loadReport">
        <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <AppSearchSelect v-model="exportForm.companyId" label="Perusahaan" :options="companyOptions" @update:model-value="exportForm.branchId = ''" />
          <AppSearchSelect v-model="exportForm.branchId" label="Cabang" :options="branchOptions" :disabled="!exportForm.companyId" />
          <AppFormField v-model="exportForm.from" label="Dari tanggal" type="date" required />
          <AppFormField v-model="exportForm.to" label="Sampai tanggal" type="date" required />
          <AppFormField v-model="exportForm.search" label="Cari" maxlength="150" />
        </div>
        <p v-if="reportError" role="alert" class="text-sm text-rose-600">{{ reportError }}</p>
        <div class="flex flex-wrap gap-2">
          <button type="submit" class="btn-primary" :disabled="reportLoading || !exportForm.companyId || !exportForm.branchId">{{ reportLoading ? 'Memuat…' : 'Tinjau laporan' }}</button>
          <button type="button" class="btn-secondary" :disabled="!exportReady" @click="exportReport('csv')">Unduh CSV</button>
          <button type="button" class="btn-secondary" :disabled="!exportReady" @click="exportReport('pdf')">Cetak / PDF</button>
        </div>
        <div v-if="exportReady" class="space-y-2">
          <p class="text-sm text-slate-500">{{ report.rows.length }} baris · Pratinjau maksimal 25 baris.</p>
          <div class="max-h-[55vh] overflow-auto rounded-xl border border-[var(--color-border)]"
            role="region" aria-label="Pratinjau tabel laporan" tabindex="0">
            <table class="w-max min-w-full text-left text-sm">
              <thead class="sticky top-0 z-10 bg-[var(--color-surface-muted)]">
                <tr>
                  <th v-for="(column, index) in report.columns" :key="index" scope="col"
                    class="min-w-28 whitespace-nowrap px-4 py-3 font-semibold">{{ column }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, index) in report.rows.slice(0, 25)" :key="index" class="border-t border-[var(--color-border)]">
                  <td v-for="(value, column) in row" :key="column" class="max-w-80 break-words px-4 py-3 align-top">{{ value }}</td>
                </tr>
                <tr v-if="!report.rows.length">
                  <td :colspan="report.columns.length" class="px-4 py-8 text-center text-slate-500">Tidak ada data sesuai filter.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </form>
    </AppModal>
    <AppModal :open="!!draft" :title="draft?.id ? 'Edit Template' : 'Tambah Template'" @close="!saving && (draft = null)">
      <form v-if="draft" class="space-y-4" @submit.prevent="save">
        <AppFormField v-model="draft.name" label="Nama template" required maxlength="100" />
        <AppSearchSelect :model-value="draft.kinds" label="Jenis laporan" :options="kindOptions" multiple
          placeholder="Pilih satu atau beberapa jenis laporan" @update:model-value="selectKinds($event)" />
        <p v-if="draft.kinds.length > 1" class="text-sm text-slate-500">Kolom dari semua jenis terpilih masuk ke satu file. Setiap baris memakai data dari laporan asalnya.</p>
        <p class="text-sm text-slate-500">Nama kolom boleh sama. Nama yang sama digabung menjadi satu kolom pada hasil laporan. Nilai berbeda dalam satu baris dipisahkan dengan /, bukan dijumlahkan.</p>
        <section v-for="source in selectedKinds" :key="source.kind" class="overflow-hidden rounded-xl border border-[var(--color-border)]">
          <h3 class="bg-[var(--color-surface-muted)] px-4 py-3 text-sm font-semibold">{{ source.name }}</h3>
          <div v-if="source.statuses?.length" class="border-t px-4 py-3">
            <AppSearchSelect
              :model-value="draft.statusFilters[source.kind] || []"
              :options="source.statuses" label="Status yang ditampilkan" multiple
              placeholder="Semua status"
              @update:model-value="draft.statusFilters[source.kind] = $event"
            />
            <p class="mt-1 text-xs text-slate-500">Kosongkan pilihan untuk menampilkan semua status.</p>
          </div>
          <div v-for="group in source.groups" :key="group.title">
            <h4 class="border-t px-4 py-2 text-xs font-semibold uppercase text-slate-500">{{ group.title }}</h4>
            <div v-for="column in group.columns" :key="column.key" class="grid items-center gap-3 border-t border-[var(--color-border)] px-4 py-3 sm:grid-cols-2">
              <label class="flex items-center gap-2"><input v-model="draft.columns[source.kind + ':' + column.key].enabled" type="checkbox"> {{ column.label }}</label>
              <input v-model="draft.columns[source.kind + ':' + column.key].label" class="w-full rounded-lg border bg-transparent px-3 py-2 text-sm"
                :aria-label="`Alias ${column.label} · ${source.name}`" placeholder="Nama alias" maxlength="100"
                :disabled="!draft.columns[source.kind + ':' + column.key].enabled">
            </div>
          </div>
        </section>
        <section v-if="draft.kinds.length" class="space-y-3 rounded-xl border border-[var(--color-border)] p-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-semibold">Kolom tambahan</h3>
              <p class="text-sm text-slate-500">Isi yang ditulis akan muncul pada setiap baris laporan.</p>
            </div>
            <button type="button" class="btn-secondary" :disabled="draft.custom.length >= 24" @click="addCustomColumn">Tambah kolom</button>
          </div>
          <div v-for="(column, index) in draft.custom" :key="column.key" class="grid items-end gap-3 sm:grid-cols-[1fr_2fr_auto]">
            <AppFormField v-model="column.label" label="Nama kolom" maxlength="100" required />
            <AppFormField v-model="column.value" label="Isi kolom" maxlength="500" />
            <button type="button" class="btn-secondary" @click="draft.custom.splice(index, 1)">Hapus kolom</button>
          </div>
        </section>
        <p v-if="modalError" class="text-sm text-rose-600" role="alert">{{ modalError }}</p>
        <button class="rounded-xl bg-brand-600 px-4 py-2 text-white disabled:opacity-50" :disabled="saving || !validDraft">Simpan Template</button>
      </form>
    </AppModal>
    <AppModal :open="!!pendingDelete" title="Hapus Template" @close="!saving && (pendingDelete = null)">
      <p>Hapus template <strong>{{ pendingDelete?.name }}</strong> dari pilihan ekspor principal?</p>
      <p v-if="modalError" class="mt-3 text-sm text-rose-600" role="alert">{{ modalError }}</p>
      <template #footer><button class="rounded-xl bg-rose-700 px-4 py-2 text-white" :disabled="saving" @click="remove">Hapus Template</button></template>
    </AppModal>
  </div>
</template>
