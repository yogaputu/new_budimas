import { onActivated, onDeactivated, onMounted, onUnmounted, unref } from 'vue';
import { activeRequestCount, isApplyingFilter } from '@/api/requestActivity';
import { useActiveRefresh } from './useActiveRefresh';

export function useActiveListRefresh(load, { scope = () => [], enabled = () => true, interval = 30_000 } = {}) {
  let latest;
  let version = 0;
  let active = false;
  const scopeKey = () => JSON.stringify(scope().map(unref));

  const activate = () => { active = true; };
  onMounted(activate);
  onActivated(activate);
  function stop() {
    active = false;
    version++;
  }
  onDeactivated(stop);
  onUnmounted(stop);

  function canRefresh() {
    return active && !document.hidden && !isApplyingFilter.value && enabled() &&
      !document.querySelector('[data-app-modal-panel], [role="dialog"][aria-modal="true"], dialog[open]');
  }

  useActiveRefresh(() => {
    if (!latest || activeRequestCount.value || !canRefresh() || scopeKey() !== latest.scope) return;
    return load(...latest.args, true);
  }, undefined, { immediate: false, interval });

  return function begin(background, args) {
    const request = ++version;
    const key = scopeKey();
    if (!background) {
      const invocation = { args, scope: key };
      latest = invocation;
      // Capture synchronous normalization done by the foreground loader.
      queueMicrotask(() => {
        if (latest === invocation && version === request) invocation.scope = scopeKey();
      });
    }
    return () => request === version && (!background || (canRefresh() && scopeKey() === key));
  };
}
