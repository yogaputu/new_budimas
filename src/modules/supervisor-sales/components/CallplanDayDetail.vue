<script setup>
import { computed, ref } from 'vue';
import { normalizeList } from '@/utils/api';

const props = defineProps({
  day: { type: Object, default: null },
});

const search = ref('');
const searchInput = ref(null);
const selectedSalesKey = ref(null);
const number = new Intl.NumberFormat('id-ID');
const formatCount = (value) => number.format(Number(value) || 0);

function clearSearch() {
  search.value = '';
  searchInput.value?.focus();
}

function groupOutlets(rows) {
  const outlets = new Map();

  rows.forEach((row, index) => {
    const code = String(row.kode_customer ?? '').trim();
    const key = row.id_customer != null ? `id:${row.id_customer}` : code ? `code:${code}` : `row:${index}`;
    const principal = row.nama_principal?.trim() || '—';
    if (!outlets.has(key)) {
      outlets.set(key, {
        key,
        code,
        name: row.nama_customer?.trim() || code || 'Outlet tanpa nama',
        count: 0,
        principals: new Map(),
      });
    }
    const outlet = outlets.get(key);
    outlet.count += 1;
    outlet.principals.set(principal, (outlet.principals.get(principal) || 0) + 1);
  });

  return [...outlets.values()].map(({ principals: principalCounts, ...outlet }) => {
    const principals = [...principalCounts];
    return {
      ...outlet,
      searchText: [outlet.name, outlet.code, ...principalCounts.keys()].join(' ').toLowerCase(),
      principalLabel: principals.map(([name, count]) =>
        principals.length > 1 && count > 1 ? `${name} (${formatCount(count)})` : name
      ).join(', '),
    };
  });
}

const metrics = computed(() => [
  { label: 'Total Call Plan', value: props.day?.callplan_count },
  { label: 'Sales', value: props.day?.sales_count },
  { label: 'Outlet unik', value: props.day?.customer_count },
]);

const sales = computed(() => normalizeList(props.day?.details).map((item, index) => {
  const name = item.nama_sales || 'Tanpa Sales';
  const outlets = groupOutlets(normalizeList(item.customers));
  return {
    key: index,
    name,
    count: Number(item.callplan_count ?? outlets.reduce((sum, outlet) => sum + outlet.count, 0)),
    outlets,
  };
}).sort((a, b) => b.count - a.count));

const visibleSales = computed(() => {
  const query = search.value.trim().toLowerCase();
  if (!query) return sales.value;

  return sales.value.flatMap((item) => {
    if (item.name.toLowerCase().includes(query)) return [item];
    const outlets = item.outlets.filter((outlet) => outlet.searchText.includes(query));
    return outlets.length ? [{ ...item, outlets }] : [];
  });
});

const selectedSales = computed(() =>
  visibleSales.value.find((item) => item.key === selectedSalesKey.value) ?? visibleSales.value[0]
);
</script>

<template>
  <div class="callplan-day">
    <dl class="grid grid-cols-3 gap-2 sm:gap-4">
      <div v-for="(metric, index) in metrics" :key="metric.label" class="metric" :class="{ 'metric-primary': index === 0 }">
        <dt class="text-xs font-semibold sm:text-sm">{{ metric.label }}</dt>
        <dd class="mt-1 text-xl font-bold tabular-nums sm:text-3xl">{{ formatCount(metric.value) }}</dd>
      </div>
    </dl>

    <p v-if="!sales.length" class="empty-state">Belum ada Call Plan untuk tanggal dan filter ini.</p>

    <template v-else>
      <div class="search-bar">
        <label class="search-field">
          <svg aria-hidden="true" class="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6">
            <circle cx="8.5" cy="8.5" r="5" />
            <path d="m12 12 4 4" stroke-linecap="round" />
          </svg>
          <span class="sr-only">Cari sales, outlet, kode, atau principal</span>
          <input ref="searchInput" v-model="search" type="search" placeholder="Cari sales, outlet, kode, atau principal" />
        </label>
        <button v-if="search" type="button" class="clear-search" @click="clearSearch">Reset</button>
      </div>

      <p v-if="!selectedSales" class="empty-state" role="status">Tidak ada sales atau outlet yang cocok dengan pencarian.</p>

      <div v-else class="detail-layout">
        <section class="detail-panel" aria-label="Daftar sales">
          <div class="section-heading">
            <h4>Daftar sales</h4>
            <span>{{ formatCount(visibleSales.length) }} sales</span>
          </div>
          <ul class="sales-list">
            <li v-for="item in visibleSales" :key="item.key">
              <button
                type="button"
                class="sales-option"
                :aria-pressed="selectedSales.key === item.key"
                @click="selectedSalesKey = item.key"
              >
                <span class="min-w-0 break-words">
                  <span class="block font-semibold">{{ item.name }}</span>
                  <span class="secondary block text-xs">{{ formatCount(item.outlets.length) }} outlet</span>
                </span>
                <span class="count">{{ formatCount(item.count) }} CP</span>
              </button>
            </li>
          </ul>
        </section>

        <section class="detail-panel" aria-label="Rincian outlet">
          <div class="section-heading outlet-heading">
            <h4>{{ selectedSales.name }}</h4>
            <span>{{ formatCount(selectedSales.outlets.length) }} outlet ditampilkan</span>
          </div>
          <div v-if="selectedSales.outlets.length" :key="selectedSales.key" class="outlet-scroll" tabindex="0" role="region" aria-label="Tabel outlet terjadwal">
            <table class="outlets">
              <thead>
                <tr>
                  <th scope="col">Outlet</th>
                  <th scope="col" class="hidden sm:table-cell">Principal</th>
                  <th scope="col" class="text-right">Call Plan</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="outlet in selectedSales.outlets" :key="outlet.key">
                  <th scope="row" class="font-semibold">
                    {{ outlet.name }}
                    <span v-if="outlet.code && outlet.code !== outlet.name" class="secondary mt-0.5 block text-xs font-normal">{{ outlet.code }}</span>
                    <span class="secondary mt-1 block text-xs font-normal sm:hidden">{{ outlet.principalLabel }}</span>
                  </th>
                  <td class="secondary hidden sm:table-cell">{{ outlet.principalLabel }}</td>
                  <td class="text-right font-semibold tabular-nums">{{ formatCount(outlet.count) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="empty-state">Belum ada rincian outlet untuk sales ini.</p>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.callplan-day {
  --cp-surface: var(--ui-surface, #fff);
  --cp-subtle: var(--ui-subtle, #f8fafc);
  --cp-border: var(--ui-border, #e2e8f0);
  --cp-ink: var(--ui-ink, #0f172a);
  --cp-muted: var(--ui-muted, #475569);
  --cp-accent: var(--ui-accent, #3c5124);
  --cp-tint: var(--ui-accent-subtle, #e8efe1);
  display: grid;
  gap: 1rem;
  color: var(--cp-ink);
}
:global([data-theme='dark'] .callplan-day) {
  --cp-surface: var(--ui-surface, #0f172a);
  --cp-subtle: var(--ui-subtle, #151e30);
  --cp-border: var(--ui-border, #334155);
  --cp-ink: var(--ui-ink, #f1f5f9);
  --cp-muted: var(--ui-muted, #a9b8cd);
  --cp-accent: var(--ui-accent, #b2cb9d);
  --cp-tint: var(--ui-accent-subtle, #273626);
}
.metric, .detail-panel {
  min-width: 0;
  border: 1px solid var(--cp-border);
  border-radius: 1rem;
  background: var(--cp-surface);
}
.metric { padding: .75rem clamp(.5rem, 2vw, 1rem); }
.metric dt, .secondary { color: var(--cp-muted); }
.metric-primary { background: var(--cp-tint); color: var(--cp-accent); }
.metric-primary dt { color: inherit; }
.search-bar { display: flex; align-items: stretch; gap: .5rem; }
.search-field {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  gap: .625rem;
  padding-inline: .75rem;
  border: 1px solid var(--cp-border);
  border-radius: .75rem;
  background: var(--cp-surface);
  color: var(--cp-muted);
}
.search-field input {
  min-height: 2.625rem;
  width: 100%;
  padding: .4rem 0;
  background: transparent;
  color: var(--cp-ink);
  font-size: .875rem;
  outline: none;
}
.search-field input::placeholder { color: var(--cp-muted); }
.search-field:focus-within, .clear-search:focus-visible, .outlet-scroll:focus-visible {
  outline: 2px solid var(--cp-accent);
  outline-offset: 2px;
}
.clear-search {
  padding-inline: .75rem;
  border: 1px solid var(--cp-border);
  border-radius: .75rem;
  background: var(--cp-subtle);
  font-size: .875rem;
  font-weight: 600;
}
.detail-layout { display: grid; gap: 1rem; align-items: start; }
.detail-panel { overflow: hidden; }
.section-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: .25rem .75rem;
  padding: .75rem 1rem;
  border-bottom: 1px solid var(--cp-border);
}
.section-heading h4 { font-size: .875rem; font-weight: 700; overflow-wrap: anywhere; }
.section-heading span { color: var(--cp-muted); font-size: .75rem; }
.sales-list { max-height: 10rem; overflow-y: auto; display: grid; gap: .25rem; padding: .375rem; }
.sales-option {
  display: flex;
  width: 100%;
  min-height: 2.75rem;
  align-items: center;
  justify-content: space-between;
  gap: .75rem;
  padding: .625rem .75rem;
  border-radius: .625rem;
  font-size: .8125rem;
  text-align: left;
}
.sales-option:hover { background: var(--cp-subtle); }
.sales-option[aria-pressed='true'] { background: var(--cp-tint); color: var(--cp-accent); }
.sales-option:focus-visible { outline: 2px solid var(--cp-accent); outline-offset: -2px; }
.count {
  flex: none;
  padding: .25rem .5rem;
  border-radius: .5rem;
  background: var(--cp-subtle);
  color: var(--cp-ink);
  font-size: .75rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.sales-option[aria-pressed='true'] .count { background: var(--cp-surface); color: var(--cp-accent); }
.outlet-scroll { max-height: 25rem; overflow: auto; }
.outlet-scroll:focus-visible { outline-offset: -2px; }
.outlets { width: 100%; font-size: .8125rem; }
.outlets :is(th, td) { padding: .625rem 1rem; vertical-align: top; overflow-wrap: anywhere; }
.outlets thead th {
  position: sticky;
  top: 0;
  background: var(--cp-subtle);
  color: var(--cp-muted);
  font-size: .75rem;
  font-weight: 600;
  box-shadow: 0 1px var(--cp-border);
}
.outlets tr > :first-child, .outlets thead th:nth-child(2) { text-align: left; }
.outlets tr > :last-child { white-space: nowrap; }
.outlets tbody tr + tr { border-top: 1px solid var(--cp-border); }
.empty-state { padding: 1.75rem 1rem; text-align: center; font-size: .875rem; color: var(--cp-muted); }
@media (min-width: 1024px) {
  .detail-layout { grid-template-columns: minmax(15rem, 1fr) minmax(0, 2.35fr); }
  .sales-list { max-height: 25rem; }
}
@media (max-width: 639px) {
  .outlets :is(th, td) { padding-inline: .75rem; }
}
</style>
