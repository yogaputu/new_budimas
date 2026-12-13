export const operationalReports = [
  { kind: 'orders', label: 'Laporan Order Penjualan', to: '/reports/orders', icon: 'LO', permission: 'distribution.orders.view', menuPermission: 'm.distribusi.os.view', permissionAliases: ['m.distribusi.or.view'], description: 'Pantau semua pesanan SO, nilai order, dan status proses berdasarkan tanggal order.' },
  { kind: 'sales', label: 'Laporan Penjualan', to: '/reports/sales', icon: 'LPJ', permission: 'distribution.invoices.view', menuPermission: 'm.distribusi.fk.view', permissionAliases: ['distribution.orders.view', 'm.distribusi.os.view', 'm.distribusi.iv.view'], description: 'Nilai faktur SO yang sudah terkirim, beserta diskon, DPP, dan PPN.' },
  { kind: 'purchases', label: 'Laporan Pembelian', to: '/reports/purchases', icon: 'LPB', permission: 'purchase.orders.view', menuPermission: 'm.purchase.po.view', permissionAliases: ['m.purchase.lp.view'], description: 'Pembelian dari penerimaan yang sudah difinalisasi, termasuk rincian diskon dan pajak yang tersimpan.' }
];

export const purchasingSteps = [
  { label: 'Buat Purchase Order', purpose: 'Membuat pesanan pembelian berisi cabang, principal, produk, dan jumlah barang.', result: 'Masuk tahap Approval Purchase Order.' },
  { label: 'Purchase Order', purpose: 'Mencari, memantau status, membuka detail produk/UOM, diskon, dan estimasi HPP; merevisi PO yang masih diizinkan.', result: 'Daftar dan rincian pesanan; bukan penerimaan barang.' },
  { label: 'Approval Purchase Order', purpose: 'Memeriksa dan menyetujui pesanan yang akan diproses principal.', result: 'PO disetujui → bisa dipilih pada penerimaan barang.' },
  { label: 'Input Penerimaan Barang', purpose: 'Catat barang yang datang berdasarkan PO. Penerimaan dapat dilakukan bertahap.', result: 'Penerimaan dicatat untuk diperiksa dan difinalisasi.' },
  { label: 'Finalisasi Purchase Order', purpose: 'Memastikan jumlah, diskon, biaya, pajak, dan jatuh tempo penerimaan sebelum dibukukan.', result: 'Nilai final penerimaan dan dasar pembentukan tagihan.' },
  { label: 'Tagihan Purchase Order', purpose: 'Memantau hutang pembelian serta memproses tagihan dan pembayarannya sesuai hak akses.', result: 'Status tagihan dan pelunasan pembelian.' },
  { label: 'Laporan Pembelian', purpose: 'Melihat realisasi penerimaan yang sudah difinalisasi dalam periode pilihan.', result: 'Satu baris per penerimaan, bukan per PO atau satuan produk.' }
];

export function jakartaPeriod(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const values = Object.fromEntries(parts.map(p => [p.type, p.value]));
  const dateTo = `${values.year}-${values.month}-${values.day}`;
  return { dateFrom: dateTo.slice(0, 8) + '01', dateTo };
}

export function reportColumns(kind) {
  const columns = [
    { key: 'tanggal', label: 'Tanggal' }, { key: 'nomor', label: kind === 'purchases' ? 'Penerimaan' : kind === 'sales' ? 'Faktur' : 'Order' },
    { key: 'referensi', label: kind === 'purchases' ? 'PO' : 'Referensi' },
    { key: 'perusahaan', label: 'Perusahaan' }, { key: 'cabang', label: 'Cabang' }, { key: 'principal', label: 'Principal' }
  ];
  if (kind !== 'purchases') columns.push({ key: 'customer', label: 'Customer' }, { key: 'sales', label: 'Sales' });
  columns.push({ key: 'status_label', label: 'Status' });
  const currency = value => value == null ? '—' : `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(value))}`;
  const amounts = kind === 'orders' ? ['diskon', 'total'] : ['bruto', 'diskon', 'dpp', 'ppn', ...(kind === 'purchases' ? ['biaya'] : []), 'total'];
  const labels = { bruto: 'Bruto', diskon: 'Diskon', dpp: 'DPP', ppn: 'PPN', biaya: 'Biaya lain', total: 'Total' };
  columns.push(...amounts.map(key => ({ key, label: labels[key], render: row => currency(row[key]) })));
  return columns;
}