import { Module } from '@nestjs/common';
import {
  AUDIT_LOG_REPOSITORY,
  type AuditLogRepository,
} from '../../shared/application/ports/audit-log.port.js';
import { CLOCK, type Clock } from '../../shared/application/ports/clock.port.js';
import {
  FILE_SECURITY_VALIDATOR,
  type FileSecurityValidatorPort,
} from '../../shared/application/ports/file-security-validator.port.js';
import {
  ID_GENERATOR,
  type IdGenerator,
} from '../../shared/application/ports/id-generator.port.js';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../shared/application/ports/object-storage.port.js';
import { SystemClock } from '../../shared/infrastructure/clock/system-clock.js';
import { AppConfig } from '../../shared/infrastructure/config/app-config.js';
import { CryptoIdGenerator } from '../../shared/infrastructure/ids/crypto-id-generator.js';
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
import { ManageTransactionAttachmentsUseCase } from './application/use-cases/manage-transaction-attachments.use-case.js';
import { PublishTransactionUseCase } from './application/use-cases/publish-transaction.use-case.js';
import { ReverseTransactionUseCase } from './application/use-cases/reverse-transaction.use-case.js';
import { UpdateDraftTransactionUseCase } from './application/use-cases/update-draft-transaction.use-case.js';
import {
  TRANSACTION_REPOSITORY,
  type TransactionRepository,
} from './domain/ports/transaction.repository.js';
import {
  TRANSACTION_ATTACHMENT_REPOSITORY,
  type TransactionAttachmentRepository,
} from './domain/ports/transaction-attachment.repository.js';
import { DrizzleTransactionRepository } from './infrastructure/persistence/drizzle-transaction.repository.js';
import { DrizzleTransactionAttachmentRepository } from './infrastructure/persistence/drizzle-transaction-attachment.repository.js';
import { AccountOperationsController } from './presentation/http/account-operations.controller.js';
import { BalancesController } from './presentation/http/balances.controller.js';
import { TransactionAttachmentsController } from './presentation/http/transaction-attachments.controller.js';
import { TransactionsController } from './presentation/http/transactions.controller.js';

@Module({
  imports: [LedgerModule, AccountsModule, CategoriesModule],
  controllers: [
    TransactionsController,
    TransactionAttachmentsController,
    AccountOperationsController,
    BalancesController,
  ],
  providers: [
    { provide: TRANSACTION_REPOSITORY, useClass: DrizzleTransactionRepository },
    {
      provide: TRANSACTION_ATTACHMENT_REPOSITORY,
      useClass: DrizzleTransactionAttachmentRepository,
    },
    { provide: CLOCK, useClass: SystemClock },
    { provide: ID_GENERATOR, useClass: CryptoIdGenerator },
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
      inject: [TRANSACTION_REPOSITORY, TRANSACTION_ATTACHMENT_REPOSITORY],
      useFactory: (
        transactions: TransactionRepository,
        attachments: TransactionAttachmentRepository,
      ): GetTransactionUseCase => new GetTransactionUseCase(transactions, attachments),
    },
    {
      provide: ListTransactionsUseCase,
      inject: [TRANSACTION_REPOSITORY, TRANSACTION_ATTACHMENT_REPOSITORY],
      useFactory: (
        transactions: TransactionRepository,
        attachments: TransactionAttachmentRepository,
      ): ListTransactionsUseCase => new ListTransactionsUseCase(transactions, attachments),
    },
    {
      provide: ManageTransactionAttachmentsUseCase,
      inject: [
        TRANSACTION_REPOSITORY,
        TRANSACTION_ATTACHMENT_REPOSITORY,
        OBJECT_STORAGE_PORT,
        FILE_SECURITY_VALIDATOR,
        AUDIT_LOG_REPOSITORY,
        ID_GENERATOR,
        CLOCK,
        AppConfig,
      ],
      useFactory: (
        transactions: TransactionRepository,
        attachments: TransactionAttachmentRepository,
        storage: ObjectStoragePort,
        validator: FileSecurityValidatorPort,
        auditLogs: AuditLogRepository,
        ids: IdGenerator,
        clock: Clock,
        config: AppConfig,
      ): ManageTransactionAttachmentsUseCase =>
        new ManageTransactionAttachmentsUseCase(
          transactions,
          attachments,
          storage,
          validator,
          auditLogs,
          ids,
          clock,
          {
            uploadPresignedUrlTtlSeconds: config.media.uploadPresignedUrlTtlSeconds,
            downloadPresignedUrlTtlSeconds: config.media.downloadPresignedUrlTtlSeconds,
            maxSizeBytes: config.media.attachmentMaxSizeBytes,
            maxPerTransaction: config.media.attachmentsMaxPerTransaction,
          },
        ),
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
