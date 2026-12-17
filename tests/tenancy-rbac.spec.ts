import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  auditLogs,
  userPreferences,
  users,
  workspaceMembers,
  workspaces,
} from '../src/shared/infrastructure/database/schema/index.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const AUTH_API = '/api/v1/auth';
const WORKSPACES_API = '/api/v1/workspaces';
const PREFERENCES_API = '/api/v1/preferences';
const SESSION_COOKIE = 'fos_session';

function server(context: TestApp) {
  return context.app.getHttpServer();
}

function sessionCookieOf(response: { headers: Record<string, unknown> }): string {
  const header = response.headers['set-cookie'];
  const cookies = Array.isArray(header)
    ? (header as string[])
    : typeof header === 'string'
      ? [header]
      : [];
  const found = cookies.find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`));

  if (!found) {
    throw new Error('La respuesta no incluyó la cookie de sesión.');
  }

  return found.split(';')[0] as string;
}

async function registerUser(
  context: TestApp,
  input: { email: string; password: string; displayName: string },
): Promise<{ cookie: string; userId: string; workspaceId: string }> {
  const response = await request(server(context))
    .post(`${AUTH_API}/register`)
    .send(input)
    .expect(201);

  return {
    cookie: sessionCookieOf(response),
    userId: response.body.data.user.id as string,
    workspaceId: response.body.data.workspace.id as string,
  };
}

describe('Tenencia, RBAC y auditoría', () => {
  let context: TestApp;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await context.reset();
  });

  afterAll(async () => {
    await (context as TestApp | undefined)?.close();
  });

  it('aprovisiona user_preferences por defecto (COP, America/Bogota, system) al registrarse', async () => {
    const ana = await registerUser(context, {
      email: 'ana@example.com',
      password: 'secreto-seguro-123',
      displayName: 'Ana Pérez',
    });

    const prefsRows = await context.db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, ana.userId));

    expect(prefsRows).toHaveLength(1);
    expect(prefsRows[0]).toMatchObject({
      userId: ana.userId,
      defaultCurrency: 'COP',
      timezone: 'America/Bogota',
      theme: 'system',
    });

    const response = await request(server(context))
      .get(PREFERENCES_API)
      .set('Cookie', ana.cookie)
      .expect(200);

    expect(response.body.data).toEqual({
      defaultCurrency: 'COP',
      timezone: 'America/Bogota',
      theme: 'system',
    });
  });

  it('exige autenticación (401) en todos los endpoints de workspaces y preferencias', async () => {
    const anyUuid = '0195c3a8-7b1e-7a2c-9d4e-abcdef123456';

    await request(server(context)).get(`${WORKSPACES_API}/current`).expect(401);
    await request(server(context)).get(`${WORKSPACES_API}/${anyUuid}`).expect(401);
    await request(server(context))
      .patch(`${WORKSPACES_API}/${anyUuid}`)
      .send({ name: 'Nuevo' })
      .expect(401);
    await request(server(context)).get(`${WORKSPACES_API}/${anyUuid}/members`).expect(401);
    await request(server(context)).get(`${WORKSPACES_API}/${anyUuid}/permissions`).expect(401);
    await request(server(context)).get(PREFERENCES_API).expect(401);
    await request(server(context)).patch(PREFERENCES_API).send({ theme: 'dark' }).expect(401);
  });

  it('resuelve el workspace desde la sesión ignorando spoofings del cliente', async () => {
    const ana = await registerUser(context, {
      email: 'ana@example.com',
      password: 'secreto-seguro-123',
      displayName: 'Ana Pérez',
    });
    const bob = await registerUser(context, {
      email: 'bob@example.com',
      password: 'secreto-seguro-123',
      displayName: 'Bob Díaz',
    });

    const response = await request(server(context))
      .get(`${WORKSPACES_API}/current?workspaceId=${bob.workspaceId}`)
      .set('Cookie', ana.cookie)
      .set('x-workspace-id', bob.workspaceId)
      .expect(200);

    expect(response.body.data).toMatchObject({
      id: ana.workspaceId,
      name: 'Espacio de Ana Pérez',
      baseCurrency: 'COP',
      timezone: 'America/Bogota',
      role: 'OWNER',
    });
  });

  it('aísla por completo dos usuarios y dos workspaces con 403 uniforme y registra audit_logs sin PII', async () => {
    const ana = await registerUser(context, {
      email: 'ana.privada@example.com',
      password: 'secreto-seguro-123',
      displayName: 'Ana Pérez',
    });
    const bob = await registerUser(context, {
      email: 'bob.privado@example.com',
      password: 'secreto-seguro-123',
      displayName: 'Bob Díaz',
    });

    const missingUuid = '00000000-0000-4000-8000-000000000000';

    const foreignGet = await request(server(context))
      .get(`${WORKSPACES_API}/${bob.workspaceId}`)
      .set('Cookie', ana.cookie)
      .expect(403);

    const missingGet = await request(server(context))
      .get(`${WORKSPACES_API}/${missingUuid}`)
      .set('Cookie', ana.cookie)
      .expect(403);

    const malformedGet = await request(server(context))
      .get(`${WORKSPACES_API}/no-es-uuid`)
      .set('Cookie', ana.cookie)
      .expect(403);

    const foreignPatch = await request(server(context))
      .patch(`${WORKSPACES_API}/${bob.workspaceId}`)
      .set('Cookie', ana.cookie)
      .send({ name: 'Espacio Hackeado' })
      .expect(403);

    const foreignMembers = await request(server(context))
      .get(`${WORKSPACES_API}/${bob.workspaceId}/members`)
      .set('Cookie', ana.cookie)
      .expect(403);

    const foreignPermissions = await request(server(context))
      .get(`${WORKSPACES_API}/${bob.workspaceId}/permissions`)
      .set('Cookie', ana.cookie)
      .expect(403);

    const expectedForbidden = {
      status: 'error',
      data: null,
      message: 'No tienes permisos para acceder a este recurso.',
      errors: { code: 'FORBIDDEN', fields: null },
    };

    expect(foreignGet.body).toEqual(expectedForbidden);
    expect(missingGet.body).toEqual(expectedForbidden);
    expect(malformedGet.body).toEqual(expectedForbidden);
    expect(foreignPatch.body).toEqual(expectedForbidden);
    expect(foreignMembers.body).toEqual(expectedForbidden);
    expect(foreignPermissions.body).toEqual(expectedForbidden);

    // El workspace de Bob permanece intacto.
    const bobRow = await context.db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, bob.workspaceId));
    expect(bobRow[0]?.name).toBe('Espacio de Bob Díaz');

    // Los 6 rechazos cruzados quedan auditados sin revelar el workspace ajeno ni PII.
    const logs = await context.db.select().from(auditLogs);
    expect(logs).toHaveLength(6);
    for (const log of logs) {
      expect(log.actorUserId).toBe(ana.userId);
      expect(log.workspaceId).toBeNull();
      expect(log.reason).toBe('WORKSPACE_FORBIDDEN');
      expect(JSON.stringify(log)).not.toContain('ana.privada@example.com');
      expect(JSON.stringify(log)).not.toContain('bob.privado@example.com');
    }

    // Actualizar preferencias de Ana no afecta las de Bob.
    const updatedAnaPrefs = await request(server(context))
      .patch(PREFERENCES_API)
      .set('Cookie', ana.cookie)
      .send({ defaultCurrency: 'USD', theme: 'dark' })
      .expect(200);

    expect(updatedAnaPrefs.body.data).toEqual({
      defaultCurrency: 'USD',
      timezone: 'America/Bogota',
      theme: 'dark',
    });

    const bobPrefs = await request(server(context))
      .get(PREFERENCES_API)
      .set('Cookie', bob.cookie)
      .expect(200);

    expect(bobPrefs.body.data).toEqual({
      defaultCurrency: 'COP',
      timezone: 'America/Bogota',
      theme: 'system',
    });
  });

  it('aplica permisos RBAC por rol OWNER, ADMIN y MEMBER dentro del mismo workspace y audita denegaciones', async () => {
    const owner = await registerUser(context, {
      email: 'owner@example.com',
      password: 'secreto-seguro-123',
      displayName: 'Owner Uno',
    });
    const admin = await registerUser(context, {
      email: 'admin@example.com',
      password: 'secreto-seguro-123',
      displayName: 'Admin Dos',
    });
    const member = await registerUser(context, {
      email: 'member@example.com',
      password: 'secreto-seguro-123',
      displayName: 'Member Tres',
    });

    // Agregamos a Admin y Member al workspace de Owner directamente en base de datos.
    await context.db.insert(workspaceMembers).values([
      { workspaceId: owner.workspaceId, userId: admin.userId, role: 'ADMIN' },
      { workspaceId: owner.workspaceId, userId: member.userId, role: 'MEMBER' },
    ]);

    // MEMBER puede leer el workspace y consultar permisos, pero no editar ni listar miembros.
    const memberRead = await request(server(context))
      .get(`${WORKSPACES_API}/${owner.workspaceId}`)
      .set('Cookie', member.cookie)
      .expect(200);
    expect(memberRead.body.data.role).toBe('MEMBER');

    const memberPerms = await request(server(context))
      .get(`${WORKSPACES_API}/${owner.workspaceId}/permissions`)
      .set('Cookie', member.cookie)
      .expect(200);
    expect(memberPerms.body.data.permissions).not.toContain('workspace:update');
    expect(memberPerms.body.data.permissions).not.toContain('workspace:manage_members');

    await request(server(context))
      .patch(`${WORKSPACES_API}/${owner.workspaceId}`)
      .set('Cookie', member.cookie)
      .send({ name: 'Cambio no autorizado' })
      .expect(403);

    await request(server(context))
      .get(`${WORKSPACES_API}/${owner.workspaceId}/members`)
      .set('Cookie', member.cookie)
      .expect(403);

    // Los rechazos por rol insuficiente quedan ligados al workspace real y actor.
    const logs = await context.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.actorUserId, member.userId));
    expect(logs).toHaveLength(2);
    expect(logs.map((entry) => entry.reason)).toEqual(['INSUFFICIENT_ROLE', 'INSUFFICIENT_ROLE']);
    expect(logs.every((entry) => entry.workspaceId === owner.workspaceId)).toBe(true);

    // ADMIN puede editar workspace y listar miembros, pero no tiene workspace:delete.
    const adminUpdate = await request(server(context))
      .patch(`${WORKSPACES_API}/${owner.workspaceId}`)
      .set('Cookie', admin.cookie)
      .send({ name: 'Finanzas Compartidas', baseCurrency: 'USD' })
      .expect(200);
    expect(adminUpdate.body.data).toMatchObject({
      id: owner.workspaceId,
      name: 'Finanzas Compartidas',
      baseCurrency: 'USD',
      role: 'ADMIN',
    });

    const adminMembers = await request(server(context))
      .get(`${WORKSPACES_API}/${owner.workspaceId}/members`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(adminMembers.body.data.members).toHaveLength(3);

    const adminPerms = await request(server(context))
      .get(`${WORKSPACES_API}/${owner.workspaceId}/permissions`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(adminPerms.body.data.permissions).not.toContain('workspace:delete');

    // OWNER conserva workspace:delete y también accede a todo.
    const ownerPerms = await request(server(context))
      .get(`${WORKSPACES_API}/${owner.workspaceId}/permissions`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(ownerPerms.body.data.permissions).toContain('workspace:delete');
  });

  it('valida datos de entrada en PATCH de workspace y preferencias', async () => {
    const ana = await registerUser(context, {
      email: 'ana.validacion@example.com',
      password: 'secreto-seguro-123',
      displayName: 'Ana Pérez',
    });

    await request(server(context))
      .patch(`${WORKSPACES_API}/${ana.workspaceId}`)
      .set('Cookie', ana.cookie)
      .send({ baseCurrency: 'INVALID', timezone: 'Mars/Phobos' })
      .expect(400);

    await request(server(context))
      .patch(PREFERENCES_API)
      .set('Cookie', ana.cookie)
      .send({ theme: 'neon' })
      .expect(400);

    await request(server(context))
      .patch(PREFERENCES_API)
      .set('Cookie', ana.cookie)
      .send({})
      .expect(400);

    // Verifica además que users no quedó alterado por errores de validación.
    const allUsers = await context.db.select({ id: users.id }).from(users);
    expect(allUsers).toHaveLength(1);
  });
});
