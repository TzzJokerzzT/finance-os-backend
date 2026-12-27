import { describe, expect, it } from 'vitest';
import { UnbalancedJournalEntriesError } from '../../src/modules/ledger/domain/errors/ledger.errors.js';
import {
  type AccountLedgerSeed,
  deriveDebtPrincipalByCurrency,
  NetWorthService,
} from '../../src/modules/ledger/domain/services/net-worth.service.js';
import { PostingService } from '../../src/modules/ledger/domain/services/posting.service.js';
import { CurrencyMismatchError, InvalidMoneyAmountError } from '../../src/shared/domain/money.js';

describe('PostingService (libro contable de partida doble)', () => {
  it('valida asientos balanceados simples y multicuenta', () => {
    const lines = PostingService.validateBalanced([
      { ledgerAccountId: 'a1', debit: 1000n, credit: 0n, currency: 'COP' },
      { ledgerAccountId: 'a2', debit: 0n, credit: 400n, currency: 'COP' },
      { ledgerAccountId: 'a3', debit: 0n, credit: 600n, currency: 'COP' },
    ]);

    expect(lines).toHaveLength(3);
  });

  it('rechaza asientos desbalanceados, unilaterales, cero o mixtos en moneda', () => {
    expect(() =>
      PostingService.validateBalanced([
        { ledgerAccountId: 'a1', debit: 1000n, credit: 0n, currency: 'COP' },
      ]),
    ).toThrow(UnbalancedJournalEntriesError);

    expect(() =>
      PostingService.validateBalanced([
        { ledgerAccountId: 'a1', debit: 1000n, credit: 0n, currency: 'COP' },
        { ledgerAccountId: 'a2', debit: 0n, credit: 900n, currency: 'COP' },
      ]),
    ).toThrow(UnbalancedJournalEntriesError);

    expect(() =>
      PostingService.validateBalanced([
        { ledgerAccountId: 'a1', debit: 500n, credit: 500n, currency: 'COP' },
        { ledgerAccountId: 'a2', debit: 0n, credit: 0n, currency: 'COP' },
      ]),
    ).toThrow(UnbalancedJournalEntriesError);

    expect(() =>
      PostingService.validateBalanced([
        { ledgerAccountId: 'a1', debit: 500n, credit: 0n, currency: 'COP' },
        { ledgerAccountId: 'a2', debit: 0n, credit: 500n, currency: 'USD' },
      ]),
    ).toThrow(CurrencyMismatchError);
  });

  it('construye asientos balanceados para ingreso, gasto, transferencia, ajuste y tarjeta', () => {
    const income = PostingService.buildIncomeLines({
      assetLedgerAccountId: 'cash',
      incomeLedgerAccountId: 'salary',
      amount: 500_000n,
      currency: 'COP',
    });
    expect(income).toEqual([
      { ledgerAccountId: 'cash', debit: 500_000n, credit: 0n, currency: 'COP' },
      { ledgerAccountId: 'salary', debit: 0n, credit: 500_000n, currency: 'COP' },
    ]);

    const expense = PostingService.buildExpenseLines({
      expenseLedgerAccountId: 'food',
      assetLedgerAccountId: 'cash',
      amount: 80_000n,
      currency: 'COP',
    });
    expect(expense).toEqual([
      { ledgerAccountId: 'food', debit: 80_000n, credit: 0n, currency: 'COP' },
      { ledgerAccountId: 'cash', debit: 0n, credit: 80_000n, currency: 'COP' },
    ]);

    const transfer = PostingService.buildTransferLines({
      sourceLedgerAccountId: 'checking',
      destinationLedgerAccountId: 'savings',
      amount: 200_000n,
      currency: 'COP',
    });
    expect(transfer).toEqual([
      { ledgerAccountId: 'savings', debit: 200_000n, credit: 0n, currency: 'COP' },
      { ledgerAccountId: 'checking', debit: 0n, credit: 200_000n, currency: 'COP' },
    ]);

    const posAdj = PostingService.buildAdjustmentLines({
      accountLedgerAccountId: 'cash',
      accountKind: 'ASSET',
      adjustmentLedgerAccountId: 'eq-adj',
      delta: 15_000n,
      currency: 'COP',
    });
    expect(posAdj[0]?.debit).toBe(15_000n);

    const negAdj = PostingService.buildAdjustmentLines({
      accountLedgerAccountId: 'cash',
      accountKind: 'ASSET',
      adjustmentLedgerAccountId: 'eq-adj',
      delta: -15_000n,
      currency: 'COP',
    });
    expect(negAdj[0]?.credit).toBe(15_000n);

    expect(() =>
      PostingService.buildAdjustmentLines({
        accountLedgerAccountId: 'cash',
        accountKind: 'ASSET',
        adjustmentLedgerAccountId: 'eq-adj',
        delta: 0n,
        currency: 'COP',
      }),
    ).toThrow(InvalidMoneyAmountError);

    const ccPurchase = PostingService.buildCreditCardPurchaseLines({
      expenseLedgerAccountId: 'food',
      liabilityLedgerAccountId: 'visa',
      amount: 120_000n,
      currency: 'COP',
    });
    expect(ccPurchase).toEqual([
      { ledgerAccountId: 'food', debit: 120_000n, credit: 0n, currency: 'COP' },
      { ledgerAccountId: 'visa', debit: 0n, credit: 120_000n, currency: 'COP' },
    ]);

    const ccPayment = PostingService.buildCreditCardPaymentLines({
      liabilityLedgerAccountId: 'visa',
      sourceAssetLedgerAccountId: 'checking',
      amount: 120_000n,
      currency: 'COP',
    });
    expect(ccPayment).toEqual([
      { ledgerAccountId: 'visa', debit: 120_000n, credit: 0n, currency: 'COP' },
      { ledgerAccountId: 'checking', debit: 0n, credit: 120_000n, currency: 'COP' },
    ]);

    const reversal = PostingService.buildReversalLines(expense);
    expect(reversal).toEqual([
      { ledgerAccountId: 'food', debit: 0n, credit: 80_000n, currency: 'COP' },
      { ledgerAccountId: 'cash', debit: 80_000n, credit: 0n, currency: 'COP' },
    ]);
  });
});

describe('NetWorthService (clasificación activo/pasivo)', () => {
  it('calcula activos, pasivos de tarjeta de crédito, cupo disponible y patrimonio neto', () => {
    const accounts: AccountLedgerSeed[] = [
      {
        id: 'acc-cash',
        ledgerAccountId: 'l-cash',
        name: 'Efectivo',
        type: 'CASH',
        currency: 'COP',
        initialBalance: 100_000n,
        openedAt: new Date('2026-01-01T00:00:00Z'),
        isActive: true,
        creditLimit: null,
      },
      {
        id: 'acc-inv',
        ledgerAccountId: 'l-inv',
        name: 'CDT',
        type: 'INVESTMENT',
        currency: 'COP',
        initialBalance: 2_000_000n,
        openedAt: new Date('2026-01-01T00:00:00Z'),
        isActive: true,
        creditLimit: null,
      },
      {
        id: 'acc-cc',
        ledgerAccountId: 'l-cc',
        name: 'Visa',
        type: 'CREDIT_CARD',
        currency: 'COP',
        initialBalance: 0n,
        openedAt: new Date('2026-01-01T00:00:00Z'),
        isActive: true,
        creditLimit: 1_000_000n,
      },
    ];

    const sums = new Map([
      ['l-cash', { debitSum: 300_000n, creditSum: 50_000n }], // 100k + 300k - 50k = 350k
      ['l-cc', { debitSum: 100_000n, creditSum: 400_000n }], // 0 + 400k - 100k = 300k deuda
    ]);

    const result = NetWorthService.calculate(accounts, sums);

    expect(result.accounts[0]?.balance).toBe(350_000n);
    expect(result.accounts[1]?.balance).toBe(2_000_000n);
    expect(result.accounts[2]?.balance).toBe(300_000n);
    expect(result.accounts[2]?.availableCredit).toBe(700_000n);
    expect(result.byCurrency).toEqual([
      {
        currency: 'COP',
        totalAssets: 2_350_000n,
        totalLiabilities: 300_000n,
        creditCardLiabilities: 300_000n,
        loanLiabilities: 0n,
        netWorth: 2_050_000n,
      },
    ]);
  });

  it('descuenta préstamos activos junto con tarjetas de crédito en el patrimonio neto (KAN-299)', () => {
    const accounts: AccountLedgerSeed[] = [
      {
        id: 'acc-bank',
        ledgerAccountId: 'l-bank',
        name: 'Cuenta Principal',
        type: 'CHECKING',
        currency: 'COP',
        initialBalance: 5_062_999n,
        openedAt: new Date('2026-01-01T00:00:00Z'),
        isActive: true,
        creditLimit: null,
      },
      {
        id: 'acc-cc',
        ledgerAccountId: 'l-cc',
        name: 'Tarjeta',
        type: 'CREDIT_CARD',
        currency: 'COP',
        initialBalance: 500_000n,
        openedAt: new Date('2026-01-01T00:00:00Z'),
        isActive: true,
        creditLimit: 2_000_000n,
      },
    ];

    const loanLiabilities = deriveDebtPrincipalByCurrency(
      [
        {
          id: 'debt-1',
          currency: 'COP',
          initialPrincipal: 22_000_000n,
          startDate: new Date('2026-01-01T00:00:00Z'),
        },
        {
          id: 'debt-future',
          currency: 'COP',
          initialPrincipal: 5_000_000n,
          startDate: new Date('2027-01-01T00:00:00Z'),
        },
      ],
      new Map([['debt-1', 900_000n]]),
      new Date('2026-12-31T23:59:59.999Z'),
    );

    const result = NetWorthService.calculate(
      accounts,
      new Map(),
      new Date('2026-12-31T23:59:59.999Z'),
      loanLiabilities,
    );

    expect(result.byCurrency).toEqual([
      {
        currency: 'COP',
        totalAssets: 5_062_999n,
        totalLiabilities: 21_600_000n,
        creditCardLiabilities: 500_000n,
        loanLiabilities: 21_100_000n,
        netWorth: -16_537_001n,
      },
    ]);
  });
});
