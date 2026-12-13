<script setup>
defineProps({rows:{type:Array,default:()=>[]},loading:Boolean,draft:Boolean});
const number=value=>Number(value||0).toLocaleString('id-ID');
</script>
<template>
  <section class="workflow-ui workflow-card space-y-3" :aria-label="draft ? 'Jumlah Draf ERP' : 'Hasil WMS otomatis'">
    <div class="flex flex-wrap items-center justify-between gap-2"><h3 class="font-semibold">{{ draft ? 'Jumlah Draf ERP' : '1. Tinjau hasil WMS' }}</h3><slot name="actions" /></div>
    <p v-if="draft" class="workflow-caption">Jumlah draf berasal dari saldo ERP. Hitung fisik belum dilakukan.</p>
    <p v-else class="workflow-caption">Hasil fisik, GOOD, dan BAD sudah diambil dari WMS. Tidak perlu diisi ulang di ERP. Jika hitungannya berubah, lakukan hitung ulang melalui WMS sebelum penyelesaian.</p>
    <div class="space-y-3 md:hidden">
      <p v-if="loading">{{ draft ? 'Memuat draf ERP…' : 'Memuat hasil WMS…' }}</p><p v-else-if="!rows.length">{{ draft ? 'Jumlah draf belum tersedia.' : 'Hasil hitung belum tersedia.' }}</p>
      <article v-for="row in loading?[]:rows" :key="row.id_produk" class="workflow-inset space-y-3"><h4 class="font-semibold">{{row.kode_sku||row.id_produk}} · {{row.nama_produk}}</h4><dl class="grid grid-cols-2 gap-3 text-sm"><div><dt class="workflow-caption">Sistem</dt><dd>{{number(row.stok_sistem)}} PCS</dd></div><div><dt class="workflow-caption">{{ draft ? 'Jumlah Draf ERP' : 'Fisik WMS' }}</dt><dd class="font-semibold">{{number(row.stok_fisik)}} PCS</dd></div><div><dt class="workflow-caption">GOOD</dt><dd>{{number(row.good_stock)}} PCS</dd></div><div><dt class="workflow-caption">BAD</dt><dd>{{number(row.bad_stock)}} PCS</dd></div><div><dt class="workflow-caption">Selisih</dt><dd class="font-semibold">{{number(row.selisih)}} PCS</dd></div></dl></article>
    </div>
    <div class="hidden overflow-x-auto rounded-xl border border-slate-400/20 md:block"><table class="w-full min-w-[650px] text-sm"><thead class="bg-slate-400/10 text-left"><tr><th class="p-3">Produk</th><th class="p-3 text-right">Sistem</th><th class="p-3 text-right">{{ draft ? 'Jumlah Draf ERP' : 'Fisik WMS' }}</th><th class="p-3 text-right">GOOD</th><th class="p-3 text-right">BAD</th><th class="p-3 text-right">Selisih PCS</th></tr></thead><tbody>
      <tr v-if="loading"><td colspan="6" class="p-4 text-center">{{ draft ? 'Memuat draf ERP…' : 'Memuat hasil WMS…' }}</td></tr>
      <tr v-else-if="!rows.length"><td colspan="6" class="p-4 text-center">{{ draft ? 'Jumlah draf belum tersedia.' : 'Hasil hitung belum tersedia.' }}</td></tr>
      <tr v-for="row in loading?[]:rows" :key="row.id_produk" class="border-t border-slate-400/20"><td class="p-3"><strong>{{row.kode_sku||row.id_produk}}</strong><p>{{row.nama_produk}}</p></td><td class="p-3 text-right">{{number(row.stok_sistem)}}</td><td class="p-3 text-right font-semibold">{{number(row.stok_fisik)}}</td><td class="p-3 text-right">{{number(row.good_stock)}}</td><td class="p-3 text-right">{{number(row.bad_stock)}}</td><td class="p-3 text-right font-semibold">{{number(row.selisih)}}</td></tr>
    </tbody></table></div>
  </section>
</template>
