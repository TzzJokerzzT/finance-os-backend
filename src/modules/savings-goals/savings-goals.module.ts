import { Module } from '@nestjs/common';
import { CLOCK, type Clock } from '../../shared/application/ports/clock.port.js';
import { SystemClock } from '../../shared/infrastructure/clock/system-clock.js';
import { AccountsModule } from '../accounts/accounts.module.js';
import {
  ACCOUNT_REPOSITORY,
  type AccountRepository,
} from '../accounts/domain/ports/account.repository.js';
import {
  LEDGER_REPOSITORY,
  type LedgerRepository,
} from '../ledger/domain/ports/ledger.repository.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import {
  TRANSACTION_REPOSITORY,
  type TransactionRepository,
} from '../transactions/domain/ports/transaction.repository.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { GoalContributionsUseCase } from './application/use-cases/goal-contributions.use-case.js';
import { ManageSavingsGoalsUseCase } from './application/use-cases/manage-savings-goals.use-case.js';
import {
  SAVINGS_GOAL_REPOSITORY,
  type SavingsGoalRepository,
} from './domain/ports/savings-goal.repository.js';
import { DrizzleSavingsGoalRepository } from './infrastructure/persistence/drizzle-savings-goal.repository.js';
import { SavingsGoalsController } from './presentation/http/savings-goals.controller.js';

@Module({
  imports: [AccountsModule, LedgerModule, TransactionsModule],
  controllers: [SavingsGoalsController],
  providers: [
    { provide: SAVINGS_GOAL_REPOSITORY, useClass: DrizzleSavingsGoalRepository },
    { provide: CLOCK, useClass: SystemClock },
    {
      provide: ManageSavingsGoalsUseCase,
      inject: [SAVINGS_GOAL_REPOSITORY, ACCOUNT_REPOSITORY, CLOCK],
      useFactory: (
        goals: SavingsGoalRepository,
        accounts: AccountRepository,
        clock: Clock,
      ): ManageSavingsGoalsUseCase => new ManageSavingsGoalsUseCase(goals, accounts, clock),
    },
    {
      provide: GoalContributionsUseCase,
      inject: [
        SAVINGS_GOAL_REPOSITORY,
        ACCOUNT_REPOSITORY,
        LEDGER_REPOSITORY,
        TRANSACTION_REPOSITORY,
        CLOCK,
      ],
      useFactory: (
        goals: SavingsGoalRepository,
        accounts: AccountRepository,
        ledger: LedgerRepository,
        transactions: TransactionRepository,
        clock: Clock,
      ): GoalContributionsUseCase =>
        new GoalContributionsUseCase(goals, accounts, ledger, transactions, clock),
    },
  ],
  exports: [SAVINGS_GOAL_REPOSITORY],
})
export class SavingsGoalsModule {}
