import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiUnauthorizedResponse,
  type SchemaObject,
} from '@nestjs/swagger';
import {
  ApiTooManyRequestsErrorResponse,
  ApiUnauthorizedSessionResponse,
  apiErrorExample,
  apiErrorSchema,
  apiSuccessEnvelopeSchema,
} from '../../../../shared/presentation/http/swagger/api-envelope.swagger.js';
import { SESSION_COOKIE_AUTH } from '../../../../shared/presentation/http/swagger/setup-swagger.js';
import { WORKSPACE_ROLES } from '../../domain/entities/workspace.js';
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
} from '../../domain/value-objects/password-policy.js';
import { AUTH_MESSAGES } from './auth.messages.js';

const publicUserSchema: SchemaObject = {
  type: 'object',
  required: ['id', 'email', 'displayName', 'createdAt'],
  properties: {
    id: {
      type: 'string',
      format: 'uuid',
      example: '0195c3a8-7b1e-7a2c-9d4e-123456789abc',
    },
    email: {
      type: 'string',
      format: 'email',
      example: 'ana.perez@example.com',
    },
    displayName: {
      type: 'string',
      example: 'Ana Pérez',
    },
    avatarUrl: {
      type: 'string',
      format: 'uri',
      nullable: true,
      description:
        'URL prefirmada temporal de la foto de perfil en Cloudflare R2 (o null si no tiene).',
      example: null,
    },
    createdAt: {
      type: 'string',
      format: 'date-time',
      example: '2026-12-15T18:30:00.000Z',
    },
  },
};

const workspaceSummarySchema: SchemaObject = {
  type: 'object',
  nullable: true,
  required: ['id', 'name', 'role'],
  properties: {
    id: {
      type: 'string',
      format: 'uuid',
      example: '0195c3a8-7b1e-7a2c-9d4e-abcdef123456',
    },
    name: {
      type: 'string',
      example: 'Espacio de Ana Pérez',
    },
    role: {
      type: 'string',
      enum: [...WORKSPACE_ROLES],
      example: 'OWNER',
    },
  },
};

const sessionIdentitySchema: SchemaObject = {
  type: 'object',
  required: ['user', 'workspace', 'expiresAt', 'idleTimeoutSeconds'],
  properties: {
    user: publicUserSchema,
    workspace: workspaceSummarySchema,
    expiresAt: {
      type: 'string',
      format: 'date-time',
      description:
        'Instante ISO 8601 UTC en que caduca la sesión actual si no hay actividad (ventana deslizante de 30 minutos por defecto).',
      example: '2026-12-15T19:00:00.000Z',
    },
    idleTimeoutSeconds: {
      type: 'integer',
      description: 'TTL deslizante de inactividad en segundos configurado en el servidor.',
      example: 1800,
    },
  },
};

const SESSION_IDENTITY_EXAMPLE = {
  user: {
    id: '0195c3a8-7b1e-7a2c-9d4e-123456789abc',
    email: 'ana.perez@example.com',
    displayName: 'Ana Pérez',
    avatarUrl: null,
    createdAt: '2026-12-15T18:30:00.000Z',
  },
  workspace: {
    id: '0195c3a8-7b1e-7a2c-9d4e-abcdef123456',
    name: 'Espacio de Ana Pérez',
    role: 'OWNER',
  },
  expiresAt: '2026-12-15T19:00:00.000Z',
  idleTimeoutSeconds: 1800,
};

const SET_SESSION_COOKIE_HEADERS = {
  'Set-Cookie': {
    description:
      'Cookie HttpOnly de sesión (`fos_session` por defecto) con Max-Age y Expires alineados al TTL deslizante de inactividad (30 min por defecto), SameSite=Lax y Path=/. En producción incluye Secure.',
    schema: {
      type: 'string',
      example:
        'fos_session=opaque-session-token; Max-Age=1800; Path=/; Expires=Tue, 15 Dec 2026 19:00:00 GMT; HttpOnly; SameSite=Lax',
    },
  },
};

const CLEAR_SESSION_COOKIE_HEADERS = {
  'Set-Cookie': {
    description: 'Elimina la cookie de sesión en el navegador.',
    schema: {
      type: 'string',
      example:
        'fos_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax',
    },
  },
};

const registerBodySchema: SchemaObject = {
  type: 'object',
  required: ['email', 'password', 'displayName'],
  properties: {
    email: {
      type: 'string',
      format: 'email',
      maxLength: 254,
      description: 'Correo electrónico del usuario (se recorta y convierte a minúsculas).',
      example: 'ana.perez@example.com',
    },
    password: {
      type: 'string',
      format: 'password',
      minLength: PASSWORD_MIN_LENGTH,
      description: `Contraseña de acceso (mínimo ${PASSWORD_MIN_LENGTH} caracteres y máximo ${PASSWORD_MAX_BYTES} bytes UTF-8).`,
      example: 'secreto-seguro-123',
    },
    displayName: {
      type: 'string',
      minLength: 2,
      maxLength: 80,
      description: 'Nombre visible del usuario y base para su espacio privado inicial.',
      example: 'Ana Pérez',
    },
  },
};

const loginBodySchema: SchemaObject = {
  type: 'object',
  required: ['email', 'password'],
  properties: {
    email: {
      type: 'string',
      minLength: 1,
      maxLength: 254,
      description: 'Correo electrónico de la cuenta.',
      example: 'ana.perez@example.com',
    },
    password: {
      type: 'string',
      format: 'password',
      minLength: 1,
      description: `Contraseña de la cuenta (máximo ${PASSWORD_MAX_BYTES} bytes UTF-8).`,
      example: 'secreto-seguro-123',
    },
  },
};

export function ApiRegisterDocs(): MethodDecorator {
  return applyDecorators(
    ApiOperation({
      summary: 'Registrar un usuario nuevo',
      description:
        'Crea la cuenta, genera su espacio privado inicial con rol OWNER y emite la cookie HttpOnly de sesión. Si llega una cookie activa, rota la sesión anterior.',
    }),
    ApiBody({
      schema: registerBodySchema,
      examples: {
        nuevoUsuario: {
          summary: 'Registro válido',
          value: {
            email: 'ana.perez@example.com',
            password: 'secreto-seguro-123',
            displayName: 'Ana Pérez',
          },
        },
      },
    }),
    ApiCreatedResponse({
      description: 'Usuario registrado y sesión iniciada.',
      headers: SET_SESSION_COOKIE_HEADERS,
      schema: apiSuccessEnvelopeSchema(
        sessionIdentitySchema,
        AUTH_MESSAGES.registered,
        SESSION_IDENTITY_EXAMPLE,
      ),
    }),
    ApiBadRequestResponse({
      description: 'Error de validación en los campos enviados.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'VALIDATION_ERROR',
          message: 'La solicitud contiene datos inválidos.',
          fields: {
            email: ['El correo no tiene un formato válido.'],
            password: [`La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`],
          },
        }),
      },
    }),
    ApiConflictResponse({
      description: 'El correo ya se encuentra registrado.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'EMAIL_TAKEN',
          message: 'Ya existe una cuenta con este correo.',
        }),
      },
    }),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiLoginDocs(): MethodDecorator {
  return applyDecorators(
    ApiOperation({
      summary: 'Iniciar sesión',
      description:
        'Valida las credenciales y emite la cookie HttpOnly de sesión. Si ya existía una cookie activa, rota la sesión.',
    }),
    ApiBody({
      schema: loginBodySchema,
      examples: {
        credencialesValidas: {
          summary: 'Inicio de sesión válido',
          value: {
            email: 'ana.perez@example.com',
            password: 'secreto-seguro-123',
          },
        },
      },
    }),
    ApiOkResponse({
      description: 'Sesión iniciada correctamente.',
      headers: SET_SESSION_COOKIE_HEADERS,
      schema: apiSuccessEnvelopeSchema(
        sessionIdentitySchema,
        AUTH_MESSAGES.loggedIn,
        SESSION_IDENTITY_EXAMPLE,
      ),
    }),
    ApiBadRequestResponse({
      description: 'Error de validación en los campos enviados.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'VALIDATION_ERROR',
          message: 'La solicitud contiene datos inválidos.',
          fields: {
            email: ['El correo es obligatorio.'],
          },
        }),
      },
    }),
    ApiUnauthorizedResponse({
      description: 'Correo o contraseña incorrectos.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'INVALID_CREDENTIALS',
          message: 'Correo o contraseña incorrectos.',
        }),
      },
    }),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiLogoutDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiOperation({
      summary: 'Cerrar sesión (idempotente)',
      description:
        'Revoca la sesión asociada a la cookie actual si existe y sigue activa, y limpia la cookie en el navegador. Es idempotente: responde siempre `204` incluso sin cookie o si la sesión ya expiró por inactividad.',
    }),
    ApiNoContentResponse({
      description: 'Sesión cerrada o ya inexistente; cookie eliminada (sin cuerpo).',
      headers: CLEAR_SESSION_COOKIE_HEADERS,
    }),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiMeDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiOperation({
      summary: 'Consultar la sesión actual',
      description:
        'Devuelve el usuario autenticado, su espacio de trabajo y el nuevo `expiresAt` tras extender la ventana deslizante de inactividad (30 min por defecto) y refrescar la cookie `fos_session`. Si pasaron 30 min sin actividad responde `401 SESSION_EXPIRED`.',
    }),
    ApiOkResponse({
      description: 'Sesión activa válida (expiración extendida y cookie refrescada).',
      headers: SET_SESSION_COOKIE_HEADERS,
      schema: apiSuccessEnvelopeSchema(
        sessionIdentitySchema,
        AUTH_MESSAGES.sessionActive,
        SESSION_IDENTITY_EXAMPLE,
      ),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}
