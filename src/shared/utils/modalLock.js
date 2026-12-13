const locks=new Set();
let original='';
export function setModalLock(key,open){
  if(typeof document==='undefined')return;
  if(open){if(!locks.size)original=document.body.style.overflow;locks.add(key);document.body.style.overflow='hidden';}
  else {if(!locks.has(key))return;locks.delete(key);if(!locks.size)document.body.style.overflow=original;}
}
