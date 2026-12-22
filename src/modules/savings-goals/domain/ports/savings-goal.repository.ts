import type {
  GoalContributionKind,
  GoalContributionRecord,
  SavingsGoalPriority,
  SavingsGoalRecord,
  SavingsGoalStatus,
} from '../entities/savings-goal.js';

export interface CreateSavingsGoalInput {
  workspaceId: string;
  accountId: string;
  name: string;
  description: string | null;
  targetAmount: bigint;
  currency: string;
  targetDate: Date | null;
  priority: SavingsGoalPriority;
}

export interface UpdateSavingsGoalInput {
  workspaceId: string;
  goalId: string;
  name?: string;
  description?: string | null;
  targetAmount?: bigint;
  targetDate?: Date | null;
  priority?: SavingsGoalPriority;
  status?: SavingsGoalStatus;
}

export interface RecordGoalMovementInput {
  workspaceId: string;
  goalId: string;
  accountId: string;
  kind: GoalContributionKind;
  amount: bigint;
  occurredAt: Date;
  notes: string | null;
  nextStatus: SavingsGoalStatus;
  existingTransactionId?: string;
  newTransaction?: {
    type: 'TRANSFER' | 'GOAL_ALLOCATION';
    accountId: string;
    destinationAccountId: string | null;
    amount: bigint;
    currency: string;
    description: string;
    notes: string | null;
    idempotencyKey: string | null;
    actorUserId: string;
    journalLines: readonly {
      ledgerAccountId: string;
      debit: bigint;
      credit: bigint;
      currency: string;
    }[];
  };
}

export const SAVINGS_GOAL_REPOSITORY = Symbol('SAVINGS_GOAL_REPOSITORY');

export interface SavingsGoalRepository {
  create(input: CreateSavingsGoalInput): Promise<SavingsGoalRecord>;

  findByIdInWorkspace(workspaceId: string, goalId: string): Promise<SavingsGoalRecord | null>;

  listForWorkspace(input: {
    workspaceId: string;
    status?: SavingsGoalStatus;
  }): Promise<SavingsGoalRecord[]>;

  update(input: UpdateSavingsGoalInput): Promise<SavingsGoalRecord | null>;

  getAccumulatedByGoal(workspaceId: string): Promise<Map<string, bigint>>;

  getAllocatedByAccount(workspaceId: string, accountId: string): Promise<bigint>;

  getAllocatedForTransaction(transactionId: string): Promise<bigint>;

  listContributions(workspaceId: string, goalId: string): Promise<GoalContributionRecord[]>;

  recordMovementAtomic(input: RecordGoalMovementInput): Promise<GoalContributionRecord>;
}
