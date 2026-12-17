import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import { userPreferences } from '../../../../shared/infrastructure/database/schema/index.js';
import type { UserPreferences } from '../../domain/entities/user-preferences.js';
import type { UserPreferencesRepository } from '../../domain/ports/user-preferences.repository.js';

@Injectable()
export class DrizzleUserPreferencesRepository implements UserPreferencesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findByUserId(userId: string): Promise<UserPreferences | null> {
    const rows = await this.db
      .select({
        defaultCurrency: userPreferences.defaultCurrency,
        timezone: userPreferences.timezone,
        theme: userPreferences.theme,
      })
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId))
      .limit(1);

    return rows[0] ?? null;
  }

  async upsertForUser(
    userId: string,
    preferences: UserPreferences,
    updatedAt: Date,
  ): Promise<UserPreferences> {
    const rows = await this.db
      .insert(userPreferences)
      .values({
        userId,
        defaultCurrency: preferences.defaultCurrency,
        timezone: preferences.timezone,
        theme: preferences.theme,
        createdAt: updatedAt,
        updatedAt,
      })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: {
          defaultCurrency: preferences.defaultCurrency,
          timezone: preferences.timezone,
          theme: preferences.theme,
          updatedAt,
        },
      })
      .returning({
        defaultCurrency: userPreferences.defaultCurrency,
        timezone: userPreferences.timezone,
        theme: userPreferences.theme,
      });

    return rows[0] ?? preferences;
  }
}
