import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  type SchemaObject,
} from '@nestjs/swagger';
import {
  ApiForbiddenErrorResponse,
  ApiTooManyRequestsErrorResponse,
  ApiUnauthorizedSessionResponse,
  apiErrorExample,
  apiErrorSchema,
  apiSuccessEnvelopeSchema,
} from '../../../../shared/presentation/http/swagger/api-envelope.swagger.js';
import { SESSION_COOKIE_AUTH } from '../../../../shared/presentation/http/swagger/setup-swagger.js';
import { THEME_PREFERENCES } from '../../domain/entities/user-preferences.js';
import { WORKSPACES_MESSAGES } from './workspaces.messages.js';

const userPreferencesSchema: SchemaObject = {
  type: 'object',
  required: ['defaultCurrency', 'timezone', 'theme'],
  properties: {
    defaultCurrency: {
      type: 'string',
      example: 'COP',
    },
    timezone: {
      type: 'string',
      example: 'America/Bogota',
    },
    theme: {
      type: 'string',
      enum: [...THEME_PREFERENCES],
      example: 'system',
    },
  },
};

const USER_PREFERENCES_EXAMPLE = {
  defaultCurrency: 'COP',
  timezone: 'America/Bogota',
  theme: 'system',
};

const updatePreferencesBodySchema: SchemaObject = {
  type: 'object',
  description: 'Al menos uno de los campos debe enviarse.',
  properties: {
    defaultCurrency: {
      type: 'string',
      pattern: '^[A-Z]{3}$',
      example: 'USD',
    },
    timezone: {
      type: 'string',
      example: 'America/Bogota',
    },
    theme: {
      type: 'string',
      enum: [...THEME_PREFERENCES],
      example: 'dark',
    },
  },
};

export function ApiGetPreferencesDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiOperation({
      summary: 'Consultar preferencias del usuario',
      description:
        'Devuelve la moneda por defecto, zona horaria y tema visual del usuario autenticado (`preferences:read`).',
    }),
    ApiOkResponse({
      description: 'Preferencias actuales del usuario.',
      schema: apiSuccessEnvelopeSchema(
        userPreferencesSchema,
        WORKSPACES_MESSAGES.preferencesRead,
        USER_PREFERENCES_EXAMPLE,
      ),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiUpdatePreferencesDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiOperation({
      summary: 'Actualizar preferencias del usuario',
      description:
        'Actualiza moneda por defecto, zona horaria o tema visual (`light`, `dark`, `system`) del usuario autenticado (`preferences:update`).',
    }),
    ApiBody({
      schema: updatePreferencesBodySchema,
      examples: {
        temaOscuro: {
          summary: 'Cambiar a tema oscuro y USD',
          value: {
            defaultCurrency: 'USD',
            theme: 'dark',
          },
        },
      },
    }),
    ApiOkResponse({
      description: 'Preferencias actualizadas correctamente.',
      schema: apiSuccessEnvelopeSchema(
        userPreferencesSchema,
        WORKSPACES_MESSAGES.preferencesUpdated,
        {
          defaultCurrency: 'USD',
          timezone: 'America/Bogota',
          theme: 'dark',
        },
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
            theme: ['El tema debe ser light, dark o system.'],
          },
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}
