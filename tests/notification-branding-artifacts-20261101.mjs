import fs from 'node:fs/promises';import assert from 'node:assert/strict';import vm from 'node:vm';import path from 'node:path';
const folder=new URL('../docs/notification-branding-20261101/',import.meta.url),prep=JSON.parse(await fs.readFile(new URL('erp-preparation.json',folder))),copy=JSON.parse(await fs.readFile(new URL('web-copy.json',folder)));
const source=await fs.readFile(path.join(prep.dist,prep.patched_layout),'utf8');const start=source.indexOf('const ke="budimas.push.presented"'),end=source.indexOf('async function et(',start);assert(start>0&&end>start);
const context=vm.createContext({});new vm.Script(source.slice(start,end)+';this.present=Qe;').runInContext(context);
let passed=0;const pass=name=>{passed++;console.log('PASS '+name);};
for(const event of Object.keys(copy)){
 const calls=[],storage=new Map(),opts={userId:8,isOwner:()=>true,permission:()=> 'granted',storage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},registration:{getNotifications:async()=>[],showNotification:async(...v)=>calls.push(v)}};
 const show=context.present(opts);assert.equal(await show({data:{notification_id:'123',event_type:event},notification:{body:'PRIVATE-CUSTOMER'}}),true);assert.equal(await show({data:{notification_id:'123',event_type:event}}),false);
 assert.equal(calls.length,1);assert.deepEqual([calls[0][0],calls[0][1].body],copy[event]);assert.equal(calls[0][1].icon,'/assets/branding/20261031/logo-bmm-color-notext.png');assert(!JSON.stringify(calls).includes('PRIVATE-CUSTOMER'));pass('compiled-copy-dedupe/'+event);
}
const calls=[];await context.present({userId:8,isOwner:()=>false,permission:()=> 'granted',registration:{showNotification:async(...v)=>calls.push(v)}})({data:{notification_id:'1',event_type:'check_in'}});assert.equal(calls.length,0);pass('compiled-owner-guard');
let modules=0;for(const entry of prep.entries)if(entry.file.endsWith('.js')){new vm.SourceTextModule(await fs.readFile(path.join(prep.dist,entry.file),'utf8'));modules++;}assert(modules>170);pass('all-compiled-modules-parse');
const renamed=new Map(prep.entries.filter(e=>e.original!==e.file).map(e=>[path.basename(e.file),path.basename(e.original)]));
for(const entry of prep.entries){if(entry.code_change)continue;let after=await fs.readFile(path.join(prep.dist,entry.file));if(entry.imports_only){let s=after.toString();for(const [from,to]of [...renamed].sort((a,b)=>b[0].length-a[0].length))s=s.split(from).join(to);after=Buffer.from(s);}assert(after.equals(await fs.readFile(path.join(prep.stage,'before-dist',entry.original))),entry.file);}pass('unrelated-published-code-preserved');
console.log(JSON.stringify({passed,modules}));
