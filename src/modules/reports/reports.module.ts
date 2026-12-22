import { Module } from '@nestjs/common';
import {
  AUDIT_LOG_REPOSITORY,
  type AuditLogRepository,
} from '../../shared/application/ports/audit-log.port.js';
import { CLOCK, type Clock } from '../../shared/application/ports/clock.port.js';
import {
  ID_GENERATOR,
  type IdGenerator,
} from '../../shared/application/ports/id-generator.port.js';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../shared/application/ports/object-storage.port.js';
import { SystemClock } from '../../shared/infrastructure/clock/system-clock.js';
import { AppConfig } from '../../shared/infrastructure/config/app-config.js';
import { CryptoIdGenerator } from '../../shared/infrastructure/ids/crypto-id-generator.js';
import { AccountsModule } from '../accounts/accounts.module.js';
import {
  ACCOUNT_REPOSITORY,
  type AccountRepository,
} from '../accounts/domain/ports/account.repository.js';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import {
  ANALYTICS_REPOSITORY,
  type AnalyticsRepository,
} from '../analytics/domain/ports/analytics.repository.js';
import { DebtsModule } from '../debts/debts.module.js';
import { DEBT_REPOSITORY, type DebtRepository } from '../debts/domain/ports/debt.repository.js';
import {
  LEDGER_REPOSITORY,
  type LedgerRepository,
} from '../ledger/domain/ports/ledger.repository.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import {
  SAVINGS_GOAL_REPOSITORY,
  type SavingsGoalRepository,
} from '../savings-goals/domain/ports/savings-goal.repository.js';
import { SavingsGoalsModule } from '../savings-goals/savings-goals.module.js';
import { ReportDatasetBuilderService } from './application/services/report-dataset-builder.service.js';
import { DownloadReportExportUseCase } from './application/use-cases/download-report-export.use-case.js';
import { ExportReportUseCase } from './application/use-cases/export-report.use-case.js';
import { GetReportCatalogUseCase } from './application/use-cases/get-report-catalog.use-case.js';
import { ListReportExportsUseCase } from './application/use-cases/list-report-exports.use-case.js';
import { PreviewReportUseCase } from './application/use-cases/preview-report.use-case.js';
import { RegenerateReportExportUseCase } from './application/use-cases/regenerate-report-export.use-case.js';
import {
  REPORT_GENERATOR_PORT,
  type ReportGeneratorPort,
} from './domain/ports/report-generator.port.js';
import { REPORTS_REPOSITORY, type ReportsRepository } from './domain/ports/reports.repository.js';
import { CompositeReportGenerator } from './infrastructure/generators/composite-report.generator.js';
import { DrizzleReportsRepository } from './infrastructure/persistence/drizzle-reports.repository.js';
import { ReportsController } from './presentation/http/reports.controller.js';

@Module({
  imports: [AccountsModule, LedgerModule, AnalyticsModule, DebtsModule, SavingsGoalsModule],
  controllers: [ReportsController],
  providers: [
    { provide: REPORTS_REPOSITORY, useClass: DrizzleReportsRepository },
    { provide: REPORT_GENERATOR_PORT, useClass: CompositeReportGenerator },
    { provide: CLOCK, useClass: SystemClock },
    { provide: ID_GENERATOR, useClass: CryptoIdGenerator },
    {
      provide: ReportDatasetBuilderService,
      inject: [
        REPORTS_REPOSITORY,
        ACCOUNT_REPOSITORY,
        LEDGER_REPOSITORY,
        ANALYTICS_REPOSITORY,
        DEBT_REPOSITORY,
        SAVINGS_GOAL_REPOSITORY,
        CLOCK,
      ],
      useFactory: (
        reports: ReportsRepository,
        accounts: AccountRepository,
        ledger: LedgerRepository,
        analytics: AnalyticsRepository,
        debts: DebtRepository,
        savingsGoals: SavingsGoalRepository,
        clock: Clock,
      ): ReportDatasetBuilderService =>
        new ReportDatasetBuilderService(
          reports,
          accounts,
          ledger,
          analytics,
          debts,
          savingsGoals,
          clock,
        ),
    },
    {
      provide: GetReportCatalogUseCase,
      inject: [AppConfig],
      useFactory: (config: AppConfig): GetReportCatalogUseCase =>
        new GetReportCatalogUseCase(config.reports),
    },
    {
      provide: PreviewReportUseCase,
      inject: [ReportDatasetBuilderService, AppConfig],
      useFactory: (
        datasetBuilder: ReportDatasetBuilderService,
        config: AppConfig,
      ): PreviewReportUseCase => new PreviewReportUseCase(datasetBuilder, config.reports),
    },
    {
      provide: ExportReportUseCase,
      inject: [
        ReportDatasetBuilderService,
        REPORT_GENERATOR_PORT,
        OBJECT_STORAGE_PORT,
        REPORTS_REPOSITORY,
        AUDIT_LOG_REPOSITORY,
        ID_GENERATOR,
        CLOCK,
        AppConfig,
      ],
      useFactory: (
        datasetBuilder: ReportDatasetBuilderService,
        generator: ReportGeneratorPort,
        storage: ObjectStoragePort,
        reports: ReportsRepository,
        auditLogs: AuditLogRepository,
        ids: IdGenerator,
        clock: Clock,
        config: AppConfig,
      ): ExportReportUseCase =>
        new ExportReportUseCase(
          datasetBuilder,
          generator,
          storage,
          reports,
          auditLogs,
          ids,
          clock,
          config.reports,
        ),
    },
    {
      provide: ListReportExportsUseCase,
      inject: [REPORTS_REPOSITORY, CLOCK],
      useFactory: (reports: ReportsRepository, clock: Clock): ListReportExportsUseCase =>
        new ListReportExportsUseCase(reports, clock),
    },
    {
      provide: DownloadReportExportUseCase,
      inject: [REPORTS_REPOSITORY, OBJECT_STORAGE_PORT, CLOCK, AppConfig],
      useFactory: (
        reports: ReportsRepository,
        storage: ObjectStoragePort,
        clock: Clock,
        config: AppConfig,
      ): DownloadReportExportUseCase =>
        new DownloadReportExportUseCase(reports, storage, clock, config.reports),
    },
    {
      provide: RegenerateReportExportUseCase,
      inject: [REPORTS_REPOSITORY, ExportReportUseCase],
      useFactory: (
        reports: ReportsRepository,
        exportReport: ExportReportUseCase,
      ): RegenerateReportExportUseCase => new RegenerateReportExportUseCase(reports, exportReport),
    },
  ],
  exports: [REPORTS_REPOSITORY],
})
export class ReportsModule {}
