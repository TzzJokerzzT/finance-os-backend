import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import type {
  GoalContributionKind,
  GoalContributionRecord,
  SavingsGoalPriority,
  SavingsGoalRecord,
  SavingsGoalStatus,
} from '../../domain/entities/savings-goal.js';
import { SavingsGoalProgressService } from '../../domain/services/savings-goal-progress.service.js';

export interface SavingsGoalView {
  id: string;
  workspaceId: string;
  accountId: string;
  ledgerAccountId: string;
  name: string;
  description: string | null;
  targetAmount: number;
  accumulatedAmount: number;
  remainingAmount: number;
  progressPercent: number;
  suggestedMonthlyContribution: number | null;
  estimatedCompletionDate: Date | null;
  currency: string;
  targetDate: Date | null;
  priority: SavingsGoalPriority;
  status: SavingsGoalStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface GoalContributionView {
  id: string;
  goalId: string;
  transactionId: string;
  accountId: string;
  sourceAccountId: string;
  destinationAccountId: string;
  kind: GoalContributionKind;
  amount: number;
  occurredAt: Date;
  notes: string | null;
  createdAt: Date;
}

export function toSavingsGoalView(
  goal: SavingsGoalRecord,
  accumulatedAmount: bigint,
  now: Date,
): SavingsGoalView {
  const progress = SavingsGoalProgressService.compute({
    targetAmount: goal.targetAmount,
    accumulatedAmount,
    targetDate: goal.targetDate,
    now,
  });

  return {
    id: goal.id,
    workspaceId: goal.workspaceId,
    accountId: goal.accountId,
    ledgerAccountId: goal.ledgerAccountId,
    name: goal.name,
    description: goal.description,
    targetAmount: bigintToSafeNumber(goal.targetAmount),
    accumulatedAmount: bigintToSafeNumber(progress.accumulatedAmount),
    remainingAmount: bigintToSafeNumber(progress.remainingAmount),
    progressPercent: progress.progressPercent,
    suggestedMonthlyContribution:
      progress.suggestedMonthlyContribution !== null
        ? bigintToSafeNumber(progress.suggestedMonthlyContribution)
        : null,
    estimatedCompletionDate: progress.estimatedCompletionDate,
    currency: goal.currency,
    targetDate: goal.targetDate,
    priority: goal.priority,
    status: goal.status,
    createdAt: goal.createdAt,
    updatedAt: goal.updatedAt,
  };
}

export function toGoalContributionView(record: GoalContributionRecord): GoalContributionView {
  return {
    id: record.id,
    goalId: record.goalId,
    transactionId: record.transactionId,
    accountId: record.accountId,
    sourceAccountId: record.sourceAccountId,
    destinationAccountId: record.destinationAccountId,
    kind: record.kind,
    amount: bigintToSafeNumber(record.amount),
    occurredAt: record.occurredAt,
    notes: record.notes,
    createdAt: record.createdAt,
  };
}
