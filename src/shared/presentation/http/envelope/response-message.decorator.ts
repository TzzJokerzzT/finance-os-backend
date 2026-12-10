import { SetMetadata } from '@nestjs/common';

export const RESPONSE_MESSAGE_KEY = 'finance-os:response-message';

/** Mensaje legible que el interceptor coloca en el sobre de éxito. */
export const ResponseMessage = (message: string): MethodDecorator =>
  SetMetadata(RESPONSE_MESSAGE_KEY, message);
