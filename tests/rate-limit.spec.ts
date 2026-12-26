import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../src/shared/infrastructure/config/app-config.js';
import { InMemoryRateLimitStorage } from '../src/shared/infrastructure/throttling/in-memory-rate-limit.storage.js';
import { createRateLimitStorage } from '../src/shared/infrastructure/throttling/rate-limit-storage.provider.js';
import {
  RedisRateLimitStorage,
  type ThrottlerRedisClient,
} from '../src/shared/infrastructure/throttling/redis-rate-limit.storage.js';

/** Doble en memoria con la misma semántica que usa el almacenamiento (INCR + PTTL). */
class FakeRedis implements ThrottlerRedisClient {
  private readonly entries = new Map<string, { hits: number; expiresAt: number }>();

  async incr(key: string): Promise<number> {
    const entry = this.entries.get(key) ?? { hits: 0, expiresAt: 0 };
    entry.hits += 1;
    this.entries.set(key, entry);
    return entry.hits;
  }

  async pexpire(key: string, milliseconds: number): Promise<number> {
    const entry = this.entries.get(key);

    if (entry) {
      entry.expiresAt = Date.now() + milliseconds;
    }

    return 1;
  }

  async pttl(key: string): Promise<number> {
    const entry = this.entries.get(key);

    if (!entry) {
      return -2;
    }

    return entry.expiresAt === 0 ? -1 : entry.expiresAt - Date.now();
  }

  async set(key: string, _value: unknown, options: { px: number }): Promise<unknown> {
    this.entries.set(key, { hits: 1, expiresAt: Date.now() + options.px });
    return 'OK';
  }
}

const configWith = (redis: { url: string; token: string } | null): AppConfig =>
  ({ redis }) as unknown as AppConfig;

const storages = [
  ['memoria', () => new InMemoryRateLimitStorage()],
  ['Redis', () => new RedisRateLimitStorage(new FakeRedis())],
] as const;

describe('Almacenamiento del rate limiting', () => {
  it('usa la memoria del proceso cuando Upstash no está configurado', () => {
    expect(createRateLimitStorage(configWith(null))).toBeInstanceOf(InMemoryRateLimitStorage);
  });

  it('usa Redis cuando Upstash está configurado', () => {
    expect(
      createRateLimitStorage(configWith({ url: 'https://redis.upstash.io', token: 'token' })),
    ).toBeInstanceOf(RedisRateLimitStorage);
  });

  for (const [name, create] of storages) {
    it(`cuenta los impactos y bloquea al superar el límite (${name})`, async () => {
      const storage = create();

      expect(await storage.increment('ip', 60_000, 2, 30_000, 'auth')).toMatchObject({
        totalHits: 1,
        isBlocked: false,
      });
      expect(await storage.increment('ip', 60_000, 2, 30_000, 'auth')).toMatchObject({
        totalHits: 2,
        isBlocked: false,
      });
      const firstBlock = await storage.increment('ip', 60_000, 2, 30_000, 'auth');
      expect(firstBlock).toMatchObject({ isBlocked: true });
      expect(firstBlock.retryAfterMs).toBeGreaterThan(0);
      expect(firstBlock.retryAfterMs).toBeLessThanOrEqual(30_000);

      // Mientras el bloqueo siga vivo no se vuelve a permitir el paso y expone el tiempo restante.
      const stillBlocked = await storage.increment('ip', 60_000, 2, 30_000, 'auth');
      expect(stillBlocked).toMatchObject({ isBlocked: true });
      expect(stillBlocked.retryAfterMs).toBeGreaterThan(0);
      expect(stillBlocked.retryAfterMs).toBeLessThanOrEqual(30_000);
    });

    it(`separa los contadores por clave (${name})`, async () => {
      const storage = create();

      await storage.increment('ip-a', 60_000, 1, 30_000, 'auth');

      expect(await storage.increment('ip-b', 60_000, 1, 30_000, 'auth')).toMatchObject({
        totalHits: 1,
        isBlocked: false,
      });
    });
  }

  it('falla abierta cuando Redis no responde', async () => {
    const broken: ThrottlerRedisClient = {
      incr: () => Promise.reject(new Error('sin conexión')),
      pexpire: () => Promise.reject(new Error('sin conexión')),
      pttl: () => Promise.reject(new Error('sin conexión')),
      set: () => Promise.reject(new Error('sin conexión')),
    };

    const record = await new RedisRateLimitStorage(broken).increment(
      'ip',
      60_000,
      1,
      30_000,
      'auth',
    );

    expect(record).toMatchObject({ isBlocked: false });
  });
});
