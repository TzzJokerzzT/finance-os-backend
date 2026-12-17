import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import {
  debtPayments,
  debts,
  journalEntries,
  ledgerAccounts,
  transactions,
} from '../../../../shared/infrastructure/database/schema/index.js';
import { PostingService } from '../../../ledger/domain/services/posting.service.js';
import type { DebtPaymentRecord, DebtRecord, DebtStatus } from '../../domain/entities/debt.js';
import type {
  CreateDebtInput,
  DebtRepository,
  RegisterDebtPaymentRepoInput,
  UpdateDebtInput,
} from '../../domain/ports/debt.repository.js';

const DEBT_COLUMNS = {
  id: debts.id,
  workspaceId: debts.workspaceId,
  ledgerAccountId: debts.ledgerAccountId,
  name: debts.name,
  creditor: debts.creditor,
  type: debts.type,
  currency: debts.currency,
  initialPrincipal: debts.initialPrincipal,
  annualRateBps: debts.annualRateBps,
  interestMethod: debts.interestMethod,
  installmentAmount: debts.installmentAmount,
  frequency: debts.frequency,
  totalInstallments: debts.totalInstallments,
  startDate: debts.startDate,
  nextDueDate: debts.nextDueDate,
  status: debts.status,
  notes: debts.notes,
  createdAt: debts.createdAt,
  updatedAt: debts.updatedAt,
};

const DEBT_PAYMENT_COLUMNS = {
  id: debtPayments.id,
  workspaceId: debtPayments.workspaceId,
  debtId: debtPayments.debtId,
  transactionId: debtPayments.transactionId,
  sourceAccountId: debtPayments.sourceAccountId,
  totalAmount: debtPayments.totalAmount,
  principalAmount: debtPayments.principalAmount,
  interestAmount: debtPayments.interestAmount,
  insuranceAmount: debtPayments.insuranceAmount,
  feesAmount: debtPayments.feesAmount,
  occurredAt: debtPayments.occurredAt,
  notes: debtPayments.notes,
  createdAt: debtPayments.createdAt,
};

@Injectable()
export class DrizzleDebtRepository implements DebtRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async create(input: CreateDebtInput): Promise<DebtRecord> {
    return this.db.transaction(async (tx) => {
      const [ledger] = await tx
        .insert(ledgerAccounts)
        .values({
          workspaceId: input.workspaceId,
          name: `DEBT:${input.name}`,
          kind: 'LIABILITY',
          currency: input.currency,
          isSystem: false,
        })
        .returning({ id: ledgerAccounts.id });

      const [created] = await tx
        .insert(debts)
        .values({
          workspaceId: input.workspaceId,
          ledgerAccountId: (ledger as { id: string }).id,
          name: input.name,
          creditor: input.creditor,
          type: input.type,
          currency: input.currency,
          initialPrincipal: input.initialPrincipal,
          annualRateBps: input.annualRateBps,
          interestMethod: input.interestMethod,
          installmentAmount: input.installmentAmount,
          frequency: input.frequency,
          totalInstallments: input.totalInstallments,
          startDate: input.startDate,
          nextDueDate: input.nextDueDate,
          status: 'ACTIVE',
          notes: input.notes,
        })
        .returning(DEBT_COLUMNS);

      return created as DebtRecord;
    });
  }

  async findByIdInWorkspace(workspaceId: string, debtId: string): Promise<DebtRecord | null> {
    const rows = await this.db
      .select(DEBT_COLUMNS)
      .from(debts)
      .where(and(eq(debts.workspaceId, workspaceId), eq(debts.id, debtId)))
      .limit(1);

    return (rows[0] as DebtRecord | undefined) ?? null;
  }

  async listForWorkspace(input: {
    workspaceId: string;
    status?: DebtStatus;
  }): Promise<DebtRecord[]> {
    const conditions = [eq(debts.workspaceId, input.workspaceId)];
    if (input.status) {
      conditions.push(eq(debts.status, input.status));
    }

    return this.db
      .select(DEBT_COLUMNS)
      .from(debts)
      .where(and(...conditions))
      .orderBy(asc(debts.nextDueDate), asc(debts.name));
  }

  async update(input: UpdateDebtInput): Promise<DebtRecord | null> {
    const patch: {
      name?: string;
      creditor?: string;
      status?: DebtStatus;
      notes?: string | null;
      updatedAt: Date;
    } = { updatedAt: new Date() };

    if (input.name !== undefined) {
      patch.name = input.name;
    }

    if (input.creditor !== undefined) {
      patch.creditor = input.creditor;
    }

    if (input.status !== undefined) {
      patch.status = input.status;
    }

    if (input.notes !== undefined) {
      patch.notes = input.notes;
    }

    const rows = await this.db
      .update(debts)
      .set(patch)
      .where(and(eq(debts.workspaceId, input.workspaceId), eq(debts.id, input.debtId)))
      .returning(DEBT_COLUMNS);

    return (rows[0] as DebtRecord | undefined) ?? null;
  }

  async getPaidPrincipalByDebt(
    workspaceId: string,
  ): Promise<Map<string, { paidPrincipal: bigint; paymentCount: number }>> {
    const rows = await this.db
      .select({
        debtId: debtPayments.debtId,
        paidSum: sql<string>`coalesce(sum(${debtPayments.principalAmount}), 0)::text`,
        count: sql<string>`count(*)::text`,
      })
      .from(debtPayments)
      .where(eq(debtPayments.workspaceId, workspaceId))
      .groupBy(debtPayments.debtId);

    const map = new Map<string, { paidPrincipal: bigint; paymentCount: number }>();
    for (const row of rows) {
      map.set(row.debtId, {
        paidPrincipal: BigInt(row.paidSum),
        paymentCount: Number(row.count),
      });
    }

    return map;
  }

  async listPayments(workspaceId: string, debtId: string): Promise<DebtPaymentRecord[]> {
    return this.db
      .select(DEBT_PAYMENT_COLUMNS)
      .from(debtPayments)
      .where(and(eq(debtPayments.workspaceId, workspaceId), eq(debtPayments.debtId, debtId)))
      .orderBy(desc(debtPayments.occurredAt), desc(debtPayments.createdAt));
  }

  async findPaymentByIdempotency(
    workspaceId: string,
    idempotencyKey: string,
  ): Promise<DebtPaymentRecord | null> {
    const existingTx = await this.db
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.workspaceId, workspaceId),
          eq(transactions.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);

    const txId = existingTx[0]?.id;
    if (!txId) {
      return null;
    }

    const rows = await this.db
      .select(DEBT_PAYMENT_COLUMNS)
      .from(debtPayments)
      .where(eq(debtPayments.transactionId, txId))
      .limit(1);

    return (rows[0] as DebtPaymentRecord | undefined) ?? null;
  }

  async registerPaymentAtomic(input: RegisterDebtPaymentRepoInput): Promise<DebtPaymentRecord> {
    const validatedLines = PostingService.validateBalanced(input.journalLines);

    return this.db.transaction(async (tx) => {
      const [insertedTx] = await tx
        .insert(transactions)
        .values({
          workspaceId: input.workspaceId,
          type: 'DEBT_PAYMENT',
          status: 'POSTED',
          accountId: input.sourceAccountId,
          destinationAccountId: null,
          categoryId: null,
          amount: input.totalAmount,
          currency: validatedLines[0]?.currency ?? 'COP',
          occurredAt: input.occurredAt,
          postedAt: input.occurredAt,
          description: input.description,
          notes: input.notes,
          reason: null,
          installments: null,
          idempotencyKey: input.idempotencyKey,
          createdByUserId: input.actorUserId,
        })
        .returning({ id: transactions.id });

      const transactionId = (insertedTx as { id: string }).id;

      await tx.insert(journalEntries).values(
        validatedLines.map((line) => ({
          workspaceId: input.workspaceId,
          transactionId,
          ledgerAccountId: line.ledgerAccountId,
          debit: line.debit,
          credit: line.credit,
          currency: line.currency,
        })),
      );

      const [payment] = await tx
        .insert(debtPayments)
        .values({
          workspaceId: input.workspaceId,
          debtId: input.debtId,
          transactionId,
          sourceAccountId: input.sourceAccountId,
          totalAmount: input.totalAmount,
          principalAmount: input.principalAmount,
          interestAmount: input.interestAmount,
          insuranceAmount: input.insuranceAmount,
          feesAmount: input.feesAmount,
          occurredAt: input.occurredAt,
          notes: input.notes,
        })
        .returning(DEBT_PAYMENT_COLUMNS);

      await tx
        .update(debts)
        .set({
          nextDueDate: input.nextDueDate,
          status: input.markPaidOff ? 'PAID_OFF' : 'ACTIVE',
          updatedAt: input.occurredAt,
        })
        .where(eq(debts.id, input.debtId));

      return payment as DebtPaymentRecord;
    });
  }
}
