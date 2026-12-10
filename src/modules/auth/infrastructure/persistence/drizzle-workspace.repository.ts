import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { type Database, DRIZZLE } from '../../../../shared/infrastructure/database/database.module';
import { workspaceMembers, workspaces } from '../../../../shared/infrastructure/database/schema';
import type { WorkspaceSummary } from '../../domain/entities/workspace';
import type { WorkspaceRepository } from '../../domain/ports/workspace.repository';

@Injectable()
export class DrizzleWorkspaceRepository implements WorkspaceRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findPrimaryForUser(userId: string): Promise<WorkspaceSummary | null> {
    const rows = await this.db
      .select({ id: workspaces.id, name: workspaces.name, role: workspaceMembers.role })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(eq(workspaceMembers.userId, userId))
      .orderBy(workspaceMembers.createdAt)
      .limit(1);

    return rows[0] ?? null;
  }
}
