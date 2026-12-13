export function canCreatePurchase(auth, branchRequest = false) {
  const base = branchRequest ? ['purchase.branch-requests', 'm.purchase.brc'] : ['purchase.orders', 'm.purchase.ip'];
  return base.some(code => auth.hasPermission(`${code}.create`));
}
