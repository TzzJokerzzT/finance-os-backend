import { Module } from '@nestjs/common';
import { CLOCK, type Clock } from '../../shared/application/ports/clock.port.js';
import { SystemClock } from '../../shared/infrastructure/clock/system-clock.js';
import { AccountsModule } from '../accounts/accounts.module.js';
import {
  ACCOUNT_REPOSITORY,
  type AccountRepository,
} from '../accounts/domain/ports/account.repository.js';
import { CategoriesModule } from '../categories/categories.module.js';
import {
  CATEGORY_REPOSITORY,
  type CategoryRepository,
} from '../categories/domain/ports/category.repository.js';
import { DiscardDraftTransactionUseCase } from '../transactions/application/use-cases/discard-draft-transaction.use-case.js';
import { PublishTransactionUseCase } from '../transactions/application/use-cases/publish-transaction.use-case.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { ManageRecurringRulesUseCase } from './application/use-cases/manage-recurring-rules.use-case.js';
import { ProcessRecurringExecutionsUseCase } from './application/use-cases/process-recurring-executions.use-case.js';
import {
  RECURRING_RULE_REPOSITORY,
  type RecurringRuleRepository,
} from './domain/ports/recurring-rule.repository.js';
import { DrizzleRecurringRuleRepository } from './infrastructure/persistence/drizzle-recurring-rule.repository.js';
import { RecurringExecutionsController } from './presentation/http/recurring-executions.controller.js';
import { RecurringRulesController } from './presentation/http/recurring-rules.controller.js';

@Module({
  imports: [AccountsModule, CategoriesModule, TransactionsModule],
  controllers: [RecurringRulesController, RecurringExecutionsController],
  providers: [
    { provide: RECURRING_RULE_REPOSITORY, useClass: DrizzleRecurringRuleRepository },
    { provide: CLOCK, useClass: SystemClock },
    {
      provide: ManageRecurringRulesUseCase,
      inject: [RECURRING_RULE_REPOSITORY, ACCOUNT_REPOSITORY, CATEGORY_REPOSITORY],
      useFactory: (
        rules: RecurringRuleRepository,
        accounts: AccountRepository,
        categories: CategoryRepository,
      ): ManageRecurringRulesUseCase =>
        new ManageRecurringRulesUseCase(rules, accounts, categories),
    },
    {
      provide: ProcessRecurringExecutionsUseCase,
      inject: [
        RECURRING_RULE_REPOSITORY,
        PublishTransactionUseCase,
        DiscardDraftTransactionUseCase,
        CLOCK,
      ],
      useFactory: (
        rules: RecurringRuleRepository,
        publishTransaction: PublishTransactionUseCase,
        discardDraft: DiscardDraftTransactionUseCase,
        clock: Clock,
      ): ProcessRecurringExecutionsUseCase =>
        new ProcessRecurringExecutionsUseCase(rules, publishTransaction, discardDraft, clock),
    },
  ],
  exports: [RECURRING_RULE_REPOSITORY],
})
export class RecurringRulesModule {}
