<script setup>
import PageHeader from '@/shared/components/PageHeader.vue';
import CallPlanSettings from '../components/CallPlanSettings.vue';
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="Pengaturan Call Plan" description="Lihat dan perbarui jadwal kunjungan sales dalam penugasan Anda." />
    <CallPlanSettings />
  </div>
</template>
