import ExcelJS from 'exceljs';
import { contentTypeForFormat } from '../../domain/catalog/report-catalog.js';
import type {
  ReportColumnDefinition,
  ReportDataset,
  ReportRow,
  ReportRowValue,
} from '../../domain/models/report-dataset.js';
import type { GeneratedReportArtifact } from '../../domain/ports/report-generator.port.js';
import {
  formatDateInTimezone,
  formatDateTimeInTimezone,
  minorUnitsToMajor,
  sanitizeWorksheetName,
} from '../../domain/services/report-formatter.js';

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1E293B' },
};

const TOTALS_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF1F5F9' },
};

const SUBHEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE2E8F0' },
};

const METRIC_LABELS: Record<string, string> = {
  income: 'Ingresos',
  expenses: 'Gastos',
  netFlow: 'Flujo neto',
  totalAmount: 'Monto total',
  totalAssets: 'Total activos',
  totalLiabilities: 'Total pasivos',
  netWorth: 'Patrimonio neto',
  availableBalance: 'Saldo disponible',
  creditCardDebt: 'Deuda tarjetas de crédito',
  activeDebtPrincipal: 'Capital deudas activas',
  totalDebt: 'Deuda total',
  accumulatedSavings: 'Ahorro acumulado',
  initialPrincipal: 'Capital inicial',
  paidPrincipal: 'Capital pagado',
  remainingPrincipal: 'Capital pendiente',
  totalPayments: 'Total pagado',
  totalInterest: 'Total intereses',
  totalTarget: 'Objetivo total',
  totalRemaining: 'Faltante total',
  netWorthStart: 'Patrimonio inicio de año',
  netWorthEnd: 'Patrimonio cierre de año',
  netWorthDelta: 'Variación patrimonial anual',
  debtPayments: 'Pagos de deuda',
  savingsNet: 'Ahorro neto anual',
};

function metricLabel(key: string): string {
  return METRIC_LABELS[key] ?? key;
}

function toExcelCellValue(
  raw: ReportRowValue,
  column: ReportColumnDefinition,
  timezone: string,
): string | number | null {
  if (raw === null || raw === undefined) {
    return null;
  }

  switch (column.type) {
    case 'money': {
      const numeric = typeof raw === 'number' ? raw : Number(raw);
      return Number.isFinite(numeric) ? minorUnitsToMajor(numeric) : null;
    }
    case 'integer': {
      const numeric = typeof raw === 'number' ? raw : Number(raw);
      return Number.isFinite(numeric) ? Math.trunc(numeric) : null;
    }
    case 'percent': {
      const numeric = typeof raw === 'number' ? raw : Number(raw);
      return Number.isFinite(numeric) ? numeric / 100 : null;
    }
    case 'date':
      return formatDateInTimezone(String(raw), timezone);
    case 'datetime':
      return formatDateTimeInTimezone(String(raw), timezone);
    default:
      return String(raw);
  }
}

function applyColumnFormat(cell: ExcelJS.Cell, column: ReportColumnDefinition): void {
  if (column.type === 'money') {
    cell.numFmt = '#,##0.00';
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  } else if (column.type === 'integer') {
    cell.numFmt = '#,##0';
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  } else if (column.type === 'percent') {
    cell.numFmt = '0.00%';
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  } else {
    cell.alignment = { horizontal: column.align ?? 'left', vertical: 'middle' };
  }
}

function writeRowCells(
  sheet: ExcelJS.Worksheet,
  columns: readonly ReportColumnDefinition[],
  rowData: ReportRow,
  timezone: string,
): ExcelJS.Row {
  const values = columns.map((column) => toExcelCellValue(rowData[column.key], column, timezone));
  const row = sheet.addRow(values);
  columns.forEach((column, idx) => {
    const cell = row.getCell(idx + 1);
    if (cell.value !== null && cell.value !== undefined && cell.value !== '') {
      applyColumnFormat(cell, column);
    }
  });
  return row;
}

/**
 * Generador XLSX tipado con hojas estructuradas, formatos numéricos reales y hoja Resumen.
 */
export class XlsxReportGenerator {
  async generate(dataset: ReportDataset): Promise<GeneratedReportArtifact> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'FinanceOS';
    workbook.created = dataset.generatedAt;
    workbook.modified = dataset.generatedAt;

    const usedNames = new Set<string>();
    const sheetNames: string[] = [];

    // Hoja 1: Resumen ejecutivo + filtros aplicados + totales por moneda
    const summaryName = sanitizeWorksheetName('Resumen', usedNames);
    sheetNames.push(summaryName);
    const summarySheet = workbook.addWorksheet(summaryName);
    summarySheet.columns = [{ width: 28 }, { width: 32 }, { width: 20 }, { width: 24 }];

    const titleRow = summarySheet.addRow([`FinanceOS — ${dataset.title}`]);
    titleRow.font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };

    summarySheet.addRow(['Espacio de trabajo', dataset.workspaceName]);
    summarySheet.addRow([
      'Fecha de generación',
      `${formatDateTimeInTimezone(dataset.generatedAt, dataset.timezone)} (${dataset.timezone})`,
    ]);
    if (dataset.period) {
      summarySheet.addRow(['Periodo', dataset.period.label]);
    }
    if (dataset.year) {
      summarySheet.addRow(['Año calendario', dataset.year]);
    }
    if (dataset.asOf) {
      summarySheet.addRow(['Fecha de corte', formatDateInTimezone(dataset.asOf, dataset.timezone)]);
    }
    summarySheet.addRow(['Registros exportados', dataset.rowCount]);

    summarySheet.addRow([]);
    const filterTitle = summarySheet.addRow(['Filtros aplicados', 'Valor']);
    filterTitle.eachCell((cell) => {
      cell.fill = SUBHEADER_FILL;
      cell.font = { bold: true };
    });

    if (dataset.appliedFilters.length === 0) {
      summarySheet.addRow(['Filtros', 'Sin filtros adicionales']);
    } else {
      for (const filter of dataset.appliedFilters) {
        summarySheet.addRow([filter.label, filter.value]);
      }
    }

    if (dataset.totalsByCurrency.length > 0) {
      summarySheet.addRow([]);
      const totalsHeader = summarySheet.addRow([
        'Totales por moneda',
        'Métrica',
        'Moneda',
        'Valor',
      ]);
      totalsHeader.eachCell((cell) => {
        cell.fill = HEADER_FILL;
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      });

      for (const currencyTotals of dataset.totalsByCurrency) {
        for (const [metricKey, amountMinor] of Object.entries(currencyTotals.metrics)) {
          const metricRow = summarySheet.addRow([
            currencyTotals.currency,
            metricLabel(metricKey),
            currencyTotals.currency,
            minorUnitsToMajor(amountMinor),
          ]);
          const valueCell = metricRow.getCell(4);
          valueCell.numFmt = '#,##0.00';
          valueCell.alignment = { horizontal: 'right' };
        }
      }
    }

    // Hojas de detalle por sección
    for (const section of dataset.sections) {
      const sheetName = sanitizeWorksheetName(section.key || section.title, usedNames);
      sheetNames.push(sheetName);
      const sheet = workbook.addWorksheet(sheetName, {
        views: [{ state: 'frozen', ySplit: 1 }],
      });

      sheet.columns = section.columns.map((column) => ({
        header: column.header,
        key: column.key,
        width: Math.min(42, Math.max(12, column.width ?? 18)),
      }));

      const headerRow = sheet.getRow(1);
      headerRow.height = 24;
      headerRow.eachCell((cell, colNumber) => {
        const col = section.columns[colNumber - 1];
        cell.fill = HEADER_FILL;
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.alignment = { horizontal: col?.align ?? 'left', vertical: 'middle' };
      });

      for (const rowData of section.rows) {
        writeRowCells(sheet, section.columns, rowData, dataset.timezone);
      }

      if (section.totalsRow) {
        const totalRow = writeRowCells(sheet, section.columns, section.totalsRow, dataset.timezone);
        totalRow.eachCell((cell) => {
          cell.fill = TOTALS_FILL;
          cell.font = { bold: true };
          cell.border = { top: { style: 'thin', color: { argb: 'FF94A3B8' } } };
        });
      }

      if (section.columns.length > 0 && section.rows.length > 0) {
        sheet.autoFilter = {
          from: { row: 1, column: 1 },
          to: { row: 1, column: section.columns.length },
        };
      }
    }

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      contentType: contentTypeForFormat('XLSX'),
      sheetNames,
    };
  }
}
