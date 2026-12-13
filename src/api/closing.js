import api from './axios';
const base='/api/finance/closing',data=r=>r.data.data;
export const closing={readiness:params=>api.get(base+'/readiness',{params}).then(data),list:params=>api.get(base,{params}).then(data),detail:id=>api.get(`${base}/${id}`).then(data),create:payload=>api.post(base,payload).then(data),
 action:(id,action,payload)=>api.post(`${base}/${id}/${action}`,payload).then(data),correction:(id,payload)=>api.post(`${base}/${id}/corrections`,payload).then(data),
 correctionAction:(id,action,payload={})=>api.post(`${base}/corrections/${id}/${action}`,payload).then(data),item:(id,payload)=>api.post(`${base}/correction-items/${id}`,payload).then(data),
 report:(id,revision)=>api.get(`${base}/${id}/versions/${revision}`,{responseType:'blob',params:{format:'csv'}})};
