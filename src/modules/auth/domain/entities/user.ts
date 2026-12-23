import type { Email } from '../value-objects/email.js';

/** Proyección pública del usuario: nunca incluye el hash de la contraseña. */
export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
  createdAt: Date;
}

export interface UserProps {
  id: string;
  email: Email;
  displayName: string;
  passwordHash: string;
  avatarKey?: string | null;
  avatarUpdatedAt?: Date | null;
  createdAt: Date;
  updatedAt?: Date;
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

  get avatarKey(): string | null {
    return this.props.avatarKey ?? null;
  }

  get avatarUpdatedAt(): Date | null {
    return this.props.avatarUpdatedAt ?? null;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt ?? this.props.createdAt;
  }

  toPublic(avatarUrl: string | null = null): PublicUser {
    return {
      id: this.props.id,
      email: this.props.email.value,
      displayName: this.props.displayName,
      avatarUrl,
      createdAt: this.props.createdAt,
    };
  }
}
