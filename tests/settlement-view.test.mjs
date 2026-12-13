import test from 'node:test';
import assert from 'node:assert/strict';
import { settlementHtml,settlementPresentation } from '../src/modules/finance/settlementView.js';

test('settlement print retains CN/VAT/payment journal references without changing source GL',()=>{
 const doc={number:'KW-16',receipt_revision:2,no_order:'SO-6',no_faktur:'PJ-6',notice:'Tidak ada posting ulang.',cn_only:false,
  lines:[{nama_akun:'Retur Jual',journal_id:876,origin_label:'Jurnal retur',debit:240000,kredit:0},
   {nama_akun:'PPN Keluaran',journal_id:876,origin_label:'Jurnal retur',debit:26400,kredit:0},
   {nama_akun:'Pembayaran Belum Teridentifikasi',journal_id:877,origin_label:'Jurnal pembayaran',debit:200000,kredit:0},
   {nama_akun:'Piutang Usaha',journal_id:876,debit:0,kredit:266400},{nama_akun:'Uang Muka',journal_id:877,debit:0,kredit:200000}],
  total_debit:466400,total_kredit:466400};
 const before=structuredClone(doc),html=settlementHtml(doc);
 assert.match(html,/Retur Jual/);assert.match(html,/PPN Keluaran/);assert.match(html,/#876/);assert.match(html,/#877/);
 assert.match(html,/466\.400/);assert.match(html,/bukan total jurnal baru/);assert.deepEqual(doc,before);
});

test('CN-only and reversed revision print is explicit and HTML is escaped',()=>{
 const html=settlementHtml({number:'<script>bad()</script>',no_order:'SO',no_faktur:'F',cn_only:true,reversal_journal_ids:[874],lines:[],total_debit:0,total_kredit:0});
 assert(!html.includes('<script>'));assert.match(html,/&lt;script&gt;/);
 assert.match(html,/Pembayaran 100% CN/);assert.match(html,/Bukan pelunasan aktif/);assert.match(html,/#874/);
});

test('gross presentation and print use complete CN-only VAT format without mutating audit lines',()=>{
 const doc={number:'KW-EXAMPLE',no_order:'SO',no_faktur:'F',receipt_revision:3,
  lines:[{nama_akun:'PPN pembayaran ASLI',debit:1045000,kredit:0}],total_debit:10610000,total_kredit:10610000,
  display_notice:'Sumber bruto; bukan posting baru.',display_total_debit:11165000,display_total_kredit:11165000,
  display_lines:[...['(kas)','(transfer)','(giro)','Uang Muka Customer','Retur Jual','PPN Keluaran','Biaya Meterai'].map((name,i)=>
   ({nama_akun:name,debit:[5000000,4000000,1000000,600000,500000,55000,10000][i],kredit:0,journal_id:892})),
   {nama_akun:'Piutang Usaha',debit:0,kredit:11100000,journal_ids:[891,892]},
   {nama_akun:'Uang Muka Customer (kelebihan)',debit:0,kredit:65000,journal_id:892}]};
 const before=structuredClone(doc),view=settlementPresentation(doc),html=settlementHtml(doc);
 assert.equal(view.lines.length,9);assert.equal(view.total_debit,11165000);
 assert.equal(doc.lines.length,1);assert.deepEqual(doc,before);
 assert.match(html,/11\.165\.000/);assert.match(html,/55\.000/);assert.match(html,/#891, #892/);
 assert(!html.includes('1.045.000'));assert(!html.includes('PPN pembayaran ASLI'));
 assert.equal((html.match(/Piutang Usaha/g)||[]).length,1);
 assert.equal((html.match(/PPN Keluaran/g)||[]).length,1);
});

test('gross references and fallback warning are escaped in print',()=>{
 const html=settlementHtml({display_lines:[{nama_akun:'Dana',reference:'<img onerror=bad()>',journal_id:1,debit:1,kredit:0}],
  display_total_debit:1,display_total_kredit:1,display_warning:'<script>bad()</script>'});
 assert(!html.includes('<img'));assert(!html.includes('<script>'));assert.match(html,/&lt;img/);
 assert.match(html,/&lt;script&gt;/);
});
