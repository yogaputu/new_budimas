import { navigationSections } from '@/shared/constants/navigation';
import { hasMenuAction } from '@/utils/permissionAccess';

function findItem(items, path) {
  for (const item of items) {
    if (item.to === path) return item;
    const child = findItem(item.children || [], path);
    if (child) return child;
  }
  return null;
}

// Use the exact same menu resource as Access → Roles. Never cross-map
// different menus that happen to share a legacy permission.
export function hasRouteAction(auth, path, action, legacyResource = '', legacyAction = action) {
  const item = findItem(navigationSections.flatMap(section => section.items), path);
  if (!item?.menuPermission) return false;
  return hasMenuAction(auth, item.menuPermission.replace(/\.view$/, ''), action, legacyResource, legacyAction);
}
