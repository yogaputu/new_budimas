<script setup>
import { computed } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { navigationSections } from '@/shared/constants/navigation';
import { operationalReports } from '../utils/reportCatalog';
import PageHeader from '@/shared/components/PageHeader.vue';
import PurchasingGuide from '../components/PurchasingGuide.vue';
const auth = useAuthStore();
const existing = [
  ['/stock-opname/report', 'Saldo stok gudang per produk dan cabang.'],
  ['/finance/valued-stock-card', 'Mutasi dan nilai persediaan.'],
  ['/finance/receivables', 'Tagihan dan saldo piutang customer.'],
  ['/purchase/bills', 'Tagihan pembelian, pembayaran, dan sisa hutang kepada principal.'],
  ['/finance/cashier-reports', 'Rekap transaksi kasir.'],
  ['/finance/profit-loss', 'Pendapatan, beban, dan hasil usaha.'],
  ['/finance/balance-sheet', 'Posisi aset, kewajiban, dan modal.'],
  ['/reports/route-customers', 'Pemetaan rute dan customer.']
];
const reports = computed(() => {
  const items = navigationSections.flatMap(s => s.items);
  return [...operationalReports, ...existing.map(([path, description]) => {
    const menu = items.find(i => i.to === path);
    return menu && { ...menu, description };
  }).filter(Boolean)].filter(item => auth.hasMenuAccess(item));
});
</script>
<template>
  <div class="space-y-6">
    <PageHeader title="Pusat Laporan" description="Pilih laporan sesuai kebutuhan. Data dan menu mengikuti hak akses akun Anda." />
    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <RouterLink v-for="item in reports" :key="item.to" :to="item.to" class="panel p-5 transition hover:border-brand-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500">
        <span class="text-xs font-semibold uppercase tracking-widest text-brand-600 dark:text-brand-300">Laporan</span>
        <h2 class="mt-2 text-lg font-bold">{{ item.label }}</h2><p class="mt-2 text-sm text-slate-500 dark:text-slate-400">{{ item.description }}</p>
        <span class="mt-4 inline-block text-sm font-semibold text-brand-600 dark:text-brand-300">Buka laporan →</span>
      </RouterLink>
    </div>
    <p v-if="!reports.length" class="panel p-5 text-sm">Belum ada laporan yang dapat diakses akun ini.</p>
    <PurchasingGuide />
  </div>
</template>
