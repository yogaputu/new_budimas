<script setup>
import { computed,onMounted,ref } from 'vue';
import { getCompanies,getBranches } from '@/api/master';
import { normalizeList,unwrapResponse,normalizeError } from '@/utils/api';
import { useAuthStore } from '@/stores/auth';
import { getCompanyOptionsForScope,getBranchOptionsForCompany } from '@/utils/filterScope';
import PageHeader from '@/shared/components/PageHeader.vue';
const auth=useAuthStore(),companies=ref([]),branches=ref([]),error=ref('');
const visibleCompanies=computed(()=>{const allowed=new Set(getCompanyOptionsForScope(companies.value,auth).map(c=>String(c.value)));return companies.value.filter(c=>allowed.has(String(c.id)));});
const links=[
  {to:'/master/closed-periods',label:'Periode Akuntansi',description:'Kelola periode terbuka dan tertutup untuk transaksi.',permission:'master.branches.view'},
  {to:'/finance/journal-settings',label:'Pemetaan Jurnal',description:'Kelola akun dan sumber jurnal transaksi.',permission:'finance.recap.view'},
  {to:'/finance/revision-configuration',label:'Jurnal Program & Aset',description:'Pemetaan akun kasbon, klaim, aset, dan opname.',permission:'finance.accounting-config.update'},
  {to:'/finance/opening-balance',label:'Saldo Awal',description:'Tinjau dan kelola pembukuan saldo awal.',permission:'finance.recap.view'},
  {to:'/master/taxes',label:'Master Pajak',description:'Kelompok, tarif, dan tanggal berlaku pajak.',permission:'master.products.view'},
  {to:'/finance/payment-workflow-settings',label:'Pengaturan Pembayaran',description:'Kelola akun dan aturan alur kuitansi.',permission:'finance.workflow.configure'},
  {to:'/finance/payment-fees',label:'Master Biaya Lain',description:'Akun dan batas biaya dalam pembayaran.',permission:'finance.fees.view'},
  {to:'/finance/company-bank-accounts',label:'Rekening Perusahaan',description:'Kelola rekening penerimaan dan pengeluaran.',permission:'finance.company-bank-accounts.view'}
];
onMounted(async()=>{try{const [c,b]=await Promise.all([getCompanies(),getBranches()]);companies.value=normalizeList(unwrapResponse(c));branches.value=normalizeList(unwrapResponse(b));}catch(e){error.value=normalizeError(e);}});
</script>
<template>
  <div class="space-y-4">
    <PageHeader title="Pengaturan" description="Identitas perusahaan, cabang, dan pengaturan pembukuan." />
    <p v-if="error" role="alert" class="text-rose-700">{{error}}</p>
    <section><h2 class="font-semibold mb-3">Perusahaan &amp; Cabang</h2><div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3"><article v-for="company in visibleCompanies" :key="company.id" class="panel p-4"><small class="text-slate-500">{{company.kode}}</small><h3 class="font-semibold mt-1">{{company.nama}}</h3><p class="mt-2">{{company.alamat||'Alamat belum diisi'}}</p><p class="mt-1">NPWP {{company.npwp||'—'}}</p><div class="flex flex-wrap gap-2 mt-4"><span v-for="branch in getBranchOptionsForCompany(branches,auth,company.id,false,companies)" :key="branch.value" class="rounded border px-2 py-1 text-xs">{{branch.label}}</span></div></article></div></section>
    <section class="panel p-4"><h2 class="font-semibold mb-3">Ketentuan Umum</h2><div class="flex flex-wrap gap-8"><p class="text-slate-500">Mata uang<strong class="block text-slate-700 dark:text-slate-200">Rupiah (IDR)</strong></p><p class="text-slate-500">Dasar laporan<strong class="block text-slate-700 dark:text-slate-200">Jurnal yang sudah dibukukan</strong></p><p class="text-slate-500">Tarif pajak<strong class="block text-slate-700 dark:text-slate-200">Master Pajak menurut tanggal berlaku</strong></p><p class="text-slate-500">Satuan barang<strong class="block text-slate-700 dark:text-slate-200">UOM masing-masing produk</strong></p></div></section>
    <section class="grid gap-4 md:grid-cols-2 xl:grid-cols-3"><RouterLink v-for="link in links.filter(l=>auth.hasPermission(l.permission))" :key="link.to" :to="link.to" class="panel p-4 hover:border-indigo-400"><h2 class="font-semibold">{{link.label}} →</h2><p class="mt-2 text-slate-500">{{link.description}}</p></RouterLink></section>
  </div>
</template>
