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
 async function setup(file){
  const pinia=createPinia();setActivePinia(pinia);const auth=useAuthStore(pinia);auth.user={id:1164,nama_jabatan:'IT Admin',id_cabang:5,id_cabang_list:'5,6',id_perusahaan:1,id_perusahaan_list:'1,2'};auth.permissions=['m.overview.db.view','m.master-data.cu.view','m.master-data.cu.update'];
  const router=createRouter({history:createMemoryHistory(),routes:[{path:'/',component:{render:()=>null}}]});await router.push('/');await router.isReady();
  const comp=(await server.ssrLoadModule('/src/modules/'+file)).default;let state;
  const app=createSSRApp({setup(){state=comp.setup({}, {expose(){}});return()=>null}});app.use(pinia);app.use(router);app.config.warnHandler=()=>{};await renderToString(app);return {state,auth};
 }
 let x=await setup('master/pages/CustomersPage.vue');
 const roles=JSON.parse(fs.readFileSync(process.env.ROLE_FIXTURE || 'tests/access-scope/fixtures/active-roles-20261124.json'));
 for(const role of roles){x.auth.permissions=role.permissions;for(const [key,action] of [['canViewCustomer','view'],['canCreateCustomer','create'],['canUpdateCustomer','update'],['canDeleteCustomer','delete']])assert.equal(x.state[key].value,role.permissions.includes('*')||role.permissions.includes('m.master-data.cu.'+action),role.nama+' '+action)}
 x.auth.permissions=['m.master-data.cu.view'];await x.state.openEdit({id:1,nama:'Test'});assert.equal(x.state.drawerOpen.value,true);assert.equal(x.state.canUpdateCustomer.value,false);
 x=await setup('sales-order/pages/SalesOrderCreatePage.vue');x.state.branchRows.value=refs.getCabang;x.state.companyRows.value=refs.getPerusahaan;assert.equal(x.state.companyOptions.value.length,2);x.state.form.companyId='2';assert.equal(x.state.branchOptions.value.length,2);
 x=await setup('distribution/pages/CancelRealizationPage.vue');x.state.companies.value=refs.getPerusahaan;x.state.branches.value=refs.getCabang;for(const f of x.state.filterFields.value.filter(f=>['id_perusahaan','id_cabang'].includes(f.key))){assert.equal(f.disabled,false);assert.equal(f.options.length,2)}
 x=await setup('finance/pages/ReceiptWorkflowPage.vue');await x.state.masters();assert.equal(x.state.companyOptions.value.length,2);assert.equal(x.state.branches.value.length,2);
 x=await setup('sales-canvas/pages/CanvasVouchersPage.vue');await x.state.loadData();assert.equal(x.state.principalOptions.value[0].label,'Principal Test');
 x=await setup('finance/pages/ValuedStockCardPage.vue');x.state.companies.value=refs.getPerusahaan;x.state.branches.value=refs.getCabang;assert.equal(x.state.branchOptions.value.length,2);assert.equal(x.state.fields.value.find(f=>f.key==='branchId').disabled,false);
 x=await setup('data-tools/pages/ImportDownloadDataPage.vue');const originalAdapter=api.defaults.adapter;api.defaults.adapter=config=>config.url.includes('/customer/paginate')?new Promise(()=>{}):originalAdapter(config);await x.state.loadScopeOptions();assert.equal(x.state.companyOptions.value.length,2);x.state.importScope.companyId='1';assert.equal(x.state.branchOptions.value.length,2);api.defaults.adapter=originalAdapter;
 const {navigationSections}=await server.ssrLoadModule('/src/shared/constants/navigation.js');
 const targets=['/master/customers','/sales-order/create','/distribution/cancel-realization','/sales-canvas/vouchers','/finance/company-bank-accounts','/finance/bank-input','/finance/giro-deposits','/finance/receipt-cancellation','/finance/valued-stock-card','/data-tools/import-download'];
 const navItems=navigationSections.flatMap(s=>s.items).filter(i=>targets.includes(i.to));assert.equal(navItems.length,10);
 const {getCompanyOptionsForScope,getBranchOptionsForCompany}=await server.ssrLoadModule('/src/utils/filterScope.js');
 let decisions=0;
 for(const role of roles){
  x.auth.user={...x.auth.user,nama_jabatan:role.nama};x.auth.permissions=role.permissions;
  for(const item of navItems){assert.equal(x.auth.hasMenuAccess(item),role.permissions.includes('*')||role.permissions.includes(item.menuPermission),role.nama+' '+item.to);decisions++}
  for(const scope of ['single','multi']){
   x.auth.user.id_cabang_list=scope==='single'?'5':'5,6';x.auth.user.id_perusahaan_list=scope==='single'?'1':'1,2';
   const expected=role.permissions.includes('*')||scope==='multi'?2:1;
   assert.equal(getCompanyOptionsForScope(refs.getPerusahaan,x.auth).length,expected,role.nama+' company '+scope);
   assert.equal(getBranchOptionsForCompany(refs.getCabang,x.auth,'1',false,refs.getPerusahaan).length,expected,role.nama+' branch '+scope);decisions+=2;
  }
 }
 console.log('PASS current role menu/scope decisions:',decisions,'roles:',roles.length);
 const agent=await server.ssrLoadModule('/src/utils/budimasPrintAgent.js');const session=await server.ssrLoadModule('/src/utils/session.js');agent.setAgentToken('test-token',true);session.clearAuthSession();globalThis.sessionStorage=storage();assert.equal(agent.getAgentToken(),'test-token');assert.equal(agent.isAgentTokenRemembered(),true);agent.clearAgentToken();
 console.log('PASS 29-role Customer actions, view-only detail, scoped multi-company/branch dropdowns, workflow references, empty-voucher principal options, printer persistence across logout/new session');
} finally {await server.close()}
