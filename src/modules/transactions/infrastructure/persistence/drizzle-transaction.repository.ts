import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, type SQL, sql } from 'drizzle-orm';
import { InvalidMoneyAmountError } from '../../../../shared/domain/money.js';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import { isUniqueViolation } from '../../../../shared/infrastructure/database/errors.js';
import {
  journalEntries,
  transactions,
  transactionTags,
} from '../../../../shared/infrastructure/database/schema/index.js';
import { PostingService } from '../../../ledger/domain/services/posting.service.js';
import type {
  JournalEntryRecord,
  TransactionRecord,
  TransactionWithDetails,
} from '../../domain/entities/transaction.js';
import {
  TransactionAlreadyReversedError,
  TransactionImmutableError,
  TransactionNotFoundError,
} from '../../domain/errors/transaction.errors.js';
import type {
  CreateTransactionRepoInput,
  ListTransactionsFilter,
  TransactionRepository,
  UpdateDraftRepoInput,
} from '../../domain/ports/transaction.repository.js';

interface CursorPayload {
  v: string;
  id: string;
}

function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function decodeCursor(raw: string): CursorPayload {
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, 'base64url').toString('utf8'),
    ) as Partial<CursorPayload>;

    if (typeof parsed.v !== 'string' || typeof parsed.id !== 'string') {
      throw new Error('Cursor inválido');
    }

    return { v: parsed.v, id: parsed.id };
  } catch {
    throw new InvalidMoneyAmountError('El cursor de paginación no es válido.');
  }
}

const TRANSACTION_COLUMNS = {
  id: transactions.id,
  workspaceId: transactions.workspaceId,
  type: transactions.type,
  status: transactions.status,
  accountId: transactions.accountId,
  destinationAccountId: transactions.destinationAccountId,
  categoryId: transactions.categoryId,
  amount: transactions.amount,
  currency: transactions.currency,
  occurredAt: transactions.occurredAt,
  postedAt: transactions.postedAt,
  description: transactions.description,
  notes: transactions.notes,
  reason: transactions.reason,
  installments: transactions.installments,
  idempotencyKey: transactions.idempotencyKey,
  reversalOfId: transactions.reversalOfId,
  replacedById: transactions.replacedById,
  reversedAt: transactions.reversedAt,
  createdByUserId: transactions.createdByUserId,
  createdAt: transactions.createdAt,
  updatedAt: transactions.updatedAt,
};

type DbExecutor = Pick<Database, 'select' | 'insert' | 'update' | 'delete'>;

@Injectable()
export class DrizzleTransactionRepository implements TransactionRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findByIdInWorkspace(
    workspaceId: string,
    transactionId: string,
  ): Promise<TransactionWithDetails | null> {
    const rows = await this.db
      .select(TRANSACTION_COLUMNS)
      .from(transactions)
      .where(and(eq(transactions.workspaceId, workspaceId), eq(transactions.id, transactionId)))
      .limit(1);

    const row = rows[0];

    if (!row) {
      return null;
    }

    return this.hydrateOne(this.db, row);
  }

  async findByIdempotencyKey(
    workspaceId: string,
    idempotencyKey: string,
  ): Promise<TransactionWithDetails | null> {
    const rows = await this.db
      .select(TRANSACTION_COLUMNS)
      .from(transactions)
      .where(
        and(
          eq(transactions.workspaceId, workspaceId),
          eq(transactions.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);

    const row = rows[0];

    if (!row) {
      return null;
    }

    return this.hydrateOne(this.db, row);
  }

  async createAtomic(input: CreateTransactionRepoInput): Promise<TransactionWithDetails> {
    if (input.status === 'POSTED') {
      PostingService.validateBalanced(input.journalLines);
    }

    try {
      return await this.db.transaction(async (tx) => {
        return this.insertInTx(tx, input);
      });
    } catch (error) {
      if (isUniqueViolation(error) && input.idempotencyKey) {
        const existing = await this.findByIdempotencyKey(input.workspaceId, input.idempotencyKey);

        if (existing) {
          return existing;
        }
      }

      throw error;
    }
  }

  async updateDraftAtomic(input: UpdateDraftRepoInput): Promise<TransactionWithDetails | null> {
    return this.db.transaction(async (tx) => {
      const existingRows = await tx
        .select(TRANSACTION_COLUMNS)
        .from(transactions)
        .where(
          and(
            eq(transactions.workspaceId, input.workspaceId),
            eq(transactions.id, input.transactionId),
          ),
        )
        .limit(1);

      const existing = existingRows[0];

      if (!existing) {
        return null;
      }

      if (existing.status !== 'DRAFT') {
        throw new TransactionImmutableError();
      }

      const patch: {
        accountId?: string;
        destinationAccountId?: string | null;
        categoryId?: string | null;
        amount?: bigint;
        occurredAt?: Date;
        description?: string;
        notes?: string | null;
        updatedAt: Date;
      } = { updatedAt: new Date() };

      if (input.accountId !== undefined) {
        patch.accountId = input.accountId;
      }
      if (input.destinationAccountId !== undefined) {
        patch.destinationAccountId = input.destinationAccountId;
      }
      if (input.categoryId !== undefined) {
        patch.categoryId = input.categoryId;
      }
      if (input.amount !== undefined) {
        patch.amount = input.amount;
      }
      if (input.occurredAt !== undefined) {
        patch.occurredAt = input.occurredAt;
      }
      if (input.description !== undefined) {
        patch.description = input.description;
      }
      if (input.notes !== undefined) {
        patch.notes = input.notes;
      }

      const [updated] = await tx
        .update(transactions)
        .set(patch)
        .where(eq(transactions.id, existing.id))
        .returning(TRANSACTION_COLUMNS);

      if (input.tags !== undefined) {
        await tx.delete(transactionTags).where(eq(transactionTags.transactionId, existing.id));

        if (input.tags.length > 0) {
          await tx
            .insert(transactionTags)
            .values(input.tags.map((tag) => ({ transactionId: existing.id, tag })));
        }
      }

      return this.hydrateOne(tx, updated as TransactionRecord);
    });
  }

  async deleteDraft(workspaceId: string, transactionId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const existingRows = await tx
        .select({ id: transactions.id, status: transactions.status })
        .from(transactions)
        .where(and(eq(transactions.workspaceId, workspaceId), eq(transactions.id, transactionId)))
        .limit(1);

      const existing = existingRows[0];

      if (!existing) {
        return false;
      }

      if (existing.status !== 'DRAFT') {
        throw new TransactionImmutableError();
      }

      await tx.delete(transactions).where(eq(transactions.id, existing.id));
      return true;
    });
  }

  async publishDraftAtomic(input: {
    workspaceId: string;
    transactionId: string;
    postedAt: Date;
    journalLines: readonly {
      ledgerAccountId: string;
      debit: bigint;
      credit: bigint;
      currency: string;
    }[];
  }): Promise<TransactionWithDetails> {
    const validatedLines = PostingService.validateBalanced(input.journalLines);

    return this.db.transaction(async (tx) => {
      const existingRows = await tx
        .select(TRANSACTION_COLUMNS)
        .from(transactions)
        .where(
          and(
            eq(transactions.workspaceId, input.workspaceId),
            eq(transactions.id, input.transactionId),
          ),
        )
        .limit(1);

      const existing = existingRows[0];

      if (!existing) {
        throw new TransactionNotFoundError();
      }

      if (existing.status === 'POSTED') {
        return this.hydrateOne(tx, existing);
      }

      const [updated] = await tx
        .update(transactions)
        .set({
          status: 'POSTED',
          postedAt: input.postedAt,
          updatedAt: input.postedAt,
        })
        .where(eq(transactions.id, existing.id))
        .returning(TRANSACTION_COLUMNS);

      const insertedEntries = await tx
        .insert(journalEntries)
        .values(
          validatedLines.map((line) => ({
            workspaceId: input.workspaceId,
            transactionId: existing.id,
            ledgerAccountId: line.ledgerAccountId,
            debit: line.debit,
            credit: line.credit,
            currency: line.currency,
          })),
        )
        .returning({
          id: journalEntries.id,
          workspaceId: journalEntries.workspaceId,
          transactionId: journalEntries.transactionId,
          ledgerAccountId: journalEntries.ledgerAccountId,
          debit: journalEntries.debit,
          credit: journalEntries.credit,
          currency: journalEntries.currency,
          createdAt: journalEntries.createdAt,
        });

      const tagRows = await tx
        .select({ tag: transactionTags.tag })
        .from(transactionTags)
        .where(eq(transactionTags.transactionId, existing.id))
        .orderBy(asc(transactionTags.tag));

      return {
        ...(updated as TransactionRecord),
        tags: tagRows.map((row) => row.tag),
        journalEntries: insertedEntries,
      };
    });
  }

  async reverseAtomic(input: {
    workspaceId: string;
    originalId: string;
    reversalTx: CreateTransactionRepoInput & { reversalOfId: string };
    replacementTx?: CreateTransactionRepoInput;
  }): Promise<{
    reversal: TransactionWithDetails;
    replacement: TransactionWithDetails | null;
  }> {
    PostingService.validateBalanced(input.reversalTx.journalLines);

    if (input.replacementTx && input.replacementTx.status === 'POSTED') {
      PostingService.validateBalanced(input.replacementTx.journalLines);
    }

    try {
      return await this.db.transaction(async (tx) => {
        const originalRows = await tx
          .select(TRANSACTION_COLUMNS)
          .from(transactions)
          .where(
            and(
              eq(transactions.workspaceId, input.workspaceId),
              eq(transactions.id, input.originalId),
            ),
          )
          .limit(1);

        const original = originalRows[0];

        if (!original) {
          throw new TransactionNotFoundError();
        }

        if (original.reversedAt !== null) {
          throw new TransactionAlreadyReversedError();
        }

        const reversal = await this.insertInTx(tx, {
          ...input.reversalTx,
          reversalOfId: input.reversalTx.reversalOfId,
        });

        const replacement = input.replacementTx
          ? await this.insertInTx(tx, input.replacementTx)
          : null;

        await tx
          .update(transactions)
          .set({
            reversedAt: input.reversalTx.postedAt ?? new Date(),
            replacedById: replacement?.id ?? null,
            updatedAt: new Date(),
          })
          .where(eq(transactions.id, original.id));

        return { reversal, replacement };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new TransactionAlreadyReversedError();
      }

      throw error;
    }
  }

  async listPaginated(
    workspaceId: string,
    filter: ListTransactionsFilter,
  ): Promise<{ items: TransactionWithDetails[]; nextCursor: string | null }> {
    const conditions: SQL[] = [eq(transactions.workspaceId, workspaceId)];

    if (filter.from) {
      conditions.push(gte(transactions.occurredAt, filter.from));
    }

    if (filter.to) {
      conditions.push(lte(transactions.occurredAt, filter.to));
    }

    if (filter.type) {
      conditions.push(eq(transactions.type, filter.type));
    }

    if (filter.accountId) {
      const matchAccount = or(
        eq(transactions.accountId, filter.accountId),
        eq(transactions.destinationAccountId, filter.accountId),
      );
      if (matchAccount) {
        conditions.push(matchAccount);
      }
    }

    if (filter.categoryId) {
      conditions.push(eq(transactions.categoryId, filter.categoryId));
    }

    if (filter.status) {
      conditions.push(eq(transactions.status, filter.status));
    }

    if (filter.search) {
      const pattern = `%${filter.search}%`;
      const searchCond = or(
        ilike(transactions.description, pattern),
        ilike(transactions.notes, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    if (filter.cursor) {
      const cursor = decodeCursor(filter.cursor);

      if (filter.sortBy === 'occurredAt') {
        const cursorDate = new Date(cursor.v);
        if (Number.isNaN(cursorDate.getTime())) {
          throw new InvalidMoneyAmountError('El cursor de paginación no es válido.');
        }

        const cursorIso = cursorDate.toISOString();
        const cond =
          filter.sortDir === 'desc'
            ? sql`(${transactions.occurredAt}, ${transactions.id}) < (${cursorIso}::timestamptz, ${cursor.id}::uuid)`
            : sql`(${transactions.occurredAt}, ${transactions.id}) > (${cursorIso}::timestamptz, ${cursor.id}::uuid)`;
        conditions.push(cond);
      } else {
        let cursorAmount: bigint;
        try {
          cursorAmount = BigInt(cursor.v);
        } catch {
          throw new InvalidMoneyAmountError('El cursor de paginación no es válido.');
        }

        const cursorAmountStr = cursorAmount.toString();
        const cond =
          filter.sortDir === 'desc'
            ? sql`(${transactions.amount}, ${transactions.id}) < (${cursorAmountStr}::bigint, ${cursor.id}::uuid)`
            : sql`(${transactions.amount}, ${transactions.id}) > (${cursorAmountStr}::bigint, ${cursor.id}::uuid)`;
        conditions.push(cond);
      }
    }

    const orderCols =
      filter.sortBy === 'occurredAt'
        ? filter.sortDir === 'desc'
          ? [desc(transactions.occurredAt), desc(transactions.id)]
          : [asc(transactions.occurredAt), asc(transactions.id)]
        : filter.sortDir === 'desc'
          ? [desc(transactions.amount), desc(transactions.id)]
          : [asc(transactions.amount), asc(transactions.id)];

    const rows = await this.db
      .select(TRANSACTION_COLUMNS)
      .from(transactions)
      .where(and(...conditions))
      .orderBy(...orderCols)
      .limit(filter.limit + 1);

    const hasMore = rows.length > filter.limit;
    const pageRows = hasMore ? rows.slice(0, filter.limit) : rows;
    const hydrated = await this.hydrateMany(this.db, pageRows);

    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({
            v:
              filter.sortBy === 'occurredAt'
                ? last.occurredAt.toISOString()
                : last.amount.toString(),
            id: last.id,
          })
        : null;

    return { items: hydrated, nextCursor };
  }

  private async insertInTx(
    tx: DbExecutor,
    input: CreateTransactionRepoInput & { reversalOfId?: string | null },
  ): Promise<TransactionWithDetails> {
    const [inserted] = await tx
      .insert(transactions)
      .values({
        workspaceId: input.workspaceId,
        type: input.type,
        status: input.status,
        accountId: input.accountId,
        destinationAccountId: input.destinationAccountId,
        categoryId: input.categoryId,
        amount: input.amount,
        currency: input.currency,
        occurredAt: input.occurredAt,
        postedAt: input.postedAt,
        description: input.description,
        notes: input.notes,
        reason: input.reason,
        installments: input.installments,
        idempotencyKey: input.idempotencyKey,
        reversalOfId: input.reversalOfId ?? null,
        createdByUserId: input.createdByUserId,
      })
      .returning(TRANSACTION_COLUMNS);

    const record = inserted as TransactionRecord;

    if (input.tags.length > 0) {
      await tx
        .insert(transactionTags)
        .values(input.tags.map((tag) => ({ transactionId: record.id, tag })));
    }

    if (input.onBeforeEntriesInsert) {
      await input.onBeforeEntriesInsert();
    }

    let insertedEntries: JournalEntryRecord[] = [];

    if (input.status === 'POSTED') {
      const validated = PostingService.validateBalanced(input.journalLines);
      insertedEntries = await tx
        .insert(journalEntries)
        .values(
          validated.map((line) => ({
            workspaceId: input.workspaceId,
            transactionId: record.id,
            ledgerAccountId: line.ledgerAccountId,
            debit: line.debit,
            credit: line.credit,
            currency: line.currency,
          })),
        )
        .returning({
          id: journalEntries.id,
          workspaceId: journalEntries.workspaceId,
          transactionId: journalEntries.transactionId,
          ledgerAccountId: journalEntries.ledgerAccountId,
          debit: journalEntries.debit,
          credit: journalEntries.credit,
          currency: journalEntries.currency,
          createdAt: journalEntries.createdAt,
        });
    }

    return {
      ...record,
      tags: [...input.tags].sort(),
      journalEntries: insertedEntries,
    };
  }

  private async hydrateOne(
    executor: DbExecutor,
    row: TransactionRecord,
  ): Promise<TransactionWithDetails> {
    const [hydrated] = await this.hydrateMany(executor, [row]);
    return hydrated as TransactionWithDetails;
  }

  private async hydrateMany(
    executor: DbExecutor,
    rows: readonly TransactionRecord[],
  ): Promise<TransactionWithDetails[]> {
    if (rows.length === 0) {
      return [];
    }

    const ids = rows.map((row) => row.id);

    const tagRows = await executor
      .select({
        transactionId: transactionTags.transactionId,
        tag: transactionTags.tag,
      })
      .from(transactionTags)
      .where(inArray(transactionTags.transactionId, ids))
      .orderBy(asc(transactionTags.tag));

    const entryRows = await executor
      .select({
        id: journalEntries.id,
        workspaceId: journalEntries.workspaceId,
        transactionId: journalEntries.transactionId,
        ledgerAccountId: journalEntries.ledgerAccountId,
        debit: journalEntries.debit,
        credit: journalEntries.credit,
        currency: journalEntries.currency,
        createdAt: journalEntries.createdAt,
      })
      .from(journalEntries)
      .where(inArray(journalEntries.transactionId, ids))
      .orderBy(asc(journalEntries.createdAt), asc(journalEntries.id));

    const tagsByTx = new Map<string, string[]>();
    for (const row of tagRows) {
      const list = tagsByTx.get(row.transactionId) ?? [];
      list.push(row.tag);
      tagsByTx.set(row.transactionId, list);
    }

    const entriesByTx = new Map<string, JournalEntryRecord[]>();
    for (const row of entryRows) {
      const list = entriesByTx.get(row.transactionId) ?? [];
      list.push(row);
      entriesByTx.set(row.transactionId, list);
    }

    return rows.map((row) => ({
      ...row,
      tags: tagsByTx.get(row.id) ?? [],
      journalEntries: entriesByTx.get(row.id) ?? [],
    }));
  }
}
