<script setup>
import {computed,defineAsyncComponent,onMounted,ref,watch} from 'vue';
import {financeRevision} from '@/api/financeRevision';
import {normalizeError} from '@/utils/api';
import FinanceProgramPage from '../pages/FinanceProgramPage.vue';
import {programViewMode} from '../utils/promoClaimViews';
const props=defineProps({kind:{type:String,required:true},legacy:{type:String,required:true},viewMode:{type:String,default:''}});
const pageMode=computed(()=>programViewMode(props.kind,props.viewMode,props.legacy));
const loaders={
  kasbonApproval:()=>import('@/modules/supervisor-sales/pages/SupervisorKasbonPage.vue'),
  kasbonCreate:()=>import('@/modules/promo/pages/PromoKasbonCreatePage.vue'),
  promoCreate:()=>import('@/modules/promo/pages/PromoClaimCreatePage.vue'),
  promoApproval:()=>import('@/modules/promo/pages/PromoClaimsApprovalPage.vue'),
  claims:()=>import('@/modules/purchase/pages/PrincipalClaimsPage.vue'),
};
const Legacy=computed(()=>defineAsyncComponent(loaders[props.legacy]));
const ready=ref(false),enabled=ref(false),history=ref(false),error=ref('');
watch(()=>props.legacy,()=>{history.value=false;});
onMounted(async()=>{try{const state=await financeRevision.state();enabled.value=state.installed&&state.settings.some(s=>s.programs_enabled);ready.value=true;}catch(e){error.value=normalizeError(e);}});
</script>
<template>
  <p v-if="error" role="alert" class="workflow-notice workflow-notice-error">{{error}}</p>
  <p v-else-if="!ready" role="status">Memeriksa pengaturan alur program…</p>
  <template v-else>
    <FinanceProgramPage v-if="enabled&&!history" :key="kind+':'+pageMode" :kind="kind" :view-mode="pageMode" />
    <button v-if="enabled" class="workflow-btn my-4" @click="history=!history">{{history?'Kembali ke alur baru':pageMode==='approval'?'Buka approval alur lama':'Buka pengajuan alur lama'}}</button>
    <Legacy v-if="!enabled||history" />
  </template>
</template>
