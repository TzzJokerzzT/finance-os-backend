import type { Provider } from '@nestjs/common';
import { Redis } from '@upstash/redis';
import { RATE_LIMIT_STORAGE, type RateLimitStorage } from '../../application/rate-limit.js';
import { AppConfig } from '../config/app-config.js';
import { InMemoryRateLimitStorage } from './in-memory-rate-limit.storage.js';
import { RedisRateLimitStorage } from './redis-rate-limit.storage.js';

/**
 * Elige el almacenamiento del contador: Redis compartido cuando está configurado,
 * memoria del proceso cuando no. `validateEnv` exige Redis en producción, así que el
 * camino en memoria queda para desarrollo y tests.
 */
export function createRateLimitStorage(config: AppConfig): RateLimitStorage {
  const redis = config.redis;

  if (!redis) {
    return new InMemoryRateLimitStorage();
  }

  return new RedisRateLimitStorage(
    new Redis({ url: redis.url, token: redis.token, retry: { retries: 1, backoff: () => 50 } }),
  );
}

export const rateLimitStorageProvider: Provider = {
  provide: RATE_LIMIT_STORAGE,
  inject: [AppConfig],
  useFactory: createRateLimitStorage,
};
