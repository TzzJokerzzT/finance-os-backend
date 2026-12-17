import { Controller, Get, Inject, Param, Patch, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Authorize } from '../../../../shared/authz/presentation/authorize.decorator.js';
import { CurrentWorkspace } from '../../../../shared/authz/presentation/current-workspace.decorator.js';
import {
  UUID_REGEX,
  type WorkspaceMembership,
} from '../../../../shared/authz/require-workspace.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import type { NotificationView } from '../../application/dto/budget.dto.js';
import { ManageNotificationsUseCase } from '../../application/use-cases/manage-notifications.use-case.js';
import { NotificationNotFoundError } from '../../domain/errors/budget.errors.js';
import { BUDGETS_MESSAGES } from './budgets.messages.js';
import {
  type ListNotificationsQuery,
  listNotificationsQuerySchema,
} from './budgets.request-schemas.js';
import { ApiListNotificationsDocs, ApiMarkNotificationReadDocs } from './budgets.swagger.js';

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(
    @Inject(ManageNotificationsUseCase)
    private readonly manageNotifications: ManageNotificationsUseCase,
  ) {}

  @Get()
  @Authorize({ permission: 'budgets:read', resource: 'notification' })
  @ApiListNotificationsDocs()
  @ResponseMessage(BUDGETS_MESSAGES.notificationsListed)
  async list(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(listNotificationsQuerySchema)) query: ListNotificationsQuery,
  ): Promise<{ items: NotificationView[] }> {
    return this.manageNotifications.list({
      workspaceId: workspace.workspaceId,
      unreadOnly: query.unreadOnly,
    });
  }

  @Patch(':id/read')
  @Authorize({ permission: 'budgets:read', resource: 'notification' })
  @ApiMarkNotificationReadDocs()
  @ResponseMessage(BUDGETS_MESSAGES.notificationRead)
  async markRead(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<NotificationView> {
    if (!UUID_REGEX.test(id)) {
      throw new NotificationNotFoundError();
    }

    return this.manageNotifications.markRead({
      workspaceId: workspace.workspaceId,
      notificationId: id,
    });
  }
}
