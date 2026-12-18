import { DomainError } from '../../../../shared/domain/domain-error.js';

export class NotificationNotFoundError extends DomainError {
  readonly code = 'NOTIFICATION_NOT_FOUND';

  constructor(message = 'La notificación solicitada no existe.') {
    super(message);
  }
}

export class InvalidNotificationConfigError extends DomainError {
  readonly code = 'INVALID_NOTIFICATION_CONFIG';

  constructor(message = 'La configuración de la alerta o notificación no es válida.') {
    super(message);
  }
}
