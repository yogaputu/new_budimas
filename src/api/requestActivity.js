import { computed, nextTick, ref, shallowReactive } from 'vue';

const activeFilterCount = ref(0);
export const isApplyingFilter = computed(() => activeFilterCount.value > 0);

export async function withFilterLoading(load) {
  activeFilterCount.value++;
  const minimumDisplay = new Promise(resolve => setTimeout(resolve, 220));
  try {
    return await load();
  } finally {
    await minimumDisplay;
    await nextTick();
    activeFilterCount.value--;
  }
}

const requests = shallowReactive(new Map());
let backgroundDepth = 0;

// Axios reads this scope synchronously when a request is started.
export function startBackgroundRequests(load) {
  backgroundDepth++;
  try {
    return load();
  } finally {
    backgroundDepth--;
  }
}
const backgroundPaths = [
  '/api/supervisor-notifications/poll',
  '/api/auth/profile/photo',
  '/api/push-notifications/config',
  '/api/push-notifications/devices'
];

export const activeRequestCount = computed(() => requests.size);
export const activeRequestStep = computed(() => [...requests.values()].reverse().find(Boolean) || '');

export function clearPageRequestActivity() {
  requests.clear();
}

export function trackRequestActivity(client) {
  client.interceptors.request.use(config => {
    const path = (config.url || '').split('?')[0];
    if (!backgroundDepth && !config.backgroundRequest && !backgroundPaths.some(route => path === route || path.startsWith(route + '/'))) {
      requests.set(config, config.importStep || '');
    }
    return config;
  }, undefined, { synchronous: true });
  client.interceptors.response.use(
    response => {
      requests.delete(response.config);
      return response;
    },
    error => {
      requests.delete(error?.config);
      return Promise.reject(error);
    }
  );
}
