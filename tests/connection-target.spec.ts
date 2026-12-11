import { describe, expect, it } from 'vitest';
import {
  isProduction,
  resolveDatabaseUrl,
  resolveMigrationUrl,
} from '../src/shared/infrastructure/database/connection-target.js';

const PROD = 'postgresql://prod-host:6543/db';
const PROD_DIRECT = 'postgresql://prod-host:5432/db';
const DEV = 'postgresql://dev-host:6543/db';
const DEV_DIRECT = 'postgresql://dev-host:5432/db';

describe('Resolución de la conexión a base de datos', () => {
  it('en producción usa DATABASE_URL', () => {
    expect(
      resolveDatabaseUrl({ NODE_ENV: 'production', DATABASE_URL: PROD, TEST_DATABASE_URL: DEV }),
    ).toBe(PROD);
  });

  it('en desarrollo y test usa TEST_DATABASE_URL aunque exista la de producción', () => {
    expect(
      resolveDatabaseUrl({ NODE_ENV: 'development', DATABASE_URL: PROD, TEST_DATABASE_URL: DEV }),
    ).toBe(DEV);
    expect(
      resolveDatabaseUrl({ NODE_ENV: 'test', DATABASE_URL: PROD, TEST_DATABASE_URL: DEV }),
    ).toBe(DEV);
  });

  it('fuera de producción basta con la conexión directa', () => {
    expect(
      resolveDatabaseUrl({ NODE_ENV: 'development', TEST_DIRECT_DATABASE_URL: DEV_DIRECT }),
    ).toBe(DEV_DIRECT);
    expect(resolveDatabaseUrl({ NODE_ENV: 'test', TEST_DIRECT_DATABASE_URL: DEV_DIRECT })).toBe(
      DEV_DIRECT,
    );
  });

  it('si existen las dos fuera de producción, gana la del pooler', () => {
    expect(
      resolveDatabaseUrl({
        NODE_ENV: 'development',
        TEST_DATABASE_URL: DEV,
        TEST_DIRECT_DATABASE_URL: DEV_DIRECT,
      }),
    ).toBe(DEV);
  });

  it('en producción no hay respaldo: sin DATABASE_URL no hay conexión', () => {
    expect(
      resolveDatabaseUrl({ NODE_ENV: 'production', DIRECT_DATABASE_URL: PROD_DIRECT }),
    ).toBeUndefined();
  });

  it('sin NODE_ENV se comporta como desarrollo: nunca producción por omisión', () => {
    expect(isProduction(undefined)).toBe(false);
    expect(resolveDatabaseUrl({ DATABASE_URL: PROD, TEST_DATABASE_URL: DEV })).toBe(DEV);
  });

  it('las migraciones prefieren la conexión directa de su propio entorno', () => {
    expect(
      resolveMigrationUrl({
        NODE_ENV: 'production',
        DATABASE_URL: PROD,
        DIRECT_DATABASE_URL: PROD_DIRECT,
      }),
    ).toBe(PROD_DIRECT);

    expect(
      resolveMigrationUrl({
        NODE_ENV: 'development',
        TEST_DATABASE_URL: DEV,
        TEST_DIRECT_DATABASE_URL: DEV_DIRECT,
      }),
    ).toBe(DEV_DIRECT);
  });

  it('migrar en desarrollo nunca toma la conexión directa de producción', () => {
    expect(
      resolveMigrationUrl({
        NODE_ENV: 'development',
        DATABASE_URL: PROD,
        DIRECT_DATABASE_URL: PROD_DIRECT,
        TEST_DATABASE_URL: DEV,
      }),
    ).toBe(DEV);
  });

  it('cae a la conexión del pooler cuando no hay directa configurada', () => {
    expect(resolveMigrationUrl({ NODE_ENV: 'production', DATABASE_URL: PROD })).toBe(PROD);
    expect(resolveMigrationUrl({ NODE_ENV: 'development', TEST_DATABASE_URL: DEV })).toBe(DEV);
  });

  it('devuelve undefined cuando el entorno no tiene conexión', () => {
    expect(resolveDatabaseUrl({ NODE_ENV: 'development' })).toBeUndefined();
    expect(resolveDatabaseUrl({ NODE_ENV: 'production' })).toBeUndefined();
  });
});
