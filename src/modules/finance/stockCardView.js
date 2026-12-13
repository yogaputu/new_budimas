import { escapePrintHtml as escape } from '../../utils/printTemplates.js';
import { reportDate } from '../../utils/financialReportPrint.js';

export const stockQuantityColumns = [
  ['opening_qty', 'Saldo Awal'], ['beli', 'Pembelian (+)'], ['rbeli', 'Retur Pembelian (−)'],
  ['jual', 'Penjualan (−)'], ['rjual', 'Retur Penjualan (+)'], ['mutasi', 'Mutasi Gudang (−/+)'],
  ['adj', 'Penyesuaian (−/+)'], ['closing_qty', 'Saldo Akhir']
];
export const stockRecapColumns = [
  ['opening_qty', 'Saldo Awal'], ['opening_value', 'Nilai Saldo Awal'],
  ...stockQuantityColumns.slice(1, -1), ['closing_qty', 'Saldo Akhir'], ['closing_value', 'Nilai Saldo Akhir']
];
export const stockNumber = value => value == null ? '—' : Number(value).toLocaleString('id-ID', { maximumFractionDigits: 2 });
export const stockMoney = value => value == null ? 'Belum terpetakan' : 'Rp ' + stockNumber(value);
export const stockUnit = product => product?.uoms?.find(unit => Number(unit.faktor_konversi) === 1)?.nama || 'PCS';
export function stockTotals(rows) {
  const keys = new Set(['opening_qty', 'opening_value', 'closing_qty', 'closing_value', 'qty_in', 'qty_out', ...stockQuantityColumns.map(([key]) => key)]);
  return rows.reduce((total, row) => {
    for (const key of keys) total[key] = (total[key] || 0) + Number(row[key] || 0);
    return total;
  }, Object.fromEntries([...keys].map(key => [key, 0])));
}
export function stockGroups(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.id_perusahaan}:${row.id_principal}`;
    if (!groups.has(key)) groups.set(key, { key, perusahaan: row.perusahaan, principal: row.principal, rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()].map(group => ({ ...group, total: stockTotals(group.rows) }));
}
export function batchMovements(rows, batch) {
  let qty = batch.opening_qty, value = batch.opening_value;
  return rows.filter(row => row.batch_key === batch.batch_key).map(row => {
    qty = qty == null ? null : qty + Number(row.balance_delta_qty ?? (Number(row.stok_masuk) - Number(row.stok_keluar)));
    value = value == null ? null : value + Number(row.balance_delta_value ?? (Number(row.nilai_masuk) - Number(row.nilai_hpp_keluar)));
    return { ...row, saldo_qty: qty, saldo_nilai: value };
  });
}
export function stockRecapExport(rows) {
  const columns = ['Perusahaan', 'Principal', 'Cabang', 'SKU', 'Produk', 'Satuan Dasar', ...stockRecapColumns.map(([key, label]) => label + (key.endsWith('_value') ? ' (Rp)' : ' (satuan dasar)'))];
  const values = [];
  for (const group of stockGroups(rows)) {
    for (const row of group.rows) values.push([row.perusahaan, row.principal, row.cabang, row.kode_sku, row.produk, stockUnit(row), ...stockRecapColumns.map(([key]) => Number(row[key] || 0))]);
    values.push([group.perusahaan, group.principal, '', '', 'Subtotal Principal', '', ...stockRecapColumns.map(([key]) => Number(group.total[key] || 0))]);
  }
  const total = stockTotals(rows);
  values.push(['', '', '', '', 'Total Persediaan', '', ...stockRecapColumns.map(([key]) => Number(total[key] || 0))]);
  return { columns, values };
}
export function stockPrintHtml(title, context, columns, values) {
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escape(title)}</title><style>
    @page{size:A3 landscape;margin:12mm}body{font:11px Arial;color:#172033}h1{font-size:20px}header{text-align:center;margin-bottom:18px}table{width:100%;border-collapse:collapse}th,td{padding:7px;border-bottom:1px solid #ddd;text-align:left;vertical-align:top}th{background:#f1f5f9}td.number{text-align:right;font-variant-numeric:tabular-nums}thead{display:table-header-group}tr{break-inside:avoid}.total{font-weight:bold;background:#f1f5f9}.toolbar{margin-bottom:16px}@media print{.toolbar{display:none}}</style></head><body>
    <div class="toolbar"><button onclick="window.print()">Cetak langsung</button></div><header><strong>${escape(context.company)}</strong><p>${escape(context.address || '')}</p><h1>${escape(title)}</h1><p>${escape(context.branch)} · ${escape(reportDate(context.from))} – ${escape(reportDate(context.to))}</p><p>Dasar nilai: ${escape(context.method)} · Kuantitas mengikuti satuan dasar master produk</p></header>
    <table><thead><tr>${columns.map(label => `<th>${escape(label)}</th>`).join('')}</tr></thead><tbody>${values.map(row => `<tr${row.includes('Total Persediaan') || row.includes('Subtotal Principal') ? ' class="total"' : ''}>${row.map(value => `<td${typeof value === 'number' ? ' class="number"' : ''}>${escape(typeof value === 'number' ? stockNumber(value) : value ?? 'Belum terpetakan')}</td>`).join('')}</tr>`).join('')}</tbody></table><p>Dicetak oleh ${escape(context.operator)} · ${escape(context.printedAt)}</p></body></html>`;
}

export function stockMovementLabel(row) {
  if (row.boundary) return '—';
  const names = {purchase_receipt:'Pembelian',principal_return:'Retur Pembelian',purchase_return:'Retur Pembelian',
    sales_loading_fifo:'Penjualan SO',sales_delivery:'Penjualan SO',sales_return_fifo:'Retur Penjualan',sales_return:'Retur Penjualan',
    canvas_pick_fifo:'Barang ke Canvas',canvas_return_fifo:'Retur Canvas ke Gudang',canvas_customer_return_fifo:'Retur Penjualan Canvas',sales_canvas_order:'Penjualan Canvas',canvas_order_out:'Penjualan Canvas',canvas_request_in:'Barang Diterima Canvas',canvas_request_out:'Barang ke Canvas',canvas_return_to_quarantine:'Retur Canvas ke Karantina',
    stock_transfer_in:'Mutasi Gudang Masuk',stock_transfer_out:'Mutasi Gudang Keluar',principal_replacement:'Barang Pengganti Principal',
    principal_destruction:'Pemusnahan Barang',stock_opname_adjustment:'Penyesuaian Stok Opname',
    stock_opname_escalation_adjustment:'Penyesuaian Eskalasi Opname',stock_opname_bad_adjustment:'Penyesuaian Barang BAD'};
  return names[row.source_type] || 'Mutasi Persediaan';
}
