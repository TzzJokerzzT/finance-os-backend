import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import type { AccountType } from '../../domain/entities/account.js';
import type { AccountRepository } from '../../domain/ports/account.repository.js';
import { type AccountView, toAccountView } from '../dto/account.dto.js';

export class ListAccountsUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly ledger: LedgerRepository,
  ) {}

  async execute(input: {
    workspaceId: string;
    type?: AccountType;
    includeInactive?: boolean;
    limit: number;
    offset: number;
  }): Promise<{
    items: AccountView[];
    pagination: { total: number; limit: number; offset: number };
  }> {
    const { items, total } = await this.accounts.listPaginated({
      workspaceId: input.workspaceId,
      type: input.type,
      includeInactive: input.includeInactive,
      limit: input.limit,
      offset: input.offset,
    });
    const sums = await this.ledger.getAccountJournalSums(input.workspaceId);

    return {
      items: items.map((account) => toAccountView(account, sums.get(account.ledgerAccountId))),
      pagination: {
        total,
        limit: input.limit,
        offset: input.offset,
      },
    };
  }
}
