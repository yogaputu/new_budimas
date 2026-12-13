import { navigationSections } from './navigation';

export const permissionActions = [
  { key: 'view', label: 'Lihat' },
  { key: 'create', label: 'Tambah' },
  { key: 'update', label: 'Edit' },
  { key: 'delete', label: 'Hapus' },
  { key: 'approve', label: 'Approve' },
  { key: 'map', label: 'Petakan' },
  { key: 'print', label: 'Cetak' },
  { key: 'export', label: 'Export' }
];

function titleCase(value = '') {
  return String(value)
    .replace(/[-_.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function resolveBaseCode(permission) {
  if (!permission) return '';
  return permission.endsWith('.view') ? permission.slice(0, -5) : permission;
}

function resolveModuleName(sectionTitle, permission) {
  if (sectionTitle && sectionTitle !== 'Overview') return sectionTitle;
  const moduleCode = String(permission || '').split('.')[0] || sectionTitle || 'General';
  return titleCase(moduleCode);
}

export function buildPermissionDefinitions() {
  const resources = new Map();

  navigationSections.forEach((section) => {
    collectPermissionItems(section, section.items, resources);
  });

  resources.set('m.master-data.outlet-registration', {
    module: 'Master Data',
    label: 'Pengajuan Pendaftaran Toko dari Sales Mobile',
    baseCode: 'm.master-data.outlet-registration',
    actions: ['create'],
    legacyPermission: null
  });

  return [...resources.values()].map((resource) => ({
    ...resource,
    permissions: resource.actions.map((action) => ({
      action,
      code: `${resource.baseCode}.${action}`,
      label: permissionActions.find((item) => item.key === action)?.label || titleCase(action)
    }))
  }));
}

export const rolePermissionDefinitions = buildPermissionDefinitions();

function collectPermissionItems(section, items = [], resources = []) {
  items.forEach((item) => {
    if (item.menuPermission) {
      const baseCode = resolveBaseCode(item.menuPermission);
      const existing = resources.get(baseCode);
      const actions = item.actions || (section.title === 'Overview' ? ['view'] : permissionActions.map((action) => action.key));

      if (existing) {
        existing.actions = [...new Set([...existing.actions, ...actions])];
        if (!existing.legacyPermission && item.permission) existing.legacyPermission = item.permission;
      } else {
        resources.set(baseCode, {
          module: resolveModuleName(section.title, item.permission),
          label: item.label,
          baseCode,
          actions: [...new Set(actions)],
          legacyPermission: item.permission || null
        });
      }
    }

    if (Array.isArray(item.children) && item.children.length) {
      collectPermissionItems(section, item.children, resources);
    }
  });
}
