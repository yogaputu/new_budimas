import test from 'node:test';
import assert from 'node:assert/strict';
import {isSupportingJournal,visibleJournals,journalDisplayDescription} from '../src/modules/finance/supportingJournals.js';
import {journalHtml} from '../src/utils/financialReportPrint.js';

test('only VAT source supporting journals and their reversals are classified',()=>{
  for(const prefix of ['sales:receipt-vat-source:','sales:cancel-vat-source:']) {
    for(const field of ['reference','finance_event_key','workflow_source']) assert(isSupportingJournal({[field]:prefix+'13:1:9'}));
    assert(isSupportingJournal({info_jurnal:[{sumber_dana:prefix+'13:1:9'},{sumber_dana:prefix+'13:1:9'}]}));
    assert(isSupportingJournal({lines:[{workflow_source:prefix+'13:1:9'}]}));
  }
  for(const ref of ['sales:receipt:13:1:9','sales:receipt-return:13:1:retur:8','sales:realization:9','sales:cancel-return:9:1','FUND:67']) {
    assert.equal(isSupportingJournal({reference:ref}),false);
  }
});

test('legacy generated captions work without broad matching of VAT accounts or descriptions',()=>{
  assert(isSupportingJournal({keterangan:'Reklasifikasi sumber PPN KW-13'}));
  assert(isSupportingJournal({keterangan:'Reversal reklasifikasi sumber PPN KW-13'}));
  assert.equal(isSupportingJournal({keterangan:'Pelunasan KW-13 · Reklasifikasi sumber terpisah menjaga saldo bruto; PPN retur/CN tetap pada jurnal retur.'}),false);
  assert.equal(isSupportingJournal({info_jurnal:[{nama_akun:'PPN Keluaran'}]}),false);
  assert.equal(isSupportingJournal({keterangan:'Reklasifikasi biaya operasional'}),false);
  assert.equal(isSupportingJournal({info_jurnal:[{sumber_dana:'sales:receipt-vat-source:13:1:9'},{sumber_dana:'sales:receipt:13:1:9'}]}),false);
  assert.equal(isSupportingJournal({info_jurnal:[]}),false);
});

test('visibility changes neither original rows nor any payment/return amounts',()=>{
  const payment=Object.freeze({id_jurnal:846,reference:'sales:receipt:13:1:9',info_jurnal:Object.freeze([
    Object.freeze({nama_akun:'PPN Keluaran',debit:95590,kredit:0})])});
  const returned=Object.freeze({id_jurnal:845,reference:'sales:receipt-return:13:1:retur:8'});
  const supporting=Object.freeze({id_jurnal:847,reference:'sales:receipt-vat-source:13:1:9'});
  const rows=Object.freeze([payment,returned,supporting]),before=JSON.stringify(rows);
  assert.deepEqual(visibleJournals(rows).map(r=>r.id_jurnal),[846,845]);
  assert.deepEqual(visibleJournals(rows,true).map(r=>r.id_jurnal),[846,845,847]);
  assert.equal(JSON.stringify(rows),before);
  assert.equal(visibleJournals(rows)[0],payment);
});

test('operational caption strips only the known explanation, retaining all VAT/DPP figures',()=>{
  const original='Sumber bruto Rp130.740 = debit sumber neto Rp123.040 + debit PPN Rp7.700. Reklasifikasi sumber terpisah menjaga saldo bruto; PPN retur/CN tetap pada jurnal retur.';
  const shown=journalDisplayDescription(original);
  assert(!shown.includes('Reklasifikasi'));
  for(const figure of ['Rp130.740','Rp123.040','Rp7.700']) assert(shown.includes(figure));
  assert.equal(journalDisplayDescription(original,true),original);
  const structured={note:'Retur Jual'};assert.equal(journalDisplayDescription(structured),structured);
});

test('operational and audit prints use the same visibility and clearly label their scope',()=>{
  const rows=[{id_jurnal:846,reference:'sales:receipt:13:1:9',info_jurnal:[{nama_akun:'PPN Keluaran',debit:7700,kredit:7700}]},
    {id_jurnal:847,reference:'sales:receipt-vat-source:13:1:9',keterangan:'Reklasifikasi sumber PPN',info_jurnal:[{debit:7700,kredit:7700}]}];
  const operational=journalHtml({journalViewNote:'Tampilan operasional; buku besar tetap lengkap.'},visibleJournals(rows));
  assert(operational.includes('Jurnal #846'));assert(!operational.includes('Jurnal #847'));
  assert(operational.includes('PPN Keluaran'));assert(operational.includes('Tampilan operasional; buku besar tetap lengkap.'));
  const audit=journalHtml({journalViewNote:'Tampilan audit'},visibleJournals(rows,true));
  assert(audit.includes('Jurnal #847'));assert(audit.includes('Tampilan audit'));
});
