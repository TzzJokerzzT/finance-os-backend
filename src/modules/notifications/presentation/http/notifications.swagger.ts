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
import { NOTIFICATION_SEVERITIES, NOTIFICATION_TYPES } from '../../domain/entities/notification.js';

function ApiProtectedNotificationsDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiListNotificationsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedNotificationsDocs(),
    ApiOperation({
      summary: 'Listar alertas y notificaciones del workspace',
      description:
        'Devuelve las notificaciones ordenadas por estado activo, severidad (CRITICAL > WARNING > INFO) y fecha descendente.',
    }),
    ApiQuery({ name: 'unreadOnly', required: false, type: Boolean }),
    ApiQuery({ name: 'severity', required: false, enum: [...NOTIFICATION_SEVERITIES] }),
    ApiQuery({ name: 'type', required: false, enum: [...NOTIFICATION_TYPES] }),
    ApiQuery({ name: 'includeResolved', required: false, type: Boolean }),
    ApiQuery({ name: 'limit', required: false, type: Number, example: 50 }),
    ApiQuery({ name: 'offset', required: false, type: Number, example: 0 }),
    ApiResponse({ status: 200, description: 'Listado paginado de notificaciones.' }),
  );
}

export function ApiGetUnreadCountDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedNotificationsDocs(),
    ApiOperation({
      summary: 'Obtener conteo de alertas no leídas',
      description:
        'Devuelve el total de alertas activas no leídas desglosado por severidad y tipo.',
    }),
    ApiResponse({ status: 200, description: 'Resumen de notificaciones no leídas.' }),
  );
}

export function ApiCreateNotificationDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedNotificationsDocs(),
    ApiOperation({
      summary: 'Crear o actualizar una notificación en el centro de alertas',
      description:
        'Persiste una alerta o notificación en el workspace; si se envía dedupeKey realiza upsert idempotente.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['type', 'title', 'message'],
        properties: {
          type: { type: 'string', enum: [...NOTIFICATION_TYPES] },
          severity: { type: 'string', enum: [...NOTIFICATION_SEVERITIES], default: 'INFO' },
          title: { type: 'string', example: 'Recordatorio de presupuesto' },
          message: { type: 'string', example: 'Tu presupuesto mensual requiere revisión.' },
          referenceType: { type: 'string', nullable: true, example: 'budget' },
          referenceId: { type: 'string', nullable: true },
          dedupeKey: { type: 'string', example: 'manual:budget-review-2026-12' },
          metadata: { type: 'object', nullable: true, additionalProperties: true },
        },
      },
    }),
    ApiResponse({ status: 201, description: 'Notificación creada o actualizada.' }),
  );
}

export function ApiEvaluateAlertsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedNotificationsDocs(),
    ApiOperation({
      summary: 'Evaluar alertas financieras del workspace',
      description:
        'Evalúa de forma idempotente presupuestos, cuotas próximas, deudas vencidas, gastos inusuales y movimientos pendientes, resolviendo automáticamente las alertas superadas.',
    }),
    ApiBody({
      required: false,
      schema: {
        type: 'object',
        properties: {
          upcomingDays: { type: 'integer', minimum: 1, maximum: 30, default: 7 },
          stdDevMultiplier: { type: 'number', minimum: 0.5, maximum: 10, default: 2 },
          minSampleSize: { type: 'integer', minimum: 1, maximum: 100, default: 3 },
          lookbackDays: { type: 'integer', minimum: 1, maximum: 365, default: 30 },
          baselineDays: { type: 'integer', minimum: 1, maximum: 365, default: 90 },
        },
      },
    }),
    ApiResponse({ status: 200, description: 'Resultado de la evaluación de alertas.' }),
  );
}

export function ApiMarkAllNotificationsReadDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedNotificationsDocs(),
    ApiOperation({
      summary: 'Marcar todas las notificaciones como leídas',
      description:
        'Marca como leídas todas las notificaciones no leídas del workspace, con filtro opcional por tipo o severidad.',
    }),
    ApiQuery({ name: 'type', required: false, enum: [...NOTIFICATION_TYPES] }),
    ApiQuery({ name: 'severity', required: false, enum: [...NOTIFICATION_SEVERITIES] }),
    ApiBody({
      required: false,
      schema: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: [...NOTIFICATION_TYPES] },
          severity: { type: 'string', enum: [...NOTIFICATION_SEVERITIES] },
        },
      },
    }),
    ApiResponse({ status: 200, description: 'Cantidad de notificaciones marcadas como leídas.' }),
  );
}

export function ApiMarkNotificationReadDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedNotificationsDocs(),
    ApiOperation({ summary: 'Marcar notificación como leída' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Notificación marcada como leída.' }),
  );
}
