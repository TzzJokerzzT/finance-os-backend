import type {
  WorkspaceManagementRepository,
  WorkspaceMemberView,
} from '../../domain/ports/workspace-management.repository.js';

export class ListWorkspaceMembersUseCase {
  constructor(private readonly workspaces: WorkspaceManagementRepository) {}

  async execute(input: { workspaceId: string }): Promise<WorkspaceMemberView[]> {
    return this.workspaces.listMembers(input.workspaceId);
  }
}
