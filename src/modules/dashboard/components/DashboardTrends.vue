<script setup>
import { computed, nextTick, onActivated, onDeactivated, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useAppStore } from '@/app/stores/app';
import { getOperationalReport } from '@/api/operationalReports';
import { unwrapResponse } from '@/utils/api';
import { jakartaPeriod, operationalReports } from '@/modules/reports/utils/reportCatalog';

const props = defineProps({ menus: { type: Array, required: true } });
const app = useAppStore();
const presetDays = ref(7);
const rangeError = ref('');
const charts = ref({});
const selected = ref({});
let request;

const definitions = [
  { id: 'orders', kind: 'orders', title: 'Order dibuat', note: 'Berdasarkan tanggal order, semua status.', metric: 'count' },
  { id: 'sales', kind: 'sales', title: 'Penjualan terkirim', note: 'Nilai faktur berdasarkan tanggal terkirim.', metric: 'total' },
  { id: 'purchases', kind: 'purchases', title: 'Pembelian final', note: 'Nilai penerimaan berdasarkan tanggal finalisasi.', metric: 'total' },
  { id: 'status', kind: 'orders', title: 'Status order', note: 'Status terkini untuk order yang dibuat pada periode ini.', metric: 'status' },
  { id: 'discount', kind: 'sales', title: 'Diskon penjualan', note: 'Diskon faktur berdasarkan tanggal terkirim.', metric: 'discount' }
].map((card) => ({ ...card, path: operationalReports.find(({ kind }) => kind === card.kind).to }));
const visibleCards = computed(() => definitions.filter(({ path }) => props.menus.some((item) => item.to === path)));
const reportKinds = computed(() => new Set(visibleCards.value.map(({ kind }) => kind)));

function offsetDate(date, offset) {
  const day = new Date(date + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

function recentPeriod(days) {
  const today = jakartaPeriod().dateTo;
  return { date_from: offsetDate(today, 1 - days), date_to: today };
}

const period = ref(recentPeriod(presetDays.value));
const draft = ref({ ...period.value });
const dayCount = ({ date_from, date_to }) => (Date.parse(date_to) - Date.parse(date_from)) / 86400000 + 1;
const bucketDays = computed(() => Object.values(charts.value).find(Boolean)?.bucket_days ?? 1);
const dates = computed(() => Array.from(
  { length: Math.ceil(dayCount(period.value) / bucketDays.value) },
  (_, index) => offsetDate(period.value.date_from, index * bucketDays.value)
));
const dateFormat = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const fullDateFormat = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', dateStyle: 'long' });
const counts = new Intl.NumberFormat('id-ID');
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 });
const dateLabel = (date) => dateFormat.format(new Date(date + 'T00:00:00Z'));
const periodLabel = computed(() => {
  const { date_from: from, date_to: to } = period.value;
  const end = fullDateFormat.format(new Date(to + 'T00:00:00Z'));
  if (from === to) return end;
  const start = from.slice(0, 4) === to.slice(0, 4)
    ? dateLabel(from)
    : fullDateFormat.format(new Date(from + 'T00:00:00Z'));
  return start + ' – ' + end;
});
function pointDateLabel(date) {
  const end = offsetDate(date, bucketDays.value - 1);
  const clippedEnd = end > period.value.date_to ? period.value.date_to : end;
  return date === clippedEnd ? dateLabel(date) : dateLabel(date) + ' – ' + dateLabel(clippedEnd);
}
const countLabel = (value) => counts.format(value) + ' order';
const valueLabel = (chart, value) => chart.metric === 'count' ? countLabel(value) : rupiah.format(value);

function plot(data, metric) {
  if (!data?.points) return null;
  const valuesByDay = new Map(data.points.map((point) => [point.date, point[metric]]));
  const points = dates.value.map((date) => ({
    date,
    value: valuesByDay.get(date) ?? 0
  }));
  const values = points.map(({ value }) => Number(value));
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const range = high - low || 1;
  const zero = high === low ? 100 : 100 * high / range;
  return {
    zero,
    points: points.map((point, index) => ({
      ...point,
      top: values[index] >= 0 ? zero - 100 * values[index] / range : zero,
      height: 100 * Math.abs(values[index]) / range
    }))
  };
}

const cards = computed(() => visibleCards.value.map((report) => {
  const data = charts.value[report.kind];
  if (report.metric === 'status') {
    const statusCounts = data?.status_counts;
    return { ...report, data: data && !Array.isArray(statusCounts) ? null : data, statusCounts };
  }
  if (report.metric === 'discount' && data && (data.summary.discount == null || !Number.isFinite(Number(data.summary.discount)))) {
    return { ...report, data: null };
  }
  const chart = plot(data, report.metric);
  const point = chart?.points.find(({ date }) => date === selected.value[report.id])
    || chart?.points.findLast(({ value }) => Number(value) !== 0)
    || chart?.points.at(-1);
  return { ...report, data, chart, point };
}));
const cardGroups = computed(() => [
  cards.value.filter(({ id, kind }) => id === kind),
  cards.value.filter(({ id, kind }) => id !== kind)
].filter((group) => group.length));

async function load() {
  request?.abort();
  request = new AbortController();
  const { signal } = request;
  const params = { ...period.value, view: 'trend' };
  charts.value = {};
  selected.value = {};
  await Promise.all(Array.from(reportKinds.value, async (kind) => {
    try {
      const data = unwrapResponse(await getOperationalReport(kind, params, signal));
      if (!Array.isArray(data?.points) || ![1, 7, 14].includes(data.bucket_days)
        || !Number.isSafeInteger(data?.summary?.count)
        || data.summary.total == null || !Number.isFinite(Number(data.summary.total))) {
        throw new Error('Grafik belum tersedia');
      }
      if (!signal.aborted) charts.value[kind] = data;
    } catch {
      if (!signal.aborted) charts.value[kind] = null;
    }
  }));
}

function applyPreset(days) {
  presetDays.value = days;
  period.value = recentPeriod(days);
  draft.value = { ...period.value };
  rangeError.value = '';
  load();
}

function applyRange() {
  const { date_from: from, date_to: to } = draft.value;
  if (![from, to].every((date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)))) {
    rangeError.value = 'Isi kedua tanggal dengan tanggal yang valid.';
    return;
  }
  const span = dayCount(draft.value);
  if (span < 1 || span > 366) {
    rangeError.value = span < 1 ? 'Sampai tanggal harus sama dengan atau setelah Dari tanggal.' : 'Pilih rentang maksimal 366 hari.';
    return;
  }
  presetDays.value = null;
  period.value = { ...draft.value };
  rangeError.value = '';
  load();
}

async function movePoint(card, index, event) {
  const target = event.currentTarget.parentElement.children[index];
  if (!target) return;
  selected.value[card.id] = card.chart.points[index].date;
  await nextTick();
  target.focus();
}

onActivated(() => presetDays.value ? applyPreset(presetDays.value) : load());
onDeactivated(() => request?.abort());
</script>

<template>
  <section v-if="cards.length" class="trends-panel" :class="{ 'trends-dark': app.isDark }" aria-labelledby="trends-heading">
    <header class="trends-header">
      <div>
        <h2 id="trends-heading">Tren Operasional</h2>
        <p>{{ periodLabel }} WIB · Cakupan laporan akun Anda<span v-if="bucketDays > 1"> · Per {{ bucketDays }} hari</span></p>
      </div>
      <div class="trends-controls">
        <div class="trends-period" role="group" aria-label="Periode grafik">
          <button v-for="option in [7, 30]" :key="option" type="button" :aria-pressed="presetDays === option" @click="applyPreset(option)">
            {{ option }} hari
          </button>
        </div>
        <form class="trends-range" novalidate @submit.prevent="applyRange">
          <label>
            Dari tanggal
            <input v-model="draft.date_from" type="date" required :aria-describedby="rangeError ? 'trends-range-error' : undefined" @input="rangeError = ''" />
          </label>
          <label>
            Sampai tanggal
            <input v-model="draft.date_to" type="date" required :aria-describedby="rangeError ? 'trends-range-error' : undefined" @input="rangeError = ''" />
          </label>
          <button type="submit">Terapkan</button>
          <p v-if="rangeError" id="trends-range-error" role="alert">{{ rangeError }}</p>
        </form>
      </div>
    </header>

    <div v-for="(group, index) in cardGroups" :key="index" class="trends-grid">
      <article v-for="card in group" :key="card.id" class="trend-card" :class="`trend-${card.id}`" :aria-labelledby="`trend-${card.id}`">
        <div class="trend-heading">
          <h3 :id="`trend-${card.id}`">{{ card.title }}</h3>
          <p>{{ card.note }}</p>
        </div>
        <p v-if="card.data === undefined" class="trend-message" role="status">Memuat grafik…</p>
        <div v-else-if="card.data === null" class="trend-message">
          <p>Grafik belum dapat dimuat.</p>
          <button class="trend-retry" type="button" @click="load">Coba lagi</button>
        </div>
        <template v-else>
          <p v-if="card.metric !== 'status'" class="trend-total">{{ valueLabel(card, card.data.summary[card.metric]) }}</p>
          <p v-if="!card.data.summary.count" class="trend-message">Belum ada transaksi pada periode ini.</p>
          <ul v-else-if="card.metric === 'status'" class="trend-status-list">
            <li v-for="entry in card.statusCounts" :key="entry.status">
              <div class="trend-status-label">
                <span>{{ entry.label }}</span>
                <strong>{{ countLabel(entry.count) }}</strong>
              </div>
              <div class="trend-status-track" aria-hidden="true">
                <div :style="{ width: (100 * entry.count / card.data.summary.count) + '%' }"></div>
              </div>
            </li>
          </ul>
          <template v-else>
            <div class="trend-plot">
              <div class="trend-gridline" aria-hidden="true"></div>
              <div class="trend-zero" :style="{ top: card.chart.zero + '%' }" aria-hidden="true"></div>
              <div class="trend-points" :style="{ '--trend-days': dates.length }">
                <button
                  v-for="(point, index) in card.chart.points"
                  :key="point.date"
                  type="button"
                  class="trend-point"
                  :class="{ 'trend-point-active': card.point.date === point.date }"
                  :tabindex="card.point.date === point.date ? 0 : -1"
                  :aria-label="pointDateLabel(point.date) + ' · ' + valueLabel(card, point.value)"
                  :aria-pressed="card.point.date === point.date"
                  @click="selected[card.id] = point.date"
                  @focus="selected[card.id] = point.date"
                  @keydown.left.prevent="movePoint(card, index - 1, $event)"
                  @keydown.right.prevent="movePoint(card, index + 1, $event)"
                >
                  <span class="trend-bar" :style="{ '--bar-top': point.top + '%', '--bar-height': point.height + '%' }"></span>
                </button>
              </div>
            </div>
            <div class="trend-axis" aria-hidden="true">
              <span>{{ dateLabel(period.date_from) }}</span><span>{{ dateLabel(period.date_to) }}</span>
            </div>
            <p class="trend-selected" aria-live="polite">
              {{ pointDateLabel(card.point.date) }} · <strong>{{ valueLabel(card, card.point.value) }}</strong>
            </p>
          </template>
        </template>
        <RouterLink class="trend-link" :to="{ path: card.path, query: period }">
          Buka laporan <span aria-hidden="true">→</span>
        </RouterLink>
      </article>
    </div>
  </section>
</template>

<style scoped src="./dashboardTrends.css"></style>
