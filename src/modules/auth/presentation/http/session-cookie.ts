import type { Response } from 'express';
import type { AppConfig } from '../../../../shared/infrastructure/config/app-config.js';
import type { IssuedSession } from '../../application/dto/auth.dto.js';

/**
 * La cookie nunca se firma ni transporta datos: solo el token opaco.
 * `SameSite=Lax` permite la navegación normal del frontend y bloquea POST cruzados.
 * `maxAge` y `expires` se alinean siempre al TTL de inactividad restante (no a 30 días).
 */
export function setSessionCookie(
  config: AppConfig,
  response: Response,
  session: IssuedSession,
  now: Date = new Date(),
): void {
  const remainingMs = Math.max(0, session.expiresAt.getTime() - now.getTime());
  const alignedMaxAgeMs = Math.ceil(remainingMs / 1000) * 1000;

  response.cookie(config.sessionCookieName, session.token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: alignedMaxAgeMs,
    expires: session.expiresAt,
  });
}

export function clearSessionCookie(config: AppConfig, response: Response): void {
  response.clearCookie(config.sessionCookieName, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
  });
}
