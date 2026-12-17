import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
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
import { ACCOUNT_TYPES } from '../../domain/entities/account.js';
import { ACCOUNTS_MESSAGES } from './accounts.messages.js';

export const accountViewSchema: SchemaObject = {
  type: 'object',
  required: [
    'id',
    'workspaceId',
    'ledgerAccountId',
    'name',
    'institution',
    'type',
    'nature',
    'currency',
    'initialBalance',
    'currentBalance',
    'openedAt',
    'isActive',
    'creditLimit',
    'availableCredit',
    'billingDay',
    'paymentDueDay',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    id: { type: 'string', format: 'uuid' },
    workspaceId: { type: 'string', format: 'uuid' },
    ledgerAccountId: { type: 'string', format: 'uuid' },
    name: { type: 'string', example: 'Cuenta Nómina' },
    institution: { type: 'string', nullable: true, example: 'Bancolombia' },
    type: { type: 'string', enum: [...ACCOUNT_TYPES], example: 'SAVINGS' },
    nature: { type: 'string', enum: ['ASSET', 'LIABILITY'], example: 'ASSET' },
    currency: { type: 'string', example: 'COP' },
    initialBalance: { type: 'integer', format: 'int64', example: 1500000 },
    currentBalance: { type: 'integer', format: 'int64', example: 1500000 },
    openedAt: { type: 'string', format: 'date-time' },
    isActive: { type: 'boolean', example: true },
    creditLimit: { type: 'integer', format: 'int64', nullable: true, example: null },
    availableCredit: { type: 'integer', format: 'int64', nullable: true, example: null },
    billingDay: { type: 'integer', nullable: true, example: null },
    paymentDueDay: { type: 'integer', nullable: true, example: null },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

export const ACCOUNT_VIEW_EXAMPLE = {
  id: '0195c3a8-7b1e-7a2c-9d4e-333333333333',
  workspaceId: '0195c3a8-7b1e-7a2c-9d4e-abcdef123456',
  ledgerAccountId: '0195c3a8-7b1e-7a2c-9d4e-444444444444',
  name: 'Cuenta Nómina',
  institution: 'Bancolombia',
  type: 'SAVINGS',
  nature: 'ASSET',
  currency: 'COP',
  initialBalance: 1500000,
  currentBalance: 1500000,
  openedAt: '2026-12-16T18:00:00.000Z',
  isActive: true,
  creditLimit: null,
  availableCredit: null,
  billingDay: null,
  paymentDueDay: null,
  createdAt: '2026-12-16T18:00:00.000Z',
  updatedAt: '2026-12-16T18:00:00.000Z',
};

export function ApiListAccountsDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiOperation({
      summary: 'Listar cuentas del espacio con saldo calculado desde el libro',
      description:
        'Devuelve las cuentas del espacio paginadas (`limit`, `offset`) junto con `currentBalance` calculado desde `initialBalance` y `journal_entries` publicados.',
    }),
    ApiQuery({ name: 'type', required: false, enum: [...ACCOUNT_TYPES] }),
    ApiQuery({ name: 'includeInactive', required: false, type: Boolean }),
    ApiQuery({ name: 'limit', required: false, type: Number, example: 20 }),
    ApiQuery({ name: 'offset', required: false, type: Number, example: 0 }),
    ApiOkResponse({
      description: 'Listado paginado de cuentas.',
      schema: apiSuccessEnvelopeSchema(
        {
          type: 'object',
          required: ['items', 'pagination'],
          properties: {
            items: { type: 'array', items: accountViewSchema },
            pagination: {
              type: 'object',
              required: ['total', 'limit', 'offset'],
              properties: {
                total: { type: 'integer', example: 1 },
                limit: { type: 'integer', example: 20 },
                offset: { type: 'integer', example: 0 },
              },
            },
          },
        },
        ACCOUNTS_MESSAGES.listed,
        {
          items: [ACCOUNT_VIEW_EXAMPLE],
          pagination: { total: 1, limit: 20, offset: 0 },
        },
      ),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiCreateAccountDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiOperation({
      summary: 'Crear una cuenta financiera o tarjeta de crédito',
      description:
        'Crea la cuenta y su cuenta contable 1:1 en una transacción atómica. Las tarjetas (`CREDIT_CARD`) se modelan como pasivo (`LIABILITY`) y exigen `creditLimit` positivo.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['name', 'type'],
        properties: {
          name: { type: 'string', example: 'Cuenta Nómina' },
          institution: { type: 'string', nullable: true, example: 'Bancolombia' },
          type: { type: 'string', enum: [...ACCOUNT_TYPES], example: 'SAVINGS' },
          currency: { type: 'string', example: 'COP' },
          initialBalance: { type: 'integer', format: 'int64', example: 1500000 },
          openedAt: { type: 'string', format: 'date-time' },
          creditLimit: { type: 'integer', format: 'int64', nullable: true },
          billingDay: { type: 'integer', nullable: true },
          paymentDueDay: { type: 'integer', nullable: true },
        },
      },
      examples: {
        ahorros: {
          summary: 'Cuenta de ahorros',
          value: {
            name: 'Cuenta Nómina',
            institution: 'Bancolombia',
            type: 'SAVINGS',
            currency: 'COP',
            initialBalance: 1500000,
          },
        },
        tarjetaCredito: {
          summary: 'Tarjeta de crédito (pasivo)',
          value: {
            name: 'Visa Oro',
            institution: 'Banco de Bogotá',
            type: 'CREDIT_CARD',
            currency: 'COP',
            initialBalance: 0,
            creditLimit: 5000000,
            billingDay: 15,
            paymentDueDay: 28,
          },
        },
      },
    }),
    ApiCreatedResponse({
      description: 'Cuenta creada correctamente.',
      schema: apiSuccessEnvelopeSchema(
        accountViewSchema,
        ACCOUNTS_MESSAGES.created,
        ACCOUNT_VIEW_EXAMPLE,
      ),
    }),
    ApiBadRequestResponse({
      description: 'Configuración o datos de cuenta inválidos.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'INVALID_ACCOUNT_CONFIG',
          message: 'La configuración de la cuenta no es válida.',
        }),
      },
    }),
    ApiConflictResponse({
      description: 'Nombre de cuenta repetido en el espacio.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'ACCOUNT_NAME_TAKEN',
          message: 'Ya existe una cuenta con ese nombre en el espacio.',
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiGetAccountDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiParam({
      name: 'id',
      description: 'UUID de la cuenta.',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiOperation({
      summary: 'Consultar el detalle de una cuenta',
      description:
        'Devuelve la cuenta con su saldo calculado desde el libro. Responde `403 FORBIDDEN` si pertenece a otro espacio.',
    }),
    ApiOkResponse({
      description: 'Detalle de la cuenta.',
      schema: apiSuccessEnvelopeSchema(
        accountViewSchema,
        ACCOUNTS_MESSAGES.detail,
        ACCOUNT_VIEW_EXAMPLE,
      ),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiUpdateAccountDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiParam({
      name: 'id',
      description: 'UUID de la cuenta.',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiOperation({
      summary: 'Actualizar metadatos o estado de una cuenta',
      description:
        'Permite actualizar nombre, institución, estado `isActive` o parámetros de tarjeta de crédito. El saldo no se edita libremente (usa `/accounts/:id/adjust`).',
    }),
    ApiBody({
      schema: {
        type: 'object',
        properties: {
          name: { type: 'string', example: 'Cuenta Principal' },
          institution: { type: 'string', nullable: true, example: 'Bancolombia' },
          isActive: { type: 'boolean', example: true },
          creditLimit: { type: 'integer', format: 'int64' },
          billingDay: { type: 'integer', nullable: true },
          paymentDueDay: { type: 'integer', nullable: true },
        },
      },
      examples: {
        renombrar: {
          summary: 'Renombrar cuenta',
          value: { name: 'Cuenta Principal' },
        },
      },
    }),
    ApiOkResponse({
      description: 'Cuenta actualizada.',
      schema: apiSuccessEnvelopeSchema(accountViewSchema, ACCOUNTS_MESSAGES.updated, {
        ...ACCOUNT_VIEW_EXAMPLE,
        name: 'Cuenta Principal',
      }),
    }),
    ApiBadRequestResponse({
      description: 'Datos inválidos.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'VALIDATION_ERROR',
          message: 'La solicitud contiene datos inválidos.',
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}
