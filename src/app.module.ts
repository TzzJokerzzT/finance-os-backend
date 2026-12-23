import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccountsModule } from './modules/accounts/accounts.module.js';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { BudgetsModule } from './modules/budgets/budgets.module.js';
import { CategoriesModule } from './modules/categories/categories.module.js';
import { DebtsModule } from './modules/debts/debts.module.js';
import { LedgerModule } from './modules/ledger/ledger.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { RecurringRulesModule } from './modules/recurring-rules/recurring-rules.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { SavingsGoalsModule } from './modules/savings-goals/savings-goals.module.js';
import { TransactionsModule } from './modules/transactions/transactions.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { WorkspacesModule } from './modules/workspaces/workspaces.module.js';
import { AuthzModule } from './shared/authz/authz.module.js';
import { AppConfigModule } from './shared/infrastructure/config/config.module.js';
import { DatabaseModule } from './shared/infrastructure/database/database.module.js';
import { StorageModule } from './shared/infrastructure/storage/storage.module.js';
import { rateLimitStorageProvider } from './shared/infrastructure/throttling/rate-limit-storage.provider.js';
import { RateLimitGuard } from './shared/presentation/http/guards/rate-limit.guard.js';

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    StorageModule,
    AuthModule,
    UsersModule,
    AuthzModule,
    WorkspacesModule,
    LedgerModule,
    CategoriesModule,
    AccountsModule,
    TransactionsModule,
    BudgetsModule,
    NotificationsModule,
    DebtsModule,
    SavingsGoalsModule,
    RecurringRulesModule,
    AnalyticsModule,
    ReportsModule,
  ],
  providers: [
    // El contador vive fuera del guard: Redis en producción, memoria en local.
    rateLimitStorageProvider,
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
})
export class AppModule {}
