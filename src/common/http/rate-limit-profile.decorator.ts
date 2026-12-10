import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_PROFILE_KEY = 'finance-os:rate-limit-profile';

export type RateLimitProfileName = 'auth' | 'register';

/**
 * Selecciona el perfil de throttling de una ruta. Sin perfil, aplica el límite global.
 * El guard compara este metadato con el nombre del throttler configurado.
 */
export const RateLimitProfile = (profile: RateLimitProfileName): MethodDecorator & ClassDecorator =>
  SetMetadata(RATE_LIMIT_PROFILE_KEY, profile);
