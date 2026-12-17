import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { type Database, DRIZZLE } from '../../infrastructure/database/database.module.js';
import { workspaceMembers, workspaces } from '../../infrastructure/database/schema/index.js';
import type { WorkspaceMembership, WorkspaceMembershipReader } from '../require-workspace.js';

const MEMBERSHIP_COLUMNS = {
  workspaceId: workspaces.id,
  workspaceName: workspaces.name,
  baseCurrency: workspaces.baseCurrency,
  timezone: workspaces.timezone,
  role: workspaceMembers.role,
};

@Injectable()
export class DrizzleWorkspaceMembershipReader implements WorkspaceMembershipReader {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findMembership(userId: string, workspaceId: string): Promise<WorkspaceMembership | null> {
    const rows = await this.db
      .select(MEMBERSHIP_COLUMNS)
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(
        and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.workspaceId, workspaceId)),
      )
      .limit(1);

    return rows[0] ?? null;
  }

  async findPrimaryMembership(userId: string): Promise<WorkspaceMembership | null> {
    const rows = await this.db
      .select(MEMBERSHIP_COLUMNS)
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(eq(workspaceMembers.userId, userId))
      .orderBy(asc(workspaceMembers.createdAt))
      .limit(1);

    return rows[0] ?? null;
  }
}
