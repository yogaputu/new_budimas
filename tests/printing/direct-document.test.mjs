import test from 'node:test';
import assert from 'node:assert/strict';
const { parseHTML } = await import(process.env.PRINT_TEST_DOM_MODULE || 'linkedom');
import { serializePrintDocument, documentPrinterSettings, sendPrintDocument } from '../../src/utils/directDocumentPrint.js';
import { setAgentToken } from '../../src/utils/budimasPrintAgent.js';
const map=new Map();globalThis.localStorage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};const session=new Map();globalThis.sessionStorage={getItem:k=>session.get(k)||null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)};
test('report profile preferred; invoice fallback; missing settings rejected',()=>{
 assert.throws(()=>documentPrinterSettings(),/Atur printer/);
 map.set('budimas.printer.invoice.v1',JSON.stringify({printerName:'Invoice'}));assert.equal(documentPrinterSettings().printer,'Invoice');
 map.set('budimas:printer-profiles:v1',JSON.stringify({laporan:{printer:'Report'},suratJalan:{printer:'Delivery'}}));assert.equal(documentPrinterSettings().printer,'Report');assert.equal(documentPrinterSettings('suratJalan').printer,'Delivery');
});
test('serialized report retains content/page CSS, excludes scripts/actions/handlers',()=>{
 const {document}=parseHTML('<html><head><style>@page{size:landscape}</style><script>window.print()</script></head><body><div data-direct-print-status>busy</div><div class="toolbar">buttons</div><button onclick="x()">Print</button><table><tr><td onclick="x()">123</td></tr></table></body></html>');
 const result=serializePrintDocument(document);assert.match(result,/@page\{size:landscape\}/);assert.match(result,/>123</);assert.doesNotMatch(result,/script|onclick|toolbar|busy/);
});
test('external image fails before dispatch; failed POST never retried',async()=>{
 const {document}=parseHTML('<html><head></head><body><img src="https://example.com/logo.png"></body></html>');assert.throws(()=>serializePrintDocument(document),/gambar eksternal/);
 document.querySelector('img').remove();setAgentToken('fixture-token',true);let posts=0;
 globalThis.fetch=async(url,options)=>{if(options.method==='POST'){posts++;throw new Error('connection lost');}return {ok:true,json:async()=>url.endsWith('/printers')?{printers:['Report']}:{capabilities:['html']}}};
 await assert.rejects(sendPrintDocument(document),/connection lost/);assert.equal(posts,1);
});
