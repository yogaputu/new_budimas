<script setup>
import { computed, provide, ref, onActivated, onDeactivated, onBeforeUnmount } from 'vue';
import { useRoute } from 'vue-router';
import { useAppStore } from '@/app/stores/app';
import '../financeWorkspace.css';
import '@/modules/sales-canvas/canvasPresentation.css';
const route=useRoute(),app=useAppStore();
// Retain finance presentation and pagination while MainLayout owns navigation.
const active=ref(true);
onActivated(()=>{active.value=true;});
onDeactivated(()=>{active.value=false;});
onBeforeUnmount(()=>{active.value=false;});
provide('financeWorkspace',true);
provide('financeModalPageSize',computed(()=>accounting.value?6:10));
const accountingPaths=['coa','journal','general-ledger','trial-balance','profit-loss','balance-sheet','cash-flow','valued-stock-card','inventaris','accounting-settings','opening-balance','journal-settings','revision-configuration'];
const accounting=computed(()=>accountingPaths.some(p=>route.path==='/finance/'+p)||route.path==='/master/closed-periods');
</script>
<template>
  <div class="finance-workspace canvas-ui" :data-finance-workspace-active="active" :class="{'finance-workspace-dark':app.isDark}">
    <slot />
  </div>
</template>
