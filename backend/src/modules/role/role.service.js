import { AppError } from '../../common/error/AppError.js';
import * as repo from './role.repository.js';
import { prisma } from '../../lib/prisma.js';
import { ADMIN_ESSENTIAL_PERMISSIONS, effectivePermissions, inheritedPermissions, permissionOverridesInclude } from '../../common/permissions.js';

export async function getRolesMatrix() {
  const [roles, groups] = await Promise.all([
    repo.findAllRoles(),
    repo.findAllPermissionGroups(),
  ]);

  const formattedRoles = roles.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    isSystem: r.isSystem,
    userCount: r._count.users,
    assignedPermissionIds: r.permissions.map((rp) => rp.permissionId),
  }));

  return {
    roles: formattedRoles,
    permissionGroups: groups,
  };
}

export async function updatePermissions(roleId, adminId, payload) {
  const role = await repo.findRoleById(roleId);
  if (!role) {
    throw new AppError(404, 'ROLE_NOT_FOUND', 'Vai trò không tồn tại');
  }

  // Không cho gỡ quyền cốt lõi khỏi ADMIN (tránh tự khóa hệ thống)
  if (role.code === 'ADMIN') {
    const essential = ADMIN_ESSENTIAL_PERMISSIONS;
    const codes = await repo.findPermissionCodesByIds(payload.permissionIds || []);
    const missing = essential.filter((c) => !codes.includes(c));
    if (missing.length) {
      throw new AppError(
        400,
        'ADMIN_ESSENTIAL_PERMISSIONS',
        `Không thể gỡ các quyền bắt buộc của Admin: ${missing.join(', ')}`,
      );
    }
  }

  return repo.updateRolePermissions({
    adminId,
    roleId,
    permissionIds: payload.permissionIds,
  });
}

async function loadUserPermissions(db, userId) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true, fullName: true, email: true, isActive: true,
      role: { select: { code: true, name: true, permissions: { include: { permission: true } } } },
      permissionOverrides: { ...permissionOverridesInclude, orderBy: { permissionId: 'asc' } },
    },
  });
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'Người dùng không tồn tại');
  return user;
}

function permissionScope(role, group, code) {
  if (group === 'AUTH_ACCOUNT') return role === 'ADMIN';
  if (group === 'STATISTIC_REPORT' || ['STOCK_RECEIPT_APPROVE', 'STOCK_ISSUE_APPROVE', 'RETURN_MANAGE'].includes(code)) {
    return role === 'SHOP_OWNER';
  }
  return role === 'STAFF' || role === 'SHOP_OWNER';
}

function permissionView(user, groups) {
  const inherited = inheritedPermissions(user);
  return {
    user: { id: user.id, fullName: user.fullName, email: user.email, isActive: user.isActive, role: user.role.code, roleName: user.role.name },
    overrides: user.permissionOverrides.map(({ permissionId, allowed }) => ({ permissionId, allowed })),
    permissionGroups: groups.map((group) => ({
      id: group.id,
      name: group.name,
      permissions: group.permissions.map((permission) => {
        const applicable = permissionScope(user.role.code, group.code, permission.code);
        const legacy = ['RETURN_MANAGE', 'STOCK_ISSUE_MANAGE'].includes(permission.code);
        const essential = user.role.code === 'ADMIN' && ADMIN_ESSENTIAL_PERMISSIONS.includes(permission.code);
        return {
          id: permission.id,
          name: permission.name,
          code: permission.code,
          applicable,
          legacy,
          inherited: inherited.has(permission.code),
          restriction: !applicable ? 'Ngoài phạm vi của vai trò'
            : essential ? 'Quyền bắt buộc của quản trị viên'
              : legacy ? 'Chức năng này hiện được kiểm tra theo vai trò hoặc quyền khác' : null,
        };
      }),
    })),
    effectivePermissions: effectivePermissions(user),
  };
}

export async function getUserPermissions(userId) {
  const [user, groups] = await Promise.all([loadUserPermissions(prisma, userId), repo.findAllPermissionGroups()]);
  return permissionView(user, groups);
}

function sameOverrides(left, right) {
  const rightById = new Map(right.map(({ permissionId, allowed }) => [permissionId, allowed]));
  return left.length === right.length && left.every(({ permissionId, allowed }) => rightById.get(permissionId) === allowed);
}

export async function updateUserPermissions(userId, actorId, { overrides, previousOverrides }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    const user = await loadUserPermissions(tx, userId);
    const groups = await tx.permissionGroup.findMany({
      include: { permissions: { orderBy: { id: 'asc' } } }, orderBy: { id: 'asc' },
    });
    const current = permissionView(user, groups);
    if (sameOverrides(current.overrides, overrides)) return current;
    if (!sameOverrides(current.overrides, previousOverrides)) {
      throw new AppError(409, 'PERMISSION_CONFLICT', 'Quyền đã được cập nhật ở nơi khác. Hãy tải lại trước khi lưu.');
    }
    const permissions = new Map(current.permissionGroups.flatMap((group) => group.permissions.map((permission) => [permission.id, permission])));
    for (const { permissionId } of overrides) {
      const permission = permissions.get(permissionId);
      if (!permission || permission.restriction) {
        throw new AppError(400, 'PERMISSION_NOT_EDITABLE', permission?.restriction || 'Quyền không tồn tại');
      }
    }
    await tx.userPermissionOverride.deleteMany({ where: { userId } });
    if (overrides.length) {
      await tx.userPermissionOverride.createMany({ data: overrides.map((override) => ({ ...override, userId })) });
    }
    await tx.auditLog.create({
      data: { actorId, action: 'CHANGE_PERMISSIONS', entityType: 'User', entityId: userId, details: { before: current.overrides, after: overrides } },
    });
    return permissionView(await loadUserPermissions(tx, userId), groups);
  });
}
