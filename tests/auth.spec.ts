import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  sessions,
  users,
  workspaceMembers,
  workspaces,
} from '../src/shared/infrastructure/database/schema/index.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const API = '/api/v1/auth';
const SESSION_COOKIE = 'fos_session';

const REGISTRATION = {
  email: 'Ana.Perez@Example.com',
  password: 'secreto-seguro-123',
  displayName: 'Ana Pérez',
};

function server(context: TestApp) {
  return context.app.getHttpServer();
}

function register(context: TestApp, payload: Record<string, unknown> = REGISTRATION) {
  return request(server(context)).post(`${API}/register`).send(payload);
}

function login(context: TestApp, email: string, password: string) {
  return request(server(context)).post(`${API}/login`).send({ email, password });
}

/** Devuelve la cookie de sesión completa, con todos sus atributos. */
function sessionSetCookie(response: { headers: Record<string, unknown> }): string {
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

  return found;
}

/** Extrae el par `nombre=valor`, tal como lo enviaría el navegador. */
function sessionCookieOf(response: { headers: Record<string, unknown> }): string {
  return sessionSetCookie(response).split(';')[0] as string;
}

async function countSessions(context: TestApp): Promise<number> {
  const rows = await context.db.select({ id: sessions.id }).from(sessions);
  return rows.length;
}

describe('Autenticación', () => {
  let context: TestApp;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await context.reset();
  });

  afterAll(async () => {
    // Si beforeAll falla, `context` no existe: no se enmascara el error real con un segundo.
    await (context as TestApp | undefined)?.close();
  });

  describe('POST /auth/register', () => {
    it('crea usuario, espacio privado y membresía OWNER, y abre sesión', async () => {
      const response = await register(context).expect(201);

      // Sobre de éxito: status, data y message.
      expect(response.body).toMatchObject({
        status: 'success',
        message: 'Cuenta creada correctamente',
      });
      expect(response.body.data.user).toMatchObject({
        email: 'ana.perez@example.com',
        displayName: 'Ana Pérez',
      });
      expect(response.body.data.user.id).toEqual(expect.any(String));
      expect(response.body.data.workspace).toMatchObject({ role: 'OWNER' });

      // Ni la contraseña ni el hash salen del servidor.
      expect(JSON.stringify(response.body)).not.toContain(REGISTRATION.password);
      expect(JSON.stringify(response.body)).not.toMatch(/\$2b\$/);

      const cookie = sessionCookieOf(response);
      const setCookie = sessionSetCookie(response);
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('SameSite=Lax');
      expect(setCookie).toContain('Path=/');
      // NODE_ENV=test no es HTTPS: la cookie no puede exigir Secure o el navegador la descarta.
      expect(setCookie).not.toContain('Secure');
      expect(cookie.length).toBeGreaterThan(SESSION_COOKIE.length + 20);

      const userRows = await context.db
        .select({ id: users.id, email: users.email, passwordHash: users.passwordHash })
        .from(users);
      expect(userRows).toHaveLength(1);
      const user = userRows[0] as (typeof userRows)[number];
      expect(user.email).toBe('ana.perez@example.com');
      // bcrypt con coste 12 y nunca la contraseña en claro.
      expect(user.passwordHash).toMatch(/^\$2b\$12\$/);
      expect(user.passwordHash).not.toContain(REGISTRATION.password);

      const workspaceRows = await context.db.select({ id: workspaces.id }).from(workspaces);
      expect(workspaceRows).toHaveLength(1);

      const membershipRows = await context.db
        .select({
          userId: workspaceMembers.userId,
          workspaceId: workspaceMembers.workspaceId,
          role: workspaceMembers.role,
        })
        .from(workspaceMembers);
      expect(membershipRows).toHaveLength(1);
      expect(membershipRows[0]).toMatchObject({
        role: 'OWNER',
        userId: user.id,
        workspaceId: (workspaceRows[0] as { id: string }).id,
      });

      expect(await countSessions(context)).toBe(1);
    });

    it('rechaza un correo ya registrado sin crear registros nuevos', async () => {
      await register(context).expect(201);

      const response = await register(context, {
        ...REGISTRATION,
        email: 'ANA.PEREZ@example.COM',
      }).expect(409);

      expect(response.body).toEqual({
        status: 'error',
        data: null,
        message: 'Ya existe una cuenta con este correo.',
        errors: { code: 'EMAIL_TAKEN', fields: null },
      });

      const userRows = await context.db.select({ id: users.id }).from(users);
      const workspaceRows = await context.db.select({ id: workspaces.id }).from(workspaces);
      expect(userRows).toHaveLength(1);
      expect(workspaceRows).toHaveLength(1);
    });

    it('rechaza datos inválidos y no crea usuarios', async () => {
      const response = await register(context, {
        email: 'no-es-un-correo',
        password: 'corta',
        displayName: 'A',
      }).expect(400);

      expect(response.body).toMatchObject({
        status: 'error',
        data: null,
        message: 'La solicitud contiene datos inválidos.',
        errors: { code: 'VALIDATION_ERROR' },
      });
      expect(Object.keys(response.body.errors.fields)).toEqual(
        expect.arrayContaining(['email', 'password', 'displayName']),
      );

      const userRows = await context.db.select({ id: users.id }).from(users);
      expect(userRows).toHaveLength(0);
    });

    it('rechaza contraseñas de más de 72 bytes (truncamiento de bcrypt)', async () => {
      const response = await register(context, {
        ...REGISTRATION,
        password: 'a'.repeat(73),
      }).expect(400);

      expect(response.body.errors.fields.password).toBeDefined();
      const userRows = await context.db.select({ id: users.id }).from(users);
      expect(userRows).toHaveLength(0);
    });

    it('acepta una contraseña de exactamente 72 bytes', async () => {
      await register(context, { ...REGISTRATION, password: 'a'.repeat(72) }).expect(201);
    });

    it('cuenta bytes y no caracteres en el límite de 72', async () => {
      // 36 veces 'á' son 72 bytes exactos: bcrypt la conserva completa.
      await register(context, {
        ...REGISTRATION,
        email: 'bytes.ok@example.com',
        password: 'á'.repeat(36),
      }).expect(201);

      // 40 veces 'á' son 80 bytes con solo 40 caracteres: un conteo por
      // caracteres la aceptaría y bcrypt la truncaría en silencio.
      const response = await register(context, {
        ...REGISTRATION,
        email: 'bytes.fail@example.com',
        password: 'á'.repeat(40),
      }).expect(400);

      expect(response.body.errors.fields.password).toEqual([
        'La contraseña no puede superar los 72 bytes.',
      ]);
    });
  });

  describe('POST /auth/login', () => {
    it('autentica con credenciales válidas y emite una sesión nueva', async () => {
      await register(context).expect(201);
      const before = await countSessions(context);

      const response = await login(context, 'ana.perez@example.com', REGISTRATION.password).expect(
        200,
      );

      expect(response.body).toMatchObject({
        status: 'success',
        message: 'Sesión iniciada correctamente',
      });
      expect(response.body.data.user).toMatchObject({ email: 'ana.perez@example.com' });
      sessionCookieOf(response);

      expect(await countSessions(context)).toBe(before + 1);
    });

    it('normaliza el correo antes de buscar la cuenta', async () => {
      await register(context).expect(201);

      await login(context, '  ANA.PEREZ@example.com  ', REGISTRATION.password).expect(200);
    });

    it('rechaza una contraseña incorrecta sin abrir sesión', async () => {
      await register(context).expect(201);
      const before = await countSessions(context);

      const response = await login(context, 'ana.perez@example.com', 'otra-clave-123').expect(401);

      expect(response.body).toEqual({
        status: 'error',
        data: null,
        message: 'Correo o contraseña incorrectos.',
        errors: { code: 'INVALID_CREDENTIALS', fields: null },
      });
      expect(await countSessions(context)).toBe(before);
    });

    it('responde igual para un correo inexistente (sin enumeración de cuentas)', async () => {
      await register(context).expect(201);

      const unknownEmail = await login(context, 'nadie@example.com', REGISTRATION.password);
      const wrongPassword = await login(context, 'ana.perez@example.com', 'otra-clave-123');

      expect(unknownEmail.status).toBe(401);
      expect(unknownEmail.body).toEqual(wrongPassword.body);
    });
  });

  describe('GET /auth/me', () => {
    it('devuelve el usuario de la sesión actual', async () => {
      const registered = await register(context).expect(201);
      const cookie = sessionCookieOf(registered);

      const response = await request(server(context))
        .get(`${API}/me`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body).toMatchObject({ status: 'success', message: 'Sesión activa' });
      expect(response.body.data.user.email).toBe('ana.perez@example.com');
      expect(response.body.data.workspace).toMatchObject({ role: 'OWNER' });
    });

    it('rechaza solicitudes sin cookie o con un token inválido', async () => {
      const missing = await request(server(context)).get(`${API}/me`).expect(401);
      expect(missing.body.errors.code).toBe('UNAUTHENTICATED');
      expect(missing.body.data).toBeNull();

      const response = await request(server(context))
        .get(`${API}/me`)
        .set('Cookie', `${SESSION_COOKIE}=token-inexistente`)
        .expect(401);

      expect(response.body.errors.code).toBe('UNAUTHENTICATED');
      expect(response.body.message).toBe('La sesión no es válida o expiró.');
    });
  });

  describe('POST /auth/logout', () => {
    it('revoca la sesión y deja de autenticar', async () => {
      const registered = await register(context).expect(201);
      const cookie = sessionCookieOf(registered);

      const response = await request(server(context))
        .post(`${API}/logout`)
        .set('Cookie', cookie)
        .expect(204);

      // 204 sin cuerpo: el sobre solo aplica a respuestas con contenido.
      expect(response.text).toBe('');

      const cleared = sessionSetCookie(response);
      expect(cleared).toContain('1970');

      const sessionRows = await context.db.select({ revokedAt: sessions.revokedAt }).from(sessions);
      expect(sessionRows).toHaveLength(1);
      expect((sessionRows[0] as { revokedAt: Date | null }).revokedAt).not.toBeNull();

      await request(server(context)).get(`${API}/me`).set('Cookie', cookie).expect(401);
    });
  });

  describe('rotación del token', () => {
    it('al iniciar sesión con la cookie actual, la anterior deja de valer', async () => {
      const registered = await register(context).expect(201);
      const previousCookie = sessionCookieOf(registered);

      const loggedIn = await login(context, 'ana.perez@example.com', REGISTRATION.password)
        .set('Cookie', previousCookie)
        .expect(200);
      const freshCookie = sessionCookieOf(loggedIn);

      expect(freshCookie).not.toBe(previousCookie);

      // El token anterior murió en el mismo instante de la rotación. Con la ventana de
      // gracia por defecto se responde 401 pero no se castiga la sesión vigente: es una
      // carrera del propio navegador.
      const reused = await request(server(context))
        .get(`${API}/me`)
        .set('Cookie', previousCookie)
        .expect(401);
      expect(reused.body.errors.code).toBe('UNAUTHENTICATED');

      await request(server(context)).get(`${API}/me`).set('Cookie', freshCookie).expect(200);
    });

    it('fuera de la ventana de gracia, reutilizar el token anterior revoca todas las sesiones', async () => {
      const strict = await createTestApp({ config: { SESSION_ROTATION_GRACE_SECONDS: 0 } });

      try {
        const registered = await register(strict).expect(201);
        const previousCookie = sessionCookieOf(registered);

        const loggedIn = await login(strict, 'ana.perez@example.com', REGISTRATION.password)
          .set('Cookie', previousCookie)
          .expect(200);
        const freshCookie = sessionCookieOf(loggedIn);

        // Se envejece la rotación en la base en lugar de esperar: así la detección de
        // reuso no depende del reloj de pared ni de lo que tarden dos peticiones HTTP.
        await strict.db.execute(
          sql`update sessions set rotated_at = rotated_at - interval '10 seconds' where revoked_reason = 'rotated'`,
        );

        const reused = await request(server(strict))
          .get(`${API}/me`)
          .set('Cookie', previousCookie)
          .expect(401);

        expect(reused.body).toEqual({
          status: 'error',
          data: null,
          message: 'La sesión fue reemplazada. Inicia sesión de nuevo.',
          errors: { code: 'SESSION_REUSED', fields: null },
        });

        // Al detectar el reuso se revoca la familia completa, incluida la vigente.
        await request(server(strict)).get(`${API}/me`).set('Cookie', freshCookie).expect(401);
      } finally {
        await strict.close();
      }
    });
  });

  describe('límite de intentos', () => {
    it('bloquea el login tras superar el límite configurado', async () => {
      const limited = await createTestApp({ config: { THROTTLE_AUTH_LIMIT: 3 } });

      try {
        await register(limited).expect(201);

        for (let attempt = 0; attempt < 3; attempt += 1) {
          await login(limited, 'ana.perez@example.com', 'clave-incorrecta').expect(401);
        }

        const blocked = await login(limited, 'ana.perez@example.com', 'clave-incorrecta').expect(
          429,
        );

        expect(blocked.body).toEqual({
          status: 'error',
          data: null,
          message: 'Demasiadas solicitudes. Espera un momento antes de reintentar.',
          errors: { code: 'TOO_MANY_REQUESTS', fields: null },
        });
      } finally {
        await limited.close();
      }
    });
  });
});
