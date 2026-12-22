import type { PeriodPreset } from '../../../../shared/domain/period-resolver.js';
import type {
  DebtStatus,
  ReportExportStatus,
  ReportFormat,
  ReportType,
  SavingsGoalStatus,
  TransactionType,
} from '../../../../shared/infrastructure/database/schema/index.js';

export interface ReportFilterInput {
  preset?: PeriodPreset;
  from?: string;
  to?: string;
  asOf?: string;
  year?: number;
  currency?: string;
  accountIds?: string[];
  categoryIds?: string[];
  transactionTypes?: TransactionType[];
  debtId?: string;
  debtStatus?: DebtStatus;
  goalStatus?: SavingsGoalStatus;
  includeInactive?: boolean;
}

export interface ReportCurrencyTotals {
  currency: string;
  metrics: Record<string, number>;
}

export interface ReportExportSummary {
  rowCount: number;
  totalsByCurrency: ReportCurrencyTotals[];
}

export interface ReportExportRecord {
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
  createdAt: Date;
}

export interface ReportExportWithAuthorRecord extends ReportExportRecord {
  createdByDisplayName: string | null;
  createdByEmail: string | null;
}

export function resolveEffectiveExportStatus(
  record: Pick<ReportExportRecord, 'status' | 'expiresAt'>,
  now: Date,
): ReportExportStatus {
  if (record.status === 'READY' && record.expiresAt.getTime() <= now.getTime()) {
    return 'EXPIRED';
  }
  return record.status;
}
