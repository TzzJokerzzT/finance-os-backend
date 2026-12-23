import type { TransactionAttachmentWithAuthorRecord } from '../../domain/entities/transaction-attachment.js';

export interface TransactionAttachmentView {
  id: string;
  transactionId: string;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string | null;
  uploadedBy: {
    id: string;
    displayName: string | null;
    email: string | null;
  } | null;
  confirmedAt: string | null;
  createdAt: string;
  canDelete: boolean;
}

export interface AttachmentUploadIntentView {
  attachmentId: string;
  transactionId: string;
  originalFilename: string;
  uploadUrl: string;
  expiresAt: string;
  maxSizeBytes: number;
  requiredHeaders: Record<string, string>;
}

export interface AttachmentDownloadView {
  attachmentId: string;
  transactionId: string;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  downloadUrl: string;
  downloadUrlExpiresAt: string;
}

export function toAttachmentView(
  record: TransactionAttachmentWithAuthorRecord,
  canDelete: boolean,
): TransactionAttachmentView {
  return {
    id: record.id,
    transactionId: record.transactionId,
    originalFilename: record.originalFilename,
    contentType: record.contentType,
    sizeBytes: record.sizeBytes,
    sha256: record.sha256,
    uploadedBy: record.uploadedBy
      ? {
          id: record.uploadedBy,
          displayName: record.uploadedByDisplayName,
          email: record.uploadedByEmail,
        }
      : null,
    confirmedAt: record.confirmedAt ? record.confirmedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    canDelete,
  };
}
