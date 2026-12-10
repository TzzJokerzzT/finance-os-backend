import { Logger } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';

/**
 * Forma del registro que espera `ThrottlerStorage`. Se declara aquí porque el paquete
 * no reexporta el tipo desde su entrada principal.
 */
export interface ThrottlerRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

/** Subconjunto de comandos que necesita el almacenamiento, para poder probarlo con un doble. */
export interface ThrottlerRedisClient {
  incr(key: string): Promise<number>;
  pexpire(key: string, milliseconds: number): Promise<number>;
  pttl(key: string): Promise<number>;
  set(key: string, value: unknown, options: { px: number }): Promise<unknown>;
}

const COMMAND_TIMEOUT_MS = 1500;
const WARN_INTERVAL_MS = 60_000;

/**
 * Contadores de rate limiting compartidos entre invocaciones serverless.
 *
 * En Vercel cada instancia tiene su propia memoria, así que el almacenamiento por
 * defecto del throttler cuenta por instancia y se reinicia en cada cold start. Con
 * Redis los límites son los mismos para todas las instancias.
 *
 * Los incrementos se hacen con `INCR` (atómico) y la expiración se fija solo en el
 * primer impacto, que es el patrón habitual y evita el clásico "leer, comparar,
 * escribir" con carrera.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private lastWarningAt = 0;

  constructor(private readonly client: ThrottlerRedisClient) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerRecord> {
    const hitsKey = `finance-os:throttle:${throttlerName}:${key}`;
    const blockKey = `${hitsKey}:blocked`;

    try {
      const blockedFor = await this.timeToLive(blockKey);

      if (blockedFor > 0) {
        return {
          totalHits: limit + 1,
          timeToExpire: 0,
          isBlocked: true,
          timeToBlockExpire: blockedFor,
        };
      }

      const totalHits = await this.withTimeout(this.client.incr(hitsKey));

      if (totalHits === 1) {
        await this.withTimeout(this.client.pexpire(hitsKey, ttl));
      }

      const timeToExpire = await this.timeToLive(hitsKey);

      if (totalHits > limit) {
        await this.withTimeout(this.client.set(blockKey, 1, { px: blockDuration }));

        return { totalHits, timeToExpire, isBlocked: true, timeToBlockExpire: blockDuration };
      }

      return { totalHits, timeToExpire, isBlocked: false, timeToBlockExpire: 0 };
    } catch (error) {
      this.warnOnce(error);

      // Falla abierta: si Redis no responde, el login y el registro siguen
      // funcionando con el límite desactivado en esa petición. Se documenta en
      // docs/SECURITY.md; la alternativa sería devolver 500 a todo el tráfico de auth.
      return { totalHits: 1, timeToExpire: ttl, isBlocked: false, timeToBlockExpire: 0 };
    }
  }

  private async timeToLive(key: string): Promise<number> {
    // pttl devuelve -2 si la clave no existe y -1 si no tiene expiración: ambos son 0 aquí.
    return Math.max(await this.withTimeout(this.client.pttl(key)), 0);
  }

  private async withTimeout<T>(operation: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;

    try {
      return await Promise.race([
        operation,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(
            () => reject(new Error('Redis no respondió dentro del tiempo permitido.')),
            COMMAND_TIMEOUT_MS,
          );
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  private warnOnce(error: unknown): void {
    const now = Date.now();

    if (now - this.lastWarningAt < WARN_INTERVAL_MS) {
      return;
    }

    this.lastWarningAt = now;
    this.logger.warn(
      `Rate limiting sin almacenamiento compartido: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
