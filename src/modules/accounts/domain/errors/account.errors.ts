import { DomainError } from '../../../../shared/domain/domain-error.js';

export class AccountNameTakenError extends DomainError {
  readonly code = 'ACCOUNT_NAME_TAKEN';

  constructor() {
    super('Ya existe una cuenta con ese nombre en el espacio.');
  }
}

export class AccountInactiveError extends DomainError {
  readonly code = 'ACCOUNT_INACTIVE';

  constructor() {
    super('La cuenta está inactiva y no admite operaciones.');
  }
}

export class AccountForbiddenError extends DomainError {
  readonly code = 'ACCOUNT_FORBIDDEN';

  constructor() {
    super('No tienes permisos para acceder a este recurso.');
  }
}

export class InvalidAccountConfigError extends DomainError {
  readonly code = 'INVALID_ACCOUNT_CONFIG';

  constructor(message = 'La configuración de la cuenta no es válida.') {
    super(message);
  }
}
