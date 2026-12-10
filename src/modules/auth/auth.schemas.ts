import * as v from 'valibot';

export const PASSWORD_MIN_LENGTH = 8;

/**
 * bcrypt trunca la entrada a 72 bytes. En lugar de aceptar en silencio una
 * contraseña que después no coincide, se rechaza de forma explícita.
 */
export const PASSWORD_MAX_BYTES = 72;

const EMAIL_MAX_LENGTH = 254;

// El correo se normaliza antes de validar: misma forma canónica en registro y login.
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
  v.minLength(PASSWORD_MIN_LENGTH, 'La contraseña debe tener al menos 8 caracteres.'),
  v.maxBytes(PASSWORD_MAX_BYTES, 'La contraseña no puede superar los 72 bytes.'),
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

export type RegisterInput = v.InferOutput<typeof registerSchema>;

/**
 * El login no valida el formato del correo ni la fortaleza de la contraseña:
 * cualquier diferencia de validación filtraría información sobre la cuenta.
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
    v.maxBytes(PASSWORD_MAX_BYTES, 'La contraseña no puede superar los 72 bytes.'),
  ),
});

export type LoginInput = v.InferOutput<typeof loginSchema>;
