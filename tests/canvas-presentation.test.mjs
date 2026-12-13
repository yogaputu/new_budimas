import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parse,compileScript,compileTemplate} from '@vue/compiler-sfc';

const pages=['CanvasDepositsPage','CanvasPaymentsPage','CanvasVouchersPage','CanvasReturnsPage','CanvasPaymentRecapPage'];
for(const name of pages)test(name+' uses shared Canvas UI without legacy fixed-dark styling',()=>{
 const filename=new URL('../src/modules/sales-canvas/pages/'+name+'.vue',import.meta.url);
 const source=fs.readFileSync(filename,'utf8');const {descriptor,errors}=parse(source);assert.deepEqual(errors,[]);
 const script=compileScript(descriptor,{id:name});const template=compileTemplate({source:descriptor.template.content,filename:filename.pathname,id:name,compilerOptions:{bindingMetadata:script.bindings}});
 assert.deepEqual(template.errors,[]);
 for(const component of ['CanvasFilterPanel','CanvasSummaryCards','CanvasSection','AppTable','AppModal'])assert(source.includes('<'+component),component+' required');
 assert(source.includes('canvas-ui'));assert(!source.includes('<style scoped>'),'No divergent legacy CSS');
});
test('Canvas styles are opt-in and do not redefine global panels or finance controls',()=>{
 const css=fs.readFileSync(new URL('../src/modules/sales-canvas/canvasPresentation.css',import.meta.url),'utf8');
 assert(!/^\.panel\s*\{/m.test(css));assert(!/^\.btn-primary\s*\{/m.test(css));
 assert(css.includes(":root[data-theme='dark'] .canvas-ui"));assert(css.includes('focus-visible'));assert(css.includes('max-width: 639px'));
});
test('payment controls wait for canonical history before enabling amount or save',()=>{
 const source=fs.readFileSync(new URL('../src/modules/sales-canvas/pages/CanvasPaymentsPage.vue',import.meta.url),'utf8');
 assert(source.includes('paymentHistoryLoaded.value && !detailLoading.value && !submitting.value'));
 assert(source.includes(':disabled="detailLoading || !paymentHistoryLoaded || sisaTagihan <= 0"'));
 assert(source.includes('payment_id: activePaymentAttempt.id'));
 assert(source.includes("tipe_setoran: 'tunai'"));
 assert(!source.includes('<option value="non_tunai">'));
});
