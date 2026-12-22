import { Module } from '@nestjs/common';
import { CLOCK, type Clock } from '../../shared/application/ports/clock.port.js';
import { SystemClock } from '../../shared/infrastructure/clock/system-clock.js';
import {
  LEDGER_REPOSITORY,
  type LedgerRepository,
} from '../ledger/domain/ports/ledger.repository.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { CreateAccountUseCase } from './application/use-cases/create-account.use-case.js';
import { GetAccountUseCase } from './application/use-cases/get-account.use-case.js';
import { ListAccountsUseCase } from './application/use-cases/list-accounts.use-case.js';
import { UpdateAccountUseCase } from './application/use-cases/update-account.use-case.js';
import { ACCOUNT_REPOSITORY, type AccountRepository } from './domain/ports/account.repository.js';
import { DrizzleAccountRepository } from './infrastructure/persistence/drizzle-account.repository.js';
import { AccountsController } from './presentation/http/accounts.controller.js';

@Module({
  imports: [LedgerModule],
  controllers: [AccountsController],
  providers: [
    { provide: ACCOUNT_REPOSITORY, useClass: DrizzleAccountRepository },
    { provide: CLOCK, useClass: SystemClock },
    {
      provide: CreateAccountUseCase,
      inject: [ACCOUNT_REPOSITORY, CLOCK],
      useFactory: (accounts: AccountRepository, clock: Clock): CreateAccountUseCase =>
        new CreateAccountUseCase(accounts, clock),
    },
    {
      provide: ListAccountsUseCase,
      inject: [ACCOUNT_REPOSITORY, LEDGER_REPOSITORY],
      useFactory: (accounts: AccountRepository, ledger: LedgerRepository): ListAccountsUseCase =>
        new ListAccountsUseCase(accounts, ledger),
    },
    {
      provide: GetAccountUseCase,
      inject: [ACCOUNT_REPOSITORY, LEDGER_REPOSITORY],
      useFactory: (accounts: AccountRepository, ledger: LedgerRepository): GetAccountUseCase =>
        new GetAccountUseCase(accounts, ledger),
    },
    {
      provide: UpdateAccountUseCase,
      inject: [ACCOUNT_REPOSITORY, LEDGER_REPOSITORY],
      useFactory: (accounts: AccountRepository, ledger: LedgerRepository): UpdateAccountUseCase =>
        new UpdateAccountUseCase(accounts, ledger),
    },
  ],
  exports: [ACCOUNT_REPOSITORY],
})
export class AccountsModule {}
