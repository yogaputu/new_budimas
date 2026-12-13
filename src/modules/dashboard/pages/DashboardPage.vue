<script setup>
import { computed } from 'vue';
import { useAppStore } from '@/app/stores/app';
import { useAuthStore } from '@/stores/auth';
import { navigationSections } from '@/shared/constants/navigation';
import { brandLogo } from '@/shared/utils/companyBranding';
import DashboardWorkPanel from '../components/DashboardWorkPanel.vue';
import DashboardTrends from '../components/DashboardTrends.vue';

const auth = useAuthStore();
const app = useAppStore();
const visibleItems = computed(() =>
  navigationSections.flatMap((section) => section.items).filter((item) => auth.hasMenuAccess(item))
);
</script>

<template>
  <div class="dashboard-workspace" :class="{ 'dashboard-modern': app.isModernUi, 'dashboard-dark': app.isDark }">
    <header class="dashboard-hero">
      <div class="dashboard-title">
        <img v-for="brand in auth.erpBrand.logos" :key="brand.code" :src="brandLogo(brand)" :alt="brand.code" width="40" height="30" />
        <h1>Dashboard Operasional</h1>
      </div>
      <div class="ml-auto flex flex-wrap items-center justify-end gap-3">
        <p class="dashboard-session">
          <strong>{{ auth.userName }}</strong>
          <span v-if="auth.roleLabel">{{ auth.roleLabel }}</span>
          <span v-if="auth.branchName">{{ auth.branchName }}</span>
        </p>
      </div>
    </header>

    <DashboardTrends :menus="visibleItems" />

    <DashboardWorkPanel :menus="visibleItems" />
  </div>
</template>

<style scoped src="./dashboard.css"></style>
