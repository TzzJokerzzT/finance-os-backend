import { DomainError } from '../../../../shared/domain/domain-error.js';

export class AttachmentNotFoundError extends DomainError {
  readonly code = 'ATTACHMENT_NOT_FOUND';

  constructor() {
    super('El adjunto solicitado no existe en este espacio de trabajo.');
  }
}

export class AttachmentLimitExceededError extends DomainError {
  readonly code = 'ATTACHMENT_LIMIT_EXCEEDED';

  constructor(maxPerTransaction: number) {
    super(`El movimiento ya alcanzó el máximo permitido de ${maxPerTransaction} adjuntos.`);
  }
}

export class AttachmentUploadExpiredError extends DomainError {
  readonly code = 'ATTACHMENT_UPLOAD_EXPIRED';

  constructor() {
    super(
      'La ventana temporal de subida expiró o el archivo no se subió a R2. Solicita una nueva URL.',
    );
  }
}

export class AttachmentNotAllowedForTransactionError extends DomainError {
  readonly code = 'ATTACHMENT_NOT_ALLOWED_FOR_TRANSACTION';

  constructor() {
    super(
      'Solo se permiten adjuntos en movimientos de ingreso, gasto, transferencia o ajuste de saldo.',
    );
  }
}

export class AttachmentTransactionReversedError extends DomainError {
  readonly code = 'ATTACHMENT_TRANSACTION_REVERSED';

  constructor() {
    super('No se pueden agregar ni eliminar adjuntos en un movimiento revertido.');
  }
}
