import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Authorize } from '../../../../shared/authz/presentation/authorize.decorator.js';
import { CurrentWorkspace } from '../../../../shared/authz/presentation/current-workspace.decorator.js';
import {
  UUID_REGEX,
  type WorkspaceMembership,
} from '../../../../shared/authz/require-workspace.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import type { SessionIdentity } from '../../../auth/application/dto/auth.dto.js';
import { CurrentIdentity } from '../../../auth/presentation/http/current-identity.decorator.js';
import {
  type EvaluateAlertsResult,
  EvaluateAlertsUseCase,
} from '../../application/use-cases/evaluate-alerts.use-case.js';
import { ManageNotificationsUseCase } from '../../application/use-cases/manage-notifications.use-case.js';
import type { NotificationView } from '../../domain/entities/notification.js';
import { NotificationNotFoundError } from '../../domain/errors/notification.errors.js';
import type { UnreadSummaryResult } from '../../domain/ports/notification.repository.js';
import { NOTIFICATIONS_MESSAGES } from './notifications.messages.js';
import {
  type CreateNotificationRequest,
  createNotificationSchema,
  type EvaluateAlertsRequest,
  evaluateAlertsSchema,
  type ListNotificationsQuery,
  listNotificationsQuerySchema,
  type MarkAllReadRequest,
  markAllReadSchema,
} from './notifications.request-schemas.js';
import {
  ApiCreateNotificationDocs,
  ApiEvaluateAlertsDocs,
  ApiGetUnreadCountDocs,
  ApiListNotificationsDocs,
  ApiMarkAllNotificationsReadDocs,
  ApiMarkNotificationReadDocs,
} from './notifications.swagger.js';

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(
    @Inject(ManageNotificationsUseCase)
    private readonly manageNotifications: ManageNotificationsUseCase,
    @Inject(EvaluateAlertsUseCase)
    private readonly evaluateAlerts: EvaluateAlertsUseCase,
  ) {}

  @Get()
  @Authorize({ permission: 'notifications:read', resource: 'notification' })
  @ApiListNotificationsDocs()
  @ResponseMessage(NOTIFICATIONS_MESSAGES.listed)
  async list(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(listNotificationsQuerySchema)) query: ListNotificationsQuery,
  ): Promise<{ items: NotificationView[]; total: number; unreadCount: number }> {
    return this.manageNotifications.list({
      workspaceId: workspace.workspaceId,
      unreadOnly: query.unreadOnly,
      severity: query.severity,
      type: query.type,
      includeResolved: query.includeResolved,
      limit: query.limit,
      offset: query.offset,
    });
  }

  @Get('unread-count')
  @Authorize({ permission: 'notifications:read', resource: 'notification' })
  @ApiGetUnreadCountDocs()
  @ResponseMessage(NOTIFICATIONS_MESSAGES.unreadCount)
  async unreadCount(
    @CurrentWorkspace() workspace: WorkspaceMembership,
  ): Promise<UnreadSummaryResult> {
    return this.manageNotifications.getUnreadCount(workspace.workspaceId);
  }

  @Post()
  @Authorize({ permission: 'notifications:write', resource: 'notification' })
  @ApiCreateNotificationDocs()
  @ResponseMessage(NOTIFICATIONS_MESSAGES.created)
  async create(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Body(new ValibotValidationPipe(createNotificationSchema)) body: CreateNotificationRequest,
  ): Promise<NotificationView> {
    return this.manageNotifications.create({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      ...body,
    });
  }

  @Post('evaluate')
  @Authorize({ permission: 'notifications:write', resource: 'notification' })
  @ApiEvaluateAlertsDocs()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(NOTIFICATIONS_MESSAGES.evaluated)
  async evaluate(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Body(new ValibotValidationPipe(evaluateAlertsSchema)) body: EvaluateAlertsRequest,
  ): Promise<EvaluateAlertsResult> {
    return this.evaluateAlerts.execute({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      ...body,
    });
  }

  @Patch('read-all')
  @Authorize({ permission: 'notifications:read', resource: 'notification' })
  @ApiMarkAllNotificationsReadDocs()
  @ResponseMessage(NOTIFICATIONS_MESSAGES.markedAllRead)
  async markAllRead(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(markAllReadSchema)) query: MarkAllReadRequest,
    @Body(new ValibotValidationPipe(markAllReadSchema)) body: MarkAllReadRequest,
  ): Promise<{ markedCount: number }> {
    return this.manageNotifications.markAllRead({
      workspaceId: workspace.workspaceId,
      type: body?.type ?? query?.type,
      severity: body?.severity ?? query?.severity,
    });
  }

  @Patch(':id/read')
  @Authorize({ permission: 'notifications:read', resource: 'notification' })
  @ApiMarkNotificationReadDocs()
  @ResponseMessage(NOTIFICATIONS_MESSAGES.markedRead)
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
