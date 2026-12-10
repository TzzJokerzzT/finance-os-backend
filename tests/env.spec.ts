import { describe, expect, it } from 'vitest';
import { validateEnv } from '../src/shared/infrastructure/config/env';

const BASE = { DATABASE_URL: 'postgresql://user:pass@host:5432/db' };
const REDIS = {
  UPSTASH_REDIS_REST_URL: 'https://redis.upstash.io',
  UPSTASH_REDIS_REST_TOKEN: 'token',
};

describe('Validación del entorno', () => {
  it('aplica los valores por defecto pensados para serverless', () => {
    const env = validateEnv(BASE);

    expect(env.NODE_ENV).toBe('development');
    expect(env.DB_SSL).toBe('require');
    expect(env.DB_POOL_MAX).toBe(1);
    expect(env.UPSTASH_REDIS_REST_URL).toBeUndefined();
    expect(env.UPSTASH_REDIS_REST_TOKEN).toBeUndefined();
  });

  it('exige Redis en producción para que el rate limiting sea compartido', () => {
    expect(() => validateEnv({ ...BASE, NODE_ENV: 'production' })).toThrow(
      /Faltan variables obligatorias en producción: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN/,
    );
  });

  it('acepta producción con Redis configurado', () => {
    const env = validateEnv({ ...BASE, NODE_ENV: 'production', ...REDIS });

    expect(env.NODE_ENV).toBe('production');
    expect(env.UPSTASH_REDIS_REST_URL).toBe(REDIS.UPSTASH_REDIS_REST_URL);
  });

  it('nombra la variable cuando un valor no es válido', () => {
    expect(() => validateEnv({ ...BASE, DB_POOL_MAX: '50' })).toThrow(/DB_POOL_MAX/);
    expect(() => validateEnv({ ...BASE, DB_SSL: 'prefer' })).toThrow(/DB_SSL/);
    expect(() => validateEnv({ ...BASE, BCRYPT_COST: '4' })).toThrow(/BCRYPT_COST/);
  });

  it('exige una cadena de conexión PostgreSQL', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
    expect(() => validateEnv({ DATABASE_URL: 'mysql://host/db' })).toThrow(/DATABASE_URL/);
  });

  it('rechaza valores de plantilla sin reemplazar', () => {
    expect(() =>
      validateEnv({ DATABASE_URL: 'postgresql://postgres.<proyecto>:<password>@host/db' }),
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
});
