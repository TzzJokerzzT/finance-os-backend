import { CurrencyMismatchError, Money } from '../../../../shared/domain/money.js';
import {
  AccountForbiddenError,
  AccountInactiveError,
} from '../../../accounts/domain/errors/account.errors.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import {
  CategoryInactiveError,
  CategoryNotFoundError,
  CategoryTypeMismatchError,
} from '../../../categories/domain/errors/category.errors.js';
import type { CategoryRepository } from '../../../categories/domain/ports/category.repository.js';
import {
  type RecurringFrequency,
  type RecurringRuleStatus,
  RecurringRuleValidator,
  type RecurringTransactionType,
} from '../../domain/entities/recurring-rule.js';
import {
  RecurringRuleInvalidConfigError,
  RecurringRuleNotFoundError,
} from '../../domain/errors/recurring-rule.errors.js';
import type { RecurringRuleRepository } from '../../domain/ports/recurring-rule.repository.js';
import { type RecurringRuleView, toRecurringRuleView } from '../dto/recurring-rule.dto.js';

export class ManageRecurringRulesUseCase {
  constructor(
    private readonly rules: RecurringRuleRepository,
    private readonly accounts: AccountRepository,
    private readonly categories: CategoryRepository,
  ) {}

  async list(input: {
    workspaceId: string;
    status?: RecurringRuleStatus;
  }): Promise<{ items: RecurringRuleView[] }> {
    const rows = await this.rules.listRules(input);
    return { items: rows.map(toRecurringRuleView) };
  }

  async getOne(input: { workspaceId: string; ruleId: string }): Promise<RecurringRuleView> {
    const rule = await this.rules.findRuleByIdInWorkspace(input.workspaceId, input.ruleId);
    if (!rule) {
      throw new RecurringRuleNotFoundError();
    }

    return toRecurringRuleView(rule);
  }

  async create(input: {
    workspaceId: string;
    actorUserId: string;
    type: RecurringTransactionType;
    accountId: string;
    destinationAccountId?: string | null;
    categoryId?: string | null;
    amount: number;
    description: string;
    notes?: string | null;
    frequency: RecurringFrequency;
    intervalDays?: number | null;
    timezone?: string;
    startDate: Date;
    endDate?: Date | null;
  }): Promise<RecurringRuleView> {
    const account = await this.accounts.findByIdInWorkspace(input.workspaceId, input.accountId);
    if (!account) {
      throw new AccountForbiddenError();
    }

    if (!account.isActive) {
      throw new AccountInactiveError();
    }

    const amount = Money.fromMinor(input.amount, account.currency).amountMinor;
    const timezone = input.timezone
      ? RecurringRuleValidator.validateTimezone(input.timezone)
      : await this.rules.getDefaultTimezone(input.actorUserId);

    RecurringRuleValidator.validateCreate({
      type: input.type,
      accountId: input.accountId,
      destinationAccountId: input.destinationAccountId ?? null,
      categoryId: input.categoryId ?? null,
      amount,
      currency: account.currency,
      description: input.description,
      frequency: input.frequency,
      intervalDays: input.intervalDays ?? null,
      timezone,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
    });

    if (input.type === 'TRANSFER' && input.destinationAccountId) {
      const dest = await this.accounts.findByIdInWorkspace(
        input.workspaceId,
        input.destinationAccountId,
      );
      if (!dest) {
        throw new AccountForbiddenError();
      }

      if (!dest.isActive) {
        throw new AccountInactiveError();
      }

      if (dest.currency !== account.currency) {
        throw new CurrencyMismatchError(account.currency, dest.currency);
      }
    }

    if ((input.type === 'INCOME' || input.type === 'EXPENSE') && input.categoryId) {
      const category = await this.categories.findByIdInWorkspace(
        input.workspaceId,
        input.categoryId,
      );
      if (!category) {
        throw new CategoryNotFoundError();
      }

      if (!category.isActive) {
        throw new CategoryInactiveError();
      }

      if (category.type !== input.type) {
        throw new CategoryTypeMismatchError();
      }
    }

    const created = await this.rules.createRule({
      workspaceId: input.workspaceId,
      type: input.type,
      accountId: account.id,
      destinationAccountId: input.destinationAccountId ?? null,
      categoryId: input.categoryId ?? null,
      amount,
      currency: account.currency,
      description: input.description.trim(),
      notes: input.notes?.trim() || null,
      frequency: input.frequency,
      intervalDays: input.frequency === 'CUSTOM' ? (input.intervalDays ?? 1) : null,
      timezone,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
      nextOccurrenceAt: input.startDate,
      createdByUserId: input.actorUserId,
    });

    return toRecurringRuleView(created);
  }

  async update(input: {
    workspaceId: string;
    ruleId: string;
    amount?: number;
    description?: string;
    notes?: string | null;
    status?: RecurringRuleStatus;
    endDate?: Date | null;
  }): Promise<RecurringRuleView> {
    const existing = await this.rules.findRuleByIdInWorkspace(input.workspaceId, input.ruleId);
    if (!existing) {
      throw new RecurringRuleNotFoundError();
    }

    const amount =
      input.amount !== undefined
        ? Money.fromMinor(input.amount, existing.currency).amountMinor
        : undefined;
    if (amount !== undefined && amount <= 0n) {
      throw new RecurringRuleInvalidConfigError('El monto de la regla debe ser mayor a cero.');
    }

    if (input.endDate && input.endDate.getTime() < existing.startDate.getTime()) {
      throw new RecurringRuleInvalidConfigError(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    const updated = await this.rules.updateRule({
      workspaceId: input.workspaceId,
      ruleId: input.ruleId,
      amount,
      description: input.description?.trim(),
      notes: input.notes !== undefined ? input.notes?.trim() || null : undefined,
      status: input.status,
      endDate: input.endDate,
    });

    if (!updated) {
      throw new RecurringRuleNotFoundError();
    }

    return toRecurringRuleView(updated);
  }
}
