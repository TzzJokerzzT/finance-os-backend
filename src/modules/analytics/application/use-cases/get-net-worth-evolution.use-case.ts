import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import {
  type LocalCalendarDate,
  type PeriodPreset,
  PeriodResolverService,
  type ResolvedPeriod,
} from '../../../../shared/domain/period-resolver.js';
import {
  addCalendarDays,
  daysInMonth,
  endOfLocalDay,
  formatLocalDate,
} from '../../../../shared/domain/zoned-date.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import {
  deriveDebtPrincipalByCurrency,
  type LedgerAccountSum,
  NetWorthService,
} from '../../../ledger/domain/services/net-worth.service.js';
import type { AnalyticsRepository } from '../../domain/ports/analytics.repository.js';
import type {
  NetWorthEffectiveGranularity,
  NetWorthEvolutionCurrencyView,
  NetWorthEvolutionPointView,
  NetWorthEvolutionSeriesView,
  NetWorthGranularity,
} from '../dto/analytics.dto.js';

export interface GetNetWorthEvolutionInput {
  workspaceId: string;
  timezone: string;
  preset?: PeriodPreset;
  from?: string;
  to?: string;
  currency?: string;
  granularity: NetWorthGranularity;
}

interface SnapshotBucket {
  date: string;
  asOf: Date;
}

function resolveGranularity(
  requested: NetWorthGranularity,
  daysCount: number,
): NetWorthEffectiveGranularity {
  if (requested !== 'AUTO') {
    return requested;
  }
  if (daysCount <= 31) {
    return 'DAY';
  }
  if (daysCount <= 120) {
    return 'WEEK';
  }
  return 'MONTH';
}

function compareLocalDates(a: LocalCalendarDate, b: LocalCalendarDate): number {
  if (a.year !== b.year) {
    return a.year - b.year;
  }
  if (a.month !== b.month) {
    return a.month - b.month;
  }
  return a.day - b.day;
}

function buildSnapshotBuckets(
  period: ResolvedPeriod,
  granularity: NetWorthEffectiveGranularity,
): SnapshotBucket[] {
  const buckets: SnapshotBucket[] = [];
  const { startLocal, endLocal, timezone } = period;

  if (granularity === 'DAY') {
    let cur: LocalCalendarDate = { ...startLocal };
    while (compareLocalDates(cur, endLocal) < 0) {
      buckets.push({
        date: formatLocalDate(cur.year, cur.month, cur.day),
        asOf: endOfLocalDay(cur.year, cur.month, cur.day, timezone),
      });
      const next = addCalendarDays({ ...cur, hour: 0, minute: 0, second: 0 }, 1);
      cur = { year: next.year, month: next.month, day: next.day };
    }
  } else if (granularity === 'WEEK') {
    let cur = addCalendarDays({ ...startLocal, hour: 0, minute: 0, second: 0 }, 6);
    while (compareLocalDates(cur, endLocal) < 0) {
      buckets.push({
        date: formatLocalDate(cur.year, cur.month, cur.day),
        asOf: endOfLocalDay(cur.year, cur.month, cur.day, timezone),
      });
      cur = addCalendarDays(cur, 7);
    }
  } else {
    let year = startLocal.year;
    let month = startLocal.month;
    while (year < endLocal.year || (year === endLocal.year && month < endLocal.month)) {
      const lastDay = daysInMonth(year, month);
      buckets.push({
        date: formatLocalDate(year, month, lastDay),
        asOf: endOfLocalDay(year, month, lastDay, timezone),
      });
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
  }

  buckets.push({ date: period.toLocalDate, asOf: period.to });
  return buckets;
}

export class GetNetWorthEvolutionUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly ledger: LedgerRepository,
    private readonly analytics: AnalyticsRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: GetNetWorthEvolutionInput): Promise<NetWorthEvolutionSeriesView> {
    const period = PeriodResolverService.resolve({
      preset: input.preset,
      from: input.from,
      to: input.to,
      timezone: input.timezone,
      now: this.clock.now(),
    });

    const granularity = resolveGranularity(input.granularity, period.daysCount);
    const allAccounts = await this.accounts.listAllForWorkspace(input.workspaceId);
    const scopedAccounts = input.currency
      ? allAccounts.filter((account) => account.currency === input.currency)
      : allAccounts;

    const debtTimeline = await this.ledger.getActiveDebtTimelineUpTo(
      input.workspaceId,
      period.to,
      input.currency,
    );

    if (scopedAccounts.length === 0 && debtTimeline.debts.length === 0) {
      return { period: PeriodResolverService.toView(period), granularity, byCurrency: [] };
    }

    const events =
      scopedAccounts.length > 0
        ? await this.analytics.getAccountJournalEventsUpTo({
            workspaceId: input.workspaceId,
            ledgerAccountIds: scopedAccounts.map((a) => a.ledgerAccountId),
            asOf: period.to,
          })
        : [];

    const buckets = buildSnapshotBuckets(period, granularity);
    const sumsByLedger = new Map<string, LedgerAccountSum>();
    const paidByDebt = new Map<string, bigint>();
    const pointsByCurrency = new Map<string, NetWorthEvolutionPointView[]>();
    let eventIdx = 0;
    let paymentIdx = 0;

    for (const bucket of buckets) {
      const cutoffMs = bucket.asOf.getTime();
      while (eventIdx < events.length) {
        const event = events[eventIdx];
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

      const loanLiabilities = deriveDebtPrincipalByCurrency(
        debtTimeline.debts,
        paidByDebt,
        bucket.asOf,
      );
      const snapshot = NetWorthService.calculate(
        scopedAccounts,
        sumsByLedger,
        bucket.asOf,
        loanLiabilities,
      );
      for (const summary of snapshot.byCurrency) {
        const list = pointsByCurrency.get(summary.currency) ?? [];
        list.push({
          date: bucket.date,
          asOf: bucket.asOf.toISOString(),
          totalAssets: bigintToSafeNumber(summary.totalAssets),
          totalLiabilities: bigintToSafeNumber(summary.totalLiabilities),
          netWorth: bigintToSafeNumber(summary.netWorth),
        });
        pointsByCurrency.set(summary.currency, list);
      }
    }

    const byCurrency: NetWorthEvolutionCurrencyView[] = Array.from(pointsByCurrency.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, points]) => ({ currency, points }));

    return { period: PeriodResolverService.toView(period), granularity, byCurrency };
  }
}
