import { DomainError } from '../../../../shared/domain/domain-error.js';

export class RecurringRuleNotFoundError extends DomainError {
  readonly code = 'RECURRING_RULE_NOT_FOUND';

  constructor(message = 'La regla recurrente solicitada no existe.') {
    super(message);
  }
}

export class RecurringRuleInvalidConfigError extends DomainError {
  readonly code = 'RECURRING_RULE_INVALID_CONFIG';

  constructor(message: string) {
    super(message);
  }
}

export class RecurringExecutionNotFoundError extends DomainError {
  readonly code = 'RECURRING_EXECUTION_NOT_FOUND';

  constructor(message = 'La ejecución recurrente solicitada no existe.') {
    super(message);
  }
}

export class RecurringExecutionAlreadyResolvedError extends DomainError {
  readonly code = 'RECURRING_EXECUTION_ALREADY_RESOLVED';

  constructor(message = 'La ejecución recurrente ya fue confirmada o descartada.') {
    super(message);
  }
}
