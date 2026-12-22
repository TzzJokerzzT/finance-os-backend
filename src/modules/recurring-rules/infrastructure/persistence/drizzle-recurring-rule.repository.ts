import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import {
  recurringExecutions,
  recurringRules,
  transactions,
  userPreferences,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type {
  RecurringExecutionRecord,
  RecurringExecutionStatus,
  RecurringRuleRecord,
  RecurringRuleStatus,
} from '../../domain/entities/recurring-rule.js';
import type {
  CreateRecurringRuleInput,
  RecurringRuleRepository,
  UpdateRecurringRuleInput,
} from '../../domain/ports/recurring-rule.repository.js';

const RULE_COLUMNS = {
  id: recurringRules.id,
  workspaceId: recurringRules.workspaceId,
  type: recurringRules.type,
  accountId: recurringRules.accountId,
  destinationAccountId: recurringRules.destinationAccountId,
  categoryId: recurringRules.categoryId,
  amount: recurringRules.amount,
  currency: recurringRules.currency,
  description: recurringRules.description,
  notes: recurringRules.notes,
  frequency: recurringRules.frequency,
  intervalDays: recurringRules.intervalDays,
  timezone: recurringRules.timezone,
  startDate: recurringRules.startDate,
  endDate: recurringRules.endDate,
  nextOccurrenceAt: recurringRules.nextOccurrenceAt,
  status: recurringRules.status,
  createdByUserId: recurringRules.createdByUserId,
  createdAt: recurringRules.createdAt,
  updatedAt: recurringRules.updatedAt,
};

const EXECUTION_COLUMNS = {
  id: recurringExecutions.id,
  workspaceId: recurringExecutions.workspaceId,
  ruleId: recurringExecutions.ruleId,
  executionKey: recurringExecutions.executionKey,
  scheduledFor: recurringExecutions.scheduledFor,
  transactionId: recurringExecutions.transactionId,
  status: recurringExecutions.status,
  resolvedAt: recurringExecutions.resolvedAt,
  createdAt: recurringExecutions.createdAt,
};

@Injectable()
export class DrizzleRecurringRuleRepository implements RecurringRuleRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async getDefaultTimezone(userId: string): Promise<string> {
    const rows = await this.db
      .select({ timezone: userPreferences.timezone })
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId))
      .limit(1);

    return rows[0]?.timezone ?? 'America/Bogota';
  }

  async createRule(input: CreateRecurringRuleInput): Promise<RecurringRuleRecord> {
    const [created] = await this.db
      .insert(recurringRules)
      .values({
        workspaceId: input.workspaceId,
        type: input.type,
        accountId: input.accountId,
        destinationAccountId: input.destinationAccountId,
        categoryId: input.categoryId,
        amount: input.amount,
        currency: input.currency,
        description: input.description,
        notes: input.notes,
        frequency: input.frequency,
        intervalDays: input.intervalDays,
        timezone: input.timezone,
        startDate: input.startDate,
        endDate: input.endDate,
        nextOccurrenceAt: input.nextOccurrenceAt,
        status: 'ACTIVE',
        createdByUserId: input.createdByUserId,
      })
      .returning(RULE_COLUMNS);

    return created as RecurringRuleRecord;
  }

  async findRuleByIdInWorkspace(
    workspaceId: string,
    ruleId: string,
  ): Promise<RecurringRuleRecord | null> {
    const rows = await this.db
      .select(RULE_COLUMNS)
      .from(recurringRules)
      .where(and(eq(recurringRules.workspaceId, workspaceId), eq(recurringRules.id, ruleId)))
      .limit(1);

    return (rows[0] as RecurringRuleRecord | undefined) ?? null;
  }

  async listRules(input: {
    workspaceId: string;
    status?: RecurringRuleStatus;
  }): Promise<RecurringRuleRecord[]> {
    const conditions = [eq(recurringRules.workspaceId, input.workspaceId)];
    if (input.status) {
      conditions.push(eq(recurringRules.status, input.status));
    }

    return this.db
      .select(RULE_COLUMNS)
      .from(recurringRules)
      .where(and(...conditions))
      .orderBy(asc(recurringRules.nextOccurrenceAt), asc(recurringRules.description)) as Promise<
      RecurringRuleRecord[]
    >;
  }

  async updateRule(input: UpdateRecurringRuleInput): Promise<RecurringRuleRecord | null> {
    const patch: {
      amount?: bigint;
      description?: string;
      notes?: string | null;
      status?: RecurringRuleStatus;
      endDate?: Date | null;
      updatedAt: Date;
    } = { updatedAt: new Date() };

    if (input.amount !== undefined) {
      patch.amount = input.amount;
    }

    if (input.description !== undefined) {
      patch.description = input.description;
    }

    if (input.notes !== undefined) {
      patch.notes = input.notes;
    }

    if (input.status !== undefined) {
      patch.status = input.status;
    }

    if (input.endDate !== undefined) {
      patch.endDate = input.endDate;
    }

    const rows = await this.db
      .update(recurringRules)
      .set(patch)
      .where(
        and(eq(recurringRules.workspaceId, input.workspaceId), eq(recurringRules.id, input.ruleId)),
      )
      .returning(RULE_COLUMNS);

    return (rows[0] as RecurringRuleRecord | undefined) ?? null;
  }

  async advanceRuleSchedule(input: {
    ruleId: string;
    nextOccurrenceAt: Date;
    status: RecurringRuleStatus;
    updatedAt: Date;
  }): Promise<void> {
    await this.db
      .update(recurringRules)
      .set({
        nextOccurrenceAt: input.nextOccurrenceAt,
        status: input.status,
        updatedAt: input.updatedAt,
      })
      .where(eq(recurringRules.id, input.ruleId));
  }

  async listExecutions(input: {
    workspaceId: string;
    status?: RecurringExecutionStatus;
    ruleId?: string;
  }): Promise<RecurringExecutionRecord[]> {
    const conditions = [eq(recurringExecutions.workspaceId, input.workspaceId)];

    if (input.status) {
      conditions.push(eq(recurringExecutions.status, input.status));
    }

    if (input.ruleId) {
      conditions.push(eq(recurringExecutions.ruleId, input.ruleId));
    }

    return this.db
      .select(EXECUTION_COLUMNS)
      .from(recurringExecutions)
      .where(and(...conditions))
      .orderBy(desc(recurringExecutions.scheduledFor), desc(recurringExecutions.createdAt));
  }

  async findExecutionByIdInWorkspace(
    workspaceId: string,
    executionId: string,
  ): Promise<RecurringExecutionRecord | null> {
    const rows = await this.db
      .select(EXECUTION_COLUMNS)
      .from(recurringExecutions)
      .where(
        and(
          eq(recurringExecutions.workspaceId, workspaceId),
          eq(recurringExecutions.id, executionId),
        ),
      )
      .limit(1);

    return (rows[0] as RecurringExecutionRecord | undefined) ?? null;
  }

  async createPendingExecutionIdempotent(input: {
    rule: RecurringRuleRecord;
    scheduledFor: Date;
    executionKey: string;
    actorUserId: string;
  }): Promise<{ execution: RecurringExecutionRecord; created: boolean }> {
    return this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(recurringExecutions)
        .values({
          workspaceId: input.rule.workspaceId,
          ruleId: input.rule.id,
          executionKey: input.executionKey,
          scheduledFor: input.scheduledFor,
          transactionId: null,
          status: 'PENDING',
        })
        .onConflictDoNothing()
        .returning(EXECUTION_COLUMNS);

      if (!inserted[0]) {
        const existing = await tx
          .select(EXECUTION_COLUMNS)
          .from(recurringExecutions)
          .where(
            and(
              eq(recurringExecutions.workspaceId, input.rule.workspaceId),
              eq(recurringExecutions.executionKey, input.executionKey),
            ),
          )
          .limit(1);

        return {
          execution: existing[0] as RecurringExecutionRecord,
          created: false,
        };
      }

      const [draftTx] = await tx
        .insert(transactions)
        .values({
          workspaceId: input.rule.workspaceId,
          type: input.rule.type,
          status: 'DRAFT',
          accountId: input.rule.accountId,
          destinationAccountId: input.rule.destinationAccountId,
          categoryId: input.rule.categoryId,
          amount: input.rule.amount,
          currency: input.rule.currency,
          occurredAt: input.scheduledFor,
          postedAt: null,
          description: input.rule.description,
          notes: input.rule.notes,
          reason: null,
          installments: null,
          idempotencyKey: `rec:${input.executionKey}`,
          createdByUserId: input.actorUserId,
        })
        .returning({ id: transactions.id });

      const draftTxId = (draftTx as { id: string }).id;

      const [updatedExecution] = await tx
        .update(recurringExecutions)
        .set({ transactionId: draftTxId })
        .where(eq(recurringExecutions.id, (inserted[0] as { id: string }).id))
        .returning(EXECUTION_COLUMNS);

      return {
        execution: updatedExecution as RecurringExecutionRecord,
        created: true,
      };
    });
  }

  async markExecutionResolved(input: {
    workspaceId: string;
    executionId: string;
    status: 'CONFIRMED' | 'DISCARDED';
    resolvedAt: Date;
  }): Promise<RecurringExecutionRecord | null> {
    const rows = await this.db
      .update(recurringExecutions)
      .set({
        status: input.status,
        resolvedAt: input.resolvedAt,
      })
      .where(
        and(
          eq(recurringExecutions.workspaceId, input.workspaceId),
          eq(recurringExecutions.id, input.executionId),
        ),
      )
      .returning(EXECUTION_COLUMNS);

    return (rows[0] as RecurringExecutionRecord | undefined) ?? null;
  }
}
