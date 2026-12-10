import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
  fields?: Record<string, string[]>;
}

const DEFAULT_ERROR_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS',
  500: 'INTERNAL_ERROR',
};

const RATE_LIMIT_MESSAGE = 'Demasiadas solicitudes. Espera un momento antes de reintentar.';

/**
 * Contrato de error único para toda la API. Nunca expone detalles internos ni
 * datos sensibles: los errores no controlados se registran y se responden genéricos.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      response.status(status).json(this.normalize(status, exception.getResponse()));
      return;
    }

    this.logger.error(
      'Error no controlado',
      exception instanceof Error ? exception.stack : String(exception),
    );

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'INTERNAL_ERROR',
      message: 'Ocurrió un error interno. Intenta de nuevo más tarde.',
    });
  }

  private normalize(status: number, payload: string | object): ErrorBody {
    const body: ErrorBody = {
      statusCode: status,
      error: DEFAULT_ERROR_CODES[status] ?? 'ERROR',
      message: 'La solicitud no pudo procesarse.',
    };

    if (status === HttpStatus.TOO_MANY_REQUESTS) {
      body.message = RATE_LIMIT_MESSAGE;
      return body;
    }

    if (typeof payload === 'string') {
      body.message = payload;
      return body;
    }

    const record = payload as Record<string, unknown>;

    // Solo se acepta un código propio si ya viene en MAYÚSCULAS_CON_GUION_BAJO;
    // el `error` por defecto de NestJS es la frase HTTP en inglés y no se propaga.
    if (typeof record.error === 'string' && /^[A-Z][A-Z0-9_]*$/.test(record.error)) {
      body.error = record.error;
    }

    const message = record.message;
    if (typeof message === 'string' && message.length > 0) {
      body.message = message;
    } else if (Array.isArray(message) && message.length > 0) {
      body.message = message.join(' ');
    }

    if (isFieldErrors(record.fields)) {
      body.fields = record.fields;
    }

    return body;
  }
}

function isFieldErrors(value: unknown): value is Record<string, string[]> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  return Object.values(value).every(
    (messages) => Array.isArray(messages) && messages.every((item) => typeof item === 'string'),
  );
}
