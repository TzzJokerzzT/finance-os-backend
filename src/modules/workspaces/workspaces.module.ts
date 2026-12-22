import { Module } from '@nestjs/common';
import { CLOCK, type Clock } from '../../shared/application/ports/clock.port.js';
import { SystemClock } from '../../shared/infrastructure/clock/system-clock.js';
import { GetUserPreferencesUseCase } from './application/use-cases/get-user-preferences.use-case.js';
import { GetWorkspaceUseCase } from './application/use-cases/get-workspace.use-case.js';
import { ListWorkspaceMembersUseCase } from './application/use-cases/list-workspace-members.use-case.js';
import { UpdateUserPreferencesUseCase } from './application/use-cases/update-user-preferences.use-case.js';
import { UpdateWorkspaceUseCase } from './application/use-cases/update-workspace.use-case.js';
import {
  USER_PREFERENCES_REPOSITORY,
  type UserPreferencesRepository,
} from './domain/ports/user-preferences.repository.js';
import {
  WORKSPACE_MANAGEMENT_REPOSITORY,
  type WorkspaceManagementRepository,
} from './domain/ports/workspace-management.repository.js';
import { DrizzleUserPreferencesRepository } from './infrastructure/persistence/drizzle-user-preferences.repository.js';
import { DrizzleWorkspaceManagementRepository } from './infrastructure/persistence/drizzle-workspace-management.repository.js';
import { PreferencesController } from './presentation/http/preferences.controller.js';
import { WorkspacesController } from './presentation/http/workspaces.controller.js';

@Module({
  controllers: [WorkspacesController, PreferencesController],
  providers: [
    { provide: WORKSPACE_MANAGEMENT_REPOSITORY, useClass: DrizzleWorkspaceManagementRepository },
    { provide: USER_PREFERENCES_REPOSITORY, useClass: DrizzleUserPreferencesRepository },
    { provide: CLOCK, useClass: SystemClock },
    {
      provide: GetWorkspaceUseCase,
      inject: [WORKSPACE_MANAGEMENT_REPOSITORY],
      useFactory: (workspaces: WorkspaceManagementRepository): GetWorkspaceUseCase =>
        new GetWorkspaceUseCase(workspaces),
    },
    {
      provide: UpdateWorkspaceUseCase,
      inject: [WORKSPACE_MANAGEMENT_REPOSITORY],
      useFactory: (workspaces: WorkspaceManagementRepository): UpdateWorkspaceUseCase =>
        new UpdateWorkspaceUseCase(workspaces),
    },
    {
      provide: ListWorkspaceMembersUseCase,
      inject: [WORKSPACE_MANAGEMENT_REPOSITORY],
      useFactory: (workspaces: WorkspaceManagementRepository): ListWorkspaceMembersUseCase =>
        new ListWorkspaceMembersUseCase(workspaces),
    },
    {
      provide: GetUserPreferencesUseCase,
      inject: [USER_PREFERENCES_REPOSITORY],
      useFactory: (preferences: UserPreferencesRepository): GetUserPreferencesUseCase =>
        new GetUserPreferencesUseCase(preferences),
    },
    {
      provide: UpdateUserPreferencesUseCase,
      inject: [USER_PREFERENCES_REPOSITORY, CLOCK],
      useFactory: (
        preferences: UserPreferencesRepository,
        clock: Clock,
      ): UpdateUserPreferencesUseCase => new UpdateUserPreferencesUseCase(preferences, clock),
    },
  ],
})
export class WorkspacesModule {}
