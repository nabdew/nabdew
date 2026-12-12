import type { AdminRole } from './types';

/**
 * Server-side permission map. Roles are assigned only by the provisioning CLI;
 * no request body or token claim can change them.
 */
export const ADMIN_PERMISSIONS = [
  'users:read',
  'users:write',
  'admins:read',
  'admins:manage'
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<AdminRole, readonly AdminPermission[]> = {
  super_admin: ADMIN_PERMISSIONS,
  admin: ['users:read', 'users:write', 'admins:read'],
  support: ['users:read']
};

export function permissionsFor(role: AdminRole): AdminPermission[] {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

export function hasPermissions(role: AdminRole, required: readonly AdminPermission[]): boolean {
  const granted = ROLE_PERMISSIONS[role] ?? [];
  return required.every((permission) => granted.includes(permission));
}
