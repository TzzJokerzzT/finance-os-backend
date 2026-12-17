import { DomainError } from '../../../../shared/domain/domain-error.js';

export class BudgetNotFoundError extends DomainError {
  readonly code = 'BUDGET_NOT_FOUND';

  constructor(message = 'El presupuesto solicitado no existe.') {
    super(message);
  }
}

export class BudgetOverlapError extends DomainError {
  readonly code = 'BUDGET_OVERLAP';

  constructor(
    message = 'Ya existe un presupuesto activo para esta categoría en un periodo superpuesto.',
  ) {
    super(message);
  }
}

export class BudgetAlreadyConsumedError extends DomainError {
  readonly code = 'BUDGET_ALREADY_CONSUMED';

  constructor(
    message = 'No se puede modificar el monto límite de un presupuesto que ya registra consumo.',
  ) {
    super(message);
  }
}

export class BudgetCategoryInvalidError extends DomainError {
  readonly code = 'BUDGET_CATEGORY_INVALID';

  constructor(
    message = 'Los presupuestos solo pueden vincularse a una categoría de gastos activa.',
  ) {
    super(message);
  }
}

export class BudgetPeriodNotEndedError extends DomainError {
  readonly code = 'BUDGET_PERIOD_NOT_ENDED';

  constructor(message = 'Solo se puede cerrar un presupuesto cuando ha finalizado su periodo.') {
    super(message);
  }
}

export class BudgetInvalidConfigError extends DomainError {
  readonly code = 'BUDGET_INVALID_CONFIG';

  constructor(message: string) {
    super(message);
  }
}

export class NotificationNotFoundError extends DomainError {
  readonly code = 'NOTIFICATION_NOT_FOUND';

  constructor(message = 'La notificación solicitada no existe.') {
    super(message);
  }
}
