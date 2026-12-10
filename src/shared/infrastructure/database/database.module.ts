import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { AppConfig } from '../config/app-config.js';
import { schema } from './schema/index.js';

export const DRIZZLE = Symbol('DRIZZLE');
export const PG_CLIENT = Symbol('PG_CLIENT');

export type Database = PostgresJsDatabase<typeof schema>;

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
        postgres(config.databaseUrl, {
          // En Vercel cada instancia abre su propio pool: hay que mantenerlo mínimo
          // porque la cadena pooled del proveedor ya multiplexa las conexiones.
          max: config.dbPoolMax,
          ssl: config.dbSsl === 'require' ? 'require' : false,
          // Los poolers en modo transacción (Supavisor, PgBouncer) rechazan
          // prepared statements, y postgres.js los usa por defecto.
          prepare: false,
        }),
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
