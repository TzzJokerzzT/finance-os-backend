import type { JournalLineDraft } from '../../../ledger/domain/services/posting.service.js';
import type {
  SortDirection,
  TransactionSortBy,
  TransactionStatus,
  TransactionType,
  TransactionWithDetails,
} from '../entities/transaction.js';

export interface CreateTransactionRepoInput {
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
  createdByUserId: string | null;
  tags: readonly string[];
  journalLines: readonly JournalLineDraft[];
  /** Hook interno para pruebas de atomicidad ante fallos a mitad de transacción. */
  onBeforeEntriesInsert?: () => Promise<void> | void;
}

export interface UpdateDraftRepoInput {
  workspaceId: string;
  transactionId: string;
  accountId?: string;
  destinationAccountId?: string | null;
  categoryId?: string | null;
  amount?: bigint;
  occurredAt?: Date;
  description?: string;
  notes?: string | null;
  tags?: readonly string[];
}

export interface ListTransactionsFilter {
  from?: Date;
  to?: Date;
  type?: TransactionType;
  accountId?: string;
  categoryId?: string;
  status?: TransactionStatus;
  search?: string;
  sortBy: TransactionSortBy;
  sortDir: SortDirection;
  limit: number;
  cursor?: string;
}

export interface TransactionRepository {
  findByIdInWorkspace(
    workspaceId: string,
    transactionId: string,
  ): Promise<TransactionWithDetails | null>;

  findByIdempotencyKey(
    workspaceId: string,
    idempotencyKey: string,
  ): Promise<TransactionWithDetails | null>;

  createAtomic(input: CreateTransactionRepoInput): Promise<TransactionWithDetails>;

  updateDraftAtomic(input: UpdateDraftRepoInput): Promise<TransactionWithDetails | null>;

  deleteDraft(workspaceId: string, transactionId: string): Promise<boolean>;

  publishDraftAtomic(input: {
    workspaceId: string;
    transactionId: string;
    postedAt: Date;
    journalLines: readonly JournalLineDraft[];
  }): Promise<TransactionWithDetails>;

  reverseAtomic(input: {
    workspaceId: string;
    originalId: string;
    reversalTx: CreateTransactionRepoInput & { reversalOfId: string };
    replacementTx?: CreateTransactionRepoInput;
  }): Promise<{
    reversal: TransactionWithDetails;
    replacement: TransactionWithDetails | null;
  }>;

  listPaginated(
    workspaceId: string,
    filter: ListTransactionsFilter,
  ): Promise<{ items: TransactionWithDetails[]; nextCursor: string | null }>;
}

export const TRANSACTION_REPOSITORY = Symbol('TRANSACTION_REPOSITORY');
