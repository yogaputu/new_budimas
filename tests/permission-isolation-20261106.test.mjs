import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canAccessNavigationRoute, hasExplicitPermission, hasMenuAction, hasPermissionForMode } from '../src/utils/permissionAccess.js';

function mockAuth(permissions) {
  return {
    permissions,
    hasPermission(permission) {
      return hasExplicitPermission(this.permissions, permission);
    }
  };
}

test('role management permission is independent from user management', () => {
  assert.equal(hasExplicitPermission(['master.users.create'], 'master.roles.create'), false);
  assert.equal(hasExplicitPermission(['master.user-features.view'], 'master.roles.view'), false);
  assert.equal(hasExplicitPermission(['master.position-features.view'], 'master.roles.view'), false);
});

test('master resource view permissions do not unlock neighboring resources', () => {
  assert.equal(hasExplicitPermission(['master.customers.view'], 'master.plafons.view'), false);
  assert.equal(hasExplicitPermission(['master.products.view'], 'master.principal-rules.view'), false);
  assert.equal(hasExplicitPermission(['master.customers.view'], 'master.customer-product-rules.view'), false);
  assert.equal(hasExplicitPermission(['master.users.view'], 'master.user-features.view'), false);
  assert.equal(hasExplicitPermission(['master.users.view'], 'master.positions.view'), false);
  assert.equal(hasExplicitPermission(['master.sales.view'], 'master.sales-supervisors.view'), false);
});

test('master user actions require the server-provided permission list', () => {
  const auth = readFileSync(new URL('../src/app/stores/auth.js', import.meta.url), 'utf8');
  assert(!auth.includes('roleCanAccessPermission'));
  assert.match(auth, /return hasExplicitPermission\(this\.permissions, permission\)/);

  for (const [page, resource] of [
    ['PositionsPage.vue', 'master.positions'],
    ['DepartmentsPage.vue', 'master.departments'],
    ['SalesTypesPage.vue', 'master.sales-types'],
    ['UsersPage.vue', 'master.users'],
    ['SalesPage.vue', 'master.sales'],
    ['SalesSupervisorMapPage.vue', 'master.sales-supervisors']
  ]) {
    const source = readFileSync(new URL(`../src/modules/master/pages/${page}`, import.meta.url), 'utf8');
    assert(source.includes(resource), `${page} legacy resource mapping`);
    assert.match(source, /hasMenuAction/, `${page} must use the shared exact-action permission helper`);
  }
});

test('a stock view or WMS view grant cannot imply stock opname creation', () => {
  assert.equal(hasExplicitPermission(['stock_opname'], 'stock-opname.create'), false);
  assert.equal(hasExplicitPermission(['stock-opname.view'], 'stock-opname.create'), false);
  assert.equal(hasExplicitPermission(['stock-transfer.view'], 'wms.view'), false);
});

test('exact and same-action legacy spellings continue to work', () => {
  assert.equal(hasExplicitPermission(['master.roles.create'], 'master.roles.create'), true);
  assert.equal(hasExplicitPermission(['master_principal_rules.view'], 'master.principal-rules.view'), true);
  assert.equal(hasExplicitPermission(['stock_opname.create'], 'stock-opname.create'), true);
  assert.equal(hasExplicitPermission(['*'], 'finance.journals.delete'), true);
});

test('granular menu permissions do not inherit legacy aliases or neighboring CRUD rights', () => {
  const auth = mockAuth(['m.master-data.us.view', 'master.sales.create']);
  assert.equal(hasMenuAction(auth, 'm.master-data.sl', 'create', 'master.sales'), false);
  assert.equal(hasMenuAction(auth, 'm.master-data.us', 'create', 'master.users'), false);
  assert.equal(hasMenuAction(auth, 'm.master-data.us', 'view', 'master.users'), true);
});

test('legacy-only accounts retain same-resource fallback while granular accounts use menu resource', () => {
  assert.equal(hasMenuAction(mockAuth(['master.departments.create']), 'm.master-data.dp', 'create', 'master.departments'), true);
  assert.equal(hasMenuAction(mockAuth(['m.master-data.dp.view', 'master.departments.create']), 'm.master-data.dp', 'create', 'master.departments'), false);
});

test('PO payment actions require bill permission and cannot inherit the tax menu', () => {
  const allowed = (permissions) => hasPermissionForMode(mockAuth(permissions), {
    menuPermissions: ['m.purchase.tp.update'],
    legacyPermissions: ['purchase.bills.update', 'finance.payables.update']
  });
  assert.equal(allowed(['m.purchase.tp.view', 'purchase.bills.update']), false);
  assert.equal(allowed(['m.finance.pj.update']), false);
  assert.equal(allowed(['m.purchase.tp.update']), true);
  assert.equal(allowed(['purchase.bills.update']), true);
  assert.equal(allowed(['finance.payables.update']), true);
  assert.equal(allowed(['*']), true);
});

test('navigation uses the exact menu permission once the account has granular permissions', () => {
  assert.equal(canAccessNavigationRoute({
    permissions: ['m.master-data.us.view', 'master.sales.view'],
    routePermission: 'master.sales.view',
    menuPermission: 'm.master-data.sl.view',
    permissionAliases: ['master.sales.view']
  }), false);
  assert.equal(canAccessNavigationRoute({
    permissions: ['master.sales.view'],
    routePermission: 'master.sales.view',
    menuPermission: 'm.master-data.sl.view',
    permissionAliases: []
  }), true);
});

test('Kasbon create route and navigation require its menu view grant for granular accounts', () => {
  const permissions = ['m.promo.kk.view', 'distribution.orders.view'];
  assert.equal(canAccessNavigationRoute({
    permissions,
    routePermission: 'distribution.orders.view',
    menuPermission: 'm.promo.ak.view'
  }), false);
  assert.equal(canAccessNavigationRoute({
    permissions: ['m.promo.ak.view', 'distribution.orders.view'],
    routePermission: 'distribution.orders.view',
    menuPermission: 'm.promo.ak.view'
  }), true);
});

test('sidebar menu visibility follows the same exact-menu rule as route guards', () => {
  const auth = readFileSync(new URL('../src/app/stores/auth.js', import.meta.url), 'utf8');
  assert.match(auth, /if \(usesMenuPermissions\) return this\.hasPermission\(item\.menuPermission\);/);
  assert.doesNotMatch(auth, /permissionAliases\.some\(\(permission\) => this\.hasPermission\(permission\)\)\)\) \{\s*return true;/);
});
