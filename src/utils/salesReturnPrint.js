import { escapePrintHtml as html, formatPrintDate, formatPrintNumber } from './printTemplates.js';

const words = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
const scales = [[1e12, 'triliun'], [1e9, 'miliar'], [1e6, 'juta'], [1e3, 'ribu'], [100, 'ratus'], [10, 'puluh']];

function spell(value) {
  if (value < 12) return words[value];
  if (value < 20) return spell(value - 10) + ' belas';
  const [amount, label] = scales.find(([amount]) => value >= amount);
  const count = Math.floor(value / amount);
  const labelText = count === 1 && amount === 1000 ? 'seribu' :
    count === 1 && amount === 100 ? 'seratus' : spell(count) + ' ' + label;
  return [labelText, spell(value % amount)].filter(Boolean).join(' ');
}

function amountInWords(value) {
  const cents = Math.round(Math.abs(Number(value)) * 100);
  if (!Number.isSafeInteger(cents)) return '';
  const whole = spell(Math.floor(cents / 100)) || 'nol';
  return [value < 0 ? 'minus' : '', whole, 'rupiah', cents % 100 ? spell(cents % 100) + ' sen' : ''].filter(Boolean).join(' ');
}

const money = value => value === null || value === undefined || value === '' ? '—' : formatPrintNumber(value);
const text = value => html(value || '—');
const qty = (row, levels, suffix) => levels.map(([field, label, level]) => [
  Number(row[field + suffix] || 0), row.uom_list?.find(unit => Number(unit.level) === level)?.kode || label
]).filter(([count]) => count > 0).map(([count, unit]) => count + ' ' + unit).join(' · ') || '—';
const UOMS = [['karton', 'CT', 3], ['box', 'BOX', 2], ['pieces', 'PC', 1]];
const sum = (rows, select) => rows.reduce((total, row) => total + (Number(select(row)) || 0), 0);
const date = value => html(/^\d{2}\/\d{2}\/\d{4}$/.test(value || '') ? value : formatPrintDate(value));

export function buildSalesReturnPrint({ header, rows, credit = false }) {
  const title = credit ? 'CREDIT NOTE' : 'NOTA RETUR';
  const total = Number(credit ? header.total_cn ?? sum(rows, row => row.nominal_cn) : header.total_retur ?? sum(rows, row => row.total_retur));
  const subtotal = sum(rows, row => credit ? row.subtotal ?? row.subtotal_retur : row.dpp_retur ?? row.subtotal_retur);
  const ppn = credit ? total - subtotal : sum(rows, row => row.ppn_retur);
  const documentCode = credit ? header.kode_cn : header.kode_request;
  const number = header.kode_request || header.kode_kpr;
  const customer = [header.nama_customer || header.nama, header.kode_customer || header.kode].filter(Boolean);
  const label = customer.length === 2 ? customer[0] + ' (' + customer[1] + ')' : customer[0];
  const tableHeader = credit
    ? '<tr><th rowspan="2">Kode</th><th rowspan="2">Nama</th><th rowspan="2" class="num">Unit / Satuan</th><th rowspan="2" class="num">Harga</th><th colspan="4" class="discount">Diskon</th><th rowspan="2" class="num">Jumlah Harga</th></tr><tr><th class="num">#1</th><th class="num">#2</th><th class="num">#3</th><th class="num">Total</th></tr>'
    : '<tr><th>Kode</th><th>Nama</th><th>GOOD</th><th>BAD</th><th>Alasan</th><th class="num">Harga</th><th class="num">Jumlah Harga</th></tr>';
  const body = rows.map((row, index) => {
    const product = '<td>' + (index + 1) + '. ' + text(row.kode_sku) + '</td><td>' + text(row.nama_produk) + '</td>';
    if (credit) {
      return '<tr>' + product + '<td class="num">' + html(qty(row, UOMS, '_retur')) + '</td>' +
        [row.harga_satuan, row.diskon_1, row.diskon_2, row.diskon_3, row.diskon_retur, row.subtotal ?? row.subtotal_retur]
          .map(value => '<td class="num">' + money(value) + '</td>').join('') + '</tr>';
    }
    return '<tr>' + product + '<td>' + html(row.qc_at ? row.pieces_good_qc + ' PC' : qty(row, UOMS, '_good_diajukan')) +
      '</td><td>' + html(row.qc_at ? row.pieces_bad_qc + ' PC' : qty(row, UOMS, '_diajukan')) + '</td><td>' + text(row.alasan_retur) +
      '</td><td class="num">' + money(row.harga_satuan) + '</td><td class="num">' + money(row.dpp_retur ?? row.subtotal_retur) + '</td></tr>';
  }).join('');

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${title} ${html(documentCode)}</title>
    <style>
      @page { size: A4 landscape; margin: 8mm; }
      * { box-sizing: border-box; }
      body { margin: 0; color: #000; background: #fff; font: 10.5pt/1.35 "Times New Roman", serif; }
      .sheet { padding: 3mm 4mm; }
      header { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, .9fr) minmax(0, 1.15fr); gap: 4mm; }
      h1 { align-self: start; width: fit-content; margin: 3mm auto 0; font-size: 13pt; border-bottom: 1px solid; padding: 0 4mm 1mm; white-space: nowrap; }
      strong { font-size: 11pt; }
      address { font-style: normal; white-space: pre-line; overflow-wrap: anywhere; }
      .recipient { padding-top: 12mm; }
      dl { margin: 3mm 0 0; border-top: 1px dashed; padding-top: 2mm; display: grid; grid-template-columns: 28mm 1fr; }
      dt, dd { margin: 0; }
      dd, td { overflow-wrap: anywhere; }
      table { width: 100%; margin-top: 2mm; border-collapse: collapse; }
      thead { border-top: 1px dashed; border-bottom: 1px solid; display: table-header-group; }
      th, td { padding: 1.3mm 1.5mm; text-align: left; vertical-align: top; }
      th { font-style: italic; font-weight: normal; }
      tr { break-inside: avoid; }
      .num { text-align: right; white-space: nowrap; }
      .discount { text-align: center; border-bottom: 1px dotted; }
      footer { display: grid; grid-template-columns: 1fr auto; gap: 5mm; margin-top: 3mm; break-inside: avoid; }
      footer p { margin: 0; }
      .summary { min-width: 92mm; margin: 0; text-align: right; }
      .summary div { display: grid; grid-template-columns: 1fr minmax(25mm,auto); gap: 5mm; }
      .summary div:last-child { border-top: 1px dashed; border-bottom: 1px solid; margin-top: 2mm; padding: 1mm 0; font-weight: bold; }
      .signature { text-align: center; margin: 5mm 4mm 0 auto; width: 67mm; padding-bottom: 15mm; break-inside: avoid; }
      @media screen { .sheet { max-width: 285mm; margin: 4mm auto; border: 1px solid #999; } }
    </style></head><body><div class="sheet">
      <header>
        <div><strong>${text(header.nama_perusahaan)}</strong><address>${html(header.alamat_perusahaan)}</address>
          ${header.telepon_perusahaan ? '<div>Telp. ' + html(header.telepon_perusahaan) + '</div>' : ''}
          <dl><dt>No. Retur</dt><dd>${text(number)}</dd>
            <dt>Tanggal</dt><dd>${date(header.tanggal_retur || header.tanggal || header.tanggal_request)}</dd>
            <dt>No. Penjualan</dt><dd>${text(header.no_faktur_retur || header.no_faktur || header.no_order_retur || header.no_order)}</dd>
            ${credit ? '<dt>No. Credit Note</dt><dd>' + text(documentCode) + '</dd>' : '<dt>No. KPR</dt><dd>' + text(header.kode_kpr) + '</dd>'}
          </dl>
        </div>
        <h1>${title}</h1>
        <div class="recipient">Kepada Yth.<br><strong>${text(label)}</strong>
          <address>${html(header.alamat_customer || header.alamat)}</address>
          ${credit ? '<dl><dt>Debit Note</dt><dd>' + text(header.no_debit_note) + '</dd><dt>Tanggal</dt><dd>' + date(header.tanggal_debit_note) + '</dd></dl>' : ''}
        </div>
      </header>
      <table><thead>${tableHeader}</thead><tbody>${body}</tbody></table>
      <footer><p><i>(${html(amountInWords(total))})</i></p><div class="summary">
        <div><span>Total</span><span>${money(subtotal)}</span></div>
        <div><span>PPN</span><span>${money(ppn)}</span></div>
        <div><span>${credit ? 'Jumlah Klaim yang akan dipotongkan' : 'Total Nota Retur'}</span><span>${money(total)}</span></div>
      </div></footer>
      <div class="signature">Hormat Kami</div>
    </div></body></html>`;
}
