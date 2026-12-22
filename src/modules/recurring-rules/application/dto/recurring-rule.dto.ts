import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import type {
  RecurringExecutionRecord,
  RecurringExecutionStatus,
  RecurringFrequency,
  RecurringRuleRecord,
  RecurringRuleStatus,
  RecurringTransactionType,
} from '../../domain/entities/recurring-rule.js';

export interface RecurringRuleView {
  id: string;
  workspaceId: string;
  type: RecurringTransactionType;
  accountId: string;
  destinationAccountId: string | null;
  categoryId: string | null;
  amount: number;
  currency: string;
  description: string;
  notes: string | null;
  frequency: RecurringFrequency;
  intervalDays: number | null;
  timezone: string;
  startDate: Date;
  endDate: Date | null;
  nextOccurrenceAt: Date;
  status: RecurringRuleStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface RecurringExecutionView {
  id: string;
  workspaceId: string;
  ruleId: string;
  executionKey: string;
  scheduledFor: Date;
  transactionId: string | null;
  status: RecurringExecutionStatus;
  resolvedAt: Date | null;
  createdAt: Date;
}

export function toRecurringRuleView(rule: RecurringRuleRecord): RecurringRuleView {
  return {
    id: rule.id,
    workspaceId: rule.workspaceId,
    type: rule.type,
    accountId: rule.accountId,
    destinationAccountId: rule.destinationAccountId,
    categoryId: rule.categoryId,
    amount: bigintToSafeNumber(rule.amount),
    currency: rule.currency,
    description: rule.description,
    notes: rule.notes,
    frequency: rule.frequency,
    intervalDays: rule.intervalDays,
    timezone: rule.timezone,
    startDate: rule.startDate,
    endDate: rule.endDate,
    nextOccurrenceAt: rule.nextOccurrenceAt,
    status: rule.status,
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt,
  };
}

export function toRecurringExecutionView(record: RecurringExecutionRecord): RecurringExecutionView {
  return {
    id: record.id,
    workspaceId: record.workspaceId,
    ruleId: record.ruleId,
    executionKey: record.executionKey,
    scheduledFor: record.scheduledFor,
    transactionId: record.transactionId,
    status: record.status,
    resolvedAt: record.resolvedAt,
    createdAt: record.createdAt,
  };
}
