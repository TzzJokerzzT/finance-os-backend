import type { Provider } from '@nestjs/common';
import {
  ThrottlerStorageService,
  ThrottlerStorage as ThrottlerStorageToken,
} from '@nestjs/throttler';
import { Redis } from '@upstash/redis';
import { AppConfig } from '../../config/app-config';
import { RedisThrottlerStorage } from './redis-throttler.storage';

/**
 * Elige el almacenamiento del throttler: Redis compartido cuando está configurado,
 * memoria del proceso cuando no. `validateEnv` exige Redis en producción, así que el
 * camino en memoria queda para desarrollo y tests.
 */
export function createThrottlerStorage(config: AppConfig) {
  const redis = config.redis;

  if (!redis) {
    return new ThrottlerStorageService();
  }

  return new RedisThrottlerStorage(
    new Redis({ url: redis.url, token: redis.token, retry: { retries: 1, backoff: () => 50 } }),
  );
}

export const throttlerStorageProvider: Provider = {
  provide: ThrottlerStorageToken,
  inject: [AppConfig],
  useFactory: createThrottlerStorage,
};
