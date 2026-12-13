import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs/promises';
const out = '/tmp/budimas-purchase-reports-20261102/scope-test.mjs';
await build({ stdin: { contents: `export * from './src/utils/filterScope.js'; export * from './src/modules/purchase/utils/purchaseScope.js';export * from './src/modules/reports/utils/reportCatalog.js';`, resolveDir: process.cwd() }, alias: { '@': process.cwd() + '/src' }, bundle: true, format: 'esm', outfile: out });
const lib = await import(pathToFileURL(out));
const nene = { user: { id: 607, id_cabang: 5, id_cabang_list: '5,6,7', id_perusahaan: 1, id_perusahaan_list: '1,2' }, permissions: ['m.purchase.po.view'] };
const rows = [5,6,7,14].map(id => ({ id, kode: String(id), nama: String(id), id_perusahaan_list: '1,2' }));
test('master branch IDs match NENE scope without including Salatiga', () => {
  assert.deepEqual(lib.getPurchaseBranchOptions(rows, nene).map(r => r.value), ['5','6','7']);
  assert(lib.canAccessAllPurchaseBranches(nene));
});
test('single branch remains locked even with duplicate scope fields', () => {
  const one = { ...nene, user: { id_cabang: 5, id_cabang_list: '5' } };
  assert.equal(lib.canAccessAllPurchaseBranches(one), false);
  assert.deepEqual(lib.getPurchaseBranchOptions(rows, one).map(r => r.value), ['5']);
});
test('company branch intersection does not widen user scope', () => {
  const companies = [{ id: 1, id_cabang_list: '5,14' }];
  assert.deepEqual(lib.getBranchOptionsForCompany(rows.map(r => ({ id: r.id })), nene, 1, false, companies).map(r => r.value), ['5']);
  const target = { companyId: '1', branchId: '6' };
  assert(lib.resetBranchWhenCompanyChanges(target, 'companyId', 'branchId', rows.map(r => ({ id: r.id })), nene, companies));assert.equal(target.branchId, '');
});
test('company metadata never broadens to an unauthorized company', () => {
  assert.deepEqual(lib.getPurchaseCompanyOptions([{id:1},{id:2},{id:3}], rows, '', nene).map(r => r.value), ['1','2']);
});
test('Jakarta period handles a UTC month boundary', () => {
  assert.deepEqual(lib.jakartaPeriod(new Date('2026-10-31T18:00:00Z')), { dateFrom: '2026-11-01', dateTo: '2026-11-01' });
});
test('missing legacy PPN remains unavailable rather than zero', () => {
  const ppn = lib.reportColumns('purchases').find(c => c.key === 'ppn');
  assert.equal(ppn.render({ ppn: null }), '—');assert.equal(ppn.render({ ppn: 0 }), 'Rp 0');
});
