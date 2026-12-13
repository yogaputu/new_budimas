import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCoa } from '../src/modules/finance/coaHierarchy.js';
const rows=[
 {id_coa:1,parent_id:null,ancestor_ids:[],total_debit:120,total_kredit:10,saldo_akhir:160},
 {id_coa:2,parent_id:1,ancestor_ids:[1],total_debit:110,total_kredit:10,saldo_akhir:145},
 {id_coa:3,parent_id:2,ancestor_ids:[1,2],total_debit:30,total_kredit:5,saldo_akhir:40},
 {id_coa:4,parent_id:null,ancestor_ids:[],total_debit:8,total_kredit:2,saldo_akhir:-6}
];
test('parent plus children count once, including nested balances',()=>assert.deepEqual(summarizeCoa(rows),{totalDebit:128,totalKredit:12,saldoAkhir:154}));
test('child-only search counts the selected subtree',()=>assert.deepEqual(summarizeCoa(rows.slice(1,3),rows),{totalDebit:110,totalKredit:10,saldoAkhir:145}));
test('hidden intermediate parent still deduplicates grandchild',()=>assert.deepEqual(summarizeCoa([rows[0],rows[2]]),{totalDebit:120,totalKredit:10,saldoAkhir:160}));
test('main-only and normal summary agree',()=>assert.deepEqual(summarizeCoa([rows[0],rows[3]]),summarizeCoa(rows)));
test('older API falls back to known parent chains',()=>assert.deepEqual(summarizeCoa(rows.map(({ancestor_ids,...r})=>r)),summarizeCoa(rows)));
test('empty accounts have zero totals',()=>assert.deepEqual(summarizeCoa([]),{totalDebit:0,totalKredit:0,saldoAkhir:0}));
