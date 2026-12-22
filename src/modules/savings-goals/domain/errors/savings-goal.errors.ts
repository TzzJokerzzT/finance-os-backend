import { DomainError } from '../../../../shared/domain/domain-error.js';

export class SavingsGoalNotFoundError extends DomainError {
  readonly code = 'SAVINGS_GOAL_NOT_FOUND';

  constructor(message = 'La meta de ahorro solicitada no existe.') {
    super(message);
  }
}

export class SavingsGoalInvalidConfigError extends DomainError {
  readonly code = 'SAVINGS_GOAL_INVALID_CONFIG';

  constructor(message: string) {
    super(message);
  }
}

export class GoalAllocationExceedsAvailableError extends DomainError {
  readonly code = 'GOAL_ALLOCATION_EXCEEDS_AVAILABLE';

  constructor(
    message = 'El aporte supera el saldo disponible sin comprometer en la cuenta asociada.',
  ) {
    super(message);
  }
}

export class GoalWithdrawalExceedsAccumulatedError extends DomainError {
  readonly code = 'GOAL_WITHDRAWAL_EXCEEDS_ACCUMULATED';

  constructor(message = 'El retiro supera el monto acumulado en la meta de ahorro.') {
    super(message);
  }
}

export class GoalTransactionInvalidError extends DomainError {
  readonly code = 'GOAL_TRANSACTION_INVALID';

  constructor(message = 'La transacción vinculada no es válida para esta meta de ahorro.') {
    super(message);
  }
}
