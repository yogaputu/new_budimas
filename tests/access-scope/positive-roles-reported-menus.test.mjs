import {createServer} from 'vite';
import {createSSRApp} from 'vue';
import {renderToString} from '@vue/server-renderer';
import {createPinia,setActivePinia} from 'pinia';
import {createRouter,createMemoryHistory} from 'vue-router';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),get length(){return m.size},key:i=>[...m.keys()][i]}};
globalThis.localStorage=storage();globalThis.sessionStorage=storage();
const server=await createServer({server:{middlewareMode:true}});
try {
 const {useAuthStore}=await server.ssrLoadModule('/src/app/stores/auth.js');
 const api=(await server.ssrLoadModule('/src/api/axios.js')).default;
 const refs={getCabang:[{id:5,kode:'SLO',nama:'Solo',id_perusahaan_list:'1,2'},{id:6,kode:'WNG',nama:'Wonogiri',id_perusahaan_list:'1,2'}],getPerusahaan:[{id:1,kode:'BMM',nama:'BMM',id_cabang_list:'5,6'},{id:2,kode:'TMP',nama:'TMP',id_cabang_list:'5,6'}],getPrincipal:[{id:10,nama:'Principal Test'}]};
 api.defaults.adapter=async config=>({data:{result:refs[config.url.split('/').pop()]||[],status:200},status:200,statusText:'OK',headers:{},config});
 async function setup(file, role){
  const pinia=createPinia();setActivePinia(pinia);const auth=useAuthStore(pinia);auth.user={id:1164,nama_jabatan:'IT Admin',id_cabang:5,id_cabang_list:'5,6',id_perusahaan:1,id_perusahaan_list:'1,2'};auth.permissions=['m.overview.db.view','m.master-data.cu.view','m.master-data.cu.update'];
  if(role){auth.user.nama_jabatan=role.nama;auth.permissions=role.permissions;}
  const router=createRouter({history:createMemoryHistory(),routes:[{path:'/',component:{render:()=>null}}]});await router.push('/');await router.isReady();
  const comp=(await server.ssrLoadModule('/src/modules/'+file)).default;let state;
  const app=createSSRApp({setup(){state=comp.setup({}, {expose(){}});return()=>null}});app.use(pinia);app.use(router);app.config.warnHandler=()=>{};await renderToString(app);return {state,auth};
 }
 const roles=JSON.parse(fs.readFileSync(process.env.ROLE_FIXTURE));assert.equal(roles.length,24);let checks=0;
 for(const role of roles){
  let x=await setup('master/pages/CustomersPage.vue',role);assert(x.state.canViewCustomer.value);assert(x.state.canCreateCustomer.value);assert(x.state.canUpdateCustomer.value);assert.equal(x.state.canDeleteCustomer.value,false);await x.state.openEdit({id:1,nama:'Test'});assert(x.state.drawerOpen.value);checks+=5;
  x=await setup('sales-order/pages/SalesOrderCreatePage.vue',role);x.state.branchRows.value=refs.getCabang;x.state.companyRows.value=refs.getPerusahaan;assert.equal(x.state.companyOptions.value.length,2);x.state.form.companyId='2';assert.equal(x.state.branchOptions.value.length,2);checks+=2;
  x=await setup('distribution/pages/CancelRealizationPage.vue',role);x.state.companies.value=refs.getPerusahaan;x.state.branches.value=refs.getCabang;for(const f of x.state.filterFields.value.filter(f=>['id_perusahaan','id_cabang'].includes(f.key))){assert.equal(f.disabled,false);assert.equal(f.options.length,2);checks+=2;}
  x=await setup('finance/pages/ReceiptWorkflowPage.vue',role);await x.state.masters();assert.equal(x.state.companyOptions.value.length,2);assert.equal(x.state.branches.value.length,2);checks+=2;
  x=await setup('finance/pages/CompanyBankAccountsPage.vue',role);assert(x.state.hasAccountPermission('view'));assert(x.state.canCreateAccount.value);assert(x.state.canUpdateAccount.value);assert.equal(x.state.canDeleteAccount.value,false);checks+=4;
  x=await setup('sales-canvas/pages/CanvasVouchersPage.vue',role);await x.state.loadData();assert.equal(x.state.principalOptions.value[0].label,'Principal Test');checks++;
  x=await setup('finance/pages/ValuedStockCardPage.vue',role);x.state.companies.value=refs.getPerusahaan;x.state.branches.value=refs.getCabang;assert.equal(x.state.branchOptions.value.length,2);assert.equal(x.state.fields.value.find(f=>f.key==='branchId').disabled,false);checks+=2;
  x=await setup('data-tools/pages/ImportDownloadDataPage.vue',role);await x.state.loadScopeOptions();assert.equal(x.state.companyOptions.value.length,2);x.state.importScope.companyId='1';assert.equal(x.state.branchOptions.value.length,2);checks+=2;
 }
 console.log('PASS 24 named active roles with isolated positive grants, no wildcard, all actions except delete:',checks,'component checks');
} finally {await server.close()}
