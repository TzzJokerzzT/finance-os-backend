import { HttpException } from '@nestjs/common';

export interface AppExceptionOptions {
  code: string;
  status: number;
  message: string;
  fields?: Record<string, string[]> | null;
}

/**
 * Excepción de la capa HTTP: ya conoce su estado y su mensaje final.
 * La usan pipes, guardas y cualquier punto de presentación que no venga del dominio.
 */
export class AppException extends HttpException {
  readonly code: string;
  readonly fields: Record<string, string[]> | null;

  constructor(options: AppExceptionOptions) {
    super({ code: options.code, message: options.message }, options.status);
    this.code = options.code;
    this.fields = options.fields ?? null;
  }
}
