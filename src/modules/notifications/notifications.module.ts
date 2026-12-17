import { Module } from '@nestjs/common';
import { CLOCK, type Clock } from '../../shared/application/ports/clock.port.js';
import { SystemClock } from '../../shared/infrastructure/clock/system-clock.js';
import { BudgetsModule } from '../budgets/budgets.module.js';
import {
  BUDGET_REPOSITORY,
  type BudgetRepository,
} from '../budgets/domain/ports/budget.repository.js';
import { DebtsModule } from '../debts/debts.module.js';
import { DEBT_REPOSITORY, type DebtRepository } from '../debts/domain/ports/debt.repository.js';
import { EvaluateAlertsUseCase } from './application/use-cases/evaluate-alerts.use-case.js';
import { ManageNotificationsUseCase } from './application/use-cases/manage-notifications.use-case.js';
import {
  NOTIFICATION_REPOSITORY,
  type NotificationRepository,
} from './domain/ports/notification.repository.js';
import { DrizzleNotificationRepository } from './infrastructure/persistence/drizzle-notification.repository.js';
import { NotificationsController } from './presentation/http/notifications.controller.js';

@Module({
  imports: [BudgetsModule, DebtsModule],
  controllers: [NotificationsController],
  providers: [
    { provide: NOTIFICATION_REPOSITORY, useClass: DrizzleNotificationRepository },
    { provide: CLOCK, useClass: SystemClock },
    {
      provide: EvaluateAlertsUseCase,
      inject: [NOTIFICATION_REPOSITORY, BUDGET_REPOSITORY, DEBT_REPOSITORY, CLOCK],
      useFactory: (
        notifications: NotificationRepository,
        budgets: BudgetRepository,
        debts: DebtRepository,
        clock: Clock,
      ): EvaluateAlertsUseCase => new EvaluateAlertsUseCase(notifications, budgets, debts, clock),
    },
    {
      provide: ManageNotificationsUseCase,
      inject: [NOTIFICATION_REPOSITORY, CLOCK],
      useFactory: (
        notifications: NotificationRepository,
        clock: Clock,
      ): ManageNotificationsUseCase => new ManageNotificationsUseCase(notifications, clock),
    },
  ],
  exports: [NOTIFICATION_REPOSITORY, EvaluateAlertsUseCase],
})
export class NotificationsModule {}
