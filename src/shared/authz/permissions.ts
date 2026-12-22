import type { WorkspaceRole } from '../domain/workspace-role.js';

export const PERMISSIONS = [
  'workspace:read',
  'workspace:update',
  'workspace:delete',
  'workspace:manage_members',
  'preferences:read',
  'preferences:update',
  'accounts:read',
  'accounts:write',
  'transactions:read',
  'transactions:write',
  'transactions:reverse',
  'categories:read',
  'categories:write',
  'budgets:read',
  'budgets:write',
  'debts:read',
  'debts:write',
  'goals:read',
  'goals:write',
  'analytics:read',
  'notifications:read',
  'notifications:write',
  'reports:export',
  'audit_logs:read',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_RANK: Readonly<Record<WorkspaceRole, number>> = {
  MEMBER: 1,
  ADMIN: 2,
  OWNER: 3,
};

const MEMBER_PERMISSIONS: readonly Permission[] = [
  'workspace:read',
  'preferences:read',
  'preferences:update',
  'accounts:read',
  'transactions:read',
  'transactions:write',
  'categories:read',
  'budgets:read',
  'debts:read',
  'goals:read',
  'analytics:read',
  'notifications:read',
  'notifications:write',
  'reports:export',
];

const ADMIN_PERMISSIONS: readonly Permission[] = PERMISSIONS.filter(
  (permission) => permission !== 'workspace:delete',
);

/**
 * Matriz declarativa de permisos por rol. Todo endpoint protegido consulta esta única
 * fuente de verdad en lugar de duplicar condicionales en controladores.
 */
export const ROLE_PERMISSIONS: Readonly<Record<WorkspaceRole, ReadonlySet<Permission>>> = {
  OWNER: new Set<Permission>(PERMISSIONS),
  ADMIN: new Set<Permission>(ADMIN_PERMISSIONS),
  MEMBER: new Set<Permission>(MEMBER_PERMISSIONS),
};

export function hasPermission(role: WorkspaceRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function hasAllPermissions(role: WorkspaceRole, required: readonly Permission[]): boolean {
  return required.every((permission) => hasPermission(role, permission));
}

export function hasMinRole(role: WorkspaceRole, minRole: WorkspaceRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minRole];
}

export function permissionsForRole(role: WorkspaceRole): Permission[] {
  return PERMISSIONS.filter((permission) => ROLE_PERMISSIONS[role].has(permission));
}
