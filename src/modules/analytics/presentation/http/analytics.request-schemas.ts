import * as v from 'valibot';
import { PERIOD_PRESETS } from '../../../../shared/domain/period-resolver.js';
import {
  CATEGORY_DISTRIBUTION_TYPES,
  NET_WORTH_GRANULARITIES,
} from '../../application/dto/analytics.dto.js';
import { COMPARISON_MODES } from '../../domain/services/period-comparison.service.js';

const uuidString = v.pipe(v.string('Debe ser texto.'), v.uuid('Debe ser un UUID válido.'));

const optionalDateBound = v.optional(
  v.pipe(
    v.string('La fecha debe ser texto (YYYY-MM-DD o ISO 8601).'),
    v.trim(),
    v.minLength(1, 'La fecha no puede estar vacía.'),
    v.maxLength(64, 'La fecha excede la longitud máxima permitida.'),
  ),
);

const optionalCurrency = v.optional(
  v.pipe(
    v.string('La moneda debe ser texto.'),
    v.trim(),
    v.toUpperCase(),
    v.regex(/^[A-Z]{3}$/, 'La moneda debe tener 3 letras ISO.'),
  ),
);

function intQuery(fallback: number, min: number, max: number) {
  return v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.minLength(1, 'Debe ser un número entero.'),
      v.transform((value) => Number(value)),
      v.check((value) => Number.isInteger(value), 'Debe ser un número entero.'),
      v.check((value) => value >= min && value <= max, `Debe estar entre ${min} y ${max}.`),
    ),
    String(fallback),
  );
}

function floatQuery(fallback: number, min: number, max: number) {
  return v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.minLength(1, 'Debe ser un número válido.'),
      v.transform((value) => Number(value)),
      v.check((value) => Number.isFinite(value), 'Debe ser un número válido.'),
      v.check((value) => value >= min && value <= max, `Debe estar entre ${min} y ${max}.`),
    ),
    String(fallback),
  );
}

const periodQueryBase = {
  preset: v.optional(v.picklist(PERIOD_PRESETS, 'Preset de periodo inválido.')),
  from: optionalDateBound,
  to: optionalDateBound,
  currency: optionalCurrency,
};

export const analyticsOverviewQuerySchema = v.object({
  ...periodQueryBase,
  recentLimit: intQuery(5, 1, 20),
  alertsLimit: intQuery(5, 1, 20),
});
export type AnalyticsOverviewQuery = v.InferOutput<typeof analyticsOverviewQuerySchema>;

export const monthlyFlowQuerySchema = v.object({
  ...periodQueryBase,
});
export type MonthlyFlowQuery = v.InferOutput<typeof monthlyFlowQuerySchema>;

export const categoryDistributionQuerySchema = v.object({
  ...periodQueryBase,
  type: v.optional(
    v.picklist(CATEGORY_DISTRIBUTION_TYPES, 'El tipo debe ser EXPENSE o INCOME.'),
    'EXPENSE',
  ),
});
export type CategoryDistributionQuery = v.InferOutput<typeof categoryDistributionQuerySchema>;

export const netWorthEvolutionQuerySchema = v.object({
  ...periodQueryBase,
  granularity: v.optional(v.picklist(NET_WORTH_GRANULARITIES, 'Granularidad inválida.'), 'AUTO'),
});
export type NetWorthEvolutionQuery = v.InferOutput<typeof netWorthEvolutionQuerySchema>;

export const savingsProgressQuerySchema = v.object({
  ...periodQueryBase,
});
export type SavingsProgressQuery = v.InferOutput<typeof savingsProgressQuerySchema>;

export const comparePeriodsQuerySchema = v.object({
  ...periodQueryBase,
  mode: v.optional(
    v.picklist(COMPARISON_MODES, 'Modo de comparación inválido.'),
    'PREVIOUS_PERIOD',
  ),
});
export type ComparePeriodsQuery = v.InferOutput<typeof comparePeriodsQuerySchema>;

export const anomaliesQuerySchema = v.object({
  ...periodQueryBase,
  categoryId: v.optional(uuidString),
  stdDevMultiplier: floatQuery(2, 0.5, 10),
  minSampleSize: intQuery(3, 2, 50),
  minRatioToMean: floatQuery(1.5, 1.1, 10),
  baselineDays: intQuery(90, 30, 365),
  limit: intQuery(20, 1, 100),
  offset: intQuery(0, 0, 100_000),
});
export type AnomaliesQuery = v.InferOutput<typeof anomaliesQuerySchema>;
