import { DomainError } from '../../../../shared/domain/domain-error.js';

export class CategoryNotFoundError extends DomainError {
  readonly code = 'CATEGORY_NOT_FOUND';

  constructor() {
    super('La categoría solicitada no existe.');
  }
}

export class CategoryTypeMismatchError extends DomainError {
  readonly code = 'CATEGORY_TYPE_MISMATCH';

  constructor(
    message = 'El tipo de la categoría no coincide con la categoría padre o la operación.',
  ) {
    super(message);
  }
}

export class CategoryCycleDetectedError extends DomainError {
  readonly code = 'CATEGORY_CYCLE_DETECTED';

  constructor() {
    super('La jerarquía de categorías no puede formar un ciclo.');
  }
}

export class CategoryInactiveError extends DomainError {
  readonly code = 'CATEGORY_INACTIVE';

  constructor() {
    super('La categoría está inactiva y no admite movimientos nuevos.');
  }
}

export class CategoryNameTakenError extends DomainError {
  readonly code = 'CATEGORY_NAME_TAKEN';

  constructor() {
    super('Ya existe una categoría con ese nombre en el mismo nivel y tipo.');
  }
}
