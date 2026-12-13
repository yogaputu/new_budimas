<script setup>
import { reservePrintWindow as reserveDirectPrintWindow } from '@/utils/printTemplates';
import PrincipalPortalReports from '../components/PrincipalPortalReports.vue';
import AppSelect2 from '@/shared/components/AppSelect2.vue';
import { computed, onMounted, reactive, ref } from 'vue';
import { principalPortal as api, claimStatus, claimMethod, rupiah } from '@/api/principalClaims';
import PrincipalClaimDetail from '../components/PrincipalClaimDetail.vue';
import AppModal from '@/shared/components/AppModal.vue';
import { normalizeError } from '@/utils/api';
import { useAppStore } from '@/app/stores/app';
import { iconPath } from '@/shared/utils/navigationIcons';
import { brandLogo, companyBrands, companyBrandForName, useCompanyBrandDocument } from '@/shared/utils/companyBranding';

const app = useAppStore();
const appearanceOpen = ref(false);
const restoring = ref(api.hasSession());
const themes = [
  { id: 'gold', name: 'Emas Budimas', description: 'Krem hangat dan aksen emas.' },
  { id: 'graphite', name: 'Grafit', description: 'Abu grafit dan aksen merah.' },
  { id: 'tmp', name: 'Biru Emas TMP', description: 'Biru muda atau biru tua dengan aksen emas.' },
  { id: 'classic', name: 'Klasik', description: 'Palet netral dan aksen hijau.' }
];
const modes = [
  { id: 'light', name: 'Terang' }, { id: 'dark', name: 'Gelap' }, { id: 'system', name: 'Ikuti perangkat' }
];

const activeTab=ref('claims');
const tabs=computed(()=>[
  { key:'claims', label:'Klaim', permission:'claims.view', icon:'clipboard' },
  { key:'products', label:'Produk', permission:'products.view', icon:'tag' },
  { key:'stock', label:'Stok', permission:'stock.view', icon:'box' },
  { key:'sales', label:'Penjualan / Order', permission:'sales.view', icon:'chart' },
  { key:'invoices', label:'Faktur / Piutang', permission:'invoices.view', icon:'document' },
  { key:'purchases', label:'Pembelian', permission:'purchases.view', icon:'package' },
  { key:'canvas_sales', label:'Penjualan Canvas', permission:'sales.view', icon:'chart' },
  { key:'sales_returns', label:'Retur Penjualan', permission:'returns.view', icon:'truck' },
  { key:'purchase_returns', label:'Retur Pembelian', permission:'returns.view', icon:'truck' },
  { key:'customers', label:'Customer', permission:'sales.view', icon:'chart' }
].filter(t=>user.value?.permissions?.includes(t.permission)));
function chooseTab(){activeTab.value=tabs.value[0]?.key||'';}
const user = ref(null), rows = ref([]), selected = ref(null), products = ref([]);
const brands = computed(() => {
  if (!user.value) return companyBrands;
  const assigned = new Set((user.value.scopes ?? []).map(({ company_name }) => companyBrandForName(company_name)));
  return companyBrands.filter(brand => assigned.has(brand));
});
const brandName = computed(() => brands.value.length > 1
  ? brands.value.map(({ code }) => code).join(' & ')
  : brands.value[0]?.shortName || 'Portal Mitra');
useCompanyBrandDocument(() => ({ title: `Portal Principal · ${brandName.value}`, logos: brands.value }));

const companyScopes = computed(() => {
  const companies = new Map();
  for (const scope of user.value?.scopes ?? []) {
    if (!companies.has(scope.id_perusahaan)) {
      companies.set(scope.id_perusahaan, { name: scope.company_name, branches: new Map() });
    }
    companies.get(scope.id_perusahaan).branches.set(scope.id_cabang, scope.branch_name);
  }
  return companies;
});
const branchCount = computed(() => new Set((user.value?.scopes ?? []).map((scope) => scope.id_cabang)).size);
const busy = ref(false), error = ref(''), success = ref(''), page = ref(1), total = ref(0), status = ref('');
const reportRevision = ref(0);
const credentials = reactive({ login: '', password: '' });
const decision = reactive({ decision: 'APPROVED', approved_amount: '', approved_method: 'CREDIT', approval_reference: '', note: '', goods: [] });
const methods=computed(()=>selected.value?.program_workflow?{CREDIT:'Potong Tagihan PO',TRANSFER:'Penerimaan Uang (Tunai/Transfer)'}:claimMethod);
async function run(fn) {
  if (busy.value) return;
  busy.value = true; error.value = ''; success.value = '';
  try { await fn(); } catch (e) {
    error.value = normalizeError(e);
    if (e?.response?.status === 401) { api.clearSession(); user.value = null; selected.value = null; rows.value = []; }
  } finally { busy.value = false; }
}
async function load() { if(!user.value?.permissions?.includes('claims.view'))return; const result = await api.list({ page: page.value, status: status.value }); rows.value = result.rows; total.value = result.total; }
async function downloadClaims(){const response=await api.exportClaims({status:status.value||undefined}),url=URL.createObjectURL(response.data),link=document.createElement('a');link.href=url;link.download='principal-claims.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function printClaims(){
 const popup=reserveDirectPrintWindow();if(!popup){error.value='Jendela cetak diblokir browser. Izinkan pop-up lalu coba lagi.';return;}
 busy.value=true;error.value='';
 const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
 try{
  const first=await api.list({page:1,status:status.value||undefined});
  const allRows=[...first.rows];const pages=Math.ceil(Number(first.total||0)/50);
  if(Number(first.total||0)>10000)throw new Error('PDF dibatasi 10.000 klaim. Persempit status atau gunakan CSV.');
  for(let current=2;current<=pages;current++){
   const result=await api.list({page:current,status:status.value||undefined});allRows.push(...result.rows);
  }
  const body=allRows.map(row=>`<tr><td>${esc(row.number)}</td><td>${esc(row.kind)}</td><td>${esc(row.period_from)} – ${esc(row.period_to)}</td><td>${esc(rupiah(row.requested_amount))}</td><td>${esc(claimStatus[row.status]||row.status)}</td></tr>`).join('');
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Laporan klaim principal</title><style>body{font:12px Arial;margin:24px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #aaa;padding:8px;text-align:left}th{background:#eee}tr{break-inside:avoid}@page{size:landscape;margin:12mm}</style></head><body><h1>Klaim principal</h1><p>${allRows.length.toLocaleString('id-ID')} klaim · Status ${esc(status.value||'Semua')} · Hanya cakupan akun portal</p><table><thead><tr><th>Nomor</th><th>Jenis</th><th>Periode</th><th>Diajukan</th><th>Status</th></tr></thead><tbody>${body}</tbody></table></body></html>`);popup.document.close(); popup.print();
 }catch(e){popup.close();error.value=normalizeError(e,'PDF klaim belum dapat dibuat.');}finally{busy.value=false;}
}
function login() { run(async () => { user.value = await api.login(credentials); credentials.password = ''; chooseTab(); await load(); }); }
function logout() { run(async () => { await api.logout(); api.clearSession(); user.value = null; selected.value = null; rows.value = []; }); }
function open(id) { run(async () => {
  selected.value = await api.detail(id);
  Object.assign(decision, { decision: 'APPROVED', approved_amount: selected.value.requested_amount, approved_method: selected.value.requested_method, approval_reference: '', note: '', goods: [] });
  products.value = user.value.permissions.includes('products.view') ? await api.products() : [];
}); }
function save() { run(async () => {
  selected.value = await api.decide(selected.value.id, { ...decision, revision: selected.value.revision });
  success.value = selected.value.program_workflow?'Keputusan dan jurnal approval klaim tersimpan. Pelunasan tetap proses terpisah.':'Keputusan tersimpan. Persetujuan tidak langsung mengubah utang atau stok.';
  if (activeTab.value === 'claims') await load();
  else reportRevision.value += 1;
}); }
function downloadProgramProof(){run(async()=>{const response=await api.programProof(selected.value.id),url=URL.createObjectURL(response.data),link=document.createElement('a');link.href=url;link.download='dokumen-program';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});}
onMounted(async () => {
  if (!restoring.value) return;
  await run(async () => { user.value = await api.me(); chooseTab(); await load(); });
  restoring.value = false;
});
</script>

<template>
  <main class="principal-portal workflow-ui">
    <div v-if="user && brands.length" class="portal-watermark" :class="{ 'portal-watermark-pair': brands.length > 1 }" aria-hidden="true">
      <img v-for="brand in brands" :key="brand.code" :src="brandLogo(brand)" width="512" height="382" alt="">
    </div>
    <header class="portal-topbar">
      <div class="portal-shell portal-topbar-inner">
        <div class="portal-brand">
          <div v-if="brands.length" class="portal-brand-marks">
            <span v-for="brand in brands" :key="brand.code" class="portal-brand-mark" :title="brand.shortName">
              <img :src="brandLogo(brand)" width="40" height="30" alt="">
            </span>
          </div>
          <div class="portal-brand-copy"><strong>{{ brandName }}</strong><span>PORTAL PRINCIPAL</span></div>
        </div>
        <div class="portal-account">
          <div v-if="user" class="portal-account-name"><span>Akun mitra</span><strong>{{ user.display_name }}</strong></div>
          <button type="button" class="workflow-btn portal-appearance" aria-haspopup="dialog" @click="appearanceOpen = true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <circle cx="12" cy="12" r="8.5" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor" stroke="none" />
            </svg>
            Tampilan
          </button>
          <button v-if="user" type="button" class="workflow-btn" :disabled="busy" @click="logout">Keluar</button>
        </div>
      </div>
    </header>

    <div class="portal-shell portal-content">
      <p v-if="error" role="alert" class="rounded-xl border border-red-400 p-4 workflow-notice workflow-notice-error">{{ error }}</p>
      <p v-if="success" role="status" class="rounded-xl border border-emerald-500 p-4 workflow-notice workflow-notice-success">{{ success }}</p>
      <p v-if="restoring" class="workflow-card workflow-caption" role="status">Memuat portal…</p>
      <div v-else-if="!user" class="portal-login">
        <section class="portal-hero portal-login-hero">
          <div class="portal-login-logos">
            <img v-for="brand in brands" :key="brand.code" :src="brandLogo(brand)" width="512" height="382" :alt="`Logo ${brand.shortName}`">
          </div>
          <div>
            <p class="portal-kicker">KEMITRAAN</p>
            <h1>Portal Principal</h1>
            <p class="portal-lead">Satu tempat untuk meninjau dokumen, laporan, dan aktivitas kemitraan Anda.</p>
          </div>
        </section>
        <form class="workflow-card portal-login-form space-y-5" @submit.prevent="login">
          <div>
            <h2 class="workflow-heading">Masuk sebagai principal</h2>
            <p class="workflow-caption mt-1">Gunakan akun portal yang diberikan oleh administrator.</p>
          </div>
          <label class="workflow-label">Username / email<input class="workflow-input" v-model="credentials.login" required autocomplete="username" maxlength="120"></label>
          <label class="workflow-label">Password<input class="workflow-input" v-model="credentials.password" type="password" required autocomplete="current-password" maxlength="128"></label>
          <button class="w-full workflow-btn workflow-btn-primary" :disabled="busy">{{ busy ? 'Memproses…' : 'Masuk' }}</button>
        </form>
      </div>
      <template v-else>
        <section class="portal-hero">
          <div>
            <p class="portal-kicker">{{ brands.length ? `Kemitraan ${brandName}` : 'Kemitraan' }}</p>
            <h1>Portal Principal</h1>
            <p class="portal-lead">Pantau laporan dan dokumen dari perusahaan dan cabang yang terhubung ke akun Anda.</p>
          </div>
          <details v-if="companyScopes.size" class="portal-scope">
            <summary><span>Cakupan akun</span><strong>{{ companyScopes.size }} perusahaan · {{ branchCount }} cabang</strong></summary>
            <div class="portal-scope-list">
              <div v-for="[id, company] in companyScopes" :key="id">
                <p>{{ company.name }}</p>
                <ul><li v-for="[branchId, branch] in company.branches" :key="branchId">{{ branch }}</li></ul>
              </div>
            </div>
          </details>
        </section>
        <p v-if="!tabs.length" class="workflow-card">Hak menu belum diberikan. Hubungi administrator.</p>
        <div v-else class="portal-workspace">
          <nav class="portal-navigation" aria-label="Menu principal">
            <p class="portal-navigation-heading">Menu Portal</p>
            <div class="portal-navigation-items">
              <button v-for="t in tabs" :key="t.key" type="button" :aria-pressed="activeTab === t.key" @click="activeTab = t.key; selected = null">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path :d="iconPath(t.icon)" />
                </svg>
                {{ t.label }}
              </button>
            </div>
          </nav>
          <div class="portal-workspace-body">
        <PrincipalPortalReports v-if="activeTab && activeTab!=='claims'" :key="activeTab" :kind="activeTab"
          :user="user" :refresh-key="reportRevision" @review-return="open"/>
        <template v-if="activeTab==='claims'">
        <section class="workflow-card portal-report">
          <header class="portal-report-heading">
            <div><h2 class="workflow-heading">Klaim Principal</h2><p class="workflow-caption">Lihat pengajuan dan riwayat keputusan klaim.</p></div>
            <div v-if="user.permissions.includes('reports.export')" class="workflow-actions">
              <button class="workflow-btn" :disabled="busy" @click="run(downloadClaims)">Unduh CSV semua hasil</button>
              <button class="workflow-btn" :disabled="busy || !rows.length" @click="printClaims">Cetak semua hasil / PDF</button>
            </div>
          </header>
          <div class="portal-filters workflow-actions items-end">
            <label class="workflow-label portal-status-filter">Status<AppSelect2 aria-label="Status" v-model="status" :disabled="busy" @change="page = 1; run(load)"><option value="">Semua status</option><option v-for="(label, key) in claimStatus" :key="key" :value="key">{{ label }}</option></AppSelect2></label>
            <button class="workflow-btn" :disabled="busy" @click="run(load)">Muat ulang</button>
          </div>
          <div class="workflow-table-wrap"><table class="workflow-table"><thead><tr><th>Nomor klaim</th><th>Pengajuan</th><th>Status</th><th>Aksi</th></tr></thead><tbody><tr v-for="row in rows" :key="row.id"><td><strong>{{ row.number }}</strong><br><small>{{ row.period_from }} – {{ row.period_to }}</small></td><td>{{ rupiah(row.requested_amount) }}<br><small>{{ claimMethod[row.requested_method] }}</small></td><td><span class="portal-status">{{ claimStatus[row.status] || row.status }}</span></td><td><button class="portal-detail-button" :disabled="busy" @click="open(row.id)">Tinjau <span aria-hidden="true">›</span></button></td></tr><tr v-if="!rows.length"><td colspan="4">{{ busy ? 'Memuat klaim…' : 'Belum ada klaim pada filter ini.' }}</td></tr></tbody></table></div>
          <div class="portal-pagination"><span>Halaman {{ page }} · {{ total }} klaim</span><div class="workflow-actions"><button class="workflow-btn" :disabled="busy || page <= 1" @click="page--; run(load)">Sebelumnya</button><button class="workflow-btn" :disabled="busy || page * 50 >= total" @click="page++; run(load)">Berikutnya</button></div></div>
        </section>
        </template>
        <AppModal :open="!!selected" :title="selected?.number||'Tinjau klaim'" eyebrow="Budimas · Portal Principal" panel-class="portal-dialog workflow-ui max-w-5xl" @close="selected=null">
         <div v-if="selected" class="space-y-6">
          <PrincipalClaimDetail :claim="selected" />
          <button v-if="selected.program_workflow?.has_attachment" class="workflow-btn" :disabled="busy" @click="downloadProgramProof">Unduh Dokumen Program</button>
          <form v-if="selected.status === 'SUBMITTED' && user.permissions.includes('claims.decide')" class="space-y-4 border-t border-slate-700 pt-6" @submit.prevent="save">
            <h3 class="text-lg font-semibold">Keputusan principal</h3>
            <p v-if="error" role="alert" class="workflow-notice workflow-notice-error">{{ error }}</p>
            <label class="workflow-label">Keputusan<AppSelect2 aria-label="Keputusan"  v-model="decision.decision"><option value="APPROVED">Setujui penuh / sebagian</option><option value="REVISION">Minta revisi</option><option value="REJECTED">Tolak</option></AppSelect2></label>
            <div v-if="decision.decision === 'APPROVED'" class="grid gap-4 sm:grid-cols-3"><label class="workflow-label">Nominal disetujui<input class="workflow-input" v-model="decision.approved_amount" type="number" min="0.01" :max="selected.requested_amount" step="0.01" required></label><label class="workflow-label">Penyelesaian<AppSelect2 aria-label="Penyelesaian"  v-model="decision.approved_method"><option v-for="(label,key) in methods" :key="key" :value="key">{{label}}</option></AppSelect2></label><label class="workflow-label">Referensi persetujuan<input class="workflow-input" v-model="decision.approval_reference" required maxlength="200"></label></div>
            <div v-if="decision.decision === 'APPROVED' && decision.approved_method === 'GOODS'" class="space-y-3"><p>Nilai total barang harus sama dengan nominal disetujui.</p><div v-for="(g, i) in decision.goods" :key="i" class="grid gap-3 sm:grid-cols-4"><label class="workflow-label">Produk<AppSelect2 aria-label="Produk"  v-model.number="g.id_produk" required><option value="">Pilih produk</option><option v-for="p in products" :key="p.id" :value="p.id">{{ p.kode_sku }} · {{ p.nama }}</option></AppSelect2></label><label class="workflow-label">Jumlah PCS<input class="workflow-input" v-model.number="g.qty_pcs" required type="number" min="1" step="1"></label><label class="workflow-label">Nilai per PCS<input class="workflow-input" v-model="g.unit_value" required type="number" min="0.01" step="0.01"></label><button class="workflow-btn" type="button" @click="decision.goods.splice(i, 1)">Hapus baris</button></div><button class="workflow-btn" type="button" @click="decision.goods.push({ id_produk: '', qty_pcs: 1, unit_value: '' })">Tambah barang</button></div>
            <label class="workflow-label">Catatan keputusan<textarea class="workflow-input" v-model="decision.note" required maxlength="2000" rows="3" /></label><button class="primary workflow-btn workflow-btn-primary" :disabled="busy">{{ busy ? 'Menyimpan…' : 'Simpan keputusan' }}</button>
          </form>
         </div>
         <template #footer><button class="workflow-btn" :disabled="busy" @click="selected=null">Tutup</button></template>
        </AppModal>
          </div>
        </div>
      </template>
    </div>

    <AppModal :open="appearanceOpen" title="Tampilan portal" eyebrow="Budimas · Portal Principal" panel-class="portal-dialog workflow-ui max-w-lg" @close="appearanceOpen = false">
      <div class="portal-theme-options" role="group" aria-label="Tema portal">
        <button v-for="theme in themes" :key="theme.id" type="button" :aria-pressed="app.uiTheme === theme.id" @click="app.setUiTheme(theme.id)">
          <span class="portal-theme-swatch" :class="`portal-swatch-${theme.id}`" aria-hidden="true"></span>
          <span><strong>{{ theme.name }}</strong><small>{{ theme.description }}</small></span>
          <span v-if="app.uiTheme === theme.id" class="portal-theme-active">Aktif</span>
        </button>
      </div>
      <fieldset class="portal-mode-options">
        <legend>Mode layar</legend>
        <div class="workflow-actions">
          <button v-for="mode in modes" :key="mode.id" type="button" class="workflow-btn" :aria-pressed="app.theme === mode.id" @click="app.setTheme(mode.id)">{{ mode.name }}</button>
        </div>
      </fieldset>
      <p class="workflow-caption mt-3">Pilihan tampilan portal tersimpan di browser ini.</p>
      <template #footer><button class="workflow-btn workflow-btn-primary" type="button" @click="appearanceOpen = false">Selesai</button></template>
    </AppModal>
  </main>
</template>

<style src="../principalPortal.css"></style>
