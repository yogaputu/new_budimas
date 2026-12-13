<script setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, useId, watch } from 'vue';
import AppSearchSelect from '@/shared/components/AppSearchSelect.vue';
import AppModal from '@/shared/components/AppModal.vue';
import { getAuditJobs, createAuditJob, getAuditJob, cancelAuditJob } from '@/api/ai';
import { normalizeError, unwrapResponse } from '@/utils/api';
import '../audit.css';

const props = defineProps({
  bootstrap: { type: Object, default: () => ({}) },
  scope: { type: Object, default: () => ({}) }
});

const uid = useId();
const tabList = ref(null);
const kind = ref('data');
const selectedChecks = reactive({ data: 'all', code: 'all' });
const questions = reactive({ data: '', code: '' });
const selectedIds = reactive({ data: null, code: null });
const jobs = ref([]);
const loadedIds = reactive(new Set());
const detailErrors = reactive({});
const listLoading = ref(false);
const listError = ref('');
const detailLoadingId = ref(null);
const creating = ref(false);
const cancellingId = ref(null);
const actionError = ref('');
const findingDetail = ref(null);

const jobStates = {
  QUEUED: 'Dalam antrean', RUNNING: 'Berjalan', COMPLETED: 'Selesai',
  FAILED: 'Gagal', CANCELLED: 'Dibatalkan'
};
const checkStates = { passed: 'Lulus', findings: 'Ada temuan', skipped: 'Dilewati' };
const severityLabels = { critical: 'Kritis', high: 'Tinggi', medium: 'Sedang', low: 'Rendah', info: 'Informasi', error: 'Ketidaksesuaian', warning: 'Perlu diperiksa' };
const tabs = computed(() => props.bootstrap?.can_audit_code
  ? [{ key: 'data', title: 'Audit data' }, { key: 'code', title: 'Audit kode' }]
  : [{ key: 'data', title: 'Audit data' }]);
const checks = computed(() => {
  const rows = props.bootstrap?.[`${kind.value}_checks`];
  return Array.isArray(rows) ? rows.filter(row => row && typeof row.key === 'string' && row.key !== 'all') : [];
});
const checkOptions = computed(() => [
  { value: 'all', label: checks.value.length ? `Semua pemeriksaan (${checks.value.length})` : 'Seluruh pemeriksaan kode' },
  ...checks.value.map(check => ({ value: check.key, label: check.title || check.key }))
]);
const checkDescription = computed(() => selectedChecks[kind.value] === 'all'
  ? 'Jalankan seluruh pemeriksaan yang tersedia pada tab ini.'
  : checks.value.find(check => check.key === selectedChecks[kind.value])?.description);
const visibleJobs = computed(() => jobs.value.filter(job => job.kind === kind.value)
  .slice().sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0)));
const currentJob = computed(() => visibleJobs.value.find(job => idKey(job.id) === selectedIds[kind.value]) || null);
const report = computed(() => {
  const value = currentJob.value?.report;
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
});
const reportChecks = computed(() => Array.isArray(report.value?.checks) ? report.value.checks.filter(Boolean) : []);
const shownFindings = computed(() => reportChecks.value.reduce((total, check) => total + findingsOf(check).length, 0));
const currentDetailError = computed(() => currentJob.value ? detailErrors[idKey(currentJob.value.id)] : '');
const detailLoading = computed(() => currentJob.value && detailLoadingId.value === idKey(currentJob.value.id));
const scopeEntries = computed(() => [
  ['Periode', `${props.scope?.date_from || 'Awal periode'} — ${props.scope?.date_to || 'Akhir periode'}`],
  ['Perusahaan', scopeValue(props.scope?.id_perusahaan)],
  ['Cabang', scopeValue(props.scope?.id_cabang)],
  ['Principal', scopeValue(props.scope?.id_principal)]
]);
const invalidPeriod = computed(() => Boolean(props.scope?.date_from && props.scope?.date_to
  && props.scope.date_from > props.scope.date_to));
const canCreate = computed(() => !creating.value && (checks.value.length > 0 || (props.bootstrap?.[`${kind.value}_checks`]||[]).some(check => check.key === 'all')) && !invalidPeriod.value
  && questions[kind.value].length <= 2000 && allowedKind(kind.value) && props.bootstrap?.worker?.ready !== false
  && (selectedChecks[kind.value] === 'all' || checks.value.some(check => check.key === selectedChecks[kind.value])));
const snapshotFileCount = computed(() => {
  const files = props.bootstrap?.code_snapshot?.files;
  return Array.isArray(files) ? files.length : typeof files === 'number' ? files : null;
});
const evidenceEntries = computed(() => {
  const evidence = findingDetail.value?.finding?.evidence;
  return evidence && typeof evidence === 'object' ? Object.entries(evidence) : [];
});
const sourceEntries = computed(() => {
  const source = findingDetail.value?.finding?.source;
  return [['Dataset', source?.dataset], ['Berkas', source?.path], ['Baris', source?.line], ['Dokumen', source?.document_id]]
    .filter(([, value]) => value !== undefined && value !== null && value !== '');
});

// APIs do not accept AbortSignals. Epochs discard late responses after a route
// change; per-job versions keep a pre-cancellation read from restoring RUNNING.
let live = false;
let epoch = 0;
let listVersion = 0;
let pollTimer = null;
let polling = false;
const readVersions = new Map();
const writeVersions = new Map();
const pendingReads = new Map();

function idKey(id) { return String(id); }
function allowedKind(value) { return value === 'data' || (value === 'code' && Boolean(props.bootstrap?.can_audit_code)); }
function isActive(job) { return job?.state === 'QUEUED' || job?.state === 'RUNNING'; }
function scopeValue(value) { return value === '' || value === undefined || value === null ? 'Semua yang diizinkan' : `ID ${value}`; }
function findingsOf(check) { return Array.isArray(check?.findings) ? check.findings.filter(Boolean) : []; }
function severityTone(value) { if(value==='error')return 'high';if(value==='warning')return 'medium';return ['critical', 'high', 'medium', 'low', 'info'].includes(value) ? value : 'info'; }
function dateLabel(value) {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime())
    ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
    : 'Waktu tidak tersedia';
}
function formatEvidence(value) {
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value, null, 2) ?? '—'; } catch { return 'Bukti tidak dapat ditampilkan.'; }
}
function validJob(value) {
  return value && ['string', 'number'].includes(typeof value.id) && value.id !== ''
    && ['data', 'code'].includes(value.kind) && Object.hasOwn(jobStates, value.state);
}
function responseJob(response, expectedId) {
  const value = unwrapResponse(response);
  if (!validJob(value) || (expectedId !== undefined && idKey(value.id) !== idKey(expectedId))) {
    throw new Error('Respons tugas audit tidak valid. Muat ulang untuk memeriksa statusnya.');
  }
  return value;
}
function upsertJob(job) {
  if (!allowedKind(job.kind)) return;
  const key = idKey(job.id);
  const index = jobs.value.findIndex(item => idKey(item.id) === key);
  if (index < 0) jobs.value.unshift({ ...job });
  else jobs.value[index] = { ...jobs.value[index], ...job };
  writeVersions.set(key, (writeVersions.get(key) || 0) + 1);
}
function clearPoll() {
  if (pollTimer !== null) clearTimeout(pollTimer);
  pollTimer = null;
}
function schedulePoll() {
  clearPoll();
  if (!live || polling || cancellingId.value !== null || !jobs.value.some(job => allowedKind(job.kind) && isActive(job))) return;
  pollTimer = setTimeout(async () => {
    pollTimer = null;
    const cycle = epoch;
    polling = true;
    const activeJobs = jobs.value.filter(job => allowedKind(job.kind) && isActive(job));
    await Promise.allSettled(activeJobs.map(job => loadJob(job.id)));
    if (!live || cycle !== epoch) return;
    polling = false;
    schedulePoll();
  }, 2000);
}
async function loadJob(id, foreground = false) {
  if (!live) return;
  const key = idKey(id);
  if (foreground) detailLoadingId.value = key;
  if (pendingReads.has(key)) return pendingReads.get(key);
  const cycle = epoch;
  const version = (readVersions.get(key) || 0) + 1;
  readVersions.set(key, version);
  const isCurrent = () => live && cycle === epoch && readVersions.get(key) === version;
  // Defer execution one microtask so even a synchronous API error cleans up the
  // registered promise, rather than leaving an entry in pendingReads.
  const request = Promise.resolve().then(async () => {
    if (!isCurrent()) return;
    try {
      const job = responseJob(await getAuditJob(id), id);
      if (!isCurrent() || !allowedKind(job.kind)) return;
      upsertJob(job);
      loadedIds.add(key);
      delete detailErrors[key];
    } catch (error) {
      if (isCurrent()) detailErrors[key] = normalizeError(error, 'Laporan belum dapat dimuat.');
    } finally {
      if (isCurrent()) {
        pendingReads.delete(key);
        if (detailLoadingId.value === key) detailLoadingId.value = null;
        schedulePoll();
      }
    }
  });
  pendingReads.set(key, request);
  return request;
}
async function loadJobs() {
  if (!live || listLoading.value) return;
  const cycle = epoch;
  const version = ++listVersion;
  const before = new Map(writeVersions);
  const previousId = currentJob.value?.id;
  listLoading.value = true;
  listError.value = '';
  try {
    const rows = unwrapResponse(await getAuditJobs());
    if (!live || cycle !== epoch || version !== listVersion) return;
    if (!Array.isArray(rows) || rows.some(row => !validJob(row))) throw new Error('Daftar tugas audit tidak valid.');
    for (const job of rows) {
      const key = idKey(job.id);
      if (writeVersions.get(key) === before.get(key)) upsertJob(job);
    }
    for (const tab of tabs.value) {
      if (!jobs.value.some(job => job.kind === tab.key && idKey(job.id) === selectedIds[tab.key])) {
        const newest = jobs.value.filter(job => job.kind === tab.key)
          .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0))[0];
        selectedIds[tab.key] = newest ? idKey(newest.id) : null;
      }
    }
    if (previousId !== undefined && currentJob.value && idKey(previousId) === idKey(currentJob.value.id)) {
      void loadJob(previousId, true);
    }
  } catch (error) {
    if (live && cycle === epoch) listError.value = normalizeError(error, 'Daftar tugas belum dapat dimuat.');
  } finally {
    if (live && cycle === epoch) {
      listLoading.value = false;
      schedulePoll();
    }
  }
}
async function createJob() {
  if (!live || !canCreate.value) return;
  const cycle = epoch;
  const submittedKind = kind.value;
  const payload = {
    kind: submittedKind, check: selectedChecks[submittedKind],
    scope: { ...props.scope }, question: questions[submittedKind].trim()
  };
  creating.value = true;
  actionError.value = '';
  try {
    const job = responseJob(await createAuditJob(payload));
    if (!live || cycle !== epoch || !allowedKind(job.kind)) return;
    upsertJob(job);
    selectedIds[job.kind] = idKey(job.id);
  } catch (error) {
    if (live && cycle === epoch) actionError.value = `${normalizeError(error, 'Tugas audit belum dapat dibuat.')} Muat ulang daftar tugas sebelum mencoba lagi.`;
  } finally {
    if (live && cycle === epoch) { creating.value = false; schedulePoll(); }
  }
}
async function cancelJob() {
  const job = currentJob.value;
  if (!live || !isActive(job) || cancellingId.value !== null) return;
  const cycle = epoch;
  const key = idKey(job.id);
  cancellingId.value = key;
  actionError.value = '';
  clearPoll();
  readVersions.set(key, (readVersions.get(key) || 0) + 1);
  pendingReads.delete(key);
  detailLoadingId.value = null;
  try {
    const response = await cancelAuditJob(job.id);
    if (!live || cycle !== epoch) return;
    const result = unwrapResponse(response);
    // An acknowledgement is not proof of CANCELLED. Read the backend state.
    if (validJob(result) && idKey(result.id) === key) upsertJob(result);
    else await loadJob(job.id, true);
  } catch (error) {
    if (live && cycle === epoch) actionError.value = normalizeError(error, 'Permintaan pembatalan gagal. Status tugas belum berubah.');
  } finally {
    if (live && cycle === epoch) { cancellingId.value = null; schedulePoll(); }
  }
}
function exportReport() {
  if (!currentJob.value || !report.value) return;
  let url;
  let link;
  try {
    const { id, kind: jobKind, state, created_at } = currentJob.value;
    const blob = new Blob([JSON.stringify({ id, kind: jobKind, state, created_at, report: report.value }, null, 2)], { type: 'application/json;charset=utf-8' });
    url = URL.createObjectURL(blob);
    link = document.createElement('a');
    link.href = url;
    link.download = `audit-${jobKind}-${idKey(id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)}.json`;
    document.body.appendChild(link);
    link.click();
  } catch {
    actionError.value = 'Laporan belum dapat diekspor. Coba kembali.';
  } finally {
    link?.remove();
    if (url) URL.revokeObjectURL(url);
  }
}
function onTabKeydown(event, index) {
  const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  event.preventDefault();
  const count = tabs.value.length;
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1
    : (index + (event.key === 'ArrowRight' ? 1 : -1) + count) % count;
  kind.value = tabs.value[next].key;
  nextTick(() => tabList.value?.querySelector('[aria-selected="true"]')?.focus());
}
function resume() {
  if (live) return;
  live = true;
  epoch += 1;
  void loadJobs();
  schedulePoll();
}
function suspend() {
  live = false;
  epoch += 1;
  clearPoll();
  polling = false;
  pendingReads.clear();
  listLoading.value = false;
  detailLoadingId.value = null;
  creating.value = false;
  cancellingId.value = null;
  findingDetail.value = null;
}

watch(() => props.bootstrap?.can_audit_code, allowed => {
  if (!allowed) {
    if (kind.value === 'code') kind.value = 'data';
    if (findingDetail.value?.kind === 'code') findingDetail.value = null;
  }
  if (allowed && live) void loadJobs();
  schedulePoll();
});
watch(checks, available => {
  if (!available.some(check => check.key === selectedChecks[kind.value])) selectedChecks[kind.value] = 'all';
});
watch(() => [kind.value, selectedIds[kind.value]], () => {
  findingDetail.value = null;
  actionError.value = '';
  if (currentJob.value) void loadJob(currentJob.value.id, true);
});
onMounted(resume);
onActivated(resume);
onDeactivated(suspend);
onBeforeUnmount(suspend);
</script>

<template>
  <section class="agent-audit-ui" aria-label="Ruang kerja audit">
    <header class="agent-audit-header">
      <div><p class="agent-audit-eyebrow">BUDIMAS AGENT</p><h2>Ruang kerja audit</h2><p>Periksa data dan telusuri temuan beserta sumbernya.</p></div>
      <span class="agent-audit-readonly">Baca saja</span>
    </header>

    <div ref="tabList" class="agent-audit-tabs" role="tablist" aria-label="Jenis audit">
      <button v-for="(tab, index) in tabs" :id="`${uid}-tab-${tab.key}`" :key="tab.key" type="button" role="tab"
        :aria-selected="kind === tab.key" :aria-controls="`${uid}-panel-${tab.key}`" :tabindex="kind === tab.key ? 0 : -1"
        @click="kind = tab.key" @keydown="onTabKeydown($event, index)">{{ tab.title }}</button>
    </div>

    <div :id="`${uid}-panel-${kind}`" role="tabpanel" :aria-labelledby="`${uid}-tab-${kind}`" class="agent-audit-body">
      <div class="agent-audit-intro">
        <strong>{{ kind === 'data' ? 'Pemeriksaan data operasional' : 'Pemeriksaan kode rilis' }}</strong>
        <p>{{ kind === 'data' ? 'Cakupan mengikuti filter dan hak akses akun Anda.' : 'Temuan mengacu pada salinan kode rilis yang tersedia; perubahan berikutnya perlu diperiksa kembali.' }}</p>
        <p v-if="kind === 'code' && bootstrap?.code_snapshot" class="agent-audit-snapshot">
          Kode rilis: <code>{{ bootstrap.code_snapshot.revision || 'Revisi tidak tersedia' }}</code>
          <span v-if="snapshotFileCount !== null"> · {{ snapshotFileCount }} berkas</span>
        </p>
      </div>

      <div class="agent-audit-layout">
        <aside class="agent-audit-sidebar">
          <form class="agent-audit-card agent-audit-form" aria-label="Buat tugas audit" @submit.prevent="createJob">
            <h3>Audit baru</h3>
            <AppSearchSelect v-model="selectedChecks[kind]" label="Pemeriksaan" :options="checkOptions" :clearable="false"
              :disabled="creating || !checks.length" :input-id="`${uid}-check`" aria-label="Pilih pemeriksaan audit" />
            <p class="agent-audit-muted">{{ canCreate || checks.length ? checkDescription : 'Pilih pemeriksaan yang tersedia.' }}</p><p v-if="bootstrap?.worker?.ready === false" class="agent-audit-notice" role="status">Worker pemeriksa belum siap. Muat ulang beberapa saat lagi.</p>
            <details v-if="checks.length && selectedChecks[kind] === 'all'" class="agent-audit-disclosure">
              <summary>Lihat {{ checks.length }} pemeriksaan</summary>
              <ul><li v-for="check in checks" :key="check.key"><strong>{{ check.title || check.key }}</strong><p>{{ check.description }}</p></li></ul>
            </details>
            <details class="agent-audit-disclosure">
              <summary>Cakupan audit baru</summary>
              <dl class="agent-audit-meta"><div v-for="[label, value] in scopeEntries" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div></dl>
              <p class="agent-audit-muted">Menggunakan filter saat tombol Jalankan audit ditekan.</p>
            </details>
            <details v-if="bootstrap?.limits && Object.keys(bootstrap.limits).length" class="agent-audit-disclosure">
              <summary>Batas pemeriksaan</summary><p class="agent-audit-muted">Maksimal {{ bootstrap.limits.active_per_user || 2 }} tugas aktif per akun. Contoh temuan dibatasi; jumlah total ditampilkan bila tersedia.</p>
            </details>
            <label :for="`${uid}-question`" class="field-label">Fokus tambahan <span class="agent-audit-optional">(opsional)</span></label>
            <textarea :id="`${uid}-question`" v-model="questions[kind]" class="field-control" rows="3" maxlength="2000"
              :disabled="creating" :aria-describedby="`${uid}-question-help`" placeholder="Contoh: telusuri selisih dan jelaskan sumber buktinya." />
            <p :id="`${uid}-question-help`" class="agent-audit-muted agent-audit-counter">{{ questions[kind].length }} / 2.000 karakter</p>
            <p v-if="invalidPeriod" class="agent-audit-error" role="alert">Tanggal awal harus sebelum atau sama dengan tanggal akhir.</p>
            <button type="submit" class="btn-primary" :disabled="!canCreate">{{ creating ? 'Membuat tugas…' : 'Jalankan audit' }}</button>
          </form>

          <section class="agent-audit-card agent-audit-tasks" aria-label="Daftar tugas audit" :aria-busy="listLoading">
            <div class="agent-audit-section-heading"><h3>Tugas audit</h3><button type="button" class="agent-audit-link" :disabled="listLoading" @click="loadJobs">{{ listLoading ? 'Memuat…' : 'Muat ulang' }}</button></div>
            <p v-if="listError" role="alert" class="agent-audit-error">{{ listError }}</p>
            <p v-if="!visibleJobs.length" class="agent-audit-muted">{{ listLoading ? 'Memuat daftar tugas…' : listError ? 'Daftar tugas belum tersedia.' : 'Belum ada tugas audit pada tab ini.' }}</p>
            <div v-else class="agent-audit-job-list">
              <button v-for="job in visibleJobs" :key="job.id" type="button" class="agent-audit-job"
                :class="{ 'is-selected': currentJob?.id === job.id }" :aria-pressed="currentJob?.id === job.id" @click="selectedIds[kind] = idKey(job.id)">
                <span class="agent-audit-job-title">Audit {{ job.kind === 'data' ? 'data' : 'kode' }} <span>#{{ String(job.id).slice(0,8) }}</span></span>
                <span class="agent-audit-job-meta"><time :datetime="job.created_at">{{ dateLabel(job.created_at) }}</time><span class="agent-audit-badge" :data-state="job.state">{{ jobStates[job.state] }}</span></span>
              </button>
            </div>
          </section>
        </aside>

        <section class="agent-audit-card agent-audit-report" aria-label="Laporan audit" :aria-busy="Boolean(detailLoading)">
          <div class="agent-audit-section-heading agent-audit-report-heading">
            <div><h3>Laporan audit <span v-if="currentJob" class="agent-audit-muted">#{{ String(currentJob.id).slice(0,8) }}</span></h3><p v-if="currentJob" class="agent-audit-muted">Dibuat {{ dateLabel(currentJob.created_at) }}</p></div>
            <div class="agent-audit-actions">
              <button v-if="report" type="button" class="btn-secondary" @click="exportReport">Ekspor JSON</button>
              <button v-if="isActive(currentJob)" type="button" class="btn-secondary" :disabled="cancellingId !== null" @click="cancelJob">{{ cancellingId === idKey(currentJob.id) ? 'Membatalkan…' : 'Batalkan tugas' }}</button>
            </div>
          </div>
          <p v-if="actionError" role="alert" class="agent-audit-error">{{ actionError }}</p>
          <div v-if="currentDetailError" class="agent-audit-error" role="alert">
            <p>{{ currentDetailError }}</p><p>Status dan laporan yang ditampilkan berasal dari respons terakhir yang berhasil.</p>
            <button type="button" class="agent-audit-link" :disabled="Boolean(detailLoading)" @click="loadJob(currentJob.id, true)">Coba muat laporan</button>
          </div>
          <div v-if="!currentJob" class="agent-audit-empty"><span aria-hidden="true">◎</span><h4>Pilih atau jalankan audit</h4><p>Ringkasan, pemeriksaan, dan bukti temuan akan tampil di sini setelah tersedia dari server.</p></div>
          <template v-else>
            <div class="agent-audit-status" role="status" aria-live="polite">
              <span class="agent-audit-badge" :data-state="currentJob.state">{{ jobStates[currentJob.state] }}</span>
              <p v-if="isActive(currentJob)">Tugas berjalan di server. Status diperbarui otomatis sekitar setiap 2 detik.</p>
              <p v-else-if="currentJob.state === 'FAILED'">Audit gagal diselesaikan. Laporan yang tersedia dapat belum lengkap.</p>
              <p v-else-if="currentJob.state === 'CANCELLED'">Tugas dibatalkan. Laporan yang tersedia dapat belum lengkap.</p>
            </div>
            <p v-if="detailLoading && !loadedIds.has(idKey(currentJob.id))" class="agent-audit-muted" role="status">Memuat laporan…</p>
            <div v-if="report" class="agent-audit-report-content">
              <p v-if="currentJob.state !== 'COMPLETED'" class="agent-audit-notice">Laporan sementara; hasil belum mencakup seluruh pemeriksaan.</p>
              <div class="agent-audit-summary"><h4>Ringkasan</h4><p>{{ report.summary || 'Ringkasan belum disertakan dalam laporan.' }}</p><small>{{ reportChecks.length }} pemeriksaan dilaporkan · {{ shownFindings }} temuan ditampilkan</small></div>
              <div class="agent-audit-evidence-note"><strong>Bukti dan dugaan</strong><p>Bukti adalah nilai data atau cuplikan sumber yang dilampirkan pada temuan. Temuan menandai kondisi yang perlu diperiksa; bukan kesimpulan pelanggaran. Ulasan AI dapat berisi dugaan dan perlu diverifikasi terhadap bukti.</p></div>
              <details v-if="report.search?.hits?.length" class="agent-audit-disclosure">
                <summary>Bukti penelusuran kode ({{ report.search.hits.length }})</summary>
                <article v-for="(hit, index) in report.search.hits" :key="index" class="agent-audit-finding">
                  <p class="agent-audit-source"><code>{{ hit.path }}</code> · baris {{ hit.line }}</p>
                  <pre class="agent-audit-code"><code>{{ hit.text }}</code></pre>
                </article>
              </details>
              <p v-if="!reportChecks.length" class="agent-audit-muted">Rincian pemeriksaan belum disertakan. Ini bukan hasil tanpa temuan.</p>
              <details v-for="(check, checkIndex) in reportChecks" :key="`${check.key}-${checkIndex}`" class="agent-audit-check" :open="check.state === 'findings'">
                <summary><span>{{ check.title || check.key }}</span><span class="agent-audit-badge" :data-state="check.state">{{ checkStates[check.state] || 'Status belum tersedia' }}</span></summary>
                <div class="agent-audit-check-body">
                  <p v-if="check.count !== undefined && check.count !== null" class="agent-audit-muted">{{ check.count }} temuan tercatat · {{ findingsOf(check).length }} ditampilkan</p>
                  <p v-if="check.truncated" class="agent-audit-notice">Hasil dibatasi oleh server. Temuan yang ditampilkan hanya sebagian.</p><p v-if="check.incomplete" class="agent-audit-notice">Cakupan pemeriksaan parsial. {{ check.files_skipped || 0 }} berkas belum dapat diperiksa; tinjau batas cakupan pada laporan.</p>
                  <p v-if="check.state === 'skipped'" class="agent-audit-muted">{{ check.error || 'Pemeriksaan dilewati; status ini tidak berarti lulus.' }}</p>
                  <p v-if="!findingsOf(check).length" class="agent-audit-muted">{{ check.state === 'passed' ? 'Tidak ada temuan yang dilaporkan oleh pemeriksaan ini.' : 'Rincian temuan tidak disertakan pada pemeriksaan ini.' }}</p>
                  <article v-for="(finding, index) in findingsOf(check)" :key="`${finding.id ?? index}-${index}`" class="agent-audit-finding">
                    <div class="agent-audit-finding-heading"><span class="agent-audit-badge" :data-severity="severityTone(finding.severity)">{{ severityLabels[finding.severity] || finding.severity || 'Belum dinilai' }}</span><h4>{{ finding.title || 'Temuan tanpa judul' }}</h4></div>
                    <p>{{ finding.description }}</p>
                    <p v-if="finding.source?.path || finding.source?.dataset" class="agent-audit-source"><code>{{ finding.source.path || finding.source.dataset }}</code><span v-if="finding.source.line !== undefined && finding.source.line !== null"> · baris {{ finding.source.line }}</span></p>
                    <button type="button" class="agent-audit-link" @click="findingDetail = { finding, checkTitle: check.title || check.key, kind, jobId: currentJob.id }">Bukti &amp; detail<span class="sr-only">: {{ finding.title }}</span> <span aria-hidden="true">↗</span></button>
                  </article>
                </div>
              </details>
              <section v-if="report.model_review" class="agent-audit-model-review">
                <div class="agent-audit-section-heading"><h4>Ulasan AI</h4><span class="agent-audit-muted">{{ { COMPLETED: 'Selesai', UNAVAILABLE: 'Belum tersedia', FAILED: 'Belum tersedia', CANCELLED: 'Dihentikan' }[report.model_review.state] || 'Status tidak tersedia' }}</span></div>
                <p class="agent-audit-muted">Interpretasi model, bukan bukti tambahan atau hasil pemeriksaan pasti.</p>
                <p v-if="report.model_review.truncated" class="agent-audit-notice">Ulasan mencapai batas panjang respons. Bukti lengkap pemeriksaan tetap tersedia di atas.</p>
                <p class="agent-audit-prose">{{ report.model_review.text || 'Teks ulasan belum tersedia.' }}</p>
              </section>
            </div>
            <p v-else-if="!detailLoading" class="agent-audit-no-report">{{ isActive(currentJob) ? 'Menunggu laporan dari server. Anda dapat meninggalkan ruang kerja ini; tugas tetap berjalan.' : 'Laporan belum tersedia dari server. Status ini tidak membuktikan bahwa data atau kode bebas masalah.' }}</p>
          </template>
        </section>
      </div>
    </div>

    <AppModal :open="Boolean(findingDetail)" :title="findingDetail?.finding?.title || 'Detail temuan'" :description="findingDetail ? `Audit #${findingDetail.jobId} · ${findingDetail.checkTitle}` : ''" size="xl" @close="findingDetail = null">
      <div v-if="findingDetail" class="agent-audit-ui agent-audit-detail">
        <span class="agent-audit-badge" :data-severity="severityTone(findingDetail.finding.severity)">{{ severityLabels[findingDetail.finding.severity] || findingDetail.finding.severity || 'Belum dinilai' }}</span>
        <p class="agent-audit-prose">{{ findingDetail.finding.description }}</p>
        <h4>Sumber</h4>
        <dl v-if="sourceEntries.length" class="agent-audit-meta"><div v-for="[label, value] in sourceEntries" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div></dl>
        <p v-else class="agent-audit-muted">Sumber belum dilampirkan.</p>
        <h4>Bukti yang dilampirkan</h4>
        <p class="agent-audit-muted">Nilai dan cuplikan berikut berasal dari laporan. Cocokkan dengan sumber sebelum menyimpulkan penyebabnya.</p>
        <div v-for="[label, value] in evidenceEntries" :key="label" class="agent-audit-evidence"><h5>{{ label }}</h5><pre class="agent-audit-code"><code>{{ formatEvidence(value) }}</code></pre></div>
        <p v-if="!evidenceEntries.length" class="agent-audit-notice">Tidak ada bukti terlampir. Temuan ini masih memerlukan verifikasi sumber.</p>
        <h4>Rekomendasi</h4><p class="agent-audit-prose">{{ findingDetail.finding.recommendation || 'Rekomendasi belum disertakan.' }}</p>
      </div>
      <template #footer><button type="button" class="btn-primary" @click="findingDetail = null">Tutup detail</button></template>
    </AppModal>
  </section>
</template>
