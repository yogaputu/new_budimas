import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
await build({ stdin: { contents: `export * from './src/modules/purchase/utils/purchasePermissions.js';export * from './src/shared/constants/permissions.js';`, resolveDir: process.cwd() }, alias: { '@': process.cwd()+'/src' }, bundle:true, format:'esm', outfile:'/tmp/budimas-purchase-access-20261102/unit.mjs' });
const lib=await import(pathToFileURL('/tmp/budimas-purchase-access-20261102/unit.mjs'));
test('legacy branch request is absent from menu permissions; direct PO remains available',()=>{
 const resources=lib.rolePermissionDefinitions.filter(r=>r.module==='Purchasing');
 const request=resources.find(r=>r.label==='Request Kebutuhan Cabang'),po=resources.find(r=>r.label==='Buat Purchase Order');
 assert.equal(request,undefined);assert.equal(po.baseCode,'m.purchase.ip');
	assert.deepEqual(po.permissions.map(p=>p.action),['view','create','update','delete','approve','map','print','export']);
	assert.equal(new Set(po.permissions.map(p=>p.code)).size,po.permissions.length);
});
for(const [permissions,branch,po] of [
 [['m.purchase.brc.create'],true,false], [['m.purchase.ip.create'],false,true],
 [['m.purchase.brc.view','m.purchase.ip.view'],false,false],
 [['purchase.branch-requests.create'],true,false], [['purchase.orders.create'],false,true], [['*'],true,true]
])test(`create capability stays independent: ${permissions}`,()=>{
 const auth={hasPermission:p=>permissions.includes('*')||permissions.includes(p)};
 assert.equal(lib.canCreatePurchase(auth,true),branch);assert.equal(lib.canCreatePurchase(auth),po);
});
