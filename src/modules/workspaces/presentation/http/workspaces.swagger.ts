import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  type SchemaObject,
} from '@nestjs/swagger';
import { PERMISSIONS } from '../../../../shared/authz/permissions.js';
import { WORKSPACE_ROLES } from '../../../../shared/domain/workspace-role.js';
import {
  ApiForbiddenErrorResponse,
  ApiTooManyRequestsErrorResponse,
  ApiUnauthorizedSessionResponse,
  apiErrorExample,
  apiErrorSchema,
  apiSuccessEnvelopeSchema,
} from '../../../../shared/presentation/http/swagger/api-envelope.swagger.js';
import { SESSION_COOKIE_AUTH } from '../../../../shared/presentation/http/swagger/setup-swagger.js';
import { WORKSPACES_MESSAGES } from './workspaces.messages.js';

const workspaceDetailSchema: SchemaObject = {
  type: 'object',
  required: ['id', 'name', 'baseCurrency', 'timezone', 'role', 'createdAt'],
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
    baseCurrency: {
      type: 'string',
      example: 'COP',
    },
    timezone: {
      type: 'string',
      example: 'America/Bogota',
    },
    role: {
      type: 'string',
      enum: [...WORKSPACE_ROLES],
      example: 'OWNER',
    },
    createdAt: {
      type: 'string',
      format: 'date-time',
      example: '2026-12-15T18:30:00.000Z',
    },
  },
};

const WORKSPACE_DETAIL_EXAMPLE = {
  id: '0195c3a8-7b1e-7a2c-9d4e-abcdef123456',
  name: 'Espacio de Ana Pérez',
  baseCurrency: 'COP',
  timezone: 'America/Bogota',
  role: 'OWNER',
  createdAt: '2026-12-15T18:30:00.000Z',
};

const workspaceMemberSchema: SchemaObject = {
  type: 'object',
  required: ['userId', 'email', 'displayName', 'role', 'joinedAt'],
  properties: {
    userId: { type: 'string', format: 'uuid' },
    email: { type: 'string', format: 'email' },
    displayName: { type: 'string' },
    role: { type: 'string', enum: [...WORKSPACE_ROLES] },
    joinedAt: { type: 'string', format: 'date-time' },
  },
};

const workspaceMembersListSchema: SchemaObject = {
  type: 'array',
  items: workspaceMemberSchema,
};

const workspacePermissionsSchema: SchemaObject = {
  type: 'object',
  required: ['workspaceId', 'role', 'permissions'],
  properties: {
    workspaceId: { type: 'string', format: 'uuid' },
    role: { type: 'string', enum: [...WORKSPACE_ROLES] },
    permissions: {
      type: 'array',
      items: {
        type: 'string',
        enum: [...PERMISSIONS],
      },
    },
  },
};

const updateWorkspaceBodySchema: SchemaObject = {
  type: 'object',
  description: 'Al menos uno de los campos debe enviarse.',
  properties: {
    name: {
      type: 'string',
      minLength: 2,
      maxLength: 80,
      example: 'Finanzas Familiares',
    },
    baseCurrency: {
      type: 'string',
      pattern: '^[A-Z]{3}$',
      example: 'USD',
    },
    timezone: {
      type: 'string',
      example: 'America/Mexico_City',
    },
  },
};

function WorkspaceIdParam(): MethodDecorator {
  return ApiParam({
    name: 'workspaceId',
    description: 'UUID del espacio de trabajo al que pertenece el usuario autenticado.',
    schema: {
      type: 'string',
      format: 'uuid',
    },
    example: '0195c3a8-7b1e-7a2c-9d4e-abcdef123456',
  });
}

export function ApiCurrentWorkspaceDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiOperation({
      summary: 'Consultar el espacio de trabajo activo',
      description:
        'Resuelve en el servidor el espacio de trabajo principal del usuario autenticado (ignora encabezados o parámetros del cliente). Requiere permiso `workspace:read`.',
    }),
    ApiOkResponse({
      description: 'Espacio de trabajo resuelto desde la sesión.',
      schema: apiSuccessEnvelopeSchema(
        workspaceDetailSchema,
        WORKSPACES_MESSAGES.workspaceDetail,
        WORKSPACE_DETAIL_EXAMPLE,
      ),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiGetWorkspaceDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    WorkspaceIdParam(),
    ApiOperation({
      summary: 'Consultar un espacio de trabajo por ID',
      description:
        'Devuelve el detalle del espacio de trabajo si el usuario tiene membresía activa. Si pertenece a otro usuario o no existe, responde `403 FORBIDDEN` uniforme. Requiere `workspace:read`.',
    }),
    ApiOkResponse({
      description: 'Detalle del espacio de trabajo.',
      schema: apiSuccessEnvelopeSchema(
        workspaceDetailSchema,
        WORKSPACES_MESSAGES.workspaceDetail,
        WORKSPACE_DETAIL_EXAMPLE,
      ),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiUpdateWorkspaceDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    WorkspaceIdParam(),
    ApiOperation({
      summary: 'Actualizar configuración del espacio de trabajo',
      description:
        'Actualiza nombre, moneda base o zona horaria del espacio. Requiere rol `OWNER` o `ADMIN` (`workspace:update`).',
    }),
    ApiBody({
      schema: updateWorkspaceBodySchema,
      examples: {
        actualizarNombreYMoneda: {
          summary: 'Actualizar nombre y moneda base',
          value: {
            name: 'Finanzas Familiares',
            baseCurrency: 'USD',
            timezone: 'America/Mexico_City',
          },
        },
      },
    }),
    ApiOkResponse({
      description: 'Espacio de trabajo actualizado.',
      schema: apiSuccessEnvelopeSchema(
        workspaceDetailSchema,
        WORKSPACES_MESSAGES.workspaceUpdated,
        {
          ...WORKSPACE_DETAIL_EXAMPLE,
          name: 'Finanzas Familiares',
          baseCurrency: 'USD',
          timezone: 'America/Mexico_City',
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
            baseCurrency: ['La moneda debe tener un código ISO de 3 letras (ej. COP, USD).'],
          },
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiListWorkspaceMembersDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    WorkspaceIdParam(),
    ApiOperation({
      summary: 'Listar miembros del espacio de trabajo',
      description:
        'Lista los integrantes y sus roles en el espacio indicado. Requiere rol `OWNER` o `ADMIN` (`workspace:manage_members`).',
    }),
    ApiOkResponse({
      description: 'Listado de miembros.',
      schema: apiSuccessEnvelopeSchema(
        workspaceMembersListSchema,
        WORKSPACES_MESSAGES.membersListed,
        {
          members: [
            {
              userId: '0195c3a8-7b1e-7a2c-9d4e-123456789abc',
              email: 'ana.perez@example.com',
              displayName: 'Ana Pérez',
              role: 'OWNER',
              joinedAt: '2026-12-15T18:30:00.000Z',
            },
          ],
        },
      ),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiWorkspacePermissionsDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    WorkspaceIdParam(),
    ApiOperation({
      summary: 'Consultar matriz de permisos efectivos en el espacio',
      description:
        'Devuelve el rol del usuario en el espacio y los permisos concedidos por la matriz RBAC (`workspace:read`).',
    }),
    ApiOkResponse({
      description: 'Permisos efectivos del usuario en el espacio.',
      schema: apiSuccessEnvelopeSchema(
        workspacePermissionsSchema,
        WORKSPACES_MESSAGES.permissionsListed,
        {
          workspaceId: '0195c3a8-7b1e-7a2c-9d4e-abcdef123456',
          role: 'OWNER',
          permissions: ['workspace:read', 'workspace:update', 'workspace:delete'],
        },
      ),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}
