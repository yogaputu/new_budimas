
<script setup>
import { ref, onMounted, watch, computed } from 'vue'

import {
  loadPrinterProfiles,
  savePrinterProfiles,
  suggestPrinter,
  getLocalPrinters
} from '@/utils/budimasPrinterProfiles'

import {
  hasAgentToken,
  testPrintAgent
} from '@/utils/budimasPrintAgent'

const props = defineProps({
  token: {
    type: String,
    default: ''
  }
})

const profiles = ref(loadPrinterProfiles())
const printers = ref([])
const loading = ref(false)
const printing = ref('')
const saving = ref(false)
const message = ref('')
const error = ref('')
const agentConnected = ref(false)

const documents = [
  {
    key: 'faktur',
    label: 'Faktur Penjualan',
    description: 'Faktur penjualan dan nota pelanggan',
    defaultMode: 'raw'
  },
  {
    key: 'suratJalan',
    label: 'Surat Jalan',
    description: 'Dokumen pengiriman dan distribusi',
    defaultMode: 'raw'
  },
  {
    key: 'laporan',
    label: 'Laporan / A4',
    description: 'Laporan, dokumen PDF, dan invoice A4',
    defaultMode: 'driver'
  }
]

const printerCount = computed(() => printers.value.length)

const isAgentReady = computed(() => {
  return agentConnected.value && hasAgentToken()
})

function clearMessages() {
  message.value = ''
  error.value = ''
}

function normalizePrinters(data) {
  if (!Array.isArray(data)) return []

  return data
    .map(item => {
      if (typeof item === 'string') {
        return item.trim()
      }

      if (item && typeof item === 'object') {
        return String(
          item.name || item.printerName || ''
        ).trim()
      }

      return ''
    })
    .filter(Boolean)
    .filter((value, index, array) => {
      return array.indexOf(value) === index
    })
}

async function refreshPrinters() {
  clearMessages()

  if (!hasAgentToken()) {
    agentConnected.value = false
    error.value =
      'Token agent belum tersedia. Hubungkan Budimas Print Agent terlebih dahulu.'
    return
  }

  loading.value = true

  try {
    const result = await getLocalPrinters()

    printers.value = normalizePrinters(result)
    agentConnected.value = true

    for (const profile of Object.values(profiles.value)) {
      if (
        profile.printer &&
        printers.value.includes(profile.printer)
      ) {
        continue
      }

      profile.printer = suggestPrinter(
        printers.value,
        profile.match
      )
    }

    message.value =
      `${printerCount.value} printer berhasil terdeteksi dari Budimas Print Agent.`

    if (printerCount.value === 0) {
      message.value =
        'Agent terhubung, tetapi belum ada printer terdaftar pada komputer ini.'
    }
  } catch (err) {
    agentConnected.value = false
    printers.value = []

    error.value =
      err instanceof Error
        ? err.message
        : 'Gagal mengambil daftar printer dari agent.'
  } finally {
    loading.value = false
  }
}

function updatePrinter(key, value) {
  if (!profiles.value[key]) return

  profiles.value[key].printer = value
  clearMessages()
}

function updateMode(key, value) {
  if (!profiles.value[key]) return

  profiles.value[key].mode = value
  clearMessages()
}

function saveSettings() {
  clearMessages()

  saving.value = true

  try {
    for (const doc of documents) {
      const profile = profiles.value[doc.key]

      if (!profile) {
        throw new Error(
          `Konfigurasi ${doc.label} tidak ditemukan.`
        )
      }

      if (
        profile.printer &&
        !printers.value.includes(profile.printer)
      ) {
        throw new Error(
          `Printer ${profile.printer} tidak ditemukan pada komputer ini.`
        )
      }

      if (!['raw', 'driver'].includes(profile.mode)) {
        throw new Error(
          `Mode cetak ${doc.label} tidak valid.`
        )
      }
    }

    savePrinterProfiles(profiles.value)

    message.value =
      'Pengaturan printer per dokumen berhasil disimpan pada browser komputer ini.'
  } catch (err) {
    error.value =
      err instanceof Error
        ? err.message
        : 'Gagal menyimpan pengaturan printer.'
  } finally {
    saving.value = false
  }
}

async function testPrint(key) {
  clearMessages()

  const profile = profiles.value[key]

  if (!profile) {
    error.value = 'Konfigurasi dokumen tidak ditemukan.'
    return
  }

  if (!isAgentReady.value) {
    error.value =
      'Budimas Print Agent belum terhubung. Klik Refresh Printer terlebih dahulu.'
    return
  }

  if (!profile.printer) {
    error.value =
      'Silakan pilih printer terlebih dahulu.'
    return
  }

  if (!printers.value.includes(profile.printer)) {
    error.value =
      'Printer yang dipilih tidak ditemukan pada komputer ini.'
    return
  }

  if (!['raw', 'driver'].includes(profile.mode)) {
    error.value = 'Mode cetak tidak dikenal.'
    return
  }

  printing.value = key

  try {
    const result = await testPrintAgent(
      profile.printer,
      profile.mode
    )

    if (result.queued === false) {
      throw new Error(
        result.error ||
        'Agent tidak menerima pekerjaan cetak.'
      )
    }

    message.value =
      `Test print ${profile.mode === 'raw' ? 'ESC/P RAW' : 'PDF Driver'} ` +
      `berhasil dikirim ke ${profile.printer}. ` +
      'Periksa apakah dokumen benar-benar tercetak.'
  } catch (err) {
    error.value =
      err instanceof Error
        ? err.message
        : 'Test print gagal.'
  } finally {
    printing.value = ''
  }
}

watch(
  () => props.token,
  token => {
    if (token && hasAgentToken()) {
      refreshPrinters()
    } else {
      agentConnected.value = false
      printers.value = []
    }
  }
)

onMounted(() => {
  if (hasAgentToken()) {
    refreshPrinters()
  }
})
</script>

<template>
  <section class="budimas-printer-profiles">

    <div class="header">
      <div>
        <h3>Pengaturan Printer Per Dokumen</h3>
        <p>
          Tentukan printer untuk faktur, surat jalan,
          dan laporan pada komputer ini.
        </p>
      </div>

      <button
        type="button"
        class="refresh-button"
        :disabled="loading || !!printing"
        @click="refreshPrinters"
      >
        {{ loading ? 'Mendeteksi...' : 'Refresh Printer' }}
      </button>
    </div>

    <div class="agent-status">
      <span
        class="status-dot"
        :class="{ connected: isAgentReady }"
      ></span>

      <span>
        {{
          isAgentReady
            ? `Agent terhubung — ${printerCount} printer`
            : 'Agent belum terhubung'
        }}
      </span>
    </div>

    <div
      v-if="message"
      class="alert success"
      role="status"
    >
      {{ message }}
    </div>

    <div
      v-if="error"
      class="alert error"
      role="alert"
    >
      {{ error }}
    </div>

    <div class="printer-list">
      <div
        v-for="doc in documents"
        :key="doc.key"
        class="printer-card"
      >
        <div class="card-header">
          <h4>{{ doc.label }}</h4>
          <small>{{ doc.description }}</small>
        </div>

        <div class="form-group">
          <label :for="`printer-${doc.key}`">
            Pilih Printer
          </label>

          <select
            :id="`printer-${doc.key}`"
            :value="profiles[doc.key].printer"
            :disabled="loading || !isAgentReady"
            @change="
              updatePrinter(doc.key, $event.target.value)
            "
          >
            <option value="">
              -- Pilih Printer --
            </option>

            <option
              v-for="printer in printers"
              :key="printer"
              :value="printer"
            >
              {{ printer }}
            </option>
          </select>
        </div>

        <div class="form-group">
          <label :for="`mode-${doc.key}`">
            Mode Cetak
          </label>

          <select
            :id="`mode-${doc.key}`"
            :value="profiles[doc.key].mode"
            :disabled="!!printing"
            @change="
              updateMode(doc.key, $event.target.value)
            "
          >
            <option value="raw">
              ESC/P RAW
            </option>

            <option value="driver">
              Windows / macOS Driver (PDF)
            </option>
          </select>
        </div>

        <div class="mode-info">
          <template
            v-if="profiles[doc.key].mode === 'raw'"
          >
            Mode RAW cocok untuk printer dot matrix
            Epson LX/LQ yang mendukung ESC/P.
          </template>

          <template v-else>
            Mode PDF menggunakan driver Windows/macOS.
            Cocok untuk HP LaserJet dan Epson Inkjet.
          </template>
        </div>

        <button
          type="button"
          class="test-button"
          :disabled="
            !isAgentReady ||
            !profiles[doc.key].printer ||
            loading ||
            !!printing
          "
          @click="testPrint(doc.key)"
        >
          {{
            printing === doc.key
              ? 'Mengirim Test Print...'
              : 'Test Print'
          }}
        </button>
      </div>
    </div>

    <div class="footer">
      <span class="save-info">
        Pengaturan disimpan pada browser komputer ini.
      </span>

      <button
        type="button"
        class="save-button"
        :disabled="saving || loading || !!printing"
        @click="saveSettings"
      >
        {{
          saving
            ? 'Menyimpan...'
            : 'Simpan Pengaturan'
        }}
      </button>
    </div>

  </section>
</template>

<style scoped>
.budimas-printer-profiles {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 20px;
  color: inherit;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}

.header h3 {
  margin: 0 0 6px;
  font-size: 18px;
  font-weight: 600;
}

.header p {
  margin: 0;
  opacity: 0.65;
  font-size: 13px;
}

.agent-status {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  opacity: 0.85;
}

.status-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #94a3b8;
}

.status-dot.connected {
  background: #22c55e;
}

.printer-list {
  display: grid;
  grid-template-columns: repeat(
    auto-fit,
    minmax(230px, 1fr)
  );
  gap: 16px;
}

.printer-card {
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 12px;
  padding: 16px;
  background: rgba(148, 163, 184, 0.05);
}

.card-header {
  margin-bottom: 16px;
}

.card-header h4 {
  margin: 0 0 5px;
  font-size: 15px;
}

.card-header small {
  opacity: 0.6;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 14px;
}

.form-group label {
  font-size: 13px;
  font-weight: 500;
}

.form-group select {
  width: 100%;
  padding: 10px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  border-radius: 8px;
  background: var(--surface, #1e293b);
  color: inherit;
}

.mode-info {
  font-size: 12px;
  line-height: 1.5;
  opacity: 0.65;
  margin-bottom: 14px;
}

button {
  cursor: pointer;
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: transparent;
  color: inherit;
}

button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.refresh-button {
  white-space: nowrap;
}

.test-button {
  width: 100%;
}

.footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.save-info {
  font-size: 12px;
  opacity: 0.6;
}

.save-button {
  background: #2563eb;
  color: white;
  border: none;
  font-weight: 600;
}

.alert {
  padding: 12px;
  border-radius: 8px;
  font-size: 13px;
}

.success {
  background: rgba(22, 163, 74, 0.12);
  color: #22c55e;
}

.error {
  background: rgba(239, 68, 68, 0.12);
  color: #ef4444;
}

@media (max-width: 640px) {
  .header {
    flex-direction: column;
    align-items: stretch;
  }

  .footer {
    flex-direction: column;
    align-items: stretch;
  }

  .save-button {
    width: 100%;
  }
}
</style>
