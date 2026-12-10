import type { Request } from 'express';
import type { AuthenticatedUser } from './auth.types';

/** `cookies` lo declara `@types/cookie-parser`; aquí solo se añade la identidad resuelta. */
export interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}
