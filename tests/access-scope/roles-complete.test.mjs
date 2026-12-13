import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {createSSRApp} from 'vue';
import {renderToString} from '@vue/server-renderer';
import {createPinia,setActivePinia} from 'pinia';
import {createRouter,createMemoryHistory} from 'vue-router';
import fs from 'node:fs';
const server=await createServer({server:{middlewareMode:true}});
const cases=[
 ['sales-order/pages/SalesOrderListPage.vue','canPrintInvoice','m.distribusi.os.print'],
 ['sales-order/pages/SalesInvoiceListPage.vue','canPrintInvoice','m.distribusi.iv.print'],
 ['distribution/pages/InvoiceDetailPage.vue','canPrintInvoice','m.distribusi.fk.print'],
 ...['approve','update','print'].map(action=>['sales-order/pages/SalesReturListPage.vue','may','m.distribusi.tr.'+action]),
 ...['create','update','delete'].map(action=>['promo/pages/UnifiedPromoPage.vue','may','m.promo.pa.'+action]),
 ['promo/pages/PromoClaimCreatePage.vue','may','m.promo.jk.create'],
 ['promo/pages/PromoKasbonCreatePage.vue','may','m.promo.ak.create'],
 ...['create','update','delete'].map(action=>['promo/pages/PromoClaimCategoriesPage.vue','may','m.promo.jk.'+action]),
 ...['create','update','delete','print'].map(action=>['finance/pages/LphPage.vue','may','m.finance.lp.'+action]),
 ...['create','update'].map(action=>['finance/pages/AccountingTransactionPage.vue','may','m.finance.it.'+action]),
 ['finance/pages/CashierExpensePage.vue','canApproveExpense','m.finance.pk.approve'],
 ['finance/pages/CashierExpensePage.vue','canCreateCashierExpense','m.finance.pk.create'],
 ['finance/pages/CustomerAdvancePage.vue','canApprove','m.finance.um.approve'],
 ['finance/pages/CustomerAdvancePage.vue','canUse','m.finance.um.update'],
 ['purchase/pages/PurchaseOrderConfirmationPage.vue','canProcessPurchaseAction','m.purchase.ko.approve'],
 ['purchase/pages/PurchaseConfirmationPage.vue','canProcessPurchaseAction','m.purchase.kp.approve'],
 ['promo/pages/PromoClaimsPage.vue','isSupervisorOrAdmin','m.promo.ap.approve'],
 ...['CanvasRequestsPage','CanvasOrdersPage','CanvasPaymentsPage','CanvasReturnsPage'].map((p,i)=>[`sales-canvas/pages/${p}.vue`,'canMenuAction',`m.sales-canvas.${['cr','co','tc','rt'][i]}.create`])
];
let checks=0;
try{
 const {useAuthStore}=await server.ssrLoadModule('/src/app/stores/auth.js');
 for(const [path,key,grant] of cases){
  const pinia=createPinia();setActivePinia(pinia);const auth=useAuthStore(pinia);
  auth.user={id:1164,nama_jabatan:'Jabatan Baru',id_cabang:5,id_cabang_list:'5,7',id_perusahaan:1,id_perusahaan_list:'1,2'};auth.permissions=[grant];
  const router=createRouter({history:createMemoryHistory(),routes:[{path:'/',component:{render:()=>null}}]});await router.push('/');await router.isReady();
  const component=(await server.ssrLoadModule('/src/modules/'+path)).default;let state;
  const app=createSSRApp({setup(){state=component.setup({}, {expose(){}});return()=>null}});app.use(pinia);app.use(router);app.config.warnHandler=()=>{};await renderToString(app);
  const allowed=()=>typeof state[key]==='function'?state[key](grant.split('.').at(-1)):state[key].value;
  for(const label of ['Jabatan Baru','Kasir','Gudang','Sales Supervisor','IT Admin']){
   auth.user.nama_jabatan=label;auth.permissions=[grant];assert.equal(allowed(),true,path+' '+label);
   auth.permissions=[grant.replace(/\.[^.]+$/,'.view')];assert.equal(allowed(),false,path+' view-only');checks+=2;
  }
 }
 const promo=await server.ssrLoadModule('/src/modules/promo/utils/promoScope.js');
 const scope=await server.ssrLoadModule('/src/utils/businessFilterScope.js');
 const auth={permissions:['m.promo.ap.view'],user:{id_cabang:5,id_cabang_list:'5,7',id_perusahaan:1,id_perusahaan_list:'1,2'}};
 const branches=[{id:5,nama:'Solo'},{id:7,nama:'Klaten'},{id:99,nama:'Other'}];
 assert.deepEqual(promo.getPromoBranchOptions(branches,auth).map(x=>x.value),['5','7']);
 assert.equal(promo.canAccessAllPromoBranches(auth),true);
 assert.deepEqual(promo.getPromoCompanyOptions([{id:1},{id:2},{id:3}],branches,5,auth).map(x=>x.value),['1','2']);
 assert.equal(scope.isBranchScopeLocked({...auth,user:{id_cabang:5}}),true);
 console.log('PASS',checks,'role-independent component action checks + multi-scope Promo options');
} finally{await server.close()}
