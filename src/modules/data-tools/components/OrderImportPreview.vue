<script setup>
import { computed, ref, watch } from 'vue';
import AppModal from '@/shared/components/AppModal.vue';

const props = defineProps({
  headers: { type: Array, required: true },
  details: { type: Array, required: true },
  imported: { type: Set, required: true },
  available: { type: Set, required: true },
  selected: { type: Array, required: true },
  busy: Boolean,
  showBranch: Boolean,
});
const emit = defineEmits(['toggle', 'select-all']);
const currentId = ref(null);
const current = computed(() => props.headers.find(row => row.id === currentId.value));
const grouped = computed(() => {
  const groups = new Map();
  for (const row of props.details) {
    if (!groups.has(row.order_no)) groups.set(row.order_no, []);
    groups.get(row.order_no).push(row);
  }
  return groups;
});
watch(() => props.headers, () => { if (!current.value) currentId.value = null; });
const lines = row => grouped.value.get(row.order_no) || [];
const notes = row => [...new Set([
  row.validation_message, row.raw_data?._import_warning,
  ...lines(row).flatMap(line => {
    const warning = line.raw_data?._import_warning;
    return [line.validation_message, warning?.startsWith('Harga satuan file berbeda.') ? `${line.product_code} · ${warning}` : warning];
  }),
].filter(Boolean))];
const party = (code, name) => [code, name].filter(Boolean).join(' · ') || '—';
const customer = row => party(row.customer_code, row.customer_name || row.raw_data?._resolved_customer_name || row.raw_data?._customer_name);
const sales = row => {
  const values = [...new Set(lines(row).map(line => party(line.sales_code || row.sales_code, line.sales_name || line.raw_data?._sales_name || row.sales_name)).filter(value => value !== '—'))];
  return values.join(' / ') || party(row.sales_code, row.sales_name || row.raw_data?._sales_name);
};
const calculatedAmounts = row => row.raw_data?._finance || row.raw_data?._godrej_values || row.raw_data?._erp_amounts;
const amountValue = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
const currency = amount => amount == null || amount === '' ? '—' : 'Rp ' + Number(amount).toLocaleString('id-ID', { maximumFractionDigits: 4 });
const isHydro = row => row.raw_data?._source_format === 'bosnet_hidro_csv';
const hydroFileAmounts = row => {
  const raw = row.raw_data;
  if (row.row_type === 'header') return {
    total: amountValue(raw.net_amount),
    tax: amountValue(raw.tax_value),
    cashDiscount: amountValue(raw.discount_1),
  };
  const subtotal = amountValue(raw._raw_detail?.SUBTOTAL);
  const total = amountValue(raw._total_after_tax);
  const price = amountValue(raw._raw_detail?.UNITPRICE ?? raw._file_unit_price ?? raw.unit_price);
  const quantity = amountValue(raw.quantity);
  return {
    unit_price: price,
    discount: price == null || quantity == null || subtotal == null ? null : Math.round((price * quantity - subtotal) * 10000) / 10000,
    tax: total == null || subtotal == null ? null : Math.round((total - subtotal) * 10000) / 10000,
    total,
  };
};
const usesHydroFileAmounts = row => isHydro(row) && !calculatedAmounts(row);
const amounts = row => calculatedAmounts(row) || (isHydro(row) ? hydroFileAmounts(row) : {});
const oneSkyFileDiscount = row => {
  if (row.raw_data?._source_format !== 'onesky_sosro_csv') return null;
  const raw = row.raw_data;
  const discounts = [raw.discount_1, raw.discount_2].map(value => amountValue(value));
  return discounts.some(value => value != null) ? discounts.reduce((sum, value) => sum + (value ?? 0), 0) : null;
};
const isMondelez = row => row.raw_data?._source_format === 'mondelez_dms';
const isGodrej = row => row.raw_data?._source_format === 'godrej_rd_txt';
const percent = value => {
  const number = amountValue(value);
  return number == null ? '—' : number.toLocaleString('id-ID', { maximumFractionDigits: 4 }) + '%';
};
const mondelezDiscountOne = row => {
  const raw = row.raw_data || {};
  const rate = amountValue(raw._mondelez_header_discount_rate ?? raw.customer_discount_percentage);
  if (isBonus(row)) return percent(0);
  if (rate > 0) return percent(rate);
  return currency(amountValue(raw._mondelez_discount_amounts?.[0]) ?? 0);
};
const isUfit = row => row.raw_data?._source_format === 'ufit_order_txt';
const ufitHeaderDiscount = row => row.raw_data?._ufit_header_discount;
const ufitDiscountTiers = row => isBonus(row) ? [0, 0, 0] : row.raw_data?._ufit_discount_amounts;

const isHatari = row => row.raw_data?._source_format === 'hatari_sfa_xlsx';
const requiresCalculatedPrice = row => isMondelez(row) || isUfit(row) || isHatari(row);
const isBonus = row => requiresCalculatedPrice(row) && row.raw_data?._is_bonus === true;
const detailRows = computed(() => {
  const row = current.value;
  if (!row) return [];
  const detail = lines(row);
  return detail.some(isBonus) ? [
    ...detail.filter(line => !isBonus(line)),
    ...detail.filter(isBonus),
  ] : detail;
});
const dateLabel = value => {
  if (!value) return '—';
  const isoDate = String(value).match(/^\d{4}-\d{2}-\d{2}/);
  if (isoDate) return isoDate[0];
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toISOString().slice(0, 10);
};
const lineTotal = row => amountValue(amounts(row).total ?? (requiresCalculatedPrice(row) ? null : row.subtotal));
const total = row => {
  if (row.row_type !== 'header') return lineTotal(row);
  if (isHydro(row) && lines(row).some(usesHydroFileAmounts)) return hydroFileAmounts(row).total;
  const stored = amountValue(calculatedAmounts(row)?.total);
  if (stored != null) return stored;
  const detailTotals = lines(row).map(lineTotal);
  if (detailTotals.length && detailTotals.every(value => value != null)) {
    return detailTotals.reduce((sum, value) => sum + value, 0);
  }
  return requiresCalculatedPrice(row) ? null : amountValue(row.subtotal);
};
const totalLabel = row => {
  const value = total(row);
  return value == null ? 'Belum dapat dihitung' : currency(value);
};
const status = row => props.imported.has(row.order_no) ? 'BERHASIL DIIMPOR'
  : notes(row).length || !props.available.has(row.id) ? 'PERLU PERHATIAN' : 'BELUM DIIMPOR';
const noteLabel = row => notes(row).join('; ') ||
  (status(row) === 'PERLU PERHATIAN' ? 'Nota belum memenuhi validasi impor.' : '—');
</script>

<template>
  <div class="overflow-x-auto rounded-xl border border-[var(--color-border)]">
    <table class="w-full min-w-[850px] text-left text-sm">
      <thead><tr class="bg-[var(--color-surface-muted)]">
        <th><input type="checkbox" aria-label="Pilih semua nota yang bisa diimpor"
          :checked="available.size > 0 && available.size === selected.length" :disabled="busy || !available.size"
          @change="emit('select-all', $event.target.checked)"></th>
        <th>Nota</th><th>Tanggal</th><th>Customer</th><th>Sales</th><th v-if="showBranch">Cabang</th><th>Jumlah Item</th><th>Total Harga</th><th>Status</th><th>Catatan</th>
      </tr></thead>
      <tbody>
        <tr v-for="row in headers" :key="row.id" :class="{ 'imported-preview-row': imported.has(row.order_no) }" class="border-t border-[var(--color-border)]">
          <td><input type="checkbox" :aria-label="`Pilih nota ${row.order_no}`" :checked="selected.includes(row.id)"
            :disabled="busy || !available.has(row.id)" @change="emit('toggle', row.id, $event.target.checked)"></td>
          <td><button type="button" class="font-semibold underline underline-offset-2" @click="currentId = row.id">{{ row.order_no || '—' }}</button></td>
          <td>{{ dateLabel(row.order_date) }}</td><td>{{ customer(row) }}</td><td>{{ sales(row) }}</td><td v-if="showBranch">{{ row.raw_data?._hydro_branch || '—' }}</td>
          <td>{{ lines(row).length }}</td><td>{{ totalLabel(row) }}</td>
          <td><strong>{{ status(row) }}</strong>
            <small v-if="status(row) === 'PERLU PERHATIAN'" class="block">{{ available.has(row.id) ? 'Bisa diimpor' : 'Perlu koreksi sebelum impor' }}</small>
          </td>
          <td class="min-w-52">{{ noteLabel(row) }}</td>
        </tr>
        <tr v-if="!headers.length"><td :colspan="showBranch ? 10 : 9">Belum ada nota untuk ditinjau.</td></tr>
      </tbody>
    </table>
  </div>
  <AppModal :open="!!current" :title="`Detail Nota ${current?.order_no || ''}`" size="xl" @close="currentId = null">
    <div v-if="current" class="space-y-4">
      <dl class="grid grid-cols-2 gap-3 text-sm">
        <div><dt>Customer</dt><dd>{{ customer(current) }}</dd></div>
        <div><dt>Sales</dt><dd>{{ sales(current) }}</dd></div>
        <div><dt>Tanggal</dt><dd>{{ dateLabel(current.order_date) }}</dd></div>
        <div v-if="showBranch"><dt>Cabang</dt><dd>{{ current.raw_data?._hydro_branch || '—' }}</dd></div>
        <div><dt>Total Harga Nota</dt><dd>{{ totalLabel(current) }}</dd></div>
        <template v-if="isHydro(current)">
          <div><dt>Diskon Tunai di File</dt><dd>{{ currency(hydroFileAmounts(current).cashDiscount) }}</dd></div>
          <div><dt>PPN di File</dt><dd>{{ currency(hydroFileAmounts(current).tax) }}</dd></div>
        </template>
        <template v-if="isUfit(current) && ufitHeaderDiscount(current)">
          <div><dt>Diskon Customer di File</dt><dd>
            {{ percent(ufitHeaderDiscount(current).customer_rate) }} · {{ currency(ufitHeaderDiscount(current).customer_amount) }}
          </dd></div>
          <div><dt>Diskon Tambahan di File</dt><dd>
            {{ percent(ufitHeaderDiscount(current).advance_rate) }} · {{ currency(ufitHeaderDiscount(current).advance_amount) }}
          </dd></div>
        </template>
        <div class="col-span-2"><dt>Catatan</dt><dd>{{ noteLabel(current) }}</dd></div>
      </dl>
      <p v-if="isHydro(current) && detailRows.some(usesHydroFileAmounts)" class="text-sm">
        Nilai bertanda “CSV” diambil dari file karena perhitungan ERP belum tersedia.
      </p>
      <div class="overflow-x-auto"><table class="w-full min-w-[660px] text-left text-sm">
        <thead><tr><th>SKU / Produk</th><th>Jumlah</th><th>Harga Satuan</th><th>Diskon</th><th>PPN</th><th>Total</th></tr></thead>
        <tbody><template v-for="(row, index) in detailRows" :key="row.id">
        <tr v-if="isBonus(row) && !isBonus(detailRows[index - 1] || {})">
          <th colspan="6" scope="row" class="border-t border-[var(--color-border)] font-semibold">Barang Bonus</th>
        </tr>
        <tr class="border-t border-[var(--color-border)]">
          <td>{{ party(row.product_code, row.raw_data?._resolved_product_name || row.raw_data?._product_name) }}</td>
          <td>{{ row.quantity }} {{ row.uom_text }}
            <small v-if="isUfit(row) && row.raw_data?._ufit_erp_uom" class="block">
              ERP {{ row.raw_data._ufit_erp_quantity }} {{ row.raw_data._ufit_erp_uom }}
            </small>
          </td>
          <td>{{ currency(amounts(row).unit_price ?? amounts(row).price ?? (requiresCalculatedPrice(row) && !isHatari(row) && amounts(row).total == null ? null : row.unit_price)) }}</td>
          <td>
            <ul v-if="isGodrej(row) && amounts(row).discount_rates" class="space-y-1">
              <li v-for="(rate, index) in amounts(row).discount_rates" :key="index">Diskon #{{ index + 1 }} {{ percent(rate) }}</li>
            </ul>
            <ul v-else-if="isMondelez(row)" class="space-y-1">
              <li>Diskon #1 {{ mondelezDiscountOne(row) }}</li>
              <li>Diskon #2 {{ currency(isBonus(row) ? 0 : amountValue(row.raw_data?.discount_amount) ?? 0) }}</li>
              <li>Diskon #3 {{ currency(0) }}</li>
            </ul>
            <ul v-else-if="isUfit(row) && ufitDiscountTiers(row)" class="space-y-1">
              <li v-for="(amount, index) in ufitDiscountTiers(row)" :key="index">Diskon #{{ index + 1 }} {{ currency(amount) }}</li>
            </ul>
            <span v-else>{{ currency(amounts(row).discount_amount ?? amounts(row).discount ?? row.raw_data?._line_discount ?? oneSkyFileDiscount(row)) }}</span>
          </td>
          <td>{{ currency(amounts(row).tax_amount ?? amounts(row).tax) }}</td>
          <td>{{ currency(total(row)) }} <small v-if="usesHydroFileAmounts(row)" class="block">CSV</small></td>
        </tr></template></tbody>
      </table></div>
    </div>
  </AppModal>
</template>

<style scoped>
th, td { padding: .75rem; vertical-align: top; }
</style>
