// Match the sales master flag, not the status of an order, LPH, or user role.
// Unknown status is excluded from choices; historical source rows stay intact.
export function isActiveSales(row) {
  const value = row?.is_active;
  return value === true || value === 1 || (typeof value === 'string' && ['true', 't', '1'].includes(value.trim().toLowerCase()));
}

export function activeSalesRows(rows = []) {
  return Array.isArray(rows) ? rows.filter(isActiveSales) : [];
}
