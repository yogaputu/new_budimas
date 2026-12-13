import api from './axios';
export const getAgentBootstrap = () => api.get('/api/ai/bootstrap');
export const getAgentConversations = () => api.get('/api/ai/conversations');
export const createAgentConversation = payload => api.post('/api/ai/conversations',payload);
export const getAgentConversation = id => api.get(`/api/ai/conversations/${encodeURIComponent(id)}`);
export const cancelAgentConversation = id => api.post(`/api/ai/conversations/${encodeURIComponent(id)}/cancel`,{});
export async function sendAgentMessage(id,question,onEvent,signal) {
  let consumed=0,pending='';const events=[];
  function consume(full,done=false) {
    if(typeof full!=='string')return;
    pending+=full.slice(consumed);consumed=full.length;
    const lines=pending.split('\n');pending=lines.pop()||'';
    if(done&&pending.trim()){lines.push(pending);pending='';}
    for(const line of lines){if(!line.trim())continue;let item;try{item=JSON.parse(line);}catch{continue;}events.push(item);onEvent(item);}
  }
  let response;
  try {
    response=await api.post(`/api/ai/conversations/${encodeURIComponent(id)}/messages`,{question,stream:true},{
      timeout:150000,responseType:'text',signal,transformResponse:[value=>value],
      onDownloadProgress:event=>consume(event.event?.target?.responseText||event.event?.currentTarget?.responseText)
    });
  } catch(error) {
    if(typeof error?.response?.data==='string') {
      try { error.response.data=JSON.parse(error.response.data); } catch {}
    }
    throw error;
  }
  consume(response.data,true);
  if(!events.some(e=>e.type==='completed'||e.type==='failed'))throw new Error('Respons pencarian terputus. Muat ulang percakapan untuk memeriksa hasil.');
  return events;
}

export const getAuditBootstrap = () => api.get('/api/ai/audit/bootstrap');
export const getAuditJobs = () => api.get('/api/ai/audit/jobs');
export const createAuditJob = payload => api.post('/api/ai/audit/jobs',{...payload,client_key:payload.client_key||crypto.randomUUID()});
export const getAuditJob = id => api.get(`/api/ai/audit/jobs/${encodeURIComponent(id)}`);
export const cancelAuditJob = id => api.post(`/api/ai/audit/jobs/${encodeURIComponent(id)}/cancel`,{});
