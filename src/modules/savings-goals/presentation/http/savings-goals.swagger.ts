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

function ApiProtectedGoalDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiListGoalsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedGoalDocs(),
    ApiOperation({
      summary: 'Listar metas de ahorro con progreso derivado',
      description:
        'Devuelve porcentaje, restante, aporte mensual sugerido y acumulado derivado de goal_contributions.',
    }),
    ApiQuery({
      name: 'status',
      required: false,
      enum: ['ACTIVE', 'COMPLETED', 'PAUSED', 'CANCELLED'],
    }),
    ApiResponse({ status: 200, description: 'Listado de metas.' }),
  );
}

export function ApiCreateGoalDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedGoalDocs(),
    ApiOperation({ summary: 'Crear meta de ahorro asociada a una cuenta de activo' }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['accountId', 'name', 'targetAmount'],
        properties: {
          accountId: { type: 'string', format: 'uuid' },
          name: { type: 'string', example: 'Fondo de emergencia' },
          description: { type: 'string', example: '6 meses de gastos' },
          targetAmount: { type: 'integer', example: 6000000 },
          targetDate: { type: 'string', format: 'date-time', example: '2027-06-30T00:00:00.000Z' },
          priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
        },
      },
    }),
    ApiResponse({ status: 201, description: 'Meta creada.' }),
  );
}

export function ApiGetGoalDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedGoalDocs(),
    ApiOperation({ summary: 'Obtener detalle de meta de ahorro' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Detalle de la meta.' }),
  );
}

export function ApiUpdateGoalDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedGoalDocs(),
    ApiOperation({ summary: 'Actualizar meta de ahorro (sin editar acumulado directo)' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Meta actualizada.' }),
  );
}

export function ApiListGoalContributionsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedGoalDocs(),
    ApiOperation({ summary: 'Listar aportes y retiros vinculados a movimientos reales' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Historial de aportes y retiros.' }),
  );
}

export function ApiContributeGoalDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedGoalDocs(),
    ApiOperation({
      summary: 'Aportar a una meta de ahorro vinculado a movimiento real',
      description:
        'Vincula una transacción existente (`transactionId`), transfiere desde `sourceAccountId` o asigna dentro de la cuenta asociada sin duplicar patrimonio neto.',
    }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 201, description: 'Aporte registrado.' }),
  );
}

export function ApiWithdrawGoalDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedGoalDocs(),
    ApiOperation({
      summary: 'Retirar de una meta de ahorro revirtiendo asignación o transfiriendo',
    }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 201, description: 'Retiro registrado.' }),
  );
}
