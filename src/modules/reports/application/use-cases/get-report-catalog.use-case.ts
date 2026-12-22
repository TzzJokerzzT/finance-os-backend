import { REPORT_CATALOG } from '../../domain/catalog/report-catalog.js';
import type { ReportCatalogView } from '../dto/report.dto.js';

export interface ReportPolicyConfig {
  maxRows: number;
  maxRangeDays: number;
  retentionDays: number;
  presignedUrlTtlSeconds: number;
}

export class GetReportCatalogUseCase {
  constructor(private readonly policy: ReportPolicyConfig) {}

  execute(): ReportCatalogView {
    return {
      limits: {
        maxRows: this.policy.maxRows,
        maxRangeDays: this.policy.maxRangeDays,
        retentionDays: this.policy.retentionDays,
        presignedUrlTtlSeconds: this.policy.presignedUrlTtlSeconds,
      },
      reports: REPORT_CATALOG,
    };
  }
}
