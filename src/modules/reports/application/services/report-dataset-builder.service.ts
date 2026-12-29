import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import {
  PeriodResolverService,
  type ResolvedPeriod,
} from '../../../../shared/domain/period-resolver.js';
import {
  daysInMonth,
  endOfLocalDay,
  formatLocalDate,
  getZonedParts,
  startOfLocalDay,
} from '../../../../shared/domain/zoned-date.js';
import type {
  ReportType,
  TransactionType,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type { AccountType } from '../../../accounts/domain/entities/account.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { AnalyticsRepository } from '../../../analytics/domain/ports/analytics.repository.js';
import { DebtNotFoundError } from '../../../debts/domain/errors/debt.errors.js';
import type { DebtRepository } from '../../../debts/domain/ports/debt.repository.js';
import { AmortizationCalculator } from '../../../debts/domain/services/amortization.calculator.js';
import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import {
  deriveDebtPrincipalByCurrency,
  type LedgerAccountSum,
  NetWorthService,
} from '../../../ledger/domain/services/net-worth.service.js';
import type { SavingsGoalRepository } from '../../../savings-goals/domain/ports/savings-goal.repository.js';
import { SavingsGoalProgressService } from '../../../savings-goals/domain/services/savings-goal-progress.service.js';
import { getCatalogEntry, type ReportFilterKey } from '../../domain/catalog/report-catalog.js';
import type {
  ReportCurrencyTotals,
  ReportFilterInput,
} from '../../domain/entities/report-export.js';
import {
  ReportFutureYearNotAllowedError,
  ReportInvalidFiltersError,
  ReportNotFoundError,
  ReportRangeLimitExceededError,
  ReportRowLimitExceededError,
} from '../../domain/errors/report.errors.js';
import type {
  ReportAppliedFilter,
  ReportColumnDefinition,
  ReportDataset,
  ReportRow,
} from '../../domain/models/report-dataset.js';
import type { ReportsRepository } from '../../domain/ports/reports.repository.js';
import { formatDateInTimezone } from '../../domain/services/report-formatter.js';

const LIQUID_ASSET_ACCOUNT_TYPES: ReadonlySet<AccountType> = new Set([
  'SAVINGS',
  'CHECKING',
  'CASH',
  'DIGITAL_WALLET',
]);

const TX_TYPE_LABELS: Record<TransactionType, string> = {
  INCOME: 'Ingreso',
  EXPENSE: 'Gasto',
  TRANSFER: 'Transferencia',
  ADJUSTMENT: 'Ajuste',
  CREDIT_CARD_PURCHASE: 'Compra tarjeta',
  CREDIT_CARD_PAYMENT: 'Pago tarjeta',
  DEBT_PAYMENT: 'Pago deuda',
  GOAL_ALLOCATION: 'Aporte meta',
  REVERSAL: 'Reversión',
};

export interface BuildReportDatasetInput {
  workspaceId: string;
  workspaceName: string;
  baseCurrency: string;
  timezone: string;
  reportType: ReportType;
  filters: ReportFilterInput;
  limits: {
    maxRows: number;
    maxRangeDays: number;
  };
  /** Cuando es true (exportación), superar `maxRows` lanza 422. En preview se informa en el DTO. */
  enforceRowLimit: boolean;
}

export interface BuiltReportDataset {
  dataset: ReportDataset;
  canonicalFilters: ReportFilterInput;
  totalMatchingRows: number;
  exceedsRowLimit: boolean;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function sharePercent(part: bigint, total: bigint): number {
  if (total <= 0n || part <= 0n) {
    return 0;
  }
  const bps = (part * 10_000n) / total;
  return Number(bps) / 100;
}

function parseOptionalAsOf(raw: string | undefined, timezone: string, now: Date): Date {
  if (!raw) {
    return now;
  }
  const trimmed = raw.trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
      throw new ReportInvalidFiltersError(`La fecha de corte '${raw}' no es válida.`);
    }
    return endOfLocalDay(year, month, day, timezone);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new ReportInvalidFiltersError(`La fecha de corte '${raw}' no es válida.`);
  }
  return parsed;
}

/**
 * Construye el `ReportDataset` único para los 8 tipos de reporte, reutilizando las fuentes
 * de verdad del dominio (analítica, libro contable, amortización, metas y zona horaria).
 */
export class ReportDatasetBuilderService {
  constructor(
    private readonly reports: ReportsRepository,
    private readonly accounts: AccountRepository,
    private readonly ledger: LedgerRepository,
    private readonly analytics: AnalyticsRepository,
    private readonly debts: DebtRepository,
    private readonly savingsGoals: SavingsGoalRepository,
    private readonly clock: Clock,
  ) {}

  async build(input: BuildReportDatasetInput): Promise<BuiltReportDataset> {
    const entry = getCatalogEntry(input.reportType);
    if (!entry) {
      throw new ReportNotFoundError();
    }

    this.validateAllowedFilters(entry.allowedFilters, input.filters);

    const now = this.clock.now();
    const normalizedFilters = this.normalizeFilters(input.filters);

    switch (input.reportType) {
      case 'TRANSACTIONS':
        return this.buildTransactionsReport(input, normalizedFilters, now);
      case 'INCOME_EXPENSES':
        return this.buildIncomeExpensesReport(input, normalizedFilters, now);
      case 'BALANCES':
        return this.buildBalancesReport(input, normalizedFilters, now);
      case 'FINANCIAL_SUMMARY':
        return this.buildFinancialSummaryReport(input, normalizedFilters, now);
      case 'DEBTS':
        return this.buildDebtsReport(input, normalizedFilters, now);
      case 'DEBT_AMORTIZATION':
        return this.buildDebtAmortizationReport(input, normalizedFilters, now);
      case 'SAVINGS_GOALS':
        return this.buildSavingsGoalsReport(input, normalizedFilters, now);
      case 'ANNUAL_CONSOLIDATED':
        return this.buildAnnualConsolidatedReport(input, normalizedFilters, now);
    }
  }

  private validateAllowedFilters(
    allowed: readonly ReportFilterKey[],
    filters: ReportFilterInput,
  ): void {
    const allowedSet = new Set<string>(allowed);
    for (const [key, value] of Object.entries(filters)) {
      if (value === undefined || value === null) {
        continue;
      }
      if (Array.isArray(value) && value.length === 0) {
        continue;
      }
      if (!allowedSet.has(key)) {
        throw new ReportInvalidFiltersError(
          `El filtro '${key}' no está permitido para este tipo de reporte.`,
        );
      }
    }
  }

  private normalizeFilters(filters: ReportFilterInput): ReportFilterInput {
    const clean: ReportFilterInput = {};
    if (filters.preset) clean.preset = filters.preset;
    if (filters.from) clean.from = filters.from;
    if (filters.to) clean.to = filters.to;
    if (filters.asOf) clean.asOf = filters.asOf;
    if (filters.year !== undefined) clean.year = filters.year;
    if (filters.currency) clean.currency = filters.currency.trim().toUpperCase();
    if (filters.accountIds && filters.accountIds.length > 0) {
      clean.accountIds = Array.from(new Set(filters.accountIds));
    }
    if (filters.categoryIds && filters.categoryIds.length > 0) {
      clean.categoryIds = Array.from(new Set(filters.categoryIds));
    }
    if (filters.transactionTypes && filters.transactionTypes.length > 0) {
      clean.transactionTypes = Array.from(new Set(filters.transactionTypes));
    }
    if (filters.debtId) clean.debtId = filters.debtId;
    if (filters.debtStatus) clean.debtStatus = filters.debtStatus;
    if (filters.goalStatus) clean.goalStatus = filters.goalStatus;
    if (filters.includeInactive !== undefined) clean.includeInactive = filters.includeInactive;
    return clean;
  }

  private resolveBoundedPeriod(
    filters: ReportFilterInput,
    timezone: string,
    now: Date,
    maxRangeDays: number,
  ): ResolvedPeriod {
    const period = PeriodResolverService.resolve({
      preset: filters.preset,
      from: filters.from,
      to: filters.to,
      timezone,
      now,
    });

    if (period.daysCount > maxRangeDays) {
      throw new ReportRangeLimitExceededError(maxRangeDays);
    }

    return period;
  }

  private resolveOptionalPeriod(
    filters: ReportFilterInput,
    timezone: string,
    now: Date,
    maxRangeDays: number,
  ): ResolvedPeriod | null {
    if (!filters.from && !filters.to && !filters.preset) {
      return null;
    }
    return this.resolveBoundedPeriod(filters, timezone, now, maxRangeDays);
  }

  private finalizeResult(
    dataset: ReportDataset,
    canonicalFilters: ReportFilterInput,
    totalMatchingRows: number,
    maxRows: number,
    enforceRowLimit: boolean,
  ): BuiltReportDataset {
    const exceedsRowLimit = totalMatchingRows > maxRows;
    if (exceedsRowLimit && enforceRowLimit) {
      throw new ReportRowLimitExceededError(totalMatchingRows, maxRows);
    }

    return {
      dataset: {
        ...dataset,
        rowCount: totalMatchingRows,
      },
      canonicalFilters,
      totalMatchingRows,
      exceedsRowLimit,
    };
  }

  private async buildTransactionsReport(
    input: BuildReportDatasetInput,
    filters: ReportFilterInput,
    now: Date,
  ): Promise<BuiltReportDataset> {
    const period = this.resolveBoundedPeriod(
      filters,
      input.timezone,
      now,
      input.limits.maxRangeDays,
    );
    const { rows, totalCount } = await this.reports.queryTransactions({
      workspaceId: input.workspaceId,
      from: period.from,
      to: period.to,
      currency: filters.currency,
      accountIds: filters.accountIds,
      categoryIds: filters.categoryIds,
      transactionTypes: filters.transactionTypes,
      limit: input.limits.maxRows,
    });

    const totalsMap = new Map<
      string,
      { income: bigint; expenses: bigint; totalAmount: bigint; count: number }
    >();
    const tableRows: ReportRow[] = rows.map((row) => {
      const bucket = totalsMap.get(row.currency) ?? {
        income: 0n,
        expenses: 0n,
        totalAmount: 0n,
        count: 0,
      };
      bucket.count += 1;
      bucket.totalAmount += row.amount;

      const countsForFlow = row.reversedAt === null && row.type !== 'REVERSAL';
      if (countsForFlow) {
        if (row.type === 'INCOME') {
          bucket.income += row.amount;
        } else if (row.type === 'EXPENSE' || row.type === 'CREDIT_CARD_PURCHASE') {
          bucket.expenses += row.amount;
        } else if (row.type === 'DEBT_PAYMENT') {
          bucket.expenses += row.debtInterestAmount + row.debtInsuranceAmount + row.debtFeesAmount;
        }
      }
      totalsMap.set(row.currency, bucket);

      let statusLabel = 'CONTABILIZADA';
      if (row.type === 'REVERSAL') {
        statusLabel = 'REVERSIÓN';
      } else if (row.reversedAt !== null) {
        statusLabel = 'REVERTIDA';
      }

      let categoryLabel = row.categoryName ?? 'Sin categoría';
      if (!row.categoryName && row.type === 'DEBT_PAYMENT') {
        const debtExpenseLabels: string[] = [];
        if (row.debtInterestAmount > 0n) {
          debtExpenseLabels.push('Intereses de deuda');
        }
        if (row.debtInsuranceAmount > 0n) {
          debtExpenseLabels.push('Seguros de deuda');
        }
        if (row.debtFeesAmount > 0n) {
          debtExpenseLabels.push('Comisiones de deuda');
        }
        categoryLabel =
          debtExpenseLabels.length > 0 ? debtExpenseLabels.join(' / ') : 'Pago de deuda (capital)';
      }

      return {
        occurredAt: row.occurredAt.toISOString(),
        type: TX_TYPE_LABELS[row.type] ?? row.type,
        accountName: row.accountName,
        categoryName: categoryLabel,
        description: row.description,
        currency: row.currency,
        amountMinor: bigintToSafeNumber(row.amount),
        status: statusLabel,
      };
    });

    const totalsByCurrency: ReportCurrencyTotals[] = Array.from(totalsMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, bucket]) => ({
        currency,
        metrics: {
          income: bigintToSafeNumber(bucket.income),
          expenses: bigintToSafeNumber(bucket.expenses),
          netFlow: bigintToSafeNumber(bucket.income - bucket.expenses),
          totalAmount: bigintToSafeNumber(bucket.totalAmount),
        },
      }));

    const appliedFilters: ReportAppliedFilter[] = [
      {
        key: 'period',
        label: 'Periodo',
        value: `${period.fromLocalDate} a ${period.toLocalDate}`,
      },
    ];
    if (filters.currency) {
      appliedFilters.push({ key: 'currency', label: 'Moneda', value: filters.currency });
    }
    if (filters.accountIds?.length) {
      appliedFilters.push({
        key: 'accountIds',
        label: 'Cuentas filtradas',
        value: `${filters.accountIds.length} cuenta(s)`,
      });
    }
    if (filters.categoryIds?.length) {
      appliedFilters.push({
        key: 'categoryIds',
        label: 'Categorías filtradas',
        value: `${filters.categoryIds.length} categoría(s)`,
      });
    }
    if (filters.transactionTypes?.length) {
      appliedFilters.push({
        key: 'transactionTypes',
        label: 'Tipos',
        value: filters.transactionTypes.join(', '),
      });
    }

    const columns = getCatalogEntry('TRANSACTIONS')?.columns ?? [];
    const singleCurrency = totalsByCurrency.length === 1 ? totalsByCurrency[0] : null;

    const dataset: ReportDataset = {
      reportType: 'TRANSACTIONS',
      title: 'Historial de transacciones',
      subtitle: 'Movimientos contabilizados según los filtros seleccionados.',
      workspaceName: input.workspaceName,
      timezone: input.timezone,
      locale: 'es-CO',
      generatedAt: now,
      period: {
        from: period.from,
        to: period.to,
        fromLocalDate: period.fromLocalDate,
        toLocalDate: period.toLocalDate,
        label: `${period.fromLocalDate} a ${period.toLocalDate}`,
      },
      asOf: null,
      year: null,
      appliedFilters,
      rowCount: totalCount,
      totalsByCurrency,
      summaryCards: [],
      sections: [
        {
          key: 'Transacciones',
          title: 'Detalle de transacciones',
          columns,
          rows: tableRows,
          totalsRow: singleCurrency
            ? {
                occurredAt: null,
                type: 'Totales',
                accountName: `${tableRows.length} mov.`,
                categoryName: null,
                description: null,
                currency: singleCurrency.currency,
                amountMinor: singleCurrency.metrics.totalAmount,
                status: null,
              }
            : null,
        },
      ],
    };

    return this.finalizeResult(
      dataset,
      { ...filters, from: period.fromLocalDate, to: period.toLocalDate, preset: period.preset },
      totalCount,
      input.limits.maxRows,
      input.enforceRowLimit,
    );
  }

  private async buildIncomeExpensesReport(
    input: BuildReportDatasetInput,
    filters: ReportFilterInput,
    now: Date,
  ): Promise<BuiltReportDataset> {
    const period = this.resolveBoundedPeriod(
      filters,
      input.timezone,
      now,
      input.limits.maxRangeDays,
    );

    const rows = await this.reports.queryIncomeExpenseByCategory({
      workspaceId: input.workspaceId,
      from: period.from,
      to: period.to,
      currency: filters.currency,
      accountIds: filters.accountIds,
      categoryIds: filters.categoryIds,
    });

    const totalsByCurrencyMap = new Map<string, { income: bigint; expenses: bigint }>();
    for (const row of rows) {
      const cur = totalsByCurrencyMap.get(row.currency) ?? { income: 0n, expenses: 0n };
      if (row.kind === 'INCOME') {
        cur.income += row.amount;
      } else {
        cur.expenses += row.amount;
      }
      totalsByCurrencyMap.set(row.currency, cur);
    }

    const tableRows: ReportRow[] = rows.map((row) => {
      const cur = totalsByCurrencyMap.get(row.currency) ?? { income: 0n, expenses: 0n };
      const denominator = row.kind === 'INCOME' ? cur.income : cur.expenses;
      return {
        kind: row.kind === 'INCOME' ? 'Ingreso' : 'Gasto',
        categoryName: row.categoryName,
        currency: row.currency,
        transactionCount: row.transactionCount,
        amountMinor: bigintToSafeNumber(row.amount),
        sharePercent: sharePercent(row.amount, denominator),
      };
    });

    const totalsByCurrency: ReportCurrencyTotals[] = Array.from(totalsByCurrencyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, bucket]) => ({
        currency,
        metrics: {
          income: bigintToSafeNumber(bucket.income),
          expenses: bigintToSafeNumber(bucket.expenses),
          netFlow: bigintToSafeNumber(bucket.income - bucket.expenses),
        },
      }));

    const appliedFilters: ReportAppliedFilter[] = [
      {
        key: 'period',
        label: 'Periodo',
        value: `${period.fromLocalDate} a ${period.toLocalDate}`,
      },
    ];
    if (filters.currency) {
      appliedFilters.push({ key: 'currency', label: 'Moneda', value: filters.currency });
    }
    if (filters.accountIds?.length) {
      appliedFilters.push({
        key: 'accountIds',
        label: 'Cuentas',
        value: `${filters.accountIds.length} cuenta(s)`,
      });
    }
    if (filters.categoryIds?.length) {
      appliedFilters.push({
        key: 'categoryIds',
        label: 'Categorías',
        value: `${filters.categoryIds.length} categoría(s)`,
      });
    }

    const columns = getCatalogEntry('INCOME_EXPENSES')?.columns ?? [];

    const dataset: ReportDataset = {
      reportType: 'INCOME_EXPENSES',
      title: 'Ingresos y gastos',
      subtitle: 'Desglose de ingresos y gastos contabilizados por categoría y moneda.',
      workspaceName: input.workspaceName,
      timezone: input.timezone,
      locale: 'es-CO',
      generatedAt: now,
      period: {
        from: period.from,
        to: period.to,
        fromLocalDate: period.fromLocalDate,
        toLocalDate: period.toLocalDate,
        label: `${period.fromLocalDate} a ${period.toLocalDate}`,
      },
      asOf: null,
      year: null,
      appliedFilters,
      rowCount: tableRows.length,
      totalsByCurrency,
      summaryCards: [],
      sections: [
        {
          key: 'Ingresos y Gastos',
          title: 'Ingresos y gastos por categoría',
          columns,
          rows: tableRows,
          totalsRow: null,
        },
      ],
    };

    return this.finalizeResult(
      dataset,
      { ...filters, from: period.fromLocalDate, to: period.toLocalDate, preset: period.preset },
      tableRows.length,
      input.limits.maxRows,
      input.enforceRowLimit,
    );
  }

  private async buildBalancesReport(
    input: BuildReportDatasetInput,
    filters: ReportFilterInput,
    now: Date,
  ): Promise<BuiltReportDataset> {
    const asOf = parseOptionalAsOf(filters.asOf, input.timezone, now);
    const includeInactive = filters.includeInactive ?? true;

    const allAccounts = await this.accounts.listAllForWorkspace(input.workspaceId);
    const scopedAccounts = allAccounts.filter((account) => {
      if (filters.currency && account.currency !== filters.currency) {
        return false;
      }
      if (filters.accountIds?.length && !filters.accountIds.includes(account.id)) {
        return false;
      }
      if (!includeInactive && !account.isActive) {
        return false;
      }
      return true;
    });

    const sums = await this.ledger.getAccountJournalSums(input.workspaceId, asOf);
    const loanLiabilities = filters.accountIds?.length
      ? undefined
      : await this.analytics.getActiveDebtPrincipalByCurrency({
          workspaceId: input.workspaceId,
          asOf,
          currency: filters.currency,
        });
    const result = NetWorthService.calculate(scopedAccounts, sums, asOf, loanLiabilities);

    const tableRows: ReportRow[] = result.accounts.map((acc) => ({
      name: acc.name,
      type: acc.type,
      nature: acc.nature === 'ASSET' ? 'Activo' : 'Pasivo',
      currency: acc.currency,
      initialBalanceMinor: bigintToSafeNumber(acc.initialBalance),
      balanceMinor: bigintToSafeNumber(acc.balance),
      availableCreditMinor:
        acc.availableCredit !== null ? bigintToSafeNumber(acc.availableCredit) : null,
      status: acc.isActive ? 'Activa' : 'Inactiva',
    }));

    const totalsByCurrency: ReportCurrencyTotals[] = result.byCurrency.map((summary) => ({
      currency: summary.currency,
      metrics: {
        totalAssets: bigintToSafeNumber(summary.totalAssets),
        totalLiabilities: bigintToSafeNumber(summary.totalLiabilities),
        netWorth: bigintToSafeNumber(summary.netWorth),
      },
    }));

    const asOfLocalDate = formatDateInTimezone(asOf, input.timezone);
    const appliedFilters: ReportAppliedFilter[] = [
      { key: 'asOf', label: 'Fecha de corte', value: asOfLocalDate },
    ];
    if (filters.currency) {
      appliedFilters.push({ key: 'currency', label: 'Moneda', value: filters.currency });
    }
    if (filters.accountIds?.length) {
      appliedFilters.push({
        key: 'accountIds',
        label: 'Cuentas',
        value: `${filters.accountIds.length} cuenta(s)`,
      });
    }
    if (!includeInactive) {
      appliedFilters.push({
        key: 'includeInactive',
        label: 'Cuentas inactivas',
        value: 'Excluidas',
      });
    }

    const columns = getCatalogEntry('BALANCES')?.columns ?? [];

    const dataset: ReportDataset = {
      reportType: 'BALANCES',
      title: 'Saldos de cuentas y patrimonio neto',
      subtitle: 'Saldos derivados del libro contable de partida doble.',
      workspaceName: input.workspaceName,
      timezone: input.timezone,
      locale: 'es-CO',
      generatedAt: now,
      period: null,
      asOf,
      year: null,
      appliedFilters,
      rowCount: tableRows.length,
      totalsByCurrency,
      summaryCards: [],
      sections: [
        {
          key: 'Saldos',
          title: 'Saldos por cuenta',
          columns,
          rows: tableRows,
          totalsRow: null,
        },
      ],
    };

    return this.finalizeResult(
      dataset,
      { ...filters, asOf: asOfLocalDate, includeInactive },
      tableRows.length,
      input.limits.maxRows,
      input.enforceRowLimit,
    );
  }

  private async buildFinancialSummaryReport(
    input: BuildReportDatasetInput,
    filters: ReportFilterInput,
    now: Date,
  ): Promise<BuiltReportDataset> {
    const period = this.resolveBoundedPeriod(
      filters,
      input.timezone,
      now,
      input.limits.maxRangeDays,
    );

    const allAccounts = await this.accounts.listAllForWorkspace(input.workspaceId);
    const scopedAccounts = filters.currency
      ? allAccounts.filter((account) => account.currency === filters.currency)
      : allAccounts;

    const ledgerSums = await this.ledger.getAccountJournalSums(input.workspaceId, period.to);
    const activeDebtByCurrency = await this.analytics.getActiveDebtPrincipalByCurrency({
      workspaceId: input.workspaceId,
      asOf: period.to,
      currency: filters.currency,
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
      currency: filters.currency,
    });
    const accumulatedSavingsByCurrency = await this.analytics.getAccumulatedSavingsByCurrency({
      workspaceId: input.workspaceId,
      asOf: period.to,
      currency: filters.currency,
    });
    const expenseCategories = await this.analytics.getCategoryBreakdown({
      workspaceId: input.workspaceId,
      from: period.from,
      to: period.to,
      type: 'EXPENSE',
      currency: filters.currency,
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

    const summaryRows: ReportRow[] = [];
    const totalsByCurrency: ReportCurrencyTotals[] = [];

    for (const currency of currencies) {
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

      summaryRows.push({
        currency,
        netWorthMinor: bigintToSafeNumber(netWorth),
        availableBalanceMinor: bigintToSafeNumber(availableBalance),
        incomeMinor: bigintToSafeNumber(income),
        expensesMinor: bigintToSafeNumber(expenses),
        netFlowMinor: bigintToSafeNumber(netFlow),
        totalDebtMinor: bigintToSafeNumber(totalDebt),
        accumulatedSavingsMinor: bigintToSafeNumber(accumulatedSavings),
      });

      totalsByCurrency.push({
        currency,
        metrics: {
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
        },
      });
    }

    const expenseTotalsByCurrency = new Map<string, bigint>();
    for (const row of expenseCategories) {
      expenseTotalsByCurrency.set(
        row.currency,
        (expenseTotalsByCurrency.get(row.currency) ?? 0n) + row.amount,
      );
    }

    const categoryRows: ReportRow[] = expenseCategories
      .filter((row) => row.amount > 0n)
      .sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : 0))
      .map((row) => ({
        categoryName: row.categoryName,
        currency: row.currency,
        transactionCount: row.transactionCount,
        amountMinor: bigintToSafeNumber(row.amount),
        sharePercent: sharePercent(row.amount, expenseTotalsByCurrency.get(row.currency) ?? 0n),
      }));

    const categoryColumns: ReportColumnDefinition[] = [
      { key: 'categoryName', header: 'Categoría', type: 'text', width: 28 },
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'transactionCount',
        header: 'Movimientos',
        type: 'integer',
        width: 14,
        align: 'right',
      },
      {
        key: 'amountMinor',
        header: 'Gasto',
        type: 'money',
        currencyKey: 'currency',
        width: 20,
        align: 'right',
      },
      { key: 'sharePercent', header: 'Participación', type: 'percent', width: 14, align: 'right' },
    ];

    const appliedFilters: ReportAppliedFilter[] = [
      {
        key: 'period',
        label: 'Periodo',
        value: `${period.fromLocalDate} a ${period.toLocalDate}`,
      },
    ];
    if (filters.currency) {
      appliedFilters.push({ key: 'currency', label: 'Moneda', value: filters.currency });
    }

    const columns = getCatalogEntry('FINANCIAL_SUMMARY')?.columns ?? [];
    const totalRows = summaryRows.length + categoryRows.length;

    const dataset: ReportDataset = {
      reportType: 'FINANCIAL_SUMMARY',
      title: 'Resumen financiero',
      subtitle: 'Indicadores financieros reconciliados con el dashboard analítico.',
      workspaceName: input.workspaceName,
      timezone: input.timezone,
      locale: 'es-CO',
      generatedAt: now,
      period: {
        from: period.from,
        to: period.to,
        fromLocalDate: period.fromLocalDate,
        toLocalDate: period.toLocalDate,
        label: `${period.fromLocalDate} a ${period.toLocalDate}`,
      },
      asOf: null,
      year: null,
      appliedFilters,
      rowCount: totalRows,
      totalsByCurrency,
      summaryCards: [],
      sections: [
        {
          key: 'KPIs por Moneda',
          title: 'Resumen ejecutivo por moneda',
          columns,
          rows: summaryRows,
          totalsRow: null,
        },
        {
          key: 'Gastos por Categoría',
          title: 'Distribución de gastos del periodo',
          columns: categoryColumns,
          rows: categoryRows,
          totalsRow: null,
        },
      ],
    };

    return this.finalizeResult(
      dataset,
      { ...filters, from: period.fromLocalDate, to: period.toLocalDate, preset: period.preset },
      totalRows,
      input.limits.maxRows,
      input.enforceRowLimit,
    );
  }

  private async buildDebtsReport(
    input: BuildReportDatasetInput,
    filters: ReportFilterInput,
    now: Date,
  ): Promise<BuiltReportDataset> {
    const period = this.resolveOptionalPeriod(
      filters,
      input.timezone,
      now,
      input.limits.maxRangeDays,
    );

    const allDebts = await this.debts.listForWorkspace({
      workspaceId: input.workspaceId,
      status: filters.debtStatus,
    });

    const filteredDebts = allDebts.filter((debt) => {
      if (filters.debtId && debt.id !== filters.debtId) {
        return false;
      }
      if (filters.currency && debt.currency !== filters.currency) {
        return false;
      }
      return true;
    });

    if (filters.debtId && filteredDebts.length === 0) {
      throw new DebtNotFoundError();
    }

    const paidByDebt = await this.debts.getPaidPrincipalByDebt(input.workspaceId);
    const payments = await this.reports.queryDebtPayments({
      workspaceId: input.workspaceId,
      debtId: filters.debtId,
      debtStatus: filters.debtStatus,
      currency: filters.currency,
      from: period?.from,
      to: period?.to,
    });

    const totalsMap = new Map<
      string,
      {
        initialPrincipal: bigint;
        paidPrincipal: bigint;
        remainingPrincipal: bigint;
        totalPayments: bigint;
        totalInterest: bigint;
      }
    >();

    const debtRows: ReportRow[] = filteredDebts.map((debt) => {
      const info = paidByDebt.get(debt.id) ?? { paidPrincipal: 0n, paymentCount: 0 };
      const remaining =
        debt.initialPrincipal > info.paidPrincipal
          ? debt.initialPrincipal - info.paidPrincipal
          : 0n;

      const cur = totalsMap.get(debt.currency) ?? {
        initialPrincipal: 0n,
        paidPrincipal: 0n,
        remainingPrincipal: 0n,
        totalPayments: 0n,
        totalInterest: 0n,
      };
      cur.initialPrincipal += debt.initialPrincipal;
      cur.paidPrincipal += info.paidPrincipal;
      cur.remainingPrincipal += remaining;
      totalsMap.set(debt.currency, cur);

      return {
        name: debt.name,
        creditor: debt.creditor,
        currency: debt.currency,
        initialPrincipalMinor: bigintToSafeNumber(debt.initialPrincipal),
        paidPrincipalMinor: bigintToSafeNumber(info.paidPrincipal),
        remainingPrincipalMinor: bigintToSafeNumber(remaining),
        annualRatePercent: debt.annualRateBps / 100,
        status: debt.status,
      };
    });

    const paymentRows: ReportRow[] = payments.map((p) => {
      const cur = totalsMap.get(p.currency) ?? {
        initialPrincipal: 0n,
        paidPrincipal: 0n,
        remainingPrincipal: 0n,
        totalPayments: 0n,
        totalInterest: 0n,
      };
      cur.totalPayments += p.totalAmount;
      cur.totalInterest += p.interestAmount;
      totalsMap.set(p.currency, cur);

      return {
        occurredAt: p.occurredAt.toISOString(),
        debtName: p.debtName,
        creditor: p.creditor,
        currency: p.currency,
        principalMinor: bigintToSafeNumber(p.principalAmount),
        interestMinor: bigintToSafeNumber(p.interestAmount),
        extrasMinor: bigintToSafeNumber(p.insuranceAmount + p.feesAmount),
        totalMinor: bigintToSafeNumber(p.totalAmount),
      };
    });

    const totalsByCurrency: ReportCurrencyTotals[] = Array.from(totalsMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, bucket]) => ({
        currency,
        metrics: {
          initialPrincipal: bigintToSafeNumber(bucket.initialPrincipal),
          paidPrincipal: bigintToSafeNumber(bucket.paidPrincipal),
          remainingPrincipal: bigintToSafeNumber(bucket.remainingPrincipal),
          totalPayments: bigintToSafeNumber(bucket.totalPayments),
          totalInterest: bigintToSafeNumber(bucket.totalInterest),
        },
      }));

    const paymentColumns: ReportColumnDefinition[] = [
      { key: 'occurredAt', header: 'Fecha pago', type: 'date', width: 14 },
      { key: 'debtName', header: 'Deuda', type: 'text', width: 22 },
      { key: 'creditor', header: 'Acreedor', type: 'text', width: 18 },
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'principalMinor',
        header: 'Capital',
        type: 'money',
        currencyKey: 'currency',
        width: 16,
        align: 'right',
      },
      {
        key: 'interestMinor',
        header: 'Interés',
        type: 'money',
        currencyKey: 'currency',
        width: 16,
        align: 'right',
      },
      {
        key: 'extrasMinor',
        header: 'Seguros y com.',
        type: 'money',
        currencyKey: 'currency',
        width: 16,
        align: 'right',
      },
      {
        key: 'totalMinor',
        header: 'Total pagado',
        type: 'money',
        currencyKey: 'currency',
        width: 16,
        align: 'right',
      },
    ];

    const appliedFilters: ReportAppliedFilter[] = [];
    if (period) {
      appliedFilters.push({
        key: 'period',
        label: 'Periodo pagos',
        value: `${period.fromLocalDate} a ${period.toLocalDate}`,
      });
    }
    if (filters.currency) {
      appliedFilters.push({ key: 'currency', label: 'Moneda', value: filters.currency });
    }
    if (filters.debtStatus) {
      appliedFilters.push({ key: 'debtStatus', label: 'Estado deuda', value: filters.debtStatus });
    }
    if (filters.debtId) {
      appliedFilters.push({
        key: 'debtId',
        label: 'Deuda',
        value: filteredDebts[0]?.name ?? filters.debtId,
      });
    }

    const columns = getCatalogEntry('DEBTS')?.columns ?? [];
    const totalRows = debtRows.length + paymentRows.length;

    const dataset: ReportDataset = {
      reportType: 'DEBTS',
      title: 'Historial de deudas y pagos',
      subtitle: 'Resumen de obligaciones financieras y desglose de pagos realizados.',
      workspaceName: input.workspaceName,
      timezone: input.timezone,
      locale: 'es-CO',
      generatedAt: now,
      period: period
        ? {
            from: period.from,
            to: period.to,
            fromLocalDate: period.fromLocalDate,
            toLocalDate: period.toLocalDate,
            label: `${period.fromLocalDate} a ${period.toLocalDate}`,
          }
        : null,
      asOf: now,
      year: null,
      appliedFilters,
      rowCount: totalRows,
      totalsByCurrency,
      summaryCards: [],
      sections: [
        {
          key: 'Deudas',
          title: 'Resumen de deudas',
          columns,
          rows: debtRows,
          totalsRow: null,
        },
        {
          key: 'Pagos de Deudas',
          title: 'Historial de pagos',
          columns: paymentColumns,
          rows: paymentRows,
          totalsRow: null,
        },
      ],
    };

    return this.finalizeResult(
      dataset,
      period ? { ...filters, from: period.fromLocalDate, to: period.toLocalDate } : filters,
      totalRows,
      input.limits.maxRows,
      input.enforceRowLimit,
    );
  }

  private async buildDebtAmortizationReport(
    input: BuildReportDatasetInput,
    filters: ReportFilterInput,
    now: Date,
  ): Promise<BuiltReportDataset> {
    const allDebts = await this.debts.listForWorkspace({
      workspaceId: input.workspaceId,
      status: filters.debtId ? undefined : (filters.debtStatus ?? 'ACTIVE'),
    });

    const targetDebts = allDebts.filter((debt) => {
      if (filters.debtId && debt.id !== filters.debtId) {
        return false;
      }
      if (filters.currency && debt.currency !== filters.currency) {
        return false;
      }
      return true;
    });

    if (filters.debtId && targetDebts.length === 0) {
      throw new DebtNotFoundError();
    }

    const paidByDebt = await this.debts.getPaidPrincipalByDebt(input.workspaceId);
    const scheduleRows: ReportRow[] = [];
    const totalsMap = new Map<
      string,
      { remainingPrincipal: bigint; totalPayments: bigint; totalInterest: bigint }
    >();

    for (const debt of targetDebts) {
      const info = paidByDebt.get(debt.id) ?? { paidPrincipal: 0n, paymentCount: 0 };
      const remainingPrincipal =
        debt.initialPrincipal > info.paidPrincipal
          ? debt.initialPrincipal - info.paidPrincipal
          : 0n;
      const remainingInstallments = Math.max(1, debt.totalInstallments - info.paymentCount);

      const fixedInstallmentAmount = AmortizationCalculator.resolveFixedInstallmentAmount({
        principal: remainingPrincipal,
        annualRateBps: debt.annualRateBps,
        interestMethod: debt.interestMethod,
        frequency: debt.frequency,
        installmentAmount: debt.installmentAmount,
      });

      const schedule = AmortizationCalculator.generateSchedule({
        principal: remainingPrincipal,
        annualRateBps: debt.annualRateBps,
        interestMethod: debt.interestMethod,
        frequency: debt.frequency,
        totalInstallments: remainingInstallments,
        firstDueDate: debt.nextDueDate,
        fixedInstallmentAmount,
      });

      const cur = totalsMap.get(debt.currency) ?? {
        remainingPrincipal: 0n,
        totalPayments: 0n,
        totalInterest: 0n,
      };
      cur.remainingPrincipal += remainingPrincipal;
      cur.totalPayments += schedule.totalPayment;
      cur.totalInterest += schedule.totalInterest;
      totalsMap.set(debt.currency, cur);

      for (const item of schedule.installments) {
        scheduleRows.push({
          debtName: debt.name,
          installmentNumber: item.installmentNumber,
          dueDate: item.dueDate.toISOString(),
          currency: debt.currency,
          openingBalanceMinor: bigintToSafeNumber(item.openingBalance),
          paymentMinor: bigintToSafeNumber(item.totalPayment),
          principalMinor: bigintToSafeNumber(item.principalAmount),
          interestMinor: bigintToSafeNumber(item.interestAmount),
          closingBalanceMinor: bigintToSafeNumber(item.closingBalance),
        });
      }
    }

    const totalsByCurrency: ReportCurrencyTotals[] = Array.from(totalsMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, bucket]) => ({
        currency,
        metrics: {
          remainingPrincipal: bigintToSafeNumber(bucket.remainingPrincipal),
          totalPayments: bigintToSafeNumber(bucket.totalPayments),
          totalInterest: bigintToSafeNumber(bucket.totalInterest),
        },
      }));

    const appliedFilters: ReportAppliedFilter[] = [];
    if (filters.debtId) {
      appliedFilters.push({
        key: 'debtId',
        label: 'Deuda',
        value: targetDebts[0]?.name ?? filters.debtId,
      });
    }
    if (filters.currency) {
      appliedFilters.push({ key: 'currency', label: 'Moneda', value: filters.currency });
    }
    if (filters.debtStatus) {
      appliedFilters.push({ key: 'debtStatus', label: 'Estado', value: filters.debtStatus });
    }

    const columns = getCatalogEntry('DEBT_AMORTIZATION')?.columns ?? [];
    const singleCurrency = totalsByCurrency.length === 1 ? totalsByCurrency[0] : null;

    const dataset: ReportDataset = {
      reportType: 'DEBT_AMORTIZATION',
      title: 'Cronograma de amortización',
      subtitle: 'Proyección cuota a cuota calculada sobre capital pendiente.',
      workspaceName: input.workspaceName,
      timezone: input.timezone,
      locale: 'es-CO',
      generatedAt: now,
      period: null,
      asOf: now,
      year: null,
      appliedFilters,
      rowCount: scheduleRows.length,
      totalsByCurrency,
      summaryCards: [],
      sections: [
        {
          key: 'Amortización',
          title: 'Tabla de amortización por cuota',
          columns,
          rows: scheduleRows,
          totalsRow: singleCurrency
            ? {
                debtName: 'Totales',
                installmentNumber: scheduleRows.length,
                dueDate: null,
                currency: singleCurrency.currency,
                openingBalanceMinor: null,
                paymentMinor: singleCurrency.metrics.totalPayments,
                principalMinor: singleCurrency.metrics.remainingPrincipal,
                interestMinor: singleCurrency.metrics.totalInterest,
                closingBalanceMinor: 0,
              }
            : null,
        },
      ],
    };

    return this.finalizeResult(
      dataset,
      filters,
      scheduleRows.length,
      input.limits.maxRows,
      input.enforceRowLimit,
    );
  }

  private async buildSavingsGoalsReport(
    input: BuildReportDatasetInput,
    filters: ReportFilterInput,
    now: Date,
  ): Promise<BuiltReportDataset> {
    const period = this.resolveOptionalPeriod(
      filters,
      input.timezone,
      now,
      input.limits.maxRangeDays,
    );

    const goals = await this.savingsGoals.listForWorkspace({
      workspaceId: input.workspaceId,
      status: filters.goalStatus,
    });
    const scopedGoals = filters.currency
      ? goals.filter((g) => g.currency === filters.currency)
      : goals;

    const accumulatedByGoal = await this.savingsGoals.getAccumulatedByGoal(input.workspaceId);
    const movements = await this.reports.queryGoalMovements({
      workspaceId: input.workspaceId,
      goalStatus: filters.goalStatus,
      currency: filters.currency,
      from: period?.from,
      to: period?.to,
    });

    const totalsMap = new Map<
      string,
      { totalTarget: bigint; accumulatedSavings: bigint; totalRemaining: bigint }
    >();

    const goalRows: ReportRow[] = scopedGoals.map((goal) => {
      const accumulated = accumulatedByGoal.get(goal.id) ?? 0n;
      const progress = SavingsGoalProgressService.compute({
        targetAmount: goal.targetAmount,
        accumulatedAmount: accumulated,
        targetDate: goal.targetDate,
        now,
      });

      const cur = totalsMap.get(goal.currency) ?? {
        totalTarget: 0n,
        accumulatedSavings: 0n,
        totalRemaining: 0n,
      };
      cur.totalTarget += goal.targetAmount;
      cur.accumulatedSavings += accumulated;
      cur.totalRemaining += progress.remainingAmount;
      totalsMap.set(goal.currency, cur);

      return {
        name: goal.name,
        priority: goal.priority,
        currency: goal.currency,
        targetAmountMinor: bigintToSafeNumber(goal.targetAmount),
        accumulatedAmountMinor: bigintToSafeNumber(accumulated),
        remainingAmountMinor: bigintToSafeNumber(progress.remainingAmount),
        progressPercent: progress.progressPercent,
        status: goal.status,
      };
    });

    const movementRows: ReportRow[] = movements.map((m) => ({
      occurredAt: m.occurredAt.toISOString(),
      goalName: m.goalName,
      kind: m.kind === 'CONTRIBUTION' ? 'Aporte' : 'Retiro',
      currency: m.currency,
      amountMinor: bigintToSafeNumber(m.amount),
      notes: m.notes ?? '',
    }));

    const movementColumns: ReportColumnDefinition[] = [
      { key: 'occurredAt', header: 'Fecha', type: 'date', width: 14 },
      { key: 'goalName', header: 'Meta', type: 'text', width: 24 },
      { key: 'kind', header: 'Tipo', type: 'text', width: 12 },
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'amountMinor',
        header: 'Monto',
        type: 'money',
        currencyKey: 'currency',
        width: 18,
        align: 'right',
      },
      { key: 'notes', header: 'Notas', type: 'text', width: 28 },
    ];

    const totalsByCurrency: ReportCurrencyTotals[] = Array.from(totalsMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, bucket]) => ({
        currency,
        metrics: {
          totalTarget: bigintToSafeNumber(bucket.totalTarget),
          accumulatedSavings: bigintToSafeNumber(bucket.accumulatedSavings),
          totalRemaining: bigintToSafeNumber(bucket.totalRemaining),
        },
      }));

    const appliedFilters: ReportAppliedFilter[] = [];
    if (period) {
      appliedFilters.push({
        key: 'period',
        label: 'Periodo movimientos',
        value: `${period.fromLocalDate} a ${period.toLocalDate}`,
      });
    }
    if (filters.currency) {
      appliedFilters.push({ key: 'currency', label: 'Moneda', value: filters.currency });
    }
    if (filters.goalStatus) {
      appliedFilters.push({ key: 'goalStatus', label: 'Estado', value: filters.goalStatus });
    }

    const columns = getCatalogEntry('SAVINGS_GOALS')?.columns ?? [];
    const totalRows = goalRows.length + movementRows.length;

    const dataset: ReportDataset = {
      reportType: 'SAVINGS_GOALS',
      title: 'Metas de ahorro',
      subtitle: 'Estado de cumplimiento de metas e historial de aportes y retiros.',
      workspaceName: input.workspaceName,
      timezone: input.timezone,
      locale: 'es-CO',
      generatedAt: now,
      period: period
        ? {
            from: period.from,
            to: period.to,
            fromLocalDate: period.fromLocalDate,
            toLocalDate: period.toLocalDate,
            label: `${period.fromLocalDate} a ${period.toLocalDate}`,
          }
        : null,
      asOf: now,
      year: null,
      appliedFilters,
      rowCount: totalRows,
      totalsByCurrency,
      summaryCards: [],
      sections: [
        {
          key: 'Metas de Ahorro',
          title: 'Resumen de metas',
          columns,
          rows: goalRows,
          totalsRow: null,
        },
        {
          key: 'Movimientos de Metas',
          title: 'Aportes y retiros',
          columns: movementColumns,
          rows: movementRows,
          totalsRow: null,
        },
      ],
    };

    return this.finalizeResult(
      dataset,
      period ? { ...filters, from: period.fromLocalDate, to: period.toLocalDate } : filters,
      totalRows,
      input.limits.maxRows,
      input.enforceRowLimit,
    );
  }

  private async buildAnnualConsolidatedReport(
    input: BuildReportDatasetInput,
    filters: ReportFilterInput,
    now: Date,
  ): Promise<BuiltReportDataset> {
    const currentYear = getZonedParts(now, input.timezone).year;
    const year = filters.year;

    if (year === undefined || !Number.isInteger(year) || year < 1970) {
      throw new ReportInvalidFiltersError(
        'Debes indicar un año calendario válido para el reporte anual consolidado.',
      );
    }
    if (year > currentYear) {
      throw new ReportFutureYearNotAllowedError(year);
    }

    const yearStart = startOfLocalDay(year, 1, 1, input.timezone);
    const yearEnd = endOfLocalDay(year, 12, 31, input.timezone);
    const priorYearEnd = endOfLocalDay(year - 1, 12, 31, input.timezone);

    const allAccounts = await this.accounts.listAllForWorkspace(input.workspaceId);
    const scopedAccounts = filters.currency
      ? allAccounts.filter((account) => account.currency === filters.currency)
      : allAccounts;

    // Consultas secuenciales para respetar DB_POOL_MAX=1 en serverless / PgBouncer transaction pooler.
    const flowEvents = await this.analytics.getFlowEvents({
      workspaceId: input.workspaceId,
      from: yearStart,
      to: yearEnd,
      currency: filters.currency,
    });
    const journalEvents =
      scopedAccounts.length > 0
        ? await this.analytics.getAccountJournalEventsUpTo({
            workspaceId: input.workspaceId,
            ledgerAccountIds: scopedAccounts.map((a) => a.ledgerAccountId),
            asOf: yearEnd,
          })
        : [];
    const categoryRowsRaw = await this.reports.queryIncomeExpenseByCategory({
      workspaceId: input.workspaceId,
      from: yearStart,
      to: yearEnd,
      currency: filters.currency,
    });
    const debtPaymentsInYear = await this.reports.queryDebtPayments({
      workspaceId: input.workspaceId,
      currency: filters.currency,
      from: yearStart,
      to: yearEnd,
    });
    const goalMovementsInYear = await this.reports.queryGoalMovements({
      workspaceId: input.workspaceId,
      currency: filters.currency,
      from: yearStart,
      to: yearEnd,
    });
    const activeDebtEnd = await this.analytics.getActiveDebtPrincipalByCurrency({
      workspaceId: input.workspaceId,
      asOf: yearEnd,
      currency: filters.currency,
    });
    const accumulatedSavingsEnd = await this.analytics.getAccumulatedSavingsByCurrency({
      workspaceId: input.workspaceId,
      asOf: yearEnd,
      currency: filters.currency,
    });

    // 1. Acumulación mensual de flujos (ingresos/gastos) en zona horaria del workspace
    const flowByCurrencyMonth = new Map<
      string,
      Map<number, { income: bigint; expenses: bigint }>
    >();
    for (const event of flowEvents) {
      const parts = getZonedParts(event.occurredAt, input.timezone);
      if (parts.year !== year) {
        continue;
      }
      const monthMap =
        flowByCurrencyMonth.get(event.currency) ??
        new Map<number, { income: bigint; expenses: bigint }>();
      const cur = monthMap.get(parts.month) ?? { income: 0n, expenses: 0n };
      if (event.kind === 'INCOME') {
        cur.income += event.credit - event.debit;
      } else {
        cur.expenses += event.debit - event.credit;
      }
      monthMap.set(parts.month, cur);
      flowByCurrencyMonth.set(event.currency, monthMap);
    }

    // 2. Evolución de patrimonio neto al cierre de cada mes (incluyendo corte 31-dic del año previo y 29-feb en bisiesto)
    const cutoffs: Array<{ monthIndex: number; asOf: Date }> = [
      { monthIndex: 0, asOf: priorYearEnd },
    ];
    for (let month = 1; month <= 12; month += 1) {
      cutoffs.push({
        monthIndex: month,
        asOf: endOfLocalDay(year, month, daysInMonth(year, month), input.timezone),
      });
    }

    const debtTimeline = await this.ledger.getActiveDebtTimelineUpTo(
      input.workspaceId,
      yearEnd,
      filters.currency,
    );

    const netWorthByCurrencyMonth = new Map<string, Map<number, bigint>>();
    const sumsByLedger = new Map<string, LedgerAccountSum>();
    const paidByDebt = new Map<string, bigint>();
    let eventIdx = 0;
    let paymentIdx = 0;

    for (const cutoff of cutoffs) {
      const cutoffMs = cutoff.asOf.getTime();
      while (eventIdx < journalEvents.length) {
        const event = journalEvents[eventIdx];
        if (!event || event.occurredAt.getTime() > cutoffMs) {
          break;
        }
        const cur = sumsByLedger.get(event.ledgerAccountId) ?? { debitSum: 0n, creditSum: 0n };
        cur.debitSum += event.debit;
        cur.creditSum += event.credit;
        sumsByLedger.set(event.ledgerAccountId, cur);
        eventIdx += 1;
      }

      while (paymentIdx < debtTimeline.payments.length) {
        const payment = debtTimeline.payments[paymentIdx];
        if (!payment || payment.occurredAt.getTime() > cutoffMs) {
          break;
        }
        paidByDebt.set(
          payment.debtId,
          (paidByDebt.get(payment.debtId) ?? 0n) + payment.principalAmount,
        );
        paymentIdx += 1;
      }

      if (scopedAccounts.length > 0 || debtTimeline.debts.length > 0) {
        const loanLiabilities = deriveDebtPrincipalByCurrency(
          debtTimeline.debts,
          paidByDebt,
          cutoff.asOf,
        );
        const snapshot = NetWorthService.calculate(
          scopedAccounts,
          sumsByLedger,
          cutoff.asOf,
          loanLiabilities,
        );
        for (const summary of snapshot.byCurrency) {
          const monthMap =
            netWorthByCurrencyMonth.get(summary.currency) ?? new Map<number, bigint>();
          monthMap.set(cutoff.monthIndex, summary.netWorth);
          netWorthByCurrencyMonth.set(summary.currency, monthMap);
        }
      }
    }

    // 3. Pagos de deuda y ahorro neto por mes en la zona horaria del workspace
    const debtPaymentsByCurrencyMonth = new Map<string, Map<number, bigint>>();
    for (const payment of debtPaymentsInYear) {
      const parts = getZonedParts(payment.occurredAt, input.timezone);
      if (parts.year !== year) {
        continue;
      }
      const monthMap =
        debtPaymentsByCurrencyMonth.get(payment.currency) ?? new Map<number, bigint>();
      monthMap.set(parts.month, (monthMap.get(parts.month) ?? 0n) + payment.totalAmount);
      debtPaymentsByCurrencyMonth.set(payment.currency, monthMap);
    }

    const savingsNetByCurrencyMonth = new Map<string, Map<number, bigint>>();
    for (const movement of goalMovementsInYear) {
      const parts = getZonedParts(movement.occurredAt, input.timezone);
      if (parts.year !== year) {
        continue;
      }
      const monthMap =
        savingsNetByCurrencyMonth.get(movement.currency) ?? new Map<number, bigint>();
      const delta = movement.kind === 'CONTRIBUTION' ? movement.amount : -movement.amount;
      monthMap.set(parts.month, (monthMap.get(parts.month) ?? 0n) + delta);
      savingsNetByCurrencyMonth.set(movement.currency, monthMap);
    }

    const currencies = Array.from(
      new Set([
        ...flowByCurrencyMonth.keys(),
        ...netWorthByCurrencyMonth.keys(),
        ...debtPaymentsByCurrencyMonth.keys(),
        ...savingsNetByCurrencyMonth.keys(),
        ...activeDebtEnd.keys(),
        ...accumulatedSavingsEnd.keys(),
      ]),
    ).sort((a, b) => a.localeCompare(b));

    const monthlyRows: ReportRow[] = [];
    const totalsByCurrency: ReportCurrencyTotals[] = [];
    const debtAndSavingsSummaryRows: ReportRow[] = [];

    for (const currency of currencies) {
      const flowMonths = flowByCurrencyMonth.get(currency);
      const nwMonths = netWorthByCurrencyMonth.get(currency);
      const debtMonths = debtPaymentsByCurrencyMonth.get(currency);
      const savingsMonths = savingsNetByCurrencyMonth.get(currency);

      let annualIncome = 0n;
      let annualExpenses = 0n;
      let annualDebtPayments = 0n;
      let annualSavingsNet = 0n;

      const startNetWorth = nwMonths?.get(0) ?? 0n;
      let prevNetWorth = startNetWorth;

      for (let month = 1; month <= 12; month += 1) {
        const flow = flowMonths?.get(month) ?? { income: 0n, expenses: 0n };
        const netFlow = flow.income - flow.expenses;
        const endNetWorth = nwMonths?.get(month) ?? prevNetWorth;
        const netWorthDelta = endNetWorth - prevNetWorth;
        const debtPaid = debtMonths?.get(month) ?? 0n;
        const savingsNet = savingsMonths?.get(month) ?? 0n;

        annualIncome += flow.income;
        annualExpenses += flow.expenses;
        annualDebtPayments += debtPaid;
        annualSavingsNet += savingsNet;
        prevNetWorth = endNetWorth;

        monthlyRows.push({
          month: `${year}-${pad2(month)}`,
          currency,
          incomeMinor: bigintToSafeNumber(flow.income),
          expensesMinor: bigintToSafeNumber(flow.expenses),
          netFlowMinor: bigintToSafeNumber(netFlow),
          netWorthEndMinor: bigintToSafeNumber(endNetWorth),
          netWorthDeltaMinor: bigintToSafeNumber(netWorthDelta),
          debtPaymentsMinor: bigintToSafeNumber(debtPaid),
          savingsNetMinor: bigintToSafeNumber(savingsNet),
        });
      }

      const endNetWorth = nwMonths?.get(12) ?? startNetWorth;
      const annualNetWorthDelta = endNetWorth - startNetWorth;
      const endingDebt = activeDebtEnd.get(currency) ?? 0n;
      const endingSavings = accumulatedSavingsEnd.get(currency) ?? 0n;

      totalsByCurrency.push({
        currency,
        metrics: {
          income: bigintToSafeNumber(annualIncome),
          expenses: bigintToSafeNumber(annualExpenses),
          netFlow: bigintToSafeNumber(annualIncome - annualExpenses),
          netWorthStart: bigintToSafeNumber(startNetWorth),
          netWorthEnd: bigintToSafeNumber(endNetWorth),
          netWorthDelta: bigintToSafeNumber(annualNetWorthDelta),
          debtPayments: bigintToSafeNumber(annualDebtPayments),
          savingsNet: bigintToSafeNumber(annualSavingsNet),
          activeDebtPrincipal: bigintToSafeNumber(endingDebt),
          accumulatedSavings: bigintToSafeNumber(endingSavings),
        },
      });

      debtAndSavingsSummaryRows.push({
        currency,
        debtPaymentsMinor: bigintToSafeNumber(annualDebtPayments),
        activeDebtPrincipalMinor: bigintToSafeNumber(endingDebt),
        savingsNetMinor: bigintToSafeNumber(annualSavingsNet),
        accumulatedSavingsMinor: bigintToSafeNumber(endingSavings),
      });
    }

    const catDenominator = new Map<string, bigint>();
    for (const row of categoryRowsRaw) {
      const key = `${row.currency}:${row.kind}`;
      catDenominator.set(key, (catDenominator.get(key) ?? 0n) + row.amount);
    }

    const categoryRows: ReportRow[] = categoryRowsRaw.map((row) => ({
      kind: row.kind === 'INCOME' ? 'Ingreso' : 'Gasto',
      categoryName: row.categoryName,
      currency: row.currency,
      transactionCount: row.transactionCount,
      amountMinor: bigintToSafeNumber(row.amount),
      sharePercent: sharePercent(
        row.amount,
        catDenominator.get(`${row.currency}:${row.kind}`) ?? 0n,
      ),
    }));

    const categoryColumns: ReportColumnDefinition[] = [
      { key: 'kind', header: 'Flujo', type: 'text', width: 12 },
      { key: 'categoryName', header: 'Categoría', type: 'text', width: 26 },
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'transactionCount',
        header: 'Movimientos',
        type: 'integer',
        width: 14,
        align: 'right',
      },
      {
        key: 'amountMinor',
        header: 'Total anual',
        type: 'money',
        currencyKey: 'currency',
        width: 20,
        align: 'right',
      },
      { key: 'sharePercent', header: 'Participación', type: 'percent', width: 14, align: 'right' },
    ];

    const debtSavingsColumns: ReportColumnDefinition[] = [
      { key: 'currency', header: 'Moneda', type: 'text', width: 10 },
      {
        key: 'debtPaymentsMinor',
        header: 'Pagos deuda año',
        type: 'money',
        currencyKey: 'currency',
        width: 20,
        align: 'right',
      },
      {
        key: 'activeDebtPrincipalMinor',
        header: 'Deuda cierre año',
        type: 'money',
        currencyKey: 'currency',
        width: 20,
        align: 'right',
      },
      {
        key: 'savingsNetMinor',
        header: 'Ahorro neto año',
        type: 'money',
        currencyKey: 'currency',
        width: 20,
        align: 'right',
      },
      {
        key: 'accumulatedSavingsMinor',
        header: 'Ahorro cierre año',
        type: 'money',
        currencyKey: 'currency',
        width: 20,
        align: 'right',
      },
    ];

    const appliedFilters: ReportAppliedFilter[] = [
      { key: 'year', label: 'Año calendario', value: String(year) },
      { key: 'timezone', label: 'Zona horaria', value: input.timezone },
    ];
    if (filters.currency) {
      appliedFilters.push({ key: 'currency', label: 'Moneda', value: filters.currency });
    }

    const singleCurrency = totalsByCurrency.length === 1 ? totalsByCurrency[0] : null;
    const columns = getCatalogEntry('ANNUAL_CONSOLIDATED')?.columns ?? [];
    const totalRows = monthlyRows.length + categoryRows.length + debtAndSavingsSummaryRows.length;

    const dataset: ReportDataset = {
      reportType: 'ANNUAL_CONSOLIDATED',
      title: `Reporte anual consolidado ${year}`,
      subtitle: `Consolidado mensual de ingresos, gastos, patrimonio, deudas y ahorro (${input.timezone}).`,
      workspaceName: input.workspaceName,
      timezone: input.timezone,
      locale: 'es-CO',
      generatedAt: now,
      period: {
        from: yearStart,
        to: yearEnd,
        fromLocalDate: formatLocalDate(year, 1, 1),
        toLocalDate: formatLocalDate(year, 12, 31),
        label: `${year}-01-01 a ${year}-12-31`,
      },
      asOf: null,
      year,
      appliedFilters,
      rowCount: totalRows,
      totalsByCurrency,
      summaryCards: [],
      sections: [
        {
          key: 'Mensual',
          title: `Consolidado mensual ${year}`,
          columns,
          rows: monthlyRows,
          totalsRow: singleCurrency
            ? {
                month: `Total ${year}`,
                currency: singleCurrency.currency,
                incomeMinor: singleCurrency.metrics.income,
                expensesMinor: singleCurrency.metrics.expenses,
                netFlowMinor: singleCurrency.metrics.netFlow,
                netWorthEndMinor: singleCurrency.metrics.netWorthEnd,
                netWorthDeltaMinor: singleCurrency.metrics.netWorthDelta,
                debtPaymentsMinor: singleCurrency.metrics.debtPayments,
                savingsNetMinor: singleCurrency.metrics.savingsNet,
              }
            : null,
        },
        {
          key: 'Categorías',
          title: `Categorías anuales ${year}`,
          columns: categoryColumns,
          rows: categoryRows,
          totalsRow: null,
        },
        {
          key: 'Deudas y Ahorro',
          title: `Cierre anual de deudas y ahorro ${year}`,
          columns: debtSavingsColumns,
          rows: debtAndSavingsSummaryRows,
          totalsRow: null,
        },
      ],
    };

    return this.finalizeResult(
      dataset,
      { year, ...(filters.currency ? { currency: filters.currency } : {}) },
      totalRows,
      input.limits.maxRows,
      input.enforceRowLimit,
    );
  }
}
