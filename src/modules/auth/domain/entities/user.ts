import type { Email } from '../value-objects/email.js';

/** Proyección pública del usuario: nunca incluye el hash de la contraseña. */
export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  createdAt: Date;
}

export interface UserProps {
  id: string;
  email: Email;
  displayName: string;
  passwordHash: string;
  createdAt: Date;
}

export class User {
  private constructor(private readonly props: UserProps) {}

  static register(input: UserProps): User {
    return new User(input);
  }

  static fromPersistence(input: UserProps): User {
    return new User(input);
  }

  get id(): string {
    return this.props.id;
  }

  get email(): Email {
    return this.props.email;
  }

  get displayName(): string {
    return this.props.displayName;
  }

  get passwordHash(): string {
    return this.props.passwordHash;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  toPublic(): PublicUser {
    return {
      id: this.props.id,
      email: this.props.email.value,
      displayName: this.props.displayName,
      createdAt: this.props.createdAt,
    };
  }
}
