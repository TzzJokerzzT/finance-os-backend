import { DomainError } from '../../../../shared/domain/domain-error.js';

export class InvalidAnalyticsQueryError extends DomainError {
  readonly code = 'INVALID_ANALYTICS_QUERY';

  constructor(message = 'Los parámetros de consulta analítica no son válidos.') {
    super(message);
  }
}
