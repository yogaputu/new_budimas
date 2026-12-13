export function csvValue(value) {
  let text=value==null?'':String(value);
  if(typeof value!=='number'&&/^[\s]*[=+\-@\t\r]/.test(text))text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}
export function csvText(columns, rows) { return '\uFEFF'+[columns,...rows].map(r=>r.map(csvValue).join(';')).join('\r\n'); }
export function safeFilename(value,extension='csv') { return (String(value||'laporan').replace(/\.(csv|pdf)$/i,'').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,100)||'laporan')+'.'+extension; }
export function downloadCsv(columns,rows,name) {
  const url=URL.createObjectURL(new Blob([csvText(columns,rows)],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');
  link.href=url;link.download=safeFilename(name);link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
