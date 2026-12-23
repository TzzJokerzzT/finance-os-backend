import type { AuditLogRepository } from '../../../../shared/application/ports/audit-log.port.js';
import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  type AllowedAttachmentMimeType,
  type FileSecurityValidatorPort,
  sanitizeOriginalFilename,
  UnsupportedFileTypeError,
} from '../../../../shared/application/ports/file-security-validator.port.js';
import type { IdGenerator } from '../../../../shared/application/ports/id-generator.port.js';
import {
  ObjectStorageNotConfiguredError,
  type ObjectStoragePort,
  ObjectStorageSizeExceededError,
} from '../../../../shared/application/ports/object-storage.port.js';
import type { TransactionType } from '../../../../shared/infrastructure/database/schema/index.js';
import {
  AttachmentLimitExceededError,
  AttachmentNotAllowedForTransactionError,
  AttachmentNotFoundError,
  AttachmentTransactionReversedError,
  AttachmentUploadExpiredError,
} from '../../domain/errors/attachment.errors.js';
import { TransactionNotFoundError } from '../../domain/errors/transaction.errors.js';
import type { TransactionRepository } from '../../domain/ports/transaction.repository.js';
import type { TransactionAttachmentRepository } from '../../domain/ports/transaction-attachment.repository.js';
import {
  type AttachmentDownloadView,
  type AttachmentUploadIntentView,
  type TransactionAttachmentView,
  toAttachmentView,
} from '../dto/attachment.dto.js';

const ATTACHABLE_TRANSACTION_TYPES: ReadonlySet<TransactionType> = new Set([
  'INCOME',
  'EXPENSE',
  'TRANSFER',
  'ADJUSTMENT',
]);

export interface AttachmentPolicyConfig {
  uploadPresignedUrlTtlSeconds: number;
  downloadPresignedUrlTtlSeconds: number;
  maxSizeBytes: number;
  maxPerTransaction: number;
}

export interface RequestAuditMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

function buildAttachmentStagingKey(workspaceId: string, attachmentId: string): string {
  return `staging/attachments/${workspaceId}/${attachmentId}`;
}

function buildAttachmentFinalKey(
  workspaceId: string,
  attachmentId: string,
  extension: string,
): string {
  return `workspaces/${workspaceId}/attachments/${attachmentId}.${extension}`;
}

export class ManageTransactionAttachmentsUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly attachments: TransactionAttachmentRepository,
    private readonly storage: ObjectStoragePort,
    private readonly validator: FileSecurityValidatorPort,
    private readonly auditLogs: AuditLogRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly policy: AttachmentPolicyConfig,
  ) {}

  async createUploadIntent(input: {
    workspaceId: string;
    transactionId: string;
    actorUserId: string;
    filename: string;
    contentType: string;
    sizeBytes: number;
  }): Promise<AttachmentUploadIntentView> {
    if (!this.storage.isConfigured()) {
      throw new ObjectStorageNotConfiguredError();
    }

    const tx = await this.requireAttachableMutableTransaction(
      input.workspaceId,
      input.transactionId,
    );

    const normalizedMime = input.contentType.trim().toLowerCase();
    if (!ALLOWED_ATTACHMENT_MIME_TYPES.includes(normalizedMime as AllowedAttachmentMimeType)) {
      throw new UnsupportedFileTypeError(
        'Solo se permiten imágenes (JPEG, PNG, WebP) o documentos PDF como evidencia.',
      );
    }

    if (input.sizeBytes <= 0 || input.sizeBytes > this.policy.maxSizeBytes) {
      throw new ObjectStorageSizeExceededError(this.policy.maxSizeBytes);
    }

    const confirmedCount = await this.attachments.countConfirmedForTransaction(
      input.workspaceId,
      tx.id,
    );
    if (confirmedCount >= this.policy.maxPerTransaction) {
      throw new AttachmentLimitExceededError(this.policy.maxPerTransaction);
    }

    const attachmentId = this.ids.generate();
    const originalFilename = sanitizeOriginalFilename(input.filename);
    const stagingKey = buildAttachmentStagingKey(input.workspaceId, attachmentId);

    const signed = await this.storage.getPresignedUploadUrl({
      key: stagingKey,
      contentType: normalizedMime,
      contentLength: input.sizeBytes,
      expiresInSeconds: this.policy.uploadPresignedUrlTtlSeconds,
    });

    await this.attachments.createPending({
      id: attachmentId,
      workspaceId: input.workspaceId,
      transactionId: tx.id,
      uploadedBy: input.actorUserId,
      originalFilename,
      contentType: normalizedMime,
      sizeBytes: input.sizeBytes,
      stagingKey,
      expiresAt: signed.expiresAt,
    });

    return {
      attachmentId,
      transactionId: tx.id,
      originalFilename,
      uploadUrl: signed.url,
      expiresAt: signed.expiresAt.toISOString(),
      maxSizeBytes: this.policy.maxSizeBytes,
      requiredHeaders: signed.requiredHeaders,
    };
  }

  async confirmUpload(input: {
    workspaceId: string;
    transactionId: string;
    attachmentId: string;
    actorUserId: string;
    auditMeta: RequestAuditMeta;
  }): Promise<TransactionAttachmentView> {
    if (!this.storage.isConfigured()) {
      throw new ObjectStorageNotConfiguredError();
    }

    const tx = await this.requireAttachableMutableTransaction(
      input.workspaceId,
      input.transactionId,
    );
    const existing = await this.attachments.findById(input.workspaceId, tx.id, input.attachmentId);
    if (!existing) {
      throw new AttachmentNotFoundError();
    }

    if (existing.status === 'CONFIRMED') {
      return toAttachmentView(existing, tx.reversedAt === null);
    }

    const now = this.clock.now();
    if (existing.status === 'REJECTED' || existing.expiresAt.getTime() <= now.getTime()) {
      await this.storage.deleteObject(existing.stagingKey);
      await this.attachments.markRejected(input.workspaceId, existing.id);
      throw new AttachmentUploadExpiredError();
    }

    const confirmedCount = await this.attachments.countConfirmedForTransaction(
      input.workspaceId,
      tx.id,
    );
    if (confirmedCount >= this.policy.maxPerTransaction) {
      await this.storage.deleteObject(existing.stagingKey);
      await this.attachments.markRejected(input.workspaceId, existing.id);
      throw new AttachmentLimitExceededError(this.policy.maxPerTransaction);
    }

    const staged = await this.storage.getObjectBuffer({
      key: existing.stagingKey,
      maxBytes: this.policy.maxSizeBytes,
    });

    if (!staged) {
      await this.attachments.markRejected(input.workspaceId, existing.id);
      throw new AttachmentUploadExpiredError();
    }

    let validated: Awaited<ReturnType<FileSecurityValidatorPort['validateAndSanitize']>>;
    try {
      validated = await this.validator.validateAndSanitize({
        buffer: staged.body,
        profile: 'TRANSACTION_ATTACHMENT',
        maxBytes: this.policy.maxSizeBytes,
        declaredContentType: staged.contentType ?? existing.contentType,
      });
    } catch (error) {
      // Limpia inmediatamente cualquier archivo inválido o malicioso de la cuarentena.
      await this.storage.deleteObject(existing.stagingKey);
      await this.attachments.markRejected(input.workspaceId, existing.id);
      throw error;
    }

    const finalKey = buildAttachmentFinalKey(input.workspaceId, existing.id, validated.extension);
    await this.storage.putObject({
      key: finalKey,
      body: validated.sanitizedBuffer,
      contentType: validated.contentType,
      contentDisposition: `attachment; filename="${existing.originalFilename}"`,
      metadata: {
        workspace_id: input.workspaceId,
        transaction_id: tx.id,
        attachment_id: existing.id,
        sha256: validated.sha256,
      },
    });

    await this.storage.deleteObject(existing.stagingKey);

    const confirmed = await this.attachments.markConfirmed({
      workspaceId: input.workspaceId,
      attachmentId: existing.id,
      contentType: validated.contentType,
      sizeBytes: validated.sizeBytes,
      sha256: validated.sha256,
      storageKey: finalKey,
      confirmedAt: now,
    });

    if (!confirmed) {
      throw new AttachmentNotFoundError();
    }

    await this.auditLogs.recordEvent({
      actorUserId: input.actorUserId,
      workspaceId: input.workspaceId,
      action: 'attachments:upload',
      resource: `transaction:${tx.id}:attachment:${confirmed.id}`,
      reason: `Evidencia confirmada: ${confirmed.originalFilename} (${confirmed.contentType}, ${confirmed.sizeBytes} bytes, sha256=${validated.sha256.slice(0, 12)})`,
      ipAddress: input.auditMeta.ipAddress,
      userAgent: input.auditMeta.userAgent,
    });

    return toAttachmentView(confirmed, tx.reversedAt === null);
  }

  async listAttachments(input: {
    workspaceId: string;
    transactionId: string;
  }): Promise<TransactionAttachmentView[]> {
    const tx = await this.transactions.findByIdInWorkspace(input.workspaceId, input.transactionId);
    if (!tx) {
      throw new TransactionNotFoundError();
    }

    const items = await this.attachments.listConfirmedForTransaction(input.workspaceId, tx.id);
    const canDelete = tx.reversedAt === null;
    return items.map((item) => toAttachmentView(item, canDelete));
  }

  async getDownloadUrl(input: {
    workspaceId: string;
    transactionId: string;
    attachmentId: string;
  }): Promise<AttachmentDownloadView> {
    if (!this.storage.isConfigured()) {
      throw new ObjectStorageNotConfiguredError();
    }

    const existing = await this.attachments.findById(
      input.workspaceId,
      input.transactionId,
      input.attachmentId,
    );
    if (existing?.status !== 'CONFIRMED' || !existing.storageKey) {
      throw new AttachmentNotFoundError();
    }

    const signed = await this.storage.getPresignedDownloadUrl({
      key: existing.storageKey,
      filename: existing.originalFilename,
      contentType: existing.contentType,
      disposition: 'attachment',
      expiresInSeconds: this.policy.downloadPresignedUrlTtlSeconds,
    });

    return {
      attachmentId: existing.id,
      transactionId: existing.transactionId,
      originalFilename: existing.originalFilename,
      contentType: existing.contentType,
      sizeBytes: existing.sizeBytes,
      downloadUrl: signed.url,
      downloadUrlExpiresAt: signed.expiresAt.toISOString(),
    };
  }

  async deleteAttachment(input: {
    workspaceId: string;
    transactionId: string;
    attachmentId: string;
    actorUserId: string;
    auditMeta: RequestAuditMeta;
  }): Promise<void> {
    const tx = await this.transactions.findByIdInWorkspace(input.workspaceId, input.transactionId);
    if (!tx) {
      throw new TransactionNotFoundError();
    }

    if (tx.reversedAt !== null) {
      throw new AttachmentTransactionReversedError();
    }

    const existing = await this.attachments.findById(input.workspaceId, tx.id, input.attachmentId);
    if (existing?.status !== 'CONFIRMED') {
      throw new AttachmentNotFoundError();
    }

    if (existing.storageKey && this.storage.isConfigured()) {
      await this.storage.deleteObject(existing.storageKey);
    }

    await this.attachments.deleteById(input.workspaceId, tx.id, existing.id);

    await this.auditLogs.recordEvent({
      actorUserId: input.actorUserId,
      workspaceId: input.workspaceId,
      action: 'attachments:delete',
      resource: `transaction:${tx.id}:attachment:${existing.id}`,
      reason: `Evidencia eliminada: ${existing.originalFilename}`,
      ipAddress: input.auditMeta.ipAddress,
      userAgent: input.auditMeta.userAgent,
    });
  }

  private async requireAttachableMutableTransaction(workspaceId: string, transactionId: string) {
    const tx = await this.transactions.findByIdInWorkspace(workspaceId, transactionId);
    if (!tx) {
      throw new TransactionNotFoundError();
    }

    if (!ATTACHABLE_TRANSACTION_TYPES.has(tx.type)) {
      throw new AttachmentNotAllowedForTransactionError();
    }

    if (tx.reversedAt !== null) {
      throw new AttachmentTransactionReversedError();
    }

    return tx;
  }
}
