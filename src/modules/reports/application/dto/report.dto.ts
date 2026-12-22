import type {
  ReportExportStatus,
  ReportFormat,
  ReportType,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type { ReportCatalogEntry } from '../../domain/catalog/report-catalog.js';
import {
  type ReportCurrencyTotals,
  type ReportExportRecord,
  type ReportExportSummary,
  type ReportExportWithAuthorRecord,
  type ReportFilterInput,
  resolveEffectiveExportStatus,
} from '../../domain/entities/report-export.js';
import type {
  ReportAppliedFilter,
  ReportColumnDefinition,
  ReportRow,
} from '../../domain/models/report-dataset.js';

export interface ReportCatalogView {
  limits: {
    maxRows: number;
    maxRangeDays: number;
    retentionDays: number;
    presignedUrlTtlSeconds: number;
  };
  reports: readonly ReportCatalogEntry[];
}

export interface ReportPreviewSectionView {
  key: string;
  title: string;
  rowCount: number;
  columns: readonly ReportColumnDefinition[];
  sampleRows: readonly ReportRow[];
}

export interface ReportPreviewView {
  reportType: ReportType;
  title: string;
  period: {
    from: string;
    to: string;
    fromLocalDate: string;
    toLocalDate: string;
    label: string;
  } | null;
  asOf: string | null;
  year: number | null;
  appliedFilters: readonly ReportAppliedFilter[];
  rowCount: number;
  maxRows: number;
  exceedsLimit: boolean;
  limitMessage: string | null;
  totalsByCurrency: readonly ReportCurrencyTotals[];
  sections: ReportPreviewSectionView[];
}

export interface ReportExportAuthorView {
  id: string;
  displayName: string | null;
  email: string | null;
}

export interface ReportExportItemView {
  id: string;
  reportType: ReportType;
  format: ReportFormat;
  status: ReportExportStatus;
  filename: string;
  contentType: string;
  sizeBytes: number;
  rowCount: number;
  filters: ReportFilterInput;
  summary: ReportExportSummary;
  periodFrom: string | null;
  periodTo: string | null;
  year: number | null;
  regeneratedFromId: string | null;
  createdBy: ReportExportAuthorView | null;
  expiresAt: string;
  createdAt: string;
  canDownload: boolean;
  canRegenerate: boolean;
}

export interface ReportExportCreatedView extends ReportExportItemView {
  downloadUrl: string;
  downloadUrlExpiresAt: string;
}

export interface ReportExportDownloadView {
  exportId: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  downloadUrl: string;
  downloadUrlExpiresAt: string;
}

export interface ReportExportHistoryView {
  total: number;
  limit: number;
  offset: number;
  items: ReportExportItemView[];
}

export function toReportExportItemView(
  record: ReportExportRecord | ReportExportWithAuthorRecord,
  now: Date,
  authorFallback?: { displayName: string | null; email: string | null },
): ReportExportItemView {
  const effectiveStatus = resolveEffectiveExportStatus(record, now);
  const displayName =
    'createdByDisplayName' in record
      ? record.createdByDisplayName
      : (authorFallback?.displayName ?? null);
  const email =
    'createdByEmail' in record ? record.createdByEmail : (authorFallback?.email ?? null);

  return {
    id: record.id,
    reportType: record.reportType,
    format: record.format,
    status: effectiveStatus,
    filename: record.filename,
    contentType: record.contentType,
    sizeBytes: record.sizeBytes,
    rowCount: record.rowCount,
    filters: record.filters,
    summary: record.summary,
    periodFrom: record.periodFrom ? record.periodFrom.toISOString() : null,
    periodTo: record.periodTo ? record.periodTo.toISOString() : null,
    year: record.year,
    regeneratedFromId: record.regeneratedFromId,
    createdBy: record.createdBy ? { id: record.createdBy, displayName, email } : null,
    expiresAt: record.expiresAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
    canDownload: effectiveStatus === 'READY',
    canRegenerate: true,
  };
}
