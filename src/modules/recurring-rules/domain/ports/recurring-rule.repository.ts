import type {
  RecurringExecutionRecord,
  RecurringExecutionStatus,
  RecurringFrequency,
  RecurringRuleRecord,
  RecurringRuleStatus,
  RecurringTransactionType,
} from '../entities/recurring-rule.js';

export interface CreateRecurringRuleInput {
  workspaceId: string;
  type: RecurringTransactionType;
  accountId: string;
  destinationAccountId: string | null;
  categoryId: string | null;
  amount: bigint;
  currency: string;
  description: string;
  notes: string | null;
  frequency: RecurringFrequency;
  intervalDays: number | null;
  timezone: string;
  startDate: Date;
  endDate: Date | null;
  nextOccurrenceAt: Date;
  createdByUserId: string;
}

export interface UpdateRecurringRuleInput {
  workspaceId: string;
  ruleId: string;
  amount?: bigint;
  description?: string;
  notes?: string | null;
  status?: RecurringRuleStatus;
  endDate?: Date | null;
}

export const RECURRING_RULE_REPOSITORY = Symbol('RECURRING_RULE_REPOSITORY');

export interface RecurringRuleRepository {
  getDefaultTimezone(userId: string): Promise<string>;

  createRule(input: CreateRecurringRuleInput): Promise<RecurringRuleRecord>;

  findRuleByIdInWorkspace(workspaceId: string, ruleId: string): Promise<RecurringRuleRecord | null>;

  listRules(input: {
    workspaceId: string;
    status?: RecurringRuleStatus;
  }): Promise<RecurringRuleRecord[]>;

  updateRule(input: UpdateRecurringRuleInput): Promise<RecurringRuleRecord | null>;

  advanceRuleSchedule(input: {
    ruleId: string;
    nextOccurrenceAt: Date;
    status: RecurringRuleStatus;
    updatedAt: Date;
  }): Promise<void>;

  listExecutions(input: {
    workspaceId: string;
    status?: RecurringExecutionStatus;
    ruleId?: string;
  }): Promise<RecurringExecutionRecord[]>;

  findExecutionByIdInWorkspace(
    workspaceId: string,
    executionId: string,
  ): Promise<RecurringExecutionRecord | null>;

  createPendingExecutionIdempotent(input: {
    rule: RecurringRuleRecord;
    scheduledFor: Date;
    executionKey: string;
    actorUserId: string;
  }): Promise<{ execution: RecurringExecutionRecord; created: boolean }>;

  markExecutionResolved(input: {
    workspaceId: string;
    executionId: string;
    status: 'CONFIRMED' | 'DISCARDED';
    resolvedAt: Date;
  }): Promise<RecurringExecutionRecord | null>;
}
