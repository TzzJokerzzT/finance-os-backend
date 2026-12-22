import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type {
  ReportExportStatus,
  ReportFormat,
  ReportType,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type { ReportsRepository } from '../../domain/ports/reports.repository.js';
import { type ReportExportHistoryView, toReportExportItemView } from '../dto/report.dto.js';

export interface ListReportExportsInput {
  workspaceId: string;
  reportType?: ReportType;
  format?: ReportFormat;
  status?: ReportExportStatus;
  limit: number;
  offset: number;
}

export class ListReportExportsUseCase {
  constructor(
    private readonly reports: ReportsRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: ListReportExportsInput): Promise<ReportExportHistoryView> {
    const now = this.clock.now();
    const { items, total } = await this.reports.listExports({
      workspaceId: input.workspaceId,
      reportType: input.reportType,
      format: input.format,
      status: input.status,
      now,
      limit: input.limit,
      offset: input.offset,
    });

    return {
      total,
      limit: input.limit,
      offset: input.offset,
      items: items.map((record) => toReportExportItemView(record, now)),
    };
  }
}
