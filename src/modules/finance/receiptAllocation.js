// Integer cents keep form previews consistent with the Decimal-based API.
export function cents(value) {
  const text = String(value ?? '0');
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return 0;
  const [whole, fraction = ''] = text.split('.');
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(result) ? result : 0;
}
export function claimsFor(invoiceId, claims = []) {
  const result = { CASH:0, TRANSFER:0, GIRO:0 };
  for (const c of claims) if (String(c.id_faktur) === String(invoiceId) && c.method in result) result[c.method] += cents(c.amount);
  return result;
}
export function sourceMatchesInvoice(source, invoice, lph) {
  return Number(source.remaining)>0 && source.approval==='APPROVED' && source.giro_status!=='BOUNCED' && source.transaction_type!=='CREDIT' &&
    String(source.id_perusahaan)===String(lph?.id_perusahaan) &&
    String(source.id_cabang)===String(lph?.id_cabang) &&
    (!['GIRO','ADVANCE','RETURN'].includes(source.kind) || !!source.id_customer) &&
    (!source.id_customer || String(source.id_customer)===String(invoice.id_customer)) &&
    (source.kind!=='CASH' || !source.id_sales || String(source.id_sales)===String(lph?.id_sales));
}
export function initialAllocationAmount(invoice, source, invoices, funds, claims) {
  return Math.min(allocationLimit(invoice, source, invoices, funds, claims), remainingAfterChoices(invoice));
}
export function allocationLimit(invoice, source, invoices, funds, claims) {
  let available = cents(source.remaining);
  for (const row of invoices.filter(i => i.selected)) for (const allocation of row.sources || []) {
    const sameSource = String(allocation.id_source) === String(source.id);
    const sameInvoice = String(row.id) === String(invoice.id);
    if (sameSource && !sameInvoice) available -= cents(allocation.amount);
  }
  // Claims are reconciliation information, not a cap on approved deposits.
  return Math.max(0, available) / 100;
}
export function remainingAfterChoices(invoice) {
  const used = [...(invoice.sources || []), ...(invoice.fees || [])].reduce((n,a) => n + cents(a.amount),cents(invoice.legacy_fee?.amount));
  return Math.max(0,cents(invoice.remaining)-used) / 100;
}
export function receiptPayload(form) {
  return { id_lph:form.id_lph, ...(form.direct_invoice_id ? {direct_invoice_id:form.direct_invoice_id} : {}), number:form.number, receipt_date:form.receipt_date,
    client_key:form.client_key, edit_id:form.edit_id,
    invoices:(form.invoices || []).filter(i => i.selected).map(i => ({ id_faktur:i.id,
      sources:i.sources.map(a => ({ id_source:a.id_source, amount:a.amount })),
      fees:i.fees.map(f => ({ id_fee_type:f.id_fee_type, amount:f.amount })),
      ...(i.legacy_fee ? {fee:i.legacy_fee.amount,fee_name:i.legacy_fee.name} : {}),
      excess_treatment:i.excess_treatment })) };
}

// Field-specific validation instead of sending an opaque "ID tidak valid".
export function receiptFormError(form) {
  const valid = value => /^\d+$/.test(String(value ?? '')) && Number(value)>0 && Number(value)<2147483648;
  if (!valid(form.id_lph) && !valid(form.direct_invoice_id)) return 'Pilih LPH Dikembalikan atau Faktur Tunai.';
  if (form.edit_id && !valid(form.edit_id)) return 'Nomor identitas kuitansi edit tidak valid. Tutup formulir lalu buka Edit Ulang kembali.';
  const selected=(form.invoices || []).filter(i=>i.selected);
  if (!selected.length) return 'Pilih faktur yang akan dibayar.';
  for (const invoice of selected) {
    const name=invoice.no_faktur || invoice.id || 'terpilih';
    if (!valid(invoice.id)) return `Faktur ${name} tidak valid. Muat ulang LPH.`;
    if ((invoice.sources || []).some(s=>!valid(s.id_source))) return `Sumber dana faktur ${name} belum siap. Pilih ulang sumber dana/CN.`;
    if ((invoice.fees || []).some(f=>!valid(f.id_fee_type))) return `Pilih jenis biaya pada setiap baris Biaya Lain faktur ${name}, atau hapus baris yang tidak digunakan.`;
  }
  return '';
}
export function workflowDate(value) {
  if (!value) return '';
  const text=String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0,10);
  const parsed=new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0,10);
}
