import type { Response } from 'express';
import type { AppConfig } from '../../config/app-config';
import type { IssuedSession } from './auth.types';

/**
 * La cookie nunca se firma ni transporta datos: solo el token opaco.
 * `SameSite=Lax` permite la navegación normal del frontend y bloquea POST cruzados.
 */
export function setSessionCookie(
  config: AppConfig,
  response: Response,
  session: IssuedSession,
): void {
  response.cookie(config.sessionCookieName, session.token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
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
