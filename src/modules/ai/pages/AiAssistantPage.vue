<script setup>
import { computed,nextTick,onBeforeUnmount,onDeactivated,onMounted,reactive,ref } from 'vue';
import PageHeader from '@/shared/components/PageHeader.vue';
import AppSelect2 from '@/shared/components/AppSelect2.vue';
import AgentMessage from '../components/AgentMessage.vue';
import AgentAuditWorkspace from '../components/AgentAuditWorkspace.vue';
import { getAgentBootstrap,getAgentConversations,createAgentConversation,getAgentConversation,sendAgentMessage,cancelAgentConversation,getAuditBootstrap } from '@/api/ai';
import { normalizeError } from '@/utils/api';
import '../agent.css';

const workspaceMode=ref('chat'),auditBootstrap=ref(null),auditError=ref('');
const bootstrap=ref(null),conversations=ref([]),current=ref(null),messages=ref([]),question=ref(''),loading=ref(true),busy=ref(false),error=ref('');
const historyOpen=ref(false),filtersOpen=ref(false),search=ref(''),feed=ref(null),composer=ref(null),engine=ref('');
let controller=null;
const filters=reactive({id_perusahaan:'',id_cabang:'',id_principal:'',date_from:'',date_to:''});
const principals=computed(()=>(bootstrap.value?.principals||[]).filter(p=>!filters.id_perusahaan||String(p.id_perusahaan)===String(filters.id_perusahaan)));
const visibleConversations=computed(()=>conversations.value.filter(c=>c.title.toLowerCase().includes(search.value.toLowerCase())));
const examples=[{title:'Penjualan & order',text:'Tampilkan penjualan per principal pada periode ini. Bedakan dari nilai pesanan yang belum terkirim.'},{title:'Stok & gudang',text:'Periksa produk yang saldo rak WMS-nya berbeda dari saldo gudang. Jelaskan sumber perbedaannya.'},{title:'Pembayaran & CN',text:'Telusuri pembayaran dan pemakaian CN yang masih perlu diperiksa pada periode ini.'},{title:'Canvas',text:'Tampilkan pembayaran Canvas yang belum masuk setoran, pisahkan dari tagihan yang belum dibayar.'}];
const scopeLabel=computed(()=>{
 const s=current.value?.scope;if(!s)return 'Tentukan cakupan lewat filter sebelum mulai percakapan.';
 const company=(bootstrap.value?.companies||[]).filter(x=>s.companies.includes(x.id)).map(x=>x.kode||x.nama).join(', ');
 const branch=(bootstrap.value?.branches||[]).filter(x=>s.branches.includes(x.id)).map(x=>x.kode||x.nama).join(', ');
 return `${company} · ${branch} · ${s.date_from} — ${s.date_to}`;
});
function dateLabel(value){return value?new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short'}).format(new Date(value)):'';}
async function scrollBottom(){await nextTick();if(feed.value)feed.value.scrollTop=feed.value.scrollHeight;}
async function history(){const r=await getAgentConversations();conversations.value=r.data.data||[];}
async function load(){loading.value=true;error.value='';try{const r=await getAgentBootstrap();bootstrap.value=r.data;filters.date_from=r.data.date_from;filters.date_to=r.data.date_to;await history();}catch(e){error.value=normalizeError(e,'AI Agent belum bisa dimuat.');}finally{loading.value=false;}await loadAudit();}
async function loadAudit(){auditError.value='';try{const r=await getAuditBootstrap();auditBootstrap.value=r.data.data;}catch(e){auditError.value=normalizeError(e,'Modul audit belum dapat dimuat. Percakapan tetap dapat digunakan.');}}
function newChat(){if(busy.value)return;current.value=null;messages.value=[];question.value='';error.value='';engine.value='';historyOpen.value=false;nextTick(()=>composer.value?.focus());}
async function openConversation(item){if(busy.value)return;loading.value=true;error.value='';try{const r=await getAgentConversation(item.id);current.value=r.data.data;messages.value=r.data.data.messages;historyOpen.value=false;await scrollBottom();}catch(e){error.value=normalizeError(e,'Percakapan belum bisa dimuat.');}finally{loading.value=false;}}
async function stop(){if(!busy.value)return;try{if(current.value)await cancelAgentConversation(current.value.id);}catch{}controller?.abort();}
async function submit(text){
 const content=String(text||question.value).trim();if(!content||busy.value||loading.value||!bootstrap.value)return;
 busy.value=true;error.value='';question.value='';engine.value='';controller=new AbortController();let assistant;
 try{
  if(!current.value){const r=await createAgentConversation({...filters});current.value=r.data.data;}
  if(current.value.title==='Percakapan baru')current.value.title=content.slice(0,120);
  messages.value.push({id:`user-${Date.now()}`,role:'user',content});
  assistant=reactive({id:`assistant-${Date.now()}`,role:'assistant',content:'',working:true,progress:'Menyiapkan pencarian…',result:{trace:[]}});messages.value.push(assistant);await scrollBottom();
  await sendAgentMessage(current.value.id,content,event=>{
   if(event.type==='progress'||event.type==='started')assistant.progress=event.label;
   if(event.type==='engine')engine.value=event.provider==='ollama'?'Model lokal':event.provider==='openai'?'Model AI':'';
   if(event.type==='tool_started'){assistant.result.trace.push(event.tool);assistant.progress=event.tool.label;}
   if(event.type==='tool_finished'){const at=assistant.result.trace.findIndex(t=>t.id===event.tool.id);if(at>=0)assistant.result.trace[at]=event.tool;else assistant.result.trace.push(event.tool);assistant.progress='Meninjau hasil pembacaan…';}
   if(event.type==='completed'||event.type==='failed'){Object.assign(assistant,event.message,{working:false});}
   scrollBottom();
  },controller.signal);
 }catch(e){
  const cancelled=e.code==='ERR_CANCELED'||e.name==='AbortError';
  if(assistant){assistant.working=false;assistant.content=cancelled?'Pencarian dihentikan.':normalizeError(e,e.message||'Pencarian belum dapat diselesaikan.');assistant.result.state=cancelled?'CANCELLED':'FAILED';}
  else error.value=normalizeError(e,'Percakapan belum bisa dibuat.');
 }finally{busy.value=false;controller=null;try{await history();}catch{}await scrollBottom();}
}
function enter(event){if(event.key==='Enter' && !event.shiftKey && !event.isComposing){event.preventDefault();submit();}}
function companyChanged(){if(!principals.value.some(p=>String(p.id)===String(filters.id_principal)))filters.id_principal='';}
onMounted(load);onDeactivated(stop);onBeforeUnmount(stop);
</script>

<template>
 <div class="agent-ui space-y-5">
  <PageHeader title="Budimas Agent" description="Tanyakan, telusuri, dan pahami data ERP dalam satu percakapan.">
   <button class="btn-secondary" :disabled="busy||loading" @click="load">Muat ulang</button>
  </PageHeader>
  <p v-if="error" role="alert" class="agent-alert">{{error}}</p>
  <nav class="agent-mode-tabs" aria-label="Mode Budimas Agent"><button :class="{active:workspaceMode==='chat'}" :aria-pressed="workspaceMode==='chat'" :disabled="busy" @click="workspaceMode='chat'">Percakapan</button><button :class="{active:workspaceMode==='audit'}" :aria-pressed="workspaceMode==='audit'" :disabled="busy" @click="workspaceMode='audit'">Audit &amp; Bug Hunter</button></nav>
  <template v-if="workspaceMode==='audit'">
   <section class="agent-filters agent-audit-scope" aria-label="Cakupan audit data"><div class="agent-filter-heading"><h3>Cakupan audit data</h3><p>Pilih periode dan cakupan yang ingin diperiksa. Audit kode hanya tersedia bagi admin/IT yang berwenang.</p></div><div class="agent-filter-grid">
    <label><span class="field-label">Perusahaan</span><AppSelect2 v-model="filters.id_perusahaan" aria-label="Perusahaan audit" @update:model-value="companyChanged"><option value="">Semua perusahaan yang diizinkan</option><option v-for="item in bootstrap?.companies||[]" :key="item.id" :value="item.id">{{item.kode}} · {{item.nama}}</option></AppSelect2></label>
    <label><span class="field-label">Cabang</span><AppSelect2 v-model="filters.id_cabang" aria-label="Cabang audit"><option value="">Semua cabang yang diizinkan</option><option v-for="item in bootstrap?.branches||[]" :key="item.id" :value="item.id">{{item.kode}} · {{item.nama}}</option></AppSelect2></label>
    <label><span class="field-label">Principal</span><AppSelect2 v-model="filters.id_principal" aria-label="Principal audit"><option value="">Semua principal yang diizinkan</option><option v-for="item in principals" :key="item.id" :value="item.id">{{item.kode}} · {{item.nama}}</option></AppSelect2></label>
    <label><span class="field-label">Dari Tanggal</span><input v-model="filters.date_from" aria-label="Dari tanggal audit" class="field-control" type="date"></label><label><span class="field-label">Sampai Tanggal</span><input v-model="filters.date_to" aria-label="Sampai tanggal audit" class="field-control" type="date" :min="filters.date_from"></label>
   </div></section>
   <p v-if="auditError" class="agent-alert" role="alert">{{auditError}} <button class="agent-text-button" @click="loadAudit">Coba lagi</button></p>
   <AgentAuditWorkspace v-if="auditBootstrap" :bootstrap="auditBootstrap" :scope="filters"/>
   <p v-else-if="!auditError" role="status">Memuat pemeriksaan…</p>
  </template>
  <template v-else>
  <p v-if="bootstrap?.sqlserver?.available" class="agent-result-note">SQL Server: {{bootstrap.sqlserver.source_count}} sumber BMM/TMP tersedia untuk pembacaan. Sebutkan perusahaan dan cabang pada pertanyaan.</p>
  <div class="agent-mobile-actions"><button class="btn-secondary" :disabled="busy" @click="historyOpen=!historyOpen">Riwayat percakapan</button><button class="btn-primary" :disabled="busy" @click="newChat">+ Percakapan baru</button></div>
  <div class="agent-workspace">
   <section :class="['agent-history',{'agent-history-open':historyOpen}]" aria-label="Riwayat percakapan">
    <button class="btn-primary agent-new" :disabled="busy" @click="newChat"><span>+</span> Percakapan baru</button>
    <h2>Riwayat Percakapan</h2><label class="sr-only" for="agent-history-search">Cari percakapan</label><input id="agent-history-search" v-model="search" class="field-control" placeholder="Cari percakapan…" type="search">
    <div class="agent-history-list"><button v-for="item in visibleConversations" :key="item.id" :class="['agent-history-item',{'is-active':current?.id===item.id}]" :disabled="busy||loading" @click="openConversation(item)"><span>{{item.title}}</span><small>{{dateLabel(item.updated_at)}}</small></button><p v-if="!visibleConversations.length" class="agent-empty-history">{{search?'Tidak ada percakapan yang cocok.':'Percakapan Anda akan tersimpan di sini.'}}</p></div>
    <div class="agent-history-footer"><span class="agent-shield">✓</span><p><strong>Akses baca saja</strong><span>Data mengikuti hak akses akun Anda.</span></p></div>
   </section>
   <section class="agent-chat" aria-label="Percakapan Budimas Agent">
    <header class="agent-chat-header"><div><h2>{{current?.title && current.title!=='Percakapan baru'?current.title:'Ruang kerja AI'}}</h2><p>{{scopeLabel}}</p></div><div class="agent-chat-header-actions"><span class="agent-read-badge">Baca saja</span><button class="btn-secondary" :disabled="busy" @click="filtersOpen=!filtersOpen">{{filtersOpen?'Tutup filter':'Filter data'}}</button></div></header>
    <section v-if="filtersOpen" class="agent-filters" aria-label="Filter data percakapan">
     <div class="agent-filter-heading"><div><h3>Cakupan percakapan baru</h3><p v-if="current">Filter percakapan aktif tetap tersimpan. Mulai percakapan baru untuk memakai filter berikut.</p><p v-else>Pilih cakupan data. Kosong berarti seluruh data yang diizinkan untuk akun Anda.</p></div></div>
     <div class="agent-filter-grid">
      <label><span class="field-label">Perusahaan</span><AppSelect2 v-model="filters.id_perusahaan" aria-label="Perusahaan" :disabled="busy" @update:model-value="companyChanged"><option value="">Semua perusahaan yang diizinkan</option><option v-for="item in bootstrap?.companies||[]" :key="item.id" :value="item.id">{{item.kode}} · {{item.nama}}</option></AppSelect2></label>
      <label><span class="field-label">Cabang</span><AppSelect2 v-model="filters.id_cabang" aria-label="Cabang" :disabled="busy"><option value="">Semua cabang yang diizinkan</option><option v-for="item in bootstrap?.branches||[]" :key="item.id" :value="item.id">{{item.kode}} · {{item.nama}}</option></AppSelect2></label>
      <label><span class="field-label">Principal</span><AppSelect2 v-model="filters.id_principal" aria-label="Principal" :disabled="busy"><option value="">Semua principal yang diizinkan</option><option v-for="item in principals" :key="item.id" :value="item.id">{{item.kode}} · {{item.nama}}</option></AppSelect2></label>
      <label><span class="field-label">Dari Tanggal</span><input v-model="filters.date_from" class="field-control" type="date" :disabled="busy"></label><label><span class="field-label">Sampai Tanggal</span><input v-model="filters.date_to" class="field-control" type="date" :disabled="busy" :min="filters.date_from"></label>
     </div><button v-if="current" class="btn-secondary" :disabled="busy" @click="newChat">Mulai percakapan dengan filter ini</button>
    </section>
    <div ref="feed" class="agent-feed" aria-label="Pesan percakapan" :aria-busy="busy">
     <div v-if="loading && !messages.length" class="agent-loading" role="status">Memuat ruang kerja AI…</div>
     <div v-else-if="!messages.length" class="agent-welcome"><div class="agent-welcome-mark" aria-hidden="true">✦</div><span class="agent-eyebrow">BUDIMAS AGENT</span><h2>Apa yang ingin Anda telusuri?</h2><p>Saya bisa mencari sumber data, menyusun query pembacaan, dan menjelaskan hasilnya. Mulai dari pertanyaan Anda sendiri atau pilih contoh berikut.</p><div class="agent-examples"><button v-for="example in examples" :key="example.title" :disabled="busy||!bootstrap" @click="submit(example.text)"><strong>{{example.title}} <span>↗</span></strong><span>{{example.text}}</span></button></div><div class="agent-capabilities"><span>Menelusuri relasi</span><span>Membaca SQL</span><span>Menampilkan sumber</span></div></div>
     <div v-else class="agent-message-list"><AgentMessage v-for="message in messages" :key="message.id" :message="message"/></div>
    </div>
    <form class="agent-composer" aria-label="Kirim pertanyaan" @submit.prevent="submit()"><label class="sr-only" for="agent-question">Pertanyaan untuk Budimas Agent</label><textarea id="agent-question" ref="composer" v-model="question" rows="2" maxlength="4000" placeholder="Tanyakan data, dokumen, atau kendala yang ingin ditelusuri…" :disabled="busy||loading||!bootstrap" @keydown="enter"/><div class="agent-composer-bottom"><span>{{busy?'Pencarian sedang berjalan…':engine||`${bootstrap?.dataset_count||0} dataset sesuai hak akses`}}</span><button v-if="busy" type="button" class="btn-secondary" @click="stop">Hentikan</button><button v-else type="submit" class="btn-primary" :disabled="!question.trim()||loading||!bootstrap">Kirim <span aria-hidden="true">↑</span></button></div><p class="agent-composer-note">Periksa sumber sebelum mengambil keputusan. Agen tidak dapat mengubah data, stok, atau jurnal.</p></form>
   </section>
  </div>
  </template>
 </div>
</template>
