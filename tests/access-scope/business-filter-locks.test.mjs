import assert from 'node:assert/strict';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true}});
try {
 const {isCompanyScopeLocked:company,isBranchScopeLocked:branch,scopeBranchMasterRows:rows}=await server.ssrLoadModule('/src/utils/businessFilterScope.js');
 const {isAdminIt}=await server.ssrLoadModule('/src/utils/roleAccess.js');
 const fixture=(companies,branches)=>({user:{username:'staff',id_perusahaan_list:companies,id_cabang_list:branches},permissions:[]});
 assert.equal(company(fixture('1,2','5,7')),false);assert.equal(branch(fixture('1,2','5,7')),false);
 assert.equal(company(fixture('1','5,7')),true);assert.equal(branch(fixture('1','5,7')),false);
 assert.equal(company(fixture('1,2','5')),false);assert.equal(branch(fixture('1,2','5')),true);
 assert.equal(company(fixture('1','5')),true);assert.equal(branch(fixture('1','5')),true);
 const superuser={...fixture('1','5'),permissions:['*']};assert.equal(company(superuser),false);assert.equal(branch(superuser),false);
 const repeated={...fixture('1,2','5,7'),user:{...fixture('1,2','5,7').user,nama_jabatan:'IT Admin'},roleLabel:'IT Admin'};
 assert.equal(isAdminIt(repeated),false);assert.equal(isAdminIt({...repeated,permissions:['*']}),true);
 assert.equal(isAdminIt({user:{nama_jabatan:'Super Admin'},permissions:[]}),false);
 assert.deepEqual(rows([{id:5},{id:7},{id:99}],fixture('1,2','5,7')).map(x=>x.id),[5,7]);
 const supervised={...fixture('1','5'),user:{...fixture('1','5').user,supervised_sales:[{id_cabang:7}]}};
 assert.equal(branch(supervised),false);
 assert.deepEqual(rows([{id:5},{id:7},{id:99}],supervised).map(x=>x.id),[5,7]);
 console.log('PASS: per-dimension locks, explicit superuser, duplicated role labels, branch master IDs, supervisor scope');
} finally {await server.close()}
