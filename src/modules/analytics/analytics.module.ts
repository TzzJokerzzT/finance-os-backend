import { Module } from '@nestjs/common';
import { CLOCK, type Clock } from '../../shared/application/ports/clock.port.js';
import { SystemClock } from '../../shared/infrastructure/clock/system-clock.js';
import { AccountsModule } from '../accounts/accounts.module.js';
import {
  ACCOUNT_REPOSITORY,
  type AccountRepository,
} from '../accounts/domain/ports/account.repository.js';
import {
  LEDGER_REPOSITORY,
  type LedgerRepository,
} from '../ledger/domain/ports/ledger.repository.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { ComparePeriodsUseCase } from './application/use-cases/compare-periods.use-case.js';
import { GetAnalyticsOverviewUseCase } from './application/use-cases/get-analytics-overview.use-case.js';
import { GetCategoryDistributionUseCase } from './application/use-cases/get-category-distribution.use-case.js';
import { GetMonthlyFlowSeriesUseCase } from './application/use-cases/get-monthly-flow-series.use-case.js';
import { GetNetWorthEvolutionUseCase } from './application/use-cases/get-net-worth-evolution.use-case.js';
import { GetSavingsProgressUseCase } from './application/use-cases/get-savings-progress.use-case.js';
import { GetSpendingAnomaliesUseCase } from './application/use-cases/get-spending-anomalies.use-case.js';
import {
  ANALYTICS_REPOSITORY,
  type AnalyticsRepository,
} from './domain/ports/analytics.repository.js';
import { DrizzleAnalyticsRepository } from './infrastructure/persistence/drizzle-analytics.repository.js';
import { AnalyticsController } from './presentation/http/analytics.controller.js';

@Module({
  imports: [AccountsModule, LedgerModule],
  controllers: [AnalyticsController],
  providers: [
    { provide: ANALYTICS_REPOSITORY, useClass: DrizzleAnalyticsRepository },
    { provide: CLOCK, useClass: SystemClock },
    {
      provide: GetAnalyticsOverviewUseCase,
      inject: [ACCOUNT_REPOSITORY, LEDGER_REPOSITORY, ANALYTICS_REPOSITORY, CLOCK],
      useFactory: (
        accounts: AccountRepository,
        ledger: LedgerRepository,
        analytics: AnalyticsRepository,
        clock: Clock,
      ): GetAnalyticsOverviewUseCase =>
        new GetAnalyticsOverviewUseCase(accounts, ledger, analytics, clock),
    },
    {
      provide: GetMonthlyFlowSeriesUseCase,
      inject: [ANALYTICS_REPOSITORY, CLOCK],
      useFactory: (analytics: AnalyticsRepository, clock: Clock): GetMonthlyFlowSeriesUseCase =>
        new GetMonthlyFlowSeriesUseCase(analytics, clock),
    },
    {
      provide: GetCategoryDistributionUseCase,
      inject: [ANALYTICS_REPOSITORY, CLOCK],
      useFactory: (analytics: AnalyticsRepository, clock: Clock): GetCategoryDistributionUseCase =>
        new GetCategoryDistributionUseCase(analytics, clock),
    },
    {
      provide: GetNetWorthEvolutionUseCase,
      inject: [ACCOUNT_REPOSITORY, LEDGER_REPOSITORY, ANALYTICS_REPOSITORY, CLOCK],
      useFactory: (
        accounts: AccountRepository,
        ledger: LedgerRepository,
        analytics: AnalyticsRepository,
        clock: Clock,
      ): GetNetWorthEvolutionUseCase =>
        new GetNetWorthEvolutionUseCase(accounts, ledger, analytics, clock),
    },
    {
      provide: GetSavingsProgressUseCase,
      inject: [ANALYTICS_REPOSITORY, CLOCK],
      useFactory: (analytics: AnalyticsRepository, clock: Clock): GetSavingsProgressUseCase =>
        new GetSavingsProgressUseCase(analytics, clock),
    },
    {
      provide: ComparePeriodsUseCase,
      inject: [ACCOUNT_REPOSITORY, LEDGER_REPOSITORY, ANALYTICS_REPOSITORY, CLOCK],
      useFactory: (
        accounts: AccountRepository,
        ledger: LedgerRepository,
        analytics: AnalyticsRepository,
        clock: Clock,
      ): ComparePeriodsUseCase => new ComparePeriodsUseCase(accounts, ledger, analytics, clock),
    },
    {
      provide: GetSpendingAnomaliesUseCase,
      inject: [ANALYTICS_REPOSITORY, CLOCK],
      useFactory: (analytics: AnalyticsRepository, clock: Clock): GetSpendingAnomaliesUseCase =>
        new GetSpendingAnomaliesUseCase(analytics, clock),
    },
  ],
  exports: [ANALYTICS_REPOSITORY],
})
export class AnalyticsModule {}
