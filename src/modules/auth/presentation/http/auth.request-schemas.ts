import * as v from 'valibot';
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
} from '../../domain/value-objects/password-policy.js';

const EMAIL_MAX_LENGTH = 254;

// La normalización (trim y minúsculas) ocurre antes de validar, para que registro y
// login usen la misma forma canónica del correo.
const email = v.pipe(
  v.string('El correo es obligatorio.'),
  v.trim(),
  v.toLowerCase(),
  v.minLength(1, 'El correo es obligatorio.'),
  v.maxLength(EMAIL_MAX_LENGTH, 'El correo no puede superar los 254 caracteres.'),
  v.email('El correo no tiene un formato válido.'),
);

const password = v.pipe(
  v.string('La contraseña es obligatoria.'),
  v.minLength(
    PASSWORD_MIN_LENGTH,
    `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`,
  ),
  v.maxBytes(PASSWORD_MAX_BYTES, `La contraseña no puede superar los ${PASSWORD_MAX_BYTES} bytes.`),
);

export const registerSchema = v.object({
  email,
  password,
  displayName: v.pipe(
    v.string('El nombre es obligatorio.'),
    v.trim(),
    v.minLength(2, 'El nombre debe tener al menos 2 caracteres.'),
    v.maxLength(80, 'El nombre no puede superar los 80 caracteres.'),
  ),
});

export type RegisterRequest = v.InferOutput<typeof registerSchema>;

/**
 * El login no valida el formato del correo ni la fortaleza de la contraseña: cualquier
 * diferencia de validación filtraría información sobre la cuenta.
 */
export const loginSchema = v.object({
  email: v.pipe(
    v.string('El correo es obligatorio.'),
    v.trim(),
    v.toLowerCase(),
    v.minLength(1, 'El correo es obligatorio.'),
    v.maxLength(EMAIL_MAX_LENGTH, 'El correo no puede superar los 254 caracteres.'),
  ),
  password: v.pipe(
    v.string('La contraseña es obligatoria.'),
    v.minLength(1, 'La contraseña es obligatoria.'),
    v.maxBytes(
      PASSWORD_MAX_BYTES,
      `La contraseña no puede superar los ${PASSWORD_MAX_BYTES} bytes.`,
    ),
  ),
});

export type LoginRequest = v.InferOutput<typeof loginSchema>;
