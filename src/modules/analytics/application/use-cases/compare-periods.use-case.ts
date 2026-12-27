import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import {
  type PeriodPreset,
  PeriodResolverService,
} from '../../../../shared/domain/period-resolver.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import { NetWorthService } from '../../../ledger/domain/services/net-worth.service.js';
import type {
  AnalyticsRepository,
  CurrencyFlowTotalsRow,
} from '../../domain/ports/analytics.repository.js';
import {
  type ComparisonMode,
  type CurrencyFlowSnapshot,
  PeriodComparisonService,
} from '../../domain/services/period-comparison.service.js';
import { type PeriodComparisonView, toMetricDeltaView } from '../dto/analytics.dto.js';

export interface ComparePeriodsInput {
  workspaceId: string;
  timezone: string;
  preset?: PeriodPreset;
  from?: string;
  to?: string;
  mode: ComparisonMode;
  currency?: string;
}

function buildCurrencySnapshots(
  flows: readonly CurrencyFlowTotalsRow[],
  netWorthByCurrency: ReadonlyMap<string, bigint>,
): CurrencyFlowSnapshot[] {
  const flowMap = new Map(flows.map((row) => [row.currency, row]));
  const currencies = Array.from(new Set([...flowMap.keys(), ...netWorthByCurrency.keys()])).sort(
    (a, b) => a.localeCompare(b),
  );

  return currencies.map((currency) => {
    const flow = flowMap.get(currency);
    const income = flow?.income ?? 0n;
    const expenses = flow?.expenses ?? 0n;
    return {
      currency,
      income,
      expenses,
      netFlow: income - expenses,
      netWorthEnd: netWorthByCurrency.get(currency) ?? 0n,
    };
  });
}

export class ComparePeriodsUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly ledger: LedgerRepository,
    private readonly analytics: AnalyticsRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: ComparePeriodsInput): Promise<PeriodComparisonView> {
    const currentPeriod = PeriodResolverService.resolve({
      preset: input.preset,
      from: input.from,
      to: input.to,
      timezone: input.timezone,
      now: this.clock.now(),
    });
    const previousPeriod = PeriodComparisonService.resolvePreviousPeriod(currentPeriod, input.mode);

    const allAccounts = await this.accounts.listAllForWorkspace(input.workspaceId);
    const scopedAccounts = input.currency
      ? allAccounts.filter((account) => account.currency === input.currency)
      : allAccounts;

    const currentLedgerSums = await this.ledger.getAccountJournalSums(
      input.workspaceId,
      currentPeriod.to,
    );
    const previousLedgerSums = await this.ledger.getAccountJournalSums(
      input.workspaceId,
      previousPeriod.to,
    );

    const currentDebtPrincipal = await this.analytics.getActiveDebtPrincipalByCurrency({
      workspaceId: input.workspaceId,
      asOf: currentPeriod.to,
      currency: input.currency,
    });
    const previousDebtPrincipal = await this.analytics.getActiveDebtPrincipalByCurrency({
      workspaceId: input.workspaceId,
      asOf: previousPeriod.to,
      currency: input.currency,
    });

    const currentNetWorth = NetWorthService.calculate(
      scopedAccounts,
      currentLedgerSums,
      currentPeriod.to,
      currentDebtPrincipal,
    );
    const previousNetWorth = NetWorthService.calculate(
      scopedAccounts,
      previousLedgerSums,
      previousPeriod.to,
      previousDebtPrincipal,
    );

    const currentFlows = await this.analytics.getFlowTotalsByCurrency({
      workspaceId: input.workspaceId,
      from: currentPeriod.from,
      to: currentPeriod.to,
      currency: input.currency,
    });
    const previousFlows = await this.analytics.getFlowTotalsByCurrency({
      workspaceId: input.workspaceId,
      from: previousPeriod.from,
      to: previousPeriod.to,
      currency: input.currency,
    });

    const currentCategories = await this.analytics.getCategoryBreakdown({
      workspaceId: input.workspaceId,
      from: currentPeriod.from,
      to: currentPeriod.to,
      type: 'EXPENSE',
      currency: input.currency,
    });
    const previousCategories = await this.analytics.getCategoryBreakdown({
      workspaceId: input.workspaceId,
      from: previousPeriod.from,
      to: previousPeriod.to,
      type: 'EXPENSE',
      currency: input.currency,
    });

    const currentSnapshots = buildCurrencySnapshots(
      currentFlows,
      new Map(currentNetWorth.byCurrency.map((s) => [s.currency, s.netWorth])),
    );
    const previousSnapshots = buildCurrencySnapshots(
      previousFlows,
      new Map(previousNetWorth.byCurrency.map((s) => [s.currency, s.netWorth])),
    );

    const byCurrency = PeriodComparisonService.compareFlowsByCurrency(
      currentSnapshots,
      previousSnapshots,
    ).map((item) => ({
      currency: item.currency,
      income: toMetricDeltaView(item.income),
      expenses: toMetricDeltaView(item.expenses),
      netFlow: toMetricDeltaView(item.netFlow),
      netWorthEnd: toMetricDeltaView(item.netWorthEnd),
    }));

    const byCategory = PeriodComparisonService.compareCategories(
      currentCategories.map((c) => ({
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        currency: c.currency,
        totalAmount: c.amount,
      })),
      previousCategories.map((c) => ({
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        currency: c.currency,
        totalAmount: c.amount,
      })),
    ).map((item) => ({
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      currency: item.currency,
      delta: toMetricDeltaView(item.delta),
    }));

    return {
      mode: input.mode,
      currentPeriod: PeriodResolverService.toView(currentPeriod),
      previousPeriod: PeriodResolverService.toView(previousPeriod),
      byCurrency,
      byCategory,
    };
  }
}
