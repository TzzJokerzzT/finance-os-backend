import * as v from 'valibot';
import { CURRENCY_CODE_REGEX } from '../../../../shared/domain/money.js';
import { PERIOD_PRESETS } from '../../../../shared/domain/period-resolver.js';
import {
  debtStatus,
  reportExportStatus,
  savingsGoalStatus,
  transactionType,
} from '../../../../shared/infrastructure/database/schema/index.js';
import { REPORT_FORMATS, REPORT_TYPES } from '../../domain/catalog/report-catalog.js';

const uuidSchema = v.pipe(v.string('Debe ser texto.'), v.uuid('Debe ser un UUID válido.'));

const optionalCurrencySchema = v.optional(
  v.pipe(
    v.string('Debe ser texto.'),
    v.transform((value) => value.trim().toUpperCase()),
    v.regex(CURRENCY_CODE_REGEX, 'La moneda debe ser un código ISO de 3 letras (p. ej. COP, USD).'),
  ),
);

const optionalDateStringSchema = v.optional(
  v.pipe(
    v.string('Debe ser texto.'),
    v.transform((value) => value.trim()),
    v.minLength(8, 'La fecha no puede estar vacía.'),
  ),
);

export const reportFiltersSchema = v.object({
  preset: v.optional(v.picklist(PERIOD_PRESETS, 'Preset de periodo no válido.')),
  from: optionalDateStringSchema,
  to: optionalDateStringSchema,
  asOf: optionalDateStringSchema,
  year: v.optional(
    v.pipe(
      v.number('El año debe ser numérico.'),
      v.integer('El año debe ser un entero.'),
      v.minValue(1970, 'El año debe ser mayor o igual a 1970.'),
      v.maxValue(2200, 'El año indicado no es válido.'),
    ),
  ),
  currency: optionalCurrencySchema,
  accountIds: v.optional(v.array(uuidSchema)),
  categoryIds: v.optional(v.array(uuidSchema)),
  transactionTypes: v.optional(
    v.array(v.picklist(transactionType.enumValues, 'Tipo de transacción no válido.')),
  ),
  debtId: v.optional(uuidSchema),
  debtStatus: v.optional(v.picklist(debtStatus.enumValues, 'Estado de deuda no válido.')),
  goalStatus: v.optional(v.picklist(savingsGoalStatus.enumValues, 'Estado de meta no válido.')),
  includeInactive: v.optional(v.boolean('Debe ser booleano.')),
});

export const previewReportBodySchema = v.object({
  reportType: v.picklist(REPORT_TYPES, 'Tipo de reporte no válido.'),
  filters: v.optional(reportFiltersSchema, {}),
});

export type PreviewReportBody = v.InferOutput<typeof previewReportBodySchema>;

export const exportReportBodySchema = v.object({
  reportType: v.picklist(REPORT_TYPES, 'Tipo de reporte no válido.'),
  format: v.picklist(REPORT_FORMATS, 'Formato no válido. Usa XLSX o PDF.'),
  filters: v.optional(reportFiltersSchema, {}),
});

export type ExportReportBody = v.InferOutput<typeof exportReportBodySchema>;

export const exportAnnualReportBodySchema = v.object({
  year: v.pipe(
    v.number('El año debe ser numérico.'),
    v.integer('El año debe ser un entero.'),
    v.minValue(1970, 'El año debe ser mayor o igual a 1970.'),
    v.maxValue(2200, 'El año indicado no es válido.'),
  ),
  format: v.picklist(REPORT_FORMATS, 'Formato no válido. Usa XLSX o PDF.'),
  currency: optionalCurrencySchema,
});

export type ExportAnnualReportBody = v.InferOutput<typeof exportAnnualReportBodySchema>;

const queryIntSchema = (fallback: number, min: number, max: number) =>
  v.optional(
    v.pipe(
      v.string(),
      v.transform((value) => Number(value)),
      v.check((value) => Number.isInteger(value), 'Debe ser un número entero.'),
      v.check((value) => value >= min && value <= max, `Debe estar entre ${min} y ${max}.`),
    ),
    String(fallback),
  );

export const listReportExportsQuerySchema = v.object({
  reportType: v.optional(v.picklist(REPORT_TYPES, 'Tipo de reporte no válido.')),
  format: v.optional(v.picklist(REPORT_FORMATS, 'Formato no válido.')),
  status: v.optional(v.picklist(reportExportStatus.enumValues, 'Estado de exportación no válido.')),
  limit: queryIntSchema(20, 1, 100),
  offset: queryIntSchema(0, 0, 100_000),
});

export type ListReportExportsQuery = v.InferOutput<typeof listReportExportsQuerySchema>;
