// Keep action aliases aligned with API apps/lib/program_permissions.py.
export const programPermissions = {
  kasbon: {
    view: ['promo.kasbon.view', 'distribution.orders.view', 'supervisor-sales.kasbon.approve', 'm.promo.ak.view', 'm.supervisor-sales.kb.view'],
    create: ['promo.kasbon.create', 'distribution.orders.create', 'm.promo.ak.create'],
    update: ['promo.kasbon.update', 'distribution.orders.update', 'm.promo.ak.update'],
    approve: ['promo.kasbon.approve', 'supervisor-sales.kasbon.approve', 'm.supervisor-sales.kb.approve'],
    disburse: ['promo.kasbon.disburse', 'finance.cashier-expenses.approve']
  },
  promo: {
    view: ['promo.claims.view', 'distribution.orders.view', 'm.promo.jk.view', 'm.promo.ap.view'],
    create: ['promo.claims.create', 'distribution.orders.create', 'm.promo.jk.create'],
    update: ['promo.claims.update', 'distribution.orders.update', 'm.promo.jk.update'],
    approve: ['promo.claims.approve', 'supervisor-sales.promo.approve', 'm.promo.ap.approve']
  },
  claims: {
    view: ['purchase.principal-claims.view', 'm.purchase.kpr.view'],
    create: ['purchase.principal-claims.create', 'm.purchase.kpr.create'],
    update: ['purchase.principal-claims.update', 'm.purchase.kpr.update'],
    settle: ['purchase.principal-claims.settle', 'm.purchase.kpr.approve']
  }
};

export function canProgramAction(auth, kind, action) {
  if (!auth || typeof auth.hasPermission !== 'function') return false;
  const candidates = programPermissions[kind]?.[action] || [];
  const permissions = Array.isArray(auth.permissions) ? auth.permissions : [];
  const usesMenuPermissions = permissions.some(permission =>
    permission === '*' || String(permission).startsWith('m.')
  );
  const eligible = usesMenuPermissions && candidates.some(permission => String(permission).startsWith('m.'))
    ? candidates.filter(permission => String(permission).startsWith('m.'))
    : candidates.filter(permission => !String(permission).startsWith('m.'));
  return eligible.some(permission => auth.hasPermission(permission));
}
