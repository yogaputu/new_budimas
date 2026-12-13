import { onActivated, onDeactivated, onMounted, onUnmounted } from 'vue';
import { startBackgroundRequests } from '@/api/requestActivity';

export function useActiveRefresh(load, onError = () => {}, { interval = 15_000, immediate = true } = {}) {
  let timer;
  let activated = false;
  let pending = false;
  let active = false;

  async function refresh(background = true) {
    if (!active || pending || document.hidden) return;
    pending = true;
    try {
      await (background ? startBackgroundRequests(load) : load());
    } catch (error) {
      onError(error);
    } finally {
      pending = false;
    }
  }

  const onVisible = () => { void refresh(); };

  function start() {
    if (active) return;
    active = true;
    document.addEventListener('visibilitychange', onVisible);
    if (interval) timer = window.setInterval(onVisible, interval);
    if (activated || immediate) void refresh(activated);
    activated = true;
  }

  onMounted(start);
  onActivated(start);

  function stop() {
    active = false;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  }

  onDeactivated(stop);
  onUnmounted(stop);
}
