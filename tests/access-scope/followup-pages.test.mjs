import {createServer} from 'vite';
import {createSSRApp} from 'vue';
import {renderToString} from '@vue/server-renderer';
import {createPinia,setActivePinia} from 'pinia';
import {createRouter,createMemoryHistory} from 'vue-router';
import fs from 'node:fs';
const server=await createServer({server:{middlewareMode:true}});
const paths=JSON.parse(fs.readFileSync('tests/access-scope/followup-pages.json'));
const failures=[];
try{
 const {useAuthStore}=await server.ssrLoadModule('/src/app/stores/auth.js');
 for(const path of paths){
  try{
   const pinia=createPinia();setActivePinia(pinia);
   const auth=useAuthStore(pinia);auth.user={id:1164,username:'andabagas',nama_jabatan:'IT Admin',id_perusahaan:1,id_perusahaan_list:'1,2',id_cabang:5,id_cabang_list:'5,7,6,14'};auth.permissions=[];
   const router=createRouter({history:createMemoryHistory(),routes:[{path:'/',component:{render:()=>null}}]});await router.push('/');await router.isReady();
   const comp=(await server.ssrLoadModule('/'+path)).default;
   let state;
   const props=Object.fromEntries(Object.entries(comp.props||{}).map(([key,val])=>[key,typeof val.default==='function'?val.default():val.default]));
   const app=createSSRApp({setup(){state=comp.setup(props,{expose(){}});return()=>null}});app.use(pinia);app.use(router);app.config.warnHandler=()=>{};
   await renderToString(app);
   const branches=[{id:5,nama:'SOLO',id_perusahaan:2},{id:7,nama:'KLATEN',id_perusahaan:2},{id:6,nama:'WONOGIRI',id_perusahaan:1},{id:14,nama:'SALATIGA',id_perusahaan:1},{id:99,nama:'Other',id_perusahaan:1}];
   const companies=[{id:1,nama:'BMM',id_cabang_list:'6,14'},{id:2,nama:'TMP',id_cabang_list:'5,7'},{id:3,nama:'Other'}];
   for(const key of ['branchRows','branches'])if(state[key]?.__v_isRef)state[key].value=branches;
   for(const key of ['companyRows','companies'])if(state[key]?.__v_isRef)state[key].value=companies;
   for(const key of ['filters','form'])if(state[key])Object.assign(state[key],{companyId:'2',id_perusahaan:'2',branchId:'5',id_cabang:'5'});
   if(path.endsWith('/CanvasDepositsPage.vue')) {
     auth.permissions=['m.sales-canvas.sc.view'];
     if(state.canApprove.value || state.canSubmit.value)throw Error('View incorrectly enables deposit write');
     auth.permissions=['m.sales-canvas.sc.create'];
     if(!state.canSubmit.value || state.canApprove.value)throw Error('Create/approve separation failed');
     auth.permissions=['m.sales-canvas.sc.approve'];
     if(!state.canApprove.value || state.canSubmit.value)throw Error('Approve/create separation failed');
     auth.permissions=[];
   }
   if(path.endsWith('/BranchesPage.vue')) {
     state.rows.value=branches;
     const ids=state.scopedRows.value.map(row=>row.id);
     if(JSON.stringify(ids)!==JSON.stringify([5,7,6,14]))throw Error('Master branch scope incorrect '+ids);
   }
   if(path.endsWith('/UsersPage.vue')) {
     state.form.id_cabang=['99'];state.form.id_perusahaan=['2'];
     let rejected=false;try{state.buildPayload()}catch{rejected=true}
     if(!rejected)throw Error('Out-of-scope user change accepted');
     state.form.id_cabang=['5'];state.form.id_perusahaan=['2'];
     if(state.buildPayload().id_cabang_list!=='5')throw Error('Allowed branch payload incorrect');
   }
   const b=state.branchOptions?.value,c=state.companyOptions?.value;
   if(b?.some(x=>String(x.value)==='99'))throw Error('Unauthorized branch option 99');
   if(c?.some(x=>String(x.value)==='3'))throw Error('Unauthorized company option 3');
   if(b && !b.some(x=>String(x.value)==='5'))throw Error('Missing allowed branch 5');
   const fields=state.filterFields?.value;
   if(fields){for(const field of fields.filter(x=>['companyId','branchId'].includes(x.key)))if(field.disabled)throw Error('Still locked '+field.key)}
   for(const key of ['filters','form'])if(state[key])Object.assign(state[key],{companyId:'1',id_perusahaan:'1',branchId:'6',id_cabang:'6'});
   const switched=state.branchOptions?.value;
   if(switched && !switched.some(x=>String(x.value)==='6'))throw Error('Company switch lost allowed branch 6');
   if(switched?.some(x=>String(x.value)==='99'))throw Error('Company switch exposed branch 99');
   console.log('PASS',path.split('/').pop(),b?.length,c?.length);
  }catch(e){failures.push({path,error:e.message});console.log('FAIL',path,e.message)}
 }
}finally{await server.close()}
console.log(JSON.stringify({pages:paths.length,failures}));
if(failures.length)process.exitCode=1;
