let pending = false;

export function choosePrintOrientation(preparePreview, { previewOnly = false } = {}) {
  if (pending) return Promise.resolve(null);
  pending = true;
  return new Promise(resolve => {
    const previous = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Pratinjau cetak');
    dialog.style.cssText = 'padding:0;border:0;border-radius:16px;width:min(1040px,94vw);max-width:none;color:#172033;background:white;box-shadow:0 10px 40px #0004';
    dialog.innerHTML = `<form method="dialog">
      <header style="display:flex;align-items:center;gap:18px;flex-wrap:wrap;padding:16px 20px">
        <h2 style="margin:0 auto 0 0;font:600 20px sans-serif">Pratinjau cetak</h2>
        <label><input type="radio" name="orientation" value="portrait" checked> Portrait</label>
        <label><input type="radio" name="orientation" value="landscape"> Landscape</label>
      </header>
      <div style="height:min(60vh,640px);overflow:auto;background:#e2e8f0;padding:16px">
        <p role="status" style="margin:0;text-align:center;font:14px sans-serif"></p>
        <iframe title="Dokumen pratinjau" sandbox="" style="display:none;margin:auto;border:0;background:white"></iframe>
      </div>
      <footer style="display:flex;justify-content:flex-end;gap:12px;padding:14px 20px">
        <button value="cancel" type="submit">${previewOnly ? 'Tutup' : 'Batal'}</button>
        <button value="print" type="submit" ${previewOnly ? 'hidden' : ''} disabled>Cetak</button>
      </footer>
    </form>`;
    const frame = dialog.querySelector('iframe');
    const status = dialog.querySelector('[role="status"]');
    const print = dialog.querySelector('[value="print"]');
    const orientation = () => dialog.querySelector('input:checked').value;
    let revision = 0;
    let prepared;
    let previewLoaded = false;
    async function refresh() {
      const request = ++revision;
      print.disabled = true;
      status.textContent = 'Menyiapkan pratinjau…';
      try {
        const result = await preparePreview(orientation());
        if (request !== revision || !dialog.open) return;
        prepared = result;
        frame.style.width = `${result.paper.widthInches}in`;
        frame.style.height = `${result.paper.heightInches}in`;
        const previewStyle = '<style>[hidden]{display:none!important}html,body{min-width:0!important;width:auto!important;margin:0!important}body{padding:6mm!important;box-sizing:border-box!important}.sheet,.page,.receipt,[data-sales-document]{width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important}table{width:100%!important;max-width:100%!important;table-layout:fixed!important}th,td{width:auto!important;min-width:0!important;white-space:normal!important;overflow-wrap:anywhere!important}.toolbar,.print-controls,button{display:none!important}</style>';
        // Resizing retains the sandboxed document and its rendered content.
        if (!previewLoaded) {
          frame.srcdoc = result.html.replace(/<\/head>/i, () => previewStyle + '</head>');
          previewLoaded = true;
        }
        frame.style.display = 'block';
        status.textContent = '';
        print.disabled = false;
      } catch (error) {
        if (request === revision && dialog.open) status.textContent = error?.message || 'Pratinjau belum bisa dimuat.';
      }
    }
    dialog.querySelectorAll('input[name=orientation]').forEach(input => input.addEventListener('change', refresh));
    dialog.addEventListener('close', () => {
      pending = false;
      dialog.remove();
      previous?.focus();
      resolve(dialog.returnValue === 'print' && !print.disabled ? prepared : null);
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    void refresh();
  });
}

export function applyPrintOrientation(doc, orientation, dimensions = { widthInches: 210 / 25.4, heightInches: 297 / 25.4 }) {
  const short = Math.min(dimensions.widthInches, dimensions.heightInches);
  const long = Math.max(dimensions.widthInches, dimensions.heightInches);
  const width = orientation === 'landscape' ? long : short;
  const height = orientation === 'landscape' ? short : long;
  doc.getElementById('budimas-print-orientation')?.remove();
  const style = doc.createElement('style');style.id = 'budimas-print-orientation';
  style.textContent = `@page {size:${width}in ${height}in !important;margin:6mm !important}
@media print {html,body{width:auto!important;min-width:0!important;margin:0!important;padding:0!important}
.sheet,.page,.receipt,[data-sales-document]{width:100%!important;min-width:0!important;max-width:100%!important;box-sizing:border-box!important}
table{max-width:100%!important;width:100%!important;table-layout:fixed!important}th,td{width:auto!important;min-width:0!important;white-space:normal!important;overflow-wrap:anywhere!important}}
`;
  doc.head.append(style);
  return {widthInches:width,heightInches:height};
}
