import {
  ApiForbiddenResponse,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  type ExamplesObject,
  type SchemaObject,
} from '@nestjs/swagger';
import { type ApiErrorBody, errorBody } from '../envelope/api-envelope.js';

export const apiErrorSchema: SchemaObject = {
  type: 'object',
  required: ['status', 'data', 'message', 'errors'],
  properties: {
    status: {
      type: 'string',
      enum: ['error'],
      example: 'error',
    },
    data: {
      type: 'object',
      nullable: true,
      example: null,
    },
    message: {
      type: 'string',
    },
    errors: {
      type: 'object',
      required: ['code', 'fields'],
      properties: {
        code: {
          type: 'string',
        },
        fields: {
          type: 'object',
          nullable: true,
          additionalProperties: {
            type: 'array',
            items: { type: 'string' },
          },
        },
      },
    },
  },
};

export function apiErrorExample(input: {
  code: string;
  message: string;
  fields?: Record<string, string[]> | null;
}): ApiErrorBody {
  return errorBody(input.code, input.message, input.fields ?? null);
}

export function apiErrorResponseContent(examples: ExamplesObject) {
  return {
    'application/json': {
      schema: apiErrorSchema,
      examples,
    },
  };
}

export function apiSuccessEnvelopeSchema(
  dataSchema: SchemaObject,
  messageExample: string,
  dataExample: Record<string, unknown>,
): SchemaObject {
  return {
    type: 'object',
    required: ['status', 'data', 'message'],
    properties: {
      status: {
        type: 'string',
        enum: ['success'],
        example: 'success',
      },
      data: dataSchema,
      message: {
        type: 'string',
        example: messageExample,
      },
    },
    example: {
      status: 'success',
      data: dataExample,
      message: messageExample,
    },
  };
}

export function ApiTooManyRequestsErrorResponse(): MethodDecorator & ClassDecorator {
  return ApiTooManyRequestsResponse({
    description: 'Límite de solicitudes excedido para el perfil de la ruta.',
    headers: {
      'Retry-After': {
        description: 'Segundos aproximados antes de poder reintentar la petición.',
        schema: { type: 'integer', example: 60 },
      },
    },
    schema: {
      ...apiErrorSchema,
      example: apiErrorExample({
        code: 'TOO_MANY_REQUESTS',
        message: 'Demasiadas solicitudes. Espera un momento antes de reintentar.',
      }),
    },
  });
}

export function ApiForbiddenErrorResponse(): MethodDecorator & ClassDecorator {
  return ApiForbiddenResponse({
    description: 'Sin membresía en el espacio de trabajo o rol insuficiente.',
    schema: {
      ...apiErrorSchema,
      example: apiErrorExample({
        code: 'FORBIDDEN',
        message: 'No tienes permisos para acceder a este recurso.',
      }),
    },
  });
}

export function ApiUnauthorizedSessionResponse(): MethodDecorator & ClassDecorator {
  return ApiUnauthorizedResponse({
    description:
      'No hay cookie de sesión, la sesión expiró por inactividad (`SESSION_EXPIRED`) o se detectó reuso de un token rotado (`SESSION_REUSED`).',
    content: apiErrorResponseContent({
      sinSesion: {
        summary: 'Cookie ausente o sesión inválida',
        value: apiErrorExample({
          code: 'UNAUTHENTICATED',
          message: 'Se requiere una sesión activa.',
        }),
      },
      sesionExpirada: {
        summary: 'Sesión expirada por inactividad (30 min sin peticiones autenticadas)',
        value: apiErrorExample({
          code: 'SESSION_EXPIRED',
          message: 'La sesión expiró por inactividad. Inicia sesión de nuevo.',
        }),
      },
      sesionReusada: {
        summary: 'Token ya rotado reutilizado (revoca las sesiones del usuario)',
        value: apiErrorExample({
          code: 'SESSION_REUSED',
          message: 'La sesión fue reemplazada. Inicia sesión de nuevo.',
        }),
      },
    }),
  });
}
