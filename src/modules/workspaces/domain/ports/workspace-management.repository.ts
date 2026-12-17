import type { WorkspaceRole } from '../../../../shared/domain/workspace-role.js';

export interface WorkspaceDetail {
  id: string;
  name: string;
  baseCurrency: string;
  timezone: string;
  role: WorkspaceRole;
  createdAt: Date;
}

export interface WorkspaceMemberView {
  userId: string;
  email: string;
  displayName: string;
  role: WorkspaceRole;
  joinedAt: Date;
}

export interface UpdateWorkspaceInput {
  workspaceId: string;
  userId: string;
  name?: string;
  baseCurrency?: string;
  timezone?: string;
}

export interface WorkspaceManagementRepository {
  findDetailForMember(workspaceId: string, userId: string): Promise<WorkspaceDetail | null>;
  updateWorkspace(input: UpdateWorkspaceInput): Promise<WorkspaceDetail | null>;
  listMembers(workspaceId: string): Promise<WorkspaceMemberView[]>;
}

export const WORKSPACE_MANAGEMENT_REPOSITORY = Symbol('WORKSPACE_MANAGEMENT_REPOSITORY');
