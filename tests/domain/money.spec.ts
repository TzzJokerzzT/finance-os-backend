import { describe, expect, it } from 'vitest';
import {
  CurrencyMismatchError,
  InvalidMoneyAmountError,
  Money,
} from '../../src/shared/domain/money.js';

describe('Money (unidades menores en bigint)', () => {
  it('opera suma, resta, negación y comparación con precisión exacta', () => {
    const a = Money.fromMinor(1_500_000, 'cop');
    const b = Money.fromMinor(250_000, 'COP');

    expect(a.currency).toBe('COP');
    expect(a.add(b).amountMinor).toBe(1_750_000n);
    expect(a.subtract(b).amountMinor).toBe(1_250_000n);
    expect(b.negate().amountMinor).toBe(-250_000n);
    expect(a.compare(b)).toBe(1);
    expect(Money.zero('COP').isZero()).toBe(true);
  });

  it('rechaza decimales, NaN, Infinity y monedas inválidas', () => {
    expect(() => Money.fromMinor(10.5, 'COP')).toThrow(InvalidMoneyAmountError);
    expect(() => Money.fromMinor(Number.NaN, 'COP')).toThrow(InvalidMoneyAmountError);
    expect(() => Money.fromMinor(Number.POSITIVE_INFINITY, 'COP')).toThrow(InvalidMoneyAmountError);
    expect(() => Money.fromMinor(100, 'CO')).toThrow(InvalidMoneyAmountError);
  });

  it('rechaza operar entre monedas distintas', () => {
    const cop = Money.fromMinor(10_000, 'COP');
    const usd = Money.fromMinor(10, 'USD');

    expect(() => cop.add(usd)).toThrow(CurrencyMismatchError);
    expect(() => cop.subtract(usd)).toThrow(CurrencyMismatchError);
    expect(() => cop.compare(usd)).toThrow(CurrencyMismatchError);
  });
});
