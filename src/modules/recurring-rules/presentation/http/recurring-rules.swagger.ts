import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import {
  ApiForbiddenErrorResponse,
  ApiTooManyRequestsErrorResponse,
  ApiUnauthorizedSessionResponse,
} from '../../../../shared/presentation/http/swagger/api-envelope.swagger.js';
import { SESSION_COOKIE_AUTH } from '../../../../shared/presentation/http/swagger/setup-swagger.js';

function ApiProtectedRecurringDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiListRecurringRulesDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedRecurringDocs(),
    ApiOperation({ summary: 'Listar reglas recurrentes del workspace' }),
    ApiQuery({ name: 'status', required: false, enum: ['ACTIVE', 'PAUSED', 'ENDED'] }),
    ApiResponse({ status: 200, description: 'Listado de reglas recurrentes.' }),
  );
}

export function ApiCreateRecurringRuleDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedRecurringDocs(),
    ApiOperation({
      summary: 'Crear regla de transacción recurrente',
      description:
        'Define reglas periódicas (diaria, semanal, quincenal, mensual, trimestral, anual o personalizada) sin mover dinero automáticamente.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['type', 'accountId', 'amount', 'description', 'frequency', 'startDate'],
        properties: {
          type: { type: 'string', enum: ['INCOME', 'EXPENSE', 'TRANSFER'] },
          accountId: { type: 'string', format: 'uuid' },
          destinationAccountId: { type: 'string', format: 'uuid', nullable: true },
          categoryId: { type: 'string', format: 'uuid', nullable: true },
          amount: { type: 'integer', example: 85000 },
          description: { type: 'string', example: 'Suscripción nube' },
          frequency: {
            type: 'string',
            enum: ['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY', 'CUSTOM'],
          },
          intervalDays: { type: 'integer', nullable: true, example: 10 },
          timezone: { type: 'string', example: 'America/Bogota' },
          startDate: { type: 'string', format: 'date-time', example: '2026-12-01T10:00:00.000Z' },
        },
      },
    }),
    ApiResponse({ status: 201, description: 'Regla recurrente creada.' }),
  );
}

export function ApiGetRecurringRuleDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedRecurringDocs(),
    ApiOperation({ summary: 'Obtener detalle de regla recurrente' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Detalle de regla recurrente.' }),
  );
}

export function ApiUpdateRecurringRuleDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedRecurringDocs(),
    ApiOperation({ summary: 'Actualizar o pausar regla recurrente' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Regla actualizada.' }),
  );
}

export function ApiGeneratePendingDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedRecurringDocs(),
    ApiOperation({
      summary: 'Generar borradores pendientes de reglas recurrentes vencidas',
      description:
        'Proceso idempotente por executionKey que crea borradores DRAFT sin publicar asientos ni modificar saldos.',
    }),
    ApiResponse({ status: 200, description: 'Ejecuciones pendientes generadas.' }),
  );
}

export function ApiListExecutionsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedRecurringDocs(),
    ApiOperation({ summary: 'Listar ejecuciones recurrentes pendientes o resueltas' }),
    ApiQuery({ name: 'status', required: false, enum: ['PENDING', 'CONFIRMED', 'DISCARDED'] }),
    ApiQuery({ name: 'ruleId', required: false, type: String }),
    ApiResponse({ status: 200, description: 'Lista de ejecuciones.' }),
  );
}

export function ApiConfirmExecutionDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedRecurringDocs(),
    ApiOperation({
      summary: 'Confirmar ejecución pendiente y publicar transacción',
      description: 'Publica atómicamente el borrador vinculado convirtiéndolo en POSTED.',
    }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Ejecución confirmada y publicada.' }),
  );
}

export function ApiDiscardExecutionDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedRecurringDocs(),
    ApiOperation({ summary: 'Descartar ejecución recurrente y eliminar su borrador' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Ejecución descartada.' }),
  );
}
