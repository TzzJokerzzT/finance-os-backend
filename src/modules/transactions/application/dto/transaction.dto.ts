import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import type {
  JournalEntryRecord,
  TransactionStatus,
  TransactionType,
  TransactionWithDetails,
} from '../../domain/entities/transaction.js';
import type { TransactionAttachmentView } from './attachment.dto.js';

export interface JournalEntryView {
  id: string;
  ledgerAccountId: string;
  debit: number;
  credit: number;
  currency: string;
}

export interface TransactionView {
  id: string;
  workspaceId: string;
  type: TransactionType;
  status: TransactionStatus;
  accountId: string;
  destinationAccountId: string | null;
  categoryId: string | null;
  amount: number;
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
  tags: string[];
  journalEntries: JournalEntryView[];
  attachmentCount?: number;
  attachments?: TransactionAttachmentView[];
  createdAt: Date;
  updatedAt: Date;
}

function toJournalEntryView(entry: JournalEntryRecord): JournalEntryView {
  return {
    id: entry.id,
    ledgerAccountId: entry.ledgerAccountId,
    debit: bigintToSafeNumber(entry.debit),
    credit: bigintToSafeNumber(entry.credit),
    currency: entry.currency,
  };
}

export function toTransactionView(tx: TransactionWithDetails): TransactionView {
  return {
    id: tx.id,
    workspaceId: tx.workspaceId,
    type: tx.type,
    status: tx.status,
    accountId: tx.accountId,
    destinationAccountId: tx.destinationAccountId,
    categoryId: tx.categoryId,
    amount: bigintToSafeNumber(tx.amount),
    currency: tx.currency,
    occurredAt: tx.occurredAt,
    postedAt: tx.postedAt,
    description: tx.description,
    notes: tx.notes,
    reason: tx.reason,
    installments: tx.installments,
    idempotencyKey: tx.idempotencyKey,
    reversalOfId: tx.reversalOfId,
    replacedById: tx.replacedById,
    reversedAt: tx.reversedAt,
    tags: tx.tags,
    journalEntries: tx.journalEntries.map(toJournalEntryView),
    createdAt: tx.createdAt,
    updatedAt: tx.updatedAt,
  };
}
