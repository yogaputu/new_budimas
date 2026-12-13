import { choosePrintOrientation, applyPrintOrientation } from './printOrientation.js';
import { checkBudimasAgent, listBudimasAgentPrinters, printHtmlAgent } from './budimasPrintAgent.js';
import { loadPrinterProfiles } from './budimasPrinterProfiles.js';

export function documentPrinterSettings(kind = 'laporan') {
  const profile = loadPrinterProfiles()[kind];
  let invoice = {};
  try { invoice = JSON.parse(localStorage.getItem('budimas.printer.invoice.v1') || '{}'); } catch { /* no saved printer */ }
  const printer = profile?.printer || invoice.printerName;
  if (!printer) throw new Error('Atur printer di Pengaturan Printer sebelum mencetak dokumen.');
  return { printer, copies: 1 };
}

export function serializePrintDocument(doc) {
  const clone = doc.documentElement.cloneNode(true);
  const sourceFields = [...doc.querySelectorAll('input,textarea,select')];
  clone.querySelectorAll('input,textarea,select').forEach((field, index) => {
    const source = sourceFields[index];
    const value = doc.createElement('span');
    value.textContent = source.tagName === 'SELECT' ? [...source.selectedOptions].map(option => option.textContent).join(', ') : source.type === 'checkbox' ? (source.checked ? 'Ya' : 'Tidak') : source.value;
    field.replaceWith(value);
  });
  clone.querySelectorAll('script,iframe,object,embed,base,link,button,.toolbar,.print-controls,[data-direct-print-status]').forEach(el => el.remove());
  clone.querySelectorAll('*').forEach(el => {
    for (const attr of [...el.attributes]) if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
  });
  // Agent blocks external assets; fail before dispatch rather than silently lose logos.
  for (const image of clone.querySelectorAll('img')) {
    if (image.getAttribute('src') && !image.getAttribute('src').startsWith('data:')) {
      throw new Error('Dokumen berisi gambar eksternal yang belum mendukung cetak langsung. Hubungi admin untuk menyesuaikan dokumen.');
    }
  }
  return '<!doctype html>' + clone.outerHTML;
}

async function sendPrintHtml(html, kind) {
  const { printer, copies } = documentPrinterSettings(kind);
  await checkBudimasAgent();
  const printers = await listBudimasAgentPrinters();
  if (!printers.includes(printer)) throw new Error(`Printer "${printer}" tidak ditemukan oleh Agent. Periksa Pengaturan Printer.`);
  return printHtmlAgent(printer, html, copies);
}

export async function sendPrintDocument(doc, kind = 'laporan') {
  if (doc.fonts?.ready) await doc.fonts.ready;
  return sendPrintHtml(serializePrintDocument(doc), kind);
}

let activePrint = false;
let noticeTimer;
export function printNotice(message, failed = false) {
  let notice = document.querySelector('[data-print-notice]');
  if (!notice) {
    notice = document.createElement('div');notice.dataset.printNotice = '';
    notice.style.cssText = 'position:fixed;right:24px;top:24px;z-index:2147483647;max-width:420px;padding:16px;border-radius:12px;color:white;font:14px/1.5 sans-serif;box-shadow:0 4px 20px #0003;white-space:pre-wrap';
    document.body.append(notice);
  }
  notice.setAttribute('role', failed ? 'alert' : 'status');
  notice.style.background = failed ? '#991b1b' : '#166534';notice.textContent = message;
  clearTimeout(noticeTimer);noticeTimer = setTimeout(() => notice.remove(), failed ? 15000 : 6000);
}

// Offscreen layout surface: no popup, tab, focus change, or native print dialog.
export function createPrintSurface(options = {}) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');frame.tabIndex = -1;
  frame.title = 'Menyiapkan dokumen cetak';frame.dataset.directPrintSurface = '';
  frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${options.width || 1280}px;height:${options.height || 760}px;border:0;pointer-events:none`;
  document.body.append(frame);
  const target = frame.contentWindow;
  let closed = false;
  const surface = {
    get document() { return target.document; },
    get closed() { return closed; },
    close() { closed = true;frame.remove(); },
    focus() {},
    requestAnimationFrame: callback => window.requestAnimationFrame(callback),
    addEventListener: (...args) => target.addEventListener(...args)
  };
  return bindDirectPrint(surface, options.kind || 'laporan');
}

export function bindDirectPrint(win, kind = 'laporan') {
  if (!win || win.__budimasDirectPrint) return win;
  let busy = false;
  win.__budimasDirectPrint = true;
  win.print = async () => {
    if (busy || win.closed) return;
    if (activePrint) { printNotice('Cetak masih diproses. Tunggu hingga selesai.');win.close();return; }
    busy = true;activePrint = true;
    try {
      let dimensions;
      const preview = await choosePrintOrientation(async orientation => {
        dimensions ??= win.__beforeDirectPrint ? win.__beforeDirectPrint() : win.document.fonts?.ready?.then(() => undefined) || Promise.resolve(undefined);
        const size = await dimensions;
        if (win.closed) throw new Error('Dokumen cetak sudah ditutup.');
        const paper = applyPrintOrientation(win.document, orientation, size || undefined);
        return { paper, html: serializePrintDocument(win.document) };
      });
      if (!preview) return;
      printNotice('Memproses cetak...');
      await sendPrintHtml(preview.html, kind);
      printNotice('Cetak berhasil — dokumen dikirim ke printer.');
    } catch (error) {
      printNotice((error?.message || 'Cetak gagal.') + '\nPeriksa antrean printer sebelum mencoba lagi.', true);
    } finally { busy = false;activePrint = false;win.close(); }
  };
  return win;
}

export function printPageSection(selector, title) {
  const section = document.querySelector(selector);
  if (!section) { window.alert('Bagian dokumen belum tersedia.'); return; }
  const win = createPrintSurface({ width: 1100, height: 800 });
  if (!win) { window.alert('Izinkan popup untuk pratinjau cetak.'); return; }
  const escaped = title.replace(/[<>&]/g, '');
  // Copy loaded CSS text for the isolated report; no external assets are sent to Agent.
  const css = [...document.styleSheets].map(sheet => {try {return [...sheet.cssRules].map(rule=>rule.cssText).join('\n');} catch {return '';}}).join('\n');
  win.document.write('<!doctype html><html><head><title>'+escaped+'</title><style>'+css+'</style><style>body{background:white!important;color:black!important;padding:20px}@media print{button{display:none}}</style></head><body>'+section.outerHTML+'</body></html>');
  win.document.close();win.print();
}
