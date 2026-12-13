import assert from 'node:assert/strict';
import test from 'node:test';
import {createReviewLots,lotReview,escalationIssues,escalationPayload} from '../src/modules/stock-opname/escalationReview.js';
const raw={id_produk:1,kode_barang:'P1',kode_rak:'R1',expired_date:'2027-10-31',before:1140,pallet_total:1101,good:1140,bad:0,needs_confirmation:true,snapshot_key:'signed',pallets:[{id:158,qty_pcs:541},{id:160,qty_pcs:560}]};
const state=()=>({rows:createReviewLots([raw]),counterRole:'INVENTORY_LOSS',requiresAccount:true,note:'Pallet sudah diperiksa fisiknya',confirmed:true,status:'eskalasi'});
test('server snapshot is not mutated or silently assigned to a pallet',()=>{
 const s=state();assert.deepEqual(s.rows[0].pallets.map(p=>p.goodCorrection),['0','0']);
 assert.equal(lotReview(s.rows[0]).correction,39);assert.equal(lotReview(s.rows[0]).good,1101);
 assert.throws(()=>escalationPayload(s),/target WMS/);assert.equal(raw.pallets[0].goodCorrection,undefined);
});
test('explicit correction can be split while producing the existing absolute count payload',()=>{
 const s=state();s.rows[0].pallets[0].goodCorrection='20';s.rows[0].pallets[1].goodCorrection='19';
 const [p]=escalationPayload(s);assert.deepEqual(p.counts,[{id:158,good:561,bad:0},{id:160,good:579,bad:0}]);
 assert.equal(p.snapshot_key,'signed');assert.equal(p.reconcile_pallet_total,true);
});
test('mapping gap is not confused with the physical loss',()=>{
 const s=state();s.rows=createReviewLots([{...raw,before:840,pallet_total:831,good:837,pallets:[{id:1,qty_pcs:671},{id:2,qty_pcs:160}]}]);
 assert.equal(lotReview(s.rows[0]).mappingGap,9);assert.equal(lotReview(s.rows[0]).correction,6);
 s.rows[0].pallets[0].goodCorrection='6';assert.deepEqual(escalationPayload(s)[0].counts,[{id:1,good:677,bad:0},{id:2,good:160,bad:0}]);
});
test('bad on another expiry is not re-entered or posted as an extra pallet correction',()=>{
 const s=state();s.rows[0].pallets[0].goodCorrection='39';
 s.rows.push(...createReviewLots([{...raw,expired_date:'2026-10-29',before:400,pallet_total:400,good:395,bad:5,needs_confirmation:false,pallets:[{id:164,qty_pcs:400}]}]));
 assert.equal(escalationPayload(s).length,1);assert.equal(escalationPayload(s)[0].expired_date,'2027-10-31');
});
test('negative correction and per-pallet BAD require matching exact WMS totals',()=>{
 const s=state();s.rows=createReviewLots([{...raw,before:20,pallet_total:20,good:18,bad:2,pallets:[{id:1,qty_pcs:10},{id:2,qty_pcs:10}]}]);
 assert.throws(()=>escalationPayload(s),/BAD minimal/);
 s.rows[0].pallets[0].goodCorrection='-2';s.rows[0].pallets[0].bad='2';s.rows[0].pallets[1].bad='0';
 assert.deepEqual(escalationPayload(s)[0].counts,[{id:1,good:8,bad:2},{id:2,good:10,bad:0}]);
});
test('fractional, blank, boolean, overflowing and impossible negative corrections are rejected',()=>{
 for(const correction of ['',true,'1.5','999999999999','-542']){const s=state();s.rows[0].pallets[0].goodCorrection=correction;assert.throws(()=>escalationPayload(s));}
});
test('one explicit confirmation, account selection, and mapping note are mandatory',()=>{
 for(const patch of [{confirmed:false},{confirmed:'true'},{counterRole:''},{counterRole:'OTHER'},{note:''}]){
  const s=state();s.rows[0].pallets[0].goodCorrection='39';Object.assign(s,patch);assert(escalationIssues(s).length);assert.throws(()=>escalationPayload(s));
 }
});
test('unverified surplus confirms existing pallet balance without allocating surplus to it',()=>{
 const lot={...raw,before:20,pallet_total:20,good:24,bad:0,verified_good:20,verified_bad:0,
  unverified_surplus:true,unverified_surplus_pcs:4,needs_confirmation:true,
  pallets:[{id:158,qty_pcs:20}]};
 const s={...state(),rows:createReviewLots([lot]),requiresAccount:false,counterRole:'',note:'Surplus belum dapat ditelusuri.'};
 assert.deepEqual(lotReview(s.rows[0]).counts,[{id:158,good:20,bad:0}]);
 const [payload]=escalationPayload(s);
 assert.equal(payload.unverified_surplus_confirmed,true);
 assert.deepEqual(payload.counts,[{id:158,good:20,bad:0}]);
 s.note='';assert.throws(()=>escalationPayload(s),/catatan/);
});
test('loading, API failure, stale lot and final state cannot be bypassed',()=>{
 for(const patch of [{busy:true},{error:'API unavailable'},{status:'eskalasi closed'},{summaryReady:false}]){const s=state();s.rows[0].pallets[0].goodCorrection='39';Object.assign(s,patch);assert.throws(()=>escalationPayload(s));}
 const s=state();s.rows[0].pallets[0].goodCorrection='39';s.rows[0].stale=true;assert.throws(()=>escalationPayload(s),/saldo berubah/);
});
test('no-variance WMS results need no new account but still require explicit review',()=>{
 const s={...state(),rows:createReviewLots([{...raw,pallet_total:1140,needs_confirmation:false,pallets:[{id:1,qty_pcs:1140}]}]),requiresAccount:false,counterRole:'',note:''};
 assert.deepEqual(escalationPayload(s),[]);s.confirmed=false;assert.throws(()=>escalationPayload(s));
});
test('malformed API response is an error, not an empty successful review',()=>assert.throws(()=>createReviewLots(null)));
