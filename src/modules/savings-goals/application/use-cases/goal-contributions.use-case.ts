import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { CurrencyMismatchError, Money } from '../../../../shared/domain/money.js';
import { ledgerKindForAccountType } from '../../../accounts/domain/entities/account.js';
import {
  AccountForbiddenError,
  AccountInactiveError,
} from '../../../accounts/domain/errors/account.errors.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import { deriveAccountBalance } from '../../../ledger/domain/services/net-worth.service.js';
import type { TransactionRepository } from '../../../transactions/domain/ports/transaction.repository.js';
import {
  GoalAllocationExceedsAvailableError,
  GoalTransactionInvalidError,
  GoalWithdrawalExceedsAccumulatedError,
  SavingsGoalInvalidConfigError,
  SavingsGoalNotFoundError,
} from '../../domain/errors/savings-goal.errors.js';
import type { SavingsGoalRepository } from '../../domain/ports/savings-goal.repository.js';
import { type GoalContributionView, toGoalContributionView } from '../dto/savings-goal.dto.js';

export class GoalContributionsUseCase {
  constructor(
    private readonly goals: SavingsGoalRepository,
    private readonly accounts: AccountRepository,
    private readonly ledger: LedgerRepository,
    private readonly transactions: TransactionRepository,
    private readonly clock: Clock,
  ) {}

  async list(input: {
    workspaceId: string;
    goalId: string;
  }): Promise<{ items: GoalContributionView[] }> {
    const goal = await this.goals.findByIdInWorkspace(input.workspaceId, input.goalId);
    if (!goal) {
      throw new SavingsGoalNotFoundError();
    }

    const rows = await this.goals.listContributions(input.workspaceId, input.goalId);
    return { items: rows.map(toGoalContributionView) };
  }

  async contribute(input: {
    workspaceId: string;
    actorUserId: string;
    goalId: string;
    amount: number;
    occurredAt?: Date;
    transactionId?: string;
    sourceAccountId?: string;
    notes?: string | null;
    idempotencyKey?: string | null;
  }): Promise<GoalContributionView> {
    const goal = await this.goals.findByIdInWorkspace(input.workspaceId, input.goalId);
    if (!goal) {
      throw new SavingsGoalNotFoundError();
    }

    if (goal.status === 'CANCELLED' || goal.status === 'PAUSED') {
      throw new SavingsGoalInvalidConfigError(
        'La meta no está disponible para recibir aportes en su estado actual.',
      );
    }

    const amount = Money.fromMinor(input.amount, goal.currency).amountMinor;
    if (amount <= 0n) {
      throw new SavingsGoalInvalidConfigError('El monto del aporte debe ser mayor a cero.');
    }

    const goalAccount = await this.accounts.findByIdInWorkspace(input.workspaceId, goal.accountId);
    if (!goalAccount?.isActive) {
      throw new AccountInactiveError();
    }

    const accumulatedMap = await this.goals.getAccumulatedByGoal(input.workspaceId);
    const currentAccumulated = accumulatedMap.get(goal.id) ?? 0n;
    const allocatedOnGoalAccount = await this.goals.getAllocatedByAccount(
      input.workspaceId,
      goal.accountId,
    );
    const sums = await this.ledger.getAccountJournalSums(input.workspaceId);
    const goalAccountBalance = deriveAccountBalance(
      goalAccount,
      sums.get(goalAccount.ledgerAccountId),
    ).balance;

    const occurredAt = input.occurredAt ?? this.clock.now();
    const nextStatus = currentAccumulated + amount >= goal.targetAmount ? 'COMPLETED' : goal.status;

    if (input.transactionId) {
      const tx = await this.transactions.findByIdInWorkspace(
        input.workspaceId,
        input.transactionId,
      );
      if (
        tx?.status !== 'POSTED' ||
        tx.reversedAt !== null ||
        tx.currency !== goal.currency ||
        (tx.accountId !== goal.accountId && tx.destinationAccountId !== goal.accountId)
      ) {
        throw new GoalTransactionInvalidError();
      }

      const txAlreadyAllocated = await this.goals.getAllocatedForTransaction(tx.id);
      if (tx.amount - txAlreadyAllocated < amount) {
        throw new GoalTransactionInvalidError(
          'El aporte supera el monto disponible sin asignar de la transacción referenciada.',
        );
      }

      if (goalAccountBalance - allocatedOnGoalAccount < amount) {
        throw new GoalAllocationExceedsAvailableError();
      }

      const contribution = await this.goals.recordMovementAtomic({
        workspaceId: input.workspaceId,
        goalId: goal.id,
        accountId: goal.accountId,
        kind: 'CONTRIBUTION',
        amount,
        occurredAt,
        notes: input.notes?.trim() || null,
        nextStatus,
        existingTransactionId: tx.id,
      });

      return toGoalContributionView(contribution);
    }

    if (input.sourceAccountId && input.sourceAccountId !== goal.accountId) {
      const sourceAccount = await this.accounts.findByIdInWorkspace(
        input.workspaceId,
        input.sourceAccountId,
      );
      if (!sourceAccount) {
        throw new AccountForbiddenError();
      }

      if (!sourceAccount.isActive) {
        throw new AccountInactiveError();
      }

      if (ledgerKindForAccountType(sourceAccount.type) !== 'ASSET') {
        throw new SavingsGoalInvalidConfigError('El aporte debe provenir de una cuenta de activo.');
      }

      if (sourceAccount.currency !== goal.currency) {
        throw new CurrencyMismatchError(goal.currency, sourceAccount.currency);
      }

      const sourceBalance = deriveAccountBalance(
        sourceAccount,
        sums.get(sourceAccount.ledgerAccountId),
      ).balance;
      const sourceAllocated = await this.goals.getAllocatedByAccount(
        input.workspaceId,
        sourceAccount.id,
      );

      if (sourceBalance - sourceAllocated < amount) {
        throw new GoalAllocationExceedsAvailableError();
      }

      const contribution = await this.goals.recordMovementAtomic({
        workspaceId: input.workspaceId,
        goalId: goal.id,
        accountId: goal.accountId,
        kind: 'CONTRIBUTION',
        amount,
        occurredAt,
        notes: input.notes?.trim() || null,
        nextStatus,
        newTransaction: {
          type: 'TRANSFER',
          accountId: sourceAccount.id,
          destinationAccountId: goal.accountId,
          amount,
          currency: goal.currency,
          description: `Aporte a meta: ${goal.name}`,
          notes: input.notes?.trim() || null,
          idempotencyKey: input.idempotencyKey?.trim() || null,
          actorUserId: input.actorUserId,
          journalLines: [
            {
              ledgerAccountId: goalAccount.ledgerAccountId,
              debit: amount,
              credit: 0n,
              currency: goal.currency,
            },
            {
              ledgerAccountId: sourceAccount.ledgerAccountId,
              debit: 0n,
              credit: amount,
              currency: goal.currency,
            },
          ],
        },
      });

      return toGoalContributionView(contribution);
    }

    if (goalAccountBalance - allocatedOnGoalAccount < amount) {
      throw new GoalAllocationExceedsAvailableError();
    }

    const goalPoolLedger = await this.ledger.ensureSystemLedgerAccount({
      workspaceId: input.workspaceId,
      code: 'SYSTEM:GOAL_POOL',
      name: 'Asignaciones internas a metas de ahorro',
      kind: 'EQUITY',
      currency: goal.currency,
    });

    const contribution = await this.goals.recordMovementAtomic({
      workspaceId: input.workspaceId,
      goalId: goal.id,
      accountId: goal.accountId,
      kind: 'CONTRIBUTION',
      amount,
      occurredAt,
      notes: input.notes?.trim() || null,
      nextStatus,
      newTransaction: {
        type: 'GOAL_ALLOCATION',
        accountId: goal.accountId,
        destinationAccountId: null,
        amount,
        currency: goal.currency,
        description: `Asignación a meta: ${goal.name}`,
        notes: input.notes?.trim() || null,
        idempotencyKey: input.idempotencyKey?.trim() || null,
        actorUserId: input.actorUserId,
        journalLines: [
          {
            ledgerAccountId: goal.ledgerAccountId,
            debit: amount,
            credit: 0n,
            currency: goal.currency,
          },
          {
            ledgerAccountId: goalPoolLedger.id,
            debit: 0n,
            credit: amount,
            currency: goal.currency,
          },
        ],
      },
    });

    return toGoalContributionView(contribution);
  }

  async withdraw(input: {
    workspaceId: string;
    actorUserId: string;
    goalId: string;
    amount: number;
    occurredAt?: Date;
    destinationAccountId?: string;
    notes?: string | null;
    idempotencyKey?: string | null;
  }): Promise<GoalContributionView> {
    const goal = await this.goals.findByIdInWorkspace(input.workspaceId, input.goalId);
    if (!goal) {
      throw new SavingsGoalNotFoundError();
    }

    const amount = Money.fromMinor(input.amount, goal.currency).amountMinor;
    if (amount <= 0n) {
      throw new SavingsGoalInvalidConfigError('El monto del retiro debe ser mayor a cero.');
    }

    const accumulatedMap = await this.goals.getAccumulatedByGoal(input.workspaceId);
    const currentAccumulated = accumulatedMap.get(goal.id) ?? 0n;

    if (amount > currentAccumulated) {
      throw new GoalWithdrawalExceedsAccumulatedError();
    }

    const goalAccount = await this.accounts.findByIdInWorkspace(input.workspaceId, goal.accountId);
    if (!goalAccount) {
      throw new AccountForbiddenError();
    }

    const occurredAt = input.occurredAt ?? this.clock.now();
    const newAccumulated = currentAccumulated - amount;
    const nextStatus =
      goal.status === 'COMPLETED' && newAccumulated < goal.targetAmount ? 'ACTIVE' : goal.status;

    if (input.destinationAccountId && input.destinationAccountId !== goal.accountId) {
      const destAccount = await this.accounts.findByIdInWorkspace(
        input.workspaceId,
        input.destinationAccountId,
      );
      if (!destAccount) {
        throw new AccountForbiddenError();
      }

      if (!destAccount.isActive) {
        throw new AccountInactiveError();
      }

      if (ledgerKindForAccountType(destAccount.type) !== 'ASSET') {
        throw new SavingsGoalInvalidConfigError(
          'La cuenta destino del retiro debe ser una cuenta de activo.',
        );
      }

      if (destAccount.currency !== goal.currency) {
        throw new CurrencyMismatchError(goal.currency, destAccount.currency);
      }

      const withdrawal = await this.goals.recordMovementAtomic({
        workspaceId: input.workspaceId,
        goalId: goal.id,
        accountId: goal.accountId,
        kind: 'WITHDRAWAL',
        amount,
        occurredAt,
        notes: input.notes?.trim() || null,
        nextStatus,
        newTransaction: {
          type: 'TRANSFER',
          accountId: goal.accountId,
          destinationAccountId: destAccount.id,
          amount,
          currency: goal.currency,
          description: `Retiro de meta: ${goal.name}`,
          notes: input.notes?.trim() || null,
          idempotencyKey: input.idempotencyKey?.trim() || null,
          actorUserId: input.actorUserId,
          journalLines: [
            {
              ledgerAccountId: destAccount.ledgerAccountId,
              debit: amount,
              credit: 0n,
              currency: goal.currency,
            },
            {
              ledgerAccountId: goalAccount.ledgerAccountId,
              debit: 0n,
              credit: amount,
              currency: goal.currency,
            },
          ],
        },
      });

      return toGoalContributionView(withdrawal);
    }

    const goalPoolLedger = await this.ledger.ensureSystemLedgerAccount({
      workspaceId: input.workspaceId,
      code: 'SYSTEM:GOAL_POOL',
      name: 'Asignaciones internas a metas de ahorro',
      kind: 'EQUITY',
      currency: goal.currency,
    });

    const withdrawal = await this.goals.recordMovementAtomic({
      workspaceId: input.workspaceId,
      goalId: goal.id,
      accountId: goal.accountId,
      kind: 'WITHDRAWAL',
      amount,
      occurredAt,
      notes: input.notes?.trim() || null,
      nextStatus,
      newTransaction: {
        type: 'GOAL_ALLOCATION',
        accountId: goal.accountId,
        destinationAccountId: null,
        amount,
        currency: goal.currency,
        description: `Retiro de meta: ${goal.name}`,
        notes: input.notes?.trim() || null,
        idempotencyKey: input.idempotencyKey?.trim() || null,
        actorUserId: input.actorUserId,
        journalLines: [
          {
            ledgerAccountId: goalPoolLedger.id,
            debit: amount,
            credit: 0n,
            currency: goal.currency,
          },
          {
            ledgerAccountId: goal.ledgerAccountId,
            debit: 0n,
            credit: amount,
            currency: goal.currency,
          },
        ],
      },
    });

    return toGoalContributionView(withdrawal);
  }
}
