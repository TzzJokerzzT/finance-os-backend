import { CurrencyMismatchError, Money } from '../../../../shared/domain/money.js';
import { ledgerKindForAccountType } from '../../../accounts/domain/entities/account.js';
import {
  AccountForbiddenError,
  AccountInactiveError,
} from '../../../accounts/domain/errors/account.errors.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import {
  DebtNotActiveError,
  DebtNotFoundError,
  DebtPaymentBreakdownInvalidError,
  DebtPaymentExceedsPrincipalError,
} from '../../domain/errors/debt.errors.js';
import type { DebtRepository } from '../../domain/ports/debt.repository.js';
import { advanceDueDate } from '../../domain/services/amortization.calculator.js';
import { type DebtPaymentView, toDebtPaymentView } from '../dto/debt.dto.js';

export class RegisterDebtPaymentUseCase {
  constructor(
    private readonly debts: DebtRepository,
    private readonly accounts: AccountRepository,
    private readonly ledger: LedgerRepository,
  ) {}

  async list(input: {
    workspaceId: string;
    debtId: string;
  }): Promise<{ items: DebtPaymentView[] }> {
    const debt = await this.debts.findByIdInWorkspace(input.workspaceId, input.debtId);
    if (!debt) {
      throw new DebtNotFoundError();
    }

    const rows = await this.debts.listPayments(input.workspaceId, input.debtId);
    return { items: rows.map(toDebtPaymentView) };
  }

  async execute(input: {
    workspaceId: string;
    actorUserId: string;
    debtId: string;
    sourceAccountId: string;
    principalAmount: number;
    interestAmount?: number;
    insuranceAmount?: number;
    feesAmount?: number;
    occurredAt: Date;
    notes?: string | null;
    idempotencyKey?: string | null;
  }): Promise<DebtPaymentView> {
    if (input.idempotencyKey) {
      const existing = await this.debts.findPaymentByIdempotency(
        input.workspaceId,
        input.idempotencyKey,
      );
      if (existing) {
        return toDebtPaymentView(existing);
      }
    }

    const debt = await this.debts.findByIdInWorkspace(input.workspaceId, input.debtId);
    if (!debt) {
      throw new DebtNotFoundError();
    }

    if (debt.status !== 'ACTIVE') {
      throw new DebtNotActiveError();
    }

    const sourceAccount = await this.accounts.findByIdInWorkspace(
      input.workspaceId,
      input.sourceAccountId,
    );
    if (!sourceAccount) {
      throw new AccountForbiddenError();
    }

    if (!sourceAccount.isActive) {
      throw new AccountInactiveError();
    }

    if (ledgerKindForAccountType(sourceAccount.type) !== 'ASSET') {
      throw new DebtPaymentBreakdownInvalidError(
        'El pago de deuda debe realizarse desde una cuenta de activo.',
      );
    }

    if (sourceAccount.currency !== debt.currency) {
      throw new CurrencyMismatchError(debt.currency, sourceAccount.currency);
    }

    const principal = Money.fromMinor(input.principalAmount, debt.currency).amountMinor;
    const interest = Money.fromMinor(input.interestAmount ?? 0, debt.currency).amountMinor;
    const insurance = Money.fromMinor(input.insuranceAmount ?? 0, debt.currency).amountMinor;
    const fees = Money.fromMinor(input.feesAmount ?? 0, debt.currency).amountMinor;

    if (principal < 0n || interest < 0n || insurance < 0n || fees < 0n) {
      throw new DebtPaymentBreakdownInvalidError();
    }

    const totalAmount = principal + interest + insurance + fees;
    if (totalAmount <= 0n) {
      throw new DebtPaymentBreakdownInvalidError('El pago total debe ser mayor a cero.');
    }

    const stats = await this.debts.getPaidPrincipalByDebt(input.workspaceId);
    const paidPrincipal = stats.get(debt.id)?.paidPrincipal ?? 0n;
    const remainingPrincipal =
      debt.initialPrincipal > paidPrincipal ? debt.initialPrincipal - paidPrincipal : 0n;

    if (principal > remainingPrincipal) {
      throw new DebtPaymentExceedsPrincipalError();
    }

    const journalLines: Array<{
      ledgerAccountId: string;
      debit: bigint;
      credit: bigint;
      currency: string;
    }> = [];

    if (principal > 0n) {
      journalLines.push({
        ledgerAccountId: debt.ledgerAccountId,
        debit: principal,
        credit: 0n,
        currency: debt.currency,
      });
    }

    if (interest > 0n) {
      const interestLedger = await this.ledger.ensureSystemLedgerAccount({
        workspaceId: input.workspaceId,
        code: 'SYSTEM:DEBT_INTEREST',
        name: 'Intereses de deuda',
        kind: 'EXPENSE',
        currency: debt.currency,
      });
      journalLines.push({
        ledgerAccountId: interestLedger.id,
        debit: interest,
        credit: 0n,
        currency: debt.currency,
      });
    }

    if (insurance > 0n) {
      const insuranceLedger = await this.ledger.ensureSystemLedgerAccount({
        workspaceId: input.workspaceId,
        code: 'SYSTEM:DEBT_INSURANCE',
        name: 'Seguros de deuda',
        kind: 'EXPENSE',
        currency: debt.currency,
      });
      journalLines.push({
        ledgerAccountId: insuranceLedger.id,
        debit: insurance,
        credit: 0n,
        currency: debt.currency,
      });
    }

    if (fees > 0n) {
      const feesLedger = await this.ledger.ensureSystemLedgerAccount({
        workspaceId: input.workspaceId,
        code: 'SYSTEM:DEBT_FEES',
        name: 'Comisiones de deuda',
        kind: 'EXPENSE',
        currency: debt.currency,
      });
      journalLines.push({
        ledgerAccountId: feesLedger.id,
        debit: fees,
        credit: 0n,
        currency: debt.currency,
      });
    }

    journalLines.push({
      ledgerAccountId: sourceAccount.ledgerAccountId,
      debit: 0n,
      credit: totalAmount,
      currency: debt.currency,
    });

    const nextDueDate = advanceDueDate(debt.nextDueDate, debt.frequency, 1);
    const markPaidOff = remainingPrincipal - principal === 0n;

    const payment = await this.debts.registerPaymentAtomic({
      workspaceId: input.workspaceId,
      debtId: debt.id,
      actorUserId: input.actorUserId,
      sourceAccountId: sourceAccount.id,
      totalAmount,
      principalAmount: principal,
      interestAmount: interest,
      insuranceAmount: insurance,
      feesAmount: fees,
      occurredAt: input.occurredAt,
      description: `Pago de deuda: ${debt.name}`,
      notes: input.notes?.trim() || null,
      idempotencyKey: input.idempotencyKey?.trim() || null,
      nextDueDate,
      markPaidOff,
      journalLines,
    });

    return toDebtPaymentView(payment);
  }
}
