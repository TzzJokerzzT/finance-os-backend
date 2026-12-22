import { Module } from '@nestjs/common';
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
import { AnalyzeDebtScheduleUseCase } from './application/use-cases/analyze-debt-schedule.use-case.js';
import { CreateDebtUseCase } from './application/use-cases/create-debt.use-case.js';
import { ManageDebtsUseCase } from './application/use-cases/manage-debts.use-case.js';
import { RegisterDebtPaymentUseCase } from './application/use-cases/register-debt-payment.use-case.js';
import { DEBT_REPOSITORY, type DebtRepository } from './domain/ports/debt.repository.js';
import { DrizzleDebtRepository } from './infrastructure/persistence/drizzle-debt.repository.js';
import { DebtsController } from './presentation/http/debts.controller.js';

@Module({
  imports: [AccountsModule, LedgerModule],
  controllers: [DebtsController],
  providers: [
    { provide: DEBT_REPOSITORY, useClass: DrizzleDebtRepository },
    {
      provide: ManageDebtsUseCase,
      inject: [DEBT_REPOSITORY],
      useFactory: (debts: DebtRepository): ManageDebtsUseCase => new ManageDebtsUseCase(debts),
    },
    {
      provide: CreateDebtUseCase,
      inject: [DEBT_REPOSITORY],
      useFactory: (debts: DebtRepository): CreateDebtUseCase => new CreateDebtUseCase(debts),
    },
    {
      provide: RegisterDebtPaymentUseCase,
      inject: [DEBT_REPOSITORY, ACCOUNT_REPOSITORY, LEDGER_REPOSITORY],
      useFactory: (
        debts: DebtRepository,
        accounts: AccountRepository,
        ledger: LedgerRepository,
      ): RegisterDebtPaymentUseCase => new RegisterDebtPaymentUseCase(debts, accounts, ledger),
    },
    {
      provide: AnalyzeDebtScheduleUseCase,
      inject: [DEBT_REPOSITORY],
      useFactory: (debts: DebtRepository): AnalyzeDebtScheduleUseCase =>
        new AnalyzeDebtScheduleUseCase(debts),
    },
  ],
  exports: [DEBT_REPOSITORY],
})
export class DebtsModule {}
