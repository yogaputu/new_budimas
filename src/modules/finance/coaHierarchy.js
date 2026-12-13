// A parent balance already includes its descendants. Only the highest selected
// rows contribute to the summary; searching a child alone still counts it.
export function summarizeCoa(rows, catalog = rows) {
  const selected = new Set(rows.map(row => String(row.id_coa)));
  const byId = new Map(catalog.map(row => [String(row.id_coa), row]));
  const covered = row => {
    if (Array.isArray(row.ancestor_ids)) return row.ancestor_ids.some(id => selected.has(String(id)));
    let parent = row.parent_id;
    const visited = new Set([String(row.id_coa)]);
    while (parent && !visited.has(String(parent))) {
      if (selected.has(String(parent))) return true;
      visited.add(String(parent));
      parent = byId.get(String(parent))?.parent_id;
    }
    return false;
  };
  return rows.filter(row => !covered(row)).reduce((sum, row) => ({
    totalDebit: sum.totalDebit + Number(row.total_debit || 0),
    totalKredit: sum.totalKredit + Number(row.total_kredit || 0),
    saldoAkhir: sum.saldoAkhir + Number(row.saldo_akhir || 0)
  }), { totalDebit: 0, totalKredit: 0, saldoAkhir: 0 });
}
