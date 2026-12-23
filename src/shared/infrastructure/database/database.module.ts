import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { AppConfig } from '../config/app-config.js';
import { schema } from './schema/index.js';

export const DRIZZLE = Symbol('DRIZZLE');
export const PG_CLIENT = Symbol('PG_CLIENT');

export type Database = PostgresJsDatabase<typeof schema>;

export interface PostgresPoolConfig {
  dbPoolMax: number;
  dbSsl: 'require' | 'disable';
}

/**
 * Opciones defensivas de `postgres.js` para Supabase Supavisor (Transaction Pooler :6543)
 * sobre Vercel Fluid Compute:
 * - `max_pipeline: 1`: desactiva el pipelining (100 por defecto en postgres@4), incompatible
 *   con poolers en modo transacción y causante de sockets colgados tras ráfagas concurrentes.
 * - `prepare: false`: los poolers en modo transacción rechazan prepared statements.
 * - `idle_timeout` y `max_lifetime`: evitan sockets half-open cuando Vercel congela/recicla
 *   instancias o Supavisor cierra conexiones ociosas.
 * - `connect_timeout`, `query_timeout`, `queue_timeout`: fallan rápido en lugar de colgar
 *   la función serverless hasta el timeout de 300 s de Vercel.
 */
export function buildPostgresOptions(config: PostgresPoolConfig) {
  return {
    max: config.dbPoolMax,
    max_pipeline: 1,
    prepare: false,
    ssl: config.dbSsl === 'require' ? ('require' as const) : (false as const),
    idle_timeout: 20,
    connect_timeout: 10,
    query_timeout: 30,
    queue_timeout: 15,
    max_lifetime: 300,
    keep_alive: 30,
  };
}

@Injectable()
export class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(@Inject(PG_CLIENT) private readonly client: postgres.Sql) {}

  async onApplicationShutdown(): Promise<void> {
    await this.client.end({ timeout: 5 });
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PG_CLIENT,
      inject: [AppConfig],
      useFactory: (config: AppConfig): postgres.Sql =>
        postgres(config.databaseUrl, buildPostgresOptions(config)),
    },
    {
      provide: DRIZZLE,
      inject: [PG_CLIENT],
      useFactory: (client: postgres.Sql): Database => drizzle(client, { schema }),
    },
    DatabaseLifecycle,
  ],
  exports: [DRIZZLE, PG_CLIENT],
})
export class DatabaseModule {}
