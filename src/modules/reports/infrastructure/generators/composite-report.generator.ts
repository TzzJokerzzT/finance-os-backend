import { Injectable } from '@nestjs/common';
import type { ReportFormat } from '../../../../shared/infrastructure/database/schema/index.js';
import type { ReportDataset } from '../../domain/models/report-dataset.js';
import type {
  GeneratedReportArtifact,
  ReportGeneratorPort,
} from '../../domain/ports/report-generator.port.js';
import { PdfReportGenerator } from './pdf-report.generator.js';
import { XlsxReportGenerator } from './xlsx-report.generator.js';

@Injectable()
export class CompositeReportGenerator implements ReportGeneratorPort {
  private readonly xlsx = new XlsxReportGenerator();
  private readonly pdf = new PdfReportGenerator();

  generate(dataset: ReportDataset, format: ReportFormat): Promise<GeneratedReportArtifact> {
    if (format === 'XLSX') {
      return this.xlsx.generate(dataset);
    }

    return this.pdf.generate(dataset);
  }
}
