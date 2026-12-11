import { InvalidEmailError } from '../errors/auth.errors.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_LENGTH = 254;

/**
 * Correo canónico: siempre en minúsculas y sin espacios. Esa forma es la que se guarda
 * y la que se usa para buscar, así que dos escrituras distintas no crean dos cuentas.
 */
export class Email {
  private constructor(private readonly raw: string) {}

  static create(value: string): Email {
    const normalized = value.trim().toLowerCase();

    if (!EMAIL_PATTERN.test(normalized) || normalized.length > MAX_LENGTH) {
      throw new InvalidEmailError();
    }

    return new Email(normalized);
  }

  /** Igual que `create`, pero devuelve `null`: el login no debe distinguir formatos. */
  static parse(value: string): Email | null {
    const normalized = value.trim().toLowerCase();

    if (!EMAIL_PATTERN.test(normalized) || normalized.length > MAX_LENGTH) {
      return null;
    }

    return new Email(normalized);
  }

  static fromPersistence(value: string): Email {
    return new Email(value);
  }

  get value(): string {
    return this.raw;
  }

  equals(other: Email): boolean {
    return this.raw === other.raw;
  }
}
