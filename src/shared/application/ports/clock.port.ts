/** Puerto del reloj: permite fijar el tiempo en los tests del dominio. */
export interface Clock {
  now(): Date;
}

export const CLOCK = Symbol('CLOCK');
