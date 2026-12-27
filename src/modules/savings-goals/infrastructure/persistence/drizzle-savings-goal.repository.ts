import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import {
  goalContributions,
  journalEntries,
  ledgerAccounts,
  savingsGoals,
  transactions,
} from '../../../../shared/infrastructure/database/schema/index.js';
import { PostingService } from '../../../ledger/domain/services/posting.service.js';
import type {
  GoalContributionRecord,
  SavingsGoalPriority,
  SavingsGoalRecord,
  SavingsGoalStatus,
} from '../../domain/entities/savings-goal.js';
import { GoalTransactionInvalidError } from '../../domain/errors/savings-goal.errors.js';
import type {
  CreateSavingsGoalInput,
  RecordGoalMovementInput,
  SavingsGoalRepository,
  UpdateSavingsGoalInput,
} from '../../domain/ports/savings-goal.repository.js';

const GOAL_COLUMNS = {
  id: savingsGoals.id,
  workspaceId: savingsGoals.workspaceId,
  accountId: savingsGoals.accountId,
  ledgerAccountId: savingsGoals.ledgerAccountId,
  name: savingsGoals.name,
  description: savingsGoals.description,
  targetAmount: savingsGoals.targetAmount,
  currency: savingsGoals.currency,
  targetDate: savingsGoals.targetDate,
  priority: savingsGoals.priority,
  status: savingsGoals.status,
  createdAt: savingsGoals.createdAt,
  updatedAt: savingsGoals.updatedAt,
};

const CONTRIBUTION_COLUMNS = {
  id: goalContributions.id,
  workspaceId: goalContributions.workspaceId,
  goalId: goalContributions.goalId,
  transactionId: goalContributions.transactionId,
  accountId: goalContributions.accountId,
  kind: goalContributions.kind,
  amount: goalContributions.amount,
  occurredAt: goalContributions.occurredAt,
  notes: goalContributions.notes,
  createdAt: goalContributions.createdAt,
};

@Injectable()
export class DrizzleSavingsGoalRepository implements SavingsGoalRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async create(input: CreateSavingsGoalInput): Promise<SavingsGoalRecord> {
    return this.db.transaction(async (tx) => {
      const [ledger] = await tx
        .insert(ledgerAccounts)
        .values({
          workspaceId: input.workspaceId,
          name: `GOAL:${input.name}`,
          kind: 'EQUITY',
          currency: input.currency,
          isSystem: false,
        })
        .returning({ id: ledgerAccounts.id });

      const [created] = await tx
        .insert(savingsGoals)
        .values({
          workspaceId: input.workspaceId,
          accountId: input.accountId,
          ledgerAccountId: (ledger as { id: string }).id,
          name: input.name,
          description: input.description,
          targetAmount: input.targetAmount,
          currency: input.currency,
          targetDate: input.targetDate,
          priority: input.priority,
          status: 'ACTIVE',
        })
        .returning(GOAL_COLUMNS);

      return created as SavingsGoalRecord;
    });
  }

  async findByIdInWorkspace(
    workspaceId: string,
    goalId: string,
  ): Promise<SavingsGoalRecord | null> {
    const rows = await this.db
      .select(GOAL_COLUMNS)
      .from(savingsGoals)
      .where(and(eq(savingsGoals.workspaceId, workspaceId), eq(savingsGoals.id, goalId)))
      .limit(1);

    return (rows[0] as SavingsGoalRecord | undefined) ?? null;
  }

  async listForWorkspace(input: {
    workspaceId: string;
    status?: SavingsGoalStatus;
  }): Promise<SavingsGoalRecord[]> {
    const conditions = [eq(savingsGoals.workspaceId, input.workspaceId)];
    if (input.status) {
      conditions.push(eq(savingsGoals.status, input.status));
    }

    return this.db
      .select(GOAL_COLUMNS)
      .from(savingsGoals)
      .where(and(...conditions))
      .orderBy(desc(savingsGoals.priority), asc(savingsGoals.createdAt));
  }

  async update(input: UpdateSavingsGoalInput): Promise<SavingsGoalRecord | null> {
    const patch: {
      name?: string;
      description?: string | null;
      targetAmount?: bigint;
      targetDate?: Date | null;
      priority?: SavingsGoalPriority;
      status?: SavingsGoalStatus;
      updatedAt: Date;
    } = { updatedAt: new Date() };

    if (input.name !== undefined) {
      patch.name = input.name;
    }

    if (input.description !== undefined) {
      patch.description = input.description;
    }

    if (input.targetAmount !== undefined) {
      patch.targetAmount = input.targetAmount;
    }

    if (input.targetDate !== undefined) {
      patch.targetDate = input.targetDate;
    }

    if (input.priority !== undefined) {
      patch.priority = input.priority;
    }

    if (input.status !== undefined) {
      patch.status = input.status;
    }

    const rows = await this.db
      .update(savingsGoals)
      .set(patch)
      .where(
        and(eq(savingsGoals.workspaceId, input.workspaceId), eq(savingsGoals.id, input.goalId)),
      )
      .returning(GOAL_COLUMNS);

    return (rows[0] as SavingsGoalRecord | undefined) ?? null;
  }

  async getAccumulatedByGoal(workspaceId: string): Promise<Map<string, bigint>> {
    const rows = await this.db
      .select({
        goalId: goalContributions.goalId,
        net: sql<string>`coalesce(sum(case when ${goalContributions.kind} = 'CONTRIBUTION' then ${goalContributions.amount} else -${goalContributions.amount} end), 0)::text`,
      })
      .from(goalContributions)
      .where(eq(goalContributions.workspaceId, workspaceId))
      .groupBy(goalContributions.goalId);

    const map = new Map<string, bigint>();
    for (const row of rows) {
      map.set(row.goalId, BigInt(row.net));
    }

    return map;
  }

  async getAllocatedByAccount(workspaceId: string, accountId: string): Promise<bigint> {
    const rows = await this.db
      .select({
        net: sql<string>`coalesce(sum(case when ${goalContributions.kind} = 'CONTRIBUTION' then ${goalContributions.amount} else -${goalContributions.amount} end), 0)::text`,
      })
      .from(goalContributions)
      .where(
        and(
          eq(goalContributions.workspaceId, workspaceId),
          eq(goalContributions.accountId, accountId),
        ),
      );

    return BigInt(rows[0]?.net ?? '0');
  }

  async getAllocatedForTransaction(transactionId: string): Promise<bigint> {
    const rows = await this.db
      .select({
        total: sql<string>`coalesce(sum(${goalContributions.amount}), 0)::text`,
      })
      .from(goalContributions)
      .where(
        and(
          eq(goalContributions.transactionId, transactionId),
          eq(goalContributions.kind, 'CONTRIBUTION'),
        ),
      );

    return BigInt(rows[0]?.total ?? '0');
  }

  async listContributions(workspaceId: string, goalId: string): Promise<GoalContributionRecord[]> {
    const rows = await this.db
      .select({
        ...CONTRIBUTION_COLUMNS,
        txAccountId: transactions.accountId,
        txDestinationAccountId: transactions.destinationAccountId,
      })
      .from(goalContributions)
      .innerJoin(transactions, eq(transactions.id, goalContributions.transactionId))
      .where(
        and(eq(goalContributions.workspaceId, workspaceId), eq(goalContributions.goalId, goalId)),
      )
      .orderBy(desc(goalContributions.occurredAt), desc(goalContributions.createdAt));

    return rows.map((row) => ({
      id: row.id,
      workspaceId: row.workspaceId,
      goalId: row.goalId,
      transactionId: row.transactionId,
      accountId: row.accountId,
      sourceAccountId: row.txAccountId,
      destinationAccountId: row.txDestinationAccountId ?? row.accountId,
      kind: row.kind,
      amount: row.amount,
      occurredAt: row.occurredAt,
      notes: row.notes,
      createdAt: row.createdAt,
    }));
  }

  async recordMovementAtomic(input: RecordGoalMovementInput): Promise<GoalContributionRecord> {
    if (input.newTransaction) {
      PostingService.validateBalanced(input.newTransaction.journalLines);
    }

    return this.db.transaction(async (tx) => {
      let transactionId = input.existingTransactionId;
      let sourceAccountId = input.accountId;
      let destinationAccountId = input.accountId;

      if (input.newTransaction) {
        sourceAccountId = input.newTransaction.accountId;
        destinationAccountId = input.newTransaction.destinationAccountId ?? input.accountId;

        const [insertedTx] = await tx
          .insert(transactions)
          .values({
            workspaceId: input.workspaceId,
            type: input.newTransaction.type,
            status: 'POSTED',
            accountId: input.newTransaction.accountId,
            destinationAccountId: input.newTransaction.destinationAccountId,
            categoryId: null,
            amount: input.newTransaction.amount,
            currency: input.newTransaction.currency,
            occurredAt: input.occurredAt,
            postedAt: input.occurredAt,
            description: input.newTransaction.description,
            notes: input.newTransaction.notes,
            reason: null,
            installments: null,
            idempotencyKey: input.newTransaction.idempotencyKey,
            createdByUserId: input.newTransaction.actorUserId,
          })
          .returning({ id: transactions.id });

        const resolvedTxId = (insertedTx as { id: string }).id;
        transactionId = resolvedTxId;

        const validated = PostingService.validateBalanced(input.newTransaction.journalLines);
        await tx.insert(journalEntries).values(
          validated.map((line) => ({
            workspaceId: input.workspaceId,
            transactionId: resolvedTxId,
            ledgerAccountId: line.ledgerAccountId,
            debit: line.debit,
            credit: line.credit,
            currency: line.currency,
          })),
        );
      } else if (transactionId) {
        const [existingTx] = await tx
          .select({
            accountId: transactions.accountId,
            destinationAccountId: transactions.destinationAccountId,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.workspaceId, input.workspaceId),
              eq(transactions.id, transactionId),
            ),
          )
          .limit(1);

        if (existingTx) {
          sourceAccountId = existingTx.accountId;
          destinationAccountId = existingTx.destinationAccountId ?? input.accountId;
        }
      }

      if (!transactionId) {
        throw new GoalTransactionInvalidError('Se requiere una transacción válida para la meta.');
      }

      const [contribution] = await tx
        .insert(goalContributions)
        .values({
          workspaceId: input.workspaceId,
          goalId: input.goalId,
          transactionId,
          accountId: input.accountId,
          kind: input.kind,
          amount: input.amount,
          occurredAt: input.occurredAt,
          notes: input.notes,
        })
        .returning(CONTRIBUTION_COLUMNS);

      await tx
        .update(savingsGoals)
        .set({
          status: input.nextStatus,
          updatedAt: input.occurredAt,
        })
        .where(eq(savingsGoals.id, input.goalId));

      return {
        ...(contribution as Omit<
          GoalContributionRecord,
          'sourceAccountId' | 'destinationAccountId'
        >),
        sourceAccountId,
        destinationAccountId,
      };
    });
  }
}
