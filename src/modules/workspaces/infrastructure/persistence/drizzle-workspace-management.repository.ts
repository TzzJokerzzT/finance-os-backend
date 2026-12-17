import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import {
  users,
  workspaceMembers,
  workspaces,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type {
  UpdateWorkspaceInput,
  WorkspaceDetail,
  WorkspaceManagementRepository,
  WorkspaceMemberView,
} from '../../domain/ports/workspace-management.repository.js';

@Injectable()
export class DrizzleWorkspaceManagementRepository implements WorkspaceManagementRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findDetailForMember(workspaceId: string, userId: string): Promise<WorkspaceDetail | null> {
    const rows = await this.db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        baseCurrency: workspaces.baseCurrency,
        timezone: workspaces.timezone,
        role: workspaceMembers.role,
        createdAt: workspaces.createdAt,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
      )
      .limit(1);

    return rows[0] ?? null;
  }

  async updateWorkspace(input: UpdateWorkspaceInput): Promise<WorkspaceDetail | null> {
    const patch: {
      name?: string;
      baseCurrency?: string;
      timezone?: string;
      updatedAt: Date;
    } = { updatedAt: new Date() };

    if (input.name !== undefined) {
      patch.name = input.name;
    }

    if (input.baseCurrency !== undefined) {
      patch.baseCurrency = input.baseCurrency;
    }

    if (input.timezone !== undefined) {
      patch.timezone = input.timezone;
    }

    await this.db.update(workspaces).set(patch).where(eq(workspaces.id, input.workspaceId));

    return this.findDetailForMember(input.workspaceId, input.userId);
  }

  async listMembers(workspaceId: string): Promise<WorkspaceMemberView[]> {
    return this.db
      .select({
        userId: users.id,
        email: users.email,
        displayName: users.displayName,
        role: workspaceMembers.role,
        joinedAt: workspaceMembers.createdAt,
      })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(eq(workspaceMembers.workspaceId, workspaceId))
      .orderBy(asc(workspaceMembers.createdAt));
  }
}
