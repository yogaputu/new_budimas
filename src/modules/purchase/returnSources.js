// Never feed a flat/old API response into the grouped receipt template.
export function groupedReturnSources(result) {
  if (result?.group_by !== 'receipt' || !Array.isArray(result.rows) || result.rows.some(row =>
    !row || !row.receipt_key || !Array.isArray(row.purchase_order_ids) || !Array.isArray(row.items))) {
    throw new Error('Format penerimaan PO belum sesuai versi ERP. Muat ulang halaman; jika tetap terjadi, hubungi admin untuk sinkronisasi API.');
  }
  return { rows: result.rows, has_more: Boolean(result.has_more) };
}
