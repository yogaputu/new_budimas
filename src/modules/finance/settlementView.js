import { escapePrintHtml as e } from '../../utils/printTemplates.js';
export const settlementMoney=value=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:2}).format(Number(value || 0));
export function settlementPresentation(doc) {
 return doc.display_lines ? {...doc,lines:doc.display_lines,total_debit:doc.display_total_debit,
  total_kredit:doc.display_total_kredit,notice:doc.display_notice || doc.notice} : doc;
}
export function settlementHtml(value) {
 const doc=settlementPresentation(value);
 const m=settlementMoney;
 return `<h1>${doc.posting_mode==='RETURN_CLEARING_V1'?'Jurnal Pembayaran SO':'Rincian Pembayaran Lengkap'}</h1><p>${e(doc.number)} · Revisi ${e(doc.receipt_revision)} · ${e(doc.no_order)} · Faktur ${e(doc.no_faktur)}</p>
 <p>${e(doc.notice)}</p>${doc.display_warning?`<p>${e(doc.display_warning)}</p>`:''}${doc.reversal_journal_ids?.length?`<p>Riwayat dibatalkan/dibalik: ${doc.reversal_journal_ids.map(id=>`#${e(id)}`).join(', ')}. Bukan pelunasan aktif.</p>`:''}
 <table><thead><tr><th>Akun / Komponen</th><th>Jurnal Asal</th><th>Debit</th><th>Kredit</th></tr></thead><tbody>${(doc.lines || []).map(r=>`<tr><td>${e(r.kode_jurnal)} ${e(r.nama_akun)}${r.allocation_note?`<br>${e(r.allocation_note)}`:''}${r.reference?`<br>${e(r.reference)}`:''}</td><td>${(r.journal_ids || [r.journal_id]).map(id=>`#${e(id)}`).join(', ')} · ${e(r.origin_label)}</td><td>${e(m(r.debit))}</td><td>${e(m(r.kredit))}</td></tr>`).join('')}</tbody><tfoot><tr><th>Total rincian, bukan total jurnal baru</th><td></td><th>${e(m(doc.total_debit))}</th><th>${e(m(doc.total_kredit))}</th></tr></tfoot></table>
 <p>${doc.cn_only?'Pembayaran 100% CN: tidak ada jurnal pembayaran tambahan.':''} Tidak ada posting ulang. HPP/GIT tidak dimasukkan ke total pelunasan.</p>`;
}
