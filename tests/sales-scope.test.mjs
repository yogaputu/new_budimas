import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync('src/modules/master/utils/salesScope.js','utf8').replace(/^import .*;$/m,'').replaceAll('export ','');
const parse=(...values)=>[...new Set(values.flatMap(v=>Array.isArray(v)?v:String(v||'').split(',')).map(String).filter(Boolean))];
const {salesScopePayload,branchInCompanies}=vm.runInNewContext(source+'\n({salesScopePayload,branchInCompanies});',{
 getRowBranchIds:row=>parse(row.id_cabang,row.id_cabang_list),getRowCompanyIds:row=>parse(row.id_perusahaan,row.id_perusahaan_list)
});
const companies=[{id:1,id_cabang_list:'1,3'},{id:2,id_cabang_list:'2'}];
const branches=[{id:1,id_perusahaan:1},{id:2,id_perusahaan:2},{id:3,id_perusahaan:1}];
const form={company_ids:['1','2'],branch_ids:['1','2'],id_perusahaan:'1',id_cabang:'1'};
test('Sales multi-company payload preserves every selected scope and one valid primary pair',()=>{
 const result=salesScopePayload(form,companies,branches);
 assert.equal(result.id_perusahaan,'1');assert.equal(result.id_cabang,'1');
 assert.deepEqual(Array.from(result.id_perusahaan_list),['1','2']);assert.deepEqual(Array.from(result.id_cabang_list),['1','2']);
});
test('removing the primary assignment selects a related replacement, preserving multiple branches',()=>{
 const result=salesScopePayload({...form,company_ids:['1'],branch_ids:['3']},companies,branches);
 assert.equal(result.id_perusahaan,'1');assert.equal(result.id_cabang,'3');
});
test('a shared branch can be linked through the company-to-branch relation',()=>{
 assert(branchInCompanies({id:3,id_perusahaan:1},[{id:2,id_cabang_list:'3'}],['2']));
});
test('orphan companies, unselected branch companies and empty assignments cannot be saved',()=>{
 for(const data of [{...form,branch_ids:['1']},{...form,company_ids:['1']},{...form,company_ids:[]}])assert.throws(()=>salesScopePayload(data,companies,branches));
});
test('primary assignment follows an eligible company and branch for the main principal',()=>{
 const result=salesScopePayload({...form,id_principal:'9'},companies,branches,[{id:9,id_perusahaan:2,id_cabang_list:'2'}]);
 assert.equal(result.id_perusahaan,'2');assert.equal(result.id_cabang,'2');
});
