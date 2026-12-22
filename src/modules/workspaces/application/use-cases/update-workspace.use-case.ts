import type {
  UpdateWorkspaceInput,
  WorkspaceDetail,
  WorkspaceManagementRepository,
} from '../../domain/ports/workspace-management.repository.js';

export class UpdateWorkspaceUseCase {
  constructor(private readonly workspaces: WorkspaceManagementRepository) {}

  async execute(input: UpdateWorkspaceInput): Promise<WorkspaceDetail | null> {
    return this.workspaces.updateWorkspace(input);
  }
}
