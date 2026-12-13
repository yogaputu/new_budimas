<script setup>
import {computed,ref,watch} from 'vue';
import api from '@/api/axios';
import {useAuthStore} from '@/stores/auth';
import {normalizeError} from '@/utils/api';
import {escapePrintHtml as e,openPrintHtml} from '@/utils/printTemplates';
import AppModal from '@/shared/components/AppModal.vue';
const props=defineProps({open:Boolean,id:[Number,String]});const emit=defineEmits(['close','changed']);const auth=useAuthStore();
const result=ref(null),busy=ref(false),error=ref(''),returned=ref([]),note=ref(''),activeCase=ref(null),kind=ref('LOSS_LETTER'),explanation=ref(''),proof=ref(null),decisionNote=ref('');
const base=computed(()=>'/api/purchase/principal-claims/lph-notes/'+props.id);
const may=permissions=>permissions.some(p=>auth.hasPermission(p));
const mayWrite=computed(()=>may(['finance.recap.update','finance.lph.update','m.finance.sa.update']));
const mayApprove=computed(()=>may(['finance.receipts.approve','finance.lph.approve','m.finance.sa.approve']));
const userId=computed(()=>Number(auth.user?.id_user||auth.user?.id));
const stateText=state=>({MISSING:'Nota hilang',SUBMITTED:'Menunggu persetujuan',REJECTED:'Perlu revisi',APPROVED:'Surat disetujui',RESPONSIBILITY_RECORDED:'Tanggung jawab dicatat',FOUND:'Nota ditemukan',DITUTUP:'Selesai',DIKEMBALIKAN:'Dikembalikan'}[state]||state);
const money=value=>'Rp '+Number(value||0).toLocaleString('id-ID');
function apply(data){result.value=data;returned.value=(data.review?.checked_notes||[]).filter(n=>n.returned).map(n=>n.id_faktur);activeCase.value=null;}
async function load(){if(!props.open||!props.id)return;busy.value=true;error.value='';const id=props.id;try{const {data}=await api.get(base.value);if(props.open&&props.id===id)apply(data.data);}catch(err){error.value=normalizeError(err);}finally{busy.value=false;}}
async function action(path,payload){busy.value=true;error.value='';try{const {data}=await api.post(base.value+path,payload);apply(data.data);emit('changed');}catch(err){error.value=normalizeError(err);}finally{busy.value=false;}}
function reconcile(){return action('/reconcile',{revision:result.value.review?.revision||0,returned_invoice_ids:returned.value,note:note.value});}
function edit(row){activeCase.value=row;kind.value='LOSS_LETTER';explanation.value='';proof.value=null;decisionNote.value='';}
function latest(row){return result.value.letters.find(l=>l.case_id===row.id);}
async function upload(event){const file=event.target.files?.[0];proof.value=null;if(!file)return;if(file.size>1048576||!/\.(pdf|png|jpe?g|webp)$/i.test(file.name)){error.value='Lampiran PDF/gambar maksimal 1 MB.';event.target.value='';return;}proof.value={name:file.name,base64:await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file);})};}
function submit(){return action('/cases/'+activeCase.value.id+'/letters',{revision:activeCase.value.revision,kind:kind.value,explanation:explanation.value,proof:proof.value});}
function decide(decision){return action('/cases/'+activeCase.value.id+'/decision',{revision:activeCase.value.revision,decision,note:decisionNote.value});}
function print(letter,row){openPrintHtml(letter.number,`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${e(letter.number)}</title><style>body{font:14px Arial;max-width:740px;margin:35px auto;line-height:1.7}h1{font-size:22px}pre{white-space:pre-wrap;font:inherit}@media print{button{display:none}}</style></head><body><button onclick="window.print()">Cetak langsung</button><h1>${letter.kind==='RESPONSIBILITY'?'Pernyataan Tanggung Jawab':'Surat Kehilangan Nota'}</h1><p>${e(letter.number)} · ${e(stateText(letter.state))}</p><p>LPH: ${e(result.value.kode_lph||props.id)}<br>Faktur: ${e(row.snapshot.no_faktur)}<br>Customer: ${e(row.snapshot.nama_customer)}<br>Sisa tagihan saat laporan: ${e(money(row.amount))}</p><pre>${e(letter.explanation)}</pre><p>Pengaju #${e(letter.submitted_by)} · ${e(letter.submitted_at)}</p><p>Keputusan: ${e(letter.decision_note||'Menunggu persetujuan')}<br>Pemeriksa: ${e(letter.decided_by||'-')}</p><p>Dokumen ini mencatat penanganan nota fisik. Saldo piutang dan pembayaran mengikuti transaksi pembukuan ERP.</p></body></html>`,{autoPrint:false});}
async function download(letter){try{const {data}=await api.get(base.value+'/letters/'+letter.id+'/proof',{responseType:'blob'});const url=URL.createObjectURL(data),a=document.createElement('a');a.href=url;a.download=letter.proof_name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(err){error.value=normalizeError(err);}}
watch(()=>[props.open,props.id],()=>{result.value=null;note.value='';activeCase.value=null;load();},{immediate:true});
</script>

<template>
  <AppModal :open="open" title="Rekonsiliasi Nota LPH" description="Periksa nota fisik yang kembali dan tindak lanjuti nota hilang." size="4xl" @close="emit('close')">
    <div class="space-y-5">
      <p v-if="error" role="alert" class="rounded-xl border border-rose-300 bg-rose-50 p-3 text-rose-800">{{error}}</p>
      <p v-if="busy" role="status">Memproses…</p>
      <template v-if="result">
        <div class="flex flex-wrap justify-between gap-3"><strong>{{result.kode_lph||'LPH #'+id}} · Nota: {{result.custody_complete?'Selesai':'Perlu pemeriksaan'}}</strong><button class="button-secondary" :disabled="busy" @click="load">Muat ulang</button></div>
        <p class="text-sm text-slate-500">Centang hanya nota fisik yang sudah diterima. Nota belum lunas yang tidak kembali akan masuk daftar nota hilang. Pembayaran tetap diproses melalui kuitansi.</p>
        <div class="overflow-x-auto rounded-xl border border-slate-200"><table class="w-full min-w-[620px] text-left text-sm"><thead class="bg-slate-100"><tr><th class="p-3">Kembali</th><th>Faktur</th><th>Customer</th><th>Sisa piutang saat ini</th></tr></thead><tbody><tr v-for="invoice in result.invoices" :key="invoice.id" class="border-t border-slate-200"><td class="p-3"><input v-model="returned" :value="invoice.id" type="checkbox" :aria-label="'Nota kembali '+invoice.no_faktur" :disabled="busy||!mayWrite||!['DIKEMBALIKAN','DITUTUP'].includes(result.status)||result.custody_complete"></td><td>{{invoice.no_faktur}}</td><td>{{invoice.nama_customer}}</td><td>{{money(invoice.outstanding)}}</td></tr></tbody></table></div>
        <template v-if="['DIKEMBALIKAN','DITUTUP'].includes(result.status)&&!result.custody_complete&&mayWrite"><label class="block text-sm">Catatan rekonsiliasi<textarea v-model="note" class="input mt-2 w-full" maxlength="2000" rows="2" /></label><button class="button-primary" :disabled="busy||!note.trim()" @click="reconcile">Simpan Rekonsiliasi</button></template>
        <p v-else class="rounded-xl bg-slate-100 p-3 text-sm">{{result.custody_complete?'Rekonsiliasi nota sudah selesai.':'Rekonsiliasi tersedia setelah LPH dikembalikan sales.'}}</p>
        <section aria-label="Nota hilang dan surat kehilangan" class="space-y-3"><h3 class="font-semibold">Nota Hilang &amp; Surat Kehilangan</h3><p v-if="!result.cases.length" class="text-sm text-slate-500">Tidak ada laporan nota hilang pada LPH ini.</p>
          <article v-for="row in result.cases" :key="row.id" class="rounded-xl border border-slate-200 p-4"><div class="flex flex-wrap justify-between gap-2"><strong>{{row.snapshot.no_faktur}} · {{stateText(row.state)}}</strong><span>{{money(row.amount)}}</span></div><p class="text-sm text-slate-500">{{row.snapshot.nama_customer}} · Nilai sisa saat dilaporkan</p>
            <button v-if="mayWrite&&['MISSING','REJECTED'].includes(row.state)||mayApprove&&row.state==='SUBMITTED'" class="button-secondary mt-3" :disabled="busy" @click="edit(row)">{{row.state==='SUBMITTED'?'Periksa Surat':'Tindak Lanjut'}}</button>
            <div v-for="letter in result.letters.filter(l=>l.case_id===row.id)" :key="letter.id" class="mt-3 rounded-lg bg-slate-100 p-3 text-sm"><p>{{letter.number}} · {{stateText(letter.state)}} · {{letter.explanation}}</p><p v-if="letter.decision_note">Keputusan: {{letter.decision_note}}</p><div class="mt-2 flex gap-2"><button class="button-secondary" @click="print(letter,row)">Cetak Surat / PDF</button><button v-if="letter.has_attachment" class="button-secondary" @click="download(letter)">Unduh Lampiran</button></div></div>
            <div v-if="activeCase?.id===row.id" class="mt-4 space-y-3 border-t border-slate-200 pt-4">
              <template v-if="['MISSING','REJECTED'].includes(row.state)"><label class="block text-sm">Tindak lanjut<select v-model="kind" class="input mt-2 w-full"><option value="LOSS_LETTER">Surat Kehilangan</option><option value="RESPONSIBILITY">Pernyataan Tanggung Jawab Sales</option></select></label><p v-if="kind==='RESPONSIBILITY'" class="text-sm text-slate-500">Mencatat pernyataan untuk diperiksa. Pembebanan/piutang sales mengikuti proses pembukuan yang berlaku.</p><label class="block text-sm">Keterangan kejadian<textarea v-model="explanation" class="input mt-2 w-full" rows="3" maxlength="3000" /></label><label class="block text-sm">Lampiran PDF/gambar (opsional, maks. 1 MB)<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" @change="upload"></label><button class="button-primary" :disabled="busy||!explanation.trim()" @click="submit">Ajukan Surat</button></template>
              <template v-else-if="row.state==='SUBMITTED'"><p class="text-sm">{{latest(row)?.explanation}}</p><label class="block text-sm">Catatan keputusan<textarea v-model="decisionNote" class="input mt-2 w-full" rows="2" maxlength="2000" /></label><div class="flex gap-2"><button class="button-primary" :disabled="busy||!decisionNote.trim()||latest(row)?.submitted_by===userId" @click="decide('APPROVED')">Setujui Surat</button><button class="button-secondary" :disabled="busy||!decisionNote.trim()||latest(row)?.submitted_by===userId" @click="decide('REJECTED')">Kembalikan untuk Revisi</button></div><p v-if="latest(row)?.submitted_by===userId" class="text-sm text-slate-500">Persetujuan memerlukan pemeriksa lain.</p></template>
            </div>
          </article>
        </section>
        <details class="rounded-xl border border-slate-200 p-4"><summary>Riwayat Pemeriksaan ({{result.history.length}})</summary><ol class="mt-3 space-y-2 text-sm"><li v-for="event in result.history" :key="event.id">{{event.created_at}} · {{event.action}} · Pengguna #{{event.actor_id}}<p>{{event.details.note}}</p></li></ol></details>
      </template>
    </div>
  </AppModal>
</template>

<style scoped>
.button-primary,.button-secondary{border-radius:9px;padding:9px 14px;font-size:13px;font-weight:600;border:1px solid #cbd5e1;min-height:38px}.button-primary{background:#4f46e5;color:white;border-color:#4f46e5}.button-secondary{background:transparent}.button-primary:disabled,.button-secondary:disabled{opacity:.5;cursor:not-allowed}.input{border:1px solid #cbd5e1;border-radius:8px;padding:9px}th,td{padding:10px;vertical-align:top}:global(.dark) .input{background:#111827;color:#e2e8f0}:global(.dark) .bg-slate-100{background:#172033}:global(.dark) .text-slate-500{color:#94a3b8}:global(.dark) .border-slate-200{border-color:#334155}
</style>
