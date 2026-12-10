import { WeakPasswordError } from '../errors/auth.errors.js';

export const PASSWORD_MIN_LENGTH = 8;

/**
 * bcrypt trunca en 72 bytes. En lugar de aceptar en silencio una contraseña que después
 * no coincide, la política la rechaza. Se cuentan bytes UTF-8, no caracteres: 40 letras
 * acentuadas son 80 bytes con solo 40 caracteres.
 */
export const PASSWORD_MAX_BYTES = 72;

function byteLength(plain: string): number {
  return new TextEncoder().encode(plain).length;
}

function isSatisfied(plain: string): boolean {
  return plain.length >= PASSWORD_MIN_LENGTH && byteLength(plain) <= PASSWORD_MAX_BYTES;
}

function assert(plain: string): void {
  if (!isSatisfied(plain)) {
    throw new WeakPasswordError();
  }
}

export const PasswordPolicy = { byteLength, isSatisfied, assert } as const;
