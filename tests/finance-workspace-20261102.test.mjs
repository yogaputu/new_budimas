import test from 'node:test';
import assert from 'node:assert/strict';
import {csvText,safeFilename} from '../src/modules/finance/financialExport.js';
import {previousRange,comparisonSections} from '../src/modules/finance/reportComparison.js';

test('CSV keeps all filtered rows, numeric negatives, quotations and protects formulas',()=>{
  const text=csvText(['Nama','Nominal'],[['=HYPERLINK("bad")',-12.5],['Nama; dua',2],['baris\nbaru',0]]);
  assert(text.startsWith('\uFEFF'));assert(text.includes('"\'=HYPERLINK(""bad"")";"-12.5"'));
  assert(text.includes('"Nama; dua"'));assert(text.includes('"baris\nbaru"'));
  assert.equal(safeFilename('../../jurnal.pdf'),'.._.._jurnal.csv');
});
test('Previous period uses equal day spans across month and year boundaries',()=>{
  assert.deepEqual(previousRange('2026-01-01','2026-01-31'),{from:'2025-12-01',to:'2025-12-31'});
  assert.deepEqual(previousRange('2024-03-01','2024-03-02'),{from:'2024-02-28',to:'2024-02-29'});
  assert.throws(()=>previousRange('2026-02-02','2026-02-01'));
});
test('Comparison includes prior-only accounts and nested parents once',()=>{
  const current={sections:{a:[{id_coa:1,id_perusahaan:1,nomor_akun:'1',amount:2},{id_coa:2,id_perusahaan:1,nomor_akun:'1-01',parent_id:1,amount:3},{id_coa:3,id_perusahaan:1,nomor_akun:'1-01-01',parent_id:2,amount:4}]},summary:{sum:9}};
  const previous={sections:{a:[{id_coa:4,id_perusahaan:1,nomor_akun:'2',amount:10}]},summary:{sum:10}};
  const section=comparisonSections(current,previous,[{key:'a',summaryKey:'sum'}])[0];
  assert.equal(section.current,9);assert.equal(section.previous,10);
  assert.equal(section.rows.find(r=>r.id_coa===1).current,9);assert.equal(section.rows.find(r=>r.id_coa===2).current,7);
  assert.equal(section.rows.find(r=>r.id_coa===4).previous,10);assert.equal(section.rows.find(r=>r.id_coa===4).current,0);
});
