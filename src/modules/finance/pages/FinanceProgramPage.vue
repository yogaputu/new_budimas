<script setup>
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';
const loadRefresh = useActiveListRefresh(load, { scope: () => [scope, filters, page, promoSourcesTab], enabled: () => !busy.value && !formOpen.value });

import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { financeRevision as api } from "@/api/financeRevision";
import { principalClaims, claimStatus, rupiah } from "@/api/principalClaims";
import { getCompanies, getBranches, getPrincipals } from "@/api/master";
import { normalizeError, normalizeList, unwrapResponse } from "@/utils/api";
import { toLocalDateInputValue } from "@/utils/date";
import { useAuthStore } from "@/stores/auth";
import AppSelect2 from "@/shared/components/AppSelect2.vue";
import AppModal from "@/shared/components/AppModal.vue";
import PageHeader from "@/shared/components/PageHeader.vue";
import ProgramRecipientEditor from '../components/ProgramRecipientEditor.vue';
import PrincipalClaimDetail from "@/modules/purchase/components/PrincipalClaimDetail.vue";
import ProgramBusinessScope from "../components/ProgramBusinessScope.vue";
import { canProgramAction } from "../utils/programPermissions";
import { programViewMode, promoClaimView, canPromoClaimAction, filterPromoDocuments, filterPromoSources } from '../utils/promoClaimViews';
import CanvasFilterPanel from "@/modules/sales-canvas/components/CanvasFilterPanel.vue";
import CanvasSummaryCards from "@/modules/sales-canvas/components/CanvasSummaryCards.vue";
import "@/modules/sales-canvas/canvasPresentation.css";
import "../financeProgram.css";
const props = defineProps({ kind: { type: String, required: true }, viewMode: {type:String,default:'list'} }), auth = useAuthStore();
const route = useRoute(), router = useRouter();
const pageMode = computed(() => programViewMode(props.kind,props.viewMode));
const promoSubmission = computed(() => props.kind==='promo'&&pageMode.value==='submission');
const promoApproval = computed(() => props.kind === 'promo' && pageMode.value === 'approval');
const kasbonApproval = computed(() => props.kind === 'kasbon' && pageMode.value === 'approval');
const promoSourcesTab = computed(() => promoSubmission.value && route.query.tab !== 'pengajuan');
const title = computed(() => props.kind==='promo' ? promoClaimView(pageMode.value).title : props.kind === "kasbon" ? (kasbonApproval.value ? "Approval Kasbon" : "Kasbon Klaim") : "Klaim Principal");
const description = computed(() => props.kind==='promo' ? promoClaimView(pageMode.value).description : claimsMode.value
  ? 'Pengajuan dan pelunasan klaim principal.'
  : kasbonApproval.value ? 'Tinjau pengajuan dan catat keputusan.' : 'Buat pengajuan dan pantau status kasbon klaim.');
const companies = ref([]), branches = ref([]), principals = ref([]), rows = ref([]), sources = ref([]), detail = ref(null), settings = ref([]);
const busy = ref(false), error = ref(""), success = ref(""), formOpen = ref(false), disbursementOpen = ref(false), settleOpen = ref(false), page = ref(1), total = ref(0);
const options = reactive({ coas: [], cash_accounts: [], funds: [], claim_bank_receipts: [], claim_bank_accounts: [] });
const scope = reactive({ id_perusahaan: "", id_cabang: "", id_principal: "" });
const formScope = reactive({ id_perusahaan: "", id_cabang: "", id_principal: "" });
const filters = reactive({ status: kasbonApproval.value ? "SUBMITTED" : "", search: "", from:"", to:"" });
const attachmentsBusy=ref(false);
const sourceBusy = ref(false), promoRows=ref([]), claimTaxes=ref([]), claimSourceDetail=ref(null), receiptTaxes=ref([]);
let sourcesVersion = 0;
const form = reactive({}), decision = reactive({ approved_amount: "", note: "" }), payout = reactive({}), receipt = reactive({});
const programs = [["REFRAKSI", "Rafraksi"], ["SEWA", "Sewa"], ["LISTING", "Listing"], ["CASHBACK", "Cashback"], ["REWARD", "Reward"], ["INSENTIF_SALES", "Insentif Sales"], ["REBATE", "Rebate"], ["GAJI", "Gaji"], ["OTHERS", "Others"]];
const labels = { CLAIM_ADVANCE: "Kasbon Klaim", INCENTIVE_EXPENSE: "Biaya Insentif", CLAIM_EXPENSE: "Biaya Klaim Principal" };
const complete = computed(() => Object.values(scope).every(Boolean));
const enabled = computed(() => settings.value.some((s) => s.programs_enabled && String(s.id_perusahaan) === String(scope.id_perusahaan)));
const formComplete = computed(() => Object.values(formScope).every(Boolean));
const formEnabled = computed(() => settings.value.some((s) => s.programs_enabled && String(s.id_perusahaan) === String(formScope.id_perusahaan)));
const visibleRows = computed(() => props.kind==='promo' ? filterPromoDocuments(rows.value,pageMode.value,filters) : rows.value.filter((r) => (!filters.status || (r.status || r.state) === filters.status) && (!filters.search || [r.number, r.principal_name, r.program_name, r.note].join(" ").toLowerCase().includes(filters.search.toLowerCase()))));
const summaryCards = computed(() => promoSourcesTab.value ? [
  {label:'Total Promo All-in',value:visiblePromoRows.value.length},
  {label:'Siap diajukan',value:visiblePromoRows.value.filter(p=>Number(p.available_amount)>0).length},
  {label:'Belum ada realisasi tersedia',value:visiblePromoRows.value.filter(p=>Number(p.available_amount)<=0).length},
  {label:'Realisasi tersedia',value:rupiah(visiblePromoRows.value.reduce((n,p)=>n+Number(p.available_amount||0),0))}
] : promoApproval.value ? [
  {label:'Menunggu keputusan',value:visibleRows.value.length},
  {label:'Nominal diajukan',value:rupiah(visibleRows.value.reduce((n,r)=>n+Number(r.nominal||0),0))}
] : [
  { label: "Total pengajuan", value: visibleRows.value.length },
  { label: "Menunggu approval", value: visibleRows.value.filter((r) => ["SUBMITTED", "PENDING"].includes(r.status || r.state)).length },
  { label: "Disetujui", value: visibleRows.value.filter((r) => ["APPROVED", "FUNDED", "SETTLED"].includes(r.status || r.state)).length },
  { label: "Nilai pengajuan", value: rupiah(visibleRows.value.reduce((n, r) => n + Number(r.nominal || r.requested_amount || 0), 0)) }
]);
const cash = computed(() => options.cash_accounts);
function can(action) {
  if (props.kind === 'promo') return canPromoClaimAction(auth, pageMode.value, action);
  if (props.kind === 'kasbon') {
    if (action === 'approve' && !kasbonApproval.value) return false;
    if (action === 'create' && kasbonApproval.value) return false;
  }
  return canProgramAction(auth, props.kind, action);
}
const mayApprove = computed(() => can("approve"));
function stateLabel(row) {
  const state = row.status || row.state;
  if (props.kind !== 'claims' && state === 'SUBMITTED') return 'Menunggu approval';
  if (state === 'FUNDED') return 'Dicairkan';
  return claimStatus[state] || state;
}
const ownSubmission = computed(() => detail.value?.created_by != null && String(detail.value.created_by) === String(auth.user?.id_user ?? auth.user?.id));
const mayDisburse = computed(() => can("disburse"));
const nominal = computed(() => Number(form.dpp || 0) + Number(form.ppn || 0) - Number(form.pph || 0));
const claimsMode = computed(() => props.kind === "claims");
const offRecovery = computed(() => form.source_type === "OFF_INVOICE" && form.off_invoice_treatment === "ADVANCE_RECOVERY");
const scopeData = (value = scope) => Object.fromEntries(Object.entries(value).filter(([, v]) => v).map(([k, v]) => [k, Number(v)]));
const detailScope = () => scopeData(detail.value || scope);
async function run(fn) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  success.value = "";
  try {
    await fn();
  } catch (e) {
    error.value = normalizeError(e);
  } finally {
    busy.value = false;
  }
}
async function load(background = false) {
  background = background === true;
  const refreshIsCurrent = loadRefresh(background, []);
  if(filters.from&&filters.to&&filters.from>filters.to)throw new Error('Rentang tanggal tidak valid.');
  if (promoSourcesTab.value) {
    const data = await api.promoCandidates(scopeData());
    if (background && !refreshIsCurrent()) return;
    promoRows.value = data;
    rows.value = [];
    return;
  }
  if (claimsMode.value) {
    const r = await principalClaims.list({ ...scopeData(), page: page.value, kind: "PROGRAMS",from:filters.from||undefined,to:filters.to||undefined });
    if (background && !refreshIsCurrent()) return;
    rows.value = r.rows;
    total.value = r.total;
  } else {
    const data = await api.list(props.kind, {
      ...scopeData(),
      from: filters.from || undefined,
      to: filters.to || undefined,
      state: promoApproval.value ? 'SUBMITTED' : filters.status || undefined
    });
    if (background && !refreshIsCurrent()) return;
    rows.value = data;
  }
}
function resetFilters() {
  Object.assign(scope, { id_perusahaan: "", id_cabang: "", id_principal: "" });
  Object.assign(filters, { status: kasbonApproval.value ? "SUBMITTED" : "", search: "",from:"",to:"" });
  page.value = 1;
  run(load);
}
function newForm() {
  if(!can('create'))return;
  error.value = "";
  detail.value = null;
  Object.assign(formScope, scope);
  Object.assign(form, { recipients:[],product_ids:[],attachments:[],ppn_tax_id:"",pph_tax_id:"",promo_id:null, client_key: crypto.randomUUID(), outlet_name: "", program_number_mode: "AUTO", program_number: "", program_name: "", program_type: "REFRAKSI", period_start: toLocalDateInputValue(), period_end: toLocalDateInputValue(), dpp: "", ppn: "0", pph: "0", payment_method: "CASH", note: "", proof: null, source_type: "ON_DISCOUNT", source_document_id: "", off_invoice_treatment: null, requested_method: "CREDIT", use_ppn: false, use_pph: false });
  sources.value = [];
  formOpen.value = true;
  if (claimsMode.value) {loadSources();loadClaimTaxes();}
}
let claimTaxVersion=0;
async function loadClaimTaxes() {
  const current=++claimTaxVersion;
  if(!claimsMode.value||!formComplete.value)return;
  try {const o=await api.detailOptions({...scopeData(formScope),on:claimSourceDetail.value?.period_start||form.period_start});if(current===claimTaxVersion)claimTaxes.value=o.taxes;}
  catch(e){error.value=normalizeError(e);}
}
async function startPromo(p) {
  if(!promoSubmission.value||!can('create')||Number(p.available_amount)<=0)return;
  newForm();Object.assign(formScope,{id_perusahaan:String(p.id_perusahaan||''),id_cabang:String(p.id_cabang||''),id_principal:String(p.id_principal||'')});
  Object.assign(form,{promo_id:p.id,program_type:'OTHERS',program_name:p.nama_promo,program_number:p.kode_promo,period_start:String(p.periode_mulai||toLocalDateInputValue()).slice(0,10),period_end:String(p.periode_selesai||toLocalDateInputValue()).slice(0,10)});
  await refreshPromo();
}
async function refreshPromo() {
  if(!formComplete.value||!form.promo_id)return;
  sourceBusy.value=true;
  try {form.recipients=(await api.promoBreakdown({...scopeData(formScope),promo_id:form.promo_id,period_start:form.period_start,period_end:form.period_end})).map(r=>({...r,ppn_tax_id:'',pph_tax_id:''}));}
  catch(e){error.value=normalizeError(e);}
  finally{sourceBusy.value=false;}
}
const visiblePromoRows=computed(()=>filterPromoSources(promoRows.value,filters));
async function loadSources() {
  const version = ++sourcesVersion;
  sources.value = [];
  form.source_document_id = "";
  if (!claimsMode.value || !formComplete.value || !formEnabled.value || form.source_type === "SALARY") {
    sourceBusy.value = false;
    return;
  }
  sourceBusy.value = true;
  try {
    const result = await api.claimSources({ ...scopeData(formScope), kind: form.source_type === "ON_DISCOUNT" ? "PROMO" : "KASBON" });
    if (version === sourcesVersion) sources.value = result;
  } catch (e) {
    if (version === sourcesVersion) error.value = normalizeError(e);
  } finally {
    if (version === sourcesVersion) sourceBusy.value = false;
  }
}
function sourceTypeChanged() {
  form.off_invoice_treatment = form.source_type === "OFF_INVOICE" ? "ADVANCE_RECOVERY" : null;
  form.ppn_tax_id = '';
  form.pph_tax_id = '';
  form.use_ppn = false;
  form.use_pph = false;
  loadSources();
}
async function upload(event) {
  const file = event.target.files?.[0];
  form.proof = null;
  if (!file) return;
  if (file.size > 5242880) {
    error.value = "Dokumen maksimal 5 MB.";
    event.target.value = "";
    return;
  }
  try {
    const base64 = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1]);
      r.onerror = reject;
      r.readAsDataURL(file);
    });
    form.proof = { name: file.name, base64 };
  } catch {
    error.value = "Dokumen belum dapat dibaca.";
  }
}
function submit() {
  if(!can('create'))return;
  if(attachmentsBusy.value)return;
  if (!formComplete.value || !formEnabled.value) {
    error.value = "Pilih perusahaan, cabang, dan principal di formulir pengajuan yang alurnya sudah aktif.";
    return;
  }
  run(async () => {
    const p = { ...form, program_number_mode:form.program_number?.trim()?"MANUAL":"AUTO", ...scopeData(formScope) };
    if (claimsMode.value) {
      if (form.source_type !== "SALARY") {
        delete p.dpp;
        delete p.ppn;
        delete p.pph;
      } else {
        if (!p.use_ppn) p.ppn = "0";
        if (!p.use_pph) p.pph = "0";
      }
      p.use_ppn=!!p.ppn_tax_id; p.use_pph=!!p.pph_tax_id;
      if (offRecovery.value) {
        p.ppn_tax_id="";p.pph_tax_id="";
        p.use_ppn = false;
        p.use_pph = false;
      }
      detail.value = await api.claim(p);
    } else detail.value = await api.create(props.kind, p);
    formOpen.value = false;
    await load();
    success.value = "Pengajuan tersimpan. Belum ada pencairan/pelunasan otomatis.";
  });
}
function open(row) {
  run(async () => {
    formOpen.value = false;
    detail.value = claimsMode.value ? await principalClaims.detail(row.id) : await api.document(props.kind, row.id);
    decision.approved_amount = String(detail.value.nominal || "");
    decision.note = "";
  });
}
function decide(value) {
  if(!mayApprove.value||ownSubmission.value||detail.value?.state!=='SUBMITTED')return;
  run(async () => {
    detail.value = await api.decide(props.kind, detail.value.id, { decision: value, revision: detail.value.revision, approved_amount: decision.approved_amount, note: decision.note });
    await load();
    const subject = props.kind === 'promo' ? 'Klaim promo' : 'Kasbon';
    success.value = subject + (value === 'APPROVED' ? ' disetujui.' : ' ditolak.');
  });
}
function disburse() {
  if (!mayDisburse.value || detail.value?.state !== 'APPROVED') return;
  run(async () => {
    Object.assign(options, await api.options(detailScope()));
    Object.assign(payout, { client_key: crypto.randomUUID(), amount: String(detail.value.remaining_disbursement), paid_date: toLocalDateInputValue(), reference: "", fund_source_id: "", cash_account_id: "", allocations: [{ role: "CLAIM_ADVANCE", coa_id: "", amount: String(detail.value.remaining_disbursement) }] });
    disbursementOpen.value = true;
  });
}
function savePayout() {
  if (!mayDisburse.value || detail.value?.state !== 'APPROVED') return;
  run(async () => {
    detail.value = await api.disburse(detail.value.id, { ...payout, allocations: payout.allocations.map((a) => ({ ...a, coa_id: Number(a.coa_id) })) });
    disbursementOpen.value = false;
    await load();
    success.value = "Pencairan dan jurnal tersimpan.";
  });
}
const settlementState = ref(null);
function settlement() {
  run(async () => {
    const r = await api.settlement(detail.value.id);
    settlementState.value = r;
    Object.assign(options, await api.options(detailScope()));
    Object.assign(receipt, { client_key: crypto.randomUUID(), gross_amount: String(r.remaining), pph_tax_id:"", potong_pph: false, pph_withheld: "0", method: "CASH", cash_coa_id: "", bank_mutation_id: "", bank_coa_id: options.claim_bank_accounts?.length === 1 ? String(options.claim_bank_accounts[0].id_coa) : "", received_date: toLocalDateInputValue(), reference: "" });
    receiptTaxes.value=(await api.detailOptions({...detailScope(),on:receipt.received_date})).taxes.filter(t=>t.tax_group==='PPH');
    settleOpen.value = true;
  });
}
function saveReceipt() {
  run(async () => {
    await api.settle(detail.value.id, { ...receipt, pph_withheld: receipt.potong_pph ? receipt.pph_withheld : "0" });
    detail.value = await principalClaims.detail(detail.value.id);
    settleOpen.value = false;
    await load();
    success.value = "Pelunasan klaim dan jurnal tersimpan.";
  });
}
function downloadAttachment(a) {
  run(async()=>{const r=await api.attachment(props.kind,detail.value.id,a.id);const url=URL.createObjectURL(r.data),link=document.createElement('a');link.href=url;link.download=a.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
}
function downloadProof() {
  run(async () => {
    const r = await api.proof(props.kind, detail.value.id), url = URL.createObjectURL(r.data), a = document.createElement("a");
    a.href = url;
    a.download = detail.value.proof_name || "dokumen";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  });
}
function resubmit() {
  run(async () => {
    detail.value = await principalClaims.resubmit(detail.value.id, { revision: detail.value.revision, note: detail.value.note, requested_method: detail.value.requested_method });
    await load();
    success.value = "Klaim diajukan kembali ke principal.";
  });
}
watch(() => JSON.stringify(scope), () => {
  detail.value = null;
  rows.value = [];
  promoRows.value = [];
  page.value = 1;
});
watch(() => JSON.stringify(formScope), () => {
  if (formOpen.value) {if(!claimsMode.value){form.recipients=[];form.product_ids=[];}loadSources();loadClaimTaxes();}
});
watch(promoSourcesTab, () => {
  if (!promoSubmission.value) return;
  detail.value = null;
  rows.value = [];
  promoRows.value = [];
  Object.assign(filters, { status: '', search: '', from: '', to: '' });
  run(load);
});

function switchPromoTab(tab) {
  if (busy.value) return;
  router.replace({ query: { ...route.query, tab: tab === 'pengajuan' ? 'pengajuan' : undefined } });
}

onMounted(() => run(async () => {
  const r = await Promise.all([getCompanies(), getBranches(), getPrincipals(), api.state()]);
  [companies.value, branches.value, principals.value] = r.slice(0, 3).map((x) => normalizeList(unwrapResponse(x)));
  settings.value = r[3].settings;
  await load();
}));

watch(()=>[form.source_document_id,form.source_type],async()=>{
  claimSourceDetail.value=null;
  if(!claimsMode.value||!form.source_document_id)return;
  const id=form.source_document_id;
  try{const result=await api.document(form.source_type==='ON_DISCOUNT'?'promo':'kasbon',id);if(String(form.source_document_id)===String(id)){claimSourceDetail.value=result;await loadClaimTaxes();}}
  catch(e){error.value=normalizeError(e);}
});
const claimDpp=computed(()=>form.source_type==='SALARY'?Number(form.dpp||0):Number(claimSourceDetail.value?.dpp||0)*Number(claimSourceDetail.value?.approved_amount||0)/Number(claimSourceDetail.value?.nominal||1));
watch(()=>[claimDpp.value,form.ppn_tax_id,form.pph_tax_id,claimTaxes.value,offRecovery.value],()=>{
  if(!claimsMode.value)return;
  for(const group of ['PPN','PPH']){const k=group.toLowerCase();const tax=claimTaxes.value.find(t=>String(t.id)===String(form[k+'_tax_id']));form['use_'+k]=!offRecovery.value&&!!tax;form[k]=form['use_'+k]?Math.round(claimDpp.value*Number(tax.persentase))/100:0;}
});
const receiptDpp=computed(()=>{const a=settlementState.value?.program?.approved_snapshot?.amounts||{};return Number(a.total)>0?Math.round(Number(receipt.gross_amount||0)*Number(a.dpp||0)/Number(a.total)*100)/100:0;});
watch(()=>[receipt.gross_amount,receipt.pph_tax_id,receiptTaxes.value,receiptDpp.value],()=>{const t=receiptTaxes.value.find(t=>String(t.id)===String(receipt.pph_tax_id));receipt.potong_pph=!!t;receipt.pph_withheld=t?Math.round(receiptDpp.value*Number(t.persentase))/100:0;});
let receiptTaxVersion=0;
watch(()=>receipt.received_date,async day=>{if(!settleOpen.value||!day)return;const version=++receiptTaxVersion;try{const o=await api.detailOptions({...detailScope(),on:day});if(version===receiptTaxVersion)receiptTaxes.value=o.taxes.filter(t=>t.tax_group==='PPH');}catch(e){error.value=normalizeError(e);}});
watch(offRecovery,value=>{if(value){form.ppn_tax_id='';form.pph_tax_id='';}});
watch(()=>form.period_start,loadClaimTaxes);
</script>
<template>

<div class="canvas-ui workflow-ui finance-program-ui space-y-5">
  <PageHeader :title="title" :description="description">
<button class="btn-secondary" :disabled="busy" @click="run(load)">Muat ulang</button>
<button v-if="kind!=='promo'&&!kasbonApproval" class="btn-primary" :disabled="busy||!can('create')" @click="newForm">Tambah Pengajuan</button>
</PageHeader>
  <nav v-if="promoSubmission" class="flex flex-wrap gap-2" aria-label="Klaim promo">
    <button type="button" class="workflow-btn" :class="{ 'workflow-btn-primary': promoSourcesTab }"
      :disabled="busy" :aria-pressed="promoSourcesTab" @click="switchPromoTab('sumber')">Promo Siap Diklaim</button>
    <button type="button" class="workflow-btn" :class="{ 'workflow-btn-primary': !promoSourcesTab }"
      :disabled="busy" :aria-pressed="!promoSourcesTab" @click="switchPromoTab('pengajuan')">Status Pengajuan</button>
  </nav>
  <p v-if="error" role="alert" class="workflow-notice workflow-notice-error">{{error}}</p>
<p v-if="success" role="status" class="workflow-notice workflow-notice-success">{{success}}</p>
  <CanvasFilterPanel :title="'Filter '+title" :description="promoSourcesTab ? 'Cari berdasarkan periode Promo All-in.' : 'Cari berdasarkan tanggal pengajuan.'" :busy="busy" @apply="run(load)" @reset="resetFilters">
    <ProgramBusinessScope :model-value="scope" :companies="companies" :branches="branches" :principals="principals" :disabled="busy" @update:model-value="Object.assign(scope,$event)" />
    <label v-if="!promoSourcesTab&&!promoApproval" class="canvas-field">
<span>Status</span>
<select v-model="filters.status" class="workflow-input">
<option value="">Semua status</option>
<option value="SUBMITTED">Menunggu approval</option>
<option v-if="kind!=='promo'" value="PENDING">Menunggu</option>
<option value="APPROVED">Disetujui</option>
<option value="REJECTED">Ditolak</option>
<option v-if="kind!=='promo'" value="REVISION">Revisi</option>
<option v-if="kind!=='promo'" value="FUNDED">Dicairkan</option>
<option v-if="kind!=='promo'" value="SETTLED">Selesai</option>
</select>
</label>
    <label class="canvas-field xl:col-span-2">
<span>Cari</span>
<input v-model="filters.search" class="workflow-input" :placeholder="promoSourcesTab?'Kode promo, nama promo, principal…':'Nomor, principal, nama program…'">
</label>
    <label class="canvas-field"><span>{{promoSourcesTab?'Periode promo dari':'Dari tanggal'}}</span><input v-model="filters.from" type="date" class="workflow-input"></label>
    <label class="canvas-field"><span>{{promoSourcesTab?'Periode promo sampai':'Sampai tanggal'}}</span><input v-model="filters.to" type="date" :min="filters.from" class="workflow-input"></label>
  </CanvasFilterPanel>
  <CanvasSummaryCards :cards="summaryCards" />
  <div v-if="promoSourcesTab" class="workflow-table-wrap overflow-x-auto"><table class="workflow-table"><thead><tr><th>Promo All-in</th><th>Principal</th><th>Periode</th><th>Pemakaian tersedia</th><th>Jenis klaim</th><th>Aksi</th></tr></thead><tbody><tr v-for="p in visiblePromoRows" :key="p.id"><td>{{p.kode_promo}}<br>{{p.nama_promo}}</td><td>{{p.principal_name||'Semua principal'}}</td><td>{{String(p.periode_mulai||'').slice(0,10)}} — {{String(p.periode_selesai||'').slice(0,10)}}</td><td>{{rupiah(p.available_amount)}}</td><td>On-discount<small v-if="Number(p.available_amount)<=0" class="block">Belum ada pemakaian yang siap diklaim.</small></td><td><button class="workflow-btn workflow-btn-primary" :disabled="busy||!can('create')||Number(p.available_amount)<=0" @click="startPromo(p)">Ajukan</button></td></tr><tr v-if="!visiblePromoRows.length"><td colspan="6" class="py-8 text-center">Belum ada Promo All-in sesuai filter.</td></tr></tbody></table></div>
  <div v-if="!promoSourcesTab" class="workflow-table-wrap overflow-x-auto">
<table class="workflow-table">
<thead>
<tr>
<th>Nomor / Principal</th>
<th>Program</th>
<th>Diajukan</th>
<th>Disetujui</th>
<th>Status</th>
<th>Aksi</th>
</tr>
</thead>
<tbody>
<tr v-for="r in visibleRows" :key="r.id">
<td>{{r.number}}<br>
<small>{{r.principal_name}}</small>
</td>
<td>{{r.program_name||r.note}}</td>
<td>{{rupiah(r.nominal||r.requested_amount)}}</td>
<td>{{rupiah(r.approved_amount)}}</td>
<td>{{stateLabel(r)}}</td>
<td>
<button class="workflow-btn" :disabled="busy" @click="open(r)">Detail</button>
</td>
</tr>
<tr v-if="!visibleRows.length">
<td colspan="6" class="py-10 text-center">{{busy?'Memuat…':'Tidak ada pengajuan sesuai filter ini.'}}</td>
</tr>
</tbody>
</table>
</div>
  <p class="workflow-caption">{{promoSourcesTab?'Daftar dibatasi 500 Promo All-in terbaru.':'Daftar dibatasi '+(claimsMode?'50':'500')+' dokumen terbaru.'}} Data historis tidak diposting ulang.</p>
  <div v-if="claimsMode" class="flex justify-between items-center gap-3">
<button class="workflow-btn" :disabled="busy||page<=1" @click="page--;run(load)">Sebelumnya</button>
<span>Halaman {{page}} · {{total}} data</span>
<button class="workflow-btn" :disabled="busy||page*50>=total" @click="page++;run(load)">Berikutnya</button>
</div>
  <section v-if="detail" class="workflow-card space-y-4">
<div class="flex justify-between gap-3">
<h2 class="font-semibold">{{detail.number}}</h2>
<button class="workflow-btn" @click="detail=null">Tutup</button>
</div>
    <button v-if="detail.has_attachment" class="workflow-btn" :disabled="busy" @click="downloadProof">Unduh Dokumen Pendukung</button>
    <form v-if="claimsMode&&detail.status==='REVISION'&&can('update')" class="workflow-inset space-y-3" @submit.prevent="resubmit">
<label class="workflow-label">Penjelasan revisi<textarea v-model="detail.note" class="workflow-input" required maxlength="2000"/>
</label>
<label class="workflow-label">Penyelesaian<AppSelect2 v-model="detail.requested_method">
<option value="CREDIT">Potong Tagihan PO</option>
<option value="TRANSFER">Penerimaan Uang</option>
</AppSelect2>
</label>
<button class="workflow-btn workflow-btn-primary" :disabled="busy">Ajukan Kembali</button>
</form>
    <template v-if="claimsMode">
<PrincipalClaimDetail :claim="detail" show-payables/>
<button v-if="detail.program_workflow&&detail.status==='APPROVED'&&detail.approved_method==='TRANSFER'&&can('settle')" class="workflow-btn workflow-btn-primary" :disabled="busy" @click="settlement">Catat Pelunasan</button>
<p v-for="r in detail.program_settlements" :key="r.journal_id">{{r.received_date}} · {{rupiah(r.received_amount)}} · PPH {{rupiah(r.pph_withheld)}} · Jurnal #{{r.journal_id}}</p>
</template>
    <template v-else>
<div class="grid gap-4 md:grid-cols-3">
<p>Program<br>
<strong>{{detail.program_name}}</strong>
<br>{{detail.program_number}}</p>
<p>Outlet<br>
<strong>{{detail.outlet_name}}</strong>
</p>
<p>{{detail.period_start}} — {{detail.period_end}}</p>
<p>DPP {{rupiah(detail.dpp)}}<br>PPN {{rupiah(detail.ppn)}}<br>PPH {{rupiah(detail.pph)}}</p>
<p>Nominal {{rupiah(detail.nominal)}}<br>Disetujui {{rupiah(detail.approved_amount)}}</p>
<p>Status {{stateLabel(detail)}}<br>{{detail.decision_note}}</p>
</div>
      <div v-if="detail.recipients?.length" class="workflow-table-wrap overflow-x-auto"><table class="workflow-table"><thead><tr><th>Customer</th><th>DPP</th><th>PPN</th><th>PPH</th><th>Nominal</th></tr></thead><tbody><tr v-for="r in detail.recipients" :key="r.id"><td>{{r.customer_snapshot.nama}}</td><td>{{rupiah(r.dpp)}}</td><td>{{r.ppn_snapshot?.nama||'Tanpa PPN'}}<br>{{rupiah(r.ppn)}}</td><td>{{r.pph_snapshot?.nama||'Tanpa PPH'}}<br>{{rupiah(r.pph)}}</td><td>{{rupiah(r.nominal)}}</td></tr></tbody></table></div>
      <p v-if="detail.products?.length">Produk: {{detail.products.map(p=>p.snapshot.nama).join(', ')}}</p>
      <div class="flex flex-wrap gap-2"><button v-for="a in detail.attachments" :key="a.id" class="workflow-btn" @click="downloadAttachment(a)">{{a.name}}</button></div>
      <div v-if="detail.state==='SUBMITTED'&&mayApprove" class="workflow-inset space-y-3">
<label class="workflow-label">Nominal disetujui<input v-model="decision.approved_amount" class="workflow-input" type="number" min="0" step="0.01">
</label>
<label class="workflow-label">Catatan keputusan<textarea v-model="decision.note" class="workflow-input" maxlength="1000"/>
</label>
<p v-if="ownSubmission" class="workflow-caption">Pengaju tidak dapat memberi keputusan pada pengajuannya sendiri.</p>
<button class="workflow-btn workflow-btn-primary" :disabled="busy||!decision.note||ownSubmission" @click="decide('APPROVED')">Setujui</button> <button class="workflow-btn" :disabled="busy||!decision.note||ownSubmission" @click="decide('REJECTED')">Tolak</button>
</div>
      <button v-if="kind==='kasbon'&&detail.state==='APPROVED'&&mayDisburse" class="workflow-btn workflow-btn-primary" :disabled="busy" @click="disburse">Cairkan Kasbon</button>
      <p v-for="p in detail.disbursements" :key="p.id">{{p.paid_date}} · {{p.reference}} · {{rupiah(p.amount)}} · Jurnal #{{p.journal_id}}</p>
    </template>
  </section>
  <AppModal :open="formOpen" :title="kind==='promo'?'Pengajuan Klaim Promo':'Pengajuan '+title" description="Pilih cakupan pengajuan di sini, terpisah dari filter daftar." size="2xl" @close="!busy&&(formOpen=false)">
<form class="canvas-ui workflow-ui finance-program-ui space-y-5" @submit.prevent="submit">
    <p v-if="error" role="alert" class="workflow-notice workflow-notice-error">{{error}}</p>
    <div class="grid gap-4 md:grid-cols-2">
<ProgramBusinessScope :model-value="formScope" :companies="companies" :branches="branches" :principals="principals" :disabled="busy" @update:model-value="Object.assign(formScope,$event)" />
<p v-if="formScope.id_perusahaan&&!formEnabled" class="workflow-caption md:col-span-3">Alur pengajuan baru belum aktif untuk perusahaan ini.</p>
      <template v-if="claimsMode">
<label class="workflow-label">Jenis klaim<AppSelect2 v-model="form.source_type" aria-label="Jenis klaim" :disabled="busy" @change="sourceTypeChanged">
<option value="ON_DISCOUNT">On-discount</option>
<option value="OFF_INVOICE">Off-faktur</option>
<option value="SALARY">Gaji & Insentif</option>
</AppSelect2>
</label>
      <label v-if="form.source_type!=='SALARY'" class="workflow-label">Dokumen sumber<AppSelect2 v-model="form.source_document_id" aria-label="Dokumen sumber" :disabled="busy||sourceBusy||!formComplete">
<option value="">{{sourceBusy?'Memuat dokumen…':'Pilih dokumen yang sudah disetujui/dicairkan'}}</option>
<option v-for="s in sources" :key="s.id" :value="s.id">{{s.number}} · {{s.program_name}} · {{rupiah(s.approved_amount)}}</option>
</AppSelect2>
</label>
      <label v-if="form.source_type==='OFF_INVOICE'" class="workflow-label">Perlakuan off-faktur<AppSelect2 v-model="form.off_invoice_treatment" aria-label="Perlakuan off-faktur">
<option value="ADVANCE_RECOVERY">Penggantian Kasbon → Piutang Klaim</option>
<option value="CLAIM_REVENUE">Pendapatan Off-faktur + Penggunaan Kasbon</option>
</AppSelect2>
</label>
      <label class="workflow-label">Penyelesaian<AppSelect2 v-model="form.requested_method" aria-label="Penyelesaian">
<option value="CREDIT">Potong Tagihan PO</option>
<option value="TRANSFER">Penerimaan Uang (Tunai/Transfer)</option>
</AppSelect2>
</label>
      <label v-for="group in ['PPN','PPH']" :key="group" class="workflow-label">{{group}} Pengajuan
<AppSelect2 v-model="form[group.toLowerCase()+'_tax_id']" :aria-label="group+' Pengajuan'" :disabled="busy||offRecovery||!formComplete"><option value="">Tanpa {{group}}</option><option v-for="tax in claimTaxes.filter(t=>t.tax_group===group)" :key="tax.id" :value="tax.id">{{tax.text}}</option></AppSelect2><small>{{rupiah(form[group.toLowerCase()])}} · sesuai tarif Master Pajak</small></label>
</template>
      <template v-else>
<label class="workflow-label">Nomor surat program<input v-model="form.program_number" class="workflow-input" maxlength="200" placeholder="Kosongkan untuk nomor otomatis"></label>
<label class="workflow-label">Nama program<input v-model="form.program_name" class="workflow-input" required maxlength="200">
</label>
<label v-if="kind!=='promo'" class="workflow-label">Jenis program<AppSelect2 v-model="form.program_type" aria-label="Jenis program">
<option v-for="[v,l] in programs" :key="v" :value="v">{{l}}</option>
</AppSelect2>
</label>
<label v-if="kind==='kasbon'" class="workflow-label">Metode bayar<AppSelect2 v-model="form.payment_method" aria-label="Metode bayar">
<option value="CASH">Tunai</option>
<option value="TRANSFER">Transfer — cocokkan KU keluar saat pencairan</option>
</AppSelect2>
</label>
</template>
      <template v-if="!claimsMode||form.source_type==='SALARY'">
<label class="workflow-label">Awal periode<input v-model="form.period_start" class="workflow-input" type="date" required>
</label>
<label class="workflow-label">Akhir periode<input v-model="form.period_end" class="workflow-input" type="date" :min="form.period_start" required>
</label>
<template v-if="claimsMode">
<label class="workflow-label">DPP<input v-model="form.dpp" class="workflow-input" type="number" min="0.01" step="0.01" required></label>

</template>
</template>
<template v-if="!claimsMode"><button v-if="kind==='promo'" type="button" class="workflow-btn" :disabled="sourceBusy||!formComplete" @click="refreshPromo">Muat pemakaian promo sesuai periode</button><ProgramRecipientEditor :model-value="form" :scope="formScope" :locked-customers="kind==='promo'" @uploading="attachmentsBusy=$event" @update:model-value="Object.assign(form,$event)" @totals="Object.assign(form,$event)" /></template>
<template v-if="claimsMode&&claimSourceDetail?.recipients?.length"><div class="md:col-span-2 workflow-table-wrap overflow-x-auto"><table class="workflow-table"><thead><tr><th>Customer</th><th>PPN dari dokumen sumber</th><th>PPH dari dokumen sumber</th></tr></thead><tbody><tr v-for="r in claimSourceDetail.recipients" :key="r.id"><td>{{r.customer_snapshot.nama}}</td><td><AppSelect2 :model-value="r.ppn_tax_id||''" disabled><option :value="r.ppn_tax_id||''">{{r.ppn_snapshot?.nama||'Tanpa PPN'}}</option></AppSelect2></td><td><AppSelect2 :model-value="r.pph_tax_id||''" disabled><option :value="r.pph_tax_id||''">{{r.pph_snapshot?.nama||'Tanpa PPH'}}</option></AppSelect2></td></tr></tbody></table></div></template>
    </div>
<p v-if="!claimsMode" class="font-semibold">Nominal kasbon/program (DPP + PPN − PPH): {{rupiah(nominal)}}</p>
<p v-else class="workflow-caption">DPP sumber {{rupiah(claimDpp)}} · PPN {{rupiah(form.ppn)}} · PPH {{rupiah(form.pph)}}. Tarif pengajuan diterapkan pada DPP sumber, terpisah dari pajak pada dokumen asal. Penggantian kasbon tidak menambahkan pajak.</p>
<label class="workflow-label">Keterangan<textarea v-model="form.note" class="workflow-input" required maxlength="2000"/>
</label>
<button class="workflow-btn workflow-btn-primary" :disabled="busy||attachmentsBusy||sourceBusy||!formComplete||!formEnabled||(!claimsMode&&nominal<=0)||(claimsMode&&form.source_type!=='SALARY'&&!form.source_document_id)">{{busy?'Menyimpan…':'Ajukan'}}</button>
  </form>
</AppModal>
  <AppModal :open="disbursementOpen" title="Pencairan Kasbon" size="2xl" @close="!busy&&(disbursementOpen=false)">
<form class="canvas-ui workflow-ui finance-program-ui space-y-4" @submit.prevent="savePayout">
<p>Pencairan {{detail?.number}} · {{detail?.payment_method}}. Jumlah alokasi wajib sama dengan nominal pencairan.</p>
<div class="grid gap-4 md:grid-cols-2">
<label class="workflow-label">Nominal<input v-model="payout.amount" class="workflow-input" type="number" step="0.01" min="0.01" required>
</label>
<label class="workflow-label">Tanggal<input v-model="payout.paid_date" class="workflow-input" type="date" required>
</label>
<label class="workflow-label">Nomor bukti<input v-model="payout.reference" class="workflow-input" required maxlength="200">
</label>
<label v-if="detail?.payment_method==='CASH'" class="workflow-label">Sumber kas<AppSelect2 v-model="payout.cash_account_id">
<option value="">Pilih kas</option>
<option v-for="c in cash" :key="c.id" :value="c.id">{{c.nama_akun}} · {{rupiah(c.balance)}}</option>
</AppSelect2>
</label>
<label v-else class="workflow-label">KU / Mutasi bank keluar<AppSelect2 v-model="payout.fund_source_id">
<option value="">Pilih bukti dana keluar</option>
<option v-for="f in options.funds.filter(f=>f.transaction_type==='CREDIT')" :key="f.id" :value="f.id">{{f.reference}} · Sisa {{rupiah(f.remaining)}}</option>
</AppSelect2>
</label>
</div>
    <div v-for="(a,i) in payout.allocations" :key="i" class="workflow-inset grid gap-3 md:grid-cols-4">
<label class="workflow-label">Perlakuan<AppSelect2 v-model="a.role">
<option v-for="(l,r) in labels" :key="r" :value="r">{{l}}</option>
</AppSelect2>
</label>
<label class="workflow-label">COA sesuai pemetaan<AppSelect2 v-model="a.coa_id">
<option value="">Pilih COA</option>
<option v-for="c in options.coas" :key="c.id_coa" :value="c.id_coa">{{c.nomor_akun}} · {{c.nama_akun}}</option>
</AppSelect2>
</label>
<label class="workflow-label">Nominal<input v-model="a.amount" class="workflow-input" type="number" min="0.01" step="0.01" required>
</label>
<button class="workflow-btn" type="button" :disabled="payout.allocations.length===1" @click="payout.allocations.splice(i,1)">Hapus</button>
</div>
<button class="workflow-btn" type="button" @click="payout.allocations.push({role:'CLAIM_EXPENSE',coa_id:'',amount:''})">Tambah Alokasi / Hybrid</button> <button class="workflow-btn workflow-btn-primary" :disabled="busy">Simpan Pencairan</button>
</form>
</AppModal>
  <AppModal :open="settleOpen" title="Pelunasan Klaim Principal" size="xl" @close="!busy&&(settleOpen=false)">
<form class="canvas-ui workflow-ui finance-program-ui space-y-4" @submit.prevent="saveReceipt">
<p>Sisa piutang {{rupiah(settlementState?.remaining)}} · PPH tersisa {{rupiah(settlementState?.remaining_pph)}}</p>
<div class="grid gap-4 md:grid-cols-2">
<label class="workflow-label">Piutang dilunasi<input v-model="receipt.gross_amount" type="number" min="0.01" step="0.01" class="workflow-input" required>
</label>
<label class="workflow-label">Metode<AppSelect2 v-model="receipt.method" aria-label="Metode">
<option value="CASH">Tunai</option>
<option value="TRANSFER">Transfer</option>
</AppSelect2>
</label>
<label class="workflow-label">Potong PPH<AppSelect2 v-model="receipt.pph_tax_id" aria-label="Potong PPH"><option value="">Tanpa potongan PPH</option><option v-for="tax in receiptTaxes" :key="tax.id" :value="tax.id">{{tax.text}}</option></AppSelect2><small>Tarif berlaku pada tanggal penerimaan.</small></label>
<div class="workflow-inset text-sm"><p>DPP bagian pelunasan: {{rupiah(receiptDpp)}}</p><p>Potongan PPH: <strong>{{rupiah(receipt.pph_withheld)}}</strong></p><p>Uang diterima: <strong>{{rupiah(Number(receipt.gross_amount||0)-Number(receipt.pph_withheld||0))}}</strong></p><small>Potongan tidak boleh melebihi PPH yang sudah disetujui dan belum digunakan.</small><p v-if="Number(receipt.pph_withheld)>Number(settlementState?.remaining_pph||0)" role="alert" class="mt-2 text-rose-600">Potongan melebihi sisa PPH {{rupiah(settlementState?.remaining_pph)}}. Periksa tarif atau nilai pelunasannya.</p></div>
<label v-if="receipt.method==='CASH'" class="workflow-label">Kas penerimaan<AppSelect2 v-model="receipt.cash_coa_id" aria-label="Kas penerimaan">
<option value="">Pilih kas</option>
<option v-for="c in cash" :key="c.id_coa" :value="c.id_coa">{{c.nama_akun}}</option>
</AppSelect2>
</label>
<label v-else class="workflow-label">Bukti bank masuk belum dijurnal<AppSelect2 v-model="receipt.bank_mutation_id">
<option value="">Pilih bukti dari Mutasi Bank — belum diproses</option>
<option v-for="f in options.claim_bank_receipts" :key="f.id_mutasi" :value="f.id_mutasi">{{f.kode_mutasi}} · {{f.nama_bank}} · {{rupiah(f.nominal_mutasi)}}</option>
</AppSelect2>
</label>
<label v-if="receipt.method==='TRANSFER'" class="workflow-label">Akun Bank detail penerimaan<AppSelect2 v-model="receipt.bank_coa_id">
<option value="">Pilih akun detail sesuai bukti bank</option>
<option v-for="a in options.claim_bank_accounts" :key="a.id_coa" :value="a.id_coa">{{a.nomor_akun}} · {{a.nama_akun}}</option>
</AppSelect2>
<span v-if="!options.claim_bank_accounts?.length" class="text-sm text-amber-600">Pemetaan Bank detail belum tersedia untuk perusahaan/cabang ini.</span>
</label>
<label class="workflow-label">Tanggal diterima<input v-model="receipt.received_date" type="date" class="workflow-input" required>
</label>
<label class="workflow-label">Referensi<input v-model="receipt.reference" class="workflow-input" required maxlength="200">
</label>
</div>
<p>Uang diterima {{rupiah(Number(receipt.gross_amount||0)-(receipt.potong_pph?Number(receipt.pph_withheld||0):0))}}. Transfer memakai bukti belum dijurnal dengan nominal persis uang diterima. Bank dibukukan satu kali bersama pelunasan; bukti yang sudah dijurnal tidak ditampilkan.</p>
<button class="workflow-btn workflow-btn-primary" :disabled="busy||Number(receipt.pph_withheld)>Number(settlementState?.remaining_pph||0)">Simpan Pelunasan</button>
</form>
</AppModal>
</div>

</template>
