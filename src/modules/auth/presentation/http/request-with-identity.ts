import type { Request } from 'express';
import type { SessionIdentity } from '../../application/dto/auth.dto.js';

/** `cookies` lo declara `@types/cookie-parser`; aquí solo se añade la identidad resuelta. */
export interface RequestWithIdentity extends Request {
  identity?: SessionIdentity;
}
