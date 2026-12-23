import type { AttachmentStatus } from '../../../../shared/infrastructure/database/schema/index.js';

export interface TransactionAttachmentRecord {
  id: string;
  workspaceId: string;
  transactionId: string;
  uploadedBy: string | null;
  status: AttachmentStatus;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string | null;
  stagingKey: string;
  storageKey: string | null;
  expiresAt: Date;
  confirmedAt: Date | null;
  createdAt: Date;
}

export interface TransactionAttachmentWithAuthorRecord extends TransactionAttachmentRecord {
  uploadedByDisplayName: string | null;
  uploadedByEmail: string | null;
}
