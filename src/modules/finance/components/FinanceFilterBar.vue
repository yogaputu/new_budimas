<script setup>
import { computed } from 'vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import { toLocalDateInputValue } from '@/utils/date';

const props = defineProps({
  modelValue: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  title: { type: String, default: 'Filter Data' }
});
const emit = defineEmits(['update:modelValue', 'submit', 'reset']);
const orderedFields = computed(() => [
  ...props.fields.filter(field => !['search', 'q'].includes(field.key)),
  ...props.fields.filter(field => ['search', 'q'].includes(field.key))
]);
const range = computed(() => {
  const dates = props.fields.filter(field => field.type === 'date');
  return dates.length === 2 ? dates : null;
});
function update(key, value) { emit('update:modelValue', { ...props.modelValue, [key]: value }); }
function options(field) {
  const values = field.options || [];
  if (field.disableAllOption || values.some(option => String(option.value ?? '') === '')) return values;
  return [{ value: '', label: field.allLabel || `Semua ${String(field.label || '').toLowerCase()}` }, ...values];
}
function preset(value) {
  if (!range.value || !value) return;
  const end = new Date();
  const start = new Date(end.getFullYear(), value === 'year' ? 0 : value === 'quarter' ? Math.floor(end.getMonth() / 3) * 3 : end.getMonth(), 1);
  emit('update:modelValue', { ...props.modelValue, [range.value[0].key]: toLocalDateInputValue(start), [range.value[1].key]: toLocalDateInputValue(end) });
}
</script>

<template>
  <form class="finance-filter-panel panel-muted min-w-0 p-4" :aria-label="title" @submit.prevent="emit('submit')">
    <h2 class="text-sm font-bold text-slate-950 dark:text-white">{{ title }}</h2>
    <p class="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">Sesuaikan pilihan, lalu klik Terapkan untuk menampilkan data.</p>
    <div class="mt-4 grid min-w-0 items-end gap-3 md:grid-cols-2 xl:grid-cols-4">
      <div v-for="field in orderedFields" :key="field.key" class="min-w-0" :class="field.wrapperClass">
        <label v-if="field.type === 'checkbox'" class="flex min-h-[46px] items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input type="checkbox" :checked="!!modelValue[field.key]" :disabled="field.disabled" class="h-4 w-4 rounded border-slate-300 accent-blue-600" @change="update(field.key, $event.target.checked)">
          {{ field.label }}
        </label>
        <template v-else>
          <label :for="'finance-filter-'+field.key" class="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{{ field.label }}</label>
          <AppSearchSelect v-if="['select', 'search-select'].includes(field.type)"
            :model-value="field.multiple ? (modelValue[field.key] || []) : (modelValue[field.key] ?? '')"
            :options="options(field)" :multiple="!!field.multiple" :disabled="field.disabled" :loading="field.loading"
            :aria-label="field.label" :placeholder="field.placeholder || `Cari ${String(field.label || 'data').toLowerCase()}`"
            :empty-text="field.emptyText || 'Data belum tersedia.'" :display-value="field.displayValue || ''"
            clear-search-on-open :option-page-size="50" @update:model-value="update(field.key, $event)" />
          <input v-else :id="'finance-filter-'+field.key" :min="field.type==='date'&&range&&field.key===range[1].key?modelValue[range[0].key]:undefined" :value="modelValue[field.key] ?? ''" :type="field.type || (['search', 'q'].includes(field.key) ? 'search' : 'text')"
            :aria-label="field.label" :placeholder="field.placeholder || ''" :disabled="field.disabled" class="field-control"
            @input="update(field.key, $event.target.value)">
        </template>
      </div>
    </div>
    <div class="mt-4 flex flex-wrap items-center gap-2">
      <button type="submit" class="btn-primary">Terapkan</button>
      <button type="button" class="btn-secondary" @click="emit('reset')">Reset</button>
      <select v-if="range" aria-label="Pilihan periode" class="field-control !w-auto" :value="''" @change="preset($event.target.value); $event.target.value = ''">
        <option value="">Pilih periode…</option><option value="month">Bulan ini</option><option value="quarter">Kuartal ini</option><option value="year">Tahun ini</option>
      </select>
      <slot name="actions" />
    </div>
  </form>
</template>
