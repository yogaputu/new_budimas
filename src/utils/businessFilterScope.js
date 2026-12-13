import { getLoginBranchIds, getLoginCompanyIds, isSuperUser, scopeRowsByLoginBranch } from '@/utils/accessScope';

// A multi-scope account is not a superuser: only its filter lock is relaxed.
export function isCompanyScopeLocked(auth) {
  return !isSuperUser(auth) && getLoginCompanyIds(auth?.user).length === 1;
}

export function isBranchScopeLocked(auth) {
  if (isSuperUser(auth)) return false;
  const ids = new Set(getLoginBranchIds(auth?.user));
  for (const row of auth?.user?.supervised_sales || []) {
    const id = row.id_cabang || row.cabang_id || row.branch_id;
    if (id) ids.add(String(id));
  }
  return ids.size === 1;
}

export function scopeBranchMasterRows(rows, auth) {
  return scopeRowsByLoginBranch(rows.map(row => ({
    ...row, id_cabang: row.id ?? row.id_cabang ?? row.cabang_id ?? row.branch_id
  })), auth);
}
