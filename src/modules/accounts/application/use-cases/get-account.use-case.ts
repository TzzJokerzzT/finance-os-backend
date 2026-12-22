import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import { AccountForbiddenError } from '../../domain/errors/account.errors.js';
import type { AccountRepository } from '../../domain/ports/account.repository.js';
import { type AccountView, toAccountView } from '../dto/account.dto.js';

export class GetAccountUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly ledger: LedgerRepository,
  ) {}

  async execute(input: { workspaceId: string; accountId: string }): Promise<AccountView> {
    const account = await this.accounts.findByIdInWorkspace(input.workspaceId, input.accountId);

    if (!account) {
      throw new AccountForbiddenError();
    }

    const sums = await this.ledger.getAccountJournalSums(input.workspaceId);

    return toAccountView(account, sums.get(account.ledgerAccountId));
  }
}
