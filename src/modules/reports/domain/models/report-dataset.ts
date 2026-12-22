import type { ReportType } from '../../../../shared/infrastructure/database/schema/index.js';
import type { ReportCurrencyTotals } from '../entities/report-export.js';

export type ReportColumnType = 'text' | 'date' | 'datetime' | 'money' | 'integer' | 'percent';

export interface ReportColumnDefinition {
  key: string;
  header: string;
  type: ReportColumnType;
  /** Clave de la fila que contiene el código ISO de moneda para columnas `money`. */
  currencyKey?: string;
  /** Peso relativo de ancho para PDF y ancho base para XLSX. */
  width?: number;
  align?: 'left' | 'right' | 'center';
}

export type ReportRowValue = string | number | boolean | null | undefined;
export type ReportRow = Record<string, ReportRowValue>;

export interface ReportTableSection {
  key: string;
  title: string;
  columns: readonly ReportColumnDefinition[];
  rows: readonly ReportRow[];
  totalsRow?: ReportRow | null;
}

export interface ReportSummaryCard {
  label: string;
  currency?: string;
  amountMinor?: number;
  textValue?: string;
}

export interface ReportAppliedFilter {
  key: string;
  label: string;
  value: string;
}

export interface ReportPeriodMetadata {
  from: Date;
  to: Date;
  fromLocalDate: string;
  toLocalDate: string;
  label: string;
}

/**
 * Estructura canónica única que alimenta la vista previa, el generador XLSX y el
 * generador PDF, garantizando totales idénticos entre los tres pasos.
 */
export interface ReportDataset {
  reportType: ReportType;
  title: string;
  subtitle: string;
  workspaceName: string;
  timezone: string;
  locale: 'es-CO';
  generatedAt: Date;
  period: ReportPeriodMetadata | null;
  asOf: Date | null;
  year: number | null;
  appliedFilters: readonly ReportAppliedFilter[];
  rowCount: number;
  totalsByCurrency: readonly ReportCurrencyTotals[];
  summaryCards: readonly ReportSummaryCard[];
  sections: readonly ReportTableSection[];
}
