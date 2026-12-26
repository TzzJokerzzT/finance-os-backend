import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  buildDeterministicFilename,
  buildReportStorageKey,
  getCatalogEntry,
  REPORT_CATALOG,
  REPORT_TYPES,
} from '../../src/modules/reports/domain/catalog/report-catalog.js';
import type { ReportDataset } from '../../src/modules/reports/domain/models/report-dataset.js';
import {
  formatCurrencyEsCo,
  sanitizeWorksheetName,
} from '../../src/modules/reports/domain/services/report-formatter.js';
import { PdfReportGenerator } from '../../src/modules/reports/infrastructure/generators/pdf-report.generator.js';
import { XlsxReportGenerator } from '../../src/modules/reports/infrastructure/generators/xlsx-report.generator.js';
import { extractPdfText } from '../helpers/pdf-text.js';

function sampleDataset(rowCount = 3): ReportDataset {
  const rows = Array.from({ length: rowCount }, (_, i) => ({
    debtName: 'Crédito Hipotecario',
    installmentNumber: i + 1,
    dueDate: `2026-${String((i % 12) + 1).padStart(2, '0')}-15`,
    currency: 'COP',
    openingBalanceMinor: 10_000_000 - i * 100_000,
    paymentMinor: 150_000,
    principalMinor: 100_000,
    interestMinor: 50_000,
    closingBalanceMinor: 9_900_000 - i * 100_000,
  }));

  return {
    reportType: 'DEBT_AMORTIZATION',
    title: 'Cronograma de amortización',
    subtitle: 'Tabla cuota a cuota de capital, intereses y saldo insoluto.',
    workspaceName: 'Hogar Buelvas',
    timezone: 'America/Bogota',
    locale: 'es-CO',
    generatedAt: new Date('2026-12-22T15:30:00.000Z'),
    period: {
      from: new Date('2026-01-01T05:00:00.000Z'),
      to: new Date('2026-12-31T04:59:59.999Z'),
      fromLocalDate: '2026-01-01',
      toLocalDate: '2026-12-31',
      label: '2026-01-01 a 2026-12-31',
    },
    asOf: null,
    year: null,
    appliedFilters: [{ key: 'currency', label: 'Moneda', value: 'COP' }],
    rowCount,
    totalsByCurrency: [
      {
        currency: 'COP',
        metrics: {
          totalPayments: rowCount * 150_000,
          remainingPrincipal: 10_000_000,
          totalInterest: rowCount * 50_000,
        },
      },
    ],
    summaryCards: [],
    sections: [
      {
        key: 'Amortización / Cuotas:Detalle*2026',
        title: 'Cronograma de cuotas',
        columns: getCatalogEntry('DEBT_AMORTIZATION')?.columns ?? [],
        rows,
        totalsRow: {
          debtName: 'Totales',
          installmentNumber: rowCount,
          dueDate: null,
          currency: 'COP',
          openingBalanceMinor: null,
          paymentMinor: rowCount * 150_000,
          principalMinor: rowCount * 100_000,
          interestMinor: rowCount * 50_000,
          closingBalanceMinor: 0,
        },
      },
    ],
  };
}

describe('Catálogo declarativo y generadores XLSX / PDF (KAN-205, KAN-209, KAN-210, KAN-214)', () => {
  it('expone todos los tipos de reporte en ambos formatos con columnas tipadas', () => {
    expect(REPORT_CATALOG.map((entry) => entry.type)).toEqual([...REPORT_TYPES]);
    for (const entry of REPORT_CATALOG) {
      expect(entry.supportedFormats).toEqual(['XLSX', 'PDF']);
      expect(entry.columns.length).toBeGreaterThan(0);
      expect(getCatalogEntry(entry.type)?.slug).toBe(entry.slug);
    }
  });

  it('construye nombres deterministas, claves R2 en reports/history/ y formato es-CO', () => {
    const annualFile = buildDeterministicFilename({
      reportType: 'ANNUAL_CONSOLIDATED',
      format: 'PDF',
      generatedAt: new Date('2026-12-22T15:30:05.000Z'),
      timezone: 'America/Bogota',
      year: 2024,
    });
    expect(annualFile).toBe('financeos-reporte-anual-2024-20261222-103005.pdf');

    const txFile = buildDeterministicFilename({
      reportType: 'TRANSACTIONS',
      format: 'XLSX',
      generatedAt: new Date('2026-12-22T15:30:05.000Z'),
      timezone: 'America/Bogota',
      fromLocalDate: '2026-01-01',
      toLocalDate: '2026-01-31',
    });
    expect(txFile).toBe(
      'financeos-historial-transacciones-2026-01-01_a_2026-01-31-20261222-103005.xlsx',
    );

    expect(buildReportStorageKey('ws-1', 'exp-9', 'XLSX')).toBe('reports/history/ws-1/exp-9.xlsx');
    expect(formatCurrencyEsCo(900_000, 'COP')).toBe('$ 900.000');
    expect(formatCurrencyEsCo(947_001, 'COP')).toBe('$ 947.001');
    expect(formatCurrencyEsCo(50, 'USD')).toContain('50');
    expect(formatCurrencyEsCo(900_000, 'COP')).not.toContain('9.000');

    const used = new Set<string>();
    const s1 = sanitizeWorksheetName('Amortización / Cuotas:Detalle*2026', used);
    const s2 = sanitizeWorksheetName('Amortización / Cuotas:Detalle*2026', used);
    expect(s1.length).toBeLessThanOrEqual(31);
    expect(s1).not.toMatch(/[\\/?*[\]:]/);
    expect(s2).not.toBe(s1);
  });

  it('genera XLSX legible con hoja Resumen, hojas sanitizadas y valores numéricos reales', async () => {
    const dataset = sampleDataset(4);
    const generator = new XlsxReportGenerator();
    const artifact = await generator.generate(dataset);

    expect(artifact.contentType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(artifact.buffer.byteLength).toBeGreaterThan(1000);
    expect(artifact.sheetNames).toHaveLength(2);
    expect(artifact.sheetNames?.[0]).toBe('Resumen');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(artifact.buffer as unknown as ArrayBuffer);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual(artifact.sheetNames);

    const detailSheet = wb.worksheets[1];
    expect(detailSheet).toBeDefined();
    if (!detailSheet) {
      throw new Error('Falta hoja de detalle');
    }
    expect(detailSheet.getRow(1).getCell(1).value).toBe('Deuda');
    expect(detailSheet.getRow(1).getCell(6).value).toBe('Cuota total');
    // Fila 2 = primera cuota (150_000 pesos enteros -> 150000 en Excel, sin dividir por 100)
    expect(detailSheet.getRow(2).getCell(6).value).toBe(150_000);
    expect(detailSheet.getRow(2).getCell(6).numFmt).toBe('#,##0');
    // Fila 6 = fila de totales (4 * 150_000 = 600_000)
    expect(detailSheet.getRow(6).getCell(1).value).toBe('Totales');
    expect(detailSheet.getRow(6).getCell(6).value).toBe(600_000);
  });

  it('genera PDF con cabecera, formato es-CO y corte multi-página repitiendo encabezados (KAN-210)', async () => {
    // 60 cuotas garantizan múltiples páginas en A4 landscape.
    const dataset = sampleDataset(60);
    const generator = new PdfReportGenerator();
    const artifact = await generator.generate(dataset);

    expect(artifact.contentType).toBe('application/pdf');
    expect(artifact.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(artifact.pageCount).toBeGreaterThanOrEqual(3);

    const text = extractPdfText(artifact.buffer);
    expect(text).toContain('Cronograma de amortización');
    expect(text).toContain('Hogar Buelvas');
    expect(text).toContain('2026-01-01 a 2026-12-31');
    expect(text).toContain('es-CO');
    expect(text).toContain('9.000.000');
    expect(text).not.toContain('90.000,00');
    // Encabezado repetido en páginas de continuación
    expect(text).toContain('(continuación)');
    expect(text).toContain(`Página ${artifact.pageCount} de ${artifact.pageCount}`);
  });
});
