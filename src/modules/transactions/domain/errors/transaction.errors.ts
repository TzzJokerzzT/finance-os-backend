import { DomainError } from '../../../../shared/domain/domain-error.js';

export class TransactionNotFoundError extends DomainError {
  readonly code = 'TRANSACTION_NOT_FOUND';

  constructor() {
    super('La transacción solicitada no existe.');
  }
}

export class TransactionImmutableError extends DomainError {
  readonly code = 'TRANSACTION_IMMUTABLE';

  constructor() {
    super('Una transacción publicada es inmutable; crea una reversión si necesitas corregirla.');
  }
}

export class InvalidTransactionTransitionError extends DomainError {
  readonly code = 'INVALID_TRANSACTION_TRANSITION';

  constructor(message = 'La transición de estado de la transacción no está permitida.') {
    super(message);
  }
}

export class TransactionAlreadyReversedError extends DomainError {
  readonly code = 'TRANSACTION_ALREADY_REVERSED';

  constructor() {
    super('La transacción ya fue revertida anteriormente.');
  }
}

export class SameAccountTransferError extends DomainError {
  readonly code = 'SAME_ACCOUNT_TRANSFER';

  constructor() {
    super('La cuenta de origen y la de destino deben ser distintas.');
  }
}

export class ZeroAdjustmentDeltaError extends DomainError {
  readonly code = 'ZERO_ADJUSTMENT_DELTA';

  constructor() {
    super('El saldo objetivo coincide con el saldo actual; no hay diferencia para ajustar.');
  }
}

export class CreditLimitExceededError extends DomainError {
  readonly code = 'CREDIT_LIMIT_EXCEEDED';

  constructor() {
    super('La compra excede el cupo disponible de la tarjeta de crédito.');
  }
}

export class CreditPaymentExceedsDebtError extends DomainError {
  readonly code = 'CREDIT_PAYMENT_EXCEEDS_DEBT';

  constructor() {
    super('El pago no puede superar la deuda actual de la tarjeta de crédito.');
  }
}

export class NotACreditCardError extends DomainError {
  readonly code = 'NOT_A_CREDIT_CARD';

  constructor() {
    super('La cuenta indicada no es una tarjeta de crédito.');
  }
}

export class CreditCardSourceNotAllowedError extends DomainError {
  readonly code = 'CREDIT_CARD_SOURCE_NOT_ALLOWED';

  constructor() {
    super('El pago de tarjeta debe realizarse desde una cuenta de activo, no desde otra tarjeta.');
  }
}
