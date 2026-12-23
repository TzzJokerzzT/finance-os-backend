import { DomainError } from '../../../../shared/domain/domain-error.js';

export class InvalidCurrentPasswordError extends DomainError {
  readonly code = 'INVALID_CURRENT_PASSWORD';

  constructor() {
    super('La contraseña actual no es correcta.');
  }
}

export class SamePasswordNotAllowedError extends DomainError {
  readonly code = 'SAME_PASSWORD_NOT_ALLOWED';

  constructor() {
    super('La nueva contraseña debe ser diferente a la contraseña actual.');
  }
}

export class AvatarUploadNotFoundError extends DomainError {
  readonly code = 'AVATAR_UPLOAD_NOT_FOUND';

  constructor() {
    super('No se encontró la foto temporal en R2 o el enlace expiró. Solicita una nueva subida.');
  }
}
