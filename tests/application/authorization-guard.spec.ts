import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import type { RequestWithIdentity } from '../../src/modules/auth/presentation/http/request-with-identity.js';
import type {
  AuditLogRepository,
  RecordAccessDeniedInput,
  RecordAuditEventInput,
} from '../../src/shared/application/ports/audit-log.port.js';
import { AuthorizationGuard } from '../../src/shared/authz/presentation/authorization.guard.js';
import type { AuthorizeOptions } from '../../src/shared/authz/presentation/authorize.decorator.js';
import type {
  WorkspaceMembership,
  WorkspaceMembershipReader,
} from '../../src/shared/authz/require-workspace.js';
import { AppException } from '../../src/shared/presentation/http/errors/app.exception.js';

const USER_ID = '0195c3a8-7b1e-7a2c-9d4e-123456789abc';
const WORKSPACE_A = '0195c3a8-7b1e-7a2c-9d4e-abcdef123456';
const WORKSPACE_B = '0195c3a8-7b1e-7a2c-9d4e-fedcba654321';

class MemoryAuditLog implements AuditLogRepository {
  readonly entries: RecordAccessDeniedInput[] = [];

  async recordAccessDenied(input: RecordAccessDeniedInput): Promise<void> {
    this.entries.push(input);
  }

  async recordEvent(_input: RecordAuditEventInput): Promise<void> {}
}

function makeContext(
  request: Partial<RequestWithIdentity>,
  options: AuthorizeOptions | undefined,
): ExecutionContext {
  const handler = () => undefined;
  const controller = class TestController {};

  const reflector = {
    getAllAndOverride: () => options,
  } as unknown as Reflector;

  void reflector;

  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

function makeGuard(
  reader: WorkspaceMembershipReader,
  auditLogs: MemoryAuditLog,
  options: AuthorizeOptions | undefined,
): AuthorizationGuard {
  const reflector = {
    getAllAndOverride: () => options,
  } as unknown as Reflector;

  return new AuthorizationGuard(reflector, reader, auditLogs);
}

describe('AuthorizationGuard', () => {
  const memberWorkspace: WorkspaceMembership = {
    workspaceId: WORKSPACE_A,
    workspaceName: 'Espacio A',
    baseCurrency: 'COP',
    timezone: 'America/Bogota',
    role: 'MEMBER',
  };

  const reader: WorkspaceMembershipReader = {
    async findMembership(userId, workspaceId) {
      return userId === USER_ID && workspaceId === WORKSPACE_A ? memberWorkspace : null;
    },
    async findPrimaryMembership(userId) {
      return userId === USER_ID ? memberWorkspace : null;
    },
  };

  it('lanza 401 UNAUTHENTICATED si no hay identidad autenticada', async () => {
    const auditLogs = new MemoryAuditLog();
    const options: AuthorizeOptions = { permission: 'workspace:read', resource: 'workspace' };
    const guard = makeGuard(reader, auditLogs, options);
    const context = makeContext({ headers: {} }, options);

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect(auditLogs.entries).toHaveLength(0);
  });

  it('ignora headers/query/body de workspace del cliente cuando no hay workspaceParam', async () => {
    const auditLogs = new MemoryAuditLog();
    const options: AuthorizeOptions = { permission: 'workspace:read', resource: 'workspace' };
    const guard = makeGuard(reader, auditLogs, options);
    const req: Partial<RequestWithIdentity> = {
      identity: {
        user: {
          id: USER_ID,
          email: 'ana@example.com',
          displayName: 'Ana',
          createdAt: new Date(),
        },
        workspace: { id: WORKSPACE_A, name: 'Espacio A', role: 'MEMBER' },
        expiresAt: new Date(Date.now() + 1_800_000).toISOString(),
        idleTimeoutSeconds: 1800,
      },
      headers: { 'x-workspace-id': WORKSPACE_B, 'user-agent': 'vitest' },
      query: { workspaceId: WORKSPACE_B },
      body: { workspaceId: WORKSPACE_B },
      params: {},
      ip: '127.0.0.1',
    };

    const allowed = await guard.canActivate(makeContext(req, options));
    expect(allowed).toBe(true);
    expect(req.workspace).toEqual(memberWorkspace);
    expect(auditLogs.entries).toHaveLength(0);
  });

  it('rechaza acceso a workspace ajeno con 403 uniforme y registra audit_log sin workspaceId', async () => {
    const auditLogs = new MemoryAuditLog();
    const options: AuthorizeOptions = {
      permission: 'workspace:read',
      resource: 'workspace',
      workspaceParam: 'workspaceId',
    };
    const guard = makeGuard(reader, auditLogs, options);
    const req: Partial<RequestWithIdentity> = {
      identity: {
        user: {
          id: USER_ID,
          email: 'ana@example.com',
          displayName: 'Ana',
          createdAt: new Date(),
        },
        workspace: { id: WORKSPACE_A, name: 'Espacio A', role: 'MEMBER' },
        expiresAt: new Date(Date.now() + 1_800_000).toISOString(),
        idleTimeoutSeconds: 1800,
      },
      headers: { 'user-agent': 'vitest' },
      params: { workspaceId: WORKSPACE_B },
      ip: '127.0.0.1',
    };

    let caught: unknown;
    try {
      await guard.canActivate(makeContext(req, options));
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(AppException);
    expect((caught as AppException).getStatus()).toBe(403);
    expect((caught as AppException).code).toBe('FORBIDDEN');
    expect(auditLogs.entries).toEqual([
      {
        actorUserId: USER_ID,
        workspaceId: null,
        action: 'workspace:read',
        resource: 'workspace',
        reason: 'WORKSPACE_FORBIDDEN',
        ipAddress: '127.0.0.1',
        userAgent: 'vitest',
      },
    ]);
  });

  it('rechaza por rol insuficiente con 403 uniforme y registra audit_log con workspaceId verificado', async () => {
    const auditLogs = new MemoryAuditLog();
    const options: AuthorizeOptions = {
      permission: 'workspace:update',
      resource: 'workspace',
      workspaceParam: 'workspaceId',
    };
    const guard = makeGuard(reader, auditLogs, options);
    const req: Partial<RequestWithIdentity> = {
      identity: {
        user: {
          id: USER_ID,
          email: 'ana@example.com',
          displayName: 'Ana',
          createdAt: new Date(),
        },
        workspace: { id: WORKSPACE_A, name: 'Espacio A', role: 'MEMBER' },
        expiresAt: new Date(Date.now() + 1_800_000).toISOString(),
        idleTimeoutSeconds: 1800,
      },
      headers: { 'user-agent': 'vitest\nagent' },
      params: { workspaceId: WORKSPACE_A },
      ip: '10.0.0.1',
    };

    await expect(guard.canActivate(makeContext(req, options))).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    expect(auditLogs.entries).toEqual([
      {
        actorUserId: USER_ID,
        workspaceId: WORKSPACE_A,
        action: 'workspace:update',
        resource: 'workspace',
        reason: 'INSUFFICIENT_ROLE',
        ipAddress: '10.0.0.1',
        userAgent: 'vitest\nagent',
      },
    ]);
  });
});
