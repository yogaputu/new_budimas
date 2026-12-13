import { ref } from 'vue';
import { useActiveRefresh } from '@/shared/utils/useActiveRefresh';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';

export function useRemoteCollection(fetcher, options = {}) {
  const items = ref([]);
  const loading = ref(false);
  const error = ref('');

  let lastParams;
  let requestId = 0;
  useActiveRefresh(async () => {
    if (!lastParams || loading.value) return;
    const request = requestId;
    const response = await fetcher(lastParams);
    if (request === requestId) updateItems(response);
  }, undefined, { immediate: false });

  function updateItems(response) {
    const payload = unwrapResponse(response);
    items.value = options.transform ? options.transform(payload) : normalizeList(payload);
  }

  async function load(params = {}) {
    const request = ++requestId;
    loading.value = true;
    error.value = '';

    try {
      const sanitizedParams = Object.fromEntries(
        Object.entries(params || {}).filter(([, value]) => value !== '' && value !== null && value !== undefined)
      );
      lastParams = sanitizedParams;
      const response = await fetcher(sanitizedParams);
      if (request === requestId) updateItems(response);
      return items.value;
    } catch (err) {
      if (request !== requestId) return [];
      error.value = normalizeError(err, options.errorMessage);
      items.value = [];
      return [];
    } finally {
      if (request === requestId) loading.value = false;
    }
  }

  return {
    items,
    loading,
    error,
    load
  };
}
