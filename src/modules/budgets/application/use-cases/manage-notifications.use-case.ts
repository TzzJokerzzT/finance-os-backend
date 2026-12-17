import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { NotificationNotFoundError } from '../../domain/errors/budget.errors.js';
import type { BudgetRepository } from '../../domain/ports/budget.repository.js';
import { type NotificationView, toNotificationView } from '../dto/budget.dto.js';

export class ManageNotificationsUseCase {
  constructor(
    private readonly budgets: BudgetRepository,
    private readonly clock: Clock,
  ) {}

  async list(input: {
    workspaceId: string;
    unreadOnly?: boolean;
  }): Promise<{ items: NotificationView[] }> {
    const rows = await this.budgets.listNotifications(input);
    return { items: rows.map(toNotificationView) };
  }

  async markRead(input: {
    workspaceId: string;
    notificationId: string;
  }): Promise<NotificationView> {
    const updated = await this.budgets.markNotificationRead({
      workspaceId: input.workspaceId,
      notificationId: input.notificationId,
      readAt: this.clock.now(),
    });

    if (!updated) {
      throw new NotificationNotFoundError();
    }

    return toNotificationView(updated);
  }
}
