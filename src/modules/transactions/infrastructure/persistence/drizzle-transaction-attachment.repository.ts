import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import {
  transactionAttachments,
  users,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type {
  TransactionAttachmentRecord,
  TransactionAttachmentWithAuthorRecord,
} from '../../domain/entities/transaction-attachment.js';
import type {
  ConfirmAttachmentInput,
  CreatePendingAttachmentInput,
  TransactionAttachmentRepository,
} from '../../domain/ports/transaction-attachment.repository.js';

function mapRow(row: typeof transactionAttachments.$inferSelect): TransactionAttachmentRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    transactionId: row.transactionId,
    uploadedBy: row.uploadedBy,
    status: row.status,
    originalFilename: row.originalFilename,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    stagingKey: row.stagingKey,
    storageKey: row.storageKey,
    expiresAt: row.expiresAt,
    confirmedAt: row.confirmedAt,
    createdAt: row.createdAt,
  };
}

@Injectable()
export class DrizzleTransactionAttachmentRepository implements TransactionAttachmentRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async createPending(input: CreatePendingAttachmentInput): Promise<TransactionAttachmentRecord> {
    const [inserted] = await this.db
      .insert(transactionAttachments)
      .values({
        id: input.id,
        workspaceId: input.workspaceId,
        transactionId: input.transactionId,
        uploadedBy: input.uploadedBy,
        status: 'PENDING',
        originalFilename: input.originalFilename,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        stagingKey: input.stagingKey,
        expiresAt: input.expiresAt,
      })
      .returning();

    if (!inserted) {
      throw new Error('No se pudo crear el registro temporal de adjunto.');
    }

    return mapRow(inserted);
  }

  async findById(
    workspaceId: string,
    transactionId: string,
    attachmentId: string,
  ): Promise<TransactionAttachmentWithAuthorRecord | null> {
    const [row] = await this.db
      .select({
        attachment: transactionAttachments,
        authorName: users.displayName,
        authorEmail: users.email,
      })
      .from(transactionAttachments)
      .leftJoin(users, eq(users.id, transactionAttachments.uploadedBy))
      .where(
        and(
          eq(transactionAttachments.workspaceId, workspaceId),
          eq(transactionAttachments.transactionId, transactionId),
          eq(transactionAttachments.id, attachmentId),
        ),
      )
      .limit(1);

    if (!row) {
      return null;
    }

    return {
      ...mapRow(row.attachment),
      uploadedByDisplayName: row.authorName ?? null,
      uploadedByEmail: row.authorEmail ?? null,
    };
  }

  async countConfirmedForTransaction(workspaceId: string, transactionId: string): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<string>`count(*)::text` })
      .from(transactionAttachments)
      .where(
        and(
          eq(transactionAttachments.workspaceId, workspaceId),
          eq(transactionAttachments.transactionId, transactionId),
          eq(transactionAttachments.status, 'CONFIRMED'),
        ),
      );

    return Number(row?.count ?? '0');
  }

  async countConfirmedByTransactionIds(
    workspaceId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (transactionIds.length === 0) {
      return map;
    }

    const rows = await this.db
      .select({
        transactionId: transactionAttachments.transactionId,
        count: sql<string>`count(*)::text`,
      })
      .from(transactionAttachments)
      .where(
        and(
          eq(transactionAttachments.workspaceId, workspaceId),
          inArray(transactionAttachments.transactionId, [...transactionIds]),
          eq(transactionAttachments.status, 'CONFIRMED'),
        ),
      )
      .groupBy(transactionAttachments.transactionId);

    for (const row of rows) {
      map.set(row.transactionId, Number(row.count));
    }

    return map;
  }

  async listConfirmedForTransaction(
    workspaceId: string,
    transactionId: string,
  ): Promise<TransactionAttachmentWithAuthorRecord[]> {
    const rows = await this.db
      .select({
        attachment: transactionAttachments,
        authorName: users.displayName,
        authorEmail: users.email,
      })
      .from(transactionAttachments)
      .leftJoin(users, eq(users.id, transactionAttachments.uploadedBy))
      .where(
        and(
          eq(transactionAttachments.workspaceId, workspaceId),
          eq(transactionAttachments.transactionId, transactionId),
          eq(transactionAttachments.status, 'CONFIRMED'),
        ),
      )
      .orderBy(asc(transactionAttachments.createdAt), asc(transactionAttachments.id));

    return rows.map((row) => ({
      ...mapRow(row.attachment),
      uploadedByDisplayName: row.authorName ?? null,
      uploadedByEmail: row.authorEmail ?? null,
    }));
  }

  async markConfirmed(
    input: ConfirmAttachmentInput,
  ): Promise<TransactionAttachmentWithAuthorRecord | null> {
    const [updated] = await this.db
      .update(transactionAttachments)
      .set({
        status: 'CONFIRMED',
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        sha256: input.sha256,
        storageKey: input.storageKey,
        confirmedAt: input.confirmedAt,
      })
      .where(
        and(
          eq(transactionAttachments.workspaceId, input.workspaceId),
          eq(transactionAttachments.id, input.attachmentId),
        ),
      )
      .returning();

    if (!updated) {
      return null;
    }

    return this.findById(updated.workspaceId, updated.transactionId, updated.id);
  }

  async markRejected(workspaceId: string, attachmentId: string): Promise<void> {
    await this.db
      .update(transactionAttachments)
      .set({ status: 'REJECTED' })
      .where(
        and(
          eq(transactionAttachments.workspaceId, workspaceId),
          eq(transactionAttachments.id, attachmentId),
        ),
      );
  }

  async deleteById(
    workspaceId: string,
    transactionId: string,
    attachmentId: string,
  ): Promise<boolean> {
    const deleted = await this.db
      .delete(transactionAttachments)
      .where(
        and(
          eq(transactionAttachments.workspaceId, workspaceId),
          eq(transactionAttachments.transactionId, transactionId),
          eq(transactionAttachments.id, attachmentId),
        ),
      )
      .returning({ id: transactionAttachments.id });

    return deleted.length > 0;
  }
}
