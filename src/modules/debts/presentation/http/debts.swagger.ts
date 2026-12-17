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

function ApiProtectedDebtDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiListDebtsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedDebtDocs(),
    ApiOperation({ summary: 'Listar deudas y resumen de obligaciones del workspace' }),
    ApiQuery({ name: 'status', required: false, enum: ['ACTIVE', 'PAID_OFF', 'CANCELLED'] }),
    ApiResponse({ status: 200, description: 'Listado de deudas con capital pendiente.' }),
  );
}

export function ApiCreateDebtDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedDebtDocs(),
    ApiOperation({
      summary: 'Registrar deuda o crédito',
      description:
        'Almacena capital en bigint y tasa en puntos básicos enteros (annualRateBps) asociando una cuenta contable LIABILITY.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: [
          'name',
          'creditor',
          'type',
          'initialPrincipal',
          'annualRateBps',
          'interestMethod',
          'totalInstallments',
          'startDate',
        ],
        properties: {
          name: { type: 'string', example: 'Crédito Libre Inversión' },
          creditor: { type: 'string', example: 'Banco de Bogotá' },
          type: { type: 'string', enum: ['PERSONAL_LOAN', 'BANK_LOAN', 'CREDIT_CARD', 'OTHER'] },
          currency: { type: 'string', example: 'COP' },
          initialPrincipal: { type: 'integer', example: 10000000 },
          annualRateBps: { type: 'integer', example: 1800, description: '1800 bps = 18.00% anual' },
          interestMethod: { type: 'string', enum: ['FRENCH', 'GERMAN', 'SIMPLE', 'ZERO_INTEREST'] },
          frequency: { type: 'string', enum: ['WEEKLY', 'BIWEEKLY', 'MONTHLY', 'QUARTERLY'] },
          totalInstallments: { type: 'integer', example: 24 },
          startDate: { type: 'string', format: 'date-time', example: '2026-12-01T00:00:00.000Z' },
        },
      },
    }),
    ApiResponse({ status: 201, description: 'Deuda creada.' }),
  );
}

export function ApiGetDebtDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedDebtDocs(),
    ApiOperation({ summary: 'Obtener detalle de deuda' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Detalle de deuda.' }),
  );
}

export function ApiUpdateDebtDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedDebtDocs(),
    ApiOperation({ summary: 'Actualizar metadatos o estado de deuda' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Deuda actualizada.' }),
  );
}

export function ApiListDebtPaymentsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedDebtDocs(),
    ApiOperation({ summary: 'Listar pagos realizados a la deuda' }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Historial de pagos desglosados.' }),
  );
}

export function ApiRegisterDebtPaymentDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedDebtDocs(),
    ApiOperation({
      summary: 'Registrar pago de deuda desglosado',
      description:
        'Separa capital (reduce LIABILITY), interés, seguros y comisiones (gasto) dentro de una transacción atómica balanceada.',
    }),
    ApiParam({ name: 'id', type: String }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['sourceAccountId', 'principalAmount', 'occurredAt'],
        properties: {
          sourceAccountId: { type: 'string', format: 'uuid' },
          principalAmount: { type: 'integer', example: 350000 },
          interestAmount: { type: 'integer', example: 120000 },
          insuranceAmount: { type: 'integer', example: 15000 },
          feesAmount: { type: 'integer', example: 5000 },
          occurredAt: { type: 'string', format: 'date-time', example: '2026-12-15T12:00:00.000Z' },
          notes: { type: 'string', example: 'Cuota 1' },
        },
      },
    }),
    ApiResponse({ status: 201, description: 'Pago registrado en libro y debt_payments.' }),
  );
}

export function ApiDebtAmortizationDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedDebtDocs(),
    ApiOperation({
      summary: 'Consultar tabla de amortización y fecha estimada de pago',
      description:
        'Calcula el cronograma pendiente con aritmética entera HALF_UP_MINOR_UNITS según método y frecuencia de la deuda.',
    }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Tabla de amortización.' }),
  );
}

export function ApiSimulateDebtDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedDebtDocs(),
    ApiOperation({
      summary: 'Simular abonos extraordinarios sin efectos laterales',
      description:
        'Compara el escenario base contra abonos extraordinarios devolviendo ahorro en intereses y nueva fecha estimada sin escribir en base de datos.',
    }),
    ApiParam({ name: 'id', type: String }),
    ApiResponse({ status: 200, description: 'Resultado de simulación de solo lectura.' }),
  );
}
