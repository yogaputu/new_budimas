// Presentation only. Saved PO prices and immutable receipt snapshots are the
// sources; never read current product master prices or write financial values.
const value = input => input === null || input === undefined || input === '' || !Number.isFinite(Number(input)) ? null : Number(input);
const cents = input => Math.round((input + Number.EPSILON) * 100);
const sum = (rows, key) => rows.some(row => row[key] === null) ? null : rows.reduce((total, row) => total + cents(row[key]), 0) / 100;
const divide = (amount, pcs) => amount !== null && pcs > 0 ? amount / pcs : null;

export function purchaseOrderDetail(order = {}) {
  const products = (Array.isArray(order.detail) ? order.detail : []).map((item, index) => {
    const uoms = (Array.isArray(item.jumlah) ? item.jumlah : []).filter(q => Number(q.jumlah) > 0).map(q => {
      const quantity = value(q.jumlah), factor = value(q.uom_faktor_konversi), price = value(q.uom_harga_beli);
      return { ...q, quantity, factor, price, pcs: factor > 0 ? quantity * factor : null,
        gross: price === null ? null : cents(quantity * price) / 100 };
    });
    const gross = uoms.length ? sum(uoms, 'gross') : value(item.subtotal);
    const pcs = uoms.length ? sum(uoms, 'pcs') : value(item.total_order);
    const rate = value(item.ppn);
    return { ...item, key: String(item.id ?? index), uoms, gross, pcs,
      unitPrice: divide(gross, pcs), taxRate: rate === null ? null : rate * 100,
      tax: gross === null || rate === null ? null : cents(gross * rate) / 100 };
  });
  const financialDetail = order.financial_detail;
  const receipts = (Array.isArray(financialDetail?.receipts) ? financialDetail.receipts : []).map(receipt => {
    const saved = receipt.financials;
    const lines = (Array.isArray(saved?.lines) ? saved.lines : []).map(line => {
      const net = value(line.dpp_net), pcs = value(line.quantity_pcs);
      return { ...line, net, pcs, unitNet: divide(net, pcs),
        discountLabel: line.discount_type === 'PERCENT' ? `${line.discount_value}%` : null };
    });
    return { ...receipt, lines, saved: !!saved,
      total: saved ? value(saved.total) : value(receipt.total),
      discountLabel: saved?.discount_type === 'PERCENT' ? `${saved.discount_value}%` : null };
  });
  const finalized = receipts.filter(receipt => receipt.saved);
  const totals = key => sum(finalized.map(r => ({ amount: value(r.financials[key]) })), 'amount');
  const gross = sum(products, 'gross'), tax = sum(products, 'tax');
  return { products, receipts, receiptDataAvailable: financialDetail?.version === 1,
    order: { gross, tax, total: gross === null || tax === null ? null : (cents(gross) + cents(tax)) / 100,
      pcs: sum(products, 'pcs'), recordedTotal: value(order.total) },
    finalized: { count: finalized.length, pending: receipts.length - finalized.length,
      gross: totals('dpp_gross'), discount: totals('discount_total'), net: totals('dpp_net'),
      tax: totals('ppn'), otherCost: totals('other_cost'), total: totals('total') } };
}
