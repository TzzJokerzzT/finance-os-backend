import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditLogs } from '../src/shared/infrastructure/database/schema/index.js';
import { InMemoryObjectStorageAdapter } from '../src/shared/infrastructure/storage/in-memory-object-storage.adapter.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

const AUTH_API = '/api/v1/auth';
const USERS_API = '/api/v1/users';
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

async function makeCleanImage(format: 'jpeg' | 'png'): Promise<Buffer> {
  const base = sharp({
    create: { width: 120, height: 120, channels: 3, background: { r: 30, g: 110, b: 210 } },
  });
  return format === 'jpeg' ? base.jpeg().toBuffer() : base.png().toBuffer();
}

describe('User Profile & Avatar Quarantine (PostgreSQL + R2)', () => {
  let context: TestApp;
  let storage: InMemoryObjectStorageAdapter;

  beforeAll(async () => {
    storage = new InMemoryObjectStorageAdapter();
    context = await createTestApp({ objectStorage: storage });
  });

  beforeEach(async () => {
    storage.clear();
    await context.reset();
  });

  afterAll(async () => {
    await (context as TestApp | undefined)?.close();
  });

  it('consulta y actualiza displayName en /users/me manteniendo email inmutable', async () => {
    const reg = await request(server(context))
      .post(`${AUTH_API}/register`)
      .send({
        email: 'ana.perfil@example.com',
        password: 'secreto-seguro-123',
        displayName: 'Ana Inicial',
      })
      .expect(201);
    const cookie = sessionCookieOf(reg);

    const initial = await request(server(context))
      .get(`${USERS_API}/me`)
      .set('Cookie', cookie)
      .expect(200);
    expect(initial.body.data).toMatchObject({
      email: 'ana.perfil@example.com',
      displayName: 'Ana Inicial',
      hasAvatar: false,
      avatarUrl: null,
    });

    const updated = await request(server(context))
      .patch(`${USERS_API}/me`)
      .set('Cookie', cookie)
      .send({ displayName: 'Ana María Pérez' })
      .expect(200);
    expect(updated.body.data.displayName).toBe('Ana María Pérez');
    expect(updated.body.data.email).toBe('ana.perfil@example.com');

    const me = await request(server(context))
      .get(`${AUTH_API}/me`)
      .set('Cookie', cookie)
      .expect(200);
    expect(me.body.data.user.displayName).toBe('Ana María Pérez');
    expect(me.body.data.user.avatarUrl).toBeNull();
  });

  it('cambia contraseña, revoca otras sesiones activas, rota la cookie actual y registra auditoría', async () => {
    const reg = await request(server(context))
      .post(`${AUTH_API}/register`)
      .send({
        email: 'carlos.pwd@example.com',
        password: 'clave-actual-1234',
        displayName: 'Carlos Clave',
      })
      .expect(201);
    const userId = reg.body.data.user.id as string;
    const deviceACookie = sessionCookieOf(reg);

    const loginB = await request(server(context))
      .post(`${AUTH_API}/login`)
      .send({
        email: 'carlos.pwd@example.com',
        password: 'clave-actual-1234',
      })
      .expect(200);
    const deviceBCookie = sessionCookieOf(loginB);

    // Contraseña actual incorrecta -> 400 INVALID_CURRENT_PASSWORD
    const wrongCurrent = await request(server(context))
      .patch(`${USERS_API}/me/password`)
      .set('Cookie', deviceACookie)
      .send({
        currentPassword: 'clave-incorrecta-999',
        newPassword: 'nueva-clave-segura-567',
      })
      .expect(400);
    expect(wrongCurrent.body.errors.code).toBe('INVALID_CURRENT_PASSWORD');

    // Misma contraseña -> 400 SAME_PASSWORD_NOT_ALLOWED
    const samePassword = await request(server(context))
      .patch(`${USERS_API}/me/password`)
      .set('Cookie', deviceACookie)
      .send({
        currentPassword: 'clave-actual-1234',
        newPassword: 'clave-actual-1234',
      })
      .expect(400);
    expect(samePassword.body.errors.code).toBe('SAME_PASSWORD_NOT_ALLOWED');

    // Cambio válido: rota cookie del dispositivo A y revoca dispositivo B
    const changed = await request(server(context))
      .patch(`${USERS_API}/me/password`)
      .set('Cookie', deviceACookie)
      .send({
        currentPassword: 'clave-actual-1234',
        newPassword: 'nueva-clave-segura-567',
      })
      .expect(200);
    expect(changed.body.data.expiresAt).toBeDefined();
    expect(changed.body.data.idleTimeoutSeconds).toBe(1800);

    const rotatedCookie = sessionCookieOf(changed);
    expect(rotatedCookie).not.toBe(deviceACookie);

    // La sesión del dispositivo B fue revocada
    await request(server(context)).get(`${AUTH_API}/me`).set('Cookie', deviceBCookie).expect(401);

    // La cookie vieja de A ya no autentica
    await request(server(context)).get(`${AUTH_API}/me`).set('Cookie', deviceACookie).expect(401);

    // La nueva cookie de A sí autentica
    await request(server(context)).get(`${AUTH_API}/me`).set('Cookie', rotatedCookie).expect(200);

    // Login con la nueva contraseña funciona y la anterior falla
    await request(server(context))
      .post(`${AUTH_API}/login`)
      .send({ email: 'carlos.pwd@example.com', password: 'clave-actual-1234' })
      .expect(401);

    await request(server(context))
      .post(`${AUTH_API}/login`)
      .send({ email: 'carlos.pwd@example.com', password: 'nueva-clave-segura-567' })
      .expect(200);

    const logs = await context.db.select().from(auditLogs).where(eq(auditLogs.actorUserId, userId));
    expect(logs.some((log) => log.action === 'user:password_changed')).toBe(true);
  });

  it('sube foto de perfil en 2 pasos, sanitiza polyglots a WebP, bloquea SVG malicioso, reemplaza y elimina', async () => {
    const reg = await request(server(context))
      .post(`${AUTH_API}/register`)
      .send({
        email: 'laura.avatar@example.com',
        password: 'secreto-seguro-123',
        displayName: 'Laura Avatar',
      })
      .expect(201);
    const cookie = sessionCookieOf(reg);
    const userId = reg.body.data.user.id as string;

    // Rechaza PDF en foto de perfil (400 por schema) y >5 MB (422 FILE_TOO_LARGE)
    await request(server(context))
      .post(`${USERS_API}/me/avatar/upload-intent`)
      .set('Cookie', cookie)
      .send({ contentType: 'application/pdf', sizeBytes: 1024 })
      .expect(400);

    const tooBig = await request(server(context))
      .post(`${USERS_API}/me/avatar/upload-intent`)
      .set('Cookie', cookie)
      .send({ contentType: 'image/png', sizeBytes: 6 * 1024 * 1024 })
      .expect(422);
    expect(tooBig.body.errors.code).toBe('FILE_TOO_LARGE');

    // Paso 1: generar upload-intent para PNG con polyglot al final
    const rawPng = await makeCleanImage('png');
    const polyglotPng = Buffer.concat([rawPng, Buffer.from('<script>alert(1)</script>', 'utf8')]);

    const intent1 = await request(server(context))
      .post(`${USERS_API}/me/avatar/upload-intent`)
      .set('Cookie', cookie)
      .send({ contentType: 'image/png', sizeBytes: polyglotPng.byteLength })
      .expect(201);
    const uploadId1 = intent1.body.data.uploadId as string;
    const stagingKey1 = `staging/avatars/${userId}/${uploadId1}`;
    expect(intent1.body.data.uploadUrl).toContain(encodeURIComponent(stagingKey1));

    // Simular PUT directo del cliente a Cloudflare R2 staging/
    await storage.putObject({
      key: stagingKey1,
      body: polyglotPng,
      contentType: 'image/png',
    });

    // Paso 2: confirmar -> valida, re-codifica a WebP limpio y elimina staging/
    const confirmed1 = await request(server(context))
      .post(`${USERS_API}/me/avatar/confirm`)
      .set('Cookie', cookie)
      .send({ uploadId: uploadId1 })
      .expect(200);
    expect(confirmed1.body.data.hasAvatar).toBe(true);
    expect(confirmed1.body.data.avatarUrl).toContain('disposition=inline');
    expect(confirmed1.body.data.avatarUpdatedAt).toBeTruthy();

    const finalKey1 = `users/${userId}/avatar/${uploadId1}.webp`;
    expect(storage.getStoredObject(stagingKey1)).toBeUndefined();
    const savedWebp = storage.getStoredObject(finalKey1);
    expect(savedWebp).toBeDefined();
    expect(savedWebp?.contentType).toBe('image/webp');
    expect(savedWebp?.body.toString('utf8')).not.toContain('<script>');

    // /auth/me ahora expone avatarUrl prefirmado
    const me = await request(server(context))
      .get(`${AUTH_API}/me`)
      .set('Cookie', cookie)
      .expect(200);
    expect(me.body.data.user.avatarUrl).toContain(encodeURIComponent(finalKey1));

    // Intento malicioso: SVG disfrazado de image/png en staging/ -> 422 MALICIOUS_FILE_DETECTED y limpia staging/
    const evilSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>evil()</script></svg>',
      'utf8',
    );
    const evilIntent = await request(server(context))
      .post(`${USERS_API}/me/avatar/upload-intent`)
      .set('Cookie', cookie)
      .send({ contentType: 'image/png', sizeBytes: evilSvg.byteLength })
      .expect(201);
    const evilUploadId = evilIntent.body.data.uploadId as string;
    const evilStagingKey = `staging/avatars/${userId}/${evilUploadId}`;

    await storage.putObject({
      key: evilStagingKey,
      body: evilSvg,
      contentType: 'image/png',
    });

    const evilConfirm = await request(server(context))
      .post(`${USERS_API}/me/avatar/confirm`)
      .set('Cookie', cookie)
      .send({ uploadId: evilUploadId })
      .expect(422);
    expect(evilConfirm.body.errors.code).toBe('MALICIOUS_FILE_DETECTED');
    expect(storage.getStoredObject(evilStagingKey)).toBeUndefined();
    // El avatar limpio anterior sigue intacto
    expect(storage.getStoredObject(finalKey1)).toBeDefined();

    // Reemplazo con nueva foto JPEG -> elimina avatar anterior en R2
    const cleanJpeg = await makeCleanImage('jpeg');
    const intent2 = await request(server(context))
      .post(`${USERS_API}/me/avatar/upload-intent`)
      .set('Cookie', cookie)
      .send({ contentType: 'image/jpeg', sizeBytes: cleanJpeg.byteLength })
      .expect(201);
    const uploadId2 = intent2.body.data.uploadId as string;
    const stagingKey2 = `staging/avatars/${userId}/${uploadId2}`;

    await storage.putObject({
      key: stagingKey2,
      body: cleanJpeg,
      contentType: 'image/jpeg',
    });

    await request(server(context))
      .post(`${USERS_API}/me/avatar/confirm`)
      .set('Cookie', cookie)
      .send({ uploadId: uploadId2 })
      .expect(200);

    const finalKey2 = `users/${userId}/avatar/${uploadId2}.webp`;
    expect(storage.getStoredObject(finalKey1)).toBeUndefined();
    expect(storage.getStoredObject(finalKey2)).toBeDefined();

    // Eliminar foto de perfil
    const deleted = await request(server(context))
      .delete(`${USERS_API}/me/avatar`)
      .set('Cookie', cookie)
      .expect(200);
    expect(deleted.body.data.hasAvatar).toBe(false);
    expect(deleted.body.data.avatarUrl).toBeNull();
    expect(storage.getStoredObject(finalKey2)).toBeUndefined();
  });
});
