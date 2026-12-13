import api from './axios';
const base='/api/purchase/principal-claims/program-workflow';
const data=r=>r.data.data;
export const financeRevision={
  detailOptions:params=>api.get(`${base}/detail-options`,{params}).then(data),
  promoCandidates:params=>api.get(`${base}/promo-candidates`,{params}).then(data),
  promoBreakdown:p=>api.post(`${base}/promo-breakdown`,p).then(data),
  attachment:(kind,id,attachment)=>api.get(`${base}/${kind}/${id}/attachments/${attachment}`,{responseType:'blob'}),
  state:params=>api.get(`${base}/configuration`,{params}).then(data),
  options:params=>api.get(`${base}/options`,{params}).then(data),
  mapping:p=>api.put(`${base}/configuration/mapping`,p).then(data),
  setting:p=>api.put(`${base}/configuration/setting`,p).then(data),
  list:(kind,params)=>api.get(`${base}/${kind}`,{params}).then(data),
  document:(kind,id)=>api.get(`${base}/${kind}/${id}`).then(data),
  proof:(kind,id)=>api.get(`${base}/${kind}/${id}/proof`,{responseType:'blob'}),
  create:(kind,p)=>api.post(`${base}/${kind}`,p).then(data),
  decide:(kind,id,p)=>api.post(`${base}/${kind}/${id}/decision`,p).then(data),
  disburse:(id,p)=>api.post(`${base}/kasbon/${id}/disburse`,p).then(data),
  claimSources:params=>api.get(`${base}/claim-sources`,{params}).then(data),
  claim:p=>api.post(`${base}/claims`,p).then(data),
  settlement:id=>api.get(`${base}/claims/${id}/settlements`).then(data),
  settle:(id,p)=>api.post(`${base}/claims/${id}/settlements`,p).then(data),
  asset:id=>api.get(`${base}/assets/${id}`).then(data),
  sellAsset:(id,p)=>api.post(`${base}/assets/${id}/sale`,p).then(data),
  depreciateAsset:(id,p)=>api.post(`${base}/assets/${id}/depreciation`,p).then(data),
};
