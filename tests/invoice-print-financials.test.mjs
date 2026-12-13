import{test}from'node:test';import assert from'node:assert/strict';import{salesInvoiceFinancials,buildSalesDocumentHtml}from'../src/utils/printTemplates.js';
const source=()=>({subtotal_penjualan:1010000,subtotal_diskon:101000,dpp:909000,pajak:99990,total_penjualan:1008990,manual_discount_type:'percent',manual_discount_value:10,manual_discount_nominal:101000});
const rows=()=>[{subtotalorder:820000,total_nilai_discount:0},{subtotalorder:190000,total_nilai_discount:0}];
test('saved nota discount stays separate from product discounts and reconciles to stored total',()=>{const s=source(),r=rows(),copy=structuredClone([s,r]);const f=salesInvoiceFinancials(s,r);assert.deepEqual(f,{gross:1010000,itemDiscount:0,notaDiscount:101000,discount:101000,dpp:909000,tax:99990,total:1008990,notaLabel:'Potongan Tambahan'});assert.equal(f.gross-f.discount+f.tax,f.total);assert.deepEqual([s,r],copy);});
test('product and nota discounts appear once each',()=>{const f=salesInvoiceFinancials({subtotal_penjualan:1000,subtotal_diskon:150,dpp:850,pajak:93.5,total_penjualan:943.5},[{subtotalorder:900,total_nilai_discount:100}]);assert.equal(f.itemDiscount,100);assert.equal(f.notaDiscount,50);assert.equal(f.discount,150);assert.equal(f.total,943.5);});
test('100% discount and tax zero remain valid saved values',()=>{const f=salesInvoiceFinancials({subtotal_penjualan:1000,subtotal_diskon:1000,dpp:0,pajak:0,total_penjualan:0},[{subtotalorder:1000}]);assert.equal(f.dpp,0);assert.equal(f.tax,0);assert.equal(f.total,0);});
test('nominal nota discount is not falsely labelled a percentage',()=>{const f=salesInvoiceFinancials({...source(),manual_discount_type:'nominal',manual_discount_value:101000},rows());assert.equal(f.notaLabel,'Potongan Tambahan');});
test('historical product discount fallback restores gross from saved line net',()=>{const f=salesInvoiceFinancials({},[{subtotalorder:900,total_nilai_discount:100}]);assert.equal(f.gross,1000);assert.equal(f.discount,100);assert.equal(f.dpp,900);assert.equal(f.total,900);});
test('template uses invoice amounts instead of stale caller row sums and labels tax without fixed rate',()=>{const html=buildSalesDocumentHtml({header:{invoiceFinancials:source(),subtotal:1010000,taxTotal:99990,grandTotal:1008990,noFaktur:'PJBMMSLO-2610000004',companyName:'PT Budimas Makmur Mulia'},rows:rows()});assert.match(html,/Potongan Tambahan/);assert.match(html,/101,000\.00/);assert.match(html,/909,000\.00/);assert.match(html,/99,990\.00/);assert.match(html,/1,008,990\.00/);assert(!html.includes('PPn 11 %'));assert(html.includes('Total Potongan'));});
test('invoice metadata and customer text stay escaped',()=>{const html=buildSalesDocumentHtml({header:{invoiceFinancials:source(),companyName:'BMM <script>x</script>',customer:'<img src=x onerror=alert(1)>'},rows:rows()});assert(html.includes('&lt;script&gt;x&lt;/script&gt;'));assert(!html.includes('<img src=x'));});

test('preview hides prior copy number and direct print places the amount in words below the total', () => {
  const preview = buildSalesDocumentHtml({header: {printCount: 8}, rows: rows()});
  const direct = buildSalesDocumentHtml({header: {directPrintCount: 9}, rows: rows()});
  assert.doesNotMatch(preview, /Cetak ke-/);
  assert.match(direct, /Cetak ke-9/);
  const summary = direct.slice(direct.indexOf('<div class="bottom-grid">'));
  assert(summary.indexOf('class="notes"') < summary.indexOf('Harga Gross'));
  assert(summary.indexOf('Total Harga') < summary.indexOf('class="amount-words"'));
});
