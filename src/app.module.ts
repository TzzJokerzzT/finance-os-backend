import { type ExecutionContext, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule, type ThrottlerModuleOptions } from '@nestjs/throttler';
import {
  RATE_LIMIT_PROFILE_KEY,
  type RateLimitProfileName,
} from './common/http/rate-limit-profile.decorator';
import { throttlerStorageProvider } from './common/throttling/throttler-storage.provider';
import { AppConfig } from './config/app-config';
import { AppConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';

function profileOf(context: ExecutionContext): RateLimitProfileName | undefined {
  return Reflect.getMetadata(RATE_LIMIT_PROFILE_KEY, context.getHandler()) as
    | RateLimitProfileName
    | undefined;
}

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    ThrottlerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig): ThrottlerModuleOptions => {
        const { ttlMs, global, auth, register } = config.throttle;

        return [
          // Rutas con perfil propio no consumen además el cupo global.
          {
            name: 'global',
            ttl: ttlMs,
            limit: global,
            skipIf: (context) => profileOf(context) !== undefined,
          },
          {
            name: 'auth',
            ttl: ttlMs,
            limit: auth,
            skipIf: (context) => profileOf(context) !== 'auth',
          },
          {
            name: 'register',
            ttl: ttlMs,
            limit: register,
            skipIf: (context) => profileOf(context) !== 'register',
          },
        ];
      },
    }),
    AuthModule,
  ],
  providers: [
    // El guard se instancia aquí, así que este provider gana al almacenamiento en
    // memoria que trae ThrottlerModule: es el que usa el guard en cada petición.
    throttlerStorageProvider,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
