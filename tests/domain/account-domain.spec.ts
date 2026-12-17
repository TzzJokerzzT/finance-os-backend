import { describe, expect, it } from 'vitest';
import {
  AccountValidator,
  ledgerKindForAccountType,
} from '../../src/modules/accounts/domain/entities/account.js';
import { InvalidAccountConfigError } from '../../src/modules/accounts/domain/errors/account.errors.js';
import { InvalidMoneyAmountError } from '../../src/shared/domain/money.js';

describe('AccountValidator', () => {
  it('clasifica CREDIT_CARD como LIABILITY y el resto como ASSET', () => {
    expect(ledgerKindForAccountType('CREDIT_CARD')).toBe('LIABILITY');
    expect(ledgerKindForAccountType('SAVINGS')).toBe('ASSET');
    expect(ledgerKindForAccountType('CHECKING')).toBe('ASSET');
    expect(ledgerKindForAccountType('CASH')).toBe('ASSET');
    expect(ledgerKindForAccountType('DIGITAL_WALLET')).toBe('ASSET');
    expect(ledgerKindForAccountType('INVESTMENT')).toBe('ASSET');
  });

  it('valida tarjeta de crédito con cupo positivo y días válidos', () => {
    expect(() =>
      AccountValidator.validateCreate({
        name: 'Visa Oro',
        type: 'CREDIT_CARD',
        currency: 'COP',
        initialBalance: 0n,
        creditLimit: 5_000_000n,
        billingDay: 15,
        paymentDueDay: 28,
      }),
    ).not.toThrow();
  });

  it('rechaza tarjeta sin cupo o con deuda inicial negativa, y días fuera de rango', () => {
    expect(() =>
      AccountValidator.validateCreate({
        name: 'Visa',
        type: 'CREDIT_CARD',
        currency: 'COP',
        initialBalance: 0n,
        creditLimit: null,
      }),
    ).toThrow(InvalidAccountConfigError);

    expect(() =>
      AccountValidator.validateCreate({
        name: 'Visa',
        type: 'CREDIT_CARD',
        currency: 'COP',
        initialBalance: -100n,
        creditLimit: 1000n,
      }),
    ).toThrow(InvalidMoneyAmountError);

    expect(() =>
      AccountValidator.validateCreate({
        name: 'Visa',
        type: 'CREDIT_CARD',
        currency: 'COP',
        initialBalance: 0n,
        creditLimit: 1000n,
        billingDay: 32,
      }),
    ).toThrow(InvalidAccountConfigError);
  });

  it('rechaza atributos de tarjeta en cuentas no CREDIT_CARD', () => {
    expect(() =>
      AccountValidator.validateCreate({
        name: 'Efectivo',
        type: 'CASH',
        currency: 'COP',
        initialBalance: 0n,
        creditLimit: 1000n,
      }),
    ).toThrow(InvalidAccountConfigError);
  });
});
