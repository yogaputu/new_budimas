export function qcPalletPayload(rows,good) {
  if(!Number.isSafeInteger(good)||good<0)throw new Error('GOOD harus PCS bulat minimal 0.');
  if(good===0)return [];
  if(!Array.isArray(rows)||!rows.length)throw new Error('Isi pembagian GOOD per pallet tujuan fisik.');
  const seen=new Set();
  const result=rows.map(row=>{
    const id=Number(row.pallet_id),qty=Number(row.qty_pcs);
    if(typeof row.pallet_id==='boolean'||!Number.isSafeInteger(id)||id<=0)throw new Error('Pilih pallet tujuan fisik untuk setiap pembagian GOOD.');
    if(typeof row.qty_pcs==='boolean'||!Number.isSafeInteger(qty)||qty<=0)throw new Error('Jumlah GOOD tiap pallet harus PCS bulat lebih dari 0.');
    if(seen.has(id))throw new Error('Pallet tujuan tidak boleh duplikat.');
    seen.add(id);const item={pallet_id:id,qty_pcs:qty};
    if(row.weight_kg!==undefined&&row.weight_kg!==null&&row.weight_kg!==''){
      if(!/^\d+(\.\d{1,3})?$/.test(String(row.weight_kg))||Number(row.weight_kg)<=0||Number(row.weight_kg)>1000000000)throw new Error('Berat GOOD harus kg positif, maksimal 3 angka desimal.');
      item.weight_kg=Number(row.weight_kg);
    }
    return item;
  });
  if(result.reduce((n,row)=>n+row.qty_pcs,0)!==good)throw new Error(`Total pembagian pallet harus sama dengan GOOD QC ${good} PCS.`);
  return result;
}
