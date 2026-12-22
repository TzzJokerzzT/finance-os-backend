import { Body, Controller, Get, Inject, Param, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type Permission, permissionsForRole } from '../../../../shared/authz/permissions.js';
import { Authorize } from '../../../../shared/authz/presentation/authorize.decorator.js';
import { CurrentWorkspace } from '../../../../shared/authz/presentation/current-workspace.decorator.js';
import type { WorkspaceMembership } from '../../../../shared/authz/require-workspace.js';
import type { WorkspaceRole } from '../../../../shared/domain/workspace-role.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { AppException } from '../../../../shared/presentation/http/errors/app.exception.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import type { SessionIdentity } from '../../../auth/application/dto/auth.dto.js';
import { CurrentIdentity } from '../../../auth/presentation/http/current-identity.decorator.js';
import { GetWorkspaceUseCase } from '../../application/use-cases/get-workspace.use-case.js';
import { ListWorkspaceMembersUseCase } from '../../application/use-cases/list-workspace-members.use-case.js';
import { UpdateWorkspaceUseCase } from '../../application/use-cases/update-workspace.use-case.js';
import type {
  WorkspaceDetail,
  WorkspaceMemberView,
} from '../../domain/ports/workspace-management.repository.js';
import { WORKSPACES_MESSAGES } from './workspaces.messages.js';
import {
  type UpdateWorkspaceRequest,
  updateWorkspaceSchema,
} from './workspaces.request-schemas.js';
import {
  ApiCurrentWorkspaceDocs,
  ApiGetWorkspaceDocs,
  ApiListWorkspaceMembersDocs,
  ApiUpdateWorkspaceDocs,
  ApiWorkspacePermissionsDocs,
} from './workspaces.swagger.js';

function ensureWorkspaceDetail(detail: WorkspaceDetail | null): WorkspaceDetail {
  if (!detail) {
    throw new AppException({
      code: 'FORBIDDEN',
      status: 403,
      message: 'No tienes permisos para acceder a este recurso.',
    });
  }

  return detail;
}

@ApiTags('Workspaces')
@Controller('workspaces')
export class WorkspacesController {
  constructor(
    @Inject(GetWorkspaceUseCase) private readonly getWorkspace: GetWorkspaceUseCase,
    @Inject(UpdateWorkspaceUseCase) private readonly updateWorkspace: UpdateWorkspaceUseCase,
    @Inject(ListWorkspaceMembersUseCase)
    private readonly listMembers: ListWorkspaceMembersUseCase,
  ) {}

  @Get('current')
  @Authorize({ permission: 'workspace:read', resource: 'workspace' })
  @ApiCurrentWorkspaceDocs()
  @ResponseMessage(WORKSPACES_MESSAGES.workspaceDetail)
  async current(
    @CurrentIdentity() identity: SessionIdentity,
    @CurrentWorkspace() workspace: WorkspaceMembership,
  ): Promise<WorkspaceDetail> {
    const detail = await this.getWorkspace.execute({
      workspaceId: workspace.workspaceId,
      userId: identity.user.id,
    });

    return ensureWorkspaceDetail(detail);
  }

  @Get(':workspaceId')
  @Authorize({
    permission: 'workspace:read',
    resource: 'workspace',
    workspaceParam: 'workspaceId',
  })
  @ApiGetWorkspaceDocs()
  @ResponseMessage(WORKSPACES_MESSAGES.workspaceDetail)
  async findOne(
    @Param('workspaceId') _workspaceId: string,
    @CurrentIdentity() identity: SessionIdentity,
    @CurrentWorkspace() workspace: WorkspaceMembership,
  ): Promise<WorkspaceDetail> {
    const detail = await this.getWorkspace.execute({
      workspaceId: workspace.workspaceId,
      userId: identity.user.id,
    });

    return ensureWorkspaceDetail(detail);
  }

  @Patch(':workspaceId')
  @Authorize({
    permission: 'workspace:update',
    resource: 'workspace',
    workspaceParam: 'workspaceId',
  })
  @ApiUpdateWorkspaceDocs()
  @ResponseMessage(WORKSPACES_MESSAGES.workspaceUpdated)
  async update(
    @Param('workspaceId') _workspaceId: string,
    @Body(new ValibotValidationPipe(updateWorkspaceSchema)) body: UpdateWorkspaceRequest,
    @CurrentIdentity() identity: SessionIdentity,
    @CurrentWorkspace() workspace: WorkspaceMembership,
  ): Promise<WorkspaceDetail> {
    const updated = await this.updateWorkspace.execute({
      workspaceId: workspace.workspaceId,
      userId: identity.user.id,
      ...body,
    });

    return ensureWorkspaceDetail(updated);
  }

  @Get(':workspaceId/members')
  @Authorize({
    permission: 'workspace:manage_members',
    resource: 'workspace_members',
    workspaceParam: 'workspaceId',
  })
  @ApiListWorkspaceMembersDocs()
  @ResponseMessage(WORKSPACES_MESSAGES.membersListed)
  async members(
    @Param('workspaceId') _workspaceId: string,
    @CurrentWorkspace() workspace: WorkspaceMembership,
  ): Promise<{ members: WorkspaceMemberView[] }> {
    const members = await this.listMembers.execute({ workspaceId: workspace.workspaceId });

    return { members };
  }

  @Get(':workspaceId/permissions')
  @Authorize({
    permission: 'workspace:read',
    resource: 'workspace_permissions',
    workspaceParam: 'workspaceId',
  })
  @ApiWorkspacePermissionsDocs()
  @ResponseMessage(WORKSPACES_MESSAGES.permissionsListed)
  permissions(
    @Param('workspaceId') _workspaceId: string,
    @CurrentWorkspace() workspace: WorkspaceMembership,
  ): {
    workspaceId: string;
    role: WorkspaceRole;
    permissions: Permission[];
  } {
    return {
      workspaceId: workspace.workspaceId,
      role: workspace.role,
      permissions: permissionsForRole(workspace.role),
    };
  }
}
