import { InvalidDisplayNameError } from '../errors/auth.errors.js';

const MIN_LENGTH = 2;
const MAX_LENGTH = 80;

export class DisplayName {
  private constructor(private readonly raw: string) {}

  static create(value: string): DisplayName {
    const trimmed = value.trim();

    if (trimmed.length < MIN_LENGTH || trimmed.length > MAX_LENGTH) {
      throw new InvalidDisplayNameError();
    }

    return new DisplayName(trimmed);
  }

  static fromPersistence(value: string): DisplayName {
    return new DisplayName(value);
  }

  get value(): string {
    return this.raw;
  }
}
