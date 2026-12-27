export interface AccountLedgerSeed {
  id: string;
  ledgerAccountId: string;
  name: string;
  type: 'SAVINGS' | 'CHECKING' | 'CASH' | 'DIGITAL_WALLET' | 'CREDIT_CARD' | 'INVESTMENT';
  currency: string;
  initialBalance: bigint;
  openedAt: Date;
  isActive: boolean;
  creditLimit: bigint | null;
}

export interface LedgerAccountSum {
  debitSum: bigint;
  creditSum: bigint;
}

export interface DerivedAccountBalance {
  accountId: string;
  name: string;
  type: AccountLedgerSeed['type'];
  nature: 'ASSET' | 'LIABILITY';
  currency: string;
  initialBalance: bigint;
  balance: bigint;
  creditLimit: bigint | null;
  availableCredit: bigint | null;
  isActive: boolean;
}

export interface ActiveDebtSeed {
  id: string;
  currency: string;
  initialPrincipal: bigint;
  startDate: Date;
}

export interface DebtPrincipalPaymentEvent {
  debtId: string;
  principalAmount: bigint;
  occurredAt: Date;
}

export interface CurrencyNetWorthSummary {
  currency: string;
  totalAssets: bigint;
  totalLiabilities: bigint;
  creditCardLiabilities: bigint;
  loanLiabilities: bigint;
  netWorth: bigint;
}

/**
 * Calcula el capital pendiente por moneda de préstamos activos a la fecha de corte `asOf`
 * (excluyendo deudas cuya `startDate` sea posterior a `asOf`).
 */
export function deriveDebtPrincipalByCurrency(
  activeDebts: readonly ActiveDebtSeed[],
  paidPrincipalByDebt: ReadonlyMap<string, bigint>,
  asOf?: Date,
): Map<string, bigint> {
  const byCurrency = new Map<string, bigint>();
  const cutoffMs = asOf?.getTime();

  for (const debt of activeDebts) {
    if (cutoffMs !== undefined && debt.startDate.getTime() > cutoffMs) {
      continue;
    }
    const paid = paidPrincipalByDebt.get(debt.id) ?? 0n;
    const remaining = debt.initialPrincipal > paid ? debt.initialPrincipal - paid : 0n;
    if (remaining > 0n) {
      byCurrency.set(debt.currency, (byCurrency.get(debt.currency) ?? 0n) + remaining);
    }
  }

  return byCurrency;
}

export function deriveAccountBalance(
  account: AccountLedgerSeed,
  sums: LedgerAccountSum | undefined,
  asOf?: Date,
): DerivedAccountBalance {
  const nature = account.type === 'CREDIT_CARD' ? 'LIABILITY' : 'ASSET';

  // Si se consulta a una fecha anterior a la apertura de la cuenta, su saldo en esa fecha es 0.
  if (asOf && account.openedAt.getTime() > asOf.getTime()) {
    return {
      accountId: account.id,
      name: account.name,
      type: account.type,
      nature,
      currency: account.currency,
      initialBalance: 0n,
      balance: 0n,
      creditLimit: account.creditLimit,
      availableCredit: account.creditLimit,
      isActive: account.isActive,
    };
  }

  const debitSum = sums?.debitSum ?? 0n;
  const creditSum = sums?.creditSum ?? 0n;

  const balance =
    nature === 'ASSET'
      ? account.initialBalance + debitSum - creditSum
      : account.initialBalance + creditSum - debitSum;

  const availableCredit = account.creditLimit !== null ? account.creditLimit - balance : null;

  return {
    accountId: account.id,
    name: account.name,
    type: account.type,
    nature,
    currency: account.currency,
    initialBalance: account.initialBalance,
    balance,
    creditLimit: account.creditLimit,
    availableCredit,
    isActive: account.isActive,
  };
}

export const NetWorthService = {
  calculate(
    accounts: readonly AccountLedgerSeed[],
    sumsByLedgerAccount: ReadonlyMap<string, LedgerAccountSum>,
    asOf?: Date,
    loanLiabilitiesByCurrency?: ReadonlyMap<string, bigint>,
  ): {
    accounts: DerivedAccountBalance[];
    byCurrency: CurrencyNetWorthSummary[];
  } {
    const derived = accounts.map((account) =>
      deriveAccountBalance(account, sumsByLedgerAccount.get(account.ledgerAccountId), asOf),
    );

    const totals = new Map<
      string,
      { assets: bigint; creditCardLiabilities: bigint; loanLiabilities: bigint }
    >();

    for (const item of derived) {
      const current = totals.get(item.currency) ?? {
        assets: 0n,
        creditCardLiabilities: 0n,
        loanLiabilities: 0n,
      };

      if (item.nature === 'ASSET') {
        current.assets += item.balance;
      } else {
        current.creditCardLiabilities += item.balance;
      }

      totals.set(item.currency, current);
    }

    if (loanLiabilitiesByCurrency) {
      for (const [currency, loanPrincipal] of loanLiabilitiesByCurrency.entries()) {
        const current = totals.get(currency) ?? {
          assets: 0n,
          creditCardLiabilities: 0n,
          loanLiabilities: 0n,
        };
        current.loanLiabilities += loanPrincipal;
        totals.set(currency, current);
      }
    }

    const byCurrency: CurrencyNetWorthSummary[] = Array.from(totals.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, sums]) => {
        const totalLiabilities = sums.creditCardLiabilities + sums.loanLiabilities;
        return {
          currency,
          totalAssets: sums.assets,
          totalLiabilities,
          creditCardLiabilities: sums.creditCardLiabilities,
          loanLiabilities: sums.loanLiabilities,
          netWorth: sums.assets - totalLiabilities,
        };
      });

    return { accounts: derived, byCurrency };
  },
} as const;
