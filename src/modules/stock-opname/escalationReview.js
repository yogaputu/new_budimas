export function surplusKeepsPallets(lot) {
  return !!lot.unverified_surplus && (!lot.pallets.length ||
    (Number(lot.verified_good ?? lot.before) === Number(lot.before) &&
      Number(lot.verified_bad ?? 0) === 0 && Number(lot.pallet_total) === Number(lot.before)));
}

const targets = lot => lot.unverified_surplus
  ? { good: Number(lot.verified_good ?? lot.before), bad: Number(lot.verified_bad ?? 0) }
  : { good: Number(lot.good), bad: Number(lot.bad) };

// A server baseline is not a physical count until the reviewer confirms it.
export function createReviewLots(items) {
  if (!Array.isArray(items)) throw new Error('Rincian hasil WMS belum tersedia. Muat ulang terlebih dahulu.');
  return items.map(row => ({ ...row, pallets: (row.pallets || []).map(p => ({
    ...p, goodCorrection: '0', bad: targets(row).bad === 0 ? '0' : ''
  })) }));
}
function integer(value, signed = false) {
  if (typeof value === 'boolean' || value == null || !String(value).trim()) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && (signed || n >= 0) && Math.abs(n) <= 2147483647 ? n : null;
}
export function lotReview(lot) {
  if (surplusKeepsPallets(lot)) {
    const counts=lot.pallets.map(p=>({id:p.id,good:Number(p.qty_pcs),bad:0}));
    const good=counts.reduce((n,p)=>n+p.good,0),bad=0;
    return {counts,good,bad,valid:true,
      matches:good===Number(lot.verified_good??lot.before)&&bad===Number(lot.verified_bad??0),
      correction:Number(lot.verified_good??lot.before)-Number(lot.pallet_total),
      mappingGap:Number(lot.before)-Number(lot.pallet_total)};
  }
  const target = targets(lot);
  const counts = lot.pallets.map(p => {
    const base = integer(p.qty_pcs), delta = integer(p.goodCorrection, true);
    return { id:p.id, good:base == null || delta == null ? null : base + delta, bad:integer(p.bad) };
  });
  const valid = counts.every(p => p.good != null && p.good >= 0 && p.good <= 2147483647 && p.bad != null);
  const good = counts.reduce((n,p) => n + (p.good ?? 0),0), bad = counts.reduce((n,p) => n + (p.bad ?? 0),0);
  return {counts,good,bad,valid,matches:valid && good === target.good && bad === target.bad,
    correction:target.good-Number(lot.pallet_total),mappingGap:Number(lot.before)-Number(lot.pallet_total)};
}
export function escalationIssues({rows,counterRole,requiresAccount,note,confirmed,busy,error,status,summaryReady}) {
  if (busy) return ['Memuat rincian WMS dan pallet…'];
  if (error) return ['Rincian WMS/pallet belum siap. Muat ulang atau coba kembali.'];
  if (summaryReady === false) return ['Ringkasan hasil WMS belum tersedia. Muat ulang detail sebelum melanjutkan.'];
  if (status && status !== 'eskalasi') return ['Dokumen tidak lagi berstatus eskalasi. Muat ulang daftar; jangan diproses ulang.'];
  const issues=[];
  if (requiresAccount && !['EMPLOYEE_RECEIVABLE','INVENTORY_LOSS'].includes(counterRole)) issues.push('Pilih perlakuan selisih: Piutang Karyawan atau Kerugian Persediaan.');
  for (const lot of rows) {
    const label=`${lot.kode_barang} · ${String(lot.expired_date || 'tanpa expired').slice(0,10)}`;
    if (lot.stale) issues.push(`${label}: saldo berubah sejak hitung WMS. Hitung ulang terlebih dahulu.`);
    if (surplusKeepsPallets(lot)) continue;
    if (!lot.needs_confirmation) continue;
    const s=lotReview(lot);
    if (!s.valid) issues.push(`${label}: isi koreksi GOOD dalam PCS bulat dan BAD minimal 0; hasil GOOD tidak boleh negatif.`);
    else if (!s.matches) issues.push(`${label}: hasil pallet GOOD ${s.good} / BAD ${s.bad}; target ${lot.unverified_surplus ? 'terverifikasi' : 'WMS'} GOOD ${targets(lot).good} / BAD ${targets(lot).bad} PCS.`);
  }
  if (rows.some(r => r.unverified_surplus || (r.needs_confirmation && Number(r.before)!==Number(r.pallet_total))) && !String(note || '').trim()) issues.push('Isi catatan pemeriksaan untuk selisih pemetaan pallet atau surplus belum tervalidasi.');
  if (confirmed !== true) issues.push('Konfirmasikan bahwa hasil WMS, seluruh pallet terkait, dan penanganan selisih sudah diperiksa fisiknya.');
  return issues;
}
export function escalationPayload(state) {
  const issues=escalationIssues(state);
  if (issues.length) throw new Error(issues[0]);
  return state.rows.filter(r => r.needs_confirmation).map(r => ({
    id_produk:r.id_produk,kode_rak:r.kode_rak,batch_number:r.batch_number,
    expired_date:String(r.expired_date || '').slice(0,10),snapshot_key:r.snapshot_key,
    confirmed:true,unverified_surplus_confirmed:!!r.unverified_surplus,
    reconcile_pallet_total:Number(r.before)!==Number(r.pallet_total),
    note:String(state.note || '').trim(),
    counts:lotReview(r).counts
  }));
}
