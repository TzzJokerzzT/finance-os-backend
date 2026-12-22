import { DomainError } from '../../../../shared/domain/domain-error.js';

export class EmailAlreadyTakenError extends DomainError {
  readonly code = 'EMAIL_TAKEN';

  constructor() {
    super('El correo ya está registrado');
  }
}

export class InvalidCredentialsError extends DomainError {
  readonly code = 'INVALID_CREDENTIALS';

  constructor() {
    super('Credenciales inválidas');
  }
}

export class InvalidSessionError extends DomainError {
  readonly code = 'UNAUTHENTICATED';

  constructor() {
    super('La sesión no es válida o expiró');
  }
}

export class SessionExpiredError extends DomainError {
  readonly code = 'SESSION_EXPIRED';

  constructor() {
    super('La sesión expiró por inactividad');
  }
}

export class SessionReuseDetectedError extends DomainError {
  readonly code = 'SESSION_REUSED';

  constructor() {
    super('La sesión ya fue reemplazada por otra');
  }
}

export class InvalidEmailError extends DomainError {
  readonly code = 'INVALID_EMAIL';

  constructor() {
    super('El correo no tiene un formato válido');
  }
}

export class WeakPasswordError extends DomainError {
  readonly code = 'WEAK_PASSWORD';

  constructor() {
    super('La contraseña no cumple la política mínima');
  }
}

export class InvalidDisplayNameError extends DomainError {
  readonly code = 'INVALID_DISPLAY_NAME';

  constructor() {
    super('El nombre no tiene una longitud válida');
  }
}
