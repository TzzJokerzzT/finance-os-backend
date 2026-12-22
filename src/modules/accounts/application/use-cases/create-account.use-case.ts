import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { Money } from '../../../../shared/domain/money.js';
import { type AccountType, AccountValidator } from '../../domain/entities/account.js';
import type { AccountRepository } from '../../domain/ports/account.repository.js';
import { type AccountView, toAccountView } from '../dto/account.dto.js';

export class CreateAccountUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    workspaceId: string;
    baseCurrency: string;
    name: string;
    institution?: string | null;
    type: AccountType;
    currency?: string;
    initialBalance?: number;
    openedAt?: Date;
    creditLimit?: number | null;
    billingDay?: number | null;
    paymentDueDay?: number | null;
  }): Promise<AccountView> {
    const currency = AccountValidator.normalizeCurrency(input.currency ?? input.baseCurrency);
    const initialBalance = Money.fromMinor(input.initialBalance ?? 0, currency).amountMinor;
    const creditLimit =
      input.creditLimit !== undefined && input.creditLimit !== null
        ? Money.fromMinor(input.creditLimit, currency).amountMinor
        : null;

    AccountValidator.validateCreate({
      name: input.name,
      type: input.type,
      currency,
      initialBalance,
      creditLimit,
      billingDay: input.billingDay,
      paymentDueDay: input.paymentDueDay,
    });

    const created = await this.accounts.create({
      workspaceId: input.workspaceId,
      name: input.name.trim(),
      institution: input.institution?.trim() || null,
      type: input.type,
      currency,
      initialBalance,
      openedAt: input.openedAt ?? this.clock.now(),
      creditLimit,
      billingDay: input.billingDay ?? null,
      paymentDueDay: input.paymentDueDay ?? null,
    });

    return toAccountView(created);
  }
}
