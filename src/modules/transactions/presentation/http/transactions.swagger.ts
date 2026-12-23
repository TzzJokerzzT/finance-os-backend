import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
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
import { TRANSACTION_STATUSES, TRANSACTION_TYPES } from '../../domain/entities/transaction.js';
import { ATTACHMENT_VIEW_EXAMPLE, transactionAttachmentViewSchema } from './attachments.swagger.js';
import { TRANSACTIONS_MESSAGES } from './transactions.messages.js';

const journalEntrySchema: SchemaObject = {
  type: 'object',
  required: ['id', 'ledgerAccountId', 'debit', 'credit', 'currency'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    ledgerAccountId: { type: 'string', format: 'uuid' },
    debit: { type: 'integer', format: 'int64', example: 250000 },
    credit: { type: 'integer', format: 'int64', example: 0 },
    currency: { type: 'string', example: 'COP' },
  },
};

export const transactionViewSchema: SchemaObject = {
  type: 'object',
  required: [
    'id',
    'workspaceId',
    'type',
    'status',
    'accountId',
    'destinationAccountId',
    'categoryId',
    'amount',
    'currency',
    'occurredAt',
    'postedAt',
    'description',
    'notes',
    'reason',
    'installments',
    'idempotencyKey',
    'reversalOfId',
    'replacedById',
    'reversedAt',
    'tags',
    'journalEntries',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    id: { type: 'string', format: 'uuid' },
    workspaceId: { type: 'string', format: 'uuid' },
    type: { type: 'string', enum: [...TRANSACTION_TYPES], example: 'EXPENSE' },
    status: { type: 'string', enum: [...TRANSACTION_STATUSES], example: 'POSTED' },
    accountId: { type: 'string', format: 'uuid' },
    destinationAccountId: { type: 'string', format: 'uuid', nullable: true },
    categoryId: { type: 'string', format: 'uuid', nullable: true },
    amount: { type: 'integer', format: 'int64', example: 250000 },
    currency: { type: 'string', example: 'COP' },
    occurredAt: { type: 'string', format: 'date-time' },
    postedAt: { type: 'string', format: 'date-time', nullable: true },
    description: { type: 'string', example: 'Mercado semanal' },
    notes: { type: 'string', nullable: true },
    reason: { type: 'string', nullable: true },
    installments: { type: 'integer', nullable: true },
    idempotencyKey: { type: 'string', nullable: true },
    reversalOfId: { type: 'string', format: 'uuid', nullable: true },
    replacedById: { type: 'string', format: 'uuid', nullable: true },
    reversedAt: { type: 'string', format: 'date-time', nullable: true },
    tags: { type: 'array', items: { type: 'string' }, example: ['hogar'] },
    journalEntries: { type: 'array', items: journalEntrySchema },
    attachmentCount: {
      type: 'integer',
      description: 'Cantidad de evidencias confirmadas asociadas al movimiento.',
      example: 1,
    },
    attachments: {
      type: 'array',
      items: transactionAttachmentViewSchema,
      description: 'Evidencias confirmadas (presente en `GET /api/v1/transactions/:id`).',
    },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

export const TRANSACTION_EXAMPLE = {
  id: '0195c3a8-7b1e-7a2c-9d4e-555555555555',
  workspaceId: '0195c3a8-7b1e-7a2c-9d4e-abcdef123456',
  type: 'EXPENSE',
  status: 'POSTED',
  accountId: '0195c3a8-7b1e-7a2c-9d4e-333333333333',
  destinationAccountId: null,
  categoryId: '0195c3a8-7b1e-7a2c-9d4e-111111111111',
  amount: 250000,
  currency: 'COP',
  occurredAt: '2026-12-16T18:00:00.000Z',
  postedAt: '2026-12-16T18:00:05.000Z',
  description: 'Mercado semanal',
  notes: 'Compra supermercado',
  reason: null,
  installments: null,
  idempotencyKey: 'tx-2026-12-16-001',
  reversalOfId: null,
  replacedById: null,
  reversedAt: null,
  tags: ['hogar'],
  journalEntries: [
    {
      id: '0195c3a8-7b1e-7a2c-9d4e-666666666666',
      ledgerAccountId: '0195c3a8-7b1e-7a2c-9d4e-222222222222',
      debit: 250000,
      credit: 0,
      currency: 'COP',
    },
    {
      id: '0195c3a8-7b1e-7a2c-9d4e-777777777777',
      ledgerAccountId: '0195c3a8-7b1e-7a2c-9d4e-444444444444',
      debit: 0,
      credit: 250000,
      currency: 'COP',
    },
  ],
  attachmentCount: 1,
  attachments: [ATTACHMENT_VIEW_EXAMPLE],
  createdAt: '2026-12-16T18:00:05.000Z',
  updatedAt: '2026-12-16T18:00:05.000Z',
};

export function ApiListTransactionsDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiOperation({
      summary: 'Listar historial de transacciones con filtros y paginación por cursor',
      description:
        'Filtra por rango de fechas (`from`, `to`), `type`, `accountId`, `categoryId`, `status` y texto (`search`) usando paginación estable por cursor (`nextCursor`).',
    }),
    ApiQuery({ name: 'from', required: false, type: String }),
    ApiQuery({ name: 'to', required: false, type: String }),
    ApiQuery({ name: 'type', required: false, enum: [...TRANSACTION_TYPES] }),
    ApiQuery({ name: 'accountId', required: false, type: String }),
    ApiQuery({ name: 'categoryId', required: false, type: String }),
    ApiQuery({ name: 'status', required: false, enum: [...TRANSACTION_STATUSES] }),
    ApiQuery({ name: 'search', required: false, type: String }),
    ApiQuery({ name: 'sortBy', required: false, enum: ['occurredAt', 'amount'] }),
    ApiQuery({ name: 'sortDir', required: false, enum: ['asc', 'desc'] }),
    ApiQuery({ name: 'limit', required: false, type: Number, example: 20 }),
    ApiQuery({ name: 'cursor', required: false, type: String }),
    ApiOkResponse({
      description: 'Página de transacciones.',
      schema: apiSuccessEnvelopeSchema(
        {
          type: 'object',
          required: ['items', 'nextCursor'],
          properties: {
            items: { type: 'array', items: transactionViewSchema },
            nextCursor: { type: 'string', nullable: true },
          },
        },
        TRANSACTIONS_MESSAGES.listed,
        { items: [TRANSACTION_EXAMPLE], nextCursor: null },
      ),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiGetTransactionDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } }),
    ApiOperation({
      summary: 'Consultar una transacción con sus asientos contables y evidencias',
      description:
        'Devuelve la transacción, sus etiquetas, `journalEntries`, `attachmentCount` y las evidencias confirmadas (`attachments`) dentro del espacio.',
    }),
    ApiOkResponse({
      description: 'Detalle de transacción.',
      schema: apiSuccessEnvelopeSchema(
        transactionViewSchema,
        TRANSACTIONS_MESSAGES.detail,
        TRANSACTION_EXAMPLE,
      ),
    }),
    ApiNotFoundResponse({
      description: 'Transacción no encontrada en el espacio.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'TRANSACTION_NOT_FOUND',
          message: 'La transacción solicitada no existe.',
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiCreateTransactionDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiOperation({
      summary: 'Registrar ingreso, gasto o transferencia (POSTED o DRAFT)',
      description:
        'Si `status` es `POSTED` (por defecto), genera asientos balanceados en la misma transacción de base de datos. Soporta `idempotencyKey`. Si `status` es `DRAFT`, se guarda sin generar asientos.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['type', 'accountId', 'amount', 'occurredAt', 'description'],
        properties: {
          type: { type: 'string', enum: ['INCOME', 'EXPENSE', 'TRANSFER'] },
          status: { type: 'string', enum: [...TRANSACTION_STATUSES], default: 'POSTED' },
          accountId: { type: 'string', format: 'uuid' },
          destinationAccountId: { type: 'string', format: 'uuid', nullable: true },
          categoryId: { type: 'string', format: 'uuid', nullable: true },
          amount: { type: 'integer', format: 'int64', minimum: 1 },
          occurredAt: { type: 'string', format: 'date-time' },
          description: { type: 'string' },
          notes: { type: 'string', nullable: true },
          tags: { type: 'array', items: { type: 'string' } },
          idempotencyKey: { type: 'string', nullable: true },
        },
      },
      examples: {
        gasto: {
          summary: 'Gasto publicado (EXPENSE)',
          value: {
            type: 'EXPENSE',
            status: 'POSTED',
            accountId: '0195c3a8-7b1e-7a2c-9d4e-333333333333',
            categoryId: '0195c3a8-7b1e-7a2c-9d4e-111111111111',
            amount: 250000,
            occurredAt: '2026-12-16T18:00:00.000Z',
            description: 'Mercado semanal',
            tags: ['hogar'],
            idempotencyKey: 'tx-2026-12-16-001',
          },
        },
        transferencia: {
          summary: 'Transferencia entre cuentas propias (TRANSFER)',
          value: {
            type: 'TRANSFER',
            accountId: '0195c3a8-7b1e-7a2c-9d4e-333333333333',
            destinationAccountId: '0195c3a8-7b1e-7a2c-9d4e-888888888888',
            amount: 500000,
            occurredAt: '2026-12-16T18:00:00.000Z',
            description: 'Traslado a bolsillo de ahorro',
          },
        },
      },
    }),
    ApiCreatedResponse({
      description: 'Transacción creada.',
      schema: apiSuccessEnvelopeSchema(
        transactionViewSchema,
        TRANSACTIONS_MESSAGES.created,
        TRANSACTION_EXAMPLE,
      ),
    }),
    ApiBadRequestResponse({
      description: 'Datos o reglas contables inválidas.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'SAME_ACCOUNT_TRANSFER',
          message: 'La cuenta de origen y la de destino deben ser distintas.',
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiUpdateDraftDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } }),
    ApiOperation({
      summary: 'Editar una transacción en borrador (DRAFT)',
      description:
        'Solo admite borradores; si está `POSTED`, devuelve `409 TRANSACTION_IMMUTABLE`.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        properties: {
          amount: { type: 'integer', format: 'int64', minimum: 1 },
          description: { type: 'string' },
          notes: { type: 'string', nullable: true },
          tags: { type: 'array', items: { type: 'string' } },
        },
      },
      examples: {
        editarBorrador: {
          summary: 'Actualizar monto y descripción de borrador',
          value: { amount: 280000, description: 'Mercado semanal ajustado' },
        },
      },
    }),
    ApiOkResponse({
      description: 'Borrador actualizado.',
      schema: apiSuccessEnvelopeSchema(transactionViewSchema, TRANSACTIONS_MESSAGES.updated, {
        ...TRANSACTION_EXAMPLE,
        status: 'DRAFT',
        postedAt: null,
        journalEntries: [],
      }),
    }),
    ApiConflictResponse({
      description: 'Transacción ya publicada (inmutable).',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'TRANSACTION_IMMUTABLE',
          message:
            'Una transacción publicada es inmutable; crea una reversión si necesitas corregirla.',
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiDiscardDraftDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } }),
    ApiOperation({
      summary: 'Descartar una transacción en borrador (DRAFT)',
      description:
        'Elimina únicamente borradores. Una transacción `POSTED` responde `409 TRANSACTION_IMMUTABLE`.',
    }),
    ApiNoContentResponse({ description: 'Borrador eliminado.' }),
    ApiConflictResponse({
      description: 'Transacción publicada es inmutable.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'TRANSACTION_IMMUTABLE',
          message:
            'Una transacción publicada es inmutable; crea una reversión si necesitas corregirla.',
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiPublishTransactionDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } }),
    ApiOperation({
      summary: 'Publicar un borrador y generar sus asientos contables',
      description:
        'Transiciona `DRAFT -> POSTED` de forma atómica generando sus `journal_entries`. Idempotente si ya fue publicada.',
    }),
    ApiOkResponse({
      description: 'Transacción publicada.',
      schema: apiSuccessEnvelopeSchema(
        transactionViewSchema,
        TRANSACTIONS_MESSAGES.published,
        TRANSACTION_EXAMPLE,
      ),
    }),
    ApiNotFoundResponse({
      description: 'Transacción no encontrada.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'TRANSACTION_NOT_FOUND',
          message: 'La transacción solicitada no existe.',
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiReverseTransactionDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } }),
    ApiOperation({
      summary: 'Revertir una transacción publicada con asientos inversos',
      description:
        'Crea una transacción `REVERSAL` con débitos y créditos invertidos, marca `reversedAt` en la original y opcionalmente crea una transacción de reemplazo. Impide doble reversión.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['reason'],
        properties: {
          reason: { type: 'string', example: 'Monto registrado con error de digitación' },
          idempotencyKey: { type: 'string', nullable: true },
        },
      },
      examples: {
        reversionSimple: {
          summary: 'Revertir por error de monto',
          value: {
            reason: 'Monto registrado con error de digitación',
            idempotencyKey: 'rev-001',
          },
        },
      },
    }),
    ApiOkResponse({
      description: 'Transacción revertida.',
      schema: apiSuccessEnvelopeSchema(
        {
          type: 'object',
          required: ['reversal', 'replacement'],
          properties: {
            reversal: transactionViewSchema,
            replacement: { ...transactionViewSchema, nullable: true },
          },
        },
        TRANSACTIONS_MESSAGES.reversed,
        {
          reversal: {
            ...TRANSACTION_EXAMPLE,
            type: 'REVERSAL',
            reason: 'Monto registrado con error',
          },
          replacement: null,
        },
      ),
    }),
    ApiConflictResponse({
      description: 'La transacción ya fue revertida.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'TRANSACTION_ALREADY_REVERSED',
          message: 'La transacción ya fue revertida anteriormente.',
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiAdjustAccountDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiParam({
      name: 'id',
      description: 'UUID de la cuenta.',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiOperation({
      summary: 'Ajustar el saldo de una cuenta con motivo y auditoría',
      description:
        'Calcula la diferencia respecto al saldo actual del libro, genera asientos contra la cuenta contable de ajustes (`EQUITY:ADJUSTMENT`) y registra el evento en `audit_logs`.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['targetBalance', 'reason'],
        properties: {
          targetBalance: { type: 'integer', format: 'int64', example: 1450000 },
          reason: { type: 'string', example: 'Cuadre contra extracto bancario' },
          occurredAt: { type: 'string', format: 'date-time' },
          idempotencyKey: { type: 'string', nullable: true },
        },
      },
      examples: {
        ajusteExtracto: {
          summary: 'Ajuste por cuadre de extracto',
          value: {
            targetBalance: 1450000,
            reason: 'Cuadre contra extracto bancario',
          },
        },
      },
    }),
    ApiOkResponse({
      description: 'Ajuste registrado.',
      schema: apiSuccessEnvelopeSchema(transactionViewSchema, TRANSACTIONS_MESSAGES.adjusted, {
        ...TRANSACTION_EXAMPLE,
        type: 'ADJUSTMENT',
        reason: 'Cuadre contra extracto bancario',
      }),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiCreditCardPurchaseDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiParam({
      name: 'id',
      description: 'UUID de la cuenta CREDIT_CARD.',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiOperation({
      summary: 'Registrar compra con tarjeta de crédito (pasivo)',
      description:
        'Debita la categoría de gasto y acredita el pasivo de la tarjeta, validando que no supere `creditLimit`.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['categoryId', 'amount', 'occurredAt', 'description'],
        properties: {
          categoryId: { type: 'string', format: 'uuid' },
          amount: { type: 'integer', format: 'int64', minimum: 1, example: 300000 },
          installments: { type: 'integer', minimum: 1, maximum: 120, example: 3 },
          occurredAt: { type: 'string', format: 'date-time' },
          description: { type: 'string', example: 'Compra a 3 cuotas' },
          notes: { type: 'string', nullable: true },
          tags: { type: 'array', items: { type: 'string' } },
          status: { type: 'string', enum: [...TRANSACTION_STATUSES], default: 'POSTED' },
          idempotencyKey: { type: 'string', nullable: true },
        },
      },
      examples: {
        compraCuotas: {
          summary: 'Compra a 3 cuotas',
          value: {
            categoryId: '0195c3a8-7b1e-7a2c-9d4e-111111111111',
            amount: 300000,
            installments: 3,
            occurredAt: '2026-12-16T18:00:00.000Z',
            description: 'Compra a 3 cuotas',
          },
        },
      },
    }),
    ApiCreatedResponse({
      description: 'Compra con tarjeta registrada.',
      schema: apiSuccessEnvelopeSchema(
        transactionViewSchema,
        TRANSACTIONS_MESSAGES.creditCardPurchase,
        { ...TRANSACTION_EXAMPLE, type: 'CREDIT_CARD_PURCHASE', installments: 3 },
      ),
    }),
    ApiConflictResponse({
      description: 'Cupo de tarjeta excedido.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'CREDIT_LIMIT_EXCEEDED',
          message: 'La compra excede el cupo disponible de la tarjeta de crédito.',
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiCreditCardPaymentDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiParam({
      name: 'id',
      description: 'UUID de la cuenta CREDIT_CARD.',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiOperation({
      summary: 'Registrar pago a tarjeta de crédito sin duplicar gasto',
      description:
        'Debita el pasivo de la tarjeta y acredita la cuenta de activo origen (`sourceAccountId`), sin crear un nuevo gasto ni exceder la deuda actual.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['sourceAccountId', 'amount', 'occurredAt', 'description'],
        properties: {
          sourceAccountId: { type: 'string', format: 'uuid' },
          amount: { type: 'integer', format: 'int64', minimum: 1, example: 150000 },
          occurredAt: { type: 'string', format: 'date-time' },
          description: { type: 'string', example: 'Abono mensual tarjeta' },
          notes: { type: 'string', nullable: true },
          idempotencyKey: { type: 'string', nullable: true },
        },
      },
      examples: {
        pagoTarjeta: {
          summary: 'Abono parcial desde cuenta de ahorros',
          value: {
            sourceAccountId: '0195c3a8-7b1e-7a2c-9d4e-333333333333',
            amount: 150000,
            occurredAt: '2026-12-16T18:00:00.000Z',
            description: 'Abono mensual tarjeta',
          },
        },
      },
    }),
    ApiCreatedResponse({
      description: 'Pago registrado.',
      schema: apiSuccessEnvelopeSchema(
        transactionViewSchema,
        TRANSACTIONS_MESSAGES.creditCardPayment,
        { ...TRANSACTION_EXAMPLE, type: 'CREDIT_CARD_PAYMENT' },
      ),
    }),
    ApiConflictResponse({
      description: 'El pago supera la deuda actual.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'CREDIT_PAYMENT_EXCEEDS_DEBT',
          message: 'El pago no puede superar la deuda actual de la tarjeta de crédito.',
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}
