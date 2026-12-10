import { ThrottlerStorageService } from '@nestjs/throttler';
import { describe, expect, it } from 'vitest';
import {
  RedisThrottlerStorage,
  type ThrottlerRedisClient,
} from '../src/common/throttling/redis-throttler.storage';
import { createThrottlerStorage } from '../src/common/throttling/throttler-storage.provider';
import type { AppConfig } from '../src/config/app-config';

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

describe('Almacenamiento del throttler', () => {
  it('usa la memoria del proceso cuando Upstash no está configurado', () => {
    expect(createThrottlerStorage(configWith(null))).toBeInstanceOf(ThrottlerStorageService);
  });

  it('usa Redis cuando Upstash está configurado', () => {
    expect(
      createThrottlerStorage(configWith({ url: 'https://redis.upstash.io', token: 'token' })),
    ).toBeInstanceOf(RedisThrottlerStorage);
  });

  it('cuenta los impactos y bloquea al superar el límite', async () => {
    const storage = new RedisThrottlerStorage(new FakeRedis());

    expect(await storage.increment('ip', 60_000, 2, 30_000, 'auth')).toMatchObject({
      totalHits: 1,
      isBlocked: false,
    });
    expect(await storage.increment('ip', 60_000, 2, 30_000, 'auth')).toMatchObject({
      totalHits: 2,
      isBlocked: false,
    });

    const blocked = await storage.increment('ip', 60_000, 2, 30_000, 'auth');
    expect(blocked.isBlocked).toBe(true);
    expect(blocked.timeToBlockExpire).toBeGreaterThan(0);

    // Mientras el bloqueo siga vivo no se incrementa el contador de impactos.
    expect(await storage.increment('ip', 60_000, 2, 30_000, 'auth')).toMatchObject({
      totalHits: 3,
      isBlocked: true,
    });
  });

  it('separa los contadores por perfil de ruta', async () => {
    const storage = new RedisThrottlerStorage(new FakeRedis());

    await storage.increment('ip', 60_000, 1, 30_000, 'auth');

    expect(await storage.increment('ip', 60_000, 1, 30_000, 'register')).toMatchObject({
      totalHits: 1,
      isBlocked: false,
    });
  });

  it('falla abierta cuando Redis no responde', async () => {
    const broken: ThrottlerRedisClient = {
      incr: () => Promise.reject(new Error('sin conexión')),
      pexpire: () => Promise.reject(new Error('sin conexión')),
      pttl: () => Promise.reject(new Error('sin conexión')),
      set: () => Promise.reject(new Error('sin conexión')),
    };

    const record = await new RedisThrottlerStorage(broken).increment(
      'ip',
      60_000,
      1,
      30_000,
      'auth',
    );

    expect(record).toMatchObject({ isBlocked: false, timeToBlockExpire: 0 });
  });
});
