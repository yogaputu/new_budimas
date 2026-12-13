export function previousRange(from,to) {
  const start=new Date(from+'T00:00:00Z'),end=new Date(to+'T00:00:00Z');
  if(!Number.isFinite(+start)||!Number.isFinite(+end)||start>end)throw new Error('Rentang tanggal laporan tidak valid.');
  const days=Math.round((end-start)/86400000)+1,previousEnd=new Date(+start-86400000),previousStart=new Date(+previousEnd-(days-1)*86400000);
  return {from:previousStart.toISOString().slice(0,10),to:previousEnd.toISOString().slice(0,10)};
}
export function comparisonSections(current,previous,definitions) {
  return definitions.map(section=>{
    const rows=new Map();
    for(const [source,column] of [[current?.sections?.[section.key]||[],'current'],[previous?.sections?.[section.key]||[],'previous']])for(const r of source){
      const key=[r.id_perusahaan||'',r.id_coa||r.nomor_akun||r.nama_akun].join(':');
      const row=rows.get(key)||{...r,previous:0,current:0,depth:0};row[column]+=Number(r.amount||0);rows.set(key,row);
    }
    const identity=r=>[r.id_perusahaan||'',r.id_coa].join(':');
    const actual=[...rows.values()];
    for(const r of actual){
      if(!r.parent_id||String(r.parent_id)===String(r.id_coa))continue;
      const key=[r.id_perusahaan||'',r.parent_id].join(':');
      if(!rows.has(key))rows.set(key,{id_coa:r.parent_id,id_perusahaan:r.id_perusahaan,nomor_akun:r.parent_nomor_akun,nama_akun:r.parent_nama_akun||'Subtotal',previous:0,current:0,depth:0});
    }
    const children=new Map();
    for(const r of rows.values()){
      const parent=[r.id_perusahaan||'',r.parent_id].join(':');
      if(r.parent_id&&parent!==identity(r)&&rows.has(parent)){if(!children.has(parent))children.set(parent,[]);children.get(parent).push(identity(r));}
    }
    const memo=new Map();
    function total(key,path=[]){
      if(path.includes(key))return {previous:0,current:0};
      if(memo.has(key))return memo.get(key);
      const r=rows.get(key),value={previous:r.previous,current:r.current};
      for(const c of children.get(key)||[]){const t=total(c,[...path,key]);value.previous+=t.previous;value.current+=t.current;}
      memo.set(key,value);return value;
    }
    for(const [key,r] of rows){const t=total(key);Object.assign(r,t,{is_parent:!!children.get(key)?.length});}
    const result=[],seen=new Set();
    const sorted=keys=>keys.sort((a,b)=>String(rows.get(a).nomor_akun||'').localeCompare(String(rows.get(b).nomor_akun||''),undefined,{numeric:true}));
    function flatten(key,depth){if(seen.has(key))return;seen.add(key);const r=rows.get(key);result.push({...r,depth});for(const c of sorted(children.get(key)||[]))flatten(c,depth+1);}
    const roots=[...rows].filter(([key,r])=>!r.parent_id||String(r.parent_id)===String(r.id_coa)||!rows.has([r.id_perusahaan||'',r.parent_id].join(':'))).map(([k])=>k);
    for(const key of sorted(roots))flatten(key,0);
    for(const key of rows.keys())if(!seen.has(key))flatten(key,0);
    return {...section,rows:result,previous:Number(previous?.summary?.[section.summaryKey]||0),current:Number(current?.summary?.[section.summaryKey]||0)};
  });
}
