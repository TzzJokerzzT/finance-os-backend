import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './modules/auth/auth.module.js';
import { WorkspacesModule } from './modules/workspaces/workspaces.module.js';
import { AuthzModule } from './shared/authz/authz.module.js';
import { AppConfigModule } from './shared/infrastructure/config/config.module.js';
import { DatabaseModule } from './shared/infrastructure/database/database.module.js';
import { rateLimitStorageProvider } from './shared/infrastructure/throttling/rate-limit-storage.provider.js';
import { RateLimitGuard } from './shared/presentation/http/guards/rate-limit.guard.js';

@Module({
  imports: [AppConfigModule, DatabaseModule, AuthModule, AuthzModule, WorkspacesModule],
  providers: [
    // El contador vive fuera del guard: Redis en producción, memoria en local.
    rateLimitStorageProvider,
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
})
export class AppModule {}
