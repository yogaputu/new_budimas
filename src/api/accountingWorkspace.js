import api from './axios';
const base='/api/purchase/principal-claims/accounting-workspace/manual',data=r=>r.data.data;
export const manualJournal={
  list:params=>api.get(base,{params}).then(data),options:params=>api.get(base+'/options',{params}).then(data),
  detail:id=>api.get(`${base}/${id}`).then(data),create:p=>api.post(base,p).then(data),
  update:(id,p)=>api.put(`${base}/${id}`,p).then(data),submit:(id,p)=>api.post(`${base}/${id}/submit`,p).then(data),
  decide:(id,p)=>api.post(`${base}/${id}/decision`,p).then(data),reverse:(id,p)=>api.post(`${base}/${id}/reverse`,p).then(data),
  proof:id=>api.get(`${base}/${id}/proof`,{responseType:'blob'})
};
