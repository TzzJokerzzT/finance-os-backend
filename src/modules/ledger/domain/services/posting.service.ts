import { CurrencyMismatchError, InvalidMoneyAmountError } from '../../../../shared/domain/money.js';
import { UnbalancedJournalEntriesError } from '../errors/ledger.errors.js';

export interface JournalLineDraft {
  ledgerAccountId: string;
  debit: bigint;
  credit: bigint;
  currency: string;
}

function assertPositiveAmount(amount: bigint, message = 'El monto debe ser mayor que cero.'): void {
  if (amount <= 0n) {
    throw new InvalidMoneyAmountError(message);
  }
}

/**
 * Servicio puro de dominio que construye y valida asientos de partida doble.
 * Todo asiento publicado debe tener al menos dos líneas, una sola moneda, débito o
 * crédito positivo por línea (nunca ambos) y suma de débitos igual a suma de créditos.
 */
export const PostingService = {
  validateBalanced(lines: readonly JournalLineDraft[]): JournalLineDraft[] {
    if (lines.length < 2) {
      throw new UnbalancedJournalEntriesError(
        'Una transacción publicada requiere al menos dos asientos contables.',
      );
    }

    const baseCurrency = lines[0]?.currency;

    if (!baseCurrency) {
      throw new UnbalancedJournalEntriesError();
    }

    let totalDebit = 0n;
    let totalCredit = 0n;

    for (const line of lines) {
      if (line.currency !== baseCurrency) {
        throw new CurrencyMismatchError(baseCurrency, line.currency);
      }

      const debitPositive = line.debit > 0n && line.credit === 0n;
      const creditPositive = line.credit > 0n && line.debit === 0n;

      if (!debitPositive && !creditPositive) {
        throw new UnbalancedJournalEntriesError(
          'Cada línea debe tener únicamente débito positivo o crédito positivo.',
        );
      }

      totalDebit += line.debit;
      totalCredit += line.credit;
    }

    if (totalDebit !== totalCredit || totalDebit <= 0n) {
      throw new UnbalancedJournalEntriesError(
        `Asiento desbalanceado: débitos=${totalDebit.toString()}, créditos=${totalCredit.toString()}.`,
      );
    }

    return lines.map((line) => ({ ...line }));
  },

  buildIncomeLines(input: {
    assetLedgerAccountId: string;
    incomeLedgerAccountId: string;
    amount: bigint;
    currency: string;
  }): JournalLineDraft[] {
    assertPositiveAmount(input.amount);

    return PostingService.validateBalanced([
      {
        ledgerAccountId: input.assetLedgerAccountId,
        debit: input.amount,
        credit: 0n,
        currency: input.currency,
      },
      {
        ledgerAccountId: input.incomeLedgerAccountId,
        debit: 0n,
        credit: input.amount,
        currency: input.currency,
      },
    ]);
  },

  buildExpenseLines(input: {
    expenseLedgerAccountId: string;
    assetLedgerAccountId: string;
    amount: bigint;
    currency: string;
  }): JournalLineDraft[] {
    assertPositiveAmount(input.amount);

    return PostingService.validateBalanced([
      {
        ledgerAccountId: input.expenseLedgerAccountId,
        debit: input.amount,
        credit: 0n,
        currency: input.currency,
      },
      {
        ledgerAccountId: input.assetLedgerAccountId,
        debit: 0n,
        credit: input.amount,
        currency: input.currency,
      },
    ]);
  },

  buildTransferLines(input: {
    sourceLedgerAccountId: string;
    destinationLedgerAccountId: string;
    amount: bigint;
    currency: string;
  }): JournalLineDraft[] {
    assertPositiveAmount(input.amount);

    return PostingService.validateBalanced([
      {
        ledgerAccountId: input.destinationLedgerAccountId,
        debit: input.amount,
        credit: 0n,
        currency: input.currency,
      },
      {
        ledgerAccountId: input.sourceLedgerAccountId,
        debit: 0n,
        credit: input.amount,
        currency: input.currency,
      },
    ]);
  },

  buildAdjustmentLines(input: {
    accountLedgerAccountId: string;
    accountKind: 'ASSET' | 'LIABILITY';
    adjustmentLedgerAccountId: string;
    /** Diferencia deseada (target - actual): positiva aumenta el saldo/deuda, negativa lo reduce. */
    delta: bigint;
    currency: string;
  }): JournalLineDraft[] {
    if (input.delta === 0n) {
      throw new InvalidMoneyAmountError('El ajuste debe tener una diferencia distinta de cero.');
    }

    const absDelta = input.delta < 0n ? -input.delta : input.delta;
    const isPositive = input.delta > 0n;

    // ASSET aumenta con débito y disminuye con crédito.
    // LIABILITY (tarjeta) aumenta deuda con crédito y disminuye deuda con débito.
    const increaseWithDebit = input.accountKind === 'ASSET';
    const debitTargetAccount = isPositive ? increaseWithDebit : !increaseWithDebit;

    return PostingService.validateBalanced([
      {
        ledgerAccountId: input.accountLedgerAccountId,
        debit: debitTargetAccount ? absDelta : 0n,
        credit: debitTargetAccount ? 0n : absDelta,
        currency: input.currency,
      },
      {
        ledgerAccountId: input.adjustmentLedgerAccountId,
        debit: debitTargetAccount ? 0n : absDelta,
        credit: debitTargetAccount ? absDelta : 0n,
        currency: input.currency,
      },
    ]);
  },

  buildCreditCardPurchaseLines(input: {
    expenseLedgerAccountId: string;
    liabilityLedgerAccountId: string;
    amount: bigint;
    currency: string;
  }): JournalLineDraft[] {
    assertPositiveAmount(input.amount);

    return PostingService.validateBalanced([
      {
        ledgerAccountId: input.expenseLedgerAccountId,
        debit: input.amount,
        credit: 0n,
        currency: input.currency,
      },
      {
        ledgerAccountId: input.liabilityLedgerAccountId,
        debit: 0n,
        credit: input.amount,
        currency: input.currency,
      },
    ]);
  },

  buildCreditCardPaymentLines(input: {
    liabilityLedgerAccountId: string;
    sourceAssetLedgerAccountId: string;
    amount: bigint;
    currency: string;
  }): JournalLineDraft[] {
    assertPositiveAmount(input.amount);

    // Pagar la tarjeta reduce el pasivo (débito) y acredita la cuenta origen (sin gasto nuevo).
    return PostingService.validateBalanced([
      {
        ledgerAccountId: input.liabilityLedgerAccountId,
        debit: input.amount,
        credit: 0n,
        currency: input.currency,
      },
      {
        ledgerAccountId: input.sourceAssetLedgerAccountId,
        debit: 0n,
        credit: input.amount,
        currency: input.currency,
      },
    ]);
  },

  buildReversalLines(originalLines: readonly JournalLineDraft[]): JournalLineDraft[] {
    const inverted = originalLines.map((line) => ({
      ledgerAccountId: line.ledgerAccountId,
      debit: line.credit,
      credit: line.debit,
      currency: line.currency,
    }));

    return PostingService.validateBalanced(inverted);
  },
} as const;
