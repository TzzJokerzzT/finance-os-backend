import { SetMetadata } from '@nestjs/common';
import type { RateLimitProfile } from '../../../application/rate-limit.js';

export const RATE_LIMIT_PROFILE_KEY = 'finance-os:rate-limit-profile';

/**
 * Selecciona el perfil de rate limiting de una ruta. Sin perfil, aplica el límite global.
 * La guarda lee este metadato para decidir qué cupo consumir.
 */
export const RateLimitProfileDecorator = (
  profile: Exclude<RateLimitProfile, 'global'>,
): MethodDecorator & ClassDecorator => SetMetadata(RATE_LIMIT_PROFILE_KEY, profile);
