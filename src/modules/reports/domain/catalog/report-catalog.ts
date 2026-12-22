import { getZonedParts } from '../../../../shared/domain/zoned-date.js';
import type {
  ReportFormat,
  ReportType,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type { ReportColumnDefinition } from '../models/report-dataset.js';

export type ReportFilterKey =
  | 'preset'
  | 'from'
  | 'to'
  | 'asOf'
  | 'year'
  | 'currency'
  | 'accountIds'
  | 'categoryIds'
  | 'transactionTypes'
  | 'debtId'
  | 'debtStatus'
  | 'goalStatus'
  | 'includeInactive';

export interface ReportCatalogEntry {
  type: ReportType;
  slug: string;
  name: string;
  description: string;
  supportedFormats: readonly ReportFormat[];
  allowedFilters: readonly ReportFilterKey[];
  requiresPeriod: boolean;
  requiresYear: boolean;
  columns: readonly ReportColumnDefinition[];
}

export const REPORT_TYPES: readonly ReportType[] = [
  'TRANSACTIONS',
  'INCOME_EXPENSES',
  'BALANCES',
  'FINANCIAL_SUMMARY',
  'DEBTS',
  'DEBT_AMORTIZATION',
  'SAVINGS_GOALS',
  'ANNUAL_CONSOLIDATED',
] as const;

export const REPORT_FORMATS: readonly ReportFormat[] = ['XLSX', 'PDF'] as const;

/**
 * Registro declarativo de reportes (KAN-214). Agregar un reporte aquí lo expone
 * automáticamente en `/api/v1/reports/catalog`, vista previa y exportación sin tocar la UI.
 */
export const REPORT_CATALOG: readonly ReportCatalogEntry[] = [
  {
    type: 'TRANSACTIONS',
    slug: 'historial-transacciones',
    name: 'Historial de transacciones',
    description:
      'Listado detallado de movimientos contabilizados con filtros por fechas, cuentas, categorías, tipos y moneda.',
    supportedFormats: ['XLSX', 'PDF'],
    allowedFilters: [
      'preset',
      'from',
      'to',
      'currency',
      'accountIds',
      'categoryIds',
      'transactionTypes',
    ],
    requiresPeriod: true,
    requiresYear: false,
    columns: [
      { key: 'occurredAt', header: 'Fecha', type: 'datetime', width: 18 },
      { key: 'type', header: 'Tipo', type: 'text', width: 18 },
      { key: 'accountName', header: 'Cuenta', type: 'text', width: 20 },
      { key: 'categoryName', header: 'Categoría', type: 'text', width: 20 },
      { key: 'description', header: 'Descripción', type: 'text', width: 28 },
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'amountMinor',
        header: 'Monto',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      { key: 'status', header: 'Estado', type: 'text', width: 12 },
    ],
  },
  {
    type: 'INCOME_EXPENSES',
    slug: 'ingresos-y-gastos',
    name: 'Ingresos y gastos',
    description:
      'Resumen de flujo operativo agrupado por categoría y moneda con totales reconciliados contra el motor analítico.',
    supportedFormats: ['XLSX', 'PDF'],
    allowedFilters: ['preset', 'from', 'to', 'currency', 'accountIds', 'categoryIds'],
    requiresPeriod: true,
    requiresYear: false,
    columns: [
      { key: 'kind', header: 'Flujo', type: 'text', width: 14 },
      { key: 'categoryName', header: 'Categoría', type: 'text', width: 28 },
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'transactionCount',
        header: 'Movimientos',
        type: 'integer',
        width: 14,
        align: 'right',
      },
      {
        key: 'amountMinor',
        header: 'Total',
        type: 'money',
        currencyKey: 'currency',
        width: 20,
        align: 'right',
      },
      { key: 'sharePercent', header: 'Participación', type: 'percent', width: 14, align: 'right' },
    ],
  },
  {
    type: 'BALANCES',
    slug: 'saldos-y-patrimonio',
    name: 'Saldos de cuentas y patrimonio neto',
    description:
      'Saldos reconstruidos desde el libro contable por cuenta y consolidado de activos, pasivos y patrimonio neto por moneda.',
    supportedFormats: ['XLSX', 'PDF'],
    allowedFilters: ['asOf', 'currency', 'accountIds', 'includeInactive'],
    requiresPeriod: false,
    requiresYear: false,
    columns: [
      { key: 'name', header: 'Cuenta', type: 'text', width: 24 },
      { key: 'type', header: 'Tipo', type: 'text', width: 16 },
      { key: 'nature', header: 'Naturaleza', type: 'text', width: 14 },
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'initialBalanceMinor',
        header: 'Saldo inicial',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'balanceMinor',
        header: 'Saldo actual',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'availableCreditMinor',
        header: 'Cupo disponible',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      { key: 'status', header: 'Estado', type: 'text', width: 12 },
    ],
  },
  {
    type: 'FINANCIAL_SUMMARY',
    slug: 'resumen-financiero',
    name: 'Resumen financiero',
    description:
      'Estado consolidado de KPIs del periodo (ingresos, gastos, flujo neto, patrimonio, deuda total y ahorro acumulado) por moneda.',
    supportedFormats: ['XLSX', 'PDF'],
    allowedFilters: ['preset', 'from', 'to', 'currency'],
    requiresPeriod: true,
    requiresYear: false,
    columns: [
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'netWorthMinor',
        header: 'Patrimonio neto',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'availableBalanceMinor',
        header: 'Saldo disponible',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'incomeMinor',
        header: 'Ingresos',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'expensesMinor',
        header: 'Gastos',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'netFlowMinor',
        header: 'Flujo neto',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'totalDebtMinor',
        header: 'Deuda total',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'accumulatedSavingsMinor',
        header: 'Ahorro acumulado',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
    ],
  },
  {
    type: 'DEBTS',
    slug: 'historial-deudas',
    name: 'Historial de deudas y pagos',
    description:
      'Detalle de deudas registradas, capital pendiente, tasa de interés e historial desglosado de pagos realizados.',
    supportedFormats: ['XLSX', 'PDF'],
    allowedFilters: ['from', 'to', 'currency', 'debtId', 'debtStatus'],
    requiresPeriod: false,
    requiresYear: false,
    columns: [
      { key: 'name', header: 'Deuda', type: 'text', width: 22 },
      { key: 'creditor', header: 'Acreedor', type: 'text', width: 18 },
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'initialPrincipalMinor',
        header: 'Capital inicial',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'paidPrincipalMinor',
        header: 'Capital pagado',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'remainingPrincipalMinor',
        header: 'Capital pendiente',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'annualRatePercent',
        header: 'Tasa anual',
        type: 'percent',
        width: 12,
        align: 'right',
      },
      { key: 'status', header: 'Estado', type: 'text', width: 12 },
    ],
  },
  {
    type: 'DEBT_AMORTIZATION',
    slug: 'amortizacion-deudas',
    name: 'Cronograma de amortización',
    description:
      'Tabla cuota a cuota de capital, intereses y saldo insoluto con paginación adecuada para cronogramas extensos.',
    supportedFormats: ['XLSX', 'PDF'],
    allowedFilters: ['debtId', 'currency', 'debtStatus'],
    requiresPeriod: false,
    requiresYear: false,
    columns: [
      { key: 'debtName', header: 'Deuda', type: 'text', width: 20 },
      { key: 'installmentNumber', header: 'Cuota', type: 'integer', width: 10, align: 'right' },
      { key: 'dueDate', header: 'Vencimiento', type: 'date', width: 14 },
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'openingBalanceMinor',
        header: 'Saldo inicial',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'paymentMinor',
        header: 'Cuota total',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'principalMinor',
        header: 'Capital',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'interestMinor',
        header: 'Interés',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'closingBalanceMinor',
        header: 'Saldo final',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
    ],
  },
  {
    type: 'SAVINGS_GOALS',
    slug: 'metas-de-ahorro',
    name: 'Metas de ahorro',
    description:
      'Avance consolidado de metas de ahorro, monto acumulado, faltante, porcentaje de cumplimiento e historial de movimientos.',
    supportedFormats: ['XLSX', 'PDF'],
    allowedFilters: ['from', 'to', 'currency', 'goalStatus'],
    requiresPeriod: false,
    requiresYear: false,
    columns: [
      { key: 'name', header: 'Meta', type: 'text', width: 24 },
      { key: 'priority', header: 'Prioridad', type: 'text', width: 12 },
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'targetAmountMinor',
        header: 'Objetivo',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'accumulatedAmountMinor',
        header: 'Acumulado',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'remainingAmountMinor',
        header: 'Restante',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      { key: 'progressPercent', header: 'Progreso', type: 'percent', width: 12, align: 'right' },
      { key: 'status', header: 'Estado', type: 'text', width: 12 },
    ],
  },
  {
    type: 'ANNUAL_CONSOLIDATED',
    slug: 'reporte-anual',
    name: 'Reporte anual consolidado',
    description:
      'Consolidado mes a mes del año calendario en la zona horaria del espacio: ingresos, gastos, flujo neto, patrimonio, deudas y ahorro.',
    supportedFormats: ['XLSX', 'PDF'],
    allowedFilters: ['year', 'currency'],
    requiresPeriod: false,
    requiresYear: true,
    columns: [
      { key: 'month', header: 'Mes', type: 'text', width: 12 },
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'incomeMinor',
        header: 'Ingresos',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'expensesMinor',
        header: 'Gastos',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'netFlowMinor',
        header: 'Flujo neto',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'netWorthEndMinor',
        header: 'Patrimonio cierre',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'netWorthDeltaMinor',
        header: 'Var. patrimonio',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'debtPaymentsMinor',
        header: 'Pagos deuda',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      {
        key: 'savingsNetMinor',
        header: 'Ahorro neto',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
    ],
  },
] as const;

const CATALOG_BY_TYPE = new Map<ReportType, ReportCatalogEntry>(
  REPORT_CATALOG.map((entry) => [entry.type, entry]),
);

export function getCatalogEntry(type: ReportType): ReportCatalogEntry | undefined {
  return CATALOG_BY_TYPE.get(type);
}

export function fileExtensionForFormat(format: ReportFormat): 'xlsx' | 'pdf' {
  return format === 'XLSX' ? 'xlsx' : 'pdf';
}

export function contentTypeForFormat(format: ReportFormat): string {
  return format === 'XLSX'
    ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    : 'application/pdf';
}

export function buildReportStorageKey(
  workspaceId: string,
  exportId: string,
  format: ReportFormat,
): string {
  return `reports/history/${workspaceId}/${exportId}.${fileExtensionForFormat(format)}`;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function buildDeterministicFilename(input: {
  reportType: ReportType;
  format: ReportFormat;
  generatedAt: Date;
  timezone: string;
  year?: number | null;
  fromLocalDate?: string | null;
  toLocalDate?: string | null;
  asOfLocalDate?: string | null;
}): string {
  const entry = getCatalogEntry(input.reportType);
  const slug = entry?.slug ?? input.reportType.toLowerCase();
  const ext = fileExtensionForFormat(input.format);
  const stamp = getZonedParts(input.generatedAt, input.timezone);
  const timestamp = `${stamp.year}${pad2(stamp.month)}${pad2(stamp.day)}-${pad2(stamp.hour)}${pad2(stamp.minute)}${pad2(stamp.second)}`;

  if (input.reportType === 'ANNUAL_CONSOLIDATED' && input.year) {
    return `financeos-${slug}-${input.year}-${timestamp}.${ext}`;
  }

  if (input.fromLocalDate && input.toLocalDate) {
    return `financeos-${slug}-${input.fromLocalDate}_a_${input.toLocalDate}-${timestamp}.${ext}`;
  }

  if (input.asOfLocalDate) {
    return `financeos-${slug}-al-${input.asOfLocalDate}-${timestamp}.${ext}`;
  }

  return `financeos-${slug}-${timestamp}.${ext}`;
}
