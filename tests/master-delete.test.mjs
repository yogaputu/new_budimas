import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { normalizeError } from '../src/utils/api.js';

function fn(source, name) {
  const start=source.indexOf(`async function ${name}(`);
  return source.slice(start,source.indexOf('\n}',start)+2);
}
const page=readFileSync(new URL('../src/modules/master/pages/SalesPage.vue',import.meta.url),'utf8');
const component=readFileSync(new URL('../src/modules/master/components/MasterCleanupModal.vue',import.meta.url),'utf8');

function pageScenario(allowed=true,id=31) {
  const state={canDeleteSales:{value:allowed},selectedRow:{value:{id_sales:id}},getPrimarySalesId:row=>row.id_sales,
    cleanupOpen:{value:false},actionError:{value:''}};
  return {state,remove:runInNewContext(fn(page,'remove')+'\nremove;',state)};
}

test('API conflict keeps its business explanation',()=>{
  assert.equal(normalizeError({response:{data:{message:'Integrasi Vendis dikecualikan.'}}}),'Integrasi Vendis dikecualikan.');
});
test('Sales without delete right cannot open cleanup',async()=>{
  const s=pageScenario(false);await s.remove();assert.equal(s.state.cleanupOpen.value,false);
});
test('Sales deletion opens impact review using its own Sales identity',async()=>{
  const s=pageScenario();await s.remove();assert.equal(s.state.cleanupOpen.value,true);
});
test('A missing Sales identity cannot substitute a User identity',async()=>{
  const s=pageScenario(true,null);await s.remove();assert.equal(s.state.cleanupOpen.value,false);assert.match(s.state.actionError.value,/ID master/);
});
function scenario(request=async()=>({data:{data:{backup_id:'backup'}}})) {
  const calls=[],events=[];
  const state={valid:{value:true},busy:{value:false},error:{value:''},plan:{value:{fingerprint:'snapshot'}},
    confirmation:{value:'HAPUS'},replacement:{value:'42'},deleteProducts:{value:false},props:{kind:'principal',id:31},normalizeError,
    executeMasterCleanup:async(kind,payload)=>{calls.push({kind,payload});return request();},emit:(...args)=>events.push(args)};
  return {state,calls,events,remove:runInNewContext(fn(component,'remove')+'\nremove;',state)};
}
test('Cleanup submits only the reviewed root, replacement and snapshot',async()=>{
  const s=scenario();await s.remove();
  assert.equal(s.calls.length,1);assert.equal(s.calls[0].kind,'principal');
  assert.equal(s.calls[0].payload.id,31);assert.equal(s.calls[0].payload.replacement_id,'42');
  assert.equal(s.calls[0].payload.fingerprint,'snapshot');assert.equal(s.calls[0].payload.confirmation,'HAPUS');
  assert.equal(s.events[0][0],'deleted');assert.equal(s.state.busy.value,false);
});
test('An invalid or blocked preview sends no cleanup request',async()=>{
  const s=scenario();s.state.valid.value=false;await s.remove();assert.equal(s.calls.length,0);
});
test('A stale plan error keeps the dialog and requires a new preview',async()=>{
  const s=scenario(async()=>{throw {response:{data:{message:'Data telah berubah.'}}};});await s.remove();
  assert.equal(s.events.length,0);assert.equal(s.state.plan.value,null);assert.equal(s.state.confirmation.value,'');
  assert.equal(s.state.error.value,'Data telah berubah.');assert.equal(s.state.busy.value,false);
});
test('Cleanup waits for its atomic server response before reporting success',async()=>{
  let done;const waiting=new Promise(resolve=>{done=resolve;});const s=scenario(()=>waiting);
  const pending=s.remove();assert.equal(s.state.busy.value,true);assert.equal(s.events.length,0);
  done({data:{data:{backup_id:'backup'}}});await pending;assert.equal(s.events.length,1);
});
