import { type ArgumentMetadata, Injectable, type PipeTransform } from '@nestjs/common';
import * as v from 'valibot';
import { AppException } from '../errors/app.exception.js';
import { toFieldErrors } from '../valibot/issues.js';

/**
 * NestJS asume `class-validator`. Este pipe adapta valibot: recibe el esquema y
 * devuelve el valor ya transformado (trim, minúsculas) tipado como salida del esquema.
 */
@Injectable()
export class ValibotValidationPipe<TSchema extends v.GenericSchema> implements PipeTransform {
  constructor(private readonly schema: TSchema) {}

  transform(value: unknown, _metadata: ArgumentMetadata): v.InferOutput<TSchema> {
    const result = v.safeParse(this.schema, value ?? {});

    if (!result.success) {
      throw new AppException({
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'La solicitud contiene datos inválidos.',
        fields: toFieldErrors(result.issues),
      });
    }

    return result.output;
  }
}
