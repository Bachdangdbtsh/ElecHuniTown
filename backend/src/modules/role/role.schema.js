import { z } from 'zod';

export const updateRolePermissionsSchema = z.object({
  permissionIds: z.array(z.number().int()).min(0, 'Danh sách quyền không hợp lệ'),
});

const overrides = z.array(z.object({
  permissionId: z.number().int().positive().max(2147483647),
  allowed: z.boolean(),
})).max(500).refine((items) => new Set(items.map(({ permissionId }) => permissionId)).size === items.length,
  'Mỗi quyền chỉ được xuất hiện một lần');

export const updateUserPermissionsSchema = z.object({
  overrides,
  previousOverrides: overrides,
});
