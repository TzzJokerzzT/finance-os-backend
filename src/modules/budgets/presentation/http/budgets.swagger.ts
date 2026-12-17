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

function ApiProtectedE3Docs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiListBudgetsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedE3Docs(),
    ApiOperation({
      summary: 'Listar presupuestos del workspace',
      description:
        'Devuelve los presupuestos configurados con filtro opcional por estado o categoría.',
    }),
    ApiQuery({ name: 'status', required: false, enum: ['ACTIVE', 'ARCHIVED'] }),
    ApiQuery({ name: 'categoryId', required: false, type: String }),
    ApiResponse({ status: 200, description: 'Lista de presupuestos.' }),
  );
}

export function ApiCreateBudgetDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedE3Docs(),
    ApiOperation({
      summary: 'Crear presupuesto por categoría de gasto',
      description:
        'Crea un presupuesto mensual o por rango personalizado evitando solapamientos activos en la misma categoría.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['categoryId', 'name', 'periodType', 'startDate', 'endDate', 'limitAmount'],
        properties: {
          categoryId: { type: 'string', format: 'uuid' },
          name: { type: 'string', example: 'Alimentación diciembre' },
          periodType: { type: 'string', enum: ['MONTHLY', 'CUSTOM'] },
          startDate: { type: 'string', format: 'date-time', example: '2026-12-01T00:00:00.000Z' },
          endDate: { type: 'string', format: 'date-time', example: '2026-12-31T23:59:59.999Z' },
          limitAmount: { type: 'integer', example: 800000 },
          currency: { type: 'string', example: 'COP' },
          rolloverEnabled: { type: 'boolean', example: true },
          allowNegativeRollover: { type: 'boolean', example: false },
          alertThresholds: { type: 'array', items: { type: 'integer' }, example: [70, 90, 100] },
        },
      },
    }),
    ApiResponse({ status: 201, description: 'Presupuesto creado.' }),
  );
}

export function ApiListBudgetsProgressDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedE3Docs(),
    ApiOperation({
      summary: 'Consultar progreso vs real de presupuestos',
      description:
        'Calcula consumo real desde asientos POSTED de la categoría y subcategorías, proyección de cierre y genera alertas idempotentes al 70%, 90% y 100%.',
    }),
    ApiQuery({ name: 'status', required: false, enum: ['ACTIVE', 'ARCHIVED'] }),
    ApiQuery({ name: 'categoryId', required: false, type: String }),
    ApiQuery({ name: 'from', required: false, type: String }),
    ApiQuery({ name: 'to', required: false, type: String }),
    ApiResponse({ status: 200, description: 'Progreso consolidado de presupuestos.' }),
  );
}

export function ApiGetBudgetDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedE3Docs(),
    ApiOperation({ summary: 'Obtener detalle de presupuesto' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Detalle del presupuesto.' }),
  );
}

export function ApiUpdateBudgetDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedE3Docs(),
    ApiOperation({
      summary: 'Actualizar presupuesto',
      description:
        'Permite archivar, ajustar umbrales o editar el monto límite solo si no tiene consumo registrado.',
    }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Presupuesto actualizado.' }),
  );
}

export function ApiGetBudgetProgressDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedE3Docs(),
    ApiOperation({ summary: 'Calcular progreso de un presupuesto puntual' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Progreso y alertas evaluadas.' }),
  );
}

export function ApiCloseBudgetPeriodDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedE3Docs(),
    ApiOperation({
      summary: 'Cerrar periodo de presupuesto y aplicar rollover',
      description:
        'Calcula el saldo no utilizado al finalizar el periodo de forma idempotente y crea el presupuesto del siguiente periodo si rolloverEnabled está activo.',
    }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Periodo cerrado y rollover calculado.' }),
  );
}

export function ApiCloseExpiredPeriodsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedE3Docs(),
    ApiOperation({
      summary: 'Cerrar en lote periodos vencidos del workspace',
      description: 'Ejecución idempotente que cierra presupuestos activos cuya endDate ya venció.',
    }),
    ApiResponse({ status: 200, description: 'Presupuestos vencidos cerrados.' }),
  );
}

export function ApiListNotificationsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedE3Docs(),
    ApiOperation({ summary: 'Listar alertas y notificaciones del workspace' }),
    ApiQuery({ name: 'unreadOnly', required: false, type: Boolean }),
    ApiResponse({ status: 200, description: 'Listado de notificaciones.' }),
  );
}

export function ApiMarkNotificationReadDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedE3Docs(),
    ApiOperation({ summary: 'Marcar notificación como leída' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Notificación marcada como leída.' }),
  );
}
