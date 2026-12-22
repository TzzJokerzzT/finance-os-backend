import type { ReportFormat } from '../../../../shared/infrastructure/database/schema/index.js';
import type { ReportDataset } from '../models/report-dataset.js';

export interface GeneratedReportArtifact {
  buffer: Buffer;
  contentType: string;
  sheetNames?: string[];
  pageCount?: number;
}

export interface ReportGeneratorPort {
  generate(dataset: ReportDataset, format: ReportFormat): Promise<GeneratedReportArtifact>;
}

export const REPORT_GENERATOR_PORT = Symbol('REPORT_GENERATOR_PORT');
