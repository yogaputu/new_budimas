<script setup>
import {computed,onUnmounted,ref,watch} from 'vue';
import api from '@/api/axios';
import {unwrapResponse,normalizeError} from '@/utils/api';
import {createReviewLots,lotReview,escalationIssues,escalationPayload,surplusKeepsPallets} from '../escalationReview';
const props=defineProps({opnameId:[String,Number],counterRole:String,note:String,requiresAccount:Boolean,summaryReady:{type:Boolean,default:true}});
const emit=defineEmits(['update:counterRole','update:note','ready','document-status']);
const rows=ref([]),busy=ref(true),error=ref(''),confirmed=ref(false),status=ref(''),serverRequiresAccount=ref(null);let version=0;
const requiresAccount=computed(()=>serverRequiresAccount.value??props.requiresAccount);
const needed=computed(()=>rows.value.filter(r=>r.needs_confirmation));
const stable=computed(()=>rows.value.filter(r=>!r.needs_confirmation));
const state=computed(()=>({rows:rows.value,counterRole:props.counterRole,requiresAccount:requiresAccount.value,
  note:props.note,confirmed:confirmed.value,busy:busy.value,error:error.value,status:status.value,summaryReady:props.summaryReady}));
const issues=computed(()=>escalationIssues(state.value));
const ready=computed(()=>issues.value.length===0);
watch(ready,value=>emit('ready',value),{immediate:true});
// An edit revokes the previous physical confirmation.
watch(()=>[props.counterRole,props.note,...rows.value.flatMap(r=>r.pallets.flatMap(p=>[p.goodCorrection,p.bad]))],()=>{confirmed.value=false;},{flush:'sync'});
async function refresh(){
  const current=++version;rows.value=[];serverRequiresAccount.value=null;busy.value=true;error.value='';confirmed.value=false;
  try{
    const response=unwrapResponse(await api.get(`/api/wms/mobile/stock-opname/${props.opnameId}/pallet-counts`));
    if(current!==version)return;
    rows.value=createReviewLots(response.items);serverRequiresAccount.value=response.requires_account??null;status.value=response.status_so||'';
    emit('update:counterRole',response.counter_role||'');
    emit('document-status',status.value);
  }catch(e){if(current===version)error.value=normalizeError(e);}
  finally{if(current===version)busy.value=false;}
}
function payload(){return escalationPayload(state.value);}
watch(()=>props.opnameId,()=>{emit('update:note','');refresh();},{immediate:true});
onUnmounted(()=>{version++;});
defineExpose({payload,refresh});
const signed=n=>n>0?`+${n}`:String(n);
</script>
<template>
  <section class="workflow-ui workflow-card space-y-4" aria-label="Verifikasi eskalasi per pallet">
    <div class="flex flex-wrap items-center justify-between gap-3"><h3 class="font-semibold">2. Selesaikan yang perlu diperiksa</h3><button type="button" class="workflow-btn" :disabled="busy" @click="refresh">Muat ulang pallet</button></div>
    <p class="workflow-caption">Hasil WMS tidak perlu diketik ulang. Catatan pallet sistem di bawah belum dianggap hasil fisik sampai Anda memeriksa dan mengonfirmasikannya.</p>
    <p v-if="error" role="alert" class="workflow-notice workflow-notice-error">{{error}}</p>
    <p v-if="busy" role="status">Memuat rincian WMS dan pallet…</p>
    <div v-else-if="!needed.length&&!error" class="workflow-notice workflow-notice-success">Tidak ada koreksi pembagian pallet yang perlu diisi.</div>
    <article v-for="r in needed" :key="[r.id_produk,r.kode_rak,r.batch_number,r.expired_date].join(':')" class="workflow-inset space-y-3">
      <h4 class="font-semibold">{{r.kode_barang}} · {{r.nama_barang}}</h4>
      <p class="text-sm">{{r.kode_rak}} · Batch {{r.batch_number||'-'}} · Expired {{String(r.expired_date||'-').slice(0,10)}}</p>
      <p class="text-sm font-semibold">Target WMS lot ini: GOOD {{r.good}} / BAD {{r.bad}} PCS</p>
      <p v-if="r.unverified_surplus" role="note" class="workflow-notice workflow-notice-warning">
        Surplus {{r.unverified_surplus_pcs}} PCS akan ditampung sebagai stok belum tervalidasi.
        Surplus tidak menambah stok jual atau jurnal sampai lokasi dan sumber biayanya direkonsiliasi.
      </p>
      <p v-if="r.unverified_surplus" class="text-sm">Target saldo terverifikasi: GOOD {{r.verified_good}} / BAD {{r.verified_bad}} PCS · surplus tidak dibagi ke pallet.</p>
      <p v-else class="text-sm">Catatan pallet {{r.pallet_total}} PCS · Koreksi GOOD yang perlu dibagi: {{signed(lotReview(r).correction)}} PCS</p>
      <p v-if="lotReview(r).mappingGap!==0" class="workflow-caption">Selisih pemetaan terhadap saldo lot: {{lotReview(r).mappingGap}} PCS. Ini berbeda dari selisih fisik. Koreksi mengikuti target WMS, bukan menambahkan stok.</p>
      <p v-if="r.stale" class="workflow-notice workflow-notice-error">Saldo berubah sejak hitung WMS. Lakukan hitung ulang; jangan memaksakan jumlah.</p>
      <p v-if="surplusKeepsPallets(r) && r.pallets.length" class="workflow-caption">Saldo pallet yang sudah tercatat tidak diubah; PCS surplus tetap dipisahkan sampai diverifikasi.</p>
      <div v-for="p in r.pallets" :key="p.id" class="grid gap-3 rounded-xl border border-slate-400/30 p-3 md:grid-cols-3">
        <div class="text-sm"><strong>{{p.kode_pallet}}</strong><p>Catatan sistem {{p.qty_pcs}} PCS</p><small>Rincian asal #{{(p.source_ids||[p.id]).join(', #')}}</small></div>
        <template v-if="!surplusKeepsPallets(r)">
          <label class="workflow-label">Koreksi GOOD (PCS)<input v-model="p.goodCorrection" type="number" step="1" class="workflow-input" :aria-label="`Koreksi GOOD pallet ${p.id}`"><span class="text-xs font-normal">Isi selisih saja (+/−); 0 jika catatan pallet sudah sesuai fisik.</span></label>
          <div class="text-sm"><p>GOOD setelah koreksi: <strong>{{lotReview({...r,pallets:[p]}).counts[0].good??'—'}} PCS</strong></p><label v-if="Number(r.unverified_surplus ? r.verified_bad : r.bad)>0" class="workflow-label mt-2">BAD fisik (PCS)<input v-model="p.bad" type="number" min="0" step="1" class="workflow-input" :aria-label="`BAD rincian pallet ${p.id}`"></label><p v-else>BAD 0 PCS · sesuai target WMS lot ini</p></div>
        </template>
        <p v-else class="workflow-caption md:col-span-2">Pallet tetap pada saldo terverifikasi {{p.qty_pcs}} PCS.</p>
      </div>
      <p class="text-sm font-semibold workflow-notice" :class="lotReview(r).matches?'workflow-notice-success':'workflow-notice-warning'" aria-live="polite">{{r.unverified_surplus?'Saldo pallet terverifikasi':'Hasil pembagian'}}: GOOD {{lotReview(r).good}} / BAD {{lotReview(r).bad}} PCS · {{surplusKeepsPallets(r)?'surplus ditahan':lotReview(r).matches?'Cocok dengan WMS; tetap perlu konfirmasi fisik':'Belum cocok dengan WMS'}}</p>
    </article>
    <details v-if="stable.length" class="workflow-inset text-sm"><summary class="cursor-pointer font-semibold">Lihat {{stable.length}} lot tanpa koreksi pallet</summary>
      <article v-for="r in stable" :key="[r.id_produk,r.kode_rak,r.batch_number,r.expired_date].join(':')" class="mt-3 space-y-1 border-t border-slate-400/20 pt-3">
        <p class="font-semibold">{{r.kode_barang}} · {{r.kode_rak}} · Batch {{r.batch_number||'-'}} · Expired {{String(r.expired_date||'-').slice(0,10)}}</p>
        <p>Total produk ini di rak: {{r.rack_product_total??r.before}} PCS (seluruh lot)</p><p>Saldo lot ini {{r.before}} PCS · Terpetakan ke pallet {{r.pallet_total}} PCS</p>
        <p>Hasil WMS: GOOD {{r.good}} / BAD {{r.bad}} PCS · Total {{Number(r.good)+Number(r.bad)}} PCS</p>
        <p v-for="p in r.pallets" :key="p.id">{{p.kode_pallet}} · Sistem {{p.qty_pcs}} PCS</p>
      </article>
    </details>
    <div class="space-y-3 border-t border-slate-400/20 pt-4"><h3 class="font-semibold">3. Pilih penanganan & konfirmasi</h3>
      <label v-if="requiresAccount" class="workflow-label">Akun penyama selisih<select :value="counterRole" aria-label="Akun penyama selisih" class="workflow-input" @change="emit('update:counterRole',$event.target.value)"><option value="">Pilih perlakuan selisih</option><option value="EMPLOYEE_RECEIVABLE">Piutang Karyawan</option><option value="INVENTORY_LOSS">Kerugian Persediaan</option></select></label>
      <p v-else class="workflow-caption">Tidak ada pengurangan persediaan yang perlu dijurnal; akun penyama tidak perlu dipilih.</p>
      <label class="workflow-label">Catatan pemeriksaan<textarea :value="note||''" class="workflow-input" maxlength="1000" placeholder="Wajib jika ada selisih pemetaan pallet atau surplus; tulis lokasi dan hasil pemeriksaan." @input="emit('update:note',$event.target.value)" /></label>
      <label class="flex items-start gap-2 text-sm"><input v-model="confirmed" type="checkbox" class="mt-1" :disabled="busy||!!error">Saya telah memeriksa hasil WMS, seluruh pallet terkait, dan penanganan selisih sesuai kondisi fisik. Surplus yang belum tervalidasi tidak masuk stok jual atau jurnal.</label>
      <div v-if="issues.length" class="workflow-notice workflow-notice-warning" aria-label="Persyaratan penyelesaian" aria-live="polite"><p class="font-semibold">Sebelum bisa diselesaikan:</p><ul class="mt-2 list-disc space-y-1 pl-5"><li v-for="issue in issues" :key="issue">{{issue}}</li></ul></div>
      <p v-else role="status" class="workflow-notice workflow-notice-success">Siap diselesaikan. Stok dan jurnal belum berubah; baru diproses saat tombol Selesaikan Eskalasi dikonfirmasi.</p>
    </div>
  </section>
</template>
