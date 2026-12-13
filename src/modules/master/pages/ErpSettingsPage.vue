<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { getCallplanPreview, getProductPpnList, getTaxKinds, updateCallplanActiveSettings } from '@/api/master';
import { closing } from '@/api/closing';
import { useAuthStore } from '@/stores/auth';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { hasPermissionForMode } from '@/utils/permissionAccess';
import AppTable from '@/shared/components/AppTable.vue';
import PageHeader from '@/shared/components/PageHeader.vue';

const auth = useAuthStore();
const canPreviewCallplan = computed(() => hasPermissionForMode(auth, {
  menuPermissions: ['m.supervisor-sales.kc.view'], legacyPermissions: ['supervisor-sales.callplan.view']
}));
const tabs = computed(() => [
  { id: 'system', label: 'Setup Sistem', allowed: canPreviewCallplan.value },
  { id: 'tax', label: 'Master Perpajakan', allowed: hasPermissionForMode(auth, {
    menuPermissions: ['m.master-data.pp.view'], legacyPermissions: ['master.products.view']
  }) },
  { id: 'closing', label: 'Closing', allowed: auth.hasPermission('finance.closing.view') }
]);
const activeTab = ref('');
const date = ref('');
const preview = ref(null);
const taxes = ref([]);
const closings = ref([]);
const loading = ref(false);
const error = ref('');
const saveStatus = ref('');
const saving = ref(false);
const canSave = computed(() => auth.permissions?.includes('*'));
const settings = reactive({ mode: 'AUTO', iso_day: null, cycle_week: null, revision: null });
let requestId = 0;

const days = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const idNumber = new Intl.NumberFormat('id-ID');
const todayWib = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const taxColumns = [
  { key: 'kode', label: 'Kode' },
  { key: 'nama', label: 'Jenis pajak' },
  { key: 'tax_group', label: 'Kelompok' },
  { key: 'rate', label: 'Tarif berlaku' },
  { key: 'valid_from', label: 'Berlaku mulai' }
];
const closingColumns = [
  { key: 'company_name', label: 'Perusahaan' },
  { key: 'mode_label', label: 'Jenis' },
  { key: 'date_from', label: 'Dari' },
  { key: 'date_through', label: 'Sampai' },
  { key: 'state', label: 'Status' }
];

async function load(tab = activeTab.value) {
  const current = ++requestId;
  error.value = '';
  loading.value = true;
  try {
    if (tab === 'system') {
      preview.value = null;
      if (!canPreviewCallplan.value) return;
      const result = unwrapResponse(await getCallplanPreview(date.value));
      if (current !== requestId) return;
      preview.value = result;
      date.value = result.date;
      if (result.settings && result.settings.revision !== settings.revision) {
        Object.assign(settings, result.settings);
      }
    } else if (tab === 'tax') {
      const [kindResponse, rateResponse] = await Promise.all([getTaxKinds(), getProductPpnList()]);
      if (current !== requestId) return;
      const rates = normalizeList(unwrapResponse(rateResponse));
      const today = todayWib();
      taxes.value = normalizeList(unwrapResponse(kindResponse)).map((kind) => {
        const currentRate = rates
          .filter((rate) => String(rate.tax_kind_id) === String(kind.id) && rate.is_active &&
            rate.valid_from <= today && (!rate.valid_until || rate.valid_until >= today))
          .sort((left, right) => right.valid_from.localeCompare(left.valid_from))[0];
        return {
          ...kind,
          rate: currentRate ? `${idNumber.format(Number(currentRate.persentase))}%` : 'Belum berlaku',
          valid_from: currentRate?.valid_from || '—'
        };
      });
    } else if (tab === 'closing') {
      const result = await closing.list();
      if (current !== requestId) return;
      closings.value = normalizeList(result.rows).map((row) => ({
        ...row, mode_label: row.mode === 'ACCOUNTING' ? 'Akuntansi' : 'Operasional'
      }));
    }
  } catch (err) {
    if (current === requestId) error.value = normalizeError(err);
  } finally {
    if (current === requestId) loading.value = false;
  }
}

function changeMode(event) {
  settings.mode = event.target.value;
  if (settings.mode === 'MANUAL') {
    settings.iso_day ??= preview.value?.iso_day || 1;
    settings.cycle_week ??= preview.value?.imported_week || 1;
  }
}

async function saveSettings() {
  if (!canSave.value || saving.value || settings.revision === null) return;
  saving.value = true;
  error.value = '';
  saveStatus.value = '';
  try {
    const saved = unwrapResponse(await updateCallplanActiveSettings({ ...settings }));
    Object.assign(settings, saved);
    saveStatus.value = 'Pengaturan Call Plan tersimpan.';
    date.value = '';
    await load('system');
  } catch (err) {
    error.value = normalizeError(err);
  } finally {
    saving.value = false;
  }
}

watch(tabs, (options) => {
  if (!options.some((tab) => tab.allowed && tab.id === activeTab.value)) {
    activeTab.value = options.find((tab) => tab.allowed)?.id || '';
  }
}, { immediate: true });

watch(activeTab, (tab) => {
  if (tab) load(tab);
  else {
    requestId += 1;
    loading.value = false;
    error.value = '';
  }
}, { immediate: true });
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="Pengaturan ERP" />
    <nav v-if="activeTab" aria-label="Bagian Pengaturan ERP" class="flex flex-wrap gap-2">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        :disabled="!tab.allowed || saving"
        :aria-pressed="activeTab === tab.id"
        :class="activeTab === tab.id ? 'btn-primary' : 'btn-secondary'"
        class="disabled:opacity-50"
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
      </button>
    </nav>

    <p v-if="error" role="alert" class="text-sm text-rose-500">{{ error }}</p>

    <template v-if="activeTab === 'system'">
    <section v-if="settings.revision !== null" aria-labelledby="callplan-settings-title" class="workflow-card space-y-4">
      <div>
        <h2 id="callplan-settings-title" class="text-lg font-semibold">Hari dan Minggu Aktif Call Plan</h2>
        <p class="text-sm text-slate-500">Berlaku untuk semua cabang. Mode manual mengganti hari dan minggu aktif WIB hingga mode otomatis dipilih kembali.</p>
      </div>
      <form class="flex flex-wrap items-end gap-3" @submit.prevent="saveSettings">
        <label class="grid gap-1.5 text-sm font-medium">
          Mode kalender
          <select aria-label="Mode kalender" :value="settings.mode" class="field" :disabled="!canSave || saving" @change="changeMode">
            <option value="AUTO">Otomatis (WIB)</option>
            <option value="MANUAL">Manual</option>
          </select>
        </label>
        <template v-if="settings.mode === 'MANUAL'">
          <label class="grid gap-1.5 text-sm font-medium">
            Hari aktif
            <select v-model.number="settings.iso_day" aria-label="Hari aktif" class="field" :disabled="!canSave || saving" required>
              <option v-for="(day, index) in days" :key="day" :value="index + 1">{{ day }}</option>
            </select>
          </label>
          <label class="grid gap-1.5 text-sm font-medium">
            Minggu aktif
            <select v-model.number="settings.cycle_week" aria-label="Minggu aktif" class="field" :disabled="!canSave || saving" required>
              <option v-for="week in 4" :key="week" :value="week">W{{ week }}</option>
            </select>
          </label>
        </template>
        <button v-if="canSave" type="submit" class="btn-primary" :disabled="saving || loading">
          {{ saving ? 'Menyimpan…' : 'Simpan Pengaturan Call Plan' }}
        </button>
      </form>
      <p v-if="saveStatus" role="status" class="text-sm text-emerald-600">{{ saveStatus }}</p>
    </section>
    <section aria-labelledby="callplan-preview-title" class="workflow-card space-y-5">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="callplan-preview-title" class="text-lg font-semibold">Pratinjau Call Plan</h2>
          <p class="text-sm text-slate-500">Kalender Sales Mobile · Asia/Jakarta (WIB)</p>
        </div>
        <RouterLink to="/supervisor-sales/callplan-calendar" class="btn-secondary">Buka kalender</RouterLink>
      </div>
      <form class="flex flex-wrap items-end gap-3" @submit.prevent="load()">
        <label class="grid gap-1.5 text-sm font-medium">
          Tanggal pratinjau
          <input v-model="date" aria-label="Tanggal pratinjau" type="date" required :disabled="loading || saving"
                 class="rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                 @input="preview = null">
        </label>
        <button type="submit" class="btn-primary" :disabled="loading || saving">Tinjau</button>
      </form>
      <p v-if="loading" role="status" class="text-sm text-slate-500">Memuat pratinjau…</p>
      <template v-if="preview">
        <p v-if="preview.override_applied" class="text-sm font-medium text-slate-500">Pengaturan manual aktif untuk tanggal ini.</p>
        <dl class="grid gap-3 sm:grid-cols-3">
          <div class="rounded-xl border border-slate-300/30 p-4">
            <dt class="text-sm text-slate-500">Hari</dt>
            <dd class="mt-1 text-lg font-semibold">{{ days[preview.iso_day - 1] }}</dd>
          </div>
          <div class="rounded-xl border border-slate-300/30 p-4">
            <dt class="text-sm text-slate-500">Minggu jadwal impor</dt>
            <dd class="mt-1 text-lg font-semibold">W{{ preview.imported_week }}</dd>
          </div>
          <div class="rounded-xl border border-slate-300/30 p-4">
            <dt class="text-sm text-slate-500">Minggu jadwal ERP</dt>
            <dd class="mt-1 text-lg font-semibold">W{{ preview.legacy_week }}</dd>
          </div>
        </dl>
        <p v-if="preview.branch_name" class="text-sm">
          {{ preview.branch_name }} · {{ idNumber.format(preview.schedule_count) }} jadwal aktif ·
          {{ idNumber.format(preview.customer_count) }} customer
        </p>
        <p v-else class="text-sm text-slate-500">Ringkasan jadwal tersedia untuk akun yang memiliki cabang aktif.</p>
      </template>
    </section>
    </template>

    <section v-else-if="activeTab === 'tax'" aria-labelledby="erp-tax-title" class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="erp-tax-title" class="text-lg font-semibold">Tarif pajak yang berlaku</h2>
        <RouterLink to="/master/taxes" class="btn-secondary">Buka Master Pajak</RouterLink>
      </div>
      <AppTable :columns="taxColumns" :rows="taxes" :loading="loading" />
    </section>

    <section v-else-if="activeTab === 'closing'" aria-labelledby="erp-closing-title" class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="erp-closing-title" class="text-lg font-semibold">Periode closing</h2>
        <RouterLink to="/master/closed-periods" class="btn-secondary">Buka Closing &amp; Koreksi</RouterLink>
      </div>
      <AppTable :columns="closingColumns" :rows="closings" :loading="loading" />
    </section>
  </div>
</template>
