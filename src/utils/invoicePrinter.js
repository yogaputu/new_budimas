import { choosePrintOrientation, applyPrintOrientation } from './printOrientation.js';
import { checkBudimasAgent, listBudimasAgentPrinters, printHtmlAgent } from './budimasPrintAgent.js';
import qz from 'qz-tray';
import api from '@/api/axios';
import { prepareSalesPrintDocument } from './printTemplates.js';
import { serializeQzSigningPayload } from './qzSigningPayload.js';

const STORAGE_KEY = 'budimas.printer.invoice.v1';
const ENGINE_KEY = 'budimas.printer.engine.v2';
export const getPrintEngine = () => localStorage.getItem(ENGINE_KEY) || 'agent';
export function setPrintEngine(engine) { if (!['agent','qz'].includes(engine)) throw new Error('Metode printer tidak valid.'); localStorage.setItem(ENGINE_KEY, engine); }
const PAPER_MODES = new Set(['auto', 'half-letter', 'letter-landscape', 'a4-landscape']);
let securityConfigured = false;
let connectionPromise = null;
const pendingSignaturePayloads = [];

function configureSecurity() {
  if (securityConfigured) return;

  qz.security.setCertificatePromise((resolve, reject) => {
    api.get('/api/qz-print/certificate', { responseType: 'text' })
      .then(response => resolve(response.data))
      .catch(reject);
  });
  qz.security.setSignatureAlgorithm('SHA512');
  qz.security.setSignaturePromise(toSign => (resolve, reject) => {
    const payload = pendingSignaturePayloads.shift();
    if (!payload) {
      reject(new Error('Data permintaan QZ Tray untuk ditandatangani tidak tersedia.'));
      return;
    }
    api.post('/api/qz-print/signature', { request: toSign, payload })
      .then(response => resolve(response.data.signature))
      .catch(reject);
  });
  securityConfigured = true;
}

function captureSignaturePayloads() {
  const connection = qz.websocket.connection;
  if (!connection || connection.__budimasSignatureCapture) return;

  const sendData = connection.sendData;
  connection.sendData = function (message) {
    if (message.call && message.signature === undefined && qz.security.needsSigned(message.call)) {
      // QZ's signature hook receives only the digest; keep its exact payload for API allowlisting.
      pendingSignaturePayloads.push(serializeQzSigningPayload(message));
    }
    return sendData.call(this, message);
  };
  connection.__budimasSignatureCapture = true;
}

async function connectToQzTray() {
  configureSecurity();
  if (qz.websocket.isActive()) {
    captureSignaturePayloads();
    return;
  }
  if (!connectionPromise) {
    connectionPromise = qz.websocket.connect()
      .finally(() => { connectionPromise = null; });
  }
  await connectionPromise;
  captureSignaturePayloads();
}

export function getInvoicePrinterSettings() {
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (!saved) return { printerName: '', paperMode: 'auto', copies: 1 };

  const settings = JSON.parse(saved);
  if (
    !settings
    || typeof settings.printerName !== 'string'
    || !PAPER_MODES.has(settings.paperMode)
    || !Number.isInteger(settings.copies)
    || settings.copies < 1
    || settings.copies > 10
  ) {
    throw new Error('Pengaturan printer faktur di komputer ini tidak valid. Simpan ulang pengaturan printer.');
  }
  return settings;
}

export async function listInvoicePrinters() {
  if (getPrintEngine() === 'agent') return listBudimasAgentPrinters();
  await connectToQzTray();
  const printers = await qz.printers.find();
  return Array.isArray(printers) ? printers : [printers].filter(Boolean);
}

export function saveInvoicePrinterSettings(settings) {
  if (
    !settings
    || typeof settings.printerName !== 'string'
    || !settings.printerName.trim()
    || !PAPER_MODES.has(settings.paperMode)
    || !Number.isInteger(settings.copies)
    || settings.copies < 1
    || settings.copies > 10
  ) {
    throw new Error('Pilih printer, ukuran kertas, dan jumlah salinan yang valid.');
  }

  const saved = {
    printerName: settings.printerName.trim(),
    paperMode: settings.paperMode,
    copies: settings.copies
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  return saved;
}

async function prepareDirectPrintHtml(html, paperMode, orientation, { browserPrint = false } = {}) {
  const frame = document.createElement('iframe');
  frame.setAttribute('title', 'Menyiapkan faktur untuk cetak langsung');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1280px;height:760px;border:0';

  const loaded = new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('Dokumen faktur terlalu lama disiapkan untuk dicetak.')), 10000);
    frame.addEventListener('load', () => {
      window.clearTimeout(timeout);
      resolve();
    }, { once: true });
    frame.addEventListener('error', () => {
      window.clearTimeout(timeout);
      reject(new Error('Dokumen faktur gagal disiapkan untuk dicetak.'));
    }, { once: true });
  });

  let dialogOpened = false;
  frame.srcdoc = html;
  document.body.appendChild(frame);
  try {
    await loaded;
    const prepared = await prepareSalesPrintDocument(frame.contentWindow, paperMode);
    if (!prepared) throw new Error('Ukuran dokumen faktur tidak dapat ditentukan.');
    frame.contentDocument.querySelector('.print-controls')?.remove();
    if (getInvoicePrinterSettings().printerName && getPrintEngine() === 'agent') {
      for (const image of frame.contentDocument.images) {
        if (image.src && !image.src.startsWith('data:')) {
          throw new Error('Faktur berisi gambar eksternal. Gunakan QZ Tray untuk dokumen ini agar gambar tetap tercetak.');
        }
      }
    }

    const printWindow = frame.contentWindow;
    const paper = applyPrintOrientation(frame.contentDocument, orientation, prepared);
    if (browserPrint) {
      printWindow.addEventListener('afterprint', () => frame.remove(), { once: true });
      printWindow.focus();
      printWindow.print();
      dialogOpened = true;
      return;
    }
    return { html: `<!doctype html>${frame.contentDocument.documentElement.outerHTML}`, paper };
  } finally {
    if (!dialogOpened) frame.remove();
  }
}

export async function assertInvoicePrinterReady() {
  const settings = getInvoicePrinterSettings();
  if (!settings.printerName) {
    throw new Error('Atur printer faktur untuk komputer ini sebelum mencetak.');
  }
  if (getPrintEngine() === 'agent') {
    await checkBudimasAgent();
    const available = await listBudimasAgentPrinters();
    if (!available.includes(settings.printerName)) throw new Error('Printer lokal tidak ditemukan oleh Budimas Agent.');
    return settings;
  }
  await connectToQzTray();
  const printer = await qz.printers.find(settings.printerName);
  if (printer !== settings.printerName) {
    throw new Error(`Printer "${settings.printerName}" tidak ditemukan. Periksa koneksi atau pengaturan printer.`);
  }
  return settings;
}

export function previewInvoiceDirect(html) {
  const { paperMode } = getInvoicePrinterSettings();
  return choosePrintOrientation(
    orientation => prepareDirectPrintHtml(html, paperMode, orientation),
    { previewOnly: true }
  );
}

export async function printInvoiceDirect(html, { beforePrint } = {}) {
  const { paperMode, printerName } = getInvoicePrinterSettings();
  const preview = await choosePrintOrientation(async orientation => ({
    ...await prepareDirectPrintHtml(html, paperMode, orientation),
    orientation
  }));
  if (!preview) return false;
  if (!printerName.trim()) {
    await prepareDirectPrintHtml(html, paperMode, preview.orientation, { browserPrint: true });
    return true;
  }
  const printerSettings = await assertInvoicePrinterReady();
  const printable = beforePrint
    ? await prepareDirectPrintHtml(await beforePrint(), paperMode, preview.orientation)
    : preview;
  const { html: preparedHtml, paper } = printable;
  if (getPrintEngine() === 'agent') {
    await printHtmlAgent(printerSettings.printerName, preparedHtml, printerSettings.copies);
    return true;
  }
  const config = qz.configs.create(printerSettings.printerName, {
    units: 'in',
    size: { width: paper.widthInches, height: paper.heightInches },
    orientation: paper.widthInches > paper.heightInches ? 'landscape' : 'portrait',
    copies: printerSettings.copies
  });

  await qz.print(config, [{
    type: 'pixel',
    format: 'html',
    flavor: 'plain',
    data: preparedHtml
  }]);
  return true;
}
