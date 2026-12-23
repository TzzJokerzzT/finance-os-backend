import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiUnprocessableEntityResponse,
  type SchemaObject,
} from '@nestjs/swagger';
import { ALLOWED_IMAGE_MIME_TYPES } from '../../../../shared/application/ports/file-security-validator.port.js';
import {
  ApiTooManyRequestsErrorResponse,
  ApiUnauthorizedSessionResponse,
  apiErrorExample,
  apiErrorSchema,
  apiSuccessEnvelopeSchema,
} from '../../../../shared/presentation/http/swagger/api-envelope.swagger.js';
import { SESSION_COOKIE_AUTH } from '../../../../shared/presentation/http/swagger/setup-swagger.js';
import { USERS_MESSAGES } from './users.messages.js';

const userProfileViewSchema: SchemaObject = {
  type: 'object',
  required: [
    'id',
    'email',
    'displayName',
    'hasAvatar',
    'avatarUrl',
    'avatarUpdatedAt',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    id: { type: 'string', format: 'uuid', example: '0195c3a8-7b1e-7a2c-9d4e-123456789abc' },
    email: { type: 'string', format: 'email', example: 'ana.perez@example.com' },
    displayName: { type: 'string', example: 'Ana María Pérez' },
    hasAvatar: { type: 'boolean', example: true },
    avatarUrl: {
      type: 'string',
      format: 'uri',
      nullable: true,
      example: 'https://<account>.r2.cloudflarestorage.com/finance-os/users/.../avatar.webp',
    },
    avatarUpdatedAt: { type: 'string', format: 'date-time', nullable: true },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

const USER_PROFILE_EXAMPLE = {
  id: '0195c3a8-7b1e-7a2c-9d4e-123456789abc',
  email: 'ana.perez@example.com',
  displayName: 'Ana María Pérez',
  hasAvatar: true,
  avatarUrl: 'https://<account>.r2.cloudflarestorage.com/finance-os/users/.../avatar.webp',
  avatarUpdatedAt: '2026-12-23T18:05:00.000Z',
  createdAt: '2026-12-15T18:30:00.000Z',
  updatedAt: '2026-12-23T18:05:00.000Z',
};

const avatarUploadIntentSchema: SchemaObject = {
  type: 'object',
  required: ['uploadId', 'uploadUrl', 'expiresAt', 'maxSizeBytes', 'requiredHeaders'],
  properties: {
    uploadId: { type: 'string', format: 'uuid' },
    uploadUrl: { type: 'string', format: 'uri' },
    expiresAt: { type: 'string', format: 'date-time' },
    maxSizeBytes: { type: 'integer', example: 5242880 },
    requiredHeaders: {
      type: 'object',
      additionalProperties: { type: 'string' },
      example: { 'Content-Type': 'image/png' },
    },
  },
};

const passwordChangedSchema: SchemaObject = {
  type: 'object',
  required: ['expiresAt', 'idleTimeoutSeconds'],
  properties: {
    expiresAt: { type: 'string', format: 'date-time', example: '2026-12-23T18:35:00.000Z' },
    idleTimeoutSeconds: { type: 'integer', example: 1800 },
  },
};

function ApiProtectedUserDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiUnauthorizedSessionResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiGetUserProfileDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedUserDocs(),
    ApiOperation({
      summary: 'Obtener perfil del usuario autenticado',
      description:
        'Devuelve los datos del perfil del usuario actual incluyendo una URL prefirmada temporal (`avatarUrl`) si tiene foto de perfil.',
    }),
    ApiOkResponse({
      description: 'Perfil del usuario actual.',
      schema: apiSuccessEnvelopeSchema(
        userProfileViewSchema,
        USERS_MESSAGES.profile,
        USER_PROFILE_EXAMPLE,
      ),
    }),
  );
}

export function ApiUpdateUserProfileDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedUserDocs(),
    ApiOperation({
      summary: 'Actualizar datos básicos del perfil',
      description:
        'Actualiza el nombre visible (`displayName`) del usuario autenticado. El correo (`email`) es de solo lectura.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['displayName'],
        properties: { displayName: { type: 'string', example: 'Ana María Pérez' } },
      },
      examples: {
        actualizarNombre: {
          summary: 'Actualizar nombre visible',
          value: { displayName: 'Ana María Pérez' },
        },
      },
    }),
    ApiOkResponse({
      description: 'Perfil actualizado correctamente.',
      schema: apiSuccessEnvelopeSchema(
        userProfileViewSchema,
        USERS_MESSAGES.profileUpdated,
        USER_PROFILE_EXAMPLE,
      ),
    }),
    ApiBadRequestResponse({
      description: 'Datos de perfil inválidos.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'VALIDATION_ERROR',
          message: 'Los datos enviados no son válidos.',
          fields: { displayName: ['El nombre debe tener al menos 2 caracteres.'] },
        }),
      },
    }),
  );
}

export function ApiChangePasswordDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedUserDocs(),
    ApiOperation({
      summary: 'Cambiar contraseña del usuario',
      description:
        'Valida la contraseña actual, actualiza el hash bcrypt, revoca todas las demás sesiones activas (`password_changed`) y emite una nueva cookie de sesión rotada para el dispositivo actual.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['currentPassword', 'newPassword'],
        properties: {
          currentPassword: { type: 'string', format: 'password' },
          newPassword: { type: 'string', format: 'password' },
        },
      },
      examples: {
        cambiarClave: {
          summary: 'Rotación de contraseña',
          value: {
            currentPassword: 'clave-actual-1234',
            newPassword: 'nueva-clave-segura-567',
          },
        },
      },
    }),
    ApiOkResponse({
      description: 'Contraseña actualizada y sesión rotada.',
      headers: {
        'Set-Cookie': {
          description:
            'Nueva cookie HttpOnly de sesión rotada (`fos_session`), reemplazando el token anterior.',
          schema: {
            type: 'string',
            example: 'fos_session=<nuevo-token>; Max-Age=1800; Path=/; HttpOnly; SameSite=Lax',
          },
        },
      },
      schema: apiSuccessEnvelopeSchema(passwordChangedSchema, USERS_MESSAGES.passwordChanged, {
        expiresAt: '2026-12-23T18:35:00.000Z',
        idleTimeoutSeconds: 1800,
      }),
    }),
    ApiBadRequestResponse({
      description: 'Contraseña actual incorrecta, repetida o inválida.',
      content: {
        'application/json': {
          schema: apiErrorSchema,
          examples: {
            actualIncorrecta: {
              value: apiErrorExample({
                code: 'INVALID_CURRENT_PASSWORD',
                message: 'La contraseña actual no es correcta.',
              }),
            },
            mismaContrasena: {
              value: apiErrorExample({
                code: 'SAME_PASSWORD_NOT_ALLOWED',
                message: 'La nueva contraseña debe ser distinta a la actual.',
              }),
            },
          },
        },
      },
    }),
  );
}

export function ApiAvatarUploadIntentDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedUserDocs(),
    ApiOperation({
      summary: 'Solicitar URL prefirmada para subir foto de perfil (Paso 1)',
      description:
        'Genera un enlace PUT temporal (5 min) hacia `staging/avatars/{userId}/{uploadId}` en Cloudflare R2. Máximo 5 MB; solo JPEG, PNG o WebP.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['contentType', 'sizeBytes'],
        properties: {
          contentType: { type: 'string', enum: [...ALLOWED_IMAGE_MIME_TYPES] },
          sizeBytes: { type: 'integer', example: 245760 },
        },
      },
      examples: {
        avatarPng: {
          summary: 'Foto de perfil PNG',
          value: { contentType: 'image/png', sizeBytes: 245760 },
        },
      },
    }),
    ApiCreatedResponse({
      description: 'URL prefirmada de subida en cuarentena generada.',
      schema: apiSuccessEnvelopeSchema(avatarUploadIntentSchema, USERS_MESSAGES.avatarIntent, {
        uploadId: '0195c3a8-7b1e-7a2c-9d4e-bbbbbbbbbbbb',
        uploadUrl: 'https://<account>.r2.cloudflarestorage.com/finance-os/staging/avatars/...',
        expiresAt: '2026-12-23T18:10:00.000Z',
        maxSizeBytes: 5242880,
        requiredHeaders: { 'Content-Type': 'image/png' },
      }),
    }),
    ApiBadRequestResponse({
      description: 'Tipo de imagen no permitido en el esquema.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'VALIDATION_ERROR',
          message: 'Los datos enviados no son válidos.',
          fields: { contentType: ['Solo se permiten imágenes JPEG, PNG o WebP.'] },
        }),
      },
    }),
    ApiUnprocessableEntityResponse({
      description: 'Tipo no permitido o tamaño mayor a 5 MB.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'FILE_TOO_LARGE',
          message: 'El archivo supera el tamaño máximo permitido (5 MB).',
        }),
      },
    }),
    ApiServiceUnavailableResponse({
      description: 'Cloudflare R2 no configurado.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'OBJECT_STORAGE_NOT_CONFIGURED',
          message: 'El almacenamiento de objetos no está configurado en el servidor.',
        }),
      },
    }),
  );
}

export function ApiConfirmAvatarUploadDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedUserDocs(),
    ApiOperation({
      summary: 'Validar, sanitizar y confirmar foto de perfil (Paso 2)',
      description:
        'Inspecciona magic bytes reales, bloquea SVG/HTML/ejecutables/archivos corruptos, re-codifica la imagen a WebP limpio (512x512, sin EXIF ni polyglots) y la promueve a `users/{userId}/avatar/{uploadId}.webp`, eliminando la foto anterior.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['uploadId'],
        properties: { uploadId: { type: 'string', format: 'uuid' } },
      },
      examples: {
        confirmarAvatar: {
          summary: 'Confirmar carga de avatar',
          value: { uploadId: '0195c3a8-7b1e-7a2c-9d4e-bbbbbbbbbbbb' },
        },
      },
    }),
    ApiOkResponse({
      description: 'Foto de perfil confirmada con nueva `avatarUrl`.',
      schema: apiSuccessEnvelopeSchema(
        userProfileViewSchema,
        USERS_MESSAGES.avatarConfirmed,
        USER_PROFILE_EXAMPLE,
      ),
    }),
    ApiGoneResponse({
      description: 'Archivo temporal no encontrado o expirado en staging.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'AVATAR_UPLOAD_NOT_FOUND',
          message: 'La imagen temporal no fue encontrada en cuarentena o expiró.',
        }),
      },
    }),
    ApiUnprocessableEntityResponse({
      description: 'Archivo inválido, corrupto o malicioso (eliminado de staging).',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'MALICIOUS_FILE_DETECTED',
          message: 'El archivo contiene elementos activos o potencialmente maliciosos.',
        }),
      },
    }),
  );
}

export function ApiDeleteUserAvatarDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedUserDocs(),
    ApiOperation({
      summary: 'Eliminar foto de perfil',
      description:
        'Elimina la foto de perfil actual de Cloudflare R2 y limpia la referencia en el usuario.',
    }),
    ApiOkResponse({
      description: 'Foto de perfil eliminada.',
      schema: apiSuccessEnvelopeSchema(userProfileViewSchema, USERS_MESSAGES.avatarDeleted, {
        ...USER_PROFILE_EXAMPLE,
        hasAvatar: false,
        avatarUrl: null,
        avatarUpdatedAt: null,
      }),
    }),
  );
}
