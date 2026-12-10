import { describe, expect, it } from 'vitest';
import { Session } from '../../src/modules/auth/domain/entities/session';
import {
  InvalidDisplayNameError,
  InvalidEmailError,
  WeakPasswordError,
} from '../../src/modules/auth/domain/errors/auth.errors';
import { DisplayName } from '../../src/modules/auth/domain/value-objects/display-name';
import { Email } from '../../src/modules/auth/domain/value-objects/email';
import {
  PASSWORD_MAX_BYTES,
  PasswordPolicy,
} from '../../src/modules/auth/domain/value-objects/password-policy';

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
  const session = Session.start({
    id: 's1',
    userId: 'u1',
    tokenHash: 'hash',
    expiresAt: new Date(now.getTime() + 60_000),
    now,
    userAgent: null,
    ipAddress: null,
  });

  it('está activa mientras no venza ni se revoque', () => {
    expect(session.isActive(now)).toBe(true);
    expect(session.isActive(new Date(now.getTime() + 61_000))).toBe(false);
  });

  it('deja de estar activa al revocarse', () => {
    session.revoke(now);

    expect(session.isActive(now)).toBe(false);
    expect(session.revokedAt).toEqual(now);
  });

  it('pide refrescar lastUsedAt solo pasado el intervalo', () => {
    expect(session.needsTouch(new Date(now.getTime() + 30_000))).toBe(false);
    expect(session.needsTouch(new Date(now.getTime() + 61 * 60 * 1000))).toBe(true);
  });
});
