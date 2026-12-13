import { computed, ref, watch } from 'vue';

export function useImportSelection(rows, batch) {
  const picked = ref([]);
  const headers = computed(() => rows.value.filter(row => row.row_type === 'header'));
  const details = computed(() => rows.value.filter(row => row.row_type === 'detail'));
  const imported = computed(() => new Set(headers.value.filter(row => row.already_imported || row.id_sales_order).map(row => row.order_no)));
  const selectable = computed(() => new Set(batch.value?.status === 'processed'
    ? [] : headers.value.filter(row => !imported.value.has(row.order_no)).map(row => row.id)));
  const available = computed(() => {
    if (batch.value?.status === 'processed') return new Set();
    const counts = new Map(), validLines = new Set(), badLines = new Set();
    for (const row of headers.value) counts.set(row.order_no, (counts.get(row.order_no) || 0) + 1);
    for (const row of details.value) (row.validation_status === 'valid' ? validLines : badLines).add(row.order_no);
    return new Set(headers.value.filter(row => row.validation_status === 'valid' && counts.get(row.order_no) === 1 &&
      validLines.has(row.order_no) && !badLines.has(row.order_no) && !imported.value.has(row.order_no)).map(row => row.id));
  });
  const selected = computed(() => picked.value.filter(id => selectable.value.has(id)));
  const invalidSelected = computed(() => selected.value.filter(id => !available.value.has(id)).length);
  const selectedOrders = computed(() => {
    const ids = new Set(selected.value);
    return new Set(headers.value.filter(row => ids.has(row.id)).map(row => row.order_no));
  });
  const allSelected = computed(() => available.value.size > 0 && selected.value.length - invalidSelected.value === available.value.size);
  watch(() => batch.value?.id, () => { picked.value = []; }, { flush: 'sync' });
  watch(selectable, () => { picked.value = selected.value; });
  function selectAll(checked) { picked.value = checked ? [...available.value] : []; }
  function toggle(id, checked) {
    if (!selectable.value.has(id)) return;
    picked.value = checked ? [...new Set([...picked.value, id])] : picked.value.filter(value => value !== id);
  }
  return { headers, details, imported, selectable, available, selected, invalidSelected, selectedOrders, allSelected, selectAll, toggle };
}
