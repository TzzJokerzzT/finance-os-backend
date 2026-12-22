import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import {
  ObjectStorageNotConfiguredError,
  type ObjectStoragePort,
} from '../../../../shared/application/ports/object-storage.port.js';
import { resolveEffectiveExportStatus } from '../../domain/entities/report-export.js';
import {
  ReportExportExpiredError,
  ReportExportNotFoundError,
} from '../../domain/errors/report.errors.js';
import type { ReportsRepository } from '../../domain/ports/reports.repository.js';
import type { ReportExportDownloadView } from '../dto/report.dto.js';
import type { ReportPolicyConfig } from './get-report-catalog.use-case.js';

export class DownloadReportExportUseCase {
  constructor(
    private readonly reports: ReportsRepository,
    private readonly storage: ObjectStoragePort,
    private readonly clock: Clock,
    private readonly policy: ReportPolicyConfig,
  ) {}

  async execute(input: {
    workspaceId: string;
    exportId: string;
  }): Promise<ReportExportDownloadView> {
    const record = await this.reports.findExportById(input.workspaceId, input.exportId);
    if (!record) {
      throw new ReportExportNotFoundError();
    }

    const now = this.clock.now();
    const effectiveStatus = resolveEffectiveExportStatus(record, now);

    if (effectiveStatus === 'EXPIRED') {
      if (record.status === 'READY') {
        await this.reports.markExportExpired(input.workspaceId, record.id);
      }
      throw new ReportExportExpiredError();
    }

    if (effectiveStatus !== 'READY') {
      throw new ReportExportExpiredError(
        'La exportación no está disponible para descarga. Genera una nueva copia.',
      );
    }

    if (!this.storage.isConfigured()) {
      throw new ObjectStorageNotConfiguredError();
    }

    const head = await this.storage.headObject(record.storageKey);
    if (!head.exists) {
      await this.reports.markExportExpired(input.workspaceId, record.id);
      throw new ReportExportExpiredError();
    }

    const presigned = await this.storage.getPresignedDownloadUrl({
      key: record.storageKey,
      filename: record.filename,
      contentType: record.contentType,
      expiresInSeconds: this.policy.presignedUrlTtlSeconds,
    });

    return {
      exportId: record.id,
      filename: record.filename,
      contentType: record.contentType,
      sizeBytes: record.sizeBytes,
      downloadUrl: presigned.url,
      downloadUrlExpiresAt: presigned.expiresAt.toISOString(),
    };
  }
}
