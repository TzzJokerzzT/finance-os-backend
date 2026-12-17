import { Module } from '@nestjs/common';
import { CLOCK, type Clock } from '../../shared/application/ports/clock.port.js';
import { SystemClock } from '../../shared/infrastructure/clock/system-clock.js';
import { CategoriesModule } from '../categories/categories.module.js';
import {
  CATEGORY_REPOSITORY,
  type CategoryRepository,
} from '../categories/domain/ports/category.repository.js';
import { CloseBudgetPeriodUseCase } from './application/use-cases/close-budget-period.use-case.js';
import { CreateBudgetUseCase } from './application/use-cases/create-budget.use-case.js';
import { GetBudgetUseCase } from './application/use-cases/get-budget.use-case.js';
import { GetBudgetProgressUseCase } from './application/use-cases/get-budget-progress.use-case.js';
import { ListBudgetsUseCase } from './application/use-cases/list-budgets.use-case.js';
import { ManageNotificationsUseCase } from './application/use-cases/manage-notifications.use-case.js';
import { UpdateBudgetUseCase } from './application/use-cases/update-budget.use-case.js';
import { BUDGET_REPOSITORY, type BudgetRepository } from './domain/ports/budget.repository.js';
import { DrizzleBudgetRepository } from './infrastructure/persistence/drizzle-budget.repository.js';
import { BudgetsController } from './presentation/http/budgets.controller.js';
import { NotificationsController } from './presentation/http/notifications.controller.js';

@Module({
  imports: [CategoriesModule],
  controllers: [BudgetsController, NotificationsController],
  providers: [
    { provide: BUDGET_REPOSITORY, useClass: DrizzleBudgetRepository },
    { provide: CLOCK, useClass: SystemClock },
    {
      provide: ListBudgetsUseCase,
      inject: [BUDGET_REPOSITORY],
      useFactory: (budgets: BudgetRepository): ListBudgetsUseCase =>
        new ListBudgetsUseCase(budgets),
    },
    {
      provide: CreateBudgetUseCase,
      inject: [BUDGET_REPOSITORY, CATEGORY_REPOSITORY],
      useFactory: (
        budgets: BudgetRepository,
        categories: CategoryRepository,
      ): CreateBudgetUseCase => new CreateBudgetUseCase(budgets, categories),
    },
    {
      provide: GetBudgetUseCase,
      inject: [BUDGET_REPOSITORY],
      useFactory: (budgets: BudgetRepository): GetBudgetUseCase => new GetBudgetUseCase(budgets),
    },
    {
      provide: UpdateBudgetUseCase,
      inject: [BUDGET_REPOSITORY],
      useFactory: (budgets: BudgetRepository): UpdateBudgetUseCase =>
        new UpdateBudgetUseCase(budgets),
    },
    {
      provide: GetBudgetProgressUseCase,
      inject: [BUDGET_REPOSITORY, CLOCK],
      useFactory: (budgets: BudgetRepository, clock: Clock): GetBudgetProgressUseCase =>
        new GetBudgetProgressUseCase(budgets, clock),
    },
    {
      provide: CloseBudgetPeriodUseCase,
      inject: [BUDGET_REPOSITORY, CLOCK],
      useFactory: (budgets: BudgetRepository, clock: Clock): CloseBudgetPeriodUseCase =>
        new CloseBudgetPeriodUseCase(budgets, clock),
    },
    {
      provide: ManageNotificationsUseCase,
      inject: [BUDGET_REPOSITORY, CLOCK],
      useFactory: (budgets: BudgetRepository, clock: Clock): ManageNotificationsUseCase =>
        new ManageNotificationsUseCase(budgets, clock),
    },
  ],
  exports: [BUDGET_REPOSITORY, GetBudgetProgressUseCase],
})
export class BudgetsModule {}
