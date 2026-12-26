import type { RateLimitRecord, RateLimitStorage } from '../../application/rate-limit.js';

interface Entry {
  hits: number;
  expiresAt: number;
  blockedUntil: number;
}

/**
 * Contador en memoria del proceso. Sirve para desarrollo y tests; en serverless cada
 * instancia contaría por su cuenta, de ahí que producción exija Redis.
 */
export class InMemoryRateLimitStorage implements RateLimitStorage {
  private readonly entries = new Map<string, Entry>();

  async increment(
    key: string,
    ttlMs: number,
    limit: number,
    blockDurationMs: number,
  ): Promise<RateLimitRecord> {
    const now = Date.now();
    const current = this.entries.get(key);

    if (current && current.blockedUntil > now) {
      return {
        totalHits: current.hits + 1,
        isBlocked: true,
        retryAfterMs: current.blockedUntil - now,
      };
    }

    const entry: Entry =
      current && current.expiresAt > now
        ? current
        : { hits: 0, expiresAt: now + ttlMs, blockedUntil: 0 };

    entry.hits += 1;

    if (entry.hits > limit) {
      entry.blockedUntil = now + blockDurationMs;
      this.entries.set(key, entry);

      return { totalHits: entry.hits, isBlocked: true, retryAfterMs: blockDurationMs };
    }

    this.entries.set(key, entry);

    return { totalHits: entry.hits, isBlocked: false };
  }
}
