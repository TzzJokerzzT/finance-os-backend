import PDFDocument from 'pdfkit';
import { contentTypeForFormat } from '../../domain/catalog/report-catalog.js';
import type {
  ReportColumnDefinition,
  ReportDataset,
  ReportRow,
  ReportRowValue,
  ReportTableSection,
} from '../../domain/models/report-dataset.js';
import type { GeneratedReportArtifact } from '../../domain/ports/report-generator.port.js';
import {
  formatCurrencyEsCo,
  formatDateInTimezone,
  formatDateTimeInTimezone,
  formatIntegerEsCo,
  formatPercentEsCo,
} from '../../domain/services/report-formatter.js';

const PAGE_MARGIN = 36;
const FOOTER_HEIGHT = 24;
const COLORS = {
  ink: '#0F172A',
  muted: '#475569',
  headerBg: '#1E293B',
  headerText: '#FFFFFF',
  cardBg: '#F8FAFC',
  zebraBg: '#F8FAFC',
  totalsBg: '#E2E8F0',
  border: '#CBD5E1',
  accent: '#0EA5E9',
};

const METRIC_LABELS: Record<string, string> = {
  income: 'Ingresos',
  expenses: 'Gastos',
  netFlow: 'Flujo neto',
  totalAmount: 'Monto total',
  totalAssets: 'Activos',
  totalLiabilities: 'Pasivos',
  netWorth: 'Patrimonio neto',
  availableBalance: 'Saldo disponible',
  creditCardDebt: 'Deuda tarjetas',
  activeDebtPrincipal: 'Capital deudas',
  totalDebt: 'Deuda total',
  accumulatedSavings: 'Ahorro acumulado',
  initialPrincipal: 'Capital inicial',
  paidPrincipal: 'Capital pagado',
  remainingPrincipal: 'Capital pendiente',
  totalPayments: 'Total pagado',
  totalInterest: 'Total intereses',
  totalTarget: 'Objetivo total',
  totalRemaining: 'Faltante',
  netWorthStart: 'Patrimonio inicio',
  netWorthEnd: 'Patrimonio cierre',
  netWorthDelta: 'Variación anual',
  debtPayments: 'Pagos deuda',
  savingsNet: 'Ahorro neto',
};

function formatCellValue(
  raw: ReportRowValue,
  row: ReportRow,
  column: ReportColumnDefinition,
  timezone: string,
): string {
  if (raw === null || raw === undefined || raw === '') {
    return '—';
  }

  switch (column.type) {
    case 'money': {
      const numeric = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(numeric)) {
        return '—';
      }
      const currency = (column.currencyKey ? String(row[column.currencyKey] ?? '') : '') || 'COP';
      return formatCurrencyEsCo(numeric, currency);
    }
    case 'integer': {
      const numeric = typeof raw === 'number' ? raw : Number(raw);
      return Number.isFinite(numeric) ? formatIntegerEsCo(numeric) : '—';
    }
    case 'percent': {
      const numeric = typeof raw === 'number' ? raw : Number(raw);
      return Number.isFinite(numeric) ? formatPercentEsCo(numeric) : '—';
    }
    case 'date':
      return formatDateInTimezone(String(raw), timezone);
    case 'datetime':
      return formatDateTimeInTimezone(String(raw), timezone);
    default:
      return String(raw);
  }
}

function computeColumnWidths(
  columns: readonly ReportColumnDefinition[],
  totalWidth: number,
): number[] {
  const weights = columns.map((col) => Math.max(8, col.width ?? 16));
  const weightSum = weights.reduce((acc, w) => acc + w, 0);
  return weights.map((w) => (w / weightSum) * totalWidth);
}

/**
 * Generador PDF server-side con `pdfkit` (sin navegador headless), formato monetario `es-CO`
 * y tablas multi-página con repetición automática de encabezados.
 */
export class PdfReportGenerator {
  async generate(dataset: ReportDataset): Promise<GeneratedReportArtifact> {
    const maxCols = dataset.sections.reduce((max, s) => Math.max(max, s.columns.length), 0);
    const layout: 'portrait' | 'landscape' = maxCols >= 7 ? 'landscape' : 'portrait';

    const doc = new PDFDocument({
      size: 'A4',
      layout,
      margin: PAGE_MARGIN,
      bufferPages: true,
      info: {
        Title: `FinanceOS — ${dataset.title}`,
        Author: 'FinanceOS',
        Subject: dataset.subtitle,
      },
    });

    const chunks: Buffer[] = [];
    const finished = new Promise<Buffer>((resolve, reject) => {
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });

    const contentWidth = doc.page.width - PAGE_MARGIN * 2;
    const bottomLimit = (): number => doc.page.height - PAGE_MARGIN - FOOTER_HEIGHT;

    let y = this.drawDocumentHeader(doc, dataset, contentWidth);
    y = this.drawTotalsSummary(doc, dataset, contentWidth, y, bottomLimit());

    for (const section of dataset.sections) {
      y = this.drawSectionTable(doc, dataset, section, contentWidth, y, bottomLimit);
    }

    const pageRange = doc.bufferedPageRange();
    const pageCount = pageRange.count;
    const generatedText = formatDateTimeInTimezone(dataset.generatedAt, dataset.timezone);

    for (let index = 0; index < pageCount; index += 1) {
      doc.switchToPage(pageRange.start + index);
      const footerY = doc.page.height - PAGE_MARGIN - 12;

      doc
        .save()
        .strokeColor(COLORS.border)
        .lineWidth(0.5)
        .moveTo(PAGE_MARGIN, footerY - 4)
        .lineTo(doc.page.width - PAGE_MARGIN, footerY - 4)
        .stroke()
        .fillColor(COLORS.muted)
        .font('Helvetica')
        .fontSize(7.5)
        .text(
          `FinanceOS · ${dataset.workspaceName} · Generado: ${generatedText} (${dataset.timezone})`,
          PAGE_MARGIN,
          footerY,
          { width: contentWidth * 0.72, lineBreak: false },
        )
        .text(`Página ${index + 1} de ${pageCount}`, PAGE_MARGIN + contentWidth * 0.72, footerY, {
          width: contentWidth * 0.28,
          align: 'right',
          lineBreak: false,
        })
        .restore();
    }

    doc.end();
    const buffer = await finished;

    return {
      buffer,
      contentType: contentTypeForFormat('PDF'),
      pageCount,
    };
  }

  private drawDocumentHeader(
    doc: PDFKit.PDFDocument,
    dataset: ReportDataset,
    contentWidth: number,
  ): number {
    let y = PAGE_MARGIN;

    doc.save().rect(PAGE_MARGIN, y, contentWidth, 46).fill(COLORS.headerBg).restore();
    doc
      .fillColor(COLORS.headerText)
      .font('Helvetica-Bold')
      .fontSize(14)
      .text(`FinanceOS · ${dataset.title}`, PAGE_MARGIN + 12, y + 9, {
        width: contentWidth - 24,
      });
    doc
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(8.5)
      .text(dataset.subtitle, PAGE_MARGIN + 12, y + 28, { width: contentWidth - 24 });

    y += 54;

    const metaLines: string[] = [
      `Espacio: ${dataset.workspaceName}   |   Generado: ${formatDateTimeInTimezone(dataset.generatedAt, dataset.timezone)} (${dataset.timezone})`,
    ];
    if (dataset.period) {
      metaLines.push(`Periodo: ${dataset.period.label}`);
    }
    if (dataset.year) {
      metaLines.push(`Año calendario: ${dataset.year}`);
    }
    if (dataset.asOf) {
      metaLines.push(`Fecha de corte: ${formatDateInTimezone(dataset.asOf, dataset.timezone)}`);
    }
    const filterSummary =
      dataset.appliedFilters.length > 0
        ? dataset.appliedFilters.map((f) => `${f.label}: ${f.value}`).join(' · ')
        : 'Sin filtros adicionales';
    metaLines.push(`Filtros: ${filterSummary}`);
    metaLines.push(`Formato monetario: es-CO · Registros: ${formatIntegerEsCo(dataset.rowCount)}`);

    const metaText = metaLines.join('\n');
    doc.font('Helvetica').fontSize(8.5);
    const metaHeight = doc.heightOfString(metaText, { width: contentWidth - 16 }) + 12;

    doc
      .save()
      .rect(PAGE_MARGIN, y, contentWidth, metaHeight)
      .fillAndStroke(COLORS.cardBg, COLORS.border)
      .restore();
    doc.fillColor(COLORS.ink).text(metaText, PAGE_MARGIN + 8, y + 6, {
      width: contentWidth - 16,
    });

    return y + metaHeight + 12;
  }

  private drawTotalsSummary(
    doc: PDFKit.PDFDocument,
    dataset: ReportDataset,
    contentWidth: number,
    startY: number,
    bottom: number,
  ): number {
    if (dataset.totalsByCurrency.length === 0) {
      return startY;
    }

    let y = startY;
    if (y + 52 > bottom) {
      doc.addPage();
      y = PAGE_MARGIN;
    }

    doc
      .fillColor(COLORS.ink)
      .font('Helvetica-Bold')
      .fontSize(10)
      .text('Totales consolidados por moneda', PAGE_MARGIN, y);
    y += 15;

    for (const currencyTotals of dataset.totalsByCurrency) {
      const pairs = Object.entries(currencyTotals.metrics).map(([key, amountMinor]) => {
        const label = METRIC_LABELS[key] ?? key;
        return `${label}: ${formatCurrencyEsCo(amountMinor, currencyTotals.currency)}`;
      });

      const line = `${currencyTotals.currency} — ${pairs.join('   |   ')}`;
      doc.font('Helvetica').fontSize(8.5);
      const boxHeight = doc.heightOfString(line, { width: contentWidth - 16 }) + 10;

      if (y + boxHeight > bottom) {
        doc.addPage();
        y = PAGE_MARGIN;
      }

      doc
        .save()
        .rect(PAGE_MARGIN, y, contentWidth, boxHeight)
        .fillAndStroke(COLORS.cardBg, COLORS.border)
        .restore();
      doc
        .fillColor(COLORS.ink)
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text(line, PAGE_MARGIN + 8, y + 5, { width: contentWidth - 16 });
      y += boxHeight + 6;
    }

    return y + 6;
  }

  private drawSectionTable(
    doc: PDFKit.PDFDocument,
    dataset: ReportDataset,
    section: ReportTableSection,
    contentWidth: number,
    startY: number,
    bottomLimit: () => number,
  ): number {
    let y = startY;
    const colWidths = computeColumnWidths(section.columns, contentWidth);
    const headerRowHeight = 20;

    if (y + 42 > bottomLimit()) {
      doc.addPage();
      y = PAGE_MARGIN;
    }

    doc
      .fillColor(COLORS.ink)
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text(section.title, PAGE_MARGIN, y, { width: contentWidth });
    y += 16;

    if (section.rows.length === 0) {
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica')
        .fontSize(8.5)
        .text('Sin registros para los filtros seleccionados.', PAGE_MARGIN, y);
      return y + 20;
    }

    const drawTableHeader = (currentY: number): number => {
      doc
        .save()
        .rect(PAGE_MARGIN, currentY, contentWidth, headerRowHeight)
        .fill(COLORS.headerBg)
        .restore();

      let x = PAGE_MARGIN;
      doc.fillColor(COLORS.headerText).font('Helvetica-Bold').fontSize(7.5);
      section.columns.forEach((col, index) => {
        const width = colWidths[index] ?? 50;
        doc.text(col.header, x + 4, currentY + 6, {
          width: width - 8,
          align: col.align ?? 'left',
          lineBreak: false,
          ellipsis: true,
        });
        x += width;
      });

      return currentY + headerRowHeight;
    };

    const drawContinuationPage = (): number => {
      doc.addPage();
      let nextY = PAGE_MARGIN;
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text(`${dataset.title} — ${section.title} (continuación)`, PAGE_MARGIN, nextY, {
          width: contentWidth,
        });
      nextY += 14;
      return drawTableHeader(nextY);
    };

    const drawDataRow = (
      row: ReportRow,
      isTotals: boolean,
      rowIndex: number,
      currentY: number,
    ): number => {
      const cells = section.columns.map((col) =>
        formatCellValue(row[col.key], row, col, dataset.timezone),
      );

      doc.font(isTotals ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.5);
      let maxTextHeight = 10;
      cells.forEach((text, index) => {
        const width = Math.max(16, (colWidths[index] ?? 50) - 8);
        const h = doc.heightOfString(text, { width });
        if (h > maxTextHeight) {
          maxTextHeight = h;
        }
      });

      const rowHeight = Math.max(17, Math.ceil(maxTextHeight) + 6);
      let drawY = currentY;
      if (drawY + rowHeight > bottomLimit()) {
        drawY = drawContinuationPage();
      }

      if (isTotals) {
        doc
          .save()
          .rect(PAGE_MARGIN, drawY, contentWidth, rowHeight)
          .fill(COLORS.totalsBg)
          .restore();
      } else if (rowIndex % 2 === 1) {
        doc.save().rect(PAGE_MARGIN, drawY, contentWidth, rowHeight).fill(COLORS.zebraBg).restore();
      }

      doc
        .save()
        .strokeColor(COLORS.border)
        .lineWidth(isTotals ? 0.8 : 0.35)
        .moveTo(PAGE_MARGIN, drawY + rowHeight)
        .lineTo(PAGE_MARGIN + contentWidth, drawY + rowHeight)
        .stroke()
        .restore();

      let x = PAGE_MARGIN;
      doc
        .fillColor(COLORS.ink)
        .font(isTotals ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(7.5);
      section.columns.forEach((col, index) => {
        const width = colWidths[index] ?? 50;
        const text = cells[index] ?? '';
        doc.text(text, x + 4, drawY + 3, {
          width: Math.max(12, width - 8),
          align: col.align ?? 'left',
        });
        x += width;
      });

      return drawY + rowHeight;
    };

    y = drawTableHeader(y);
    section.rows.forEach((row, index) => {
      y = drawDataRow(row, false, index, y);
    });

    if (section.totalsRow) {
      y = drawDataRow(section.totalsRow, true, section.rows.length, y);
    }

    return y + 14;
  }
}
