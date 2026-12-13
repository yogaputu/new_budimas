// Presentation only. Never remove/rewrite ledger entries or source API data.
const supportingReference = value => /^sales:(?:receipt|cancel)-vat-source:/.test(String(value || '').trim());

export function isSupportingJournal(row = {}) {
  if ([row.reference, row.finance_event_key, row.workflow_source].some(supportingReference)) return true;
  const lines = Array.isArray(row.info_jurnal) ? row.info_jurnal : Array.isArray(row.lines) ? row.lines : [];
  if (lines.length && lines.every(line => supportingReference(line.workflow_source || line.sumber_dana))) return true;
  // Older list responses omit event keys; match only known generated captions,
  // not account names, arbitrary VAT references, or a payment mentioning them.
  return /^(?:Reklasifikasi sumber PPN\b|Reversal reklasifikasi sumber PPN\b)/i.test(String(row.keterangan || '').trim());
}

export function visibleJournals(rows = [], showSupporting = false) {
  return showSupporting ? [...rows] : rows.filter(row => !isSupportingJournal(row));
}

export function journalDisplayDescription(value, showSupporting = false) {
  if (showSupporting || typeof value !== 'string') return value;
  // Only remove the old generated supporting-journal explanation from the
  // operational caption. DPP/PPN figures and the stored caption stay intact.
  return value.replace('Reklasifikasi sumber terpisah menjaga saldo bruto; ', '');
}
