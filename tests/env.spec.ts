import { describe, expect, it } from 'vitest';
import { validateEnv } from '../src/shared/infrastructure/config/env.js';

const PRODUCTION_URL = 'postgresql://prod:pass@prod-host:6543/db';
const DEVELOPMENT_URL = 'postgresql://dev:pass@dev-host:6543/db';
const BASE = { TEST_DATABASE_URL: DEVELOPMENT_URL };
const REDIS = {
  UPSTASH_REDIS_REST_URL: 'https://redis.upstash.io',
  UPSTASH_REDIS_REST_TOKEN: 'token',
};

describe('Validación del entorno', () => {
  it('aplica los valores por defecto pensados para serverless', () => {
    const env = validateEnv(BASE);

    expect(env.NODE_ENV).toBe('development');
    expect(env.DB_SSL).toBe('require');
    expect(env.DB_POOL_MAX).toBe(5);
    expect(env.SESSION_IDLE_TIMEOUT_SECONDS).toBe(1800);
    expect(env.UPSTASH_REDIS_REST_URL).toBeUndefined();
    expect(env.UPSTASH_REDIS_REST_TOKEN).toBeUndefined();
  });

  it('en producción exige su base, aunque exista la de desarrollo', () => {
    expect(() => validateEnv({ ...BASE, NODE_ENV: 'production', ...REDIS })).toThrow(
      /Faltan variables obligatorias en producción: DATABASE_URL/,
    );
  });

  it('acepta producción con su base y Redis configurados', () => {
    const env = validateEnv({
      ...BASE,
      NODE_ENV: 'production',
      DATABASE_URL: PRODUCTION_URL,
      ...REDIS,
    });

    expect(env.NODE_ENV).toBe('production');
    expect(env.DATABASE_URL).toBe(PRODUCTION_URL);
  });

  it('fuera de producción exige alguna base: la pooled o la directa', () => {
    expect(() => validateEnv({ NODE_ENV: 'development' })).toThrow(/TEST_DATABASE_URL/);
    expect(() => validateEnv({ NODE_ENV: 'test' })).toThrow(/TEST_DATABASE_URL/);
    // Con solo la directa alcanza: en desarrollo no hay presión de conexiones.
    expect(
      validateEnv({ NODE_ENV: 'development', TEST_DIRECT_DATABASE_URL: DEVELOPMENT_URL }),
    ).toMatchObject({ TEST_DIRECT_DATABASE_URL: DEVELOPMENT_URL });
  });

  it('acepta desarrollo con DATABASE_URL presente: la de producción no se usa', () => {
    const env = validateEnv({ ...BASE, DATABASE_URL: PRODUCTION_URL, NODE_ENV: 'development' });

    expect(env.TEST_DATABASE_URL).toBe(DEVELOPMENT_URL);
  });

  it('nombra la variable cuando un valor no es válido', () => {
    expect(() => validateEnv({ ...BASE, DB_POOL_MAX: '50' })).toThrow(/DB_POOL_MAX/);
    expect(() => validateEnv({ ...BASE, DB_SSL: 'prefer' })).toThrow(/DB_SSL/);
    expect(() => validateEnv({ ...BASE, BCRYPT_COST: '4' })).toThrow(/BCRYPT_COST/);
  });

  it('exige cadenas de conexión PostgreSQL y no de otro motor', () => {
    expect(() => validateEnv({})).toThrow(/TEST_DATABASE_URL/);
    expect(() => validateEnv({ TEST_DATABASE_URL: 'mysql://host/db' })).toThrow(
      /TEST_DATABASE_URL/,
    );
  });

  it('rechaza valores de plantilla sin reemplazar', () => {
    expect(() =>
      validateEnv({ TEST_DATABASE_URL: 'postgresql://postgres.<proyecto>:<password>@host/db' }),
    ).toThrow(/plantilla sin reemplazar/);

    expect(() =>
      validateEnv({
        ...BASE,
        UPSTASH_REDIS_REST_URL: 'https://<tu-instancia>.upstash.io',
        UPSTASH_REDIS_REST_TOKEN: '<token>',
      }),
    ).toThrow(/plantilla sin reemplazar/);
  });

  it('trata un valor vacío de Upstash como no configurado', () => {
    const env = validateEnv({ ...BASE, UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '' });

    expect(env.UPSTASH_REDIS_REST_URL).toBe('');
  });

  it('permite desactivar SSL solo de forma explícita', () => {
    expect(validateEnv({ ...BASE, DB_SSL: 'disable' }).DB_SSL).toBe('disable');
  });

  it('valida SWAGGER_ENABLED como true, false o vacío', () => {
    expect(validateEnv(BASE).SWAGGER_ENABLED).toBeUndefined();
    expect(validateEnv({ ...BASE, SWAGGER_ENABLED: 'true' }).SWAGGER_ENABLED).toBe('true');
    expect(validateEnv({ ...BASE, SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED).toBe('false');
    expect(validateEnv({ ...BASE, SWAGGER_ENABLED: '' }).SWAGGER_ENABLED).toBe('');
    expect(() => validateEnv({ ...BASE, SWAGGER_ENABLED: 'yes' })).toThrow(/SWAGGER_ENABLED/);
  });

  it('aplica los valores por defecto de reportes y rechaza configuración parcial o plantillas de R2', () => {
    const defaults = validateEnv(BASE);
    expect(defaults.R2_REGION).toBe('auto');
    expect(defaults.REPORTS_RETENTION_DAYS).toBe(90);
    expect(defaults.REPORTS_PRESIGNED_URL_TTL_SECONDS).toBe(600);
    expect(defaults.REPORTS_MAX_ROWS).toBe(50000);
    expect(defaults.REPORTS_MAX_RANGE_DAYS).toBe(366);
    expect(defaults.UPLOAD_PRESIGNED_URL_TTL_SECONDS).toBe(300);
    expect(defaults.MEDIA_PRESIGNED_URL_TTL_SECONDS).toBe(600);
    expect(defaults.ATTACHMENTS_MAX_SIZE_BYTES).toBe(10_485_760);
    expect(defaults.ATTACHMENTS_MAX_PER_TRANSACTION).toBe(5);
    expect(defaults.AVATAR_MAX_SIZE_BYTES).toBe(5_242_880);

    expect(() =>
      validateEnv({
        ...BASE,
        R2_ACCOUNT_ID: 'acc-123',
        R2_BUCKET: 'finance-os',
      }),
    ).toThrow(/Configuración parcial de Cloudflare R2/);

    expect(() =>
      validateEnv({
        ...BASE,
        R2_ACCOUNT_ID: '<tu-account-id>',
        R2_ACCESS_KEY_ID: 'key',
        R2_SECRET_ACCESS_KEY: 'secret',
        R2_BUCKET: 'finance-os',
      }),
    ).toThrow(/plantilla sin reemplazar/);

    const fullR2 = validateEnv({
      ...BASE,
      R2_ACCOUNT_ID: 'acc-123',
      R2_ACCESS_KEY_ID: 'key-123',
      R2_SECRET_ACCESS_KEY: 'secret-123',
      R2_BUCKET: 'finance-os',
    });
    expect(fullR2.R2_BUCKET).toBe('finance-os');
    expect(fullR2.R2_REGION).toBe('auto');
  });
});
