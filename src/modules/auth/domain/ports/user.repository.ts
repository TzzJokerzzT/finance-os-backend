import type { User } from '../entities/user.js';
import type { Workspace } from '../entities/workspace.js';
import type { Email } from '../value-objects/email.js';

export interface CreatedOwnerAccount {
  user: User;
  workspace: Workspace;
}

export interface UserRepository {
  findByEmail(email: Email): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  /**
   * Crea usuario, espacio de trabajo y membresía OWNER de forma atómica.
   * La transacción es responsabilidad del adaptador: el caso de uso no conoce la base.
   * Debe lanzar `EmailAlreadyTakenError` si el correo ya existe.
   */
  createOwnerAccount(input: { user: User; workspace: Workspace }): Promise<CreatedOwnerAccount>;
  updateDisplayName?(userId: string, displayName: string, now: Date): Promise<User | null>;
  updatePasswordHash?(userId: string, passwordHash: string, now: Date): Promise<void>;
  updateAvatar?(userId: string, avatarKey: string | null, now: Date): Promise<User | null>;
}

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
