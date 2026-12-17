import type {
  WorkspaceDetail,
  WorkspaceManagementRepository,
} from '../../domain/ports/workspace-management.repository.js';

export class GetWorkspaceUseCase {
  constructor(private readonly workspaces: WorkspaceManagementRepository) {}

  async execute(input: { workspaceId: string; userId: string }): Promise<WorkspaceDetail | null> {
    return this.workspaces.findDetailForMember(input.workspaceId, input.userId);
  }
}
