import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import { isUniqueViolation } from '../../../../shared/infrastructure/database/errors.js';
import {
  userPreferences,
  users,
  workspaceMembers,
  workspaces,
} from '../../../../shared/infrastructure/database/schema/index.js';
import { User } from '../../domain/entities/user.js';
import type { Workspace } from '../../domain/entities/workspace.js';
import { EmailAlreadyTakenError } from '../../domain/errors/auth.errors.js';
import type { CreatedOwnerAccount, UserRepository } from '../../domain/ports/user.repository.js';
import { Email } from '../../domain/value-objects/email.js';

interface UserRow {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  avatarKey: string | null;
  avatarUpdatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function toDomain(row: UserRow): User {
  return User.fromPersistence({
    id: row.id,
    email: Email.fromPersistence(row.email),
    displayName: row.displayName,
    passwordHash: row.passwordHash,
    avatarKey: row.avatarKey,
    avatarUpdatedAt: row.avatarUpdatedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

const USER_COLUMNS = {
  id: users.id,
  email: users.email,
  displayName: users.displayName,
  passwordHash: users.passwordHash,
  avatarKey: users.avatarKey,
  avatarUpdatedAt: users.avatarUpdatedAt,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

@Injectable()
export class DrizzleUserRepository implements UserRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findByEmail(email: Email): Promise<User | null> {
    const rows = await this.db
      .select(USER_COLUMNS)
      .from(users)
      .where(eq(users.email, email.value))
      .limit(1);

    const row = rows[0];

    return row ? toDomain(row) : null;
  }

  async findById(id: string): Promise<User | null> {
    const rows = await this.db.select(USER_COLUMNS).from(users).where(eq(users.id, id)).limit(1);

    const row = rows[0];

    return row ? toDomain(row) : null;
  }

  async createOwnerAccount(input: {
    user: User;
    workspace: Workspace;
  }): Promise<CreatedOwnerAccount> {
    const { user } = input;

    try {
      // La atomicidad vive aquí: usuario, espacio y membresía o ninguno de los tres.
      return await this.db.transaction(async (tx) => {
        const inserted = await tx
          .insert(users)
          .values({
            id: user.id,
            email: user.email.value,
            passwordHash: user.passwordHash,
            displayName: user.displayName,
            createdAt: user.createdAt,
            updatedAt: user.createdAt,
          })
          .returning(USER_COLUMNS);

        await tx.insert(workspaces).values({ id: input.workspace.id, name: input.workspace.name });

        await tx
          .insert(workspaceMembers)
          .values({ workspaceId: input.workspace.id, userId: user.id, role: 'OWNER' });

        await tx.insert(userPreferences).values({ userId: user.id });

        return {
          user: toDomain(inserted[0] as UserRow),
          workspace: input.workspace,
        };
      });
    } catch (error) {
      // La comprobación previa del caso de uso no es atómica: el índice único decide.
      if (isUniqueViolation(error)) {
        throw new EmailAlreadyTakenError();
      }

      throw error;
    }
  }

  async updateDisplayName(userId: string, displayName: string, now: Date): Promise<User | null> {
    const [updated] = await this.db
      .update(users)
      .set({ displayName, updatedAt: now })
      .where(eq(users.id, userId))
      .returning(USER_COLUMNS);

    return updated ? toDomain(updated) : null;
  }

  async updatePasswordHash(userId: string, passwordHash: string, now: Date): Promise<void> {
    await this.db.update(users).set({ passwordHash, updatedAt: now }).where(eq(users.id, userId));
  }

  async updateAvatar(userId: string, avatarKey: string | null, now: Date): Promise<User | null> {
    const [updated] = await this.db
      .update(users)
      .set({
        avatarKey,
        avatarUpdatedAt: avatarKey ? now : null,
        updatedAt: now,
      })
      .where(eq(users.id, userId))
      .returning(USER_COLUMNS);

    return updated ? toDomain(updated) : null;
  }
}
