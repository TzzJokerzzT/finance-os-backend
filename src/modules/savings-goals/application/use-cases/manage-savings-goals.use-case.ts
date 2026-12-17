import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { Money } from '../../../../shared/domain/money.js';
import { ledgerKindForAccountType } from '../../../accounts/domain/entities/account.js';
import {
  AccountForbiddenError,
  AccountInactiveError,
} from '../../../accounts/domain/errors/account.errors.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import {
  type SavingsGoalPriority,
  type SavingsGoalStatus,
  SavingsGoalValidator,
} from '../../domain/entities/savings-goal.js';
import {
  SavingsGoalInvalidConfigError,
  SavingsGoalNotFoundError,
} from '../../domain/errors/savings-goal.errors.js';
import type { SavingsGoalRepository } from '../../domain/ports/savings-goal.repository.js';
import { type SavingsGoalView, toSavingsGoalView } from '../dto/savings-goal.dto.js';

export class ManageSavingsGoalsUseCase {
  constructor(
    private readonly goals: SavingsGoalRepository,
    private readonly accounts: AccountRepository,
    private readonly clock: Clock,
  ) {}

  async list(input: {
    workspaceId: string;
    status?: SavingsGoalStatus;
  }): Promise<{ items: SavingsGoalView[] }> {
    const rows = await this.goals.listForWorkspace(input);
    const accumulated = await this.goals.getAccumulatedByGoal(input.workspaceId);
    const now = this.clock.now();

    return {
      items: rows.map((goal) => toSavingsGoalView(goal, accumulated.get(goal.id) ?? 0n, now)),
    };
  }

  async getOne(input: { workspaceId: string; goalId: string }): Promise<SavingsGoalView> {
    const goal = await this.goals.findByIdInWorkspace(input.workspaceId, input.goalId);
    if (!goal) {
      throw new SavingsGoalNotFoundError();
    }

    const accumulated = await this.goals.getAccumulatedByGoal(input.workspaceId);
    return toSavingsGoalView(goal, accumulated.get(goal.id) ?? 0n, this.clock.now());
  }

  async create(input: {
    workspaceId: string;
    accountId: string;
    name: string;
    description?: string | null;
    targetAmount: number;
    targetDate?: Date | null;
    priority?: SavingsGoalPriority;
  }): Promise<SavingsGoalView> {
    const account = await this.accounts.findByIdInWorkspace(input.workspaceId, input.accountId);
    if (!account) {
      throw new AccountForbiddenError();
    }

    if (!account.isActive) {
      throw new AccountInactiveError();
    }

    if (ledgerKindForAccountType(account.type) !== 'ASSET') {
      throw new SavingsGoalInvalidConfigError(
        'La cuenta asociada a una meta de ahorro debe ser de tipo activo.',
      );
    }

    const targetAmount = Money.fromMinor(input.targetAmount, account.currency).amountMinor;
    SavingsGoalValidator.validateCreate({
      name: input.name,
      targetAmount,
      currency: account.currency,
    });

    const created = await this.goals.create({
      workspaceId: input.workspaceId,
      accountId: account.id,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      targetAmount,
      currency: account.currency,
      targetDate: input.targetDate ?? null,
      priority: input.priority ?? 'MEDIUM',
    });

    return toSavingsGoalView(created, 0n, this.clock.now());
  }

  async update(input: {
    workspaceId: string;
    goalId: string;
    name?: string;
    description?: string | null;
    targetAmount?: number;
    targetDate?: Date | null;
    priority?: SavingsGoalPriority;
    status?: SavingsGoalStatus;
  }): Promise<SavingsGoalView> {
    const existing = await this.goals.findByIdInWorkspace(input.workspaceId, input.goalId);
    if (!existing) {
      throw new SavingsGoalNotFoundError();
    }

    if (
      input.name !== undefined &&
      (input.name.trim().length < 2 || input.name.trim().length > 80)
    ) {
      throw new SavingsGoalInvalidConfigError(
        'El nombre de la meta debe tener entre 2 y 80 caracteres.',
      );
    }

    const targetAmount =
      input.targetAmount !== undefined
        ? Money.fromMinor(input.targetAmount, existing.currency).amountMinor
        : undefined;

    if (targetAmount !== undefined && targetAmount <= 0n) {
      throw new SavingsGoalInvalidConfigError('El monto objetivo debe ser mayor a cero.');
    }

    const updated = await this.goals.update({
      workspaceId: input.workspaceId,
      goalId: input.goalId,
      name: input.name?.trim(),
      description: input.description !== undefined ? input.description?.trim() || null : undefined,
      targetAmount,
      targetDate: input.targetDate,
      priority: input.priority,
      status: input.status,
    });

    if (!updated) {
      throw new SavingsGoalNotFoundError();
    }

    const accumulated = await this.goals.getAccumulatedByGoal(input.workspaceId);
    return toSavingsGoalView(updated, accumulated.get(updated.id) ?? 0n, this.clock.now());
  }
}
