import { bindDirectPrint, createPrintSurface } from './directDocumentPrint.js';
export function escapePrintHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function formatPrintDate(value, fallback = '-') {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

export function formatPrintNumber(value, options = {}) {
  return Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: options.minimumFractionDigits ?? 2,
    maximumFractionDigits: options.maximumFractionDigits ?? 2
  });
}

export function reservePrintWindow(options = {}) {
  return createPrintSurface(options);
}

export function openPrintHtml(title, html, options = {}) {
  const win = options.printWindow || reservePrintWindow(options);
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  bindDirectPrint(win, options.kind || 'laporan');
  if (win.document.querySelector('[data-sales-document]')) {
    let paperMode = 'auto';
    try { paperMode = JSON.parse(localStorage.getItem('budimas.printer.invoice.v1') || '{}').paperMode || 'auto'; } catch { /* default */ }
    win.__beforeDirectPrint = () => prepareSalesPrintDocument(win, paperMode);
  }
  void win.print();
  return true;
}

export async function prepareSalesPrintDocument(win, mode = 'auto') {
  const doc = win.document;
  const sheet = doc.querySelector('[data-sales-document]');
  if (!sheet || win.closed) return null;
  doc.documentElement.dataset.salesPaperMode = ['a4-landscape', 'letter-landscape', 'half-letter'].includes(mode) ? mode : 'auto';
  function fit() {
    if (win.closed) return null;
    // Measure real wrapped content at the same width for both paper sizes.
    // A CSS-inch ruler avoids assumptions about zoom, device pixels or DPI.
    const ruler = doc.createElement('div');
    ruler.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:1in;height:1in';
    doc.body.appendChild(ruler);
    const inch = ruler.getBoundingClientRect().height || 96;
    ruler.remove();
    const contentHeight = Math.max(sheet.scrollHeight, sheet.getBoundingClientRect().height);
    const printableHalf = (5.5 - 12 / 25.4) * inch;
    const selectedMode = doc.documentElement.dataset.salesPaperMode;
    const paper = selectedMode === 'auto' ? (contentHeight <= printableHalf - 4 ? 'half-letter' : 'letter') : selectedMode;
    let rule = doc.getElementById('sales-paper-size');
    if (!rule) { rule = doc.createElement('style'); rule.id = 'sales-paper-size'; doc.head.appendChild(rule); }
    const pageSizes = {
      'a4-landscape': ['A4 landscape', 297 / 25.4, 210 / 25.4],
      'letter-landscape': ['Letter landscape', 11, 8.5],
      'half-letter': ['8.5in 5.5in', 8.5, 5.5],
      letter: ['Letter', 8.5, 11]
    };
    const [pageSize, widthInches, heightInches] = pageSizes[paper];
    rule.textContent = '@page { size: ' + pageSize + '; margin: 6mm; }';
    sheet.dataset.paperSize = paper;
    doc.documentElement.dataset.salesPaperSize = paper;
    return {paper, widthInches, heightInches, contentHeight};
  }
  if (doc.fonts?.ready) await doc.fonts.ready;
  if (win.closed) return null;
  await new Promise(resolve => { win.requestAnimationFrame(resolve); });
  const result = fit();
  if (!sheet.__salesPrintBound) { win.addEventListener('beforeprint',fit); sheet.__salesPrintBound=true; }
  return result;
}

function firstValue(row, keys = [], fallback = '') {
  const key = keys.find((item) => row?.[item] !== undefined && row?.[item] !== null && row?.[item] !== '');
  return key ? row[key] : fallback;
}

function formatQty(value) {
  const quantity = Number(value || 0);
  return Number.isFinite(quantity) ? quantity.toLocaleString('id-ID') : '0';
}

export function invoiceDiscountRate(row, tier, maximumFractionDigits = 6) {
  const alternate = {
    1: [row.v1r_persen],
    2: [row.v2r_persen, row.v2p_persen],
    3: [row.v3r_persen, row.v3p_persen]
  };
  const stored = row.import_discount_breakdown?.tiers?.find(item => Number(item.tier) === tier);
  const values = stored ? [stored.rate] : alternate[tier] || [];
  return values.map(Number).filter(value => Number.isFinite(value) && value > 0)
    .map(value => value.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits }))
    .join(' / ') || '0,00';
}

const discountNumber = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

export function invoiceDiscountDisplay(row, tier, { print = false } = {}) {
  const stored = row.import_discount_breakdown?.tiers?.find(entry => Number(entry.tier) === tier);
  const snapshot = row.product_manual_discount;
  const manual = (snapshot?.tiers || [snapshot]).find(entry => Number(entry?.tier) === tier);
  const legacyAmounts = {
    1: [row.v1r_diskon],
    2: [row.v2r_diskon, row.v2p_diskon],
    3: [row.v3r_diskon, row.v3p_diskon]
  };
  const legacy = (legacyAmounts[tier] || []).filter(value => value != null && value !== '' && Number.isFinite(Number(value)));
  const amount = stored?.amount ?? manual?.amount ?? (legacy.length ? legacy.reduce((sum, value) => sum + Number(value), 0) : null);
  const moneyLabel = amount == null ? '' : `Rp ${Number(amount).toLocaleString('id-ID', { maximumFractionDigits: 2 })}`;
  const percent = (value, precision) => value.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: precision });
  const manualOnly = manual && (stored?.amount == null || Math.abs(Number(stored.amount) - Number(manual.amount)) < 0.005);
  if (print) {
    const rate = manualOnly && manual.type === 'nominal'
      ? stored?.rate ?? (Number(snapshot.gross) > 0 ? 100 * Number(amount) / Number(snapshot.gross) : null)
      : manualOnly && manual.type === 'percent' ? manual.value : null;
    const rateLabel = rate == null ? invoiceDiscountRate(row, tier, 2) : discountNumber.format(Number(rate));
    return { label: `${rateLabel}%`, secondary: Number(amount) !== 0 ? formatPrintNumber(amount) : '' };
  }
  if (manualOnly && manual.type === 'nominal') {
    const rate = stored?.rate ?? (Number(snapshot.gross) > 0 ? 100 * Number(amount) / Number(snapshot.gross) : null);
    return { label: moneyLabel, secondary: rate == null ? '' : `${percent(Number(rate), 6)}%` };
  }
  const rate = manualOnly && manual.type === 'percent' ? percent(Number(manual.value), 4) : invoiceDiscountRate(row, tier);
  return { label: `${rate}%`, secondary: Number(amount) !== 0 ? moneyLabel : '' };
}

export function invoiceProductDiscount(row) {
  const discount = row.product_manual_discount;
  if (!discount || Number(discount.amount) <= 0 ||
      Math.abs(Number(discount.amount) - Number(row.total_nilai_discount || 0)) > 0.005) return null;
  const nominal = `Rp ${discountNumber.format(Number(discount.amount))}`;
  return {
    label: discount.type === 'percent' ? `${Number(discount.value).toLocaleString('id-ID')}% · ${nominal}` : nominal,
    rateLabel: discount.type === 'percent' ? `${Number(discount.value).toLocaleString('id-ID')}% manual` : 'Manual',
    net: Math.max(Number(discount.gross) - Number(discount.amount), 0)
  };
}

function masterUomLabel(row, level) {
  return firstValue(
    row,
    [`puom${level}_kode`, `puom${level}_nama`, `uom${level}_label`],
    ''
  );
}

function formatUomQuantity(value, label) {
  const quantity = formatQty(value);
  return label ? `${quantity} ${label}` : quantity;
}

function uomText(row, allLevels = false) {
  const uoms = [
    {
      value: firstValue(row, ['karton_order', 'karton_shipped', 'karton_delivered'], 0),
      label: allLevels ? firstValue(row, ['puom3_kode']) : masterUomLabel(row, 3)
    },
    {
      value: firstValue(row, ['box_order', 'unit_order', 'unit', 'box_shipped', 'box_delivered'], 0),
      label: allLevels ? firstValue(row, ['puom2_kode']) : masterUomLabel(row, 2)
    },
    {
      value: firstValue(row, ['pieces_order', 'satuan_order', 'satuan', 'pieces_shipped', 'pieces_delivered'], 0),
      label: allLevels ? firstValue(row, ['puom1_kode']) : masterUomLabel(row, 1)
    }
  ];

  const totalPcs = Number(row.qty_order_pcs);
  const hasPackedQuantity = uoms.slice(0, 2).some(item => Number(item.value) > 0);
  if (allLevels && hasPackedQuantity && Number.isSafeInteger(totalPcs) && totalPcs > 0) {
    const quantities = uoms.filter(item => Number(item.value) > 0).map(item => {
      const isCarton = /^(?:CT|CTN|carton|karton)$/i.test(String(item.label ?? '').trim());
      return formatUomQuantity(item.value, isCarton ? 'karton' : item.label);
    });
    return `${quantities.join(' + ')} (${formatQty(totalPcs)} PCS)`;
  }

  const active = uoms.filter(item => Number(item.value || 0) > 0 || (allLevels && item.label));
  if (!active.length) return '-';
  return active.map(item => formatUomQuantity(item.value, item.label)).join(allLevels ? ' | ' : ' / ');
}

// Presentation of persisted invoice totals. No allocation or re-posting of a nota discount.
export function salesInvoiceFinancials(source = {}, rows = []) {
  const money = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  function read(keys) {
    for (const key of keys) {
      const value = source[key];
      if (value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))) return money(value);
    }
    return null;
  }
  const storedItemDiscount = money(rows.reduce((sum,row)=>sum+Number(firstValue(row,['total_nilai_discount','total_diskon','diskon_total'],0)),0));
  const lineNet = money(rows.reduce((sum,row)=>sum+Number((invoiceProductDiscount(row)?.net ?? firstValue(row,['subtotalorder','subtotal','total_harga'],0))),0));
  const gross = read(['subtotal_penjualan','total_penjualan_before_discount','total_order_before_discount','subtotal']) ?? money(lineNet+storedItemDiscount);
  const discount = read(['subtotal_diskon','order_discount_total','discountTotal']) ?? storedItemDiscount;
  const dpp = read(['dpp']) ?? money(gross-discount);
  const tax = read(['pajak','ppn','taxTotal']) ?? 0;
  const total = read(['total_penjualan','total_bayar','total_order','grandTotal','totalPenjualan']) ?? money(dpp+tax);
  const manual = read(['manual_discount_nominal', 'faktur_manual_discount_nominal']);
  const notaDiscount = money(Math.min(Math.max(manual ?? discount - storedItemDiscount, 0), Math.max(discount, 0)));
  const itemDiscount = money(discount - notaDiscount);
  return {gross,itemDiscount,notaDiscount,discount,dpp,tax,total,notaLabel: 'Potongan Tambahan'};
}

function integerInWords(value) {
  const digits = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
  if (value < 12) return digits[value];
  if (value < 20) return `${digits[value - 10]} belas`;
  if (value < 100) return `${digits[Math.floor(value / 10)]} puluh${value % 10 ? ' ' + digits[value % 10] : ''}`;
  const scales = [[1e12, 'triliun'], [1e9, 'miliar'], [1e6, 'juta'], [1000, 'ribu'], [100, 'ratus']];
  const [scale, unit] = scales.find(([size]) => value >= size);
  const quotient = Math.floor(value / scale);
  const remainder = value % scale;
  const head = quotient === 1 && scale <= 1000 ? `se${unit}` : `${integerInWords(quotient)} ${unit}`;
  return remainder ? `${head} ${integerInWords(remainder)}` : head;
}

function rupiahInWords(value) {
  const cents = Math.round(Math.abs(value) * 100);
  if (!Number.isSafeInteger(cents)) return '';
  const rupiah = integerInWords(Math.floor(cents / 100));
  const sen = cents % 100;
  return `${value < 0 ? 'minus ' : ''}${rupiah} rupiah${sen ? ' ' + integerInWords(sen) + ' sen' : ''}`;
}

function salesDocumentStyles() {
  return `
    @page { size: 8.5in 5.5in; margin: 6mm; }
    * { box-sizing: border-box; }
    html,body { margin:0; background:#fff; color:#000; font-family:"Courier New",Courier,monospace; font-size:11px; line-height:1.3; }
    .sheet { position:relative; width:calc(8.5in - 12mm); margin:0 auto; padding:4mm; border:1px solid #111; overflow:visible; }
    [data-sales-paper-mode="a4-landscape"] .sheet{width:calc(297mm - 12mm)}
    [data-sales-paper-mode="letter-landscape"] .sheet{width:calc(11in - 12mm)}
    .print-controls{display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;padding:12px;margin-bottom:14px;background:#f3f4f6;font:14px system-ui,sans-serif}
    .print-controls select,.print-controls button{padding:6px 10px;font:inherit}
    .sheet > *:not(.document-watermark) { position:relative; z-index:1; }
    .document-watermark { position:absolute; top:50%; left:50%; z-index:0; transform:translate(-50%,-50%) rotate(-24deg); border:4px solid currentColor; border-radius:8px; padding:8px 16px; font:900 56px/1 Arial,sans-serif; letter-spacing:6px; opacity:.12; pointer-events:none; white-space:nowrap; }
    .document-watermark.paid{color:#15803d}.document-watermark.canceled{color:#dc2626}
    .header-grid,.meta-row { display:grid; grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) minmax(0,1.1fr); gap:10px; align-items:start; }
    .company h1 { margin:0 0 4px; font:800 16px/1.15 Georgia,"Times New Roman",serif; overflow-wrap:anywhere; }
    .company div,.customer div { font-size:10px; white-space:pre-wrap; overflow-wrap:anywhere; }
    .customer .label{margin-bottom:2px;font-size:10px;font-weight:bold}
    .sheet.invoice-sheet{border:0;padding:2mm;font:10px/1.2 Georgia,"Times New Roman",serif}
    .invoice-sheet .company h1{font-size:14px;margin-bottom:3px}
    .invoice-sheet .company div,.invoice-sheet .customer div{font-size:9px}
    .invoice-sheet .rule{margin-top:4px;border-top:1px solid #777}
    .invoice-sheet .document-code{font-size:18px;margin-bottom:3px}
    .invoice-sheet .document-title{font-size:12px}
    .invoice-sheet .document-number{margin-top:5px}
    .invoice-sheet .document-number,.invoice-sheet .order-number{font-size:9px}
    .invoice-sheet .order-number{text-align:center;overflow-wrap:anywhere}
    .invoice-sheet .meta-row{margin-top:4px}
    .invoice-sheet .meta-right{font-size:10px}
    .invoice-sheet .print-table{margin-top:5px}
    .invoice-sheet .print-table th{padding:2px 3px}
    .invoice-sheet .print-table td{padding:1px 3px}
    .invoice-sheet .print-table th{border-bottom:1px solid #777;text-align:left;font-size:9px}
    .invoice-sheet .print-table th[rowspan]{vertical-align:bottom}
    .invoice-sheet .print-table th.num{text-align:right}
    .invoice-sheet .discount-column-heading{display:block;container-type:inline-size}
    .invoice-sheet .discount-column-heading span{white-space:nowrap;font-size:7px;font-size:min(8px,calc(100cqw / 3.4))}
    .invoice-sheet .print-table .discount-heading{text-align:center;border-bottom:0}
    .invoice-sheet .print-table td{font-family:Arial,sans-serif;font-size:9px;line-height:1.18}
    .invoice-sheet .print-table .discount-cell{font-size:8px;font-variant-numeric:tabular-nums}
    .invoice-sheet .discount-cell small{display:block;margin-top:1px;font-size:7.5px;line-height:1.05;white-space:normal;overflow-wrap:anywhere}
    .invoice-sheet .item-order-number{display:block;font-size:7.5px;overflow-wrap:anywhere}
    .invoice-sheet .print-table td.money-cell{white-space:normal;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
    .invoice-sheet .bottom-grid{margin-top:6px;gap:10px}
    .invoice-sheet .notes,.invoice-sheet .company-bank{margin-top:4px;font-size:8px}
    .invoice-sheet .amount-columns{gap:10px}
    .invoice-sheet .amount-box{font-size:9px}
    .invoice-sheet .amount-line{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px;padding:1px 0;font-variant-numeric:tabular-nums}
    .invoice-sheet .amount-line>span:last-child{white-space:normal;overflow-wrap:anywhere}
    .invoice-sheet .amount-final{border-block:1px solid #777;font-size:11px}
    .invoice-sheet .amount-words{margin:2px 0 0;container-type:inline-size;font-style:italic}
    .invoice-sheet .amount-words span{font-size:8px;font-size:clamp(7px,calc(100cqw / var(--words-width)),8px);overflow-wrap:anywhere}
    .invoice-sheet .footer-grid{margin-top:8px;font-size:8px}
    .invoice-sheet .sales-info{font-size:8px}
    .invoice-sheet .sign-title{margin-bottom:13px}
    .rule{margin-top:5px;border-top:1px dashed #111}
    .document-code{width:72%;margin:0 auto 5px;border:3px double #111;padding:2px 6px;text-align:center;font-size:23px;font-weight:900;line-height:1.1}
    .document-title{text-align:center;font:800 14px/1.15 Georgia,"Times New Roman",serif;letter-spacing:.3px;text-transform:uppercase}
    .document-number{margin-top:8px;text-align:center;font-size:10px;overflow-wrap:anywhere}
    .document-copy{margin-top:2px;text-align:center;font-size:9px}
    .meta-row{margin-top:8px;font-size:11px}
    .meta-center{padding-top:2px;text-align:center;font-size:10px}
    .meta-right{font-size:11px;text-align:right}
    .print-table{width:100%;margin-top:10px;border-collapse:collapse;table-layout:fixed;break-inside:auto}
    .print-table th,.print-table td{border:0;padding:3px 4px;vertical-align:top;overflow-wrap:anywhere}
    .print-table th{border-bottom:1px solid #777;font:italic 700 11px/1.2 Georgia,"Times New Roman",serif}
    .print-table td{font-size:11px}
    .print-table .table-reference{font:400 9px/1.3 "Courier New",monospace;text-align:left;padding:0 4px 4px;border:0}
    .invoice-sheet .uom-line{display:block;container-type:inline-size}
    .invoice-sheet .uom-line span{white-space:nowrap;overflow-wrap:normal;font-size:8px;
      font-size:min(9px,calc(100cqw / var(--uom-text-width)))}
    .num{text-align:right;white-space:nowrap}.center{text-align:center}.nowrap{white-space:nowrap}
    .document-end{break-inside:avoid;page-break-inside:avoid}
    .end-reference{margin-top:8px;font-size:9px;overflow-wrap:anywhere}
    .bottom-grid{display:grid;grid-template-columns:minmax(0,0.8fr) minmax(0,1.6fr);gap:12px;margin-top:8px;align-items:start}
    .notes{margin-top:8px;font-size:9px;white-space:pre-wrap;overflow-wrap:anywhere}
    .company-bank{margin-top:7px;font-size:9px;white-space:pre-wrap;overflow-wrap:anywhere}
    .amount-columns{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}
    .amount-columns .amount-words{text-align:right}
    .amount-box{min-width:0;font-size:11px}
    .amount-line{display:grid;grid-template-columns:minmax(0,1fr) minmax(104px,max-content);gap:8px;padding:2px 0;text-align:right;align-items:baseline}
    .amount-line>span:first-child{overflow-wrap:anywhere}.amount-line>span:last-child{white-space:nowrap}
    .amount-final{font-size:13px;font-weight:900}
    .footer-grid{display:grid;grid-template-columns:minmax(0,1.3fr) repeat(3,minmax(0,1fr));gap:8px;margin-top:14px;align-items:end;font-size:9px}
    .sales-info{font-size:10px;line-height:1.4;overflow-wrap:anywhere}
    .sign-title{margin-bottom:28px;text-align:center}.sign-label{text-align:center;overflow-wrap:anywhere}
    .delivery-spacer{min-height:30px}
    @media print {
      html,body{margin:0}
      .sheet{width:100%;margin:0;border:1px solid #111;box-decoration-break:clone;-webkit-box-decoration-break:clone}
      [data-sales-paper-mode] .sheet{width:100%}
      .print-controls{display:none}
      thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}
    }
  `;
}

export function buildSalesDocumentHtml({
  type = 'invoice',
  header = {},
  rows = [],
  company = {},
  title
} = {}) {
  const isDelivery = type === 'delivery';
  const docTitle = title || (isDelivery ? 'Surat Jalan' : 'Faktur Penjualan');
  const noFaktur = header.noFaktur || (isDelivery ? header.noOrder : '') || '-';
  const amounts = salesInvoiceFinancials(header.invoiceFinancials || header, rows);
  const {gross:subtotal,tax:taxTotal,total:grandTotal} = amounts;
  const amountWords = isDelivery ? '' : rupiahInWords(grandTotal);
  const printCode = header.routeStoreCode || header.routeCode || header.kodeRute || '-';

  const companyName = company.name || header.companyName || 'PT. BUDIMAS MAKMUR MULIA';
  const companyAddress = company.address || header.companyAddress || 'Jl. Serut RT 04/XII Mojosongo Solo';
  const companyPhone = company.phone || header.companyPhone || (isDelivery ? 'Telp. / Fax. (0271) 856064 (Hunting)' : '0271856064');
  const phoneLabel = isDelivery || companyPhone === '-' || /^telp\b/i.test(companyPhone) ? companyPhone : `Telp : ${companyPhone}`;
  const companyEmail = company.email || header.companyEmail || 'Email : budimas.solo@yahoo.com';
  const customerLines = [
    header.customer || '-',
    header.address || header.alamat || '-'
  ].filter(Boolean).join('\n');
  const watermark = !isDelivery && ['PAID', 'BATAL'].includes(String(header.watermark || '').toUpperCase())
    ? String(header.watermark).toUpperCase()
    : '';
  const watermarkClass = watermark === 'PAID' ? 'paid' : 'canceled';
  const printCount = Number(header.directPrintCount || 0);

  const showItemOrderNumbers = !isDelivery && new Set(
    rows.map(row => firstValue(row, ['id_sales_order', 'no_order'])).filter(Boolean).map(String)
  ).size > 1;

  const rowsHtml = rows.length
    ? rows.map((row, index) => {
        const code = firstValue(row, ['kode_sku', 'kode_produk', 'kode_barang', 'kode'], '-');
        const name = firstValue(row, ['nama_produk', 'nama_barang', 'nama'], '-');
        const price = Number(firstValue(row, ['hargaorder', 'harga_order', 'harga_jual', 'harga'], 0));
        const breakdown = row.import_discount_breakdown?.source === 'erp_order' ? row.import_discount_breakdown : null;
        const lineDiscount = breakdown?.item_discount ?? breakdown?.line_discount ?? Number(firstValue(row, ['total_nilai_discount', 'total_diskon', 'diskon_total'], 0));
        const manual = invoiceProductDiscount(row);
        const subtotalRow = breakdown?.item_net ?? breakdown?.net ?? manual?.net ?? Number(firstValue(row, ['subtotalorder', 'subtotal', 'total_harga'], 0));
        const discounts = [1, 2, 3].map(tier => invoiceDiscountDisplay(row, tier, { print: true }));
        const uom = uomText(row, !isDelivery);
        const orderNumber = showItemOrderNumbers ? firstValue(row, ['no_order']) : '';

        if (isDelivery) {
          return `
            <tr>
              <td class="num">${index + 1}.</td>
              <td>${escapePrintHtml(code)}</td>
              <td>${escapePrintHtml(name)}</td>
              <td class="num uom">${escapePrintHtml(uom)}</td>
            </tr>
          `;
        }

        return `
          <tr>
            <td class="num">${index + 1}.</td>
            <td>${escapePrintHtml(code)}</td>
            <td>${escapePrintHtml(name)}${orderNumber ? `<small class="item-order-number">No. Nota: ${escapePrintHtml(orderNumber)}</small>` : ''}</td>
            <td class="num uom"><div class="uom-line"><span style="--uom-text-width:${Math.max(uom.length * 0.62, 1)}">${escapePrintHtml(uom)}</span></div></td>
            <td class="num money-cell">${formatPrintNumber(price)}</td>
            ${discounts.map(({ label, secondary }) => `<td class="num discount-cell">${label.split(" / ").map(part => `<span style="white-space:nowrap">${escapePrintHtml(part)}</span>`).join(" / ")}${secondary ? `<small>${escapePrintHtml(secondary)}</small>` : ''}</td>`).join('')}
            <td class="num money-cell">${formatPrintNumber(Number.isFinite(lineDiscount) ? lineDiscount : 0)}</td>
            <td class="num money-cell">${formatPrintNumber(subtotalRow)}</td>
          </tr>
        `;
      }).join('')
    : `<tr><td colspan="${isDelivery ? 4 : 10}" class="center">Tidak ada detail produk.</td></tr>`;

  const tableHeader = isDelivery
    ? `
      <tr>
        <th style="width: 4%;"> </th>
        <th style="width: 14%;">Kode</th>
        <th>Nama</th>
        <th style="width: 20%;">UOM</th>
      </tr>
    `
    : `
      <tr>
        <th rowspan="2"></th>
        <th rowspan="2">Kode</th>
        <th rowspan="2">Nama</th>
        <th rowspan="2" class="num">UOM</th>
        <th rowspan="2" class="num">Harga</th>
        <th colspan="4" class="discount-heading">Discount</th>
        <th rowspan="2" class="num">Jumlah Harga</th>
      </tr>
      <tr>
        <th class="num"><div class="discount-column-heading"><span>#1</span></div></th>
        <th class="num"><div class="discount-column-heading"><span>#2</span></div></th>
        <th class="num"><div class="discount-column-heading"><span>#3</span></div></th>
        <th class="num"><div class="discount-column-heading"><span>Tot.Disc</span></div></th>
      </tr>
    `;

  return `
    <!doctype html>
    <html lang="id">
      <head>
        <meta charset="utf-8" />
        <title>${escapePrintHtml(docTitle)} - ${escapePrintHtml(noFaktur)}</title>
        <style>${salesDocumentStyles()}</style><style id="sales-paper-size"></style>
      </head>
      <body>
        ${isDelivery ? '' : `<div class="print-controls">
          <label>Ukuran kertas
            <select data-sales-paper>
              <option value="auto">Otomatis (½ Letter / Letter)</option>
              <option value="half-letter">½ Letter</option>
              <option value="letter-landscape">Letter mendatar</option>
              <option value="a4-landscape">A4 mendatar</option>
            </select>
          </label>
          <button type="button" data-print-invoice>Cetak</button>
        </div>`}
        <section class="sheet ${isDelivery ? '' : 'invoice-sheet'}" data-sales-document>
          ${watermark ? `<div class="document-watermark ${watermarkClass}">${escapePrintHtml(watermark)}</div>` : ''}
          <div class="header-grid">
            <div class="company">
              <h1>${escapePrintHtml(companyName)}</h1>
              <div>${escapePrintHtml(companyAddress)}</div>
              <div>${escapePrintHtml(phoneLabel)}</div>
              <div>${escapePrintHtml(companyEmail)}</div>
              <div class="rule"></div>
            </div>
            <div>
              <div class="document-code">${escapePrintHtml(printCode)}</div>
              <div class="document-title">${escapePrintHtml(docTitle)}</div>
              <div class="document-number">${isDelivery ? 'No. Surat Jalan' : 'No. Faktur'} : ${escapePrintHtml(noFaktur)}</div>
              ${!isDelivery ? `<div class="order-number">No. Order : ${escapePrintHtml(header.noOrder || '-')}</div>` : ''}
              ${!isDelivery && printCount > 0 ? `<div class="document-copy">Cetak ke-${escapePrintHtml(printCount)}</div>` : ''}
            </div>
            <div class="customer">
              <div class="label">Kepada Yth.</div>
              ${isDelivery
                ? `<div>Kode Customer : ${escapePrintHtml(header.kodeCustomer || '-')}</div><div>${escapePrintHtml(customerLines)}</div>`
                : `<div>${escapePrintHtml(header.customer || '-')} (${escapePrintHtml(header.kodeCustomer || '-')})</div>
                   <div>${escapePrintHtml(header.address || header.alamat || '-')}</div>
                   <div>Telp : ${escapePrintHtml(header.customerPhone ?? '-')}</div>`}
              <div class="rule"></div>
            </div>
          </div>

          <div class="meta-row">
            <div>Tanggal : &nbsp; ${escapePrintHtml(formatPrintDate(header.date))}</div>
            <div class="meta-center"></div>
            <div class="meta-right">${isDelivery ? `PO : ${escapePrintHtml(header.po || header.noPo || '-')}` : `Jatuh Tempo : &nbsp; ${escapePrintHtml(formatPrintDate(header.dueDate))}`}</div>
          </div>

          <table class="print-table">
            <colgroup>${(isDelivery ? [4,14,62,20] : [3,9,16,17,10,7.5,7.5,7.5,9.5,13]).map(width => `<col style="width:${width}%">`).join('')}</colgroup>
            <thead>${isDelivery ? `<tr><th class="table-reference" colspan="4">Surat Jalan ${escapePrintHtml(noFaktur)} · ${escapePrintHtml(header.customer || '-')}</th></tr>` : ''}${tableHeader}</thead>
            <tbody>${rowsHtml}</tbody>
          </table>

          <div class="document-end">
          ${isDelivery ? `<div class="end-reference">Surat Jalan ${escapePrintHtml(noFaktur)} · ${escapePrintHtml(header.customer || '-')}</div>` : ''}
          ${isDelivery ? '<div class="delivery-spacer"></div>' : `
            <div class="bottom-grid">
              <div>
                <div class="notes">${escapePrintHtml(header.notes || '- Pembayaran dengan cek/BG dianggap lunas setelah diuangkan\n- Barang diterima dengan baik dan benar, maksimal komplain 2X24 jam\n- Copy bukan untuk penagihan\n- Penjualan KREDIT')}</div>
                ${header.companyBank ? `<div class="company-bank"><strong>Rekening Perusahaan:</strong>\n${escapePrintHtml(header.companyBank)}</div>` : ''}
              </div>
              <div class="amount-box amount-columns">
                <div>
                  <div class="amount-line"><span>Harga Gross</span><span>${formatPrintNumber(subtotal)}</span></div>
                  <div class="amount-line"><span>Total Potongan</span><span>${formatPrintNumber(amounts.itemDiscount)}</span></div>
                  <div class="amount-line"><span>${escapePrintHtml(amounts.notaLabel)}</span><span>${formatPrintNumber(amounts.notaDiscount)}</span></div>
                </div>
                <div>
                  <div class="amount-line"><span>DPP</span><span>${formatPrintNumber(amounts.dpp)}</span></div>
                  <div class="amount-line"><span>PPN</span><span>${formatPrintNumber(taxTotal)}</span></div>
                  <div class="amount-line amount-final"><span>Total Harga</span><span>${formatPrintNumber(grandTotal)}</span></div>
                  ${amountWords ? `<p class="amount-words"><span style="--words-width:${Math.max((amountWords.length + 2) * 0.53, 1)}">(${escapePrintHtml(amountWords)})</span></p>` : ''}
                </div>
              </div>
            </div>
          `}

          <div class="footer-grid">
            <div class="sales-info">
              <div>Jam&nbsp;&nbsp; : ${escapePrintHtml(header.printTime || '-')}</div>
              <div>Sales : ${escapePrintHtml(header.sales || '-')}</div>
              <div>${escapePrintHtml(header.po || header.noPo || '')}</div>
            </div>
            <div>
              <div class="sign-label">( Nama terang / Stempel )</div>
            </div>
            <div>
              <div class="sign-title">Hormat Kami</div>
              <div class="sign-label">(${escapePrintHtml(header.fakturist || '-')})</div>
            </div>
            <div>
              <div class="sign-label">( Pengirim )</div>
            </div>
          </div>
          </div>
        </section>
      </body>
    </html>
  `;
}
