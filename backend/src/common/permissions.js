export const ADMIN_ESSENTIAL_PERMISSIONS = ['USER_VIEW', 'ROLE_MANAGE', 'CHANGE_REQUEST_REVIEW'];

// Defaults used by routes that accept either a permission or a legacy role grant.
const roleDefaults = {
  STAFF: ['INVENTORY_VIEW', 'SUPPLIER_MANAGE', 'STOCK_RECEIPT_CREATE', 'STOCK_ISSUE_CREATE'],
  SHOP_OWNER: ['STOCK_RECEIPT_CREATE', 'STOCK_ISSUE_CREATE'],
};

export const permissionOverridesInclude = {
  select: { permissionId: true, allowed: true, permission: { select: { code: true } } },
};

export function inheritedPermissions(user) {
  return new Set([
    ...(user.role?.permissions ?? []).map(({ permission }) => permission.code),
    ...(roleDefaults[user.role?.code] ?? []),
  ]);
}

export function effectivePermissions(user) {
  const permissions = inheritedPermissions(user);
  for (const { permission, allowed } of user.permissionOverrides ?? []) {
    if (allowed) permissions.add(permission.code);
    else permissions.delete(permission.code);
  }
  return [...permissions];
}
