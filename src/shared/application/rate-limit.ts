/** Perfiles de rate limiting. Sin perfil declarado, la ruta usa `global`. */
export type RateLimitProfile = 'global' | 'auth' | 'register';

export interface RateLimitRecord {
  totalHits: number;
  isBlocked: boolean;
}

/**
 * Puerto del contador de peticiones. La implementación decide dónde vive el estado
 * (memoria del proceso o Redis compartido entre instancias).
 */
export interface RateLimitStorage {
  increment(
    key: string,
    ttlMs: number,
    limit: number,
    blockDurationMs: number,
    profile: RateLimitProfile,
  ): Promise<RateLimitRecord>;
}

export const RATE_LIMIT_STORAGE = Symbol('RATE_LIMIT_STORAGE');
