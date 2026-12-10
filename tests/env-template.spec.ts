import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { envSchema } from '../src/shared/infrastructure/config/env.js';

const TEMPLATE = 'env.example';

function templateKeys(): string[] {
  return readFileSync(TEMPLATE, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => line.split('=')[0] as string);
}

/**
 * La plantilla es documentación ejecutable: si una variable entra en el esquema y no en la
 * plantilla, quien configure el proyecto no se enterará hasta que el arranque falle.
 */
describe('Plantilla de entorno', () => {
  it('documenta exactamente las variables que valida el esquema', () => {
    const schemaKeys = Object.keys(envSchema.entries).sort();

    expect(templateKeys().sort()).toEqual(schemaKeys);
  });

  it('no repite ninguna variable', () => {
    const keys = templateKeys();

    expect(new Set(keys).size).toBe(keys.length);
  });
});
