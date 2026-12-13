import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {readFileSync} from 'node:fs';
const server=await createServer({server:{middlewareMode:true}});
try {
 const scope=await server.ssrLoadModule('/src/utils/filterScope.js');
 const {computed,reactive,ref}=await import('vue');
 const source=readFileSync('src/modules/sales-order/pages/SalesOrderListPage.vue','utf8');
 const companies=[{id:1,kode:'BMM'},{id:2,kode:'TMP'},{id:3,kode:'MPM'}];
 const branches=[{id:5,id_perusahaan:2},{id:7,id_perusahaan:2},{id:6,id_perusahaan:1},{id:14,id_perusahaan:1},{id:99,id_perusahaan:1}];
 const code=source.slice(source.indexOf('const companyOptions = computed('),source.indexOf('const salesOptions = computed('));
 const reset=source.slice(source.indexOf('function resetBranchIfOutsideCompany'),source.indexOf('function salesMatchesCompany'));
 const make=new Function('computed','getCompanyOptionsForScope','getBranchOptionsForCompany','companyRows','branchRows','auth','filters',code+reset+';return {companyOptions,branchOptions,resetBranchIfOutsideCompany}');
 const auth={user:{username:'andabagas',nama_jabatan:'IT Admin',id_perusahaan:1,id_perusahaan_list:'1,2',id_cabang:5,id_cabang_list:'5,7,6,14'},permissions:[]};
 const filters=reactive({companyId:'1',branchId:'5'});
 const view=make(computed,scope.getCompanyOptionsForScope,scope.getBranchOptionsForCompany,ref(companies),ref(branches),auth,filters);
 assert.deepEqual(view.companyOptions.value.map(x=>x.value),['1','2']);
 assert.deepEqual(view.branchOptions.value.map(x=>x.value),['6','14']);
 view.resetBranchIfOutsideCompany();assert.equal(filters.branchId,'');
 filters.companyId='2';assert.deepEqual(view.branchOptions.value.map(x=>x.value),['5','7']);
 filters.branchId='7';view.resetBranchIfOutsideCompany();assert.equal(filters.branchId,'7');
 auth.user={id_perusahaan:2,id_cabang:5};
 assert.deepEqual(scope.getCompanyOptionsForScope(companies,auth).map(x=>x.value),['2']);
 assert.deepEqual(scope.getBranchOptionsForCompany(branches,auth,'2').map(x=>x.value),['5']);
 assert.equal(scope.getCompanyOptionsForScope(companies,{permissions:['*']}).length,3);
 assert(!source.includes('disabled: shouldLockBusinessScope.value && !!fallbackCompanyId.value'));
 assert(!source.includes('id_cabang: filters.branchId || (shouldLockBusinessScope'));
 console.log('PASS: multi-company, multi-branch, invalid pair reset, allowed pair preserved, single scope, superuser, no hidden branch override');
}finally{await server.close()}
