// Keep one identity for an unchanged network retry; a changed payload is a new attempt.
export function saveAttempt(previous, payload) {
  const fingerprint = JSON.stringify(payload);
  return previous?.fingerprint === fingerprint ? previous : { fingerprint, id: crypto.randomUUID() };
}

export function depositGroup(rows) {
  return rows.length > 0 && rows.every(row => row.kind === 'CASH' && ['id_sales', 'id_perusahaan', 'id_cabang', 'id_principal', 'kind']
    .every(key => String(row[key]) === String(rows[0][key])));
}
