<script setup>
defineProps({sections:{type:Array,default:()=>[]},filters:{type:Object,required:true},previousLabel:String,currentLabel:String,loading:Boolean,totals:{type:Array,default:()=>[]}});
const money=value=>{const n=Number(value||0),text='Rp '+Math.abs(n).toLocaleString('id-ID',{maximumFractionDigits:2});return n<0?'('+text+')':text;};
</script>
<template>
  <div class="overflow-x-auto panel"><table>
    <thead><tr><th>Keterangan</th><th class="text-right">Periode Lalu<small class="block font-normal">{{previousLabel}}</small></th><th class="text-right">Selisih</th><th class="text-right">Periode Terpilih<small class="block font-normal">{{currentLabel}}</small></th></tr></thead>
    <tbody>
      <tr v-if="loading"><td colspan="4" class="text-center py-8">Memuat laporan…</td></tr>
      <template v-else v-for="section in sections" :key="section.key">
        <tr class="font-semibold"><td>{{section.title}}</td><td class="text-right whitespace-nowrap">{{money(section.previous)}}</td><td class="text-right whitespace-nowrap">{{money(Number(section.current||0)-Number(section.previous||0))}}</td><td class="text-right whitespace-nowrap">{{money(section.current)}}</td></tr>
        <tr v-for="(row,i) in section.rows" :key="i" :class="{'font-semibold':row.is_parent}"><td :style="{paddingLeft:(16+Number(row.depth||0)*18)+'px'}"><RouterLink v-if="!row.is_virtual&&/^\d+$/.test(String(row.id_coa))" :to="{path:'/finance/general-ledger',query:{companyId:row.id_perusahaan||filters.companyId,branchId:filters.branchId,coaId:row.id_coa,from:filters.from,to:filters.to}}"><small class="text-slate-500 mr-2">{{row.nomor_akun}}</small>{{row.nama_akun}}</RouterLink><span v-else>{{row.nama_akun}}</span></td><td class="text-right whitespace-nowrap">{{money(row.previous)}}</td><td class="text-right whitespace-nowrap">{{money(Number(row.current||0)-Number(row.previous||0))}}</td><td class="text-right whitespace-nowrap">{{money(row.current)}}</td></tr>
      </template>
      <tr v-for="r in totals" :key="r.label" class="font-semibold"><td>{{r.label}}</td><td class="text-right whitespace-nowrap">{{money(r.previous)}}</td><td class="text-right whitespace-nowrap">{{money(Number(r.current||0)-Number(r.previous||0))}}</td><td class="text-right whitespace-nowrap">{{money(r.current)}}</td></tr>
    </tbody>
  </table></div>
</template>
