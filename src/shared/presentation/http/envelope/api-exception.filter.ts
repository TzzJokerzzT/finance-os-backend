import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { DomainError } from '../../../domain/domain-error.js';
import { AppException } from '../errors/app.exception.js';
import { errorBody } from './api-envelope.js';
import { codeForStatus, describeDomainError } from './http-error.mapper.js';

const RATE_LIMIT_MESSAGE = 'Demasiadas solicitudes. Espera un momento antes de reintentar.';
const UNEXPECTED_MESSAGE = 'Ocurrió un error interno. Intenta de nuevo más tarde.';

/**
 * Único punto que escribe errores. Traduce dominio, HTTP y fallos inesperados al mismo
 * sobre, sin dejar escapar stack, SQL ni datos de otra cuenta.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof AppException) {
      response
        .status(exception.getStatus())
        .json(errorBody(exception.code, exception.message, exception.fields));
      return;
    }

    if (exception instanceof DomainError) {
      const { status, message } = describeDomainError(exception);
      response.status(status).json(errorBody(exception.code, message));
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const message =
        status === HttpStatus.TOO_MANY_REQUESTS ? RATE_LIMIT_MESSAGE : this.messageOf(exception);
      const fields = status === HttpStatus.TOO_MANY_REQUESTS ? null : this.fieldsOf(exception);

      response.status(status).json(errorBody(codeForStatus(status), message, fields));
      return;
    }

    this.logger.error(
      'Error no controlado',
      exception instanceof Error ? exception.stack : String(exception),
    );

    response
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json(errorBody(codeForStatus(HttpStatus.INTERNAL_SERVER_ERROR), UNEXPECTED_MESSAGE));
  }

  private messageOf(exception: HttpException): string {
    const payload = exception.getResponse();

    if (typeof payload === 'string') {
      return payload;
    }

    const message = (payload as { message?: unknown }).message;

    if (typeof message === 'string' && message.length > 0) {
      return message;
    }

    if (Array.isArray(message) && message.length > 0) {
      return message.join(' ');
    }

    return 'La solicitud no pudo procesarse.';
  }

  private fieldsOf(exception: HttpException): Record<string, string[]> | null {
    const payload = exception.getResponse();

    if (typeof payload === 'string') {
      return null;
    }

    const fields = (payload as { fields?: unknown }).fields;

    if (typeof fields !== 'object' || fields === null) {
      return null;
    }

    const entries = Object.entries(fields).filter(
      (entry): entry is [string, string[]] =>
        Array.isArray(entry[1]) && entry[1].every((item) => typeof item === 'string'),
    );

    return entries.length > 0 ? Object.fromEntries(entries) : null;
  }
}
