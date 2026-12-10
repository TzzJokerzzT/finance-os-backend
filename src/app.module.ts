import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './modules/auth/auth.module';
import { AppConfigModule } from './shared/infrastructure/config/config.module';
import { DatabaseModule } from './shared/infrastructure/database/database.module';
import { rateLimitStorageProvider } from './shared/infrastructure/throttling/rate-limit-storage.provider';
import { RateLimitGuard } from './shared/presentation/http/guards/rate-limit.guard';

@Module({
  imports: [AppConfigModule, DatabaseModule, AuthModule],
  providers: [
    // El contador vive fuera del guard: Redis en producción, memoria en local.
    rateLimitStorageProvider,
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
})
export class AppModule {}
