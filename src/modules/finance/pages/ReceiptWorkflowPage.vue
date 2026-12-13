<script setup>
import { useActiveListRefresh } from '@/shared/utils/useActiveListRefresh';
const refreshRefresh = useActiveListRefresh(refresh, { scope: () => [tab, filter], enabled: () => !busy.value && !modal.value && !checkedReceipts.value.length && !['settings','fees','bank-input'].includes(tab.value) });

import { activeSalesRows } from '@/utils/activeSales';
import FinanceFilterBar from '../components/FinanceFilterBar.vue';
import FinancialExportDialog from '../components/FinancialExportDialog.vue';
import { downloadCsv } from '../financialExport';
import { financialTableHtml,reportContext,showFinancialPrint } from '@/utils/financialReportPrint';
import RelatedReturnJournals from '../components/RelatedReturnJournals.vue';
import PaymentVatSplitInfo from '../components/PaymentVatSplitInfo.vue';
import PaymentSettlementView from '../components/PaymentSettlementView.vue';
import JournalPostingAudit from '../components/JournalPostingAudit.vue';
import AppSelect2 from '@/shared/components/AppSelect2.vue';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { workflowGet, workflowPost, workflowPut, workflowDelete, mobileWorkflow } from '@/api/paymentWorkflow';
import { getCompanies, getBranches, getSales } from '@/api/master';
import { getCoaCatalog } from '@/api/finance';
import { normalizeList, normalizeError, unwrapResponse } from '@/utils/api';
import { useAuthStore } from '@/stores/auth';
import { getBranchOptionsForCompany, getCompanyOptionsForScope } from '@/utils/filterScope';
import { toLocalDateInputValue } from '@/utils/date';
import PageHeader from '@/shared/components/PageHeader.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppModal from '@/shared/components/AppModal.vue';
import ReceiptReconciliation from '../components/ReceiptReconciliation.vue';
import ReceiptEditor from '../components/ReceiptEditor.vue';
import BankImportModal from '../components/BankImportModal.vue';
import { receiptPayload, receiptFormError, workflowDate } from '../receiptAllocation';
import { depositSalesOptions } from '../depositSales';
import { receiptSalesOptions, receiptLphOptions, receiptInvoices } from '../receiptLph';
import { paymentPermission } from '@/utils/paymentPermissions';
import { journalLineDescription } from '../journalLineDescription';
import { workflowJournalType } from '../workflowJournalType';
import { isSupportingJournal, visibleJournals, journalDisplayDescription } from '../supportingJournals';

const route = useRoute(), auth = useAuthStore();
const tab = computed(() => route.meta.workflowTab || 'receipts');
const title = computed(() => ({ receipts: 'Pembayaran Piutang', cash: 'Penerimaan Kas', transfer: 'Penerimaan Bank', 'bank-input': 'Rekonsiliasi Bank', giro: 'Bilyet Giro', cancel: 'Pembatalan Pembayaran', settings: 'Pengaturan Workflow Pembayaran', fees:'Master Biaya Lain', journals: 'Jurnal Pembayaran', mobile: 'LPH & Pembayaran Sales' }[tab.value]));
const fundKind = computed(() => ({cash:'CASH',transfer:'TRANSFER','bank-input':'TRANSFER',giro:'GIRO'}[tab.value]));
const allowed = p => paymentPermission(auth.permissions || [], p, fundKind.value) ?? auth.hasPermission(p);
const directInvoices = ref([]);
const list = ref([]), lphs = ref([]), funds = ref([]), companies = ref([]), branches = ref([]), sales = ref([]), accounts = ref([]), mutations = ref([]);
const error = ref(''), success = ref(''), busy = ref(false), modal = ref(''), detail = ref(null), lp = ref(null), quote = ref(null);
const form = reactive({}), settings = reactive({ company: '', enabled: false, max_fee: '2900', accounts: {} });
const accountsLoading = ref(false), accountsError = ref('');
const initialStatus = tab.value === 'receipts' && route.query.status === 'DRAFT' ? 'DRAFT' : '';
const feeTypes = ref([]), checkedReceipts = ref([]), filter = reactive({search:'',status:initialStatus,from:'',to:'',page:1,companyId:'',branchId:''});
const cancellationCandidates=ref([]),exportOpen=ref(false);
const mappingCandidates=ref([]),mappingCoas=ref([]),mappingLoading=ref(false),mappingError=ref('');
const mappingRow=ref(null),mappingForm=reactive({lines:[]});
const filterFields=computed(()=>[{key:'search',label:'Cari dokumen',placeholder:'Nomor, sales, bank, catatan…'},{key:'companyId',label:'Perusahaan',type:'select',options:companyOptions.value},{key:'branchId',label:'Cabang',type:'select',options:getBranchOptionsForCompany(branches.value,auth,filter.companyId),disabled:!filter.companyId},{key:'status',label:'Status',type:'select',options:statusOptions.value.map(v=>({value:v,label:labels[v]||v}))},{key:'from',label:'Dari tanggal',type:'date'},{key:'to',label:'Sampai tanggal',type:'date'}]);
function resetListFilters(){Object.assign(filter,{search:'',status:'',from:'',to:'',companyId:'',branchId:'',page:1});}
function applyListFilters(){error.value=filter.from&&filter.to&&filter.from>filter.to?'Rentang tanggal tidak valid.':'';filter.page=1;}
function exportList({format,filename}){
 if(busy.value)return;
 const columns=['Nomor','Tanggal','Perusahaan','Cabang','Sales / LPH','Bank / Sumber','Nominal','Status','Keterangan'];
 const records=filteredList.value.map(r=>[r.number||r.reference||r.id,workflowDate(r.received_date||r.receipt_date||r.tanggal||r.requested_at),companies.value.find(c=>String(c.id)===String(r.id_perusahaan))?.nama||r.id_perusahaan,branches.value.find(b=>String(b.id)===String(r.id_cabang))?.nama||r.id_cabang,r.nama_sales||r.kode_lph||'',r.bank||labels[r.kind]||'',Number(r.amount||r.total||0),labels[r.status||r.approval]||r.status||r.approval,r.description||r.reason||r.notes||'']);
 if(format==='csv'){downloadCsv(columns,records,filename);return;}
 const ctx=reportContext(filter,companies.value,branches.value,auth.user);
 if(!showFinancialPrint(filename,financialTableHtml(title.value,ctx,columns,records)))error.value='Izinkan pop-up untuk membuka hasil cetak.';
}

const canCreateFee = computed(() => allowed('finance.workflow.configure') || allowed('finance.fees.create'));
const canEditFee = computed(() => allowed('finance.workflow.configure') || allowed('finance.fees.update'));
const canDeleteFee = computed(() => allowed('finance.fees.delete'));
const showSupportingAudit = ref(false);
const journalViewRows = computed(() => tab.value==='journals' ? visibleJournals(list.value,showSupportingAudit.value) : list.value);
const supportingJournalCount = computed(() => tab.value==='journals' ? list.value.filter(isSupportingJournal).length : 0);
const filteredList = computed(() => journalViewRows.value.filter(row => {
  const text = [row.reference,row.number,row.kode_lph,row.nama_sales,row.bank,row.description,row.notes,row.reason].filter(Boolean).join(' ').toLowerCase();
  const date = workflowDate(row.received_date || row.receipt_date || row.tanggal || row.requested_at);
  return (!filter.companyId||String(row.id_perusahaan)===String(filter.companyId))&&(!filter.branchId||String(row.id_cabang)===String(filter.branchId))&&(!filter.search || text.includes(filter.search.toLowerCase())) && (!filter.status || [row.status,row.approval,row.giro_status,row.allocation_status,row.journal_type].includes(filter.status)) && (!filter.from || date>=filter.from) && (!filter.to || date<=filter.to);
}));
const pageCount = computed(() => Math.max(1,Math.ceil(filteredList.value.length/50)));
const pageRows = computed(() => filteredList.value.slice((filter.page-1)*50,filter.page*50));
const statusOptions = computed(() => [...new Set([
  tab.value === 'receipts' ? initialStatus : '',
  ...journalViewRows.value.flatMap(r => [r.status,r.approval,r.giro_status,r.allocation_status,r.journal_type])
].filter(Boolean))]);
const listTotal = computed(() => filteredList.value.reduce((total,row) => total+Number(row.amount || row.total || 0),0));
const availableTotal = computed(() => filteredList.value.reduce((total,row) => total+Number(row.remaining || 0),0));
const receiptSales = computed(() => {
  const activeIds = new Set(activeSalesRows(sales.value).map(row => String(row.id_sales || row.sales_id || '')));
  return receiptSalesOptions(lphs.value).filter(option => activeIds.has(String(option.value)));
});
const returnedLphs = computed(() => receiptLphOptions(lphs.value, form.sales_filter, form.edit_id ? form.id_lph : ''));
const journalTotals = computed(() => filteredList.value.flatMap(r => r.lines || []).reduce((s,l) => ({debit:s.debit+Number(l.debit || 0),credit:s.credit+Number(l.kredit || 0)}),{debit:0,credit:0}));
const clearingCandidates = computed(() => funds.value.filter(f => f.kind==='TRANSFER' && f.transaction_type!=='CREDIT' && f.approval==='APPROVED' && Number(f.remaining)===Number(f.amount) && Number(f.amount)===Number(detail.value?.amount) && String(f.id_perusahaan)===String(detail.value?.id_perusahaan) && String(f.id_cabang)===String(detail.value?.id_cabang)));
let accountsSequence = 0;
const accountOptions = computed(() => accounts.value
  .filter(a => String(a.id_perusahaan) === String(settings.company) && a.is_active !== false)
  .map(a => ({ value: String(a.id_coa), label: `${a.nomor_akun} — ${a.nama_akun}` })));
const mappingCoaOptions = computed(() => {
  const parents=new Set(mappingCoas.value.map(a=>String(a.parent_id || '')).filter(Boolean));
  return mappingCoas.value
    .filter(a=>String(a.id_perusahaan)===String(mappingRow.value?.id_perusahaan) && a.is_active!==false && !parents.has(String(a.id_coa)))
    .map(a=>({value:String(a.id_coa),label:`${a.nomor_akun} — ${a.nama_akun}`}));
});
const visibleMappingCandidates = computed(() => mappingCandidates.value.filter(row => {
  const text=[row.kode_mutasi,row.nama_bank,row.nomor_rekening,row.nama_perusahaan,row.nama_cabang,row.keterangan,row.deskripsi].filter(Boolean).join(' ').toLowerCase();
  const day=workflowDate(row.tanggal_mutasi);
  return (!filter.companyId||String(row.id_perusahaan)===String(filter.companyId))
    && (!filter.branchId||String(row.id_cabang)===String(filter.branchId))
    && (!filter.search||text.includes(filter.search.toLowerCase()))
    && (!filter.from||day>=filter.from)&&(!filter.to||day<=filter.to);
}));
const mappingTargetSide = computed(() => Number(mappingRow.value?.tipe)===1 ? 'CREDIT' : 'DEBIT');
const mappingLinesCents = computed(() => mappingForm.lines.reduce((sum,line) => {
  const amount = Number(line.amount || 0);
  return sum + (Number.isFinite(amount) ? Math.round(amount * 100) : 0);
}, 0));
const mappingLinesTotal = computed(() => mappingLinesCents.value / 100);
const mappingAmountMatches = computed(() => Boolean(mappingRow.value)
  && mappingLinesCents.value === Math.round(Number(mappingRow.value.nominal_mutasi || 0) * 100));
const purposes = { CASH: 'Kas', BANK: 'Bank', GIRO: 'Piutang Giro', CLEARING: 'Penerimaan Belum Teridentifikasi (pemetaan lama)', OUTGOING_CLEARING: 'Pembayaran Belum Teridentifikasi (bank masuk/keluar & pembayaran SO)', RECEIVABLE: 'Piutang Usaha', ADVANCE: 'Uang Muka', RETURN: 'Retur', FEE: 'Biaya Lain' };
const labels = { CASH: 'Tunai', TRANSFER: 'Non Tunai', GIRO: 'Giro', ADVANCE: 'Uang Muka', RETURN: 'Retur', PENDING: 'Menunggu approval', APPROVED: 'Disetujui', DRAFT: 'Draft', FINALIZED: 'Finalized', CANCEL_REQUESTED: 'Pengajuan batal', CANCELLED: 'Cancelled', REJECTED: 'Ditolak', NOT_CLEARED: 'Belum cair', CLEARED: 'Cair', BOUNCED: 'Ditolak bank', ALLOCATED:'Terpakai', PARTIAL:'Terpakai sebagian', UNIDENTIFIED:'Belum dialokasikan', DEBIT:'Debit / dana masuk', CREDIT:'Kredit / dana keluar', MANUAL:'Manual', IMPORT:'Import', LPH:'Pengembalian LPH' };
const money = v => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(Number(v || 0));
const shownDate = v => v ? new Date(v).toLocaleDateString('id-ID') : '—';
const companyOptions = computed(() => getCompanyOptionsForScope(companies.value, auth));
const branchOptions = computed(() => getBranchOptionsForCompany(branches.value, auth, form.id_perusahaan, false, companies.value));
const optionRows = (rows, label) => rows.map(r => ({ value: String(r.id), label: label(r) }));
const salesOptions = computed(() => depositSalesOptions(activeSalesRows(sales.value), form.id_cabang));
const customers=ref([]),customersLoading=ref(false);
const customerOptions=computed(()=>customers.value.map(c=>({value:String(c.id),label:`${c.kode || ''} — ${c.nama}`})));
let customerSequence=0;
async function loadCustomers(){
  const seq=++customerSequence;customers.value=[];
  if(form.kind!=='GIRO' || !form.id_perusahaan || !form.id_cabang){customersLoading.value=false;return;}
  customersLoading.value=true;
  try{const rows=normalizeList(unwrapResponse(await workflowGet('fund-customers',{id_perusahaan:form.id_perusahaan,id_cabang:form.id_cabang})));if(seq===customerSequence){customers.value=rows;if(!rows.some(c=>String(c.id)===String(form.id_customer)))form.id_customer='';}}
  catch(e){if(seq===customerSequence)error.value=normalizeError(e);}
  finally{if(seq===customerSequence)customersLoading.value=false;}
}
const actorId = computed(() => String(auth.user?.id_user || auth.user?.id || auth.user?.user_id || ''));
const canFinalize = row => allowed('finance.receipts.approve') && row.status === 'DRAFT';
const journalPaymentDocuments = row => (row.payment_settlements || []).filter(doc=>Number(doc.view_journal_id || doc.payment_journal_id || row.id_jurnal)===Number(row.id_jurnal));
const collectionSummary=computed(()=>{
  const totals={CASH:0,TRANSFER:0,GIRO:0};
  for(const c of lp.value?.claims || []) if(c.method in totals) totals[c.method]+=Math.round(Number(c.amount)*100);
  return {total:(totals.CASH+totals.TRANSFER+totals.GIRO)/100,...Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,v/100]))};
});
let refreshSequence = 0;
async function refresh(background = false) {
  background = background === true;
  const refreshIsCurrent = refreshRefresh(background, []);
  const seq = ++refreshSequence; if (!background) { busy.value = true; error.value = ''; }
  try {
    const mode = tab.value;
    let response;
    if (mode === 'mobile') response = await mobileWorkflow('get', 'lphs');
    else if (mode === 'settings') response = await workflowGet('settings');
    else if (mode === 'fees') response = await workflowGet('fee-types');
    else response = await workflowGet(mode === 'cancel' ? 'cancellations' : mode === 'journals' ? 'journals' : fundKind.value ? 'funds' : 'receipts');
    if (seq !== refreshSequence || (background && !refreshIsCurrent())) return;
    list.value = normalizeList(unwrapResponse(response));
    if(mode==='journals') list.value=list.value.map(r=>({...r,journal_type:workflowJournalType(r)}));
    if (!background) checkedReceipts.value=[];
    if (fundKind.value) {
      list.value = list.value.filter(r => r.kind === fundKind.value && (mode !== 'transfer' || r.transaction_type !== 'CREDIT'));
    }
    if(mode==='bank-input'){
      mappingError.value='';mappingCandidates.value=[];
      try{mappingCandidates.value=normalizeList(unwrapResponse(await workflowGet('mutations/mapping-candidates')));}
      catch(e){mappingError.value=normalizeError(e,'Mutasi yang dapat dipetakan belum bisa dimuat.');}
    }else{mappingCandidates.value=[];mappingError.value='';}
    if (['settings','fees'].includes(mode)) await loadFees(settings.company);
  } catch (e) { if (!background && seq === refreshSequence) { list.value = []; error.value = normalizeError(e); } }
  finally { if (!background && seq === refreshSequence) busy.value = false; }
}
async function openMutationMapping(row){
  if(!allowed('finance.bank-input.map')||!row?.can_map)return;
  mappingRow.value=row;mappingError.value='';mappingCoas.value=[];
  mappingForm.lines=[{id_coa:'',amount:String(row.nominal_mutasi),description:''}];
  modal.value='mutation-map';mappingLoading.value=true;
  try{
    const response=await getCoaCatalog({id_perusahaan:row.id_perusahaan,is_active:'true','no-paginate':'true',field:'nomor_akun',order:'asc'});
    mappingCoas.value=normalizeList(unwrapResponse(response));
  }catch(e){mappingError.value=normalizeError(e,'Daftar akun COA belum bisa dimuat.');}
  finally{mappingLoading.value=false;}
}
function addMappingLine(){if(mappingForm.lines.length<50)mappingForm.lines.push({id_coa:'',amount:'',description:''});}
function removeMappingLine(index){if(mappingForm.lines.length>1)mappingForm.lines.splice(index,1);}
async function saveMutationMapping(){
  if(!mappingRow.value||!allowed('finance.bank-input.map'))return;
  const totalCents=Math.round(Number(mappingRow.value.nominal_mutasi||0)*100);
  if(Math.round(mappingLinesTotal.value*100)!==totalCents){mappingError.value='Total COA tujuan harus sama dengan nominal mutasi.';return;}
  if(mappingForm.lines.some(line=>!line.id_coa||Number(line.amount)<=0)){mappingError.value='Lengkapi COA dan nominal positif pada setiap baris.';return;}
  await action(()=>workflowPost(`mutations/${mappingRow.value.id_mutasi}/map`,{lines:mappingForm.lines.map(line=>({id_coa:line.id_coa,amount:line.amount,description:line.description}))}),'Mutasi dipetakan dan jurnal seimbang berhasil dibuat.');
}
async function action(fn, message) {
  if (busy.value) return;
  busy.value = true; error.value = ''; success.value = '';
  try { await fn(); success.value = message; modal.value = ''; await refresh(); }
  catch (e) { error.value = normalizeError(e); }
  finally { busy.value = false; }
}
async function masters() {
  const values = await Promise.all([getCompanies(), getBranches(), getSales({ status: 'all' })]);
  [companies.value, branches.value, sales.value] = values.map(r => normalizeList(unwrapResponse(r)));
  // Branch master uses `id`; the login-scope helper expects `id_cabang`.
  branches.value = branches.value.map(row => ({...row, id_cabang:row.id_cabang || row.id}));
}
function resetForm(values = {}) { Object.keys(form).forEach(k => delete form[k]); Object.assign(form, values); quote.value = null; }
async function newFund(row = null) {
  try {
    await masters();
    resetForm({ kind: fundKind.value, id_perusahaan:'', id_cabang:'', id_sales:'', reference:'', bank:'', account_name:'', amount:'',description:'',notes:'',transaction_type:'DEBIT', client_key:crypto.randomUUID(), ...row, received_date:row?.received_date ? toLocalDateInputValue(new Date(row.received_date)) : toLocalDateInputValue(), due_date:row?.due_date ? toLocalDateInputValue(new Date(row.due_date)) : '', edit_id:row?.id });
    modal.value = 'fund';
  } catch(e) { error.value = normalizeError(e); }
}
async function importBank() {
  try { await masters();resetForm({id_perusahaan:'',id_cabang:''});modal.value='bank-file'; }
  catch(e) { error.value = normalizeError(e); }
}
async function bankImported(result){modal.value='';success.value=`${result.created} mutasi diimpor; ${result.skipped} duplikat dilewati.`;await refresh();}
async function newReceipt(row = null) {
  busy.value = true; error.value = '';
  try {
    const [lphResponse, directResponse] = await Promise.all([
      workflowGet('lphs', row ? {} : {receipt_eligible:true}),
      workflowGet('direct-invoices')
    ]);
    lphs.value = normalizeList(unwrapResponse(lphResponse));
    directInvoices.value = normalizeList(unwrapResponse(directResponse));
    funds.value = [];
    resetForm({ id_lph: row?.id_lph || '',direct_invoice_id: row?.direct_invoice_id || '', origin: row?.direct_invoice_id ? 'direct' : 'lph',id_sales:'',sales_filter:'', number: row?.number || '', receipt_date:toLocalDateInputValue(), client_key:crypto.randomUUID(), invoices:[], edit_id:row?.id });
    lp.value = null; modal.value = 'receipt';
    if (row) {
      await selectLph();
      const original=unwrapResponse(await workflowGet(`receipts/${row.id}`));
      for (const invoice of form.invoices) {
        invoice.selected=original.invoices.some(i => String(i.id_faktur)===String(invoice.id));
        invoice.sources=original.allocations.filter(a => String(a.id_faktur)===String(invoice.id) && a.id_source).map(a => ({id_source:a.id_source,amount:String(a.amount)}));
        invoice.fees=original.allocations.filter(a => String(a.id_faktur)===String(invoice.id) && a.id_fee_type).map(a => ({id_fee_type:a.id_fee_type,amount:String(a.amount)}));
        const legacy=original.allocations.find(a=>String(a.id_faktur)===String(invoice.id) && !a.id_source && !a.id_fee_type);
        invoice.legacy_fee=legacy ? {name:legacy.fee_name,amount:String(legacy.amount)} : null;
        invoice.excess_treatment=original.invoices.find(i => String(i.id_faktur)===String(invoice.id))?.excess_treatment || 'ADVANCE';
      }
    }
  } catch(e) { error.value = normalizeError(e); }
  finally { busy.value = false; }
}
let receiptContextSequence = 0;
function changeReceiptOrigin() {
  form.id_lph = '';
  form.direct_invoice_id = '';
  return selectLph();
}
async function selectLph() {
  const sequence = ++receiptContextSequence;
  const isDirect = form.origin === 'direct';
  const selectedId = isDirect ? form.direct_invoice_id : form.id_lph;
  quote.value = null; lp.value = null; form.invoices = []; form.id_sales = ''; funds.value = []; error.value = '';
  if (!selectedId) return;
  try {
    const [header, fundResponse] = await Promise.all([
      workflowGet(isDirect ? `direct-invoices/${selectedId}` : `lphs/${selectedId}/detail`),
      workflowGet('funds', isDirect ? {direct_invoice_id:selectedId} : {id_lph:selectedId})
    ]);
    if (sequence !== receiptContextSequence) return;
    const selected = unwrapResponse(header);
    const fees = isDirect ? [] : normalizeList(unwrapResponse(await workflowGet('fee-types',{id_perusahaan:selected.id_perusahaan})));
    if (sequence !== receiptContextSequence) return;
    lp.value = {...selected,nama_sales:selected.nama_sales || lphs.value.find(l=>String(l.id)===String(selectedId))?.nama_sales};
    form.id_sales = String(selected.id_sales);
    funds.value = normalizeList(unwrapResponse(fundResponse));
    feeTypes.value = fees;
    form.invoices = receiptInvoices(lp.value, !!form.edit_id).map(i => ({
      ...i, selected:isDirect, sources:[], fees:[], excess_treatment:'ADVANCE'
    }));
  } catch(e) { if (sequence === receiptContextSequence) error.value = normalizeError(e); }
}
async function rejectDirectClaims(reason) {
  await action(() => workflowPost(`direct-invoices/${form.direct_invoice_id}/reject`, {reason}),
    'Catatan penerimaan ditolak. Sales dapat mencatat ulang.');
}
function payload() {
  const invalid=receiptFormError(form);
  if(invalid)throw new Error(invalid);
  return receiptPayload(form);
}
async function preview() {
  error.value = ''; quote.value = null; busy.value = true;
  try { quote.value = unwrapResponse(await workflowPost('receipts/preview', payload())); }
  catch(e) { error.value = normalizeError(e); }
  finally { busy.value = false; }
}
async function openDetail(row) {
  error.value = ''; busy.value = true;
  try { detail.value = unwrapResponse(await workflowGet(`receipts/${row.id}`)); modal.value = 'detail'; }
  catch(e) { error.value = normalizeError(e); }
  finally { busy.value = false; }
}
async function ask(row, operation) {
  error.value='';detail.value = row; resetForm({ reason:'', note:'', id_mutasi:'',id_payment_source:'', reconciliation_checked:false, clearing_reference:`CLR-${row.id}` });
  if (operation==='clear') { try { funds.value=normalizeList(unwrapResponse(await workflowGet('funds'))); } catch(e){error.value=normalizeError(e);return;} }
  modal.value = operation;
}
async function openFundDetail(row) { busy.value=true;error.value='';try {detail.value=unwrapResponse(await workflowGet(`funds/${row.id}`));modal.value='fund-detail';} catch(e){error.value=normalizeError(e);} finally{busy.value=false;} }
let feeSequence=0;
async function loadFees(company) {
  const sequence=++feeSequence;feeTypes.value=[];
  const rows=company ? normalizeList(unwrapResponse(await workflowGet('fee-types',{id_perusahaan:company}))) : [];
  if(sequence===feeSequence)feeTypes.value=rows;
}
async function editFee(row=null) {
  error.value='';
  resetForm({id_perusahaan:settings.company,code:'',name:'',id_coa:'',max_amount:'0',is_active:true,requires_approval:false,...row,edit_id:row?.id});
  form.id_coa=String(form.id_coa || '');modal.value='fee';
  await loadAccounts(form.id_perusahaan);
}
async function viewFee(row) {
  error.value='';busy.value=true;
  try { detail.value=unwrapResponse(await workflowGet(`fee-types/${row.id}`));modal.value='fee-detail'; }
  catch(e) { error.value=normalizeError(e); } finally { busy.value=false; }
}
function deleteFee(row) { detail.value=row;error.value='';modal.value='fee-delete'; }
async function cancelBatch() {
  busy.value=true;error.value='';
  try{cancellationCandidates.value=normalizeList(unwrapResponse(await workflowGet('receipts'))).filter(r=>r.status==='FINALIZED');resetForm({ids:[...checkedReceipts.value],reason:''});modal.value='cancel-batch';}
  catch(e){error.value=normalizeError(e);}finally{busy.value=false;}
}
async function openMobile(row) {
  busy.value = true; error.value = '';
  try { lp.value = unwrapResponse(await mobileWorkflow('get', `lphs/${row.id}`)); resetForm({ id_faktur:'', method:'CASH', amount:'', giro_number:'', bank:'', due_date:'', cash_transfer:'0', checked:lp.value.invoices.map(i=>i.id), client_key:crypto.randomUUID() }); modal.value = 'mobile'; }
  catch(e) { error.value = normalizeError(e); }
  finally { busy.value = false; }
}
async function configuration() {
  try { await masters(); if (settings.company) await loadAccounts(settings.company); }
  catch(e) { error.value = normalizeError(e); }
}
async function loadAccounts(company) {
  const sequence = ++accountsSequence;
  accounts.value = []; accountsError.value = ''; accountsLoading.value = false;
  if (!company || !['settings','fees'].includes(tab.value)) return;
  accountsLoading.value = true;
  try {
    const response = tab.value==='fees'
      ? await workflowGet('fee-accounts',{id_perusahaan:company})
      : await getCoaCatalog({ id_perusahaan: company, is_active: 'true', 'no-paginate': 'true', field: 'nomor_akun', order: 'asc' });
    if (sequence === accountsSequence) accounts.value = normalizeList(unwrapResponse(response));
  } catch(e) {
    if (sequence === accountsSequence) accountsError.value = normalizeError(e, 'Daftar COA belum bisa dimuat.');
  } finally { if (sequence === accountsSequence) accountsLoading.value = false; }
}
watch(() => settings.company, company => {
  const found = list.value.find(r => String(r.id_perusahaan) === String(company));
  settings.enabled = found?.enabled || false; settings.max_fee = String(found?.max_fee ?? 2900); settings.accounts = { ...(found?.accounts || {}) };
  loadAccounts(company);
  loadFees(company).catch(e=>{error.value=normalizeError(e);});
});
watch(() => form.id_perusahaan, () => { if (!branchOptions.value.some(b => b.value === String(form.id_cabang))) form.id_cabang = ''; });
watch(() => form.id_cabang, () => { if (modal.value === 'fund' && !salesOptions.value.some(s => s.value === String(form.id_sales))) form.id_sales = ''; });
watch(()=>[form.kind,form.id_perusahaan,form.id_cabang],loadCustomers);
watch(() => form.invoices, () => { quote.value = null; }, { deep:true });
watch(() => [filter.search,filter.status,filter.from,filter.to],()=>{filter.page=1;});
watch(showSupportingAudit,()=>{filter.page=1;if(!showSupportingAudit.value && !statusOptions.value.includes(filter.status))filter.status='';});
watch(pageCount,count=>{filter.page=Math.min(filter.page,count);});
watch(() => form.sales_filter,()=>{if(modal.value==='receipt' && !form.edit_id && form.id_lph && !returnedLphs.value.some(l=>String(l.id)===String(form.id_lph))){form.id_lph='';selectLph();}});
watch(tab, async () => { modal.value = '';showSupportingAudit.value=false;Object.assign(filter,{search:'',status:'',from:'',to:'',page:1}); await refresh(); if (['settings','fees'].includes(tab.value)) await configuration(); });
onMounted(async () => { await Promise.all([refresh(), masters().catch(e => { error.value = normalizeError(e, 'Referensi filter belum dapat dimuat.'); })]); if (['settings','fees'].includes(tab.value)) await configuration(); });
</script>

<template>
  <div class="space-y-5">
    <BankImportModal :open="modal==='bank-file'" :form="form" :companies="companyOptions" :branches="branchOptions" @close="modal=''" @imported="bankImported"/>
    <PageHeader :title="title">
      <button class="btn-secondary" :disabled="busy" @click="refresh">Muat ulang</button>
      <button v-if="['cash','bank-input','giro'].includes(tab) && allowed('finance.funds.create')" class="btn-primary" :disabled="busy" @click="newFund()">{{ tab === 'bank-input' ? 'Input Manual' : 'Tambah Setoran' }}</button>
      <button v-if="tab === 'bank-input' && allowed('finance.funds.create')" class="btn-secondary" :disabled="busy" @click="importBank">Import Mutasi</button>
      <button v-if="tab === 'receipts' && allowed('finance.receipts.create')" class="btn-primary" :disabled="busy" @click="newReceipt()">Buat Kuitansi</button>
      <button v-if="tab==='cancel' && allowed('finance.receipts.cancel')" class="btn-primary" :disabled="busy" @click="cancelBatch">Buat Pengajuan Pembatalan</button>
      <button v-if="!['settings','fees','mobile','journals'].includes(tab)" class="btn-secondary" :disabled="busy" @click="exportOpen=true">Ekspor &amp; Cetak</button>
    </PageHeader>
    <p v-if="error" role="alert" class="rounded-xl bg-rose-50 p-4 text-rose-800">{{ error }}</p>
    <p v-if="success" role="status" class="rounded-xl bg-emerald-50 p-4 text-emerald-800">{{ success }}</p>
    <p v-if="busy" role="status">Memproses…</p>
    <section v-if="!['settings','fees','mobile'].includes(tab)" class="space-y-3">
      <FinanceFilterBar :model-value="filter" :fields="filterFields" @update:model-value="Object.assign(filter,$event)" @submit="applyListFilters" @reset="resetListFilters" />
      <template v-if="tab==='journals'">
        <label class="flex items-center gap-2 text-sm"><input v-model="showSupportingAudit" type="checkbox" /> Tampilkan jurnal pendukung/audit</label>
        <p class="text-xs text-slate-500">{{ showSupportingAudit ? 'Termasuk jurnal pendukung untuk audit.' : `${supportingJournalCount} jurnal pendukung disembunyikan dari daftar ini.` }} Total mengikuti jurnal yang ditampilkan. Buku besar dan neraca tetap lengkap.</p>
      </template>
      <div class="flex flex-wrap gap-6 text-sm"><span>Dokumen: <b>{{ filteredList.length }}</b></span><template v-if="['cash','transfer','giro','receipts'].includes(tab)"><span>Total: <b>{{ money(listTotal) }}</b></span><span v-if="tab!=='receipts'">Belum dialokasikan: <b>{{ money(availableTotal) }}</b></span></template><template v-if="tab==='journals'"><span>Total Debit: <b>{{ money(journalTotals.debit) }}</b></span><span>Total Kredit: <b>{{ money(journalTotals.credit) }}</b></span><b>{{ Math.abs(journalTotals.debit-journalTotals.credit)<0.01 ? 'SEIMBANG' : 'ADA SELISIH' }}</b></template></div>
    </section>
    <p v-if="tab === 'transfer'" class="text-sm">Daftar dana masuk (Debit). Pencatatan dilakukan melalui menu Mutasi Bank.</p>
    <div v-if="fundKind" class="panel overflow-x-auto p-4">
      <table class="w-full text-left text-sm"><thead><tr><th>Referensi / Bank</th><th>{{ fundKind==='TRANSFER' ? 'Tanggal' : 'Tanggal / Sales / Customer' }}</th><th>Deskripsi / Catatan</th><th>Nominal / Sisa</th><th>Status / Alokasi</th><th>Aksi</th></tr></thead><tbody>
        <tr v-for="row in pageRows" :key="row.id" class="border-t border-slate-400/20"><td class="py-4 pr-3"><b>{{ row.reference }}</b><p>{{ row.bank }}</p><p>{{ row.account_name }}</p><small>{{ labels[row.origin] }}</small></td><td class="pr-3">{{ shownDate(row.received_date) }}<p v-if="row.kind!=='TRANSFER'">{{ row.nama_sales || '—' }}</p><p v-if="row.kind==='GIRO'">Customer: {{ row.nama_customer || 'Belum ditentukan' }}</p><p v-if="row.due_date">Jatuh tempo: {{ shownDate(row.due_date) }}</p></td><td class="pr-3"><p>{{ row.description || '—' }}</p><p>{{ row.notes }}</p><small v-if="row.kind==='TRANSFER'">{{ labels[row.transaction_type || 'DEBIT'] }}</small></td><td class="pr-3">{{ money(row.amount) }}<p>Sisa: {{ money(row.remaining) }}</p><small v-if="Number(row.held_amount)">Ditahan draft: {{ money(row.held_amount) }}</small></td><td class="pr-3">{{ labels[row.approval] }}<p>{{ labels[row.allocation_status] }}</p><p>{{ labels[row.giro_status] }} <b v-if="row.overdue" class="text-rose-600">Lewat jatuh tempo</b></p></td><td><div class="flex flex-wrap gap-2">
          <button class="btn-secondary" :disabled="busy" @click="openFundDetail(row)">Detail & Tujuan</button>
          <button v-if="row.kind === 'CASH' && row.approval === 'PENDING' && allowed('finance.funds.approve')" class="btn-primary" :disabled="busy" @click="action(() => workflowPost(`funds/${row.id}/approve`), 'Setoran disetujui Kasir; jurnal penerimaan tercatat.')">Approve Kasir</button>
          <button v-if="row.giro_status === 'NOT_CLEARED' && allowed('finance.giro.clear')" class="btn-primary" :disabled="busy" @click="ask(row, 'clear')">Pencairan</button>
          <button v-if="row.giro_status === 'NOT_CLEARED' && allowed('finance.giro.bounce')" class="btn-secondary" :disabled="busy" @click="ask(row, 'bounce')">Tolak Giro</button>
          <button v-if="tab !== 'transfer' && Number(row.remaining) === Number(row.amount) && allowed('finance.funds.update') && !row.id_lph && !row.id_mutasi && !['CLEARED','BOUNCED'].includes(row.giro_status)" class="btn-secondary" :disabled="busy" @click="newFund(row)">Edit</button>
          <button v-if="tab !== 'transfer' && Number(row.remaining) === Number(row.amount) && allowed('finance.funds.delete') && !row.id_lph && !row.id_mutasi && !['CLEARED','BOUNCED'].includes(row.giro_status)" class="btn-secondary" :disabled="busy" @click="ask(row,'delete')">Hapus</button>
        </div></td></tr>
      </tbody></table>
      <p v-if="!list.length && !busy" class="py-6">Belum ada setoran pada alur kuitansi ini.</p>
    </div>
    <section v-if="tab==='bank-input'" class="panel space-y-4 p-5">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div><h2 class="text-lg font-semibold">Mutasi Bank Belum Dipakai</h2><p class="mt-1 text-sm text-slate-500">Petakan transaksi yang belum dialokasikan ke satu atau beberapa COA. Dana masuk mengkredit COA tujuan; dana keluar mendebit COA tujuan.</p></div>
        <span class="rounded-full bg-slate-500/10 px-3 py-1 text-sm">{{ visibleMappingCandidates.length }} mutasi</span>
      </div>
      <p v-if="mappingError" role="alert" class="rounded-xl bg-rose-50 p-3 text-rose-800">{{ mappingError }}</p>
      <div class="overflow-x-auto rounded-xl border border-slate-400/20">
        <table class="w-full min-w-[900px] text-left text-sm">
          <thead><tr><th>Tanggal / Tipe</th><th>Referensi</th><th>Perusahaan / Cabang</th><th>Rekening Bank</th><th class="text-right">Nominal</th><th>COA Bank</th><th>Aksi</th></tr></thead>
          <tbody>
            <tr v-for="row in visibleMappingCandidates" :key="row.id_mutasi" class="border-t border-slate-400/20 align-top">
              <td class="py-3 pr-3">{{ shownDate(row.tanggal_mutasi) }}<p>{{ Number(row.tipe)===1 ? 'Dana masuk' : 'Dana keluar' }}</p></td>
              <td class="pr-3"><b>{{ row.kode_mutasi }}</b><p>{{ row.keterangan || row.deskripsi || '—' }}</p></td>
              <td class="pr-3">{{ row.nama_perusahaan || row.id_perusahaan }}<p>{{ row.nama_cabang || row.id_cabang }}</p></td>
              <td class="pr-3">{{ row.nama_bank }}<p>{{ row.nomor_rekening }} · {{ row.nama_pemilik }}</p></td>
              <td class="whitespace-nowrap text-right">{{ money(row.nominal_mutasi) }}</td>
              <td class="pr-3">{{ row.bank_coa_code ? `${row.bank_coa_code} — ${row.bank_coa_name}` : 'Belum terhubung ke COA bank' }}</td>
              <td><button v-if="allowed('finance.bank-input.map')" class="btn-primary" :disabled="busy || !row.can_map" :title="row.can_map ? 'Petakan mutasi' : 'Hubungkan rekening ke COA bank aktif terlebih dahulu'" @click="openMutationMapping(row)">Petakan</button><span v-else class="text-slate-500">Tidak ada akses</span></td>
            </tr>
            <tr v-if="!visibleMappingCandidates.length"><td colspan="7" class="py-8 text-center text-slate-500">Tidak ada mutasi belum terpakai yang sesuai filter.</td></tr>
          </tbody>
        </table>
      </div>
      <p class="text-xs text-slate-500">Mutasi yang sudah dipetakan atau dipakai transaksi lain tidak muncul di daftar. Pemetaan membuat satu jurnal seimbang dan mengunci baris mutasi agar tidak diposting dua kali.</p>
    </section>
    <div v-if="tab === 'receipts'" class="panel overflow-x-auto p-4"><button v-if="allowed('finance.receipts.cancel')" class="btn-secondary mb-4" :disabled="busy || !checkedReceipts.length" @click="cancelBatch">Ajukan Batal Terpilih ({{ checkedReceipts.length }})</button><table class="w-full text-left text-sm"><thead><tr><th>Pilih</th><th>No. Kuitansi</th><th>Asal Kuitansi</th><th>Tanggal</th><th>Nominal</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
      <tr v-for="row in pageRows" :key="row.id" class="border-t border-slate-400/20"><td><input v-if="row.status==='FINALIZED' && allowed('finance.receipts.cancel')" v-model="checkedReceipts" type="checkbox" :value="row.id" :aria-label="`Pilih ${row.number}`"/></td><td class="py-4">{{ row.number }}</td><td>{{ row.direct_invoice_id ? 'Faktur Tunai' : row.kode_lph }}</td><td>{{ shownDate(row.receipt_date) }}</td><td>{{ money(row.total) }}</td><td>{{ labels[row.status] }}</td><td><div class="flex flex-wrap gap-2"><button class="btn-secondary" :disabled="busy" @click="openDetail(row)">{{ canFinalize(row) ? 'Tinjau & Finalisasi' : 'Rincian' }}</button><button v-if="row.status === 'FINALIZED' && allowed('finance.receipts.cancel')" class="btn-secondary" :disabled="busy" @click="ask(row, 'cancel')">Ajukan Batal</button><button v-if="row.status === 'CANCELLED' && allowed('finance.receipts.update') && String(row.created_by) === actorId" class="btn-secondary" :disabled="busy" @click="newReceipt(row)">Edit Ulang</button></div></td></tr>
    </tbody></table><p v-if="!list.length && !busy" class="py-6">Belum ada kuitansi. Buat LPH versi Kuitansi, minta sales menerima dan mengembalikannya, lalu catat setoran.</p></div>
    <div v-if="tab === 'cancel'" class="panel space-y-4 p-5"><article v-for="row in pageRows" :key="row.id" class="rounded-xl border border-slate-400/30 p-4"><b>{{ row.number }} · {{ labels[row.status] }}</b><p>{{ row.reason }}</p><p v-if="row.auto_giro" class="text-amber-600">Auto BG: giro ditolak bank</p><div class="mt-3 flex gap-2"><button v-if="row.status === 'DRAFT' && allowed('finance.receipts.cancel')" class="btn-primary" :disabled="busy" @click="action(() => workflowPost(`receipts/${row.id_receipt}/cancel`, { reason:row.reason }), 'Pembatalan diajukan ke supervisor.')">Ajukan ke SPV</button><template v-if="row.status === 'PENDING' && allowed('finance.receipts.cancel-approve') && String(row.created_by) !== actorId && String(row.requested_by) !== actorId"><button class="btn-primary" :disabled="busy" @click="ask(row,'cancel-approve')">Tinjau Pembatalan</button></template></div></article><p v-if="!list.length && !busy">Belum ada pengajuan pembatalan.</p></div>
    <section v-if="tab === 'settings'" class="panel space-y-4 p-5">
      <p>Pilih COA perusahaan yang sesuai. Tidak ada kode akun yang dibuat atau diasumsikan otomatis. LPH baru selalu menggunakan alur Kuitansi setelah pengaturan diaktifkan.</p>
      <AppSearchSelect v-model="settings.company" label="Perusahaan" :options="companyOptions"/>
      <p v-if="settings.company && !accountsError" class="text-sm" role="status">{{ accountsLoading ? 'Memuat akun COA…' : `${accountOptions.length} akun COA aktif tersedia. Cari berdasarkan nomor atau nama akun; gulir daftar untuk melihat hasil lainnya.` }}</p>
      <div v-if="accountsError" role="alert" class="flex items-center gap-3 text-sm text-rose-600">
        <span>{{ accountsError }}</span>
        <button type="button" class="btn-secondary" :disabled="accountsLoading" @click="loadAccounts(settings.company)">Coba lagi</button>
      </div>
      <div class="grid gap-4 md:grid-cols-2">
        <AppSearchSelect v-for="(label, purpose) in purposes" :key="`${settings.company}-${purpose}`"
          v-model="settings.accounts[purpose]" :label="label" :options="accountOptions"
          placeholder="Cari nomor atau nama akun COA" :clear-search-on-open="true"
          :loading="accountsLoading" :disabled="!settings.company || !!accountsError"
          empty-text="Tidak ada akun COA aktif yang cocok."/>
      </div>
      <label class="block">Batas Biaya Lain per faktur (Rp)<input v-model="settings.max_fee" type="number" min="0" step="0.01" class="field-control"/></label>
      <label class="flex items-center gap-2"><input v-model="settings.enabled" type="checkbox"/>Aktifkan alur kuitansi untuk perusahaan ini</label>
      <p class="text-sm">Transaksi baru memakai Pembayaran Belum Teridentifikasi: bank masuk mencatat debit Bank / kredit clearing, bank keluar debit clearing / kredit Bank, dan pembayaran SO debit clearing / kredit Piutang Usaha per nota. Pemetaan Penerimaan lama tetap disimpan untuk penelusuran jurnal historis.</p>
      <button class="btn-primary" :disabled="busy || !settings.company || accountsLoading || !!accountsError || Object.keys(purposes).some(p=>!settings.accounts[p])" @click="action(() => workflowPut('settings', { id_perusahaan:settings.company,accounts:settings.accounts,enabled:settings.enabled,max_fee:settings.max_fee }), 'Pengaturan tersimpan.')">Simpan Pengaturan</button>
    </section>
    <section v-if="tab==='journals'" class="panel space-y-4 p-5">
      <article v-for="row in pageRows" :key="row.id_jurnal" class="rounded-xl border border-slate-400/30 p-4">
        <h3 class="font-bold">{{ row.reference }} · {{ row.journal_type }}</h3><p v-if="!journalPaymentDocuments(row).length">{{ shownDate(row.tanggal) }} · {{ journalDisplayDescription(row.keterangan,showSupportingAudit) }}</p>
        <PaymentSettlementView class="mt-4" :documents="journalPaymentDocuments(row)" />
        <JournalPostingAudit :collapsible="!!journalPaymentDocuments(row).length" class="mt-4">
        <h4 v-if="journalPaymentDocuments(row).length" class="font-semibold">Posting asli jurnal #{{ row.id_jurnal }}</h4>
        <div class="overflow-x-auto">
          <table class="mt-3 w-full text-left text-sm">
            <thead><tr><th class="pr-3">Akun</th><th class="pr-3">Keterangan</th><th class="text-right">Debit</th><th class="pl-3 text-right">Kredit</th></tr></thead>
            <tbody>
              <tr v-for="line in row.lines" :key="line.id_jurnal_detail" class="align-top">
                <td class="min-w-[180px] py-2 pr-3">{{ line.kode_jurnal }} {{ line.nama_akun }}</td>
                <td class="min-w-[240px] whitespace-pre-line break-words py-2 pr-3">{{ journalLineDescription(line) }}</td>
                <td class="whitespace-nowrap py-2 text-right tabular-nums">{{ money(line.debit) }}</td>
                <td class="whitespace-nowrap py-2 pl-3 text-right tabular-nums">{{ money(line.kredit) }}</td>
              </tr>
            </tbody>
            <tfoot><tr class="border-t border-slate-400/30 font-bold"><td colspan="2" class="py-2">TOTAL</td><td class="whitespace-nowrap text-right tabular-nums">{{ money(row.lines.reduce((n,l)=>n+Number(l.debit || 0),0)) }}</td><td class="whitespace-nowrap pl-3 text-right tabular-nums">{{ money(row.lines.reduce((n,l)=>n+Number(l.kredit || 0),0)) }}</td></tr></tfoot>
          </table>
        </div>
        <RelatedReturnJournals class="mt-4" :rows="row.related_return_journals || []" />
        <PaymentVatSplitInfo v-if="showSupportingAudit" class="mt-4" :value="row.payment_vat_split || null" />
        </JournalPostingAudit>
      </article><p v-if="!list.length && !busy">Belum ada jurnal workflow.</p>
    </section>
    <section v-if="['settings','fees'].includes(tab)" class="panel space-y-4 p-5">
      <h3 class="text-lg font-semibold">Master Jenis Biaya Lain</h3>
      <AppSearchSelect v-if="tab==='fees'" v-model="settings.company" label="Perusahaan" :options="companyOptions"/>
      <p class="text-sm">Batas berlaku per jenis per faktur, termasuk jika jenis yang sama diisi pada beberapa baris. Diskon pelunasan khusus tidak dapat dipakai pada kuitansi biasa.</p>
      <button v-if="canCreateFee" class="btn-primary" :disabled="busy || !settings.company" @click="editFee()">Tambah Jenis Biaya</button>
      <div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead><tr><th>Jenis Biaya</th><th>Akun COA</th><th>Batas / Faktur</th><th>Status</th><th>Aksi</th></tr></thead><tbody><tr v-for="fee in feeTypes" :key="fee.id" class="border-t border-slate-400/30"><td class="py-3 pr-3"><b>{{ fee.name }}</b><p class="text-xs">{{ fee.code }}</p></td><td class="pr-3">{{ fee.id_coa ? `${fee.nomor_akun} — ${fee.nama_akun}` : 'Belum dipetakan' }}<p v-if="fee.id_coa && !fee.coa_active" class="text-amber-600">COA tidak aktif</p></td><td class="pr-3">{{ money(fee.max_amount) }}</td><td class="pr-3">{{ fee.is_active ? 'Aktif' : 'Nonaktif' }}{{ fee.requires_approval ? ' · Persetujuan khusus' : '' }}</td><td class="py-3"><div class="flex flex-wrap gap-2"><button class="btn-secondary" :disabled="busy" @click="viewFee(fee)">Detail</button><button v-if="canEditFee" class="btn-secondary" :disabled="busy" @click="editFee(fee)">Edit</button><button v-if="canDeleteFee" class="btn-secondary" :disabled="busy" @click="deleteFee(fee)">Hapus</button></div></td></tr><tr v-if="!feeTypes.length"><td colspan="5" class="py-6">{{ settings.company ? 'Belum ada jenis biaya.' : 'Pilih perusahaan terlebih dahulu.' }}</td></tr></tbody></table></div>
    </section>
    <nav v-if="!['settings','fees','mobile'].includes(tab)" aria-label="Halaman workflow" class="flex items-center justify-between gap-3"><button class="btn-secondary" :disabled="filter.page<=1 || busy" @click="filter.page--">Sebelumnya</button><span>Halaman {{ filter.page }} / {{ pageCount }} · {{ filteredList.length }} dokumen</span><button class="btn-secondary" :disabled="filter.page>=pageCount || busy" @click="filter.page++">Berikutnya</button></nav>
    <section v-if="tab === 'mobile'" class="panel space-y-4 p-5"><p>LPH milik akun Sales yang login. Klaim tidak mengurangi piutang sebelum Finance memfinalisasi kuitansi.</p><button v-for="row in list" :key="row.id" class="block w-full rounded-xl border border-slate-400/30 p-4 text-left" :disabled="busy" @click="openMobile(row)">{{ row.kode_lph }} · {{ row.status_dokumen }}</button><p v-if="!list.length && !busy">Belum ada LPH versi Kuitansi untuk sales ini.</p></section>

    <AppModal :open="modal==='mutation-map'" title="Pemetaan Manual Mutasi Bank" size="4xl" :hide-close="busy || mappingLoading" :close-on-backdrop="!busy && !mappingLoading" @close="modal=''">
      <div v-if="mappingRow" class="space-y-4">
        <div class="grid gap-3 rounded-xl border border-slate-400/20 p-4 md:grid-cols-3">
          <div><p class="text-xs uppercase text-slate-500">Mutasi</p><b>{{ mappingRow.kode_mutasi }}</b><p>{{ shownDate(mappingRow.tanggal_mutasi) }} · {{ Number(mappingRow.tipe)===1 ? 'Dana masuk' : 'Dana keluar' }}</p></div>
          <div><p class="text-xs uppercase text-slate-500">Perusahaan / Cabang</p><b>{{ mappingRow.nama_perusahaan }}</b><p>{{ mappingRow.nama_cabang }}</p></div>
          <div><p class="text-xs uppercase text-slate-500">Rekening / Nominal</p><b>{{ mappingRow.nama_bank }} · {{ mappingRow.nomor_rekening }}</b><p>{{ money(mappingRow.nominal_mutasi) }}</p></div>
        </div>
        <p class="text-sm">COA bank akan {{ Number(mappingRow.tipe)===1 ? 'didebit' : 'dikredit' }} sebesar nominal penuh. Baris di bawah menjadi sisi <b>{{ mappingTargetSide==='CREDIT' ? 'kredit' : 'debit' }}</b> dan jumlahnya harus sama dengan nominal mutasi.</p>
        <p v-if="mappingLoading" role="status">Memuat COA aktif…</p>
        <p v-if="mappingError" role="alert" class="rounded-xl bg-rose-50 p-3 text-rose-800">{{ mappingError }}</p>
        <div class="space-y-3">
          <div v-for="(line,index) in mappingForm.lines" :key="index" class="grid items-end gap-3 rounded-xl border border-slate-400/20 p-3 md:grid-cols-[minmax(220px,1.5fr)_minmax(150px,1fr)_minmax(180px,1.2fr)_auto]">
            <AppSearchSelect v-model="line.id_coa" :label="`COA Tujuan ${index+1}`" placeholder="Cari kode / nama COA" :options="mappingCoaOptions" :disabled="mappingLoading" :clear-search-on-open="true"/>
            <label class="block">Nominal {{ mappingTargetSide==='CREDIT' ? 'Kredit' : 'Debit' }}<input v-model="line.amount" type="number" min="0.01" step="0.01" class="field-control"/></label>
            <label class="block">Keterangan<input v-model="line.description" maxlength="500" class="field-control" placeholder="Opsional"/></label>
            <button v-if="mappingForm.lines.length>1" class="btn-secondary" type="button" @click="removeMappingLine(index)">Hapus baris</button>
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-500/10 p-3"><span>Total sisi {{ mappingTargetSide==='CREDIT' ? 'kredit' : 'debit' }}: <b>{{ money(mappingLinesTotal) }}</b> dari {{ money(mappingRow.nominal_mutasi) }}</span><button type="button" class="btn-secondary" :disabled="mappingForm.lines.length>=50" @click="addMappingLine">Tambah COA</button></div>
        <div class="flex flex-wrap items-center gap-3"><button class="btn-primary" :disabled="busy || mappingLoading || !allowed('finance.bank-input.map') || !mappingAmountMatches || mappingForm.lines.some(line=>!line.id_coa || Number(line.amount)<=0)" @click="saveMutationMapping">Simpan Pemetaan &amp; Jurnal</button><button class="btn-secondary" :disabled="busy || mappingLoading" @click="modal=''">Batal</button></div>
      </div>
    </AppModal>
    <AppModal :open="modal==='fee'" title="Jenis Biaya Lain" :hide-close="busy" :close-on-backdrop="!busy" @close="modal=''">
      <form class="space-y-4" @submit.prevent="action(()=>form.edit_id ? workflowPut(`fee-types/${form.edit_id}`,{...form}) : workflowPost('fee-types',{...form}),'Master biaya tersimpan.')">
        <fieldset :disabled="busy" class="space-y-4">
          <label class="block">Kode Biaya<input v-model="form.code" :disabled="!!form.edit_id" maxlength="80" placeholder="Otomatis bila dikosongkan" class="field-control"/></label>
          <label class="block">Nama Jenis Biaya<input v-model="form.name" required maxlength="160" class="field-control"/></label>
          <AppSearchSelect v-model="form.id_coa" label="Akun COA Biaya Lain" placeholder="Cari kode / nama akun COA" :options="accountOptions" :disabled="accountsLoading"/>
          <p v-if="accountsError" role="alert" class="text-rose-600">{{ accountsError }}</p>
          <p class="text-sm">COA ini dipakai pada jurnal biaya. Akun disimpan saat membuat draft; perubahan master tidak mengganti akun pada kuitansi yang sudah tersimpan.</p>
          <label class="block">Batas Nominal per Faktur<input v-model="form.max_amount" type="number" min="0" step="0.01" required class="field-control"/></label>
          <label class="flex gap-2"><input v-model="form.is_active" type="checkbox"/>Aktif</label>
          <label class="flex gap-2"><input v-model="form.requires_approval" type="checkbox"/>Persetujuan khusus (tidak dapat dipilih pada kuitansi biasa)</label>
          <button class="btn-primary" :disabled="accountsLoading || !!accountsError || !accountOptions.some(a=>a.value===String(form.id_coa))">Simpan Jenis Biaya</button>
        </fieldset>
      </form><p v-if="error" role="alert" class="mt-3 text-rose-600">{{ error }}</p>
    </AppModal>
    <AppModal :open="modal==='fee-detail'" title="Detail Biaya Lain" @close="modal=''">
      <div v-if="detail" class="space-y-3"><h3 class="font-semibold">{{ detail.code }} · {{ detail.name }}</h3><p>COA: {{ detail.nomor_akun || 'Belum dipetakan' }} {{ detail.nama_akun }}</p><p>Batas per faktur: {{ money(detail.max_amount) }}</p><p>{{ detail.is_active ? 'Aktif' : 'Nonaktif' }}{{ detail.requires_approval ? ' · Persetujuan khusus' : '' }}</p></div>
    </AppModal>
    <AppModal :open="modal==='fee-delete'" title="Hapus Jenis Biaya" :hide-close="busy" :close-on-backdrop="!busy" @close="modal=''">
      <div v-if="detail" class="space-y-4"><p>Hapus <b>{{ detail.name }}</b> dari pilihan biaya baru? Riwayat transaksi dan jurnal yang sudah memakai biaya ini tetap disimpan.</p><button class="btn-primary" :disabled="busy" @click="action(()=>workflowDelete(`fee-types/${detail.id}`),'Jenis biaya dihapus dari daftar; riwayat tetap tersimpan.')">Ya, Hapus Jenis Biaya</button><p v-if="error" role="alert" class="text-rose-600">{{ error }}</p></div>
    </AppModal>
    <AppModal :open="modal==='cancel-batch'" title="Pengajuan Pembatalan Kuitansi" size="4xl" :hide-close="busy" :close-on-backdrop="!busy" @close="modal=''">
      <div class="space-y-4"><p>Pilih beberapa kuitansi Finalized. Setiap kuitansi tetap memerlukan keputusan Supervisor; pengajuan ini belum mengubah piutang.</p><div class="max-h-80 overflow-auto"><label v-for="r in cancellationCandidates" :key="r.id" class="flex gap-3 border-b border-slate-400/30 p-3"><input v-model="form.ids" type="checkbox" :value="r.id" :aria-label="`Batalkan ${r.number}`"/><span><b>{{ r.number }}</b> · {{ r.kode_lph }} · {{ money(r.total) }}</span></label></div><label class="block">Alasan Pembatalan<textarea v-model="form.reason" maxlength="2000" class="field-control"/></label><button class="btn-primary" :disabled="busy || !form.ids?.length || form.ids.length>500 || !form.reason?.trim()" @click="action(()=>workflowPost('receipts/cancel-batch',{ids:form.ids,reason:form.reason}),'Pengajuan pembatalan terpilih dikirim ke Supervisor.')">Ajukan {{ form.ids?.length || 0 }} Kuitansi</button><p v-if="error" role="alert" class="text-rose-600">{{ error }}</p></div>
    </AppModal>
    <AppModal :open="modal==='fund-detail'" title="Detail Setoran & Tujuan Alokasi" size="4xl" :hide-close="busy" :close-on-backdrop="!busy" @close="modal=''">
      <div v-if="detail" class="space-y-4"><h3 class="font-semibold">{{ detail.reference }} · {{ labels[detail.kind] }} · {{ money(detail.amount) }}</h3><p>{{ detail.bank }} · {{ detail.account_name }} · Diterima {{ shownDate(detail.received_date) }}</p><p v-if="detail.due_date">Jatuh tempo {{ shownDate(detail.due_date) }} · {{ labels[detail.giro_status] }}</p><p>{{ detail.description }}</p><p>Catatan: {{ detail.notes || '—' }}</p><p>Sisa tersedia: <b>{{ money(detail.remaining) }}</b></p><h4 class="font-semibold">Tujuan Alokasi</h4><div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead><tr><th>Kuitansi</th><th>Faktur / Customer</th><th>Nominal</th><th>Status</th></tr></thead><tbody><tr v-for="a in detail.allocations" :key="a.id" class="border-t border-slate-400/30"><td class="py-3">{{ a.number }}</td><td>{{ a.no_faktur }} · {{ a.nama_customer }}</td><td>{{ money(a.amount) }}</td><td>{{ labels[a.status] }}</td></tr></tbody></table></div><p v-if="!detail.allocations?.length">Belum ada alokasi kuitansi.</p><p v-for="c in detail.clearings" :key="c.id">Kliring {{ c.reference }} · {{ money(c.amount) }} · Giro #{{ c.id_source }}</p><h4 class="font-semibold">Riwayat / Audit</h4><p v-for="a in detail.audit" :key="a.id">{{ a.action }} · {{ a.nama }} · {{ shownDate(a.created_at) }} · {{ a.note }}</p></div><p v-if="error" role="alert" class="text-rose-600">{{ error }}</p>
    </AppModal>
    <AppModal :open="modal==='fund'" :title="form.edit_id ? 'Edit Setoran' : 'Tambah Setoran'" size="xl" :hide-close="busy" :close-on-backdrop="!busy" @close="modal=''">
      <form @submit.prevent="action(() => form.edit_id ? workflowPut(`funds/${form.edit_id}`,{...form}) : workflowPost('funds',{...form}), 'Setoran tersimpan.')">
        <fieldset :disabled="busy" class="grid gap-4 md:grid-cols-2">
          <AppSearchSelect v-model="form.id_perusahaan" label="Perusahaan" :options="companyOptions" :disabled="!!form.edit_id"/>
          <AppSearchSelect v-model="form.id_cabang" label="Cabang" :options="branchOptions" :disabled="!!form.edit_id"/>
          <AppSearchSelect v-if="form.kind!=='TRANSFER'" v-model="form.id_sales" label="Sales Penyerah" :options="salesOptions" :clear-search-on-open="true"/>
          <AppSearchSelect v-if="form.kind==='GIRO'" v-model="form.id_customer" label="Customer Pemilik Giro" :options="customerOptions" :disabled="customersLoading || !form.id_cabang" :placeholder="customersLoading ? 'Memuat customer…' : 'Pilih customer'"/>
          <label>Nomor referensi / BG<input v-model="form.reference" :required="form.kind==='GIRO'" maxlength="160" class="field-control" :placeholder="form.kind==='GIRO' ? 'Nomor giro wajib' : 'Opsional, otomatis jika kosong'"/></label>
          <label>Tanggal Penerimaan<input v-model="form.received_date" type="date" required class="field-control"/></label>
          <label>Nominal (Rp)<input v-model="form.amount" type="number" min="0.01" step="0.01" required class="field-control"/></label>
          <label v-if="form.kind!=='CASH'">Bank<input v-model="form.bank" required maxlength="160" class="field-control"/></label>
          <label v-if="form.kind==='TRANSFER'">Tipe Mutasi<AppSelect2 aria-label="Tipe Mutasi" v-model="form.transaction_type" ><option value="DEBIT">Debit / dana masuk</option><option value="CREDIT">Kredit / dana keluar</option></AppSelect2></label>
          <template v-if="form.kind==='GIRO'"><label>Nama Rekening BG<input v-model="form.account_name" class="field-control"/></label><label>Jatuh Tempo Giro<input v-model="form.due_date" type="date" required class="field-control"/></label></template>
          <label class="md:col-span-2">Deskripsi<textarea v-model="form.description" :required="form.kind==='TRANSFER'" maxlength="2000" class="field-control"/></label>
          <label class="md:col-span-2">Catatan Tambahan<textarea v-model="form.notes" maxlength="2000" class="field-control"/></label>
        </fieldset>
        <p class="mt-4 text-sm">Tunai menunggu approval Kasir. Dana masuk dapat dialokasikan ke faktur customer. Mutasi Kredit / dana keluar dapat dicocokkan untuk pelunasan PO, bukan pembayaran customer. Untuk PO, bank harus cocok dengan satu rekening aktif pada perusahaan/cabang yang sama dan nominal harus persis sama.</p>
        <button class="btn-primary mt-4" :disabled="busy || !form.id_perusahaan || !form.id_cabang || (['CASH','GIRO'].includes(form.kind) && !form.id_sales) || (form.kind==='GIRO' && (!form.id_customer || customersLoading))">Simpan Setoran</button>
      </form><p v-if="error" role="alert" class="mt-3 text-rose-600">{{ error }}</p>
    </AppModal>
    <ReceiptEditor :open="modal==='receipt'" :busy="busy" :form="form" :lp="lp" :funds="funds" :fee-types="feeTypes" :lphs="returnedLphs" :direct-invoices="directInvoices" :can-reject-direct="allowed('finance.receipts.approve')" :sales="receiptSales" :quote="quote" :error="error" @close="modal=''" @select-lph="selectLph" @change-origin="changeReceiptOrigin" @reject-direct="rejectDirectClaims" @preview="preview" @save="action(() => form.edit_id ? workflowPut(`receipts/${form.edit_id}`,payload()) : workflowPost('receipts',payload()), 'Kuitansi Draft tersimpan; sumber dana ditahan sampai finalisasi/pembatalan.')"/>
    <AppModal :open="modal==='detail'" title="Tinjau Kuitansi & Rekonsiliasi" size="6xl" :hide-close="busy" :close-on-backdrop="!busy" @close="modal=''">
      <div v-if="detail" class="space-y-5">
        <h3 class="text-lg font-bold">{{ detail.number }} · {{ labels[detail.status] }}</h3>
        <PaymentSettlementView :documents="detail.payment_settlements || []" />
        <ReceiptReconciliation :value="detail.reconciliation"/>
        <article v-for="invoice in detail.invoices" :key="invoice.id" class="rounded-xl border border-slate-400/30 p-3">
          <b>{{ invoice.no_faktur }} · {{ invoice.nama_customer }}</b><p>Alokasi {{ money(invoice.paid) }} · Kelebihan {{ money(invoice.excess) }}</p>
          <p v-for="a in detail.allocations.filter(a=>a.id_faktur===invoice.id_faktur)" :key="a.id">{{ labels[a.kind] || 'Biaya Lain' }} {{ a.reference || a.fee_name }}: {{ money(a.amount) }}</p>
          <div v-if="detail.principal_payments?.some(p=>p.id_faktur===invoice.id_faktur)" class="mt-3 border-t border-slate-400/30 pt-2">
            <p class="font-semibold">Pembagian pembayaran per principal</p>
            <p v-for="part in detail.principal_payments.filter(p=>p.id_faktur===invoice.id_faktur)" :key="part.id_principal">{{ part.nama_principal }}: {{ money(part.amount) }}</p>
          </div>
        </article>
        <details v-if="detail.revision_history?.length" class="rounded-xl border border-slate-400/30 p-3">
          <summary class="cursor-pointer font-semibold">Riwayat revisi kuitansi (arsip)</summary>
          <article v-for="revision in detail.revision_history" :key="revision.revision" class="mt-3 border-t border-slate-400/30 pt-3 text-sm">
            <b>Revisi {{ revision.revision }} · {{ revision.number }} · {{ labels[revision.status] || revision.status }}</b>
            <p>Diarsipkan {{ shownDate(revision.archived_at) }}. Alokasi lama hanya untuk audit dan tidak menahan saldo kembali.</p>
            <p v-for="allocation in revision.allocations || []" :key="allocation.id">Alokasi #{{ allocation.id }} · Faktur ID {{ allocation.id_faktur }} · {{ allocation.id_source ? `Sumber #${allocation.id_source}` : allocation.fee_name }}: {{ money(allocation.amount) }}</p>
          </article>
        </details>
        <h4 class="font-semibold">Riwayat / Audit</h4><p v-for="a in detail.audit" :key="a.id" class="text-sm">{{ a.action }} · {{ a.nama }} · {{ shownDate(a.created_at) }}</p>
        <button v-if="canFinalize(detail)" class="btn-primary" :disabled="busy" @click="ask(detail,'finalize')">Konfirmasi Rekonsiliasi & Finalisasi</button>
        <p v-else-if="detail.status==='DRAFT'">Menunggu persetujuan petugas yang memiliki hak Approve Pembayaran Piutang.</p>
        <button v-if="detail.status==='DRAFT' && String(detail.created_by)===actorId && allowed('finance.receipts.delete')" class="btn-secondary" :disabled="busy" @click="ask(detail,'discard')">Tarik Draft untuk Koreksi</button>
      </div><p v-if="error" role="alert" class="mt-3 text-rose-600">{{ error }}</p>
    </AppModal>
    <AppModal :open="['clear','bounce','cancel','cancel-approve','finalize','delete','import','discard'].includes(modal)" :title="{clear:'Pencairan Giro',bounce:'Penolakan Giro',cancel:'Ajukan Pembatalan','cancel-approve':'Keputusan SPV',finalize:'Konfirmasi Finalisasi',delete:'Hapus Setoran',import:'Import Mutasi Dana Masuk',discard:'Tarik Draft untuk Koreksi'}[modal] || ''" size="4xl" :hide-close="busy" :close-on-backdrop="!busy" @close="modal=''">
      <div class="space-y-4">
        <p v-if="detail">{{ detail.number || detail.reference }} · {{ money(detail.amount || detail.total) }}</p>
        <template v-if="modal==='discard'">
          <p>Draft belum mengurangi piutang atau memposting jurnal pembayaran. Penarikan melepas dana yang ditahan. Setelah itu gunakan Edit Ulang untuk memperbaiki alokasi dan menghitung ulang rekonsiliasi; riwayat tetap disimpan.</p>
          <label class="block">Alasan koreksi<textarea v-model="form.reason" maxlength="2000" class="field-control"/></label>
          <button class="btn-primary" :disabled="busy || !form.reason.trim()" @click="action(()=>workflowPost(`receipts/${detail.id}/discard`,{reason:form.reason}),'Draft ditarik. Gunakan Edit Ulang untuk rekonsiliasi baru.')">Konfirmasi Penarikan Draft</button>
        </template>
        <template v-if="modal==='clear'">
          <AppSearchSelect v-model="form.id_payment_source" label="Setoran Non Tunai Pencairan" :options="clearingCandidates.map(f=>({value:String(f.id),label:`${f.reference} · ${f.bank} · ${money(f.amount)} · ${labels[f.origin] || 'Manual'}`}))" placeholder="Pilih setoran nominal cocok"/>
          <p class="text-sm">Pilihan mencakup setoran manual dan hasil import yang belum dipakai/ditahan. Bank tidak dibukukan dua kali.</p>
          <label class="block">Referensi Kliring Bank<input v-model="form.clearing_reference" class="field-control"/></label>
          <label class="flex items-center gap-2"><input v-model="form.manual_clearing" type="checkbox"/>Pencairan belum dicatat sebagai setoran non tunai; bukukan dari referensi bank di atas.</label>
          <p v-if="!clearingCandidates.length" class="text-amber-700">Belum ada setoran non tunai dengan nominal persis sama. Input/import setoran terlebih dahulu, atau konfirmasi pencairan manual.</p>
          <button class="btn-primary" :disabled="busy || (!form.id_payment_source && !form.manual_clearing) || !form.clearing_reference" @click="action(()=>workflowPost(`giro/${detail.id}/clear`,{id_payment_source:form.id_payment_source || null,clearing_reference:form.clearing_reference}), 'Giro cair; jurnal pencairan tercatat.')">Konfirmasi Pencairan</button>
        </template>
        <template v-if="['bounce','cancel'].includes(modal)">
          <label class="block">Alasan wajib<textarea v-model="form.reason" maxlength="2000" class="field-control"/></label>
          <button class="btn-primary" :disabled="busy || !form.reason.trim()" @click="action(()=>workflowPost(modal==='bounce' ? `giro/${detail.id}/bounce` : `receipts/${detail.id}/cancel`,{reason:form.reason}),modal==='bounce' ? 'Giro ditolak; kuitansi terkait masuk tindak lanjut pembatalan.' : 'Pembatalan diajukan.')">Kirim</button>
        </template>
        <template v-if="modal==='cancel-approve'">
          <label class="block">Catatan keputusan<textarea v-model="form.note" maxlength="2000" class="field-control"/></label>
          <p>Persetujuan membalik jurnal, membuka piutang, dan melepaskan sumber dana. Uang muka hasil kuitansi yang sudah dipakai akan mengunci pembatalan.</p>
          <div class="flex gap-2"><button class="btn-primary" :disabled="busy" @click="action(()=>workflowPost(`cancellations/${detail.id}/decision`,{decision:'APPROVED',note:form.note}),'Pembatalan disetujui; jurnal reversal tercatat.')">Setujui Pembatalan</button><button class="btn-secondary" :disabled="busy" @click="action(()=>workflowPost(`cancellations/${detail.id}/decision`,{decision:'REJECTED',note:form.note}),'Pembatalan ditolak; kuitansi tetap final.')">Tolak Pembatalan</button></div>
        </template>
        <template v-if="modal==='finalize'">
          <ReceiptReconciliation :value="detail.reconciliation"/>
          <label class="flex items-start gap-3"><input v-model="form.reconciliation_checked" type="checkbox" class="mt-1"/>Saya telah memeriksa sumber dana, klaim Sales, piutang sebelum/sesudah, dan seluruh selisih per faktur. Finalisasi akan mengurangi piutang serta memposting jurnal.</label>
          <button class="btn-primary" :disabled="busy || !form.reconciliation_checked" @click="action(()=>workflowPost(`receipts/${detail.id}/finalize`,{confirm_reconciliation:true}),'Kuitansi difinalisasi; piutang dan jurnal diperbarui.')">Setujui & Finalisasi</button>
        </template>
        <template v-if="modal==='delete'"><p>Hapus hanya diperbolehkan jika setoran belum pernah dialokasikan. Jurnal penerimaan yang sudah tercatat dibalik dengan jurnal koreksi.</p><button class="btn-primary" :disabled="busy" @click="action(()=>workflowDelete(`funds/${detail.id}`),'Setoran dihapus dengan audit koreksi.')">Konfirmasi Hapus</button></template>
        <template v-if="modal==='import'">
          <p>Pilih beberapa mutasi dana masuk. Seluruh pilihan diproses dalam satu transaksi; jika satu gagal, tidak ada yang diimpor.</p>
          <label class="flex gap-2"><input type="checkbox" :checked="form.ids?.length===mutations.length && !!mutations.length" @change="form.ids=$event.target.checked ? mutations.slice(0,500).map(m=>m.id_mutasi) : []"/>Pilih Semua (maks. 500)</label>
          <div class="max-h-80 overflow-auto"><table class="w-full text-left text-sm"><thead><tr><th>Pilih</th><th>Tanggal</th><th>Referensi</th><th>Deskripsi</th><th>Nominal</th></tr></thead><tbody><tr v-for="m in mutations" :key="m.id_mutasi" class="border-t border-slate-400/30"><td class="p-2"><input v-model="form.ids" type="checkbox" :value="m.id_mutasi" :aria-label="`Pilih mutasi ${m.kode_mutasi}`"/></td><td>{{ shownDate(m.tanggal_mutasi) }}</td><td>{{ m.kode_mutasi }}</td><td>{{ m.keterangan || m.deskripsi || '—' }}</td><td>{{ money(m.nominal_mutasi) }}</td></tr></tbody></table></div>
          <button class="btn-primary" :disabled="busy || !form.ids?.length || form.ids.length>500" @click="action(()=>workflowPost('mutations/import',{ids:form.ids}),'Mutasi terpilih berhasil diimpor.')">Import {{ form.ids?.length || 0 }} Mutasi</button>
        </template>
        <p v-if="error" role="alert" class="text-rose-600">{{ error }}</p>
      </div>
    </AppModal>
    <AppModal :open="modal === 'mobile'" title="LPH Sales" size="4xl" :hide-close="busy" :close-on-backdrop="!busy" @close="modal = ''">
      <div v-if="lp" class="space-y-4">
        <h3 class="font-bold">{{ lp.kode_lph }} · {{ lp.status_dokumen }}</h3>
        <label v-for="i in lp.invoices" :key="i.id" class="block"><input v-if="lp.status_dokumen === 'MENUNGGU_PENERIMAAN'" v-model="form.checked" type="checkbox" :value="i.id"/> {{ i.no_faktur }} {{ i.nama_customer }} — {{ money(i.remaining) }}</label>
        <button v-if="lp.status_dokumen === 'MENUNGGU_PENERIMAAN'" class="btn-primary" :disabled="busy || form.checked.length !== lp.invoices.length" @click="action(() => mobileWorkflow('post',`lphs/${lp.id}/accept`,{checked_detail_ids:lp.checked_details.filter(d => form.checked.includes(d.id_faktur)).map(d => d.id)}),'LPH diterima sales.')">Terima LPH</button>
        <section class="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Ringkasan penagihan Sales">
          <div v-for="(label,key) in {total:'Total Klaim',CASH:'Tunai',TRANSFER:'Transfer',GIRO:'Giro'}" :key="key" class="rounded-xl border border-slate-400/30 p-3"><p>{{ label }}</p><b>{{ money(collectionSummary[key]) }}</b></div>
        </section>
        <template v-if="lp.status_dokumen === 'AKTIF'">
          <label>Faktur<AppSelect2 aria-label="Faktur" v-model="form.id_faktur" ><option value="">Pilih faktur</option><option v-for="i in lp.invoices" :key="i.id" :value="i.id">{{ i.no_faktur }}</option></AppSelect2></label>
          <label>Metode<AppSelect2 aria-label="Metode" v-model="form.method" ><option value="CASH">Cash</option><option value="TRANSFER">Transfer</option><option value="GIRO">Giro</option></AppSelect2></label>
          <label>Nominal klaim<input v-model="form.amount" type="number" min="0.01" step="0.01" class="field-control"/></label>
          <div v-if="form.method === 'GIRO'" class="grid gap-3 md:grid-cols-3"><label>No. BG<input v-model="form.giro_number" class="field-control"/></label><label>Bank<input v-model="form.bank" class="field-control"/></label><label>Jatuh tempo<input v-model="form.due_date" type="date" class="field-control"/></label></div>
          <button class="btn-primary" :disabled="busy" @click="action(() => mobileWorkflow('post',`lphs/${lp.id}/claims`,{...form}), 'Klaim dicatat, belum dianggap uang masuk.')">Catat Klaim</button>
        </template>
        <article v-for="c in lp.claims" :key="c.id" class="rounded-xl border border-slate-400/30 p-3">Faktur {{ c.id_faktur }} · {{ labels[c.method] }} · {{ money(c.amount) }}<button v-if="lp.status_dokumen === 'AKTIF'" class="btn-secondary ml-3" :disabled="busy" @click="action(() => mobileWorkflow('delete',`claims/${c.id}`),'Klaim dihapus.')">Hapus Klaim</button></article>
        <div v-if="lp.status_dokumen === 'AKTIF'" class="border-t border-slate-400/30 pt-4">
          <label>Cash yang ditransfer<input v-model="form.cash_transfer" type="number" min="0" :max="collectionSummary.CASH" step="0.01" class="field-control"/></label>
          <p>Sisa cash setor Kasir: {{ money(collectionSummary.CASH - Number(form.cash_transfer || 0)) }}</p>
          <button class="btn-primary mt-3" :disabled="busy || Number(form.cash_transfer)<0 || Number(form.cash_transfer)>collectionSummary.CASH" @click="action(() => mobileWorkflow('post',`lphs/${lp.id}/return`,{cash_transfer:form.cash_transfer}),'LPH dikembalikan; sisa cash menjadi setoran Pending Kasir.')">Kembalikan LPH</button>
        </div>
        <p v-if="error" role="alert" class="text-rose-600">{{ error }}</p>
      </div>
    </AppModal>
    <FinancialExportDialog :open="exportOpen" :name="'pembayaran-'+tab" @close="exportOpen=false" @export="exportList" />
  </div>
</template>
<style scoped>
.btn-secondary { color:inherit; }
button:disabled { opacity:.5; cursor:not-allowed; }
</style>
