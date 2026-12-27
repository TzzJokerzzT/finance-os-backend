import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import { NetWorthService } from '../../../ledger/domain/services/net-worth.service.js';

export interface DerivedBalanceItemView {
  accountId: string;
  name: string;
  type: string;
  nature: 'ASSET' | 'LIABILITY';
  currency: string;
  initialBalance: number;
  balance: number;
  creditLimit: number | null;
  availableCredit: number | null;
  isActive: boolean;
}

export interface NetWorthCurrencySummaryView {
  currency: string;
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
}

export class GetBalancesAndNetWorthUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly ledger: LedgerRepository,
  ) {}

  async execute(input: { workspaceId: string; asOf?: Date }): Promise<{
    asOf: Date | null;
    accounts: DerivedBalanceItemView[];
    byCurrency: NetWorthCurrencySummaryView[];
  }> {
    const workspaceAccounts = await this.accounts.listAllForWorkspace(input.workspaceId);
    const sums = await this.ledger.getAccountJournalSums(input.workspaceId, input.asOf);
    const loanLiabilities = await this.ledger.getActiveDebtPrincipalByCurrency(
      input.workspaceId,
      input.asOf,
    );

    const result = NetWorthService.calculate(workspaceAccounts, sums, input.asOf, loanLiabilities);

    return {
      asOf: input.asOf ?? null,
      accounts: result.accounts.map((item) => ({
        accountId: item.accountId,
        name: item.name,
        type: item.type,
        nature: item.nature,
        currency: item.currency,
        initialBalance: bigintToSafeNumber(item.initialBalance),
        balance: bigintToSafeNumber(item.balance),
        creditLimit: item.creditLimit !== null ? bigintToSafeNumber(item.creditLimit) : null,
        availableCredit:
          item.availableCredit !== null ? bigintToSafeNumber(item.availableCredit) : null,
        isActive: item.isActive,
      })),
      byCurrency: result.byCurrency.map((summary) => ({
        currency: summary.currency,
        totalAssets: bigintToSafeNumber(summary.totalAssets),
        totalLiabilities: bigintToSafeNumber(summary.totalLiabilities),
        netWorth: bigintToSafeNumber(summary.netWorth),
      })),
    };
  }
}
