import type { User } from '../entities/user';
import type { Workspace } from '../entities/workspace';
import type { Email } from '../value-objects/email';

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
}

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
