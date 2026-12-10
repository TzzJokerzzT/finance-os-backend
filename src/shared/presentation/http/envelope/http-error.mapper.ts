import type { DomainError } from '../../../domain/domain-error.js';

export interface HttpErrorDescriptor {
  status: number;
  message: string;
}

/**
 * Traducción de errores de dominio a HTTP. El dominio no sabe qué es un 409 ni escribe
 * mensajes para el usuario; esta tabla es la única que lo decide.
 */
const DOMAIN_ERROR_CATALOG: Record<string, HttpErrorDescriptor> = {
  EMAIL_TAKEN: { status: 409, message: 'Ya existe una cuenta con este correo.' },
  INVALID_CREDENTIALS: { status: 401, message: 'Correo o contraseña incorrectos.' },
  SESSION_REUSED: {
    status: 401,
    message: 'La sesión fue reemplazada. Inicia sesión de nuevo.',
  },
  UNAUTHENTICATED: { status: 401, message: 'La sesión no es válida o expiró.' },
  INVALID_EMAIL: { status: 400, message: 'El correo no tiene un formato válido.' },
  WEAK_PASSWORD: { status: 400, message: 'La contraseña no cumple la política mínima.' },
  INVALID_DISPLAY_NAME: { status: 400, message: 'El nombre no tiene una longitud válida.' },
};

export function describeDomainError(error: DomainError): HttpErrorDescriptor {
  return (
    DOMAIN_ERROR_CATALOG[error.code] ?? { status: 400, message: 'La solicitud no pudo procesarse.' }
  );
}

/** Códigos por estado HTTP, para lo que no viene del dominio (throttler, 404 de NestJS…). */
const STATUS_CATALOG: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS',
  500: 'INTERNAL_ERROR',
};

export function codeForStatus(status: number): string {
  return STATUS_CATALOG[status] ?? 'ERROR';
}
