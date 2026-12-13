<script setup>
import { computed, ref, watch } from 'vue';
import { previewMasterCleanup, executeMasterCleanup } from '@/api/masterCleanup';
import { getPrincipals, getSales, getCustomersTable, getUsers } from '@/api/master';
import { normalizeError, normalizeList, unwrapResponse } from '@/utils/api';
import { useAuthStore } from '@/stores/auth';
import AppModal from '@/shared/components/AppModal.vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';

const props = defineProps({ open: Boolean, kind: String, id: [Number,String] });
const emit = defineEmits(['close','deleted']);
const auth = useAuthStore();
const plan = ref(null), error = ref(''), busy = ref(false), loading = ref(false);
const replacement = ref(''), confirmation = ref(''), choices = ref([]);
const choicesLoading = ref(false), choicesError = ref('');
const deletePrincipalLinks = ref(false);
const deleteProducts = ref(false), productCount = ref(0);
let revision = 0, searchRevision = 0;
const labels = { principal:'Principal',sales:'Sales',customer:'Customer',users:'User' };
const deactivating = computed(() => plan.value?.action === 'deactivate');
const showProductChoice = computed(() => props.kind === 'principal' && productCount.value > 0 &&
  !deactivating.value && !deletePrincipalLinks.value && auth.canDelete('m.master-data.pr'));
const confirmationWord = computed(() => {
  if (deactivating.value) return 'NONAKTIFKAN';
  if (plan.value?.delete_principal_links) return 'HAPUS PRINCIPAL DAN RELASI';
  return plan.value?.delete_products ? 'HAPUS PRODUK UJI' : 'HAPUS';
});
const canExecute = computed(() => deactivating.value ? plan.value?.can_deactivate : plan.value?.can_delete);
const valid = computed(() => !loading.value && !busy.value && canExecute.value && confirmation.value === confirmationWord.value);

async function review() {
  const current = ++revision;
  plan.value = null; confirmation.value = ''; error.value = '';
  if (!props.open || !props.id) return;
  loading.value = true;
  try {
    const response = await previewMasterCleanup(props.kind, props.id, replacement.value, deleteProducts.value, deletePrincipalLinks.value);
    if (current === revision) {
      plan.value = response.data.data;
      productCount.value = plan.value.product_count || 0;
    }
  } catch (e) { if (current === revision) error.value = normalizeError(e); }
  finally { if (current === revision) loading.value = false; }
}

async function searchChoices(search) {
  const current = ++searchRevision;
  const kind = props.kind, id = props.id;
  choicesLoading.value = true; choicesError.value = '';
  const loaders = {
    principal: () => getPrincipals({search}), sales: () => getSales({search,is_active:true}),
    customer: () => getCustomersTable({search,status:'active'}),
    users: () => getUsers({search})
  };
  try {
    const response = await loaders[kind]();
    if (current !== searchRevision || !props.open || kind !== props.kind || id !== props.id) return;
    choices.value = normalizeList(unwrapResponse(response)).map(row => ({
      value:String(kind === 'sales' ? row.id_sales : row.id),
      label:`${row.kode || row.kode_sales || row.username || ''} ${row.nama || row.nama_sales || row.nama_principal || ''}`.trim(),
      active: row.aktif !== false && row.is_active !== false
    })).filter(row => row.value !== String(id) && row.value !== 'undefined' && row.active);
  } catch (e) {
    if (current === searchRevision) choicesError.value = normalizeError(e);
  } finally {
    if (current === searchRevision) choicesLoading.value = false;
  }
}

async function remove() {
  if (!valid.value) return;
  busy.value = true; error.value = '';
  try {
    const response = await executeMasterCleanup(props.kind,{
      id:props.id,replacement_id:replacement.value || undefined,
      delete_products:deleteProducts.value || undefined,
      delete_principal_links:deletePrincipalLinks.value || undefined,
      fingerprint:plan.value.fingerprint,confirmation:confirmation.value
    });
    emit('deleted',response.data.data);
  } catch (e) {
    error.value = normalizeError(e);
    plan.value = null; confirmation.value = '';
  } finally { busy.value = false; }
}

function selectPrincipalLinkDeletion(event) {
  deletePrincipalLinks.value = event.target.checked;
  if (deletePrincipalLinks.value) {
    replacement.value = '';
    deleteProducts.value = false;
  }
}

function selectProductDeletion(event) {
  deleteProducts.value = event.target.checked;
  if (deleteProducts.value) replacement.value = '';
}

watch(() => [props.open,props.kind,props.id],() => {
  searchRevision++; choicesLoading.value = false; choicesError.value = '';
  replacement.value = ''; choices.value = []; plan.value = null;
  deletePrincipalLinks.value = false; deleteProducts.value = false; productCount.value = 0;
  if (props.open) review();
  else { revision++; loading.value = false; }
});
watch([replacement, deleteProducts, deletePrincipalLinks], review);
</script>

<template>
  <AppModal :open="open" :title="`Tinjau Hapus ${labels[kind] || 'Master'}`" panel-class="max-w-4xl" :close-on-backdrop="!busy" :hide-close="busy" @close="!busy && emit('close')">
    <div class="space-y-4">
      <p class="text-sm text-slate-500 dark:text-slate-400">Periksa data yang terdampak. Server membuat cadangan sebelum menjalankan perubahan.</p>
      <label v-if="kind === 'principal' && !deactivating" class="flex items-start gap-3 rounded-xl border border-slate-300/40 p-3 text-sm">
        <input type="checkbox" class="mt-0.5 h-4 w-4" :checked="deletePrincipalLinks" :disabled="busy || loading" @change="selectPrincipalLinkDeletion" />
        <span>
          <span class="block font-semibold">Hapus juga pemetaan dan detail jurnal milik Principal</span>
          <span class="mt-1 block text-slate-500 dark:text-slate-400">Lihat pemetaan dan konfigurasi jurnal yang terdampak sebelum menghapus.</span>
        </span>
      </label>
      <label v-if="showProductChoice" class="flex items-start gap-3 rounded-xl border border-slate-300/40 p-3 text-sm">
        <input type="checkbox" class="mt-0.5 h-4 w-4" :checked="deleteProducts" :disabled="busy || loading" @change="selectProductDeletion" />
        <span>
          <span class="block font-semibold">Hapus juga {{ productCount }} produk uji Principal ini</span>
          <span class="mt-1 block text-slate-500 dark:text-slate-400">Untuk produk tanpa stok, riwayat transaksi, atau pemetaan Vendis.</span>
        </span>
      </label>
      <AppSearchSelect v-if="plan?.replacement_required && !deactivating && !deleteProducts && !deletePrincipalLinks" v-model="replacement" :label="`${labels[kind]} Pengganti`" placeholder="Pilih pengganti untuk data yang dipertahankan" :options="choices" :disabled="busy || loading" :loading="choicesLoading" :empty-text="choicesError || 'Data pengganti tidak ditemukan.'" remote-search @search="searchChoices" />
      <p v-if="loading" role="status">Memeriksa relasi dan dampak penghapusan…</p>
      <p v-if="error" role="alert" class="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">{{ error }}</p>
      <template v-if="plan">
        <div class="rounded-xl border border-slate-300/30 p-4">
          <p class="font-semibold">{{ plan.label }}: {{ plan.name }} · #{{ plan.id }}</p>
          <p class="mt-2 text-sm">{{ plan.notice }}</p>
        </div>
        <ul v-if="plan.delete_products && !deactivating" class="list-disc space-y-1 pl-6 text-sm" aria-label="Produk uji yang ditinjau">
          <li v-for="(item, index) in plan.products" :key="index">{{ item.code }} · {{ item.name }}</li>
          <li v-if="plan.product_count > plan.products.length">{{ plan.product_count - plan.products.length }} produk lainnya</li>
        </ul>
        <div v-if="deactivating" class="rounded-xl border border-amber-300/40 p-3">
          <p class="text-sm">Akun COA yang akan dinonaktifkan</p>
          <strong>{{ plan.coa_deactivated_ids.length }} akun</strong>
        </div>
        <div v-else class="grid grid-cols-3 gap-3">
          <div class="rounded-xl border border-rose-300/30 p-3"><p class="text-sm">Dihapus</p><strong>{{ plan.totals.delete }} baris</strong></div>
          <div class="rounded-xl border border-slate-300/30 p-3"><p class="text-sm">Dipertahankan</p><strong>{{ plan.totals.keep }} baris</strong></div>
          <div class="rounded-xl border border-emerald-300/30 p-3"><p class="text-sm">Pindah induk</p><strong>{{ plan.totals.transfer }} baris</strong></div>
        </div>
        <div v-if="plan.blockers.length" class="rounded-xl border border-amber-300/40 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"><p v-for="message in plan.blockers" :key="message" class="py-1">{{ message }}</p></div>
        <details class="rounded-xl border border-slate-300/30 p-3">
          <summary class="cursor-pointer font-medium">Rincian data yang terdampak</summary>
          <div class="mt-3 overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead>
                <tr>
                  <th class="p-2">Data</th>
                  <th v-if="deactivating" class="p-2">Nonaktifkan</th>
                  <th v-else class="p-2">Hapus</th>
                  <th class="p-2">Simpan</th>
                  <th v-if="!deactivating" class="p-2">Pindah induk</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in plan.tables" :key="row.table">
                  <td class="break-all p-2">{{ row.label }}</td>
                  <td class="p-2">{{ deactivating ? row.deactivate : row.delete }}</td>
                  <td class="p-2">{{ row.keep }}</td>
                  <td v-if="!deactivating" class="p-2">{{ row.transfer }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
        <label v-if="canExecute" class="block text-sm">
          Ketik <strong>{{ confirmationWord }}</strong> untuk melanjutkan
          <input v-model="confirmation" class="mt-2 w-full rounded-xl border border-slate-300 bg-transparent p-3 dark:border-slate-700" :disabled="busy" autocomplete="off" />
        </label>
      </template>
    </div>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-2">
        <button class="rounded-xl border px-4 py-2" :disabled="busy" @click="emit('close')">Batal</button>
        <button class="rounded-xl border px-4 py-2" :disabled="busy || loading" @click="review">Periksa ulang</button>
        <button class="rounded-xl bg-rose-600 px-4 py-2 font-medium text-white disabled:opacity-40" :disabled="!valid" @click="remove">
          {{ busy ? 'Memproses…' : deactivating ? 'Nonaktifkan Principal dan COA' : plan?.delete_products ? 'Hapus Principal dan Produk Uji' : 'Hapus Data yang Ditinjau' }}
        </button>
      </div>
    </template>
  </AppModal>
</template>
