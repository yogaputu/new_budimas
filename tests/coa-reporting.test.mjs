import {test} from 'node:test';import assert from 'node:assert/strict';import{coaReporting,debitCreditBalance,statementLabel}from '../src/modules/finance/coaReporting.js';
test('historical category defaults cover payable, depreciation and contra revenue',()=>{
 assert.deepEqual(coaReporting({nama_kategori:'Akun Hutang'}),{normal_balance:'K',report_statement:'NERACA',explicit:false});
 assert.equal(coaReporting({nama_kategori:'Depresiasi & Amortisasi',nama_akun:'Akumulasi Mesin'}).normal_balance,'K');
 assert.equal(coaReporting({nama_kategori:'Pendapatan',nama_akun:'Retur Jual',normal_balance:'D'}).report_statement,'LABA_RUGI');
});
test('explicit mapping wins and unconfigured purchases remain visible as unmapped',()=>{
 assert.deepEqual(coaReporting({nama_kategori:'Beban',normal_balance:'K',report_statement:'NERACA'}),{normal_balance:'K',report_statement:'NERACA',explicit:true});
 assert.equal(statementLabel(coaReporting({nama_kategori:'Pembelian'}).report_statement),'Belum dipetakan');
});
test('signed journal balance displays D/K without confusing credit with a loss',()=>{
 assert.deepEqual(debitCreditBalance(-1200),{amount:1200,side:'K'});assert.deepEqual(debitCreditBalance(1200),{amount:1200,side:'D'});assert.deepEqual(debitCreditBalance(0),{amount:0,side:'—'});
});
