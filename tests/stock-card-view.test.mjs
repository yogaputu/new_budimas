import test from 'node:test';
import assert from 'node:assert/strict';
import {stockTotals,stockGroups,stockRecapExport,batchMovements,stockPrintHtml} from '../src/modules/finance/stockCardView.js';

test('Product, principal and grand totals count opening/closing once across companies and branches',()=>{
 const rows=[{id_perusahaan:1,id_principal:11,perusahaan:'BMM',principal:'P1',opening_qty:10,opening_value:100,closing_qty:8,closing_value:80,jual:2},{id_perusahaan:1,id_principal:11,perusahaan:'BMM',principal:'P1',opening_qty:5,opening_value:50,closing_qty:5,closing_value:50},{id_perusahaan:2,id_principal:12,perusahaan:'TMP',principal:'P2',opening_qty:7,opening_value:70,closing_qty:7,closing_value:70}];
 assert.equal(stockTotals(rows).opening_qty,22);assert.equal(stockTotals(rows).closing_value,200);
 assert.equal(stockGroups(rows).length,2);assert.equal(stockGroups(rows)[0].total.opening_qty,15);
 assert.equal(stockTotals([]).opening_value,0);
});
test('All products are exported, independently of pagination, with per-principal subtotals',()=>{
 const rows=Array.from({length:55},(_,i)=>({id_perusahaan:1,id_principal:11,principal:'P1',perusahaan:'BMM',kode_sku:'SKU-'+i,opening_qty:10,closing_qty:9,closing_value:90}));
 const result=stockRecapExport(rows);assert.equal(result.values.length,57);assert(result.values.some(r=>r.includes('SKU-54')));
 assert.equal(result.values.at(-1).at(-2),495);assert.equal(result.values.at(-1).at(-1),4950);
});
test('Batch running balances use recorded changes; unknown history remains unknown',()=>{
 const rows=[{id:1,batch_key:'A|2027',balance_delta_qty:-2,balance_delta_value:-20},{id:2,batch_key:'A|2028',balance_delta_qty:5,balance_delta_value:50},{id:3,batch_key:'A|2027',balance_delta_qty:1,balance_delta_value:10}];
 assert.deepEqual(batchMovements(rows,{batch_key:'A|2027',opening_qty:10,opening_value:100}).map(r=>[r.saldo_qty,r.saldo_nilai]),[[8,80],[9,90]]);
 assert.deepEqual(batchMovements(rows,{batch_key:'A|2027',opening_qty:null,opening_value:null}).map(r=>r.saldo_qty),[null,null]);
});
test('Printable stock report escapes document names and retains unavailable batch values',()=>{
 const html=stockPrintHtml('<script>',{company:'A&B',from:'2026-11-01',to:'2026-11-30'},['Batch'],[['<img src=x>'],[null]]);
 assert(!html.includes('<script>'));assert(html.includes('A&amp;B'));assert(html.includes('&lt;img'));assert(html.includes('Belum terpetakan'));
});
