import test from 'node:test';
import assert from 'node:assert/strict';
import {setAgentToken,getAgentToken,clearAgentToken,printHtmlAgent,printRawAgent,listBudimasAgentPrinters} from '../../src/utils/budimasPrintAgent.js';
function storage() {const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
globalThis.localStorage=storage();globalThis.sessionStorage=storage();
test('remembered connection survives a new tab; forgetting removes both stores',()=>{
 setAgentToken('test-token',true);globalThis.sessionStorage=storage();assert.equal(getAgentToken(),'test-token');clearAgentToken();assert.equal(getAgentToken(),'');
 setAgentToken('temporary',false);globalThis.sessionStorage=storage();assert.equal(getAgentToken(),'');
});
test('HTML printing checks capability and sends exact copies without retry',async()=>{
 setAgentToken('test-token',true);let calls=[];globalThis.fetch=async(url,opts)=>{calls.push({url,opts});return {ok:true,json:async()=>url.endsWith('/health')?{capabilities:['html']}:{queued:true}}};
 await printHtmlAgent('Epson','<p>Faktur</p>',3);assert.equal(calls.length,2);assert.equal(calls[1].opts.headers.Authorization,'Bearer test-token');assert.deepEqual(JSON.parse(calls[1].opts.body),{printer:'Epson',html:'<p>Faktur</p>',copies:3});
 calls=[];globalThis.fetch=async()=>{calls.push(1);return {ok:true,json:async()=>({})}};
 await assert.rejects(printHtmlAgent('Epson','x',1),/belum mendukung/);assert.equal(calls.length,1);
});
test('RAW preserves ESC/P bytes and printer lists accept names or objects',async()=>{
 let payload;globalThis.fetch=async(url,opts)=>{payload=opts.body;return {ok:true,json:async()=>({printers:[' Epson ',{name:'HP'},null]})}};
 assert.deepEqual(await listBudimasAgentPrinters(),['Epson','HP']);
 await printRawAgent('Epson',new Uint8Array([27,64,255]),2);assert.equal(JSON.parse(payload).data,'G0D/');assert.equal(JSON.parse(payload).copies,2);
});
