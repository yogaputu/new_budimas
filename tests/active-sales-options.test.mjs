import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { parse } from '@babel/parser';
import { activeSalesRows, isActiveSales } from '../src/utils/activeSales.js';
import { depositSalesOptions } from '../src/modules/finance/depositSales.js';
const root=path.resolve('.');
const flags=[true,1,'true','TRUE','t','1','  true  ',false,0,'false','FALSE','f','0','inactive',null,undefined,''];
test('canonical master status is explicit; unknown and inactive values are not choices',()=>{
 for(const [index,value] of flags.entries())assert.equal(isActiveSales({is_active:value}),index<7,String(value));
 assert.equal(isActiveSales({status:'active'}),false);assert.equal(isActiveSales(null),false);
});
const rows=[
 {id:101,id_user:101,id_sales:1,is_active:true,nama:'Aktif A',nama_sales:'Aktif A',kode_sales:'A',id_cabang:5,id_perusahaan:1,id_principal:247},
 {id:102,id_user:102,id_sales:2,is_active:false,nama:'Nonaktif B',nama_sales:'Nonaktif B',kode_sales:'B',id_cabang:5,id_perusahaan:1,id_principal:247},
 {id:103,id_user:103,id_sales:3,nama:'Status tidak tersedia',nama_sales:'Status tidak tersedia',kode_sales:'C',id_cabang:5,id_perusahaan:1,id_principal:247}
];
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):/\.vue$/.test(e.name)?[path.join(dir,e.name)]:[]);}
const pages=[];
for(const file of walk('src/modules')){
 const text=fs.readFileSync(file,'utf8'),start=text.indexOf('<script');if(start<0)continue;
 const offset=text.indexOf('>',start)+1,source=text.slice(offset,text.indexOf('</script>',offset));
 const ast=parse(source,{sourceType:'module'});
 function visit(n){if(!n||typeof n!=='object')return;
  if(n.type==='VariableDeclarator'&&n.id?.name==='salesOptions')pages.push({file,fn:source.slice(n.init.arguments[0].start,n.init.arguments[0].end)});
  for(const[k,v]of Object.entries(n)){if(k==='loc')continue;if(Array.isArray(v))v.forEach(visit);else if(v&&typeof v==='object')visit(v);}
 }visit(ast);
}
test('every existing sales choice builder excludes inactive rows and keeps source history',()=>{
 assert.equal(pages.length,29);
 for(const page of pages){
  const original=JSON.stringify(rows);
  const context={activeSalesRows,depositSalesOptions,salesRows:{value:rows},sales:{value:rows},auth:{},authStore:{},
   filters:{},filter:{},form:{id_sales:'2'},createForm:{},importScope:{},dailyFilters:{},selectedCustomer:{value:null},
   scopeSalesRowsByLogin:value=>value,rowMatchesSelectedScope:()=>true,salesMatchesCompany:()=>true,
   getSalesBranchKey:r=>String(r.id_cabang),getSalesCompanyKey:r=>String(r.id_perusahaan),getRowBranchId:r=>r.id_cabang,
   getRowCompanyId:r=>r.id_perusahaan,salesBranchId:r=>r.id_cabang,salesCompanyId:r=>r.id_perusahaan,
   salesId:r=>r.id_sales,matchesFilter:()=>true,resolveSalesBranchId:r=>String(r.id_cabang),branchRows:{value:[]},branchMatchesCompany:()=>true};
  const options=vm.runInNewContext(`(${page.fn})()`,context);
  const selected=options.filter(row=>row.value!=='');
  assert.equal(selected.length,1,page.file);assert.match(selected[0].label,/Aktif A/,page.file);
  assert(['1','101'].includes(selected[0].value),page.file);
  assert.equal(JSON.stringify(rows),original,`History mutated: ${page.file}`);
 }
});
test('receipt sales filter intersects eligible LPHs with active sales by sales.id',async()=>{
 const {receiptSalesOptions}=await import('../src/modules/finance/receiptLph.js');
 const lphs=[{id:10,id_sales:1,nama_sales:'Aktif A',status_dokumen:'DIKEMBALIKAN',eligible_invoice_count:1},{id:11,id_sales:2,nama_sales:'Nonaktif B',status_dokumen:'DIKEMBALIKAN',eligible_invoice_count:1}];
 const page=fs.readFileSync('src/modules/finance/pages/ReceiptWorkflowPage.vue','utf8');
 const start=page.indexOf('const receiptSales = computed(')+'const receiptSales = computed('.length,end=page.indexOf('\n});',start)+2;
 const options=vm.runInNewContext(`(${page.slice(start,end)})()`,{activeSalesRows,receiptSalesOptions,sales:{value:rows},lphs:{value:lphs}});
 assert.deepEqual(Array.from(options,row=>row.value),['1']);assert.equal(lphs.length,2);
});
test('master maintenance still supports all and inactive sales',()=>{
 const source=fs.readFileSync('src/modules/master/pages/SalesPage.vue','utf8');
 assert(!source.includes('activeSalesRows'));assert.match(source,/getSales\(/);assert.match(source,/Nonaktif/);
});
