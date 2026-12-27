import type {
  ActiveDebtSeed,
  DebtPrincipalPaymentEvent,
  LedgerAccountSum,
} from '../services/net-worth.service.js';

export type LedgerAccountKind = 'ASSET' | 'LIABILITY' | 'INCOME' | 'EXPENSE' | 'EQUITY';

export interface SystemLedgerAccountRecord {
  id: string;
  workspaceId: string;
  code: string | null;
  name: string;
  kind: LedgerAccountKind;
  currency: string;
}

export interface GlobalBalanceCheckResult {
  totalTransactionsChecked: number;
  totalEntriesChecked: number;
  totalDebit: bigint;
  totalCredit: bigint;
  unbalancedTransactionIds: string[];
}

export interface LedgerRepository {
  ensureSystemLedgerAccount(input: {
    workspaceId: string;
    code: string;
    name: string;
    kind: LedgerAccountKind;
    currency: string;
  }): Promise<SystemLedgerAccountRecord>;

  getAccountJournalSums(workspaceId: string, asOf?: Date): Promise<Map<string, LedgerAccountSum>>;

  getActiveDebtPrincipalByCurrency(
    workspaceId: string,
    asOf?: Date,
    currency?: string,
  ): Promise<Map<string, bigint>>;

  getActiveDebtTimelineUpTo(
    workspaceId: string,
    asOf: Date,
    currency?: string,
  ): Promise<{
    debts: ActiveDebtSeed[];
    payments: DebtPrincipalPaymentEvent[];
  }>;

  verifyGlobalBalanceInvariant(workspaceId?: string): Promise<GlobalBalanceCheckResult>;
}

export const LEDGER_REPOSITORY = Symbol('LEDGER_REPOSITORY');
