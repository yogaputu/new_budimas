import {createServer} from 'vite';
import {createSSRApp} from 'vue';
import {renderToString} from '@vue/server-renderer';
import {createPinia,setActivePinia} from 'pinia';
import assert from 'node:assert/strict';
const server=await createServer({server:{middlewareMode:true}});
try {
 const {useAuthStore}=await server.ssrLoadModule('/src/app/stores/auth.js');
 for(const [name,menu] of [['StockOpnameListPage','so'],['StockOpnameCreatePage','bo'],['StockOpnameEscalationPage','eo'],['StockReportPage','ls']]) {
  const pinia=createPinia();setActivePinia(pinia);const auth=useAuthStore(pinia);
  auth.user={id:1164,nama_jabatan:'IT Admin',id_cabang:5,id_perusahaan:1};auth.permissions=[];
  const comp=(await server.ssrLoadModule('/src/modules/stock-opname/pages/'+name+'.vue')).default;
  let state;const app=createSSRApp({setup(){state=comp.setup({}, {expose(){}});return()=>null}});app.use(pinia);app.config.warnHandler=()=>{};await renderToString(app);
  for(const action of ['create','update','delete','approve','export']) {
   auth.permissions=[];assert.equal(state.may(action),false,name+' empty '+action);
   auth.permissions=[`m.operasional.${menu}.view`];assert.equal(state.may(action),false,name+' view '+action);
   auth.permissions=[`m.operasional.${menu}.${action}`];assert.equal(state.may(action),true,name+' exact '+action);
   auth.permissions=['*'];assert.equal(state.may(action),true,name+' super '+action);
  }
 }
 console.log('PASS stock-opname action gates: empty/view/exact/super');
}finally{await server.close()}
