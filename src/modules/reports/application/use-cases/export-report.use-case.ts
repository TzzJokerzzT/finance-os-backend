import type { AuditLogRepository } from '../../../../shared/application/ports/audit-log.port.js';
import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { IdGenerator } from '../../../../shared/application/ports/id-generator.port.js';
import {
  ObjectStorageNotConfiguredError,
  type ObjectStoragePort,
} from '../../../../shared/application/ports/object-storage.port.js';
import type {
  ReportFormat,
  ReportType,
} from '../../../../shared/infrastructure/database/schema/index.js';
import {
  buildDeterministicFilename,
  buildReportStorageKey,
} from '../../domain/catalog/report-catalog.js';
import type { ReportFilterInput } from '../../domain/entities/report-export.js';
import type { ReportGeneratorPort } from '../../domain/ports/report-generator.port.js';
import type { ReportsRepository } from '../../domain/ports/reports.repository.js';
import { formatDateInTimezone } from '../../domain/services/report-formatter.js';
import { type ReportExportCreatedView, toReportExportItemView } from '../dto/report.dto.js';
import type { ReportDatasetBuilderService } from '../services/report-dataset-builder.service.js';
import type { ReportPolicyConfig } from './get-report-catalog.use-case.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface ExportReportInput {
  workspaceId: string;
  workspaceName: string;
  baseCurrency: string;
  timezone: string;
  actorUserId: string;
  actorDisplayName: string;
  actorEmail: string;
  reportType: ReportType;
  format: ReportFormat;
  filters: ReportFilterInput;
  regeneratedFromId?: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}

export class ExportReportUseCase {
  constructor(
    private readonly datasetBuilder: ReportDatasetBuilderService,
    private readonly generator: ReportGeneratorPort,
    private readonly storage: ObjectStoragePort,
    private readonly reports: ReportsRepository,
    private readonly auditLogs: AuditLogRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly policy: ReportPolicyConfig,
  ) {}

  async execute(input: ExportReportInput): Promise<ReportExportCreatedView> {
    if (!this.storage.isConfigured()) {
      throw new ObjectStorageNotConfiguredError();
    }

    const built = await this.datasetBuilder.build({
      workspaceId: input.workspaceId,
      workspaceName: input.workspaceName,
      baseCurrency: input.baseCurrency,
      timezone: input.timezone,
      reportType: input.reportType,
      filters: input.filters,
      limits: {
        maxRows: this.policy.maxRows,
        maxRangeDays: this.policy.maxRangeDays,
      },
      enforceRowLimit: true,
    });

    const { dataset, canonicalFilters } = built;
    const artifact = await this.generator.generate(dataset, input.format);

    const exportId = this.ids.generate();
    const generatedAt = this.clock.now();
    const expiresAt = new Date(generatedAt.getTime() + this.policy.retentionDays * MS_PER_DAY);

    const filename = buildDeterministicFilename({
      reportType: input.reportType,
      format: input.format,
      generatedAt,
      timezone: input.timezone,
      year: dataset.year,
      fromLocalDate: dataset.period?.fromLocalDate ?? null,
      toLocalDate: dataset.period?.toLocalDate ?? null,
      asOfLocalDate: dataset.asOf ? formatDateInTimezone(dataset.asOf, input.timezone) : null,
    });

    const storageKey = buildReportStorageKey(input.workspaceId, exportId, input.format);

    const uploaded = await this.storage.putObject({
      key: storageKey,
      body: artifact.buffer,
      contentType: artifact.contentType,
      contentDisposition: `attachment; filename="${filename}"`,
      metadata: {
        workspace_id: input.workspaceId,
        export_id: exportId,
        report_type: input.reportType,
        format: input.format,
      },
    });

    const record = await this.reports.createExport({
      id: exportId,
      workspaceId: input.workspaceId,
      createdBy: input.actorUserId,
      reportType: input.reportType,
      format: input.format,
      status: 'READY',
      filename,
      storageKey: uploaded.key,
      contentType: artifact.contentType,
      sizeBytes: uploaded.sizeBytes,
      rowCount: dataset.rowCount,
      filters: canonicalFilters,
      summary: {
        rowCount: dataset.rowCount,
        totalsByCurrency: [...dataset.totalsByCurrency],
      },
      periodFrom: dataset.period?.from ?? null,
      periodTo: dataset.period?.to ?? null,
      year: dataset.year,
      regeneratedFromId: input.regeneratedFromId ?? null,
      expiresAt,
    });

    const presigned = await this.storage.getPresignedDownloadUrl({
      key: record.storageKey,
      filename: record.filename,
      contentType: record.contentType,
      expiresInSeconds: this.policy.presignedUrlTtlSeconds,
    });

    await this.auditLogs.recordEvent({
      actorUserId: input.actorUserId,
      workspaceId: input.workspaceId,
      action: input.regeneratedFromId ? 'reports:regenerate' : 'reports:export',
      resource: `report:${record.reportType}:${record.format}:${record.id}`,
      reason: `Exportado ${record.filename} (${record.rowCount} filas, ${record.sizeBytes} bytes)`,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });

    const itemView = toReportExportItemView(record, generatedAt, {
      displayName: input.actorDisplayName,
      email: input.actorEmail,
    });

    return {
      ...itemView,
      downloadUrl: presigned.url,
      downloadUrlExpiresAt: presigned.expiresAt.toISOString(),
    };
  }
}
