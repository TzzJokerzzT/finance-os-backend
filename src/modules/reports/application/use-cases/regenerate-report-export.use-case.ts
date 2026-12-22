import { ReportExportNotFoundError } from '../../domain/errors/report.errors.js';
import type { ReportsRepository } from '../../domain/ports/reports.repository.js';
import type { ReportExportCreatedView } from '../dto/report.dto.js';
import type { ExportReportUseCase } from './export-report.use-case.js';

export interface RegenerateReportExportInput {
  workspaceId: string;
  workspaceName: string;
  baseCurrency: string;
  timezone: string;
  exportId: string;
  actorUserId: string;
  actorDisplayName: string;
  actorEmail: string;
  ipAddress: string | null;
  userAgent: string | null;
}

/**
 * Re-genera un reporte a partir de los filtros guardados en un registro histórico (por ejemplo
 * uno expirado a los 90 días), produciendo una nueva foto sobre los datos actuales del libro.
 */
export class RegenerateReportExportUseCase {
  constructor(
    private readonly reports: ReportsRepository,
    private readonly exportReport: ExportReportUseCase,
  ) {}

  async execute(input: RegenerateReportExportInput): Promise<ReportExportCreatedView> {
    const existing = await this.reports.findExportById(input.workspaceId, input.exportId);
    if (!existing) {
      throw new ReportExportNotFoundError();
    }

    return this.exportReport.execute({
      workspaceId: input.workspaceId,
      workspaceName: input.workspaceName,
      baseCurrency: input.baseCurrency,
      timezone: input.timezone,
      actorUserId: input.actorUserId,
      actorDisplayName: input.actorDisplayName,
      actorEmail: input.actorEmail,
      reportType: existing.reportType,
      format: existing.format,
      filters: existing.filters,
      regeneratedFromId: existing.id,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });
  }
}
