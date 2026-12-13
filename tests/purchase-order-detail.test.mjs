import test from 'node:test';
import assert from 'node:assert/strict';
import { purchaseOrderDetail } from '../src/modules/purchase/utils/purchaseOrderDetail.js';

const order = () => ({ total: 890000, detail: [{ id: 1, produk_id: 50584, total_order: 89, total_tersisa: 9, ppn: .11,
  // Deliberately different master-style price must not override saved UOM.
  produk_harga_beli: 99999, jumlah: [
    { id: 1, jumlah: 1, uom_kode: 'CTN', uom_faktor_konversi: 80, uom_harga_beli: 800000 },
    { id: 2, jumlah: 1, uom_kode: 'BOX', uom_faktor_konversi: 8, uom_harga_beli: 80000 },
    { id: 3, jumlah: 1, uom_kode: 'PCS', uom_faktor_konversi: 1, uom_harga_beli: 10000 }
  ] }] });
const receipt = () => ({ id: 11, no_transaksi: 'PTR-11', pricing_status: 'FINALIZED', financials: {
  discount_type: 'PERCENT', discount_value: '5', dpp_gross: '800000.00', product_discount_total: '80000.00',
  header_discount_amount: '36000.00', discount_total: '116000.00', dpp_net: '684000.00', ppn: '75240.00', other_cost: '10000.00', total: '769240.00', total_pcs: 80,
  lines: [{ detail_id: 101, produk_kode: 'P1', quantity_pcs: 80, dpp_gross: '800000.00',
    discount_type: 'PERCENT', discount_value: '10', product_discount: '80000.00', header_discount_allocated: '36000.00',
    dpp_net: '684000.00', unit_dpp_net: '8550.000000', ppn: '75240.00', total: '759240.00', tax_rate: '11' }]
} });

test('saved multi-UOM PO prices, PCS conversion and tax, not mutable master', () => {
  const r = purchaseOrderDetail(order());
  assert.deepEqual(r.order, { gross: 890000, tax: 97900, total: 987900, pcs: 89, recordedTotal: 890000 });
  assert.equal(r.products[0].unitPrice, 10000); assert.deepEqual(r.products[0].uoms.map(u=>u.pcs), [80,8,1]);
  assert.equal(r.receiptDataAvailable, false);
});
test('discount sequence and HPP exclude tax and separately-expensed other costs', () => {
  const r = purchaseOrderDetail({ ...order(), financial_detail: { version: 1, receipts: [receipt()] } });
  assert.equal(r.receipts[0].lines[0].unitNet, 8550); assert.equal(r.receipts[0].lines[0].discountLabel, '10%');
  assert.equal(r.receipts[0].discountLabel, '5%'); assert.equal(r.finalized.discount,116000); assert.equal(r.finalized.total,769240);
});
test('partial receipts retain their own snapshot and do not discount all ordered PCS', () => {
  const second = receipt(); second.id=12; second.financials={ ...second.financials, discount_total:'0.00', total:'9990.00' };
  const pending = {id:13, pricing_status:'PENDING', total:100000};
  const r = purchaseOrderDetail({ ...order(), financial_detail:{ version:1, receipts:[receipt(),second,pending] } });
  assert.equal(r.finalized.count,2); assert.equal(r.finalized.pending,1); assert.equal(r.finalized.total,779230);
  assert.equal(r.order.gross,890000); assert.equal(r.finalized.discount,116000);
});
test('missing receipt snapshot is not interpreted as no discount or final HPP', () => {
  const r=purchaseOrderDetail({financial_detail:{version:1,receipts:[{id:1,financials:null,pricing_status:'LEGACY',potongan:500}]}});
  assert.equal(r.receipts[0].saved,false); assert.deepEqual(r.receipts[0].lines,[]); assert.equal(r.finalized.count,0);
});
test('zero net from full discount is valid, zero PCS never divides by zero', () => {
  const row=receipt(); row.financials.lines[0].dpp_net='0';
  assert.equal(purchaseOrderDetail({financial_detail:{version:1,receipts:[row]}}).receipts[0].lines[0].unitNet,0);
  row.financials.lines[0].quantity_pcs=0;
  assert.equal(purchaseOrderDetail({financial_detail:{version:1,receipts:[row]}}).receipts[0].lines[0].unitNet,null);
});
test('missing factor/price/net is unavailable, never guessed as free/one PCS', () => {
  const po=order(); delete po.detail[0].jumlah[0].uom_faktor_konversi;
  assert.equal(purchaseOrderDetail(po).products[0].unitPrice,null);
  delete po.detail[0].jumlah[0].uom_harga_beli;
  assert.equal(purchaseOrderDetail(po).order.gross,null);
  const row=receipt(); delete row.financials.lines[0].dpp_net;
  assert.equal(purchaseOrderDetail({financial_detail:{version:1,receipts:[row]}}).receipts[0].lines[0].unitNet,null);
});
test('zero quantity UOM does not add cost or obscure a valid ordered UOM', () => {
  const po=order(); po.detail[0].jumlah.push({jumlah:0,uom_harga_beli:null});
  assert.equal(purchaseOrderDetail(po).order.gross,890000);
});
test('fractional cost retains precision rather than rounding per PCS then multiplying', () => {
  const row=receipt();row.financials.lines[0].dpp_net='100.00';row.financials.lines[0].quantity_pcs=3;
  const r=purchaseOrderDetail({financial_detail:{version:1,receipts:[row]}});
  assert.equal(r.receipts[0].lines[0].unitNet,100/3);assert.equal(r.receipts[0].lines[0].net,100);
});
test('money totals sum cents and support mixed saved tax rates', () => {
  const po={detail:[{id:1,ppn:.11,jumlah:[{jumlah:1,uom_faktor_konversi:1,uom_harga_beli:.1}]},
    {id:2,ppn:0,jumlah:[{jumlah:1,uom_faktor_konversi:1,uom_harga_beli:.2}]}]};
  assert.deepEqual(purchaseOrderDetail(po).order,{gross:.3,tax:.01,total:.31,pcs:2,recordedTotal:null});
});
test('transformation never mutates PO, snapshots or historical totals', () => {
  const po={...order(),financial_detail:{version:1,receipts:[receipt()]}}; const copy=structuredClone(po);
  purchaseOrderDetail(po); assert.deepEqual(po,copy);
});
