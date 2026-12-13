<script setup>
import { computed, ref, watch } from 'vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppSelect2 from '@/shared/components/AppSelect2.vue';
import { financeRevision as api } from '@/api/financeRevision';
import { normalizeError } from '@/utils/api';
import { rupiah } from '@/api/principalClaims';

const props = defineProps({ modelValue: { type: Object, required: true }, scope: { type: Object, required: true }, lockedCustomers: Boolean });
const emit = defineEmits(['update:modelValue', 'totals','uploading']);
const customers = ref([]), products = ref([]), taxes = ref([]), busy = ref(false), error = ref('');
let version = 0;
const uploading=ref({});const uploadVersions={};
watch(uploading,value=>emit('uploading',Object.values(value).some(Boolean)),{deep:true});
const selectedAttachment=kind=>(props.modelValue.attachments||[]).find(a=>a.kind===kind);
function removeAttachment(kind){uploadVersions[kind]=(uploadVersions[kind]||0)+1;uploading.value={...uploading.value,[kind]:false};patch({attachments:(props.modelValue.attachments||[]).filter(a=>a.kind!==kind)});}
const attachments = [['AGREEMENT','File Perjanjian'],['DISPLAY','Foto Display'],['PROGRAM','File Program'],['RECEIPT','File Kwitansi'],['TAX_INVOICE','Faktur Pajak'],['WITHHOLDING','Bukti Potong'],['OTHER','File Lainnya']];
const rows = computed(() => props.modelValue.recipients || []);
const ids = computed(() => rows.value.map(r => String(r.id_customer)));
const customerOptions = computed(() => customers.value.map(c => ({ value: String(c.id), label: `${c.kode || c.id} · ${c.nama}` })));
const productOptions = computed(() => products.value.map(p => ({ value: String(p.id), label: `${p.kode_sku || p.id} · ${p.nama}` })));
const taxChoices = group => taxes.value.filter(t => t.tax_group === group);
const taxAmount = (row, group) => Math.round(Number(row.dpp || 0) * Number(taxes.value.find(t => String(t.id) === String(row[group.toLowerCase() + '_tax_id']))?.persentase || 0)) / 100;
const totals = computed(() => rows.value.reduce((n,r) => { const ppn = taxAmount(r,'PPN'), pph = taxAmount(r,'PPH'); return {dpp:n.dpp+Number(r.dpp||0), ppn:n.ppn+ppn, pph:n.pph+pph, nominal:n.nominal+Number(r.dpp||0)+ppn-pph}; }, {dpp:0,ppn:0,pph:0,nominal:0}));
watch(totals, value => emit('totals', value), { immediate: true });
function patch(values) { emit('update:modelValue', { ...props.modelValue, ...values }); }
function changeCustomers(selected) {
  patch({ recipients: selected.map(id => rows.value.find(r => String(r.id_customer) === String(id)) || { id_customer: Number(id), dpp:'', ppn_tax_id:'', pph_tax_id:'', customer:customers.value.find(c => String(c.id)===String(id)) }) });
}
function updateRow(id, field, value) { patch({recipients:rows.value.map(r => r.id_customer===id ? {...r,[field]:value} : r)}); }
function merge(old, fresh) { const m=new Map(old.map(r=>[r.id,r])); fresh.forEach(r=>m.set(r.id,r)); return [...m.values()]; }
async function load(search='') {
  const current = ++version;
  if (!Object.values(props.scope).every(Boolean)) { customers.value=[];products.value=[];taxes.value=[];return; }
  busy.value=true;error.value='';
  try {
    const result=await api.detailOptions({...props.scope,search,on:props.modelValue.period_start});
    if(current!==version)return;
    customers.value=merge(rows.value.map(r=>r.customer).filter(Boolean), result.customers);
    products.value=merge(products.value.filter(p=>(props.modelValue.product_ids||[]).map(String).includes(String(p.id))),result.products);
    taxes.value=result.taxes;
  } catch(e) { if(current===version)error.value=normalizeError(e); }
  finally {if(current===version)busy.value=false;}
}
async function upload(event,kind) {
  const file=event.target.files?.[0]; error.value='';
  if(!file)return;
  if(file.size>5242880||!/\.(pdf|png|jpe?g|webp|docx?|xlsx?|csv|txt|zip)$/i.test(file.name)){error.value='Lampiran maksimal 5 MB: PDF, gambar, Word, Excel, CSV/TXT, atau ZIP.';event.target.value='';return;}
  const current=uploadVersions[kind]=(uploadVersions[kind]||0)+1;uploading.value={...uploading.value,[kind]:true};
  try {
    const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
    if(current!==uploadVersions[kind])return;
    patch({attachments:[...(props.modelValue.attachments||[]).filter(a=>a.kind!==kind),{kind,file:{name:file.name,base64},size:file.size}]});
  } catch {error.value='Lampiran belum dapat dibaca.';}
  finally{if(current===uploadVersions[kind])uploading.value={...uploading.value,[kind]:false};event.target.value='';}
}
watch(() => [JSON.stringify(props.scope),props.modelValue.period_start], () => {products.value=[];load();}, {immediate:true});
</script>

<template>
  <section class="space-y-4 md:col-span-2" aria-label="Customer dan perhitungan pajak">
    <p v-if="error" role="alert" class="workflow-notice workflow-notice-error">{{error}}</p>
    <AppSearchSelect v-if="!lockedCustomers" :model-value="ids" :options="customerOptions" multiple remote-search :loading="busy" :disabled="!Object.values(scope).every(Boolean)" label="Nama Outlet Penerima" placeholder="Cari kode / nama customer, dapat memilih lebih dari satu" @search="load" @update:model-value="changeCustomers" />
    <div class="workflow-table-wrap overflow-x-auto">
      <table class="workflow-table min-w-[760px]">
        <thead><tr><th>Customer</th><th>DPP</th><th>PPN</th><th>PPH</th><th class="text-right">Diterima customer</th></tr></thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id_customer">
            <td>{{row.customer?.nama || customers.find(c=>c.id===row.id_customer)?.nama || row.id_customer}}<small class="block">{{row.customer?.kode}}</small></td>
            <td><input :value="row.dpp" :readonly="lockedCustomers" type="number" min="0.01" step="0.01" required class="workflow-input min-w-32" :aria-label="'DPP customer '+row.id_customer" @input="updateRow(row.id_customer,'dpp',$event.target.value)"></td>
            <td><AppSelect2 :model-value="row.ppn_tax_id" :aria-label="'PPN customer '+row.id_customer" @update:model-value="updateRow(row.id_customer,'ppn_tax_id',$event)"><option value="">Tanpa PPN</option><option v-for="tax in taxChoices('PPN')" :key="tax.id" :value="tax.id">{{tax.text}}</option></AppSelect2><small>{{rupiah(taxAmount(row,'PPN'))}}</small></td>
            <td><AppSelect2 :model-value="row.pph_tax_id" :aria-label="'PPH customer '+row.id_customer" @update:model-value="updateRow(row.id_customer,'pph_tax_id',$event)"><option value="">Tanpa PPH</option><option v-for="tax in taxChoices('PPH')" :key="tax.id" :value="tax.id">{{tax.text}}</option></AppSelect2><small>{{rupiah(taxAmount(row,'PPH'))}}</small></td>
            <td class="text-right tabular-nums">{{rupiah(Number(row.dpp||0)+taxAmount(row,'PPN')-taxAmount(row,'PPH'))}}</td>
          </tr>
          <tr v-if="!rows.length"><td colspan="5" class="text-center py-8">Pilih customer untuk mengisi rincian DPP dan pajak.</td></tr>
        </tbody>
        <tfoot><tr><th>Total</th><th>{{rupiah(totals.dpp)}}</th><th>{{rupiah(totals.ppn)}}</th><th>{{rupiah(totals.pph)}}</th><th class="text-right">{{rupiah(totals.nominal)}}</th></tr></tfoot>
      </table>
    </div>
    <AppSearchSelect :model-value="modelValue.product_ids||[]" :options="productOptions" multiple remote-search :loading="busy" label="Produk (opsional)" placeholder="Cari produk principal" @search="load" @update:model-value="patch({product_ids:$event})" />
    <section class="program-attachments" aria-label="Lampiran pendukung">
      <div class="flex flex-wrap items-start justify-between gap-2"><div><h3>Lampiran pendukung <span class="text-sm font-normal">(opsional)</span></h3><p class="workflow-caption">PDF, gambar, Word, Excel, CSV/TXT, atau ZIP · maksimal 5 MB per file.</p></div><span class="canvas-badge">{{(modelValue.attachments||[]).length}} / {{attachments.length}} file</span></div>
      <div class="mt-4 grid gap-3 md:grid-cols-2">
        <div v-for="[kind,label] in attachments" :key="kind" class="program-attachment-card" :class="{'has-file':selectedAttachment(kind)}">
          <div class="min-w-0"><h4 class="font-medium">{{label}}</h4><p class="text-xs mt-1 break-all" :role="uploading[kind]?'status':undefined">{{uploading[kind]?'Membaca file…':selectedAttachment(kind)?.file?.name||'Belum ada file dipilih'}}</p><small v-if="selectedAttachment(kind)?.size">{{(selectedAttachment(kind).size/1024).toLocaleString('id-ID',{maximumFractionDigits:0})}} KB</small></div>
          <div class="flex items-center gap-2"><label class="workflow-btn cursor-pointer relative">{{selectedAttachment(kind)?'Ganti':'Pilih file'}}<input type="file" class="sr-only" :aria-label="label" :disabled="uploading[kind]" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip" @change="upload($event,kind)"></label><button v-if="selectedAttachment(kind)" type="button" class="workflow-btn" :aria-label="'Hapus '+label" @click="removeAttachment(kind)">Hapus</button></div>
        </div>
      </div>
    </section>
  </section>
</template>

<style scoped>
.program-attachments{border-top:1px solid var(--canvas-border);padding-top:1.25rem}
.program-attachment-card{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:1rem;border:1px solid var(--canvas-border);border-radius:1rem;padding:1rem;background:var(--canvas-surface)}
.program-attachment-card.has-file{border-color:#3b82f680;background:var(--canvas-subtle)}
.program-attachment-card:focus-within{outline:2px solid #3b82f6;outline-offset:2px}
.program-attachment-card p,.program-attachment-card small{color:var(--canvas-muted)}
</style>
