export const TRANSACTION_TYPES = [
  'INCOME',
  'EXPENSE',
  'TRANSFER',
  'ADJUSTMENT',
  'CREDIT_CARD_PURCHASE',
  'CREDIT_CARD_PAYMENT',
  'DEBT_PAYMENT',
  'GOAL_ALLOCATION',
  'REVERSAL',
] as const;

export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const TRANSACTION_STATUSES = ['DRAFT', 'POSTED'] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export type TransactionSortBy = 'occurredAt' | 'amount';
export type SortDirection = 'asc' | 'desc';

export interface TransactionRecord {
  id: string;
  workspaceId: string;
  type: TransactionType;
  status: TransactionStatus;
  accountId: string;
  destinationAccountId: string | null;
  categoryId: string | null;
  amount: bigint;
  currency: string;
  occurredAt: Date;
  postedAt: Date | null;
  description: string;
  notes: string | null;
  reason: string | null;
  installments: number | null;
  idempotencyKey: string | null;
  reversalOfId: string | null;
  replacedById: string | null;
  reversedAt: Date | null;
  createdByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface JournalEntryRecord {
  id: string;
  workspaceId: string;
  transactionId: string;
  ledgerAccountId: string;
  debit: bigint;
  credit: bigint;
  currency: string;
  createdAt: Date;
}

export interface TransactionWithDetails extends TransactionRecord {
  tags: string[];
  journalEntries: JournalEntryRecord[];
}
