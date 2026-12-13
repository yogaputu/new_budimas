<script setup>
import { computed,ref } from 'vue';
const props=defineProps({message:{type:Object,required:true}});
const copied=ref(false);
const tools=computed(()=>props.message.result?.trace||[]);
const queries=computed(()=>tools.value.filter(t=>t.status==='success' && ['query_database','query_sqlserver'].includes(t.name)));
const links={sales_order:'/sales-order',faktur:'/sales-order/invoices',retur_request:'/sales-order/retur-tracking',credit_note:'/finance/credit-note',stok:'/stock-opname/report',inventory_ledger:'/finance/valued-stock-card',wms_stock_rak:'/wms/penempatan',wms_pallet_detail:'/wms/master-pallet',wms_quarantine:'/wms',stock_opname:'/stock-opname',wms_stock_opname_count:'/stock-opname',purchase_order:'/purchase/orders',purchase_transaksi:'/purchase/receipts',purchase_tagihan:'/purchase/bills',finance_receipt:'/finance/receipt-workflow',finance_fund_source:'/finance/receipt-cash',jurnal:'/finance/journal',jurnal_detail:'/finance/journal',coa:'/finance/coa',canvas_request:'/sales-canvas/requests',canvas_order:'/sales-canvas/orders',canvas_deposit:'/sales-canvas/deposits',canvas_stock_return:'/sales-canvas/returns',finance_program_document:'/purchase/principal-claims'};
function cell(value){if(value===null||value===undefined)return '—';return typeof value==='object'?JSON.stringify(value):String(value);}
async function copy(){try{await navigator.clipboard.writeText(props.message.content);copied.value=true;setTimeout(()=>copied.value=false,1600);}catch{copied.value=false;}}
function csv(result){const escape=value=>{let s=value==null?'':cell(value);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};const text='\ufeff'+[result.columns,...result.rows.map(r=>result.columns.map(c=>r[c]))].map(row=>row.map(escape).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='budimas-hasil-ai.csv';a.click();URL.revokeObjectURL(url);}
</script>
<template>
  <article :class="['agent-message',message.role==='user'?'agent-message-user':'agent-message-assistant']" :aria-label="message.role==='user'?'Pertanyaan Anda':'Jawaban Budimas Agent'">
    <div class="agent-message-label"><span class="agent-message-mark">{{message.role==='user'?'Anda':'✦'}}</span><strong>{{message.role==='user'?'':'Budimas Agent'}}</strong><span v-if="message.working" class="agent-working-dot" aria-hidden="true" /></div>
    <p v-if="message.content" class="agent-message-content">{{message.content}}</p>
    <p v-if="message.working" class="agent-progress" role="status">{{message.progress||'Menyiapkan pencarian…'}}</p>
    <p v-if="message.result?.state==='FAILED'" class="agent-result-note">Pencarian belum selesai. Anda dapat mencoba kembali dengan pertanyaan yang lebih spesifik.</p>
    <details v-if="tools.length" class="agent-trace">
      <summary>Lihat proses pencarian <span>{{tools.length}} langkah</span></summary>
      <ol><li v-for="tool in tools" :key="tool.id"><span :class="['agent-step-dot',tool.status]"/><div><p>{{tool.label}}</p><small>{{tool.error||tool.summary||(tool.result?.row_count!=null?`${tool.result.row_count} baris · ${tool.result.duration_ms} ms`:'Memproses…')}}</small></div></li></ol>
    </details>
    <section v-for="(query,index) in queries" :key="query.id" class="agent-result" :aria-label="`Hasil pembacaan ${index+1}`">
      <div class="agent-result-heading"><div><strong>{{query.purpose||'Hasil pembacaan data'}}</strong><p>{{query.result.row_count}} baris{{query.result.truncated?' · hasil dibatasi':''}}</p></div><button type="button" class="btn-secondary" @click="csv(query.result)">Unduh CSV</button></div>
      <div class="agent-table-scroll"><table><thead><tr><th v-for="column in query.result.columns" :key="column">{{column.replaceAll('_',' ')}}</th></tr></thead><tbody><tr v-for="(row,rowIndex) in query.result.rows" :key="rowIndex"><td v-for="column in query.result.columns" :key="column">{{cell(row[column])}}</td></tr><tr v-if="!query.result.rows.length"><td :colspan="query.result.columns.length" class="agent-table-empty">Tidak ada baris yang cocok dengan pencarian ini.</td></tr></tbody></table></div>
      <p v-if="query.result.truncated" class="agent-result-note">Yang ditampilkan adalah hasil terbatas. Total keseluruhan perlu dibaca dengan query agregasi.</p>
      <p v-if="query.result.partial" class="agent-result-note">Hasil belum lengkap. Sumber gagal dibaca: {{query.result.failed_sources.map(s=>s.source).join(', ')}}.</p>
      <div class="agent-sources"><span>Sumber:</span><template v-for="source in query.result.sources" :key="source"><RouterLink v-if="links[source]" :to="links[source]">{{source.replaceAll('_',' ')}} ↗</RouterLink><span v-else class="agent-source-name">{{source.replaceAll('_',' ')}}</span></template></div>
      <details class="agent-sql"><summary>Lihat SQL pembacaan</summary><pre><code>{{query.result.sql}}</code></pre></details>
    </section>
    <div v-if="message.role==='assistant' && !message.working && message.content" class="agent-message-actions"><span v-if="queries.length">Dibaca dari sumber tercantum · akses baca saja</span><button type="button" class="agent-text-button" @click="copy">{{copied?'Tersalin':'Salin jawaban'}}</button></div>
  </article>
</template>
