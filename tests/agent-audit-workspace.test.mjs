import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as Vue from 'vue';
import { parse, compileScript } from '@vue/compiler-sfc';
import { transformSync } from 'esbuild';
import postcss from 'postcss';
import { normalizeError, unwrapResponse } from '../src/utils/api.js';

// Compile the real SFC and exercise it through Vue's renderer. Only shared UI
// controls, APIs and the clock are substituted; no browser or network is used.
const filename = new URL('../src/modules/ai/components/AgentAuditWorkspace.vue', import.meta.url);
const source = fs.readFileSync(filename, 'utf8');
const { descriptor, errors } = parse(source, { filename: filename.pathname });
assert.deepEqual(errors, []);
const script = compileScript(descriptor, { id: 'audit-workspace-test', inlineTemplate: true });
const compiled = transformSync(script.content, { format: 'cjs', platform: 'node' }).code;

const ok = value => ({ data: { data: value } });
const bootstrap = () => ({
  can_audit_code: true,
  data_checks: [{ key: 'stock', title: 'Saldo stok', description: 'Bandingkan saldo.' }, { key: 'ledger', title: 'Jurnal', description: 'Periksa jurnal.' }],
  code_checks: [{ key: 'sql', title: 'SQL', description: 'Periksa query.' }],
  code_snapshot: { revision: 'rev-123', files: ['src/query.js'] },
  limits: { max_findings: 50 }
});
const scope = () => ({ date_from: '2026-11-01', date_to: '2026-11-04', id_perusahaan: 1, id_cabang: 2, id_principal: '' });
const job = (id, state = 'QUEUED', kind = 'data', report = null) => ({ id, kind, state, created_at: '2026-11-04T10:00:00Z', report });
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
async function settle() { for (let i = 0; i < 24; i++) await Promise.resolve(); await Vue.nextTick(); }
function walk(node) { return [node, ...node.children.flatMap(walk)]; }
function textOf(node) { return `${node.text || ''}${node.children.map(textOf).join('')}`; }
function freeze(value) { Object.freeze(value); for (const item of Object.values(value)) if (item && typeof item === 'object') freeze(item); return value; }

function mount(t, options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const backend = new Map((options.jobs || []).map(row => [String(row.id), row]));
  const handlers = {
    getAuditJobs: async () => ok([...backend.values()]),
    getAuditJob: async id => ok(backend.get(String(id))),
    createAuditJob: async payload => {
      const result = job(`new-${backend.size}`, 'QUEUED', payload.kind);
      backend.set(String(result.id), result);
      return ok(result);
    },
    cancelAuditJob: async id => {
      const result = { ...backend.get(String(id)), state: 'CANCELLED' };
      backend.set(String(id), result);
      return ok(result);
    },
    ...options.api
  };
  const api = Object.fromEntries(Object.entries(handlers).map(([key, handler]) => [key, t.mock.fn(handler)]));
  const SearchSelect = Vue.defineComponent({
    props: ['modelValue', 'options', 'disabled'], emits: ['update:modelValue'],
    setup: (props, { emit }) => () => Vue.h('select', {
      disabled: props.disabled, value: props.modelValue,
      onChange: event => emit('update:modelValue', event.target.value)
    }, props.options.map(option => Vue.h('option', { value: option.value }, option.label)))
  });
  const Modal = Vue.defineComponent({
    props: ['open', 'title'],
    setup: (props, { slots }) => () => props.open
      ? Vue.h('section', { role: 'dialog' }, [Vue.h('h3', props.title), slots.default?.(), slots.footer?.()]) : null
  });
  const module = { exports: {} };
  const require = name => {
    if (name === 'vue') return { ...Vue, vModelText: {} };
    if (name === '@/api/ai') return api;
    if (name === '@/utils/api') return { normalizeError, unwrapResponse };
    if (name.endsWith('AppSearchSelect.vue')) return { default: SearchSelect, __esModule: true };
    if (name.endsWith('AppModal.vue')) return { default: Modal, __esModule: true };
    if (name.endsWith('.css')) return {};
    throw new Error(`Unexpected import: ${name}`);
  };
  new Function('require', 'module', 'exports', compiled)(require, module, module.exports);
  const Component = module.exports.default;
  let focused;
  const node = (type, text = '') => {
    const result = { type, text, props: {}, children: [], parent: null };
    result.focus = () => { focused = result; };
    result.querySelector = () => walk(result).find(item => item.props['aria-selected'] === true);
    return result;
  };
  const renderer = Vue.createRenderer({
    createElement: type => node(type), createText: text => node('#text', text), createComment: text => node('#comment', text),
    insert(child, parent, anchor = null) {
      if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1);
      child.parent = parent;
      const index = anchor ? parent.children.indexOf(anchor) : -1;
      parent.children.splice(index < 0 ? parent.children.length : index, 0, child);
    },
    remove(child) {
      if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1);
      child.parent = null;
    },
    setText: (item, text) => { item.text = text; },
    setElementText(item, text) { item.text = text; item.children = []; },
    parentNode: item => item.parent,
    nextSibling: item => item.parent?.children[item.parent.children.indexOf(item) + 1] || null,
    patchProp: (item, key, previous, next) => { item.props[key] = next; }
  });
  const state = Vue.reactive({ shown: true, bootstrap: options.bootstrap || bootstrap(), scope: options.scope || scope() });
  const app = renderer.createApp({ setup: () => () => Vue.h(Vue.KeepAlive, null, {
    default: () => state.shown ? Vue.h(Component, { bootstrap: state.bootstrap, scope: state.scope }) : null
  }) });
  const root = node('root');
  app.mount(root);
  let unmounted = false;
  const unmount = () => { if (!unmounted) { unmounted = true; app.unmount(); } };
  t.after(unmount);
  const all = () => walk(root);
  const find = predicate => all().find(predicate);
  const button = label => {
    const found = find(item => item.type === 'button' && (typeof label === 'string' ? textOf(item).trim() === label : label.test(textOf(item))));
    assert(found, `Button not found: ${label}`);
    return found;
  };
  const click = label => button(label).props.onClick?.({});
  const submit = () => find(item => item.type === 'form').props.onSubmit({ preventDefault() {} });
  const question = value => find(item => item.type === 'textarea').props['onUpdate:modelValue'](value);
  const select = value => find(item => item.type === 'select').props.onChange({ target: { value } });
  return { app: { unmount }, api, backend, state, root, all, find, button, click, submit, question, select, text: () => textOf(root), focused: () => focused };
}

test('submits all/specific checks, clones scope, bounds questions, and never mutates props', async t => {
  const boot = freeze({ ...bootstrap(), can_audit_code: false });
  const filters = freeze(scope());
  const pending = deferred();
  const ui = mount(t, { bootstrap: boot, scope: filters, jobs: [job('hidden', 'RUNNING', 'code')], api: { createAuditJob: () => pending.promise } });
  await settle();
  assert.equal(ui.api.getAuditJobs.mock.callCount(), 1, 'mounted + activated load once');
  assert(!ui.text().includes('Audit kode'));
  assert(!ui.text().includes('#hidden'));
  assert.equal(ui.find(item => item.type === 'select').props.value, 'all');
  ui.question(` ${'a'.repeat(1998)} `);
  const creation = ui.submit();
  await settle();
  await ui.submit();
  assert.equal(ui.api.createAuditJob.mock.callCount(), 1);
  const payload = ui.api.createAuditJob.mock.calls[0].arguments[0];
  assert.deepEqual(payload, { kind: 'data', check: 'all', scope: filters, question: 'a'.repeat(1998) });
  assert.notEqual(payload.scope, filters);
  pending.resolve(ok(job('created')));
  await creation;
  await settle();
  ui.select('stock'); ui.question('b'.repeat(2001)); await settle();
  assert.equal(ui.button('Jalankan audit').props.disabled, true);
  await ui.submit();
  assert.equal(ui.api.createAuditJob.mock.callCount(), 1);
  ui.question(' selisih stok '); await settle(); await ui.submit();
  assert.equal(ui.api.createAuditJob.mock.calls[1].arguments[0].check, 'stock');
  assert.equal(ui.api.createAuditJob.mock.calls[1].arguments[0].question, 'selisih stok');
  assert.equal(ui.api.cancelAuditJob.mock.callCount(), 0);
});

test('code permission, snapshot, tab keyboard navigation, and separate drafts', async t => {
  const ui = mount(t);
  await settle();
  ui.question('Data draft');
  const dataTab = ui.button('Audit data');
  dataTab.props.onKeydown({ key: 'ArrowRight', preventDefault() {} });
  await settle();
  assert.equal(ui.focused(), ui.button('Audit kode'));
  assert(ui.text().includes('rev-123'));
  assert(ui.text().includes('1 berkas'));
  ui.question('Kode draft'); ui.select('sql'); await settle(); await ui.submit(); await settle();
  assert.deepEqual(ui.api.createAuditJob.mock.calls[0].arguments[0], { kind: 'code', check: 'sql', scope: scope(), question: 'Kode draft' });
  ui.click('Audit data'); await settle();
  await ui.submit(); await settle();
  assert.equal(ui.api.createAuditJob.mock.calls[1].arguments[0].question, 'Data draft');
  ui.state.bootstrap.can_audit_code = false;
  await settle();
  assert(!ui.text().includes('Audit kode'));
});

test('reports render checks, truncation, evidence, code excerpts and AI suspicion as text', async t => {
  const excerpt = '</code><script>alert("x")</script><img src=x onerror=alert(1)>\n42: SELECT * FROM ledger';
  const report = {
    read_only: true, summary: 'Perlu pemeriksaan sumber.',
    checks: [
      { key: 'sql', title: 'Query SQL', state: 'findings', count: 20, truncated: true, findings: [{
        id: 'f1', severity: 'high', title: 'Query dinamis', description: 'Periksa parameter query.',
        evidence: { excerpt, parameters: { document_id: 0, matches: ['a', 'b'] } },
        recommendation: '<b>Verifikasi</b>', source: { path: 'src/query.js', line: 42, document_id: 0 }
      }] },
      { key: 'clean', title: 'Lulus contoh', state: 'passed', findings: [] },
      { key: 'skip', title: 'Lewati contoh', state: 'skipped', findings: [] }
    ], model_review: { state: 'COMPLETED', text: 'Dugaan penyebab, perlu verifikasi.' }
  };
  const ui = mount(t, { jobs: [job('code-1', 'COMPLETED', 'code', report)] });
  await settle(); ui.click('Audit kode'); await settle();
  assert(ui.text().includes('20 temuan tercatat · 1 ditampilkan'));
  assert(ui.text().includes('Hasil dibatasi oleh server'));
  assert(ui.text().includes('Pemeriksaan dilewati; status ini tidak berarti lulus.'));
  assert(ui.text().includes('Interpretasi model, bukan bukti tambahan'));
  ui.click(/Bukti & detail/); await settle();
  const dialog = ui.find(item => item.props.role === 'dialog');
  assert(dialog);
  assert(textOf(dialog).includes(excerpt));
  assert(textOf(dialog).includes('<b>Verifikasi</b>'));
  assert(textOf(dialog).includes('Dokumen0'));
  assert.equal(ui.all().filter(item => ['script', 'img', 'b'].includes(item.type)).length, 0);
  assert(!ui.all().some(item => Object.hasOwn(item.props, 'innerHTML')));
  ui.click('Tutup detail'); await settle();
  assert(!ui.find(item => item.props.role === 'dialog'));
});

test('polls every two seconds for all permitted active jobs and stops at terminal states', async t => {
  const ui = mount(t, { jobs: [job('queued'), job('running', 'RUNNING', 'code'), job('done', 'COMPLETED'), job('failed', 'FAILED'), job('cancelled', 'CANCELLED')] });
  await settle();
  const initial = ui.api.getAuditJob.mock.callCount();
  t.mock.timers.tick(1999); await settle();
  assert.equal(ui.api.getAuditJob.mock.callCount(), initial);
  t.mock.timers.tick(1); await settle();
  assert.deepEqual(ui.api.getAuditJob.mock.calls.slice(initial).map(call => call.arguments[0]).sort(), ['queued', 'running']);
  ui.backend.set('queued', job('queued', 'COMPLETED'));
  ui.backend.set('running', job('running', 'FAILED', 'code'));
  t.mock.timers.tick(2000); await settle();
  const ended = ui.api.getAuditJob.mock.callCount();
  t.mock.timers.tick(20000); await settle();
  assert.equal(ui.api.getAuditJob.mock.callCount(), ended);
  ui.app.unmount();
  assert.equal(ui.api.cancelAuditJob.mock.callCount(), 0, 'unmount never cancels backend jobs');
});

test('deactivation/unmount stop timers, activation resumes, and late reads are discarded', async t => {
  const late = deferred();
  let reads = 0;
  const ui = mount(t, { jobs: [job('one')], api: { getAuditJob: async () => ++reads === 2 ? late.promise : ok(job('one', reads > 2 ? 'COMPLETED' : 'QUEUED')) } });
  await settle();
  t.mock.timers.tick(2000); await settle();
  assert.equal(reads, 2);
  ui.state.shown = false; await settle();
  t.mock.timers.tick(10000); await settle();
  assert.equal(reads, 2);
  ui.backend.set('one', job('one', 'COMPLETED'));
  ui.state.shown = true; await settle();
  assert.equal(ui.api.getAuditJobs.mock.callCount(), 2);
  assert.equal(reads, 3);
  late.resolve(ok(job('one', 'RUNNING'))); await settle();
  assert(!ui.text().includes('Tugas berjalan di server'));
  assert(ui.text().includes('Selesai'));
  ui.app.unmount(); t.mock.timers.tick(10000); await settle();
  assert.equal(reads, 3);
  assert.equal(ui.api.cancelAuditJob.mock.callCount(), 0);
});

test('explicit cancellation uses backend state and defeats a stale running poll', async t => {
  const late = deferred();
  let reads = 0;
  const ui = mount(t, { jobs: [job('cancel-me')], api: { getAuditJob: async () => ++reads === 2 ? late.promise : ok(job('cancel-me')) } });
  await settle();
  t.mock.timers.tick(2000); await settle();
  await ui.click('Batalkan tugas'); await settle();
  assert.deepEqual(ui.api.cancelAuditJob.mock.calls[0].arguments, ['cancel-me']);
  late.resolve(ok(job('cancel-me', 'RUNNING'))); await settle();
  assert(ui.text().includes('Tugas dibatalkan.'));
  t.mock.timers.tick(10000); await settle();
  assert.equal(reads, 2);
});

test('cancel acknowledgement triggers a status read; a failed cancel never fabricates CANCELLED', async t => {
  let fail = false;
  const ui = mount(t, { jobs: [job('ack')], api: { cancelAuditJob: async () => {
    if (fail) throw new Error('Pembatalan ditolak');
    return { data: { accepted: true } };
  } } });
  await settle();
  const initial = ui.api.getAuditJob.mock.callCount();
  await ui.click('Batalkan tugas'); await settle();
  assert.equal(ui.api.getAuditJob.mock.callCount(), initial + 1);
  assert(ui.text().includes('Tugas berjalan di server'));
  fail = true; await ui.click('Batalkan tugas'); await settle();
  assert(ui.text().includes('Pembatalan ditolak'));
  assert(!ui.text().includes('Tugas dibatalkan.'));
});

test('request failures never create findings or erase an existing report', async t => {
  let fail = false;
  const saved = job('saved', 'COMPLETED', 'data', { read_only: true, summary: 'Laporan tersimpan', checks: [] });
  const ui = mount(t, { jobs: [saved], api: {
    getAuditJobs: async () => { if (fail) throw new Error('Daftar gagal'); return ok([saved]); },
    getAuditJob: async () => { if (fail) throw new Error('Detail gagal'); return ok(saved); },
    createAuditJob: async () => { throw new Error('Pembuatan gagal'); }
  } });
  await settle();
  fail = true; await ui.click('Muat ulang'); await settle();
  assert(ui.text().includes('Daftar gagal'));
  assert(ui.text().includes('Laporan tersimpan'));
  // Selecting a different tab and returning explicitly refreshes its detail.
  ui.click('Audit kode'); await settle(); ui.click('Audit data'); await settle();
  assert(ui.text().includes('Detail gagal'));
  assert(ui.text().includes('respons terakhir yang berhasil'));
  assert(ui.text().includes('Laporan tersimpan'));
  await ui.submit(); await settle();
  assert(ui.text().includes('Pembuatan gagal'));
  assert.equal(ui.all().filter(item => item.props.class === 'agent-audit-finding').length, 0);
});

test('empty/failing/malformed responses stay honest and invalid date ranges block creation', async t => {
  const ui = mount(t, { scope: { ...scope(), date_from: '2026-12-01' }, api: {
    getAuditJobs: async () => ({ data: { data: { unexpected: [] } } })
  } });
  await settle();
  assert(ui.text().includes('Daftar tugas audit tidak valid'));
  assert(ui.text().includes('Daftar tugas belum tersedia'));
  assert.equal(ui.button('Jalankan audit').props.disabled, true);
  await ui.submit();
  assert.equal(ui.api.createAuditJob.mock.callCount(), 0);
});

test('JSON export uses a Blob, sanitizes the filename, and revokes its object URL', async t => {
  const saved = job('../../bad<script>', 'COMPLETED', 'data', { read_only: true, summary: '<script>text</script>', checks: [] });
  const ui = mount(t, { jobs: [saved] });
  await settle();
  let blob, link, removed = false;
  const originalDocument = globalThis.document;
  globalThis.document = {
    body: { appendChild() {} },
    createElement: () => (link = { click: t.mock.fn(), remove: () => { removed = true; } })
  };
  t.after(() => { if (originalDocument === undefined) delete globalThis.document; else globalThis.document = originalDocument; });
  t.mock.method(URL, 'createObjectURL', value => { blob = value; return 'blob:audit-test'; });
  const revoke = t.mock.method(URL, 'revokeObjectURL', () => {});
  ui.click('Ekspor JSON');
  assert.equal(link.download, 'audit-data-______bad_script_.json');
  assert.equal(link.href, 'blob:audit-test');
  assert.equal(link.click.mock.callCount(), 1);
  assert(removed);
  assert.deepEqual(revoke.mock.calls[0].arguments, ['blob:audit-test']);
  assert.deepEqual(JSON.parse(await blob.text()), saved);
});

test('CSS stays isolated and includes data-theme dark and narrow-screen layout', () => {
  const css = fs.readFileSync(new URL('../src/modules/ai/audit.css', import.meta.url), 'utf8');
  const root = postcss.parse(css);
  root.walkRules(rule => assert(postcss.list.comma(rule.selector).every(selector => selector.includes('agent-audit-')), rule.selector));
  assert(css.includes(":root[data-theme='dark'] .agent-audit-ui"));
  assert(css.includes('max-width: 760px'));
  assert(css.includes('grid-template-columns: minmax(0, 1fr)'));
  assert(css.includes('focus-visible'));
  assert(!source.includes('v-html'));
});

test('code all-only catalogue is actionable and offline worker blocks new tasks', async t => {
  const value=bootstrap();value.code_checks=[{key:'all',title:'Seluruh pemeriksaan kode'}];
  const ui=mount(t,{bootstrap:value});await settle();ui.click('Audit kode');await settle();
  assert.equal(ui.button('Jalankan audit').props.disabled,false);
  await ui.submit();await settle();assert.equal(ui.api.createAuditJob.mock.calls[0].arguments[0].kind,'code');
  ui.state.bootstrap.worker={ready:false};await settle();assert.equal(ui.button('Jalankan audit').props.disabled,true);
});
