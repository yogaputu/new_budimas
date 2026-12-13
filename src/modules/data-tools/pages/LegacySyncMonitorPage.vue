<script setup>
import { computed, onMounted, ref } from 'vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import { getLegacySyncStatus } from '@/api/dataImport';
import { normalizeError, unwrapResponse } from '@/utils/api';
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';

const loadStatusRefresh = useActiveListRefresh(loadStatus);


const loading = ref(false);
const errorMessage = ref('');
const status = ref(null);

const tableLabels = {
  principal: 'Principal',
  produk: 'Produk',
  customer: 'Customer',
  plafon: 'Plafon',
  wms_rack_master: 'Master Rak',
  wms_stock_rak: 'Stok Rak',
  users: 'User',
  sales: 'Sales',
  sales_detail: 'Sales Detail'
};

const tableCards = computed(() => {
  const counts = status.value?.table_counts || {};
  return Object.entries(tableLabels).map(([key, label]) => ({
    key,
    label,
    value: counts[key]
  }));
});

const latestLog = computed(() => status.value?.latest_log || null);
const logInsertCounts = computed(() => latestLog.value?.insert_counts || {});
const latestAudit = computed(() => status.value?.latest_audit || []);
const auditSummary = computed(() => status.value?.audit_summary || []);
const stagingCounts = computed(() => status.value?.staging_counts || []);

function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-';
  return new Intl.NumberFormat('id-ID').format(Number(value));
}

function formatDateTime(value) {
  if (!value) return '-';
  const date = typeof value === 'number' ? new Date(value * 1000) : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(date);
}

function statusBadgeClass(value) {
  if (value === 'error') return 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200';
  return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200';
}

async function loadStatus(background = false) {
  background = background === true;
  const refreshIsCurrent = loadStatusRefresh(background, []);
  if (!background) loading.value = true;
  if (!background) errorMessage.value = '';

  try {
    const response = await getLegacySyncStatus();
    if (background && !refreshIsCurrent()) return;
    status.value = unwrapResponse(response);
  } catch (error) {
    if (background) return;
    errorMessage.value = normalizeError(error, 'Status sync legacy belum bisa dimuat.');
  } finally {
    if (!background) loading.value = false;
  }
}

onMounted(loadStatus);
</script>

<template>
  <div class="space-y-6">
    <PageHeader title="Monitor Sync Legacy">
      <button class="btn-primary" type="button" :disabled="loading" @click="loadStatus">
        {{ loading ? 'Memuat...' : 'Refresh' }}
      </button>
    </PageHeader>

    <div v-if="errorMessage" class="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
      {{ errorMessage }}
    </div>

    <section class="grid gap-4 lg:grid-cols-3">
      <div class="panel p-5">
        <p class="text-sm font-semibold text-slate-600 dark:text-slate-300">Mode Sinkronisasi</p>
        <div class="mt-3 flex items-center gap-3">
          <span class="rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-sm font-semibold text-cyan-800 dark:border-cyan-400/40 dark:bg-cyan-400/10 dark:text-cyan-100">
            Tambah data baru
          </span>
        </div>
      </div>

      <div class="panel p-5">
        <p class="text-sm font-semibold text-slate-600 dark:text-slate-300">Jadwal Cron</p>
        <p class="mt-3 text-lg font-bold text-slate-900 dark:text-white">{{ status?.cron?.schedule || '-' }}</p>
        <p class="mt-1 text-xs text-slate-600 dark:text-slate-300">{{ status?.cron?.script || '-' }}</p>
      </div>

      <div class="panel p-5">
        <p class="text-sm font-semibold text-slate-600 dark:text-slate-300">Log Terakhir</p>
        <div class="mt-3 flex items-center gap-3">
          <span
            class="rounded-full border px-3 py-1 text-sm font-bold"
            :class="statusBadgeClass(latestLog?.status)"
          >
            {{ latestLog?.status === 'error' ? 'Perlu Cek' : 'Normal' }}
          </span>
          <span class="text-sm text-slate-700 dark:text-slate-300">{{ formatDateTime(latestLog?.modified_at) }}</span>
        </div>
      </div>
    </section>

    <section class="panel p-5">
      <div class="mb-4 flex flex-col gap-1">
        <h2 class="text-xl font-bold text-slate-900 dark:text-white">Total Data Saat Ini</h2>
      </div>
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <div
          v-for="item in tableCards"
          :key="item.key"
          class="panel-muted p-4"
        >
          <p class="text-sm font-medium text-slate-600 dark:text-slate-300">{{ item.label }}</p>
          <p class="mt-2 text-2xl font-black text-slate-900 dark:text-white">{{ formatNumber(item.value) }}</p>
        </div>
      </div>
    </section>

    <section class="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
      <div class="panel p-5">
        <div class="mb-4 flex flex-col gap-1">
          <h2 class="text-xl font-bold text-slate-900 dark:text-white">Data Ditambahkan pada Sinkronisasi Terakhir</h2>
        </div>
        <div v-if="Object.keys(logInsertCounts).length" class="grid gap-3 sm:grid-cols-2">
          <div
            v-for="(value, key) in logInsertCounts"
            :key="key"
            class="flex items-center justify-between panel-muted px-4 py-3"
          >
            <span class="text-sm font-semibold text-slate-700 dark:text-slate-300">{{ key }}</span>
            <span class="text-lg font-black text-slate-900 dark:text-white">{{ formatNumber(value) }}</span>
          </div>
        </div>
        <p v-else class="panel-muted p-4 text-sm text-slate-600 dark:text-slate-300">
          Jumlah data yang ditambahkan belum tersedia.
        </p>
      </div>

      <div class="panel p-5">
        <div class="mb-4 flex flex-col gap-1">
          <h2 class="text-xl font-bold text-slate-900 dark:text-white">Staging SQL Server</h2>
        </div>
        <div class="max-h-80 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
          <table class="min-w-full divide-y divide-slate-200 dark:divide-slate-700 text-sm">
            <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-600 dark:bg-slate-950/80 dark:text-slate-300">
              <tr>
                <th class="px-4 py-3">Table</th>
                <th class="px-4 py-3 text-right">Rows</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
              <tr v-for="row in stagingCounts" :key="row.table_name">
                <td class="px-4 py-3 font-semibold text-slate-800 dark:text-slate-200">{{ row.table_name }}</td>
                <td class="px-4 py-3 text-right font-bold text-slate-900 dark:text-white">{{ formatNumber(row.estimated_rows) }}</td>
              </tr>
              <tr v-if="!stagingCounts.length">
                <td class="px-4 py-6 text-center text-slate-600 dark:text-slate-300" colspan="2">Data staging belum tersedia.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="panel p-5">
      <div class="mb-4 flex flex-col gap-1">
        <h2 class="text-xl font-bold text-slate-900 dark:text-white">Ringkasan Audit Merge</h2>
      </div>
      <div class="overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
        <table class="min-w-full divide-y divide-slate-200 dark:divide-slate-700 text-sm">
          <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-600 dark:bg-slate-950/80 dark:text-slate-300">
            <tr>
              <th class="px-4 py-3">Batch</th>
              <th class="px-4 py-3">Table</th>
              <th class="px-4 py-3">Action</th>
              <th class="px-4 py-3 text-right">Total</th>
              <th class="px-4 py-3">Terakhir</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
            <tr v-for="row in auditSummary" :key="`${row.batch_code}-${row.table_name}-${row.action}`">
              <td class="px-4 py-3 text-slate-700 dark:text-slate-300">{{ row.batch_code }}</td>
              <td class="px-4 py-3 font-semibold text-slate-900 dark:text-white">{{ row.table_name }}</td>
              <td class="px-4 py-3 text-slate-700 dark:text-slate-300">{{ row.action }}</td>
              <td class="px-4 py-3 text-right font-bold text-slate-900 dark:text-white">{{ formatNumber(row.total_rows) }}</td>
              <td class="px-4 py-3 text-slate-700 dark:text-slate-300">{{ formatDateTime(row.last_created_at) }}</td>
            </tr>
            <tr v-if="!auditSummary.length">
              <td class="px-4 py-6 text-center text-slate-600 dark:text-slate-300" colspan="5">Belum ada audit merge.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="grid gap-4 xl:grid-cols-2">
      <div class="panel p-5">
        <div class="mb-4 flex flex-col gap-1">
          <h2 class="text-xl font-bold text-slate-900 dark:text-white">Audit Terakhir</h2>
        </div>
        <div class="max-h-96 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
          <table class="min-w-full divide-y divide-slate-200 dark:divide-slate-700 text-sm">
            <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-600 dark:bg-slate-950/80 dark:text-slate-300">
              <tr>
                <th class="px-4 py-3">Waktu</th>
                <th class="px-4 py-3">Table</th>
                <th class="px-4 py-3">Kode</th>
                <th class="px-4 py-3">Pesan</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
              <tr v-for="row in latestAudit" :key="`${row.table_name}-${row.target_id}-${row.created_at}`">
                <td class="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">{{ formatDateTime(row.created_at) }}</td>
                <td class="px-4 py-3 font-semibold text-slate-900 dark:text-white">{{ row.table_name }}</td>
                <td class="px-4 py-3 text-slate-700 dark:text-slate-300">{{ row.legacy_code || '-' }}</td>
                <td class="px-4 py-3 text-slate-700 dark:text-slate-300">{{ row.message || '-' }}</td>
              </tr>
              <tr v-if="!latestAudit.length">
                <td class="px-4 py-6 text-center text-slate-600 dark:text-slate-300" colspan="4">Belum ada audit terbaru.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel p-5">
        <div class="mb-4 flex flex-col gap-1">
          <h2 class="text-xl font-bold text-slate-900 dark:text-white">Tail Log Terakhir</h2>
          <p class="text-sm text-slate-600 dark:text-slate-300">{{ latestLog?.name || 'Log belum tersedia' }}</p>
        </div>
        <pre class="max-h-96 overflow-auto panel-muted p-4 text-xs leading-6 text-slate-800 dark:text-slate-200">{{ (latestLog?.tail || []).join('\n') || 'Belum ada log yang bisa ditampilkan.' }}</pre>
      </div>
    </section>
  </div>
</template>
