import type {
  DebtStatus,
  ReportExportStatus,
  ReportFormat,
  ReportType,
  SavingsGoalStatus,
  TransactionType,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type {
  ReportExportRecord,
  ReportExportSummary,
  ReportExportWithAuthorRecord,
  ReportFilterInput,
} from '../entities/report-export.js';

export interface ReportTransactionRow {
  id: string;
  occurredAt: Date;
  type: TransactionType;
  accountId: string;
  accountName: string;
  categoryId: string | null;
  categoryName: string | null;
  description: string;
  currency: string;
  amount: bigint;
  reversedAt: Date | null;
  debtInterestAmount: bigint;
  debtInsuranceAmount: bigint;
  debtFeesAmount: bigint;
}

export interface ReportIncomeExpenseCategoryRow {
  kind: 'INCOME' | 'EXPENSE';
  categoryId: string | null;
  categoryName: string;
  currency: string;
  amount: bigint;
  transactionCount: number;
}

export interface ReportDebtPaymentDetailRow {
  paymentId: string;
  debtId: string;
  debtName: string;
  creditor: string;
  currency: string;
  occurredAt: Date;
  totalAmount: bigint;
  principalAmount: bigint;
  interestAmount: bigint;
  insuranceAmount: bigint;
  feesAmount: bigint;
  description: string;
}

export interface ReportGoalMovementDetailRow {
  movementId: string;
  goalId: string;
  goalName: string;
  currency: string;
  kind: 'CONTRIBUTION' | 'WITHDRAWAL';
  amount: bigint;
  occurredAt: Date;
  notes: string | null;
}

export interface CreateReportExportInput {
  id: string;
  workspaceId: string;
  createdBy: string | null;
  reportType: ReportType;
  format: ReportFormat;
  status: ReportExportStatus;
  filename: string;
  storageKey: string;
  contentType: string;
  sizeBytes: number;
  rowCount: number;
  filters: ReportFilterInput;
  summary: ReportExportSummary;
  periodFrom: Date | null;
  periodTo: Date | null;
  year: number | null;
  regeneratedFromId: string | null;
  expiresAt: Date;
}

export interface ListReportExportsInput {
  workspaceId: string;
  reportType?: ReportType;
  format?: ReportFormat;
  status?: ReportExportStatus;
  now: Date;
  limit: number;
  offset: number;
}

export interface ReportsRepository {
  queryTransactions(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
    accountIds?: readonly string[];
    categoryIds?: readonly string[];
    transactionTypes?: readonly TransactionType[];
    limit: number;
  }): Promise<{ rows: ReportTransactionRow[]; totalCount: number }>;

  queryIncomeExpenseByCategory(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
    accountIds?: readonly string[];
    categoryIds?: readonly string[];
  }): Promise<ReportIncomeExpenseCategoryRow[]>;

  queryDebtPayments(input: {
    workspaceId: string;
    debtId?: string;
    debtStatus?: DebtStatus;
    currency?: string;
    from?: Date;
    to?: Date;
  }): Promise<ReportDebtPaymentDetailRow[]>;

  queryGoalMovements(input: {
    workspaceId: string;
    goalStatus?: SavingsGoalStatus;
    currency?: string;
    from?: Date;
    to?: Date;
  }): Promise<ReportGoalMovementDetailRow[]>;

  createExport(input: CreateReportExportInput): Promise<ReportExportRecord>;

  findExportById(
    workspaceId: string,
    exportId: string,
  ): Promise<ReportExportWithAuthorRecord | null>;

  listExports(input: ListReportExportsInput): Promise<{
    items: ReportExportWithAuthorRecord[];
    total: number;
  }>;

  markExportExpired(workspaceId: string, exportId: string): Promise<void>;
}

export const REPORTS_REPOSITORY = Symbol('REPORTS_REPOSITORY');
