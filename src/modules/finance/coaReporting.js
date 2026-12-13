// Display defaults for historical accounts; the API uses the same categories.
export function coaReporting(row={}) {
  const c=String(row.nama_kategori||'').toLowerCase().trim(),n=String(row.nama_akun||'').toLowerCase();
  const asset=['aktiva lainnya','aktiva lancar lainnya','aktiva tetap','akun piutang','kas & bank','persediaan','aset lancar','aset tetap','aset lainnya','akumulasi penyusutan'].includes(c)||(c==='depresiasi & amortisasi'&&n.includes('akumulasi'));
  const liability=['akun hutang','akun utang','kewajiban jangka panjang','kewajiban lancar lainnya','liabilitas'].includes(c), equity=['ekuitas','modal'].includes(c),revenue=['pendapatan','penjualan','pendapatan lainnya'].includes(c);
  const expense=['beban','biaya','beban lainnya','biaya lainnya','harga pokok penjualan','beban pokok penjualan','hpp'].includes(c)||(c==='depresiasi & amortisasi'&&!asset);
  return {normal_balance:row.normal_balance||(liability||equity||revenue||(asset&&n.includes('akumulasi'))?'K':'D'),report_statement:row.report_statement||(asset||liability||equity?'NERACA':revenue||expense?'LABA_RUGI':''),explicit:!!row.report_statement};
}
export const statementLabel=value=>({NERACA:'Neraca',LABA_RUGI:'Laba Rugi'})[value]||'Belum dipetakan';
export function debitCreditBalance(value){const n=Number(value||0);return {amount:Math.abs(n),side:n<0?'K':n>0?'D':'—'};}
