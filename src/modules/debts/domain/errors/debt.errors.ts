import { DomainError } from '../../../../shared/domain/domain-error.js';

export class DebtNotFoundError extends DomainError {
  readonly code = 'DEBT_NOT_FOUND';

  constructor(message = 'La deuda solicitada no existe.') {
    super(message);
  }
}

export class DebtInvalidConfigError extends DomainError {
  readonly code = 'DEBT_INVALID_CONFIG';

  constructor(message: string) {
    super(message);
  }
}

export class DebtInstallmentBelowInterestError extends DomainError {
  readonly code = 'DEBT_INSTALLMENT_BELOW_INTEREST';

  constructor(message: string) {
    super(message);
  }
}

export class DebtPaymentExceedsPrincipalError extends DomainError {
  readonly code = 'DEBT_PAYMENT_EXCEEDS_PRINCIPAL';

  constructor(message = 'El abono a capital supera el capital pendiente de la deuda.') {
    super(message);
  }
}

export class DebtPaymentBreakdownInvalidError extends DomainError {
  readonly code = 'DEBT_PAYMENT_BREAKDOWN_INVALID';

  constructor(
    message = 'El desglose de capital, interés, seguros y comisiones no coincide con el pago total.',
  ) {
    super(message);
  }
}

export class DebtNotActiveError extends DomainError {
  readonly code = 'DEBT_NOT_ACTIVE';

  constructor(message = 'La deuda no se encuentra activa para recibir pagos.') {
    super(message);
  }
}
