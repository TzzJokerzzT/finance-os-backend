import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import {
  type PeriodPreset,
  PeriodResolverService,
} from '../../../../shared/domain/period-resolver.js';
import type { AccountType } from '../../../accounts/domain/entities/account.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import { NetWorthService } from '../../../ledger/domain/services/net-worth.service.js';
import { toNotificationView } from '../../../notifications/domain/entities/notification.js';
import type { AnalyticsRepository } from '../../domain/ports/analytics.repository.js';
import type {
  AnalyticsOverviewView,
  CurrencyKpiView,
  EmptyStateView,
} from '../dto/analytics.dto.js';

const LIQUID_ASSET_ACCOUNT_TYPES: ReadonlySet<AccountType> = new Set([
  'SAVINGS',
  'CHECKING',
  'CASH',
  'DIGITAL_WALLET',
]);

export interface GetAnalyticsOverviewInput {
  workspaceId: string;
  baseCurrency: string;
  timezone: string;
  preset?: PeriodPreset;
  from?: string;
  to?: string;
  currency?: string;
  recentLimit: number;
  alertsLimit: number;
}

export class GetAnalyticsOverviewUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly ledger: LedgerRepository,
    private readonly analytics: AnalyticsRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: GetAnalyticsOverviewInput): Promise<AnalyticsOverviewView> {
    const period = PeriodResolverService.resolve({
      preset: input.preset,
      from: input.from,
      to: input.to,
      timezone: input.timezone,
      now: this.clock.now(),
    });

    const allAccounts = await this.accounts.listAllForWorkspace(input.workspaceId);
    const scopedAccounts = input.currency
      ? allAccounts.filter((account) => account.currency === input.currency)
      : allAccounts;

    const ledgerSums = await this.ledger.getAccountJournalSums(input.workspaceId, period.to);
    const activeDebtByCurrency = await this.analytics.getActiveDebtPrincipalByCurrency({
      workspaceId: input.workspaceId,
      asOf: period.to,
      currency: input.currency,
    });
    const netWorthResult = NetWorthService.calculate(
      scopedAccounts,
      ledgerSums,
      period.to,
      activeDebtByCurrency,
    );

    const flowTotals = await this.analytics.getFlowTotalsByCurrency({
      workspaceId: input.workspaceId,
      from: period.from,
      to: period.to,
      currency: input.currency,
    });
    const accumulatedSavingsByCurrency = await this.analytics.getAccumulatedSavingsByCurrency({
      workspaceId: input.workspaceId,
      asOf: period.to,
      currency: input.currency,
    });
    const txCountInPeriod = await this.analytics.countPostedTransactionsInPeriod({
      workspaceId: input.workspaceId,
      from: period.from,
      to: period.to,
      currency: input.currency,
    });
    const recentTransactions = await this.analytics.getRecentTransactions({
      workspaceId: input.workspaceId,
      from: period.from,
      to: period.to,
      currency: input.currency,
      limit: input.recentLimit,
    });
    const alertsOverview = await this.analytics.getAlertsOverview({
      workspaceId: input.workspaceId,
      limit: input.alertsLimit,
    });

    const netWorthByCurrency = new Map(
      netWorthResult.byCurrency.map((summary) => [summary.currency, summary]),
    );
    const availableByCurrency = new Map<string, bigint>();
    for (const account of netWorthResult.accounts) {
      if (LIQUID_ASSET_ACCOUNT_TYPES.has(account.type)) {
        availableByCurrency.set(
          account.currency,
          (availableByCurrency.get(account.currency) ?? 0n) + account.balance,
        );
      }
    }
    const flowByCurrency = new Map(flowTotals.map((row) => [row.currency, row]));

    const currencies = Array.from(
      new Set([
        ...netWorthByCurrency.keys(),
        ...flowByCurrency.keys(),
        ...activeDebtByCurrency.keys(),
        ...accumulatedSavingsByCurrency.keys(),
      ]),
    ).sort((a, b) => a.localeCompare(b));

    const kpisByCurrency: CurrencyKpiView[] = currencies.map((currency) => {
      const nw = netWorthByCurrency.get(currency);
      const flow = flowByCurrency.get(currency);
      const totalAssets = nw?.totalAssets ?? 0n;
      const creditCardDebt = nw?.creditCardLiabilities ?? 0n;
      const activeDebtPrincipal = nw?.loanLiabilities ?? activeDebtByCurrency.get(currency) ?? 0n;
      const totalLiabilities = nw?.totalLiabilities ?? creditCardDebt + activeDebtPrincipal;
      const netWorth = nw?.netWorth ?? totalAssets - totalLiabilities;
      const availableBalance = availableByCurrency.get(currency) ?? 0n;
      const totalDebt = totalLiabilities;
      const income = flow?.income ?? 0n;
      const expenses = flow?.expenses ?? 0n;
      const netFlow = income - expenses;
      const accumulatedSavings = accumulatedSavingsByCurrency.get(currency) ?? 0n;

      return {
        currency,
        netWorth: bigintToSafeNumber(netWorth),
        totalAssets: bigintToSafeNumber(totalAssets),
        availableBalance: bigintToSafeNumber(availableBalance),
        totalLiabilities: bigintToSafeNumber(totalLiabilities),
        creditCardDebt: bigintToSafeNumber(creditCardDebt),
        activeDebtPrincipal: bigintToSafeNumber(activeDebtPrincipal),
        totalDebt: bigintToSafeNumber(totalDebt),
        income: bigintToSafeNumber(income),
        expenses: bigintToSafeNumber(expenses),
        netFlow: bigintToSafeNumber(netFlow),
        accumulatedSavings: bigintToSafeNumber(accumulatedSavings),
      };
    });

    const isEmpty =
      allAccounts.length === 0 && txCountInPeriod === 0 && activeDebtByCurrency.size === 0;
    const hasDataInPeriod = txCountInPeriod > 0;
    let emptyState: EmptyStateView | null = null;
    if (isEmpty) {
      emptyState = {
        code: 'NO_FINANCIAL_DATA',
        message: 'Aún no hay cuentas ni movimientos registrados en el espacio de trabajo.',
      };
    } else if (!hasDataInPeriod) {
      emptyState = {
        code: 'NO_DATA_IN_PERIOD',
        message: 'No se registraron movimientos en el periodo seleccionado.',
      };
    }

    return {
      period: PeriodResolverService.toView(period),
      baseCurrency: input.baseCurrency,
      isEmpty,
      hasDataInPeriod,
      emptyState,
      kpisByCurrency,
      recentTransactions: recentTransactions.map((tx) => ({
        id: tx.id,
        type: tx.type,
        accountId: tx.accountId,
        accountName: tx.accountName,
        categoryId: tx.categoryId,
        categoryName: tx.categoryName,
        amount: bigintToSafeNumber(tx.amount),
        currency: tx.currency,
        occurredAt: tx.occurredAt.toISOString(),
        description: tx.description,
      })),
      alerts: {
        unreadCount: alertsOverview.unreadCount,
        activeCount: alertsOverview.activeCount,
        items: alertsOverview.items.map(toNotificationView),
      },
    };
  }
}
