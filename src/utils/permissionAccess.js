// Only keep legacy spellings that refer to the same resource and action.
// Cross-resource aliases make independently configured permissions bleed into
// one another (for example, User create granting Role create).
export const legacyPermissionAliases = Object.freeze({
  'master.plafons.view': ['master_plafons.view'],
  'master.principal-rules.view': ['master_principal_rules.view'],
  'master.customer-product-rules.view': ['master_customer_product_rules.view'],
  'master.user-features.view': ['master_user_features.view'],
  'master.position-features.view': ['master_position_features.view'],
  'stock-opname.view': ['stock_opname.view', 'stock-opname', 'stock_opname', '/stock-opname'],
  'stock-opname.create': ['stock_opname.create', 'stock-opname.create'],
  'stock-transfer.view': ['stock_transfer.view', 'stock-transfer', 'stock_transfer', '/stock-transfer'],
  'stock-transfer.create': ['stock_transfer.create', 'stock-transfer.create'],
  'wms.view': ['wms', '/wms'],
  'm.data-tools.md.view': ['m.data-tools.dm.view']
});

export function hasExplicitPermission(permissions, permission) {
  if (!permission) return true;
  if (!Array.isArray(permissions)) return false;
  if (permissions.includes('*')) return true;

  const accepted = new Set([
    permission,
    permission.replace(/-/g, '_'),
    ...(legacyPermissionAliases[permission] || [])
  ]);
  return permissions.some((granted) => accepted.has(granted));
}

export function hasMenuAction(auth, menuResource, action, legacyResource = '', legacyAction = action) {
  if (!auth || !menuResource || !action) return false;
  const permissions = Array.isArray(auth.permissions) ? auth.permissions : [];
  const usesMenuPermissions = permissions.some((permission) =>
    permission === '*' || String(permission).startsWith('m.')
  );
  const resource = usesMenuPermissions || !legacyResource ? menuResource : legacyResource;
  return auth.hasPermission(`${resource}.${resource === menuResource ? action : legacyAction}`);
}

export function hasPermissionForMode(auth, { menuPermissions = [], legacyPermissions = [] } = {}) {
  if (!auth || typeof auth.hasPermission !== 'function') return false;
  const permissions = Array.isArray(auth.permissions) ? auth.permissions : [];
  const usesMenuPermissions = permissions.some((permission) =>
    permission === '*' || String(permission).startsWith('m.')
  );
  const candidates = usesMenuPermissions ? menuPermissions : legacyPermissions;
  return candidates.some((permission) => auth.hasPermission(permission));
}

export function canAccessNavigationRoute({
  permissions = [],
  routePermission = '',
  menuPermission = '',
  permissionAliases = [],
  hasPermission = (permission) => hasExplicitPermission(permissions, permission)
} = {}) {
  const aliasesGranted = permissionAliases.some((permission) => hasPermission(permission));
  const usesMenuPermissions = permissions.some((permission) =>
    permission === '*' || String(permission).startsWith('m.')
  );

  if (menuPermission && usesMenuPermissions) {
    return hasPermission(menuPermission);
  }

  return !routePermission
    || hasPermission(routePermission)
    || aliasesGranted
    || Boolean(menuPermission && hasPermission(menuPermission));
}

// New action gates apply to current master jabatan only. Existing legacy accounts
// retain their previous UI behaviour; server authentication remains mandatory.
export function hasActiveRoleAction(auth, resource, action) {
  if (!auth?.user) return false;
  if (!String(auth.user.jabatan?.nama || auth.user.nama_jabatan || '').trim()) return true;
  return hasMenuAction(auth, resource, action);
}
