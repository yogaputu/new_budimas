import {getAuthSession} from './session';
export function correctionContext(){
 try{const r=JSON.parse(sessionStorage.getItem('budimas_active_correction')||'null'),user=getAuthSession()?.user;
  if(r && Number(r.user_id)===Number(user?.id||user?.id_user) && Date.parse(r.expires_at)>Date.now())return r;
 }catch{}
 sessionStorage.removeItem('budimas_active_correction');return null;
}
export function clearCorrection(){sessionStorage.removeItem('budimas_active_correction');window.dispatchEvent(new Event('budimas-correction-change'));}
