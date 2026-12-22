import { describe, expect, it } from 'vitest';
import { Session } from '../../src/modules/auth/domain/entities/session.js';
import {
  InvalidDisplayNameError,
  InvalidEmailError,
  WeakPasswordError,
} from '../../src/modules/auth/domain/errors/auth.errors.js';
import { DisplayName } from '../../src/modules/auth/domain/value-objects/display-name.js';
import { Email } from '../../src/modules/auth/domain/value-objects/email.js';
import {
  PASSWORD_MAX_BYTES,
  PasswordPolicy,
} from '../../src/modules/auth/domain/value-objects/password-policy.js';

// El dominio se prueba sin base de datos, sin NestJS y sin HTTP: esa es la garantía
// de la regla de dependencia.

describe('Email', () => {
  it('normaliza espacios y mayúsculas', () => {
    expect(Email.create('  Ana.Perez@Example.COM  ').value).toBe('ana.perez@example.com');
  });

  it('rechaza formatos inválidos con un error de dominio', () => {
    expect(() => Email.create('no-es-un-correo')).toThrow(InvalidEmailError);
    expect(() => Email.create('a@b')).toThrow(InvalidEmailError);
  });

  it('parse devuelve null en lugar de lanzar, para el login', () => {
    expect(Email.parse('roto')).toBeNull();
    expect(Email.parse('ana@example.com')?.value).toBe('ana@example.com');
  });
});

describe('DisplayName', () => {
  it('recorta espacios y exige longitud mínima', () => {
    expect(DisplayName.create('  Ana  ').value).toBe('Ana');
    expect(() => DisplayName.create('A')).toThrow(InvalidDisplayNameError);
  });
});

describe('PasswordPolicy', () => {
  it('exige el mínimo de caracteres', () => {
    expect(PasswordPolicy.isSatisfied('corta')).toBe(false);
    expect(() => PasswordPolicy.assert('corta')).toThrow(WeakPasswordError);
    expect(PasswordPolicy.isSatisfied('clave-segura-123')).toBe(true);
  });

  it('mide bytes UTF-8 y no caracteres', () => {
    // 36 acentuadas son 72 bytes exactos; 40 son 80 y bcrypt las truncaría.
    expect(PasswordPolicy.byteLength('á'.repeat(36))).toBe(PASSWORD_MAX_BYTES);
    expect(PasswordPolicy.isSatisfied('á'.repeat(36))).toBe(true);
    expect(PasswordPolicy.isSatisfied('á'.repeat(40))).toBe(false);
  });
});

describe('Session', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  const freshSession = () =>
    Session.start({
      id: 's1',
      userId: 'u1',
      tokenHash: 'hash',
      expiresAt: new Date(now.getTime() + 60_000),
      now,
      userAgent: null,
      ipAddress: null,
    });

  it('está activa mientras no venza ni se revoque', () => {
    expect(freshSession().isActive(now)).toBe(true);
    expect(freshSession().isActive(new Date(now.getTime() + 61_000))).toBe(false);
  });

  it('deja de estar activa al revocarse y guarda el motivo', () => {
    const session = freshSession();
    session.revoke(now, 'logout');

    expect(session.isActive(now)).toBe(false);
    expect(session.revokedAt).toEqual(now);
    expect(session.revokedReason).toBe('logout');
  });

  it('la rotación marca el motivo y el linaje', () => {
    const session = freshSession();
    session.markRotated(now, 's2');

    expect(session.isActive(now)).toBe(false);
    expect(session.revokedReason).toBe('rotated');
    expect(session.rotatedToId).toBe('s2');
    expect(session.rotatedAt).toEqual(now);
  });

  it('solo cuenta como reuso un token rotado y usado fuera de la gracia', () => {
    const rotated = Session.start({
      id: 's1',
      userId: 'u1',
      tokenHash: 'hash',
      expiresAt: new Date(now.getTime() + 60_000),
      now,
      userAgent: null,
      ipAddress: null,
    });
    rotated.markRotated(now, 's2');

    expect(rotated.isReuseAttempt(new Date(now.getTime() + 30_000), 60_000)).toBe(false);
    expect(rotated.isReuseAttempt(new Date(now.getTime() + 61_000), 60_000)).toBe(true);

    // Una sesión cerrada con logout nunca es un reuso, por vieja que sea.
    const closed = Session.start({
      id: 's3',
      userId: 'u1',
      tokenHash: 'hash-3',
      expiresAt: new Date(now.getTime() + 60_000),
      now,
      userAgent: null,
      ipAddress: null,
    });
    closed.revoke(now, 'logout');

    expect(closed.isReuseAttempt(new Date(now.getTime() + 86_400_000), 60_000)).toBe(false);
  });

  it('distingue sesión expirada por inactividad de una revocada y extiende TTL deslizante con techo máximo', () => {
    const session = freshSession();
    const idleMs = 30 * 60 * 1000;
    const maxLifetimeMs = 24 * 60 * 60 * 1000;

    expect(session.isExpired(now)).toBe(false);
    expect(session.isExpired(new Date(now.getTime() + 60_000))).toBe(true);

    // Una sesión revocada manualmente no se reporta como expirada por inactividad.
    const loggedOut = freshSession();
    loggedOut.revoke(now, 'logout');
    expect(loggedOut.isExpired(new Date(now.getTime() + 61_000))).toBe(false);

    // Actividad antes del vencimiento actualiza lastUsedAt y desliza expiresAt a now + 30 min.
    const activeAt = new Date(now.getTime() + 30_000);
    session.extend(activeAt, idleMs, maxLifetimeMs);
    expect(session.lastUsedAt).toEqual(activeAt);
    expect(session.expiresAt).toEqual(new Date(activeAt.getTime() + idleMs));

    // Nunca excede el techo máximo absoluto desde createdAt.
    const nearAbsoluteCap = new Date(now.getTime() + maxLifetimeMs - 60_000);
    session.extend(nearAbsoluteCap, idleMs, maxLifetimeMs);
    expect(session.expiresAt).toEqual(new Date(now.getTime() + maxLifetimeMs));
  });
});
