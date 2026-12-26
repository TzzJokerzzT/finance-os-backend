import { DomainError } from './domain-error.js';

export class InvalidMoneyAmountError extends DomainError {
  readonly code = 'INVALID_MONEY_AMOUNT';

  constructor(message = 'El monto debe ser un número entero en unidades menores.') {
    super(message);
  }
}

export class CurrencyMismatchError extends DomainError {
  readonly code = 'CURRENCY_MISMATCH';

  constructor(expected: string, actual: string) {
    super(`Moneda incompatible: se esperaba ${expected} y se recibió ${actual}.`);
  }
}

export const CURRENCY_CODE_REGEX = /^[A-Z]{3}$/;

/**
 * Unidad monetaria única de FinanceOS: todos los montos se almacenan, calculan y exponen
 * como enteros exactos en `bigint` (pesos/unidades enteras sin centavos fraccionarios; ej.
 * `900000` representa `$900.000` en base de datos, API, pantalla, Excel y PDF).
 * Nunca acepta decimales ni valores fuera de rango seguro.
 */
export class Money {
  private constructor(
    readonly amountMinor: bigint,
    readonly currency: string,
  ) {}

  static fromMinor(value: number | bigint, currency: string): Money {
    const normalizedCurrency = currency.trim().toUpperCase();

    if (!CURRENCY_CODE_REGEX.test(normalizedCurrency)) {
      throw new InvalidMoneyAmountError('La moneda debe ser un código ISO de 3 letras.');
    }

    if (typeof value === 'number') {
      if (!Number.isSafeInteger(value)) {
        throw new InvalidMoneyAmountError(
          'El monto debe ser un entero seguro en unidades menores (sin decimales).',
        );
      }

      return new Money(BigInt(value), normalizedCurrency);
    }

    return new Money(value, normalizedCurrency);
  }

  static zero(currency: string): Money {
    return Money.fromMinor(0n, currency);
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amountMinor + other.amountMinor, this.currency);
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amountMinor - other.amountMinor, this.currency);
  }

  negate(): Money {
    return new Money(-this.amountMinor, this.currency);
  }

  abs(): Money {
    return new Money(this.amountMinor < 0n ? -this.amountMinor : this.amountMinor, this.currency);
  }

  compare(other: Money): -1 | 0 | 1 {
    this.assertSameCurrency(other);
    if (this.amountMinor < other.amountMinor) {
      return -1;
    }
    if (this.amountMinor > other.amountMinor) {
      return 1;
    }
    return 0;
  }

  isZero(): boolean {
    return this.amountMinor === 0n;
  }

  isPositive(): boolean {
    return this.amountMinor > 0n;
  }

  isNegative(): boolean {
    return this.amountMinor < 0n;
  }

  toSafeNumber(): number {
    if (
      this.amountMinor > BigInt(Number.MAX_SAFE_INTEGER) ||
      this.amountMinor < BigInt(Number.MIN_SAFE_INTEGER)
    ) {
      throw new InvalidMoneyAmountError('El monto excede el rango seguro de enteros JSON.');
    }

    return Number(this.amountMinor);
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new CurrencyMismatchError(this.currency, other.currency);
    }
  }
}

export function bigintToSafeNumber(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new InvalidMoneyAmountError('El monto excede el rango seguro de enteros JSON.');
  }

  return Number(value);
}
