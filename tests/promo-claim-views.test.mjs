import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {programViewMode,promoClaimView,canPromoClaimAction,promoDocumentState,filterPromoDocuments,filterPromoSources} from '../src/modules/finance/utils/promoClaimViews.js';

const auth = permissions => ({permissions,hasPermission:p=>permissions.includes('*')||permissions.includes(p)});
test('The three promo routes have separate views; unknown modes remain read-only',()=>{
  for(const [legacy,mode] of [['promoCreate','submission'],['promo','list'],['promoApproval','approval']])assert.equal(programViewMode('promo','',legacy),mode);
  assert.equal(programViewMode('kasbon','submission','kasbon'),'submission');
  assert.equal(programViewMode('kasbon','approval','kasbonApproval'),'approval');
  assert.equal(programViewMode('promo','invalid','invalid'),'list');
  assert.equal(promoClaimView('invalid').title,'Daftar Klaim Promo');
});
for(const [mode,resource,actions] of [['submission','jk',['view','create']],['list','dk',['view']],['approval','ap',['view','approve']]]){
  test(`${mode}: even a superuser only sees actions belonging to this page`,()=>{
    for(const action of ['view','create','update','approve','disburse','settle'])assert.equal(canPromoClaimAction(auth(['*']),mode,action),actions.includes(action));
  });
  test(`${mode}: a different menu's grants do not enable an action`,()=>{
    for(const other of ['jk','dk','ap'].filter(r=>r!==resource)){
      for(const action of actions)assert.equal(canPromoClaimAction(auth([`m.promo.${other}.${action}`]),mode,action),false);
    }
    for(const action of actions)assert.equal(canPromoClaimAction(auth([`m.promo.${resource}.${action}`]),mode,action),true);
  });
}
test('View-only and mixed legacy grants cannot submit or approve',()=>{
  assert.equal(canPromoClaimAction(auth(['m.promo.jk.view','distribution.orders.create']),'submission','create'),false);
  assert.equal(canPromoClaimAction(auth(['m.promo.ap.view']),'approval','approve'),false);
  assert.equal(canPromoClaimAction(auth(['promo.claims.create']),'submission','create'),true);
  assert.equal(canPromoClaimAction(null,'submission','create'),false);
});
const docs=[{id:1,state:'SUBMITTED',number:'PRM-1',program_name:'Promo A'}, {id:2,state:'APPROVED',number:'PRM-2',program_name:'Promo B'}, {id:3,state:'REJECTED',number:'PRM-3',program_name:'Promo C'}];
test('Approval always requests SUBMITTED and rejects other states returned by a stale response',()=>{
  assert.equal(promoDocumentState('approval','APPROVED'),'SUBMITTED');
  assert.deepEqual(filterPromoDocuments(docs,'approval',{status:'APPROVED'}).map(r=>r.id),[1]);
  const changed=docs.map(r=>r.id===1?{...r,state:'APPROVED'}:r);
  assert.deepEqual(filterPromoDocuments(changed,'approval'),[]);
});
test('The document list contains all states and supports state/search filtering',()=>{
  assert.equal(filterPromoDocuments(docs,'list').length,3);
  assert.deepEqual(filterPromoDocuments(docs,'list',{status:'REJECTED'}).map(r=>r.id),[3]);
  assert.deepEqual(filterPromoDocuments(docs,'list',{search:'promo b'}).map(r=>r.id),[2]);
});
test('Promo source search and program date range use an inclusive overlap',()=>{
  const sources=[{id:1,kode_promo:'A',nama_promo:'Promo A',periode_mulai:'2026-11-01',periode_selesai:'2026-11-30'},
    {id:2,kode_promo:'B',nama_promo:'Promo B',periode_mulai:'2026-10-01',periode_selesai:'2026-10-31'}];
  assert.deepEqual(filterPromoSources(sources,{from:'2026-11-01',to:'2026-11-30'}).map(r=>r.id),[1]);
  assert.deepEqual(filterPromoSources(sources,{search:'promo b'}).map(r=>r.id),[2]);
});
function handler(name,context){
  const source=readFileSync(new URL('../src/modules/finance/pages/FinanceProgramPage.vue',import.meta.url),'utf8');
  const start=source.indexOf(`function ${name}(`),end=source.indexOf('\n}',start)+2;
  return runInNewContext(source.slice(start,end)+`\n${name}`,context);
}
test('Opening the form without create permission does not alter its state',()=>{
  const open=handler('newForm',{can:()=>false});assert.doesNotThrow(()=>open());
});
test('Decision handler sends no request from a read-only page or for self approval',()=>{
  for(const [allowed,own,state] of [[false,false,'SUBMITTED'],[true,true,'SUBMITTED'],[true,false,'APPROVED']]){
    let called=false;
    const decide=handler('decide',{mayApprove:{value:allowed},ownSubmission:{value:own},detail:{value:{state}},run:()=>{called=true;}});
    decide('APPROVED');assert.equal(called,false);
  }
});
