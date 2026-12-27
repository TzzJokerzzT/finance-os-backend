import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import {
  accounts,
  categories,
  debtPayments,
  debts,
  goalContributions,
  journalEntries,
  ledgerAccounts,
  reportExports,
  savingsGoals,
  transactions,
  users,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type {
  ReportExportRecord,
  ReportExportSummary,
  ReportExportWithAuthorRecord,
  ReportFilterInput,
} from '../../domain/entities/report-export.js';
import type {
  CreateReportExportInput,
  ListReportExportsInput,
  ReportDebtPaymentDetailRow,
  ReportGoalMovementDetailRow,
  ReportIncomeExpenseCategoryRow,
  ReportsRepository,
  ReportTransactionRow,
} from '../../domain/ports/reports.repository.js';

function mapExportRow(row: typeof reportExports.$inferSelect): ReportExportRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    createdBy: row.createdBy,
    reportType: row.reportType,
    format: row.format,
    status: row.status,
    filename: row.filename,
    storageKey: row.storageKey,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    rowCount: row.rowCount,
    filters: row.filtersJson as ReportFilterInput,
    summary: row.summaryJson as unknown as ReportExportSummary,
    periodFrom: row.periodFrom,
    periodTo: row.periodTo,
    year: row.year,
    regeneratedFromId: row.regeneratedFromId,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
  };
}

@Injectable()
export class DrizzleReportsRepository implements ReportsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async queryTransactions(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
    accountIds?: readonly string[];
    categoryIds?: readonly string[];
    transactionTypes?: readonly (typeof transactions.$inferSelect.type)[];
    limit: number;
  }): Promise<{ rows: ReportTransactionRow[]; totalCount: number }> {
    const conditions = [
      eq(transactions.workspaceId, input.workspaceId),
      eq(transactions.status, 'POSTED'),
      gte(transactions.occurredAt, input.from),
      lte(transactions.occurredAt, input.to),
    ];

    if (input.currency) {
      conditions.push(eq(transactions.currency, input.currency));
    }
    if (input.accountIds && input.accountIds.length > 0) {
      conditions.push(inArray(transactions.accountId, [...input.accountIds]));
    }
    if (input.categoryIds && input.categoryIds.length > 0) {
      conditions.push(inArray(transactions.categoryId, [...input.categoryIds]));
    }
    if (input.transactionTypes && input.transactionTypes.length > 0) {
      conditions.push(inArray(transactions.type, [...input.transactionTypes]));
    }

    const whereClause = and(...conditions);

    const [countRow] = await this.db
      .select({ total: sql<string>`count(*)::text` })
      .from(transactions)
      .where(whereClause);

    const totalCount = Number(countRow?.total ?? '0');

    const rawRows = await this.db
      .select({
        id: transactions.id,
        occurredAt: transactions.occurredAt,
        type: transactions.type,
        accountId: transactions.accountId,
        accountName: accounts.name,
        categoryId: transactions.categoryId,
        categoryName: categories.name,
        description: transactions.description,
        currency: transactions.currency,
        amount: transactions.amount,
        reversedAt: transactions.reversedAt,
        debtInterestAmount: debtPayments.interestAmount,
        debtInsuranceAmount: debtPayments.insuranceAmount,
        debtFeesAmount: debtPayments.feesAmount,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(
        debtPayments,
        and(
          eq(debtPayments.workspaceId, input.workspaceId),
          eq(debtPayments.transactionId, transactions.id),
        ),
      )
      .where(whereClause)
      .orderBy(asc(transactions.occurredAt), asc(transactions.id))
      .limit(input.limit);

    const rows: ReportTransactionRow[] = rawRows.map((row) => ({
      id: row.id,
      occurredAt: row.occurredAt,
      type: row.type,
      accountId: row.accountId,
      accountName: row.accountName,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      description: row.description,
      currency: row.currency,
      amount: row.amount,
      reversedAt: row.reversedAt,
      debtInterestAmount: row.debtInterestAmount ?? 0n,
      debtInsuranceAmount: row.debtInsuranceAmount ?? 0n,
      debtFeesAmount: row.debtFeesAmount ?? 0n,
    }));

    return { rows, totalCount };
  }

  async queryIncomeExpenseByCategory(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
    accountIds?: readonly string[];
    categoryIds?: readonly string[];
  }): Promise<ReportIncomeExpenseCategoryRow[]> {
    const conditions = [
      eq(journalEntries.workspaceId, input.workspaceId),
      inArray(ledgerAccounts.kind, ['INCOME', 'EXPENSE']),
      eq(transactions.status, 'POSTED'),
      ne(transactions.type, 'REVERSAL'),
      isNull(transactions.reversedAt),
      gte(transactions.occurredAt, input.from),
      lte(transactions.occurredAt, input.to),
    ];

    if (input.currency) {
      conditions.push(eq(journalEntries.currency, input.currency));
    }
    if (input.accountIds && input.accountIds.length > 0) {
      conditions.push(inArray(transactions.accountId, [...input.accountIds]));
    }
    if (input.categoryIds && input.categoryIds.length > 0) {
      conditions.push(inArray(categories.id, [...input.categoryIds]));
    }

    const rows = await this.db
      .select({
        kind: ledgerAccounts.kind,
        categoryId: categories.id,
        categoryName: sql<string>`coalesce(${categories.name}, ${ledgerAccounts.name})`,
        currency: journalEntries.currency,
        amount: sql<string>`coalesce(sum(case when ${ledgerAccounts.kind} = 'INCOME' then ${journalEntries.credit} - ${journalEntries.debit} else ${journalEntries.debit} - ${journalEntries.credit} end), 0)::text`,
        transactionCount: sql<string>`count(distinct ${transactions.id})::text`,
      })
      .from(journalEntries)
      .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, journalEntries.ledgerAccountId))
      .innerJoin(transactions, eq(transactions.id, journalEntries.transactionId))
      .leftJoin(
        categories,
        and(
          eq(categories.workspaceId, input.workspaceId),
          eq(categories.ledgerAccountId, journalEntries.ledgerAccountId),
        ),
      )
      .where(and(...conditions))
      .groupBy(
        ledgerAccounts.kind,
        categories.id,
        categories.name,
        ledgerAccounts.name,
        journalEntries.currency,
      );

    return rows
      .map((row) => ({
        kind: row.kind as 'INCOME' | 'EXPENSE',
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        currency: row.currency,
        amount: BigInt(row.amount),
        transactionCount: Number(row.transactionCount),
      }))
      .filter((row) => row.amount > 0n)
      .sort((a, b) => {
        if (a.currency !== b.currency) {
          return a.currency.localeCompare(b.currency);
        }
        if (a.kind !== b.kind) {
          return a.kind === 'INCOME' ? -1 : 1;
        }
        if (b.amount !== a.amount) {
          return b.amount > a.amount ? 1 : -1;
        }
        return a.categoryName.localeCompare(b.categoryName);
      });
  }

  async queryDebtPayments(input: {
    workspaceId: string;
    debtId?: string;
    debtStatus?: (typeof debts.$inferSelect)['status'];
    currency?: string;
    from?: Date;
    to?: Date;
  }): Promise<ReportDebtPaymentDetailRow[]> {
    const conditions = [
      eq(debtPayments.workspaceId, input.workspaceId),
      eq(debts.workspaceId, input.workspaceId),
    ];

    if (input.debtId) {
      conditions.push(eq(debtPayments.debtId, input.debtId));
    }
    if (input.debtStatus) {
      conditions.push(eq(debts.status, input.debtStatus));
    }
    if (input.currency) {
      conditions.push(eq(debts.currency, input.currency));
    }
    if (input.from) {
      conditions.push(gte(debtPayments.occurredAt, input.from));
    }
    if (input.to) {
      conditions.push(lte(debtPayments.occurredAt, input.to));
    }

    const rows = await this.db
      .select({
        paymentId: debtPayments.id,
        debtId: debtPayments.debtId,
        debtName: debts.name,
        creditor: debts.creditor,
        currency: debts.currency,
        occurredAt: debtPayments.occurredAt,
        totalAmount: debtPayments.totalAmount,
        principalAmount: debtPayments.principalAmount,
        interestAmount: debtPayments.interestAmount,
        insuranceAmount: debtPayments.insuranceAmount,
        feesAmount: debtPayments.feesAmount,
        description: transactions.description,
      })
      .from(debtPayments)
      .innerJoin(debts, eq(debts.id, debtPayments.debtId))
      .innerJoin(transactions, eq(transactions.id, debtPayments.transactionId))
      .where(and(...conditions))
      .orderBy(asc(debtPayments.occurredAt), asc(debtPayments.id));

    return rows;
  }

  async queryGoalMovements(input: {
    workspaceId: string;
    goalStatus?: (typeof savingsGoals.$inferSelect)['status'];
    currency?: string;
    from?: Date;
    to?: Date;
  }): Promise<ReportGoalMovementDetailRow[]> {
    const conditions = [
      eq(goalContributions.workspaceId, input.workspaceId),
      eq(savingsGoals.workspaceId, input.workspaceId),
    ];

    if (input.goalStatus) {
      conditions.push(eq(savingsGoals.status, input.goalStatus));
    }
    if (input.currency) {
      conditions.push(eq(savingsGoals.currency, input.currency));
    }
    if (input.from) {
      conditions.push(gte(goalContributions.occurredAt, input.from));
    }
    if (input.to) {
      conditions.push(lte(goalContributions.occurredAt, input.to));
    }

    const rows = await this.db
      .select({
        movementId: goalContributions.id,
        goalId: goalContributions.goalId,
        goalName: savingsGoals.name,
        currency: savingsGoals.currency,
        kind: goalContributions.kind,
        amount: goalContributions.amount,
        occurredAt: goalContributions.occurredAt,
        notes: goalContributions.notes,
      })
      .from(goalContributions)
      .innerJoin(savingsGoals, eq(savingsGoals.id, goalContributions.goalId))
      .where(and(...conditions))
      .orderBy(asc(goalContributions.occurredAt), asc(goalContributions.id));

    return rows;
  }

  async createExport(input: CreateReportExportInput): Promise<ReportExportRecord> {
    const [inserted] = await this.db
      .insert(reportExports)
      .values({
        id: input.id,
        workspaceId: input.workspaceId,
        createdBy: input.createdBy,
        reportType: input.reportType,
        format: input.format,
        status: input.status,
        filename: input.filename,
        storageKey: input.storageKey,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        rowCount: input.rowCount,
        filtersJson: input.filters as unknown as Record<string, unknown>,
        summaryJson: input.summary as unknown as Record<string, unknown>,
        periodFrom: input.periodFrom,
        periodTo: input.periodTo,
        year: input.year,
        regeneratedFromId: input.regeneratedFromId,
        expiresAt: input.expiresAt,
      })
      .returning();

    if (!inserted) {
      throw new Error('No se pudo registrar la exportación en report_exports.');
    }

    return mapExportRow(inserted);
  }

  async findExportById(
    workspaceId: string,
    exportId: string,
  ): Promise<ReportExportWithAuthorRecord | null> {
    const [row] = await this.db
      .select({
        export: reportExports,
        authorName: users.displayName,
        authorEmail: users.email,
      })
      .from(reportExports)
      .leftJoin(users, eq(users.id, reportExports.createdBy))
      .where(and(eq(reportExports.workspaceId, workspaceId), eq(reportExports.id, exportId)))
      .limit(1);

    if (!row) {
      return null;
    }

    return {
      ...mapExportRow(row.export),
      createdByDisplayName: row.authorName ?? null,
      createdByEmail: row.authorEmail ?? null,
    };
  }

  async listExports(input: ListReportExportsInput): Promise<{
    items: ReportExportWithAuthorRecord[];
    total: number;
  }> {
    const conditions = [eq(reportExports.workspaceId, input.workspaceId)];

    if (input.reportType) {
      conditions.push(eq(reportExports.reportType, input.reportType));
    }
    if (input.format) {
      conditions.push(eq(reportExports.format, input.format));
    }
    if (input.status === 'READY') {
      const readyClause = and(
        eq(reportExports.status, 'READY'),
        gt(reportExports.expiresAt, input.now),
      );
      if (readyClause) {
        conditions.push(readyClause);
      }
    } else if (input.status === 'EXPIRED') {
      const expiredClause = or(
        eq(reportExports.status, 'EXPIRED'),
        and(eq(reportExports.status, 'READY'), lte(reportExports.expiresAt, input.now)),
      );
      if (expiredClause) {
        conditions.push(expiredClause);
      }
    } else if (input.status === 'FAILED') {
      conditions.push(eq(reportExports.status, 'FAILED'));
    }

    const whereClause = and(...conditions);

    const [countRow] = await this.db
      .select({ total: sql<string>`count(*)::text` })
      .from(reportExports)
      .where(whereClause);

    const rows = await this.db
      .select({
        export: reportExports,
        authorName: users.displayName,
        authorEmail: users.email,
      })
      .from(reportExports)
      .leftJoin(users, eq(users.id, reportExports.createdBy))
      .where(whereClause)
      .orderBy(desc(reportExports.createdAt), desc(reportExports.id))
      .limit(input.limit)
      .offset(input.offset);

    return {
      items: rows.map((row) => ({
        ...mapExportRow(row.export),
        createdByDisplayName: row.authorName ?? null,
        createdByEmail: row.authorEmail ?? null,
      })),
      total: Number(countRow?.total ?? '0'),
    };
  }

  async markExportExpired(workspaceId: string, exportId: string): Promise<void> {
    await this.db
      .update(reportExports)
      .set({ status: 'EXPIRED' })
      .where(and(eq(reportExports.workspaceId, workspaceId), eq(reportExports.id, exportId)));
  }
}
