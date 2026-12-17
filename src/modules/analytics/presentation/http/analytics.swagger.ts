import { applyDecorators } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiQuery, ApiResponse } from '@nestjs/swagger';
import { PERIOD_PRESETS } from '../../../../shared/domain/period-resolver.js';
import {
  ApiForbiddenErrorResponse,
  ApiTooManyRequestsErrorResponse,
  ApiUnauthorizedSessionResponse,
} from '../../../../shared/presentation/http/swagger/api-envelope.swagger.js';
import { SESSION_COOKIE_AUTH } from '../../../../shared/presentation/http/swagger/setup-swagger.js';
import {
  CATEGORY_DISTRIBUTION_TYPES,
  NET_WORTH_GRANULARITIES,
} from '../../application/dto/analytics.dto.js';
import { COMPARISON_MODES } from '../../domain/services/period-comparison.service.js';

function ApiProtectedAnalyticsDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

function ApiPeriodQueryDocs(): MethodDecorator {
  return applyDecorators(
    ApiQuery({ name: 'preset', required: false, enum: [...PERIOD_PRESETS] }),
    ApiQuery({
      name: 'from',
      required: false,
      type: String,
      description: 'Inicio (YYYY-MM-DD o ISO 8601).',
    }),
    ApiQuery({
      name: 'to',
      required: false,
      type: String,
      description: 'Fin (YYYY-MM-DD o ISO 8601).',
    }),
    ApiQuery({
      name: 'currency',
      required: false,
      type: String,
      description: 'Moneda ISO de 3 letras.',
    }),
  );
}

export function ApiAnalyticsOverviewDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedAnalyticsDocs(),
    ApiPeriodQueryDocs(),
    ApiOperation({ summary: 'Resumen financiero del dashboard' }),
    ApiQuery({ name: 'recentLimit', required: false, type: Number, example: 5 }),
    ApiQuery({ name: 'alertsLimit', required: false, type: Number, example: 5 }),
    ApiResponse({ status: 200, description: 'Resumen analítico consolidado.' }),
  );
}

export function ApiMonthlyFlowSeriesDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedAnalyticsDocs(),
    ApiPeriodQueryDocs(),
    ApiOperation({ summary: 'Serie mensual de ingresos, gastos y flujo neto' }),
    ApiResponse({ status: 200, description: 'Serie temporal mensual de flujo.' }),
  );
}

export function ApiCategoryDistributionDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedAnalyticsDocs(),
    ApiPeriodQueryDocs(),
    ApiOperation({ summary: 'Distribución agregada por categoría' }),
    ApiQuery({
      name: 'type',
      required: false,
      enum: [...CATEGORY_DISTRIBUTION_TYPES],
      example: 'EXPENSE',
    }),
    ApiResponse({ status: 200, description: 'Distribución por categorías.' }),
  );
}

export function ApiNetWorthEvolutionDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedAnalyticsDocs(),
    ApiPeriodQueryDocs(),
    ApiOperation({ summary: 'Evolución histórica del patrimonio neto' }),
    ApiQuery({
      name: 'granularity',
      required: false,
      enum: [...NET_WORTH_GRANULARITIES],
      example: 'AUTO',
    }),
    ApiResponse({ status: 200, description: 'Serie de evolución de patrimonio neto.' }),
  );
}

export function ApiSavingsProgressDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedAnalyticsDocs(),
    ApiPeriodQueryDocs(),
    ApiOperation({ summary: 'Progreso y línea temporal de metas de ahorro' }),
    ApiResponse({ status: 200, description: 'Progreso consolidado de ahorro.' }),
  );
}

export function ApiComparePeriodsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedAnalyticsDocs(),
    ApiPeriodQueryDocs(),
    ApiOperation({ summary: 'Comparar periodos financieros' }),
    ApiQuery({
      name: 'mode',
      required: false,
      enum: [...COMPARISON_MODES],
      example: 'PREVIOUS_PERIOD',
    }),
    ApiResponse({ status: 200, description: 'Comparativa entre periodos.' }),
  );
}

export function ApiSpendingAnomaliesDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedAnalyticsDocs(),
    ApiPeriodQueryDocs(),
    ApiOperation({ summary: 'Estadísticas por categoría y detección de gastos inusuales' }),
    ApiQuery({ name: 'categoryId', required: false, type: String }),
    ApiQuery({ name: 'stdDevMultiplier', required: false, type: Number, example: 2 }),
    ApiQuery({ name: 'minSampleSize', required: false, type: Number, example: 3 }),
    ApiQuery({ name: 'minRatioToMean', required: false, type: Number, example: 1.5 }),
    ApiQuery({ name: 'baselineDays', required: false, type: Number, example: 90 }),
    ApiQuery({ name: 'limit', required: false, type: Number, example: 20 }),
    ApiQuery({ name: 'offset', required: false, type: Number, example: 0 }),
    ApiResponse({ status: 200, description: 'Estadísticas y anomalías detectadas.' }),
  );
}
