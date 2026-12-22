import { describe, expect, it } from 'vitest';
import { evaluateAuthorization } from '../../src/shared/authz/authorize.js';
import {
  hasAllPermissions,
  hasMinRole,
  hasPermission,
  PERMISSIONS,
  type Permission,
  permissionsForRole,
  ROLE_PERMISSIONS,
} from '../../src/shared/authz/permissions.js';
import {
  requireWorkspace,
  type WorkspaceMembership,
  type WorkspaceMembershipReader,
} from '../../src/shared/authz/require-workspace.js';
import type { WorkspaceRole } from '../../src/shared/domain/workspace-role.js';

const USER_ID = '0195c3a8-7b1e-7a2c-9d4e-123456789abc';
const WORKSPACE_A = '0195c3a8-7b1e-7a2c-9d4e-abcdef123456';
const WORKSPACE_B = '0195c3a8-7b1e-7a2c-9d4e-fedcba654321';

function membership(role: WorkspaceRole, workspaceId = WORKSPACE_A): WorkspaceMembership {
  return {
    workspaceId,
    workspaceName: 'Espacio Demo',
    baseCurrency: 'COP',
    timezone: 'America/Bogota',
    role,
  };
}

describe('Matriz RBAC declarativa', () => {
  it('OWNER posee todos los permisos declarados', () => {
    for (const permission of PERMISSIONS) {
      expect(hasPermission('OWNER', permission)).toBe(true);
    }
    expect(permissionsForRole('OWNER')).toEqual([...PERMISSIONS]);
  });

  it('ADMIN posee todos los permisos excepto workspace:delete', () => {
    for (const permission of PERMISSIONS) {
      const expected = permission !== 'workspace:delete';
      expect(hasPermission('ADMIN', permission)).toBe(expected);
    }
    expect(ROLE_PERMISSIONS.ADMIN.has('workspace:delete')).toBe(false);
    expect(ROLE_PERMISSIONS.ADMIN.has('workspace:manage_members')).toBe(true);
    expect(ROLE_PERMISSIONS.ADMIN.has('audit_logs:read')).toBe(true);
  });

  it('MEMBER tiene permisos de lectura y operación básica sin administración', () => {
    const allowedForMember = new Set<Permission>([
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
    ]);

    for (const permission of PERMISSIONS) {
      expect(hasPermission('MEMBER', permission)).toBe(allowedForMember.has(permission));
    }
  });

  it('hasAllPermissions y hasMinRole respetan la jerarquía OWNER > ADMIN > MEMBER', () => {
    expect(hasAllPermissions('ADMIN', ['accounts:read', 'accounts:write'])).toBe(true);
    expect(hasAllPermissions('MEMBER', ['accounts:read', 'accounts:write'])).toBe(false);

    expect(hasMinRole('OWNER', 'MEMBER')).toBe(true);
    expect(hasMinRole('OWNER', 'ADMIN')).toBe(true);
    expect(hasMinRole('ADMIN', 'ADMIN')).toBe(true);
    expect(hasMinRole('ADMIN', 'OWNER')).toBe(false);
    expect(hasMinRole('MEMBER', 'ADMIN')).toBe(false);
  });
});

describe('requireWorkspace', () => {
  const reader: WorkspaceMembershipReader = {
    async findMembership(userId, workspaceId) {
      if (userId === USER_ID && workspaceId === WORKSPACE_A) {
        return membership('OWNER', WORKSPACE_A);
      }
      return null;
    },
    async findPrimaryMembership(userId) {
      return userId === USER_ID ? membership('OWNER', WORKSPACE_A) : null;
    },
  };

  it('resuelve el espacio primario cuando no se solicita uno explícito', async () => {
    const result = await requireWorkspace({ userId: USER_ID, reader });
    expect(result).toEqual({ ok: true, workspace: membership('OWNER', WORKSPACE_A) });
  });

  it('devuelve NO_WORKSPACE_MEMBERSHIP cuando el usuario no tiene espacios', async () => {
    const result = await requireWorkspace({ userId: 'otro-usuario', reader });
    expect(result).toEqual({ ok: false, reason: 'NO_WORKSPACE_MEMBERSHIP' });
  });

  it('acepta un workspaceId válido del propio usuario', async () => {
    const result = await requireWorkspace({
      userId: USER_ID,
      requestedWorkspaceId: WORKSPACE_A,
      reader,
    });
    expect(result).toEqual({ ok: true, workspace: membership('OWNER', WORKSPACE_A) });
  });

  it('rechaza con WORKSPACE_FORBIDDEN un workspace ajeno o inexistente', async () => {
    const result = await requireWorkspace({
      userId: USER_ID,
      requestedWorkspaceId: WORKSPACE_B,
      reader,
    });
    expect(result).toEqual({ ok: false, reason: 'WORKSPACE_FORBIDDEN' });
  });

  it('rechaza con WORKSPACE_FORBIDDEN sin consultar la base si el ID no es UUID válido', async () => {
    let called = false;
    const trackingReader: WorkspaceMembershipReader = {
      async findMembership() {
        called = true;
        return null;
      },
      async findPrimaryMembership() {
        called = true;
        return null;
      },
    };

    const result = await requireWorkspace({
      userId: USER_ID,
      requestedWorkspaceId: 'no-es-uuid',
      reader: trackingReader,
    });

    expect(result).toEqual({ ok: false, reason: 'WORKSPACE_FORBIDDEN' });
    expect(called).toBe(false);
  });
});

describe('evaluateAuthorization', () => {
  it('permite acceso cuando cumple minRole y permisos requeridos', () => {
    expect(
      evaluateAuthorization({
        workspace: membership('ADMIN'),
        minRole: 'ADMIN',
        requiredPermissions: ['workspace:update', 'workspace:manage_members'],
      }),
    ).toEqual({ allowed: true });
  });

  it('rechaza con INSUFFICIENT_ROLE si falta un permiso o rol mínimo', () => {
    expect(
      evaluateAuthorization({
        workspace: membership('MEMBER'),
        requiredPermissions: ['workspace:update'],
      }),
    ).toEqual({ allowed: false, reason: 'INSUFFICIENT_ROLE' });

    expect(
      evaluateAuthorization({
        workspace: membership('ADMIN'),
        minRole: 'OWNER',
      }),
    ).toEqual({ allowed: false, reason: 'INSUFFICIENT_ROLE' });
  });
});
