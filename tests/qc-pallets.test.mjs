import test from 'node:test';
import assert from 'node:assert/strict';
import {qcPalletPayload} from '../src/modules/wms/qcPallets.js';
test('QC GOOD can split across several explicitly selected physical pallets',()=>assert.deepEqual(qcPalletPayload([{pallet_id:'1',qty_pcs:'30'},{pallet_id:'3',qty_pcs:'9'}],39),[{pallet_id:1,qty_pcs:30},{pallet_id:3,qty_pcs:9}]));
test('QC split rejects missing, duplicate, fractional and nonpositive entries',()=>{
 for(const rows of [[],[{pallet_id:'',qty_pcs:39}],[{pallet_id:1,qty_pcs:38}],[{pallet_id:1,qty_pcs:30},{pallet_id:1,qty_pcs:9}],[{pallet_id:1,qty_pcs:39.5}],[{pallet_id:true,qty_pcs:39}],[{pallet_id:1,qty_pcs:0}]])assert.throws(()=>qcPalletPayload(rows,39));
});
test('all BAD has no allocation on a GOOD pallet',()=>assert.deepEqual(qcPalletPayload([{pallet_id:1,qty_pcs:99}],0),[]));
test('measured weight is optional and validated without guessing',()=>{
 assert.equal(qcPalletPayload([{pallet_id:1,qty_pcs:39,weight_kg:'1.250'}],39)[0].weight_kg,1.25);
 for(const weight_kg of ['0','-1','1.0001','NaN','1000000001',true])assert.throws(()=>qcPalletPayload([{pallet_id:1,qty_pcs:39,weight_kg}],39));
});
