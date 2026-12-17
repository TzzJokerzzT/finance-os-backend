import { Module } from '@nestjs/common';
import {
  AUDIT_LOG_REPOSITORY,
  type AuditLogRepository,
} from '../../shared/application/ports/audit-log.port.js';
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
import {
  LEDGER_REPOSITORY,
  type LedgerRepository,
} from '../ledger/domain/ports/ledger.repository.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { AdjustAccountBalanceUseCase } from './application/use-cases/adjust-account-balance.use-case.js';
import { CreateTransactionUseCase } from './application/use-cases/create-transaction.use-case.js';
import { CreditCardPaymentUseCase } from './application/use-cases/credit-card-payment.use-case.js';
import { CreditCardPurchaseUseCase } from './application/use-cases/credit-card-purchase.use-case.js';
import { DiscardDraftTransactionUseCase } from './application/use-cases/discard-draft-transaction.use-case.js';
import { GetBalancesAndNetWorthUseCase } from './application/use-cases/get-balances-and-net-worth.use-case.js';
import { GetTransactionUseCase } from './application/use-cases/get-transaction.use-case.js';
import { ListTransactionsUseCase } from './application/use-cases/list-transactions.use-case.js';
import { PublishTransactionUseCase } from './application/use-cases/publish-transaction.use-case.js';
import { ReverseTransactionUseCase } from './application/use-cases/reverse-transaction.use-case.js';
import { UpdateDraftTransactionUseCase } from './application/use-cases/update-draft-transaction.use-case.js';
import {
  TRANSACTION_REPOSITORY,
  type TransactionRepository,
} from './domain/ports/transaction.repository.js';
import { DrizzleTransactionRepository } from './infrastructure/persistence/drizzle-transaction.repository.js';
import { AccountOperationsController } from './presentation/http/account-operations.controller.js';
import { BalancesController } from './presentation/http/balances.controller.js';
import { TransactionsController } from './presentation/http/transactions.controller.js';

@Module({
  imports: [LedgerModule, AccountsModule, CategoriesModule],
  controllers: [TransactionsController, AccountOperationsController, BalancesController],
  providers: [
    { provide: TRANSACTION_REPOSITORY, useClass: DrizzleTransactionRepository },
    { provide: CLOCK, useClass: SystemClock },
    {
      provide: CreateTransactionUseCase,
      inject: [TRANSACTION_REPOSITORY, ACCOUNT_REPOSITORY, CATEGORY_REPOSITORY, CLOCK],
      useFactory: (
        transactions: TransactionRepository,
        accounts: AccountRepository,
        categories: CategoryRepository,
        clock: Clock,
      ): CreateTransactionUseCase =>
        new CreateTransactionUseCase(transactions, accounts, categories, clock),
    },
    {
      provide: GetTransactionUseCase,
      inject: [TRANSACTION_REPOSITORY],
      useFactory: (transactions: TransactionRepository): GetTransactionUseCase =>
        new GetTransactionUseCase(transactions),
    },
    {
      provide: ListTransactionsUseCase,
      inject: [TRANSACTION_REPOSITORY],
      useFactory: (transactions: TransactionRepository): ListTransactionsUseCase =>
        new ListTransactionsUseCase(transactions),
    },
    {
      provide: UpdateDraftTransactionUseCase,
      inject: [TRANSACTION_REPOSITORY, ACCOUNT_REPOSITORY, CATEGORY_REPOSITORY],
      useFactory: (
        transactions: TransactionRepository,
        accounts: AccountRepository,
        categories: CategoryRepository,
      ): UpdateDraftTransactionUseCase =>
        new UpdateDraftTransactionUseCase(transactions, accounts, categories),
    },
    {
      provide: DiscardDraftTransactionUseCase,
      inject: [TRANSACTION_REPOSITORY],
      useFactory: (transactions: TransactionRepository): DiscardDraftTransactionUseCase =>
        new DiscardDraftTransactionUseCase(transactions),
    },
    {
      provide: PublishTransactionUseCase,
      inject: [
        TRANSACTION_REPOSITORY,
        ACCOUNT_REPOSITORY,
        CATEGORY_REPOSITORY,
        LEDGER_REPOSITORY,
        CLOCK,
      ],
      useFactory: (
        transactions: TransactionRepository,
        accounts: AccountRepository,
        categories: CategoryRepository,
        ledger: LedgerRepository,
        clock: Clock,
      ): PublishTransactionUseCase =>
        new PublishTransactionUseCase(transactions, accounts, categories, ledger, clock),
    },
    {
      provide: ReverseTransactionUseCase,
      inject: [TRANSACTION_REPOSITORY, ACCOUNT_REPOSITORY, CATEGORY_REPOSITORY, CLOCK],
      useFactory: (
        transactions: TransactionRepository,
        accounts: AccountRepository,
        categories: CategoryRepository,
        clock: Clock,
      ): ReverseTransactionUseCase =>
        new ReverseTransactionUseCase(transactions, accounts, categories, clock),
    },
    {
      provide: AdjustAccountBalanceUseCase,
      inject: [
        TRANSACTION_REPOSITORY,
        ACCOUNT_REPOSITORY,
        LEDGER_REPOSITORY,
        AUDIT_LOG_REPOSITORY,
        CLOCK,
      ],
      useFactory: (
        transactions: TransactionRepository,
        accounts: AccountRepository,
        ledger: LedgerRepository,
        auditLogs: AuditLogRepository,
        clock: Clock,
      ): AdjustAccountBalanceUseCase =>
        new AdjustAccountBalanceUseCase(transactions, accounts, ledger, auditLogs, clock),
    },
    {
      provide: CreditCardPurchaseUseCase,
      inject: [
        TRANSACTION_REPOSITORY,
        ACCOUNT_REPOSITORY,
        CATEGORY_REPOSITORY,
        LEDGER_REPOSITORY,
        CLOCK,
      ],
      useFactory: (
        transactions: TransactionRepository,
        accounts: AccountRepository,
        categories: CategoryRepository,
        ledger: LedgerRepository,
        clock: Clock,
      ): CreditCardPurchaseUseCase =>
        new CreditCardPurchaseUseCase(transactions, accounts, categories, ledger, clock),
    },
    {
      provide: CreditCardPaymentUseCase,
      inject: [TRANSACTION_REPOSITORY, ACCOUNT_REPOSITORY, LEDGER_REPOSITORY, CLOCK],
      useFactory: (
        transactions: TransactionRepository,
        accounts: AccountRepository,
        ledger: LedgerRepository,
        clock: Clock,
      ): CreditCardPaymentUseCase =>
        new CreditCardPaymentUseCase(transactions, accounts, ledger, clock),
    },
    {
      provide: GetBalancesAndNetWorthUseCase,
      inject: [ACCOUNT_REPOSITORY, LEDGER_REPOSITORY],
      useFactory: (accounts: AccountRepository, ledger: LedgerRepository) =>
        new GetBalancesAndNetWorthUseCase(accounts, ledger),
    },
  ],
  exports: [TRANSACTION_REPOSITORY, PublishTransactionUseCase, DiscardDraftTransactionUseCase],
})
export class TransactionsModule {}
