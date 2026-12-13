import {createServer} from 'vite';
import {createSSRApp} from 'vue';
import {renderToString} from '@vue/server-renderer';
import {createPinia,setActivePinia} from 'pinia';
import {createRouter,createMemoryHistory} from 'vue-router';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const mappings=JSON.parse(fs.readFileSync('tests/access-scope/fixtures/page-actions-20261124.json'));
const roles=JSON.parse(fs.readFileSync('tests/access-scope/fixtures/active-roles-20261124.json'));
const server=await createServer({server:{middlewareMode:true}});let checks=0;
try {
 const {useAuthStore}=await server.ssrLoadModule('/src/app/stores/auth.js');
 for(const [file,[resource,actions]] of Object.entries(mappings)) {
  const pinia=createPinia();setActivePinia(pinia);const auth=useAuthStore(pinia);
  auth.user={id:1164,nama_jabatan:'IT Admin',id_cabang:5,id_perusahaan:1};auth.permissions=[];
  const router=createRouter({history:createMemoryHistory(),routes:[{path:'/',component:{render:()=>null}}]});await router.push('/');await router.isReady();
  const comp=(await server.ssrLoadModule('/src/modules/'+file)).default;
  let state;const app=createSSRApp({setup(){state=comp.setup({}, {expose(){}});return()=>null}});app.use(pinia);app.use(router);app.config.warnHandler=()=>{};await renderToString(app);
  for(const role of roles) {
   auth.user={...auth.user,nama_jabatan:role.nama};auth.permissions=role.permissions;
   for(const action of new Set(Object.values(actions))) {
    assert.equal(state.roleMay(action),role.permissions.includes('*')||role.permissions.includes(resource+'.'+action),file+' '+role.nama+' '+action);checks++;
   }
  }
  auth.user={id:1,nama_jabatan:''};auth.permissions=[];assert.equal(state.roleMay('create'),true,'legacy unchanged '+file);
 }
 console.log('PASS actual 29-role component decisions:',checks);
} finally {await server.close()}
