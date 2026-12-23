import type {
  TransactionAttachmentRecord,
  TransactionAttachmentWithAuthorRecord,
} from '../entities/transaction-attachment.js';

export interface CreatePendingAttachmentInput {
  id: string;
  workspaceId: string;
  transactionId: string;
  uploadedBy: string | null;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  stagingKey: string;
  expiresAt: Date;
}

export interface ConfirmAttachmentInput {
  workspaceId: string;
  attachmentId: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  storageKey: string;
  confirmedAt: Date;
}

export interface TransactionAttachmentRepository {
  createPending(input: CreatePendingAttachmentInput): Promise<TransactionAttachmentRecord>;

  findById(
    workspaceId: string,
    transactionId: string,
    attachmentId: string,
  ): Promise<TransactionAttachmentWithAuthorRecord | null>;

  countConfirmedForTransaction(workspaceId: string, transactionId: string): Promise<number>;

  countConfirmedByTransactionIds(
    workspaceId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, number>>;

  listConfirmedForTransaction(
    workspaceId: string,
    transactionId: string,
  ): Promise<TransactionAttachmentWithAuthorRecord[]>;

  markConfirmed(
    input: ConfirmAttachmentInput,
  ): Promise<TransactionAttachmentWithAuthorRecord | null>;

  markRejected(workspaceId: string, attachmentId: string): Promise<void>;

  deleteById(workspaceId: string, transactionId: string, attachmentId: string): Promise<boolean>;
}

export const TRANSACTION_ATTACHMENT_REPOSITORY = Symbol('TRANSACTION_ATTACHMENT_REPOSITORY');
