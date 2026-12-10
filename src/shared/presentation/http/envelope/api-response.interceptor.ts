import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { map, type Observable } from 'rxjs';
import { type ApiSuccessBody, successBody } from './api-envelope.js';
import { RESPONSE_MESSAGE_KEY } from './response-message.decorator.js';

const DEFAULT_MESSAGE = 'Operación exitosa';

/**
 * Envuelve toda respuesta con contenido en `{ status, data, message }`.
 * Las respuestas 204 no llevan cuerpo, así que pasan sin sobre.
 */
@Injectable()
export class ApiResponseInterceptor<T> implements NestInterceptor<T, ApiSuccessBody<T> | T> {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<ApiSuccessBody<T> | T> {
    const response = context.switchToHttp().getResponse<Response>();

    return next.handle().pipe(
      map((data) => {
        if (response.statusCode === HttpStatus.NO_CONTENT || data === undefined) {
          return data;
        }

        const message =
          this.reflector.get<string>(RESPONSE_MESSAGE_KEY, context.getHandler()) ?? DEFAULT_MESSAGE;

        return successBody(data, message);
      }),
    );
  }
}
