import type { ReportType } from '../../../../shared/infrastructure/database/schema/index.js';
import type { ReportFilterInput } from '../../domain/entities/report-export.js';
import type { ReportPreviewView } from '../dto/report.dto.js';
import type { ReportDatasetBuilderService } from '../services/report-dataset-builder.service.js';
import type { ReportPolicyConfig } from './get-report-catalog.use-case.js';

const PREVIEW_SAMPLE_LIMIT = 10;

export interface PreviewReportInput {
  workspaceId: string;
  workspaceName: string;
  baseCurrency: string;
  timezone: string;
  reportType: ReportType;
  filters: ReportFilterInput;
}

export class PreviewReportUseCase {
  constructor(
    private readonly datasetBuilder: ReportDatasetBuilderService,
    private readonly policy: ReportPolicyConfig,
  ) {}

  async execute(input: PreviewReportInput): Promise<ReportPreviewView> {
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
      enforceRowLimit: false,
    });

    const { dataset, totalMatchingRows, exceedsRowLimit } = built;

    return {
      reportType: dataset.reportType,
      title: dataset.title,
      period: dataset.period
        ? {
            from: dataset.period.from.toISOString(),
            to: dataset.period.to.toISOString(),
            fromLocalDate: dataset.period.fromLocalDate,
            toLocalDate: dataset.period.toLocalDate,
            label: dataset.period.label,
          }
        : null,
      asOf: dataset.asOf ? dataset.asOf.toISOString() : null,
      year: dataset.year,
      appliedFilters: dataset.appliedFilters,
      rowCount: totalMatchingRows,
      maxRows: this.policy.maxRows,
      exceedsLimit: exceedsRowLimit,
      limitMessage: exceedsRowLimit
        ? `La consulta arroja ${totalMatchingRows} filas y supera el máximo permitido de ${this.policy.maxRows}. Reduce el rango o aplica más filtros antes de exportar.`
        : null,
      totalsByCurrency: dataset.totalsByCurrency,
      sections: dataset.sections.map((section) => ({
        key: section.key,
        title: section.title,
        rowCount: section.rows.length,
        columns: section.columns,
        sampleRows: section.rows.slice(0, PREVIEW_SAMPLE_LIMIT),
      })),
    };
  }
}
