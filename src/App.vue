<script setup>
import RequestLoadingScreen from '@/shared/components/RequestLoadingScreen.vue';
import { clearPageRequestActivity } from '@/api/requestActivity';
import { watch } from 'vue';
import { useRoute } from 'vue-router';
import { useAppStore } from '@/app/stores/app';

const route = useRoute();
const app = useAppStore();
watch(() => route.path, clearPageRequestActivity, { flush: 'sync' });
watch(() => route.name === 'principal-portal', (isPrincipal) => {
  app.setAppearanceContext(isPrincipal ? 'principal' : 'erp');
}, { immediate: true, flush: 'sync' });
</script>

<template>
  <RouterView />
  <RequestLoadingScreen />
</template>
