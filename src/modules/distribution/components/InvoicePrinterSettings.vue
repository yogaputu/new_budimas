<script setup>
import { onMounted, ref } from 'vue';

import {
  checkBudimasAgent,
  listBudimasAgentPrinters,
  setAgentToken,
  clearAgentToken,
  hasAgentToken,
  getAgentToken,
  isAgentTokenRemembered,
  testPrintAgent
} from '@/utils/budimasPrintAgent';

import AppModal from '@/shared/components/AppModal.vue';
import {
  getInvoicePrinterSettings,
  listInvoicePrinters,
  saveInvoicePrinterSettings, getPrintEngine, setPrintEngine
} from '@/utils/invoicePrinter';


const props = defineProps({
  inline: {
    type: Boolean,
    default: false
  }
});

const open = ref(false);
const loading = ref(false);
const error = ref('');
const printers = ref([]);
const form = ref({ printerName: '', paperMode: 'auto', copies: 1 });
const agentTokenInput = ref('');
const agentLoading = ref(false);
const agentError = ref('');
const agentInfo = ref(null);
const agentPrinters = ref([]);
const agentHasToken = ref(hasAgentToken());
const engine = ref(getPrintEngine());
const printMode = ref('driver');
const rememberToken = ref(hasAgentToken() ? isAgentTokenRemembered() : true);
const savedMessage = ref('');
const testBusy = ref(false);
const testMessage = ref('');

async function runTestPrint() {
  testBusy.value = true; testMessage.value = '';
  try { const result = await testPrintAgent(form.value.printerName, printMode.value); testMessage.value = result.queued ? 'Pekerjaan diterima antrean printer (belum menjamin kertas tercetak).' : 'Permintaan dikirim.'; }
  catch (e) { testMessage.value = e.message || String(e); }
  finally { testBusy.value = false; }
}
function updateEngine(value) { engine.value = value; setPrintEngine(value); form.value.printerName = ''; refreshPrinters(); }

async function testAgent() {
  agentLoading.value = true;
  agentError.value = '';
  agentInfo.value = null;
  agentPrinters.value = [];

  try {
    if (agentTokenInput.value.trim()) {
      setAgentToken(agentTokenInput.value.trim(), rememberToken.value);

      agentTokenInput.value = '';
      agentHasToken.value = true;
    }

    agentInfo.value = await checkBudimasAgent();
    agentPrinters.value = await listBudimasAgentPrinters();
    printers.value = agentPrinters.value;
    if (!form.value.printerName && printers.value.length === 1) form.value.printerName = printers.value[0];

    if (getAgentToken()) setAgentToken(getAgentToken(), rememberToken.value);

  } catch (caught) {
    agentError.value = caught instanceof Error
      ? caught.message
      : 'Tidak dapat menghubungi Budimas Print Agent.';
  } finally {
    agentLoading.value = false;
  }
}

function forgetAgentToken() {
  clearAgentToken();

  agentHasToken.value = false;
  agentInfo.value = null;
  agentPrinters.value = [];
  agentTokenInput.value = '';
}


async function loadSettings() {
  error.value = '';
  let settingsError = '';
  try {
    form.value = { ...getInvoicePrinterSettings() };
  } catch (caught) {
    form.value = { printerName: '', paperMode: 'auto', copies: 1 };
    settingsError = caught instanceof Error ? caught.message : 'Pengaturan printer gagal dibaca.';
  }
  if (engine.value !== 'agent' || hasAgentToken()) await refreshPrinters();
  if (settingsError) error.value = settingsError;
}

async function openSettings() {
  open.value = true;
  await loadSettings();
}

async function refreshPrinters() {
  loading.value = true;
  error.value = '';
  try {
    printers.value = await listInvoicePrinters();
  } catch (caught) {
    error.value = caught instanceof Error
      ? caught.message
      : 'Tidak dapat terhubung ke QZ Tray. Pastikan QZ Tray sudah terpasang dan berjalan.';
  } finally {
    loading.value = false;
  }
}

function saveSettings() {
  try {
    if (hasAgentToken()) setAgentToken(getAgentToken(), rememberToken.value);
    saveInvoicePrinterSettings(form.value);
    savedMessage.value = 'Pengaturan tersimpan. Tidak perlu diatur ulang saat membuka ERP di browser ini.';
    if (!props.inline) open.value = false;
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : 'Pengaturan printer gagal disimpan.';
  }
}

onMounted(() => {
  if (props.inline) loadSettings();
});
</script>


<template>
  <button
    v-if="!inline"
    type="button"
    class="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
    @click="openSettings"
  >
    Pengaturan Printer
  </button>

  <component
    :is="inline ? 'section' : AppModal"
    v-bind="inline ? {} : { open, title: 'Pengaturan Printer Faktur', description: 'Pengaturan ini tersimpan di browser komputer ini.', size: 'md' }"
    :class="inline ? 'max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900' : ''"
    @close="open = false"
  >
    <div class="space-y-4 p-6">
      <section class="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700" aria-label="Unduh Print Agent">
        <h3 class="text-sm font-semibold">Pasang sekali di komputer ini</h3>
        <p class="text-xs text-slate-500">Agent otomatis aktif saat login. Setelah restart, shutdown, atau browser ditutup, pengaturan tetap tersimpan jika memakai akun dan profil browser yang sama serta Ingat koneksi dicentang.</p>
        <div class="flex flex-wrap gap-2">
          <a href="/downloads/print-agent/1.0.0/Budimas-Print-Agent-Windows.zip" download class="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700">Unduh Windows 7–11</a>
          <a href="/downloads/print-agent/1.0.0/Budimas-Print-Agent-macOS.zip" download class="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700">Unduh macOS 13+ (Intel / Apple Silicon)</a>
          <a href="/downloads/print-agent/1.0.0/panduan.html" target="_blank" rel="noopener" class="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700">Cara pemasangan</a>
        </div>
        <p class="text-xs text-slate-500">Jika berganti browser/profil atau menghapus data situs, sambungkan lagi. Instalasi dan uji cetak dilakukan pada komputer yang terhubung ke printer.</p>
      </section>
      <section class="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700" aria-label="Budimas Print Agent">
        <div>
          <h3 class="text-sm font-semibold">1. Hubungkan Agent sekali</h3>
          <p class="text-xs text-slate-500">Unduh Agent sesuai komputer. Windows: salin token dari ikon Agent dekat jam. macOS: jalankan Copy-Token.command. Tempel token di bawah dan hubungkan.</p>
        </div>
        <label class="block space-y-1 text-sm">
          <span>Token agent lokal</span>
          <input v-model="agentTokenInput" type="password" autocomplete="off" :placeholder="agentHasToken ? 'Token sudah tersimpan; isi hanya untuk mengganti' : 'Masukkan token agent'"
            class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950" />
        </label>
        <p class="text-xs text-slate-500">Token dan pilihan printer tersimpan di browser ini bila opsi ingat diaktifkan. Browser/perangkat lain perlu disambungkan sekali lagi.</p>
        <p v-if="agentHasToken" class="text-sm text-emerald-700">Token tersedia di browser ini; kolom sengaja dikosongkan. Tidak perlu memasukkannya kembali.</p>
        <p class="text-xs text-slate-500">Gunakan browser dan profil yang sama, bukan InPrivate/Incognito. Mode privat menghapus koneksi tersimpan saat seluruh jendelanya ditutup.</p>
        <label class="flex items-center gap-2 text-sm"><input v-model="rememberToken" type="checkbox"> Ingat koneksi di komputer ini</label>
        <div class="flex flex-wrap gap-2">
          <button type="button" :disabled="agentLoading" class="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700" @click="testAgent">
            {{ agentLoading ? 'Memeriksa...' : 'Hubungkan & Cari Printer' }}
          </button>
          <button v-if="agentHasToken" type="button" class="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700" @click="forgetAgentToken">Hapus Token</button>
        </div>
        <p v-if="agentInfo" class="text-sm text-emerald-700 dark:text-emerald-400" role="status">
          Agent terhubung: {{ agentInfo.agent }} (v{{ agentInfo.version }}) — {{ agentPrinters.length }} printer terdeteksi.
        </p>
        <p v-if="agentError" class="text-sm text-rose-600" role="alert">{{ agentError }}</p>
        <ul v-if="agentPrinters.length" class="list-inside list-disc text-sm">
          <li v-for="printer in agentPrinters" :key="printer">{{ printer }}</li>
        </ul>
      </section>
      <label class="block space-y-1 text-sm font-medium"><span>Metode printer</span>
        <select :value="engine" @change="updateEngine($event.target.value)" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
          <option value="agent">Budimas Print Agent (utama)</option><option value="qz">QZ Tray (cadangan)</option>
        </select>
      </label>
      <div class="flex items-center justify-between gap-3">
        <p class="text-sm text-slate-600 dark:text-slate-300">
          {{ loading ? `Menghubungkan ke ${engine === 'agent' ? 'Budimas Agent' : 'QZ Tray'}...` : `${printers.length} printer ditemukan` }}
        </p>
        <button
          type="button"
          class="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
          :disabled="loading"
          @click="refreshPrinters"
        >
          Cari Ulang
        </button>
      </div>

      <label class="block space-y-1 text-sm font-medium">
        <span>2. Pilih printer faktur</span>


        <select v-model="form.printerName" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
          <option value="">Pilih printer</option>
          <option v-for="printer in printers" :key="printer" :value="printer">{{ printer }}</option>
        </select>
      </label>

      <label class="block space-y-1 text-sm font-medium">
        <span>3. Ukuran kertas</span>
        <select v-model="form.paperMode" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
          <option value="auto">Otomatis (½ Letter / Letter)</option>
          <option value="half-letter">½ Letter</option>
          <option value="letter-landscape">Letter mendatar</option>
          <option value="a4-landscape">A4 mendatar</option>
        </select>
      </label>

      <label class="block space-y-1 text-sm font-medium">
        <span>Jumlah salinan</span>
        <input v-model.number="form.copies" type="number" min="1" max="10" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
      </label>

      <div v-if="engine === 'agent'" class="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        <label class="block space-y-1 text-sm"><span>Mode test print</span><select v-model="printMode" class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"><option value="raw">ESC/P RAW</option><option value="driver">Driver PDF</option></select></label>
        <button type="button" :disabled="testBusy || !printers.includes(form.printerName)" @click="runTestPrint" class="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700">{{ testBusy ? 'Mengirim...' : 'Test Print' }}</button>
        <p v-if="testMessage" role="status" class="text-xs">{{ testMessage }}</p>
      </div>
      <p v-if="savedMessage" class="text-sm text-emerald-700" role="status">{{ savedMessage }}</p>
      <p v-if="error" class="text-sm text-rose-600" role="alert">{{ error }}</p>
      <div class="flex justify-end gap-2">
        <button type="button" class="rounded-xl border border-slate-300 px-4 py-2 text-sm dark:border-slate-700" @click="open = false">Batal</button>
        <button
          type="button"
          class="rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          :disabled="loading || !printers.includes(form.printerName)"
          @click="saveSettings"
        >
          Simpan Pengaturan
        </button>
      </div>
    </div>
  </component>
</template>
