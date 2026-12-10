import type { WorkspaceSummary } from '../entities/workspace';

export interface WorkspaceRepository {
  findPrimaryForUser(userId: string): Promise<WorkspaceSummary | null>;
}

export const WORKSPACE_REPOSITORY = Symbol('WORKSPACE_REPOSITORY');
