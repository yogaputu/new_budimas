<script setup>
import { computed, watch } from 'vue';
import { useAuthStore } from '@/stores/auth';
const auth = useAuthStore();
const initials = computed(() => (auth.userName || 'User').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase());
watch(() => [auth.isAuthenticated, auth.user?.id || auth.user?.id_user], () => { auth.loadAvatar(); }, { immediate: true });
</script>
<template>
  <span class="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-100 font-semibold text-blue-800">
    <img v-if="auth.avatarUrl" :src="auth.avatarUrl" :alt="`Foto ${auth.userName}`" class="h-full w-full object-cover">
    <span v-else aria-hidden="true">{{ initials }}</span>
  </span>
</template>
