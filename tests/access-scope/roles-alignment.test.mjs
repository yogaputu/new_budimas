import assert from 'node:assert/strict';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true}});
try {
 const {hasMenuAction,hasExplicitPermission}=await server.ssrLoadModule('/src/utils/permissionAccess.js');
 const {rolePermissionDefinitions}=await server.ssrLoadModule('/src/shared/constants/permissions.js');
 const {isSuperUser,shouldLockToLoginSales,scopeSalesRowsByLogin}=await server.ssrLoadModule('/src/utils/accessScope.js');
 const make=permissions=>({permissions,user:{id:1164,nama_jabatan:'IT Admin',id_cabang_list:'5,7',id_perusahaan_list:'1,2'},hasPermission(p){return hasExplicitPermission(this.permissions,p)}});
 let cases=0;
 for(const resource of rolePermissionDefinitions)for(const p of resource.permissions){
  const auth=make([p.code]);assert.equal(hasMenuAction(auth,resource.baseCode,p.action),true);
  for(const other of resource.permissions.filter(x=>x.action!==p.action))assert.equal(hasMenuAction(auth,resource.baseCode,other.action),false);
  cases++;
 }
 const office=make(['m.distribusi.os.view']);assert.equal(isSuperUser(office),false);assert.equal(shouldLockToLoginSales(office),false);
 const sales={...office,user:{...office.user,id_sales:12}};assert.equal(shouldLockToLoginSales(sales),true);
 const rows=[{id_user:9,id_cabang:5,id_perusahaan:1},{id_user:10,id_cabang:99,id_perusahaan:1},{id_user:11,id_cabang:5,id_perusahaan:3}];
 assert.deepEqual(scopeSalesRowsByLogin(rows,office).map(x=>x.id_user),[9]);
 assert.equal(isSuperUser(make(['*'])),true);
 assert.equal(hasMenuAction(make(['m.sales-canvas.sc.view','canvas.deposits.approve']),'m.sales-canvas.sc','approve','canvas.deposits'),false);
 console.log('PASS',cases,'role-menu actions isolated; scoped office vs sales; no role-name bypass');
}finally{await server.close()}
