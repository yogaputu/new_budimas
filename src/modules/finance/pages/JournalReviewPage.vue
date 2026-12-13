<script setup>
import { printPageSection } from '@/utils/directDocumentPrint';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import api from '@/api/axios';
import PageHeader from '@/shared/components/PageHeader.vue';
import { normalizeError, unwrapResponse } from '@/utils/api';

const route=useRoute(),router=useRouter();
const groups=[{key:'cashier',label:'Kasir / Cashbon'},{key:'asset',label:'Aset / Penyusutan'},{key:'opname',label:'Stok Opname'}];
const group=ref(groups.some(g=>g.key===route.query.group)?route.query.group:'cashier');
const catalog=ref([]),policy=ref(null),source=ref(null),plan=ref(null),error=ref(''),busy=ref(false),loading=ref(true);
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const nextMonth=new Date(`${today.slice(0,7)}-01T00:00:00Z`);nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1);
const form=reactive({kind:'',amount:'1000000',available_balance:'200000',outstanding_payable:'800000',
  acquisition_cost:'12000000',residual_value:'0',opening_accumulated:'0',useful_months:'48',ready_date:`${today.slice(0,7)}-01`,
  run_date:nextMonth.toISOString().slice(0,10),first_month_policy:'',asset_status:'active',purchase_method:'credit',source_already_posted:false,
  cost_verified:false,cause:'',evidence:'',separate_bad_account:false,net_realisable_value:'5000',existing_allowance:'0',review_note:'',
  expenses:[{label:'Beban Transportasi',amount:'800000'}]});
const scenarios=computed(()=>catalog.value.filter(s=>s.group===group.value));
const selected=computed(()=>catalog.value.find(s=>s.key===form.kind));
const needsExpenses=computed(()=>['advance_accountability','reimbursement_claim'].includes(form.kind));
const isDepreciation=computed(()=>form.kind==='asset_depreciation');
const hasSourceQuery=computed(()=>Boolean(route.query.source_type || route.query.source_id));
const sourceBlocked=computed(()=>hasSourceQuery.value && (!source.value || !Object.keys(source.value.preset || {}).length));
const contextLocked=computed(()=>Boolean(source.value));
const money=value=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:2}).format(Number(value||0));
function chooseKind(){
  const row=selected.value;
  if(row)form.amount=row.amount;
  error.value='';plan.value=null;
}
function chooseGroup(key){
  if(contextLocked.value)return;
  group.value=key;form.kind=scenarios.value[0]?.key || '';chooseKind();
}
async function load(){
  loading.value=true;error.value='';source.value=null;plan.value=null;
  try{
    const response=await api.get('/api/akuntansi/journal-review');
    const data=unwrapResponse(response);catalog.value=data.scenarios || [];policy.value=data.policy;
    form.kind=scenarios.value[0]?.key || '';chooseKind();
    if(hasSourceQuery.value){
      const context=unwrapResponse(await api.get('/api/akuntansi/journal-review/context',{params:{source_type:route.query.source_type,source_id:route.query.source_id}}));
      source.value=context;
      group.value={asset:'asset',advance:'cashier',opname:'opname'}[context.type];
      form.kind=scenarios.value[0]?.key || '';
      Object.assign(form,context.preset);
      // Existing assets require an explicit verified opening amount; never
      // silently treat an old acquisition as a brand-new un-depreciated asset.
      if(context.type==='asset')form.opening_accumulated='';
    }
  }catch(e){error.value=normalizeError(e,'Rancangan jurnal belum dapat dimuat.');}
  finally{loading.value=false;}
}
async function detach(){
  source.value=null;plan.value=null;
  await router.replace({path:'/finance/journal-review',query:{group:group.value}});
  await load();
}
async function simulate(){
  if(busy.value || loading.value || sourceBlocked.value)return;
  busy.value=true;error.value='';plan.value=null;
  try{
    const payload=JSON.parse(JSON.stringify(form));
    if(source.value)Object.assign(payload,{source_type:source.value.type,source_id:source.value.id});
    plan.value=unwrapResponse(await api.post('/api/akuntansi/journal-review/preview',payload));
  }catch(e){error.value=normalizeError(e,'Simulasi belum dapat dihitung.');}
  finally{busy.value=false;}
}
function download(){
  if(!plan.value)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify({document_type:'JOURNAL_REVIEW_NOT_POSTED',input:form,result:plan.value},null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download=`rancangan-jurnal-${form.kind}-${today}.json`;link.click();URL.revokeObjectURL(url);
}
function printReview(){if(plan.value)printPageSection('.journal-review','Review Jurnal');}
watch(()=>JSON.stringify(form),()=>{plan.value=null;});
onMounted(load);
</script>

<template>
  <div class="journal-review space-y-5">
    <PageHeader title="Review Jurnal — Kasir, Aset & Opname" description="Bahan pemeriksaan Pak Uut. Simulasi terpisah dari jurnal transaksi dan saldo buku besar.">
      <button class="btn-secondary" :disabled="!plan || busy" @click="download">Unduh Rancangan</button>
      <button class="btn-primary" :disabled="!plan || busy" @click="printReview">Cetak Review</button>
    </PageHeader>
    <div role="status" class="review-banner rounded-2xl border border-amber-400/50 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
      <strong>MODE REVIEW — BELUM DIPOSTING</strong>
      <p class="mt-1 text-sm">Tidak mengubah stok, FIFO, kas/bank, status approval, atau jurnal lama. Penjadwalan dan posting otomatis belum diaktifkan. Akun yang tampil masih usulan peran, bukan pemetaan COA final.</p>
    </div>
    <section v-if="source" class="panel p-4" aria-label="Referensi dokumen sumber">
      <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="font-bold">Referensi {{ source.type }} #{{ source.id }}</h2><button class="btn-secondary" :disabled="busy" @click="detach">Lepaskan Referensi</button></div>
      <p class="mt-2 text-sm">Perusahaan #{{ source.id_perusahaan }} · Cabang #{{ source.id_cabang }} · {{ source.facts?.code || source.facts?.name || source.facts?.status }}</p>
      <ul class="mt-2 list-disc space-y-1 pl-5 text-sm"><li v-for="note in source.notes" :key="note">{{ note }}</li></ul>
      <p v-if="sourceBlocked" class="mt-3 font-semibold text-amber-700 dark:text-amber-200">Belum ada snapshot biaya terverifikasi. Tidak dibuat simulasi biaya dari harga master. Lepaskan referensi untuk mencoba contoh manual.</p>
    </section>
    <nav class="flex flex-wrap gap-2" aria-label="Kelompok rancangan jurnal"><button v-for="g in groups" :key="g.key" :class="group===g.key ? 'btn-primary' : 'btn-secondary'" :aria-pressed="group===g.key" :disabled="busy || contextLocked" @click="chooseGroup(g.key)">{{ g.label }}</button></nav>
    <p v-if="error" role="alert" class="rounded-xl border border-rose-400/40 bg-rose-50 p-4 text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">{{ error }}</p>
    <p v-if="loading" role="status">Memuat rancangan…</p>
    <form v-if="!loading" class="review-form panel space-y-4 p-5" @submit.prevent="simulate">
      <fieldset :disabled="busy || sourceBlocked" class="min-w-0 space-y-4">
        <label class="block"><span class="mb-1 block text-sm font-semibold">Jenis jurnal</span><select v-model="form.kind" aria-label="Jenis jurnal" class="field" :disabled="contextLocked" @change="chooseKind"><option v-for="s in scenarios" :key="s.key" :value="s.key">{{ s.label }}</option></select></label>
        <p class="text-sm text-slate-600 dark:text-slate-300">Pemicu usulan: {{ selected?.trigger }}.</p>
        <div v-if="isDepreciation" class="grid min-w-0 gap-4 md:grid-cols-2">
          <label>Harga perolehan<input v-model="form.acquisition_cost" class="field mt-1" type="number" min="0.01" step="0.01" required :readonly="contextLocked" /></label>
          <label>Nilai sisa<input v-model="form.residual_value" class="field mt-1" type="number" min="0" step="0.01" required :readonly="contextLocked" /></label>
          <label>Masa manfaat (bulan)<input v-model="form.useful_months" class="field mt-1" type="number" min="1" max="1200" step="1" required :readonly="contextLocked" /></label>
          <label>Tanggal siap digunakan<input v-model="form.ready_date" class="field mt-1" type="date" required :readonly="contextLocked" /></label>
          <label>Tanggal proses (tanggal 1)<input v-model="form.run_date" class="field mt-1" type="date" required /></label>
          <label>Akumulasi penyusutan yang sudah dibukukan<input v-model="form.opening_accumulated" class="field mt-1" type="number" min="0" step="0.01" required placeholder="Verifikasi saldo buku besar dahulu" /></label>
          <label class="md:col-span-2">Kebijakan bulan pertama (untuk ditinjau)<select v-model="form.first_month_policy" aria-label="Kebijakan bulan pertama (untuk ditinjau)" class="field mt-1" required><option value="">Pilih kebijakan, tidak diasumsikan otomatis</option><option value="full_month">Sebulan penuh pada bulan siap digunakan</option><option value="daily_prorata">Prorata hari pada bulan siap digunakan</option></select></label>
          <p class="md:col-span-2 text-sm">Metode usulan: garis lurus komersial. Tanggal 1 memproses bulan sebelumnya dengan tanggal jurnal akhir bulan. Tidak mengganti perhitungan fiskal yang sudah ada.</p>
        </div>
        <label v-else-if="!['reimbursement_claim','opname_match'].includes(form.kind)" class="block">{{ group==='opname' ? 'Nilai biaya tercatat barang (bukan harga jual)' : group==='asset' ? 'Nilai pembelian / pembayaran aset (Rp)' : 'Nominal / saldo cashbon (Rp)' }}<input v-model="form.amount" class="field mt-1" type="number" min="0.01" step="0.01" required :readonly="contextLocked" /></label>
        <div v-if="needsExpenses" class="space-y-3">
          <p class="font-semibold">Rincian beban/aset — setiap baris terpisah</p>
          <div v-for="(item,index) in form.expenses" :key="index" class="grid min-w-0 gap-2 md:grid-cols-[1fr_180px_auto]">
            <label>Nama akun/rincian {{ index+1 }}<input v-model="item.label" class="field mt-1" maxlength="200" required /></label>
            <label>Nominal {{ index+1 }}<input v-model="item.amount" class="field mt-1" type="number" min="0.01" step="0.01" required /></label>
            <button type="button" class="btn-secondary self-end" :disabled="form.expenses.length===1" @click="form.expenses.splice(index,1)">Hapus baris {{ index+1 }}</button>
          </div>
          <button type="button" class="btn-secondary" :disabled="form.expenses.length>=100" @click="form.expenses.push({label:'',amount:''})">Tambah Rincian</button>
        </div>
        <label v-if="form.kind==='advance_refund'" class="block">Saldo cashbon terbuka<input v-model="form.available_balance" class="field mt-1" type="number" min="0.01" step="0.01" required /></label>
        <label v-if="['reimbursement_payment','asset_payment'].includes(form.kind)" class="block">Sisa utang yang belum dibayar<input v-model="form.outstanding_payable" class="field mt-1" type="number" min="0.01" step="0.01" required /></label>
        <template v-if="form.kind==='asset_acquisition'">
          <label class="flex items-start gap-2"><input v-model="form.source_already_posted" type="checkbox" class="mt-1" />Jurnal pembelian/perolehan sudah ada — hanya hubungkan register aset</label>
          <label v-if="!form.source_already_posted" class="block">Cara pembelian<select v-model="form.purchase_method" class="field mt-1"><option value="credit">Kredit — utang pembelian aset</option><option value="cash">Tunai / bank</option></select></label>
        </template>
        <label v-if="['opname_shortage','opname_surplus'].includes(form.kind)" class="flex items-start gap-2"><input v-model="form.cost_verified" type="checkbox" class="mt-1" :disabled="contextLocked" />Nilai berdasarkan biaya tercatat/FIFO yang telah diperiksa, bukan harga master</label>
        <template v-if="form.kind==='opname_surplus'">
          <label class="block">Penyebab selisih lebih<select v-model="form.cause" aria-label="Penyebab selisih lebih" class="field mt-1" required><option value="">Pilih hasil pemeriksaan</option><option value="verified_surplus">Lebih milik perusahaan, asal/nilai terverifikasi</option><option value="unrecorded_po">Penerimaan PO belum dicatat — koreksi sumber</option><option value="prior_error">Kesalahan pencatatan lama — koreksi sumber</option></select></label>
          <label class="block">Referensi bukti kepemilikan dan biaya<input v-model="form.evidence" class="field mt-1" maxlength="500" required /></label>
        </template>
        <label v-if="form.kind==='opname_reclassification'" class="flex items-start gap-2"><input v-model="form.separate_bad_account" type="checkbox" class="mt-1" />Akun persediaan GOOD dan BAD dipisah di COA</label>
        <label v-if="form.kind==='opname_impairment'" class="block">Nilai realisasi neto setelah penilaian<input v-model="form.net_realisable_value" class="field mt-1" type="number" min="0" step="0.01" required /></label>
        <label v-if="['opname_impairment','opname_destruction'].includes(form.kind)" class="block">Cadangan penurunan nilai yang sudah dicatat untuk barang ini<input v-model="form.existing_allowance" class="field mt-1" type="number" min="0" step="0.01" required /></label>
        <label class="block">Catatan untuk Pak Uut<textarea v-model="form.review_note" class="field mt-1 !h-auto min-h-24" maxlength="2000" placeholder="Hal yang perlu dikoreksi atau dipastikan…" /></label>
        <p v-if="!source" class="text-xs text-slate-500 dark:text-slate-400">Isian ini contoh simulasi, bukan saldo atau transaksi riil perusahaan.</p>
        <button type="submit" class="btn-primary" :disabled="busy || sourceBlocked || !form.kind">{{ busy ? 'Menghitung…' : 'Hitung Rancangan Jurnal' }}</button>
      </fieldset>
    </form>
    <section v-if="plan" class="review-result panel space-y-4 p-5" aria-label="Hasil rancangan jurnal">
      <h2 class="text-lg font-bold">{{ plan.title }}</h2>
      <p class="font-semibold">RANCANGAN — BUKAN JURNAL YANG SUDAH DIBUKUKAN</p>
      <p v-if="plan.calculation?.period" class="text-sm">Periode {{ plan.calculation.period }} · Tanggal jurnal usulan {{ plan.calculation.posting_date }} · Proses {{ plan.calculation.execution_date }}</p>
      <div class="overflow-x-auto rounded-xl border border-slate-400/30"><table class="w-full min-w-[480px] text-sm" aria-label="Debit kredit rancangan"><thead class="bg-slate-100 text-left dark:bg-slate-800"><tr><th class="p-3">Akun / Peran</th><th class="p-3 text-right">Debit</th><th class="p-3 text-right">Kredit</th></tr></thead><tbody><tr v-for="(row,index) in plan.lines" :key="index" class="border-t border-slate-400/20"><td class="p-3">{{ row.label }}</td><td class="p-3 text-right tabular-nums">{{ money(row.debit) }}</td><td class="p-3 text-right tabular-nums">{{ money(row.credit) }}</td></tr><tr v-if="!plan.lines.length"><td colspan="3" class="p-5 text-center">Tidak ada jurnal baru untuk kondisi ini.</td></tr></tbody><tfoot class="border-t border-slate-400/30 font-bold"><tr><td class="p-3">Total Rancangan</td><td class="p-3 text-right">{{ money(plan.total_debit) }}</td><td class="p-3 text-right">{{ money(plan.total_credit) }}</td></tr></tfoot></table></div>
      <p v-if="plan.calculation?.remaining_advance!==undefined">Sisa cashbon: {{ money(plan.calculation.remaining_advance) }} · Utang tambahan ke karyawan: {{ money(plan.calculation.employee_payable) }}</p>
      <ul class="list-disc space-y-2 pl-5 text-sm"><li v-for="note in [...plan.notes,...plan.requirements]" :key="note">{{ note }}</li></ul>
      <p v-if="plan.review_note" class="whitespace-pre-wrap rounded-xl border border-slate-400/30 p-3">Catatan review: {{ plan.review_note }}</p>
      <p class="break-all text-xs text-slate-500 dark:text-slate-400">Identitas perhitungan: {{ plan.review_fingerprint }}</p>
    </section>
    <section v-if="policy" class="review-policy panel space-y-3 p-5"><h2 class="font-bold">Sebelum diaktifkan</h2><ul class="list-disc space-y-2 pl-5 text-sm"><li v-for="item in policy.outstanding" :key="item">{{ item }}</li><li>Jadwal tanggal 1 belum dipasang; simulasi ini tidak membuat tugas otomatis atau jurnal.</li></ul></section>
  </div>
</template>

<style>
@media print {
  html:has(.journal-review),body:has(.journal-review),body:has(.journal-review) #app,body:has(.journal-review) main { background:white!important;color:black!important; }
  .journal-review * { color:black!important;box-shadow:none!important; }
  body:has(.journal-review) aside,body:has(.journal-review) header,body:has(.journal-review) nav,
  .journal-review button,.journal-review .review-form,.journal-review .review-policy { display:none!important; }
  .journal-review,.journal-review .review-result,.journal-review .review-banner { color:black!important;background:white!important;box-shadow:none!important; }
  .journal-review .review-result { break-inside:auto; }
  .journal-review th,.journal-review td { color:black!important;background:white!important; }
  .journal-review .review-result table { min-width:0!important;width:100%!important; }
}
</style>
