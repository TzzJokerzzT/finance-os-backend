import { Money } from '../../../../shared/domain/money.js';
import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import { AccountValidator } from '../../domain/entities/account.js';
import { AccountForbiddenError } from '../../domain/errors/account.errors.js';
import type { AccountRepository } from '../../domain/ports/account.repository.js';
import { type AccountView, toAccountView } from '../dto/account.dto.js';

export class UpdateAccountUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly ledger: LedgerRepository,
  ) {}

  async execute(input: {
    workspaceId: string;
    accountId: string;
    name?: string;
    institution?: string | null;
    isActive?: boolean;
    creditLimit?: number;
    billingDay?: number | null;
    paymentDueDay?: number | null;
  }): Promise<AccountView> {
    const existing = await this.accounts.findByIdInWorkspace(input.workspaceId, input.accountId);

    if (!existing) {
      throw new AccountForbiddenError();
    }

    const creditLimit =
      input.creditLimit !== undefined
        ? Money.fromMinor(input.creditLimit, existing.currency).amountMinor
        : undefined;

    AccountValidator.validateUpdate({
      type: existing.type,
      name: input.name,
      creditLimit,
      billingDay: input.billingDay,
      paymentDueDay: input.paymentDueDay,
    });

    const updated = await this.accounts.update({
      workspaceId: input.workspaceId,
      accountId: input.accountId,
      name: input.name !== undefined ? input.name.trim() : undefined,
      institution: input.institution !== undefined ? input.institution?.trim() || null : undefined,
      isActive: input.isActive,
      creditLimit,
      billingDay: input.billingDay,
      paymentDueDay: input.paymentDueDay,
    });

    if (!updated) {
      throw new AccountForbiddenError();
    }

    const sums = await this.ledger.getAccountJournalSums(input.workspaceId);

    return toAccountView(updated, sums.get(updated.ledgerAccountId));
  }
}
