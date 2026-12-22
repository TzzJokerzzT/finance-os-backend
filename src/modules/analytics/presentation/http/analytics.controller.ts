import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Authorize } from '../../../../shared/authz/presentation/authorize.decorator.js';
import { CurrentWorkspace } from '../../../../shared/authz/presentation/current-workspace.decorator.js';
import type { WorkspaceMembership } from '../../../../shared/authz/require-workspace.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import type {
  AnalyticsOverviewView,
  AnomaliesReportView,
  CategoryDistributionSeriesView,
  MonthlyFlowSeriesView,
  NetWorthEvolutionSeriesView,
  PeriodComparisonView,
  SavingsProgressSeriesView,
} from '../../application/dto/analytics.dto.js';
import { ComparePeriodsUseCase } from '../../application/use-cases/compare-periods.use-case.js';
import { GetAnalyticsOverviewUseCase } from '../../application/use-cases/get-analytics-overview.use-case.js';
import { GetCategoryDistributionUseCase } from '../../application/use-cases/get-category-distribution.use-case.js';
import { GetMonthlyFlowSeriesUseCase } from '../../application/use-cases/get-monthly-flow-series.use-case.js';
import { GetNetWorthEvolutionUseCase } from '../../application/use-cases/get-net-worth-evolution.use-case.js';
import { GetSavingsProgressUseCase } from '../../application/use-cases/get-savings-progress.use-case.js';
import { GetSpendingAnomaliesUseCase } from '../../application/use-cases/get-spending-anomalies.use-case.js';
import { ANALYTICS_MESSAGES } from './analytics.messages.js';
import {
  type AnalyticsOverviewQuery,
  type AnomaliesQuery,
  analyticsOverviewQuerySchema,
  anomaliesQuerySchema,
  type CategoryDistributionQuery,
  type ComparePeriodsQuery,
  categoryDistributionQuerySchema,
  comparePeriodsQuerySchema,
  type MonthlyFlowQuery,
  monthlyFlowQuerySchema,
  type NetWorthEvolutionQuery,
  netWorthEvolutionQuerySchema,
  type SavingsProgressQuery,
  savingsProgressQuerySchema,
} from './analytics.request-schemas.js';
import {
  ApiAnalyticsOverviewDocs,
  ApiCategoryDistributionDocs,
  ApiComparePeriodsDocs,
  ApiMonthlyFlowSeriesDocs,
  ApiNetWorthEvolutionDocs,
  ApiSavingsProgressDocs,
  ApiSpendingAnomaliesDocs,
} from './analytics.swagger.js';

@ApiTags('Analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(
    @Inject(GetAnalyticsOverviewUseCase) private readonly overview: GetAnalyticsOverviewUseCase,
    @Inject(GetMonthlyFlowSeriesUseCase) private readonly monthlyFlow: GetMonthlyFlowSeriesUseCase,
    @Inject(GetCategoryDistributionUseCase)
    private readonly categoryDistribution: GetCategoryDistributionUseCase,
    @Inject(GetNetWorthEvolutionUseCase)
    private readonly netWorthEvolution: GetNetWorthEvolutionUseCase,
    @Inject(GetSavingsProgressUseCase)
    private readonly savingsProgress: GetSavingsProgressUseCase,
    @Inject(ComparePeriodsUseCase) private readonly comparePeriods: ComparePeriodsUseCase,
    @Inject(GetSpendingAnomaliesUseCase)
    private readonly spendingAnomalies: GetSpendingAnomaliesUseCase,
  ) {}

  @Get('overview')
  @Authorize({ permission: 'analytics:read', resource: 'analytics' })
  @ApiAnalyticsOverviewDocs()
  @ResponseMessage(ANALYTICS_MESSAGES.overview)
  async getOverview(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(analyticsOverviewQuerySchema)) query: AnalyticsOverviewQuery,
  ): Promise<AnalyticsOverviewView> {
    return this.overview.execute({
      workspaceId: workspace.workspaceId,
      baseCurrency: workspace.baseCurrency,
      timezone: workspace.timezone,
      ...query,
    });
  }

  @Get('series/monthly-flow')
  @Authorize({ permission: 'analytics:read', resource: 'analytics' })
  @ApiMonthlyFlowSeriesDocs()
  @ResponseMessage(ANALYTICS_MESSAGES.monthlyFlow)
  async getMonthlyFlow(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(monthlyFlowQuerySchema)) query: MonthlyFlowQuery,
  ): Promise<MonthlyFlowSeriesView> {
    return this.monthlyFlow.execute({
      workspaceId: workspace.workspaceId,
      timezone: workspace.timezone,
      ...query,
    });
  }

  @Get('series/category-distribution')
  @Authorize({ permission: 'analytics:read', resource: 'analytics' })
  @ApiCategoryDistributionDocs()
  @ResponseMessage(ANALYTICS_MESSAGES.categoryDistribution)
  async getCategoryDistribution(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(categoryDistributionQuerySchema))
    query: CategoryDistributionQuery,
  ): Promise<CategoryDistributionSeriesView> {
    return this.categoryDistribution.execute({
      workspaceId: workspace.workspaceId,
      timezone: workspace.timezone,
      ...query,
    });
  }

  @Get('series/net-worth-evolution')
  @Authorize({ permission: 'analytics:read', resource: 'analytics' })
  @ApiNetWorthEvolutionDocs()
  @ResponseMessage(ANALYTICS_MESSAGES.netWorthEvolution)
  async getNetWorthEvolution(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(netWorthEvolutionQuerySchema)) query: NetWorthEvolutionQuery,
  ): Promise<NetWorthEvolutionSeriesView> {
    return this.netWorthEvolution.execute({
      workspaceId: workspace.workspaceId,
      timezone: workspace.timezone,
      ...query,
    });
  }

  @Get('series/savings-progress')
  @Authorize({ permission: 'analytics:read', resource: 'analytics' })
  @ApiSavingsProgressDocs()
  @ResponseMessage(ANALYTICS_MESSAGES.savingsProgress)
  async getSavingsProgress(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(savingsProgressQuerySchema)) query: SavingsProgressQuery,
  ): Promise<SavingsProgressSeriesView> {
    return this.savingsProgress.execute({
      workspaceId: workspace.workspaceId,
      timezone: workspace.timezone,
      ...query,
    });
  }

  @Get('compare')
  @Authorize({ permission: 'analytics:read', resource: 'analytics' })
  @ApiComparePeriodsDocs()
  @ResponseMessage(ANALYTICS_MESSAGES.compare)
  async compare(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(comparePeriodsQuerySchema)) query: ComparePeriodsQuery,
  ): Promise<PeriodComparisonView> {
    return this.comparePeriods.execute({
      workspaceId: workspace.workspaceId,
      timezone: workspace.timezone,
      ...query,
    });
  }

  @Get('anomalies')
  @Authorize({ permission: 'analytics:read', resource: 'analytics' })
  @ApiSpendingAnomaliesDocs()
  @ResponseMessage(ANALYTICS_MESSAGES.anomalies)
  async getAnomalies(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(anomaliesQuerySchema)) query: AnomaliesQuery,
  ): Promise<AnomaliesReportView> {
    return this.spendingAnomalies.execute({
      workspaceId: workspace.workspaceId,
      timezone: workspace.timezone,
      ...query,
    });
  }
}
