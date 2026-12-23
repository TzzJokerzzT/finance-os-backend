import postgres from 'postgres';
import { describe, expect, it } from 'vitest';
import { resolveDatabaseUrl } from '../src/shared/infrastructure/database/connection-target.js';
import { buildPostgresOptions } from '../src/shared/infrastructure/database/database.module.js';

describe('Pool PostgreSQL para Supavisor / Vercel Fluid Compute', () => {
  it('desactiva pipelining y prepared statements y fija timeouts defensivos', () => {
    const opts = buildPostgresOptions({ dbPoolMax: 5, dbSsl: 'require' });

    expect(opts).toEqual({
      max: 5,
      max_pipeline: 1,
      prepare: false,
      ssl: 'require',
      idle_timeout: 20,
      connect_timeout: 10,
      query_timeout: 30,
      queue_timeout: 15,
      max_lifetime: 300,
      keep_alive: 30,
    });

    expect(buildPostgresOptions({ dbPoolMax: 1, dbSsl: 'disable' }).ssl).toBe(false);
  });

  it('ejecuta consultas concurrentes sin colgarse sobre el pooler incluso con max=1 y max=5', async () => {
    const url = resolveDatabaseUrl({ ...process.env, NODE_ENV: 'test' });
    expect(url).toBeDefined();
    if (!url) {
      return;
    }

    const dbSsl = (process.env.DB_SSL ?? 'require') === 'require' ? 'require' : 'disable';

    for (const dbPoolMax of [1, 5] as const) {
      const client = postgres(url, buildPostgresOptions({ dbPoolMax, dbSsl }));
      try {
        const results = await Promise.all(
          Array.from({ length: 12 }, (_, idx) => client`select ${idx + 1}::int as n`),
        );
        expect(results.map((rows) => rows[0]?.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      } finally {
        await client.end({ timeout: 5 });
      }
    }
  });
});
