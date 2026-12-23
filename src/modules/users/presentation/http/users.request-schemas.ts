import * as v from 'valibot';
import { ALLOWED_IMAGE_MIME_TYPES } from '../../../../shared/application/ports/file-security-validator.port.js';
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  PasswordPolicy,
} from '../../../auth/domain/value-objects/password-policy.js';

export const updateProfileSchema = v.object({
  displayName: v.pipe(
    v.string('El nombre es obligatorio.'),
    v.trim(),
    v.minLength(2, 'El nombre debe tener al menos 2 caracteres.'),
    v.maxLength(80, 'El nombre no puede superar 80 caracteres.'),
  ),
});

export type UpdateProfileRequest = v.InferOutput<typeof updateProfileSchema>;

export const changePasswordSchema = v.object({
  currentPassword: v.pipe(
    v.string('La contraseña actual es obligatoria.'),
    v.minLength(1, 'La contraseña actual es obligatoria.'),
    v.check(
      (value) => PasswordPolicy.byteLength(value) <= PASSWORD_MAX_BYTES,
      `La contraseña no puede superar los ${PASSWORD_MAX_BYTES} bytes.`,
    ),
  ),
  newPassword: v.pipe(
    v.string('La nueva contraseña es obligatoria.'),
    v.minLength(
      PASSWORD_MIN_LENGTH,
      `La nueva contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`,
    ),
    v.check(
      (value) => PasswordPolicy.byteLength(value) <= PASSWORD_MAX_BYTES,
      `La nueva contraseña no puede superar los ${PASSWORD_MAX_BYTES} bytes.`,
    ),
  ),
});

export type ChangePasswordRequest = v.InferOutput<typeof changePasswordSchema>;

export const avatarUploadIntentSchema = v.object({
  contentType: v.pipe(
    v.string('El tipo MIME es obligatorio.'),
    v.transform((value) => value.trim().toLowerCase()),
    v.picklist(
      ALLOWED_IMAGE_MIME_TYPES,
      'La foto de perfil solo admite imágenes JPEG, PNG o WebP.',
    ),
  ),
  sizeBytes: v.pipe(
    v.number('El tamaño debe ser un número entero en bytes.'),
    v.integer('El tamaño debe ser un número entero en bytes.'),
    v.minValue(1, 'El archivo no puede estar vacío.'),
    v.maxValue(20_971_520, 'El archivo supera el límite máximo permitido.'),
  ),
});

export type AvatarUploadIntentRequest = v.InferOutput<typeof avatarUploadIntentSchema>;

export const confirmAvatarUploadSchema = v.object({
  uploadId: v.pipe(
    v.string('El uploadId es obligatorio.'),
    v.uuid('El uploadId debe ser un UUID válido.'),
  ),
});

export type ConfirmAvatarUploadRequest = v.InferOutput<typeof confirmAvatarUploadSchema>;
